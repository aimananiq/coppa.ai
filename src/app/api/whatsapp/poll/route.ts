import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { getEvolutionConfig, downloadMedia } from "@/lib/whatsapp/evolution";
import { handleWhatsAppMessage } from "@/lib/whatsapp/handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** In-memory set of messageIds we have already processed or attempted. */
const seenIds = new Set<string>();

/**
 * Poll Evolution API for new inbound messages and process them.
 * Bypasses broken webhook delivery. Call this endpoint periodically.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const debug = url.searchParams.get("debug") === "1";
  const env = serverEnv();
  if (!env.EVOLUTION_API_URL || !env.EVOLUTION_API_KEY || !env.EVOLUTION_INSTANCE || !env.WHATSAPP_DEFAULT_INSTITUTION_ID) {
    return new Response(JSON.stringify({ error: "not configured" }), { status: 503 });
  }

  const config = getEvolutionConfig();
  if (!config) return new Response(JSON.stringify({ error: "no config" }), { status: 503 });

  // Set webhook config: ?setwebhook=1
  if (url.searchParams.get("setwebhook") === "1") {
    const webhookBody = {
      enabled: true,
      url: "http://cs6i2qxhuh0f1zedatkhxlvt:3000/api/whatsapp/webhook",
      webhookByEvents: true,
      webhookBase64: true,
      events: ["MESSAGES_UPSERT"],
    };
    // Try all known Evolution API webhook endpoints
    const attempts: Array<{ method: string; path: string; body: unknown }> = [
      { method: "PUT", path: `/instance/update/${config.instance}`, body: { webhook: webhookBody } },
      { method: "POST", path: `/webhook/set/${config.instance}`, body: webhookBody },
      { method: "PUT", path: `/webhook/set/${config.instance}`, body: webhookBody },
      { method: "POST", path: `/webhook/${config.instance}`, body: webhookBody },
      { method: "PUT", path: `/webhook/${config.instance}`, body: webhookBody },
    ];
    const results: Array<{ path: string; status: number; body: string }> = [];
    for (const a of attempts) {
      const r = await fetch(`${config.apiUrl}${a.path}`, {
        method: a.method,
        headers: { "Content-Type": "application/json", apikey: config.apiKey },
        body: JSON.stringify(a.body),
      });
      const body = await r.text();
      results.push({ path: `${a.method} ${a.path}`, status: r.status, body: body.slice(0, 200) });
      if (r.ok) break;
    }
    return new Response(JSON.stringify({ results }, null, 2), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // Test media download: ?testmedia=MESSAGEID&jid=REMOTEJID
  const testMediaId = url.searchParams.get("testmedia");
  if (testMediaId) {
    const jid = url.searchParams.get("jid") ?? undefined;
    // Raw test: call Evolution API directly and return the response
    const dlUrl = `${config.apiUrl}/chat/getBase64FromMediaMessage/${config.instance}`;
    const key: Record<string, unknown> = { id: testMediaId, fromMe: false };
    if (jid) key.remoteJid = jid;
    const dlRes = await fetch(dlUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.apiKey },
      body: JSON.stringify({ message: { key } }),
    });
    const rawText = await dlRes.text();
    // Parse to check structure, but return raw for debugging
    let parsed: Record<string, unknown> = {};
    try { parsed = JSON.parse(rawText) as Record<string, unknown>; } catch { /* not json */ }
    return new Response(JSON.stringify({
      status: dlRes.status,
      apiUrl: config.apiUrl,
      hasBase64: !!(parsed.base64),
      base64Length: typeof parsed.base64 === "string" ? parsed.base64.length : 0,
      mimetype: parsed.mimetype,
      keys: Object.keys(parsed),
      rawPreview: rawText.slice(0, 500),
    }, null, 2), { headers: { "Content-Type": "application/json" } });
  }

  // Fetch recent inbound messages from Evolution API.
  const res = await fetch(`${config.apiUrl}/chat/findMessages/${config.instance}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.apiKey },
    body: JSON.stringify({ where: { key: { fromMe: false } }, limit: 50 }),
  });

  if (!res.ok) {
    return new Response(JSON.stringify({ error: `Evolution API ${res.status}` }), { status: 502 });
  }

  const data = await res.json() as Record<string, unknown>;
  const records = ((data.messages as Record<string, unknown>)?.records as Array<Record<string, unknown>>) ?? [];

  // Debug mode: dump JID info without processing.
  if (debug) {
    // If ?raw=1, dump first 3 raw records for structure inspection.
    if (url.searchParams.get("raw") === "1") {
      return new Response(JSON.stringify(records.slice(0, 3), null, 2), {
        headers: { "Content-Type": "application/json" },
      });
    }
    const jids = records.slice(0, 30).map((msg) => {
      const key = msg.key as Record<string, unknown> | undefined;
      const message = msg.message as Record<string, unknown> | undefined;
      const text = message?.conversation ?? (message?.extendedTextMessage as Record<string, unknown> | undefined)?.text ?? null;
      const docMsg = message?.documentMessage ?? message?.documentWithCaptionMessage;
      const hasDoc = !!docMsg;
      const mimetype = hasDoc ? ((docMsg as Record<string, unknown>)?.mimetype ?? (((docMsg as Record<string, unknown>)?.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined)?.mimetype) : null;
      const fileName = hasDoc ? ((docMsg as Record<string, unknown>)?.fileName ?? (((docMsg as Record<string, unknown>)?.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined)?.fileName) : null;
      return {
        remoteJid: key?.remoteJid,
        remoteJidAlt: key?.remoteJidAlt,
        fromMe: key?.fromMe,
        id: String(key?.id ?? "").slice(0, 15),
        text: String(text ?? "").slice(0, 30),
        pushName: msg.pushName,
        hasDoc,
        mimetype: mimetype ?? undefined,
        fileName: fileName ?? undefined,
      };
    });
    return new Response(JSON.stringify({ total: records.length, messages: jids }, null, 2), {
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
    const key = msg.key as Record<string, unknown> | undefined;
    if (!key || key.fromMe === true || key.fromMe === "true") continue;

    const remoteJid = key.remoteJid as string | undefined;
    if (!remoteJid || remoteJid.endsWith("@g.us")) continue;

    const phone = remoteJid.replace("@s.whatsapp.net", "").replace("@lid", "");
    // Prefer remoteJidAlt (real phone JID) for @lid senders.
    const remoteJidAlt = key.remoteJidAlt as string | undefined;
    const replyJid = remoteJidAlt ?? remoteJid;
    const messageId = key.id as string ?? "";
    const message = msg.message as Record<string, unknown> | undefined;
    if (!message) continue;

    const text = (message.conversation as string) ??
      ((message.extendedTextMessage as Record<string, unknown> | undefined)?.text as string) ??
      null;

    // Check for document messages
    const docMsg = (message.documentMessage ?? message.documentWithCaptionMessage) as Record<string, unknown> | undefined;
    let docText: string | null = null;
    let document: { url: string; mimetype: string; fileName: string | null } | null = null;

    if (docMsg) {
      const inner = (docMsg.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined;
      const doc = inner ?? docMsg;
      const mimetype = (doc.mimetype as string) ?? "";
      const url = (doc.url as string) ?? (doc.directPath as string) ?? "";
      const fileName = (doc.fileName as string) ?? null;
      const supportedMimes = new Set(["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"]);
      if (url && supportedMimes.has(mimetype)) {
        document = { url, mimetype, fileName };
        docText = `[Uploaded document: ${fileName ?? "file"}]`;
      }
    }

    const finalText = (text && text.trim()) ? text.trim() : docText;
    if (!finalText) continue;

    // Dedup: check both in-memory set and DB.
    if (seenIds.has(messageId) || dbMessageIds.has(messageId)) {
      skipped++;
      continue;
    }

    // Mark as seen immediately (before processing) to prevent re-entry.
    seenIds.add(messageId);

    const pushName = typeof msg.pushName === "string" ? msg.pushName : null;

    try {
      await handleWhatsAppMessage(supabase, config, {
        phone,
        remoteJid: replyJid,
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
