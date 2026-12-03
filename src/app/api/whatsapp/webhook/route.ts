import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http/errors";
import { log } from "@/lib/log";
import { getEvolutionConfig, parseWebhookPayload } from "@/lib/whatsapp/evolution";
import { handleWhatsAppMessage } from "@/lib/whatsapp/handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const env = serverEnv();

  // WhatsApp integration must be configured.
  if (!env.WAHA_API_URL || !env.WAHA_API_KEY || !env.WAHA_SESSION) {
    return jsonError(503, "whatsapp_not_configured", "WhatsApp integration is not configured.");
  }
  if (!env.WHATSAPP_DEFAULT_INSTITUTION_ID) {
    return jsonError(503, "institution_not_configured", "Default institution is not configured for WhatsApp.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "invalid_json", "Invalid JSON body.");
  }

  // Log every webhook event for debugging.
  const root = body as Record<string, unknown>;
  const event = root.event ?? "unknown";
  const payload = root.payload as Record<string, unknown> | undefined;
  log.info("whatsapp.webhook_received", {
    event,
    fromMe: payload?.fromMe,
    from: String(payload?.from ?? "").slice(-15),
    messageId: String(payload?.id ?? "").slice(0, 10),
  });

  const message = parseWebhookPayload(body);
  if (!message) {
    log.info("whatsapp.webhook_filtered", { event, reason: "not actionable" });
    return new Response(null, { status: 200 });
  }

  const config = getEvolutionConfig();
  if (!config) {
    return jsonError(503, "waha_not_configured", "WAHA not configured.");
  }

  // Process inline (no worker needed). Service-role client bypasses RLS.
  const supabase = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );

  try {
    await handleWhatsAppMessage(supabase, config, {
      phone: message.phone,
      remoteJid: message.remoteJid,
      text: message.text,
      pushName: message.pushName,
      messageId: message.messageId,
      institutionId: env.WHATSAPP_DEFAULT_INSTITUTION_ID,
      appUrl: env.NEXT_PUBLIC_APP_URL,
      document: message.document,
    });
  } catch (err) {
    log.error("whatsapp.handle_failed", { err, phone: message.phone.slice(-4) });
    // Still return 200 so WAHA doesn't retry endlessly.
  }

  return new Response(null, { status: 200 });
}
