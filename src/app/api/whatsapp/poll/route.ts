import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { getEvolutionConfig } from "@/lib/whatsapp/evolution";
import { handleWhatsAppMessage } from "@/lib/whatsapp/handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Poll Evolution API for new inbound messages and process them.
 * Bypasses broken webhook delivery. Call this endpoint periodically.
 */
export async function GET() {
  const env = serverEnv();
  if (!env.EVOLUTION_API_URL || !env.EVOLUTION_API_KEY || !env.EVOLUTION_INSTANCE || !env.WHATSAPP_DEFAULT_INSTITUTION_ID) {
    return new Response(JSON.stringify({ error: "not configured" }), { status: 503 });
  }

  const config = getEvolutionConfig();
  if (!config) return new Response(JSON.stringify({ error: "no config" }), { status: 503 });

  // Fetch recent inbound messages from Evolution API.
  const res = await fetch(`${config.apiUrl}/chat/findMessages/${config.instance}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.apiKey },
    body: JSON.stringify({ where: { key: { fromMe: false } }, limit: 20 }),
  });

  if (!res.ok) {
    return new Response(JSON.stringify({ error: `Evolution API ${res.status}` }), { status: 502 });
  }

  const data = await res.json() as Record<string, unknown>;
  const records = ((data.messages as Record<string, unknown>)?.records as Array<Record<string, unknown>>) ?? [];

  const supabase = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );

  let processed = 0;

  for (const msg of records) {
    const key = msg.key as Record<string, unknown> | undefined;
    if (!key || key.fromMe === true || key.fromMe === "true") continue;

    const remoteJid = key.remoteJid as string | undefined;
    if (!remoteJid || remoteJid.endsWith("@g.us")) continue;

    const phone = remoteJid.replace("@s.whatsapp.net", "").replace("@lid", "");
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

    // Check if already processed — look for this messageId in DB.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const { data: existing } = await db
      .from("whatsapp_messages")
      .select("id")
      .eq("metadata->>messageId", messageId)
      .limit(1);

    if (existing && existing.length > 0) continue;

    const pushName = typeof msg.pushName === "string" ? msg.pushName : null;

    try {
      await handleWhatsAppMessage(supabase, config, {
        phone,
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
      log.error("whatsapp.poll_error", { err, phone: phone.slice(-4) });
    }
  }

  return new Response(JSON.stringify({ processed, total: records.length }), {
    headers: { "Content-Type": "application/json" },
  });
}
