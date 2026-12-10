import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { getEvolutionConfig } from "@/lib/whatsapp/evolution";
import { handleWhatsAppMessage } from "@/lib/whatsapp/handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** In-memory set of messageIds we have already processed or attempted. */
const seenIds = new Set<string>();

/**
 * Poll WAHA for new inbound messages and process them.
 * Fallback when webhook delivery is unreliable.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const env = serverEnv();

  // Bearer token auth (backward compatible — skips if WHATSAPP_POLL_TOKEN is not set)
  const pollToken = process.env.WHATSAPP_POLL_TOKEN;
  const authHeader = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const isAuthed = !pollToken || (authHeader.length > 0 && authHeader === pollToken);
  if (!isAuthed) {
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
  }

  // Debug/raw mode only available when token is provided (authenticated)
  const debug = url.searchParams.get("debug") === "1" && (!!pollToken && authHeader === pollToken);

  if (!env.WAHA_API_URL || !env.WAHA_API_KEY || !env.WAHA_SESSION || !env.WHATSAPP_DEFAULT_INSTITUTION_ID) {
    return new Response(JSON.stringify({ error: "not configured" }), { status: 503 });
  }

  const config = getEvolutionConfig();
  if (!config) return new Response(JSON.stringify({ error: "no config" }), { status: 503 });

  // Fetch recent inbound messages from WAHA chats API.
  // First get list of chats, then fetch messages from each.
  const chatsRes = await fetch(`${config.apiUrl}/api/chats?session=${config.instance}&limit=20&sortBy=messageTimestamp&sortOrder=desc`, {
    headers: { "X-Api-Key": config.apiKey },
  });

  if (!chatsRes.ok) {
    return new Response(JSON.stringify({ error: `WAHA chats ${chatsRes.status}` }), { status: 502 });
  }

  const chats = await chatsRes.json() as Array<Record<string, unknown>>;
  const records: Array<Record<string, unknown>> = [];

  // Fetch recent messages from active chats (non-group only).
  for (const chat of chats.slice(0, 10)) {
    const chatId = chat.id as string;
    if (!chatId || chatId.endsWith("@g.us")) continue;

    const msgsRes = await fetch(
      `${config.apiUrl}/api/messages?session=${config.instance}&chatId=${encodeURIComponent(chatId)}&limit=10&downloadMedia=false`,
      { headers: { "X-Api-Key": config.apiKey } },
    );
    if (msgsRes.ok) {
      const msgs = await msgsRes.json() as Array<Record<string, unknown>>;
      records.push(...msgs);
    }
  }

  // Debug mode: dump message info without processing.
  if (debug) {
    if (url.searchParams.get("raw") === "1") {
      return new Response(JSON.stringify(records.slice(0, 3), null, 2), {
        headers: { "Content-Type": "application/json" },
      });
    }
    const summary = records.slice(0, 30).map((msg) => ({
      id: String(msg.id ?? "").slice(0, 20),
      from: msg.from,
      fromMe: msg.fromMe,
      body: String(msg.body ?? "").slice(0, 30),
      hasMedia: msg.hasMedia,
      timestamp: msg.timestamp,
    }));
    return new Response(JSON.stringify({ total: records.length, messages: summary }, null, 2), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabase = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );

  // Bulk-fetch messageIds already in DB to avoid N+1 queries.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: recentMsgs } = await db
    .from("whatsapp_messages")
    .select("metadata")
    .eq("role", "user")
    .order("created_at", { ascending: false })
    .limit(200);

  const dbMessageIds = new Set<string>();
  if (recentMsgs) {
    for (const row of recentMsgs as Array<{ metadata: Record<string, unknown> | null }>) {
      const mid = row.metadata?.messageId;
      if (typeof mid === "string") dbMessageIds.add(mid);
    }
  }

  let processed = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const msg of records) {
    if (msg.fromMe === true) continue;

    const from = msg.from as string | undefined;
    if (!from || from.endsWith("@g.us")) continue;

    const phone = from.replace("@c.us", "").replace("@s.whatsapp.net", "").replace("@lid", "");
    const messageId = (msg.id as string) ?? "";
    const bodyText = typeof msg.body === "string" ? msg.body.trim() : null;

    // Check for document/media
    let document: { url: string; mimetype: string; fileName: string | null } | null = null;
    let docText: string | null = null;
    if (msg.hasMedia === true) {
      const media = msg.media as Record<string, unknown> | undefined;
      if (media && media.url) {
        const mimetype = (media.mimetype as string) ?? "";
        const supportedMimes = new Set(["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"]);
        if (supportedMimes.has(mimetype)) {
          document = { url: media.url as string, mimetype, fileName: (media.filename as string) ?? null };
          docText = `[Uploaded document: ${document.fileName ?? "file"}]`;
        }
      }
    }

    const finalText = bodyText || docText;
    if (!finalText) continue;

    // Dedup: check both in-memory set and DB.
    if (seenIds.has(messageId) || dbMessageIds.has(messageId)) {
      skipped++;
      continue;
    }

    seenIds.add(messageId);

    const _data = msg._data as Record<string, unknown> | undefined;
    const pushName = typeof _data?.pushName === "string" ? _data.pushName : null;

    try {
      await handleWhatsAppMessage(supabase, config, {
        phone,
        remoteJid: from,
        text: finalText,
        pushName,
        messageId,
        institutionId: env.WHATSAPP_DEFAULT_INSTITUTION_ID,
        appUrl: env.NEXT_PUBLIC_APP_URL,
        document,
      });
      processed++;
      log.info("whatsapp.poll_processed", { phone: phone.slice(-4), messageId: messageId.slice(0, 10) });
    } catch (err) {
      log.error("whatsapp.poll_error", { err, phone: phone.slice(-4), messageId: messageId.slice(0, 10) });
      errors.push(messageId.slice(0, 10));
    }
  }

  // Prune seenIds if it grows too large (keep last 500).
  if (seenIds.size > 500) {
    const arr = [...seenIds];
    seenIds.clear();
    for (const id of arr.slice(-500)) seenIds.add(id);
  }

  return new Response(JSON.stringify({ processed, skipped, errors: errors.length, total: records.length, dbKnown: dbMessageIds.size, memKnown: seenIds.size }), {
    headers: { "Content-Type": "application/json" },
  });
}
