import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Config — WAHA (WhatsApp HTTP API)
// ---------------------------------------------------------------------------

export interface EvolutionConfig {
  apiUrl: string;
  apiKey: string;
  instance: string;
}

export function getEvolutionConfig(): EvolutionConfig | null {
  const apiUrl = process.env.WAHA_API_URL;
  const apiKey = process.env.WAHA_API_KEY;
  const instance = process.env.WAHA_SESSION;
  if (!apiUrl || !apiKey || !instance) return null;
  return { apiUrl, apiKey, instance };
}

// ---------------------------------------------------------------------------
// Inbound message parsing — WAHA webhook format
// ---------------------------------------------------------------------------

export interface DocumentInfo {
  /** Media download URL from WAHA. */
  url: string;
  mimetype: string;
  fileName: string | null;
  /** Base64-encoded file content (not used by WAHA webhooks — download from url instead). */
  base64?: string;
}

export interface InboundMessage {
  event: string;
  instance: string;
  phone: string;
  /** Chat ID for sending replies (e.g. 601234@c.us or 12345@lid). */
  remoteJid: string;
  text: string;
  pushName: string | null;
  messageId: string;
  timestamp: number;
  /** Attached document, if any. */
  document: DocumentInfo | null;
}

/**
 * Parse a WAHA webhook payload into a normalised inbound message.
 * Returns null for events we don't handle (acks, fromMe echoes, etc.).
 *
 * WAHA sends two possible formats depending on engine:
 * 1. Normalised: { event: "message", session, payload: { id, from, fromMe, body, hasMedia, media, _data } }
 * 2. Raw Baileys (NOWEB engine): { event: "messages.upsert", session, payload: { ... }, data: { key, message, pushName } }
 */
export function parseWebhookPayload(body: unknown): InboundMessage | null {
  if (!body || typeof body !== "object") return null;
  const root = body as Record<string, unknown>;
  const event = root.event as string | undefined;

  // Handle WAHA normalised "message" event.
  if (event === "message") {
    return parseWahaNormalisedEvent(root);
  }

  // Handle raw Baileys "messages.upsert" event (NOWEB engine).
  if (event === "messages.upsert") {
    return parseBaileysUpsertEvent(root);
  }

  return null;
}

/** Parse WAHA normalised webhook: { event:"message", payload: { from, body, hasMedia, ... } } */
function parseWahaNormalisedEvent(root: Record<string, unknown>): InboundMessage | null {
  const payload = root.payload as Record<string, unknown> | undefined;
  if (!payload) return null;

  if (payload.fromMe === true) return null;

  const from = payload.from as string | undefined;
  if (!from) return null;
  if (from.endsWith("@g.us")) return null;

  const phone = from.replace("@c.us", "").replace("@s.whatsapp.net", "").replace("@lid", "");
  const bodyText = typeof payload.body === "string" ? payload.body.trim() : null;

  let document: DocumentInfo | null = null;
  if (payload.hasMedia === true) {
    const media = payload.media as Record<string, unknown> | undefined;
    if (media && !media.error) {
      const mimetype = (media.mimetype as string) ?? "";
      const url = (media.url as string) ?? "";
      const fileName = (media.filename as string) ?? null;
      if (SUPPORTED_DOC_MIMES.has(mimetype)) {
        // media.url may be null in NOWEB CORE — downloadMedia() will fetch it via API.
        // Use "pending" as a placeholder URL to signal that a document exists.
        document = { url: url || "pending", mimetype, fileName };
      }
    }
  }

  const finalText = bodyText
    ? bodyText
    : document ? `[Uploaded document: ${document.fileName ?? "file"}]`
    : null;
  if (!finalText) return null;

  const _data = payload._data as Record<string, unknown> | undefined;
  const pushName = typeof _data?.pushName === "string" ? _data.pushName
    : typeof payload.participant === "string" ? payload.participant
    : null;

  return {
    event: root.event as string,
    instance: (root.session as string) ?? "",
    phone,
    remoteJid: from,
    text: finalText,
    pushName,
    messageId: (payload.id as string) ?? "",
    timestamp: typeof payload.timestamp === "number" ? payload.timestamp : Math.floor(Date.now() / 1000),
    document,
  };
}

/** Parse raw Baileys messages.upsert: { event:"messages.upsert", data: { key: { remoteJid, fromMe, id }, message, pushName } } */
function parseBaileysUpsertEvent(root: Record<string, unknown>): InboundMessage | null {
  // WAHA NOWEB wraps Baileys events — data can be in root.data or root.payload
  const data = (root.data ?? root.payload) as Record<string, unknown> | undefined;
  if (!data) return null;

  const key = data.key as Record<string, unknown> | undefined;
  if (!key) return null;

  if (key.fromMe === true || key.fromMe === "true") return null;

  const remoteJid = key.remoteJid as string | undefined;
  if (!remoteJid) return null;
  if (remoteJid.endsWith("@g.us")) return null;

  const phone = remoteJid.replace("@s.whatsapp.net", "").replace("@c.us", "").replace("@lid", "");

  const message = data.message as Record<string, unknown> | undefined;
  if (!message) return null;

  const text =
    (message.conversation as string) ??
    (message.extendedTextMessage as Record<string, unknown> | undefined)?.text ??
    null;

  // Extract document info if present.
  const docMsg = (message.documentMessage ?? message.documentWithCaptionMessage) as Record<string, unknown> | undefined;
  let document: DocumentInfo | null = null;
  if (docMsg) {
    const inner = (docMsg.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined;
    const doc = inner ?? docMsg;
    const mimetype = (doc.mimetype as string) ?? "";
    const url = (doc.url as string) ?? (doc.directPath as string) ?? "";
    const fileName = (doc.fileName as string) ?? null;
    if (url && SUPPORTED_DOC_MIMES.has(mimetype)) {
      document = { url, mimetype, fileName };
    }
  }

  const caption = docMsg
    ? ((docMsg.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined)?.caption ??
      (docMsg as Record<string, unknown>).caption ?? null
    : null;

  const finalText = (typeof text === "string" && text.trim()) ? text.trim()
    : (typeof caption === "string" && caption.trim()) ? caption.trim()
    : document ? `[Uploaded document: ${document.fileName ?? "file"}]`
    : null;
  if (!finalText) return null;

  return {
    event: root.event as string,
    instance: (root.session as string) ?? (root.instance as string) ?? "",
    phone,
    remoteJid,
    text: finalText,
    pushName: typeof data.pushName === "string" ? data.pushName : null,
    messageId: (key.id as string) ?? "",
    timestamp: typeof data.messageTimestamp === "number" ? data.messageTimestamp : Math.floor(Date.now() / 1000),
    document,
  };
}

const SUPPORTED_DOC_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroenabled.12",
  "application/vnd.ms-excel",
]);

// ---------------------------------------------------------------------------
// Download document from WAHA — media URL is provided in webhook payload
// ---------------------------------------------------------------------------

export async function downloadMedia(config: EvolutionConfig, messageId: string, remoteJid?: string): Promise<{ data: Uint8Array; mimetype: string } | null> {
  // WAHA provides media.url in the webhook payload — this function is a fallback
  // that fetches media via the WAHA messages API when the direct URL isn't available.
  const messagesUrl = `${config.apiUrl}/api/messages?session=${config.instance}&chatId=${encodeURIComponent(remoteJid ?? "")}&limit=10&downloadMedia=true`;
  log.info("waha.download_attempt", { messageId: messageId.slice(0, 15), remoteJid: remoteJid?.slice(-15) });

  const res = await fetch(messagesUrl, {
    headers: { "X-Api-Key": config.apiKey },
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    log.error("waha.download_failed", { status: res.status, detail: detail.slice(0, 200), messageId: messageId.slice(0, 15) });
    return null;
  }

  const messages = await res.json() as Array<Record<string, unknown>>;
  const target = messages.find((m) => (m.id as string)?.includes(messageId));
  if (!target || !target.hasMedia) {
    log.error("waha.download_not_found", { messageId: messageId.slice(0, 15) });
    return null;
  }

  const media = target.media as Record<string, unknown> | undefined;
  if (!media || !media.url) {
    log.error("waha.download_no_media_url", { messageId: messageId.slice(0, 15) });
    return null;
  }

  // Download from the WAHA-provided media URL.
  // WAHA returns localhost:3000 URLs — rewrite to the actual WAHA API URL.
  let mediaUrl = media.url as string;
  if (mediaUrl.startsWith("http://localhost:3000")) {
    mediaUrl = mediaUrl.replace("http://localhost:3000", config.apiUrl);
  }
  log.info("waha.download_media_url", { mediaUrl: mediaUrl.slice(0, 80), messageId: messageId.slice(0, 15) });
  const mediaRes = await fetch(mediaUrl, {
    headers: { "X-Api-Key": config.apiKey },
  });
  if (!mediaRes.ok) {
    log.error("waha.download_media_fetch_failed", { status: mediaRes.status, messageId: messageId.slice(0, 15) });
    return null;
  }

  const mimetype = (media.mimetype as string) ?? mediaRes.headers.get("content-type") ?? "";
  const buffer = await mediaRes.arrayBuffer();
  log.info("waha.download_ok", { messageId: messageId.slice(0, 15), mimetype, bytes: buffer.byteLength });
  return { data: new Uint8Array(buffer), mimetype };
}

// ---------------------------------------------------------------------------
// Outbound: send text message
// ---------------------------------------------------------------------------

const WHATSAPP_MAX_LENGTH = 4096;

export function splitMessage(text: string): string[] {
  if (text.length <= WHATSAPP_MAX_LENGTH) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= WHATSAPP_MAX_LENGTH) {
      chunks.push(remaining);
      break;
    }

    // Try to split at a paragraph boundary.
    let splitAt = remaining.lastIndexOf("\n\n", WHATSAPP_MAX_LENGTH);
    if (splitAt < WHATSAPP_MAX_LENGTH / 2) {
      // No good paragraph break — try single newline.
      splitAt = remaining.lastIndexOf("\n", WHATSAPP_MAX_LENGTH);
    }
    if (splitAt < WHATSAPP_MAX_LENGTH / 2) {
      // No good line break — try space.
      splitAt = remaining.lastIndexOf(" ", WHATSAPP_MAX_LENGTH);
    }
    if (splitAt < WHATSAPP_MAX_LENGTH / 2) {
      // Hard split.
      splitAt = WHATSAPP_MAX_LENGTH;
    }

    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (chunks.length > 1) {
    return chunks.map((c, i) => `(${i + 1}/${chunks.length})\n${c}`);
  }
  return chunks;
}

// ---------------------------------------------------------------------------
// Protective conversation — anti-ban measures
// ---------------------------------------------------------------------------

/** Random delay between min and max milliseconds. */
function randomDelay(minMs: number, maxMs: number): Promise<void> {
  const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Send typing indicator (composing presence) before a message. */
async function sendTypingIndicator(config: EvolutionConfig, chatId: string, durationMs: number): Promise<void> {
  try {
    await fetch(`${config.apiUrl}/api/startTyping`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": config.apiKey },
      body: JSON.stringify({ session: config.instance, chatId: toChatId(chatId) }),
    });
    await new Promise((resolve) => setTimeout(resolve, Math.min(durationMs, 5000)));
    await fetch(`${config.apiUrl}/api/stopTyping`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": config.apiKey },
      body: JSON.stringify({ session: config.instance, chatId: toChatId(chatId) }),
    });
  } catch {
    // Non-critical — don't fail the message send.
  }
}

/** Ensure we have a valid WAHA chatId (phone@c.us or existing @lid/@c.us/@s.whatsapp.net). */
function toChatId(phoneOrJid: string): string {
  if (phoneOrJid.includes("@")) return phoneOrJid;
  return `${phoneOrJid}@c.us`;
}

/** Mark a message as read. */
export async function markAsRead(config: EvolutionConfig, chatId: string, _messageId: string): Promise<void> {
  try {
    await fetch(`${config.apiUrl}/api/sendSeen`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": config.apiKey },
      body: JSON.stringify({ session: config.instance, chatId: toChatId(chatId) }),
    });
  } catch {
    // Non-critical.
  }
}

// Track last send time per phone to enforce cooldown.
const lastSendTime = new Map<string, number>();
const MIN_COOLDOWN_MS = 1000; // Minimum 1 second between messages to same number
const MAX_COOLDOWN_MS = 3000; // Maximum 3 seconds

export async function sendText(config: EvolutionConfig, chatId: string, text: string): Promise<void> {
  const chunks = splitMessage(text);

  for (const chunk of chunks) {
    // Cooldown: enforce minimum gap between messages.
    const lastSent = lastSendTime.get(chatId) ?? 0;
    const elapsed = Date.now() - lastSent;
    if (elapsed < MIN_COOLDOWN_MS) {
      await randomDelay(MIN_COOLDOWN_MS - elapsed, MAX_COOLDOWN_MS - elapsed);
    }

    // Typing indicator: simulate typing for 1-3 seconds.
    const typingDuration = Math.min(chunk.length * 15, 1500); // ~15ms per char, max 1.5s
    await sendTypingIndicator(config, chatId, Math.max(typingDuration, 500));

    // Small random delay before sending (human-like).
    await randomDelay(300, 800);

    const url = `${config.apiUrl}/api/sendText`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": config.apiKey },
      body: JSON.stringify({ session: config.instance, chatId: toChatId(chatId), text: chunk }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      log.error("waha.send_failed", { chatId: chatId.slice(-4), status: res.status, detail });
      throw new Error(`WAHA sendText failed: ${res.status}`);
    }

    lastSendTime.set(chatId, Date.now());

    // If multiple chunks, add delay between them.
    if (chunks.length > 1) {
      await randomDelay(800, 2000);
    }
  }

  // Prune old cooldown entries.
  const now = Date.now();
  for (const [p, ts] of lastSendTime) {
    if (now - ts > 60000) lastSendTime.delete(p);
  }
}

export async function sendDocument(
  config: EvolutionConfig,
  chatId: string,
  media: string,
  fileName: string,
  caption?: string,
): Promise<void> {
  const url = `${config.apiUrl}/api/sendFile`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": config.apiKey },
    body: JSON.stringify({
      session: config.instance,
      chatId: toChatId(chatId),
      file: { data: media, filename: fileName, mimetype: guessMimetype(fileName) },
      caption,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    log.error("waha.send_document_failed", { chatId: chatId.slice(-4), status: res.status, detail });
    throw new Error(`WAHA sendFile failed: ${res.status}`);
  }
}

function guessMimetype(fileName: string): string {
  if (fileName.endsWith(".pdf")) return "application/pdf";
  if (fileName.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (fileName.endsWith(".doc")) return "application/msword";
  return "application/octet-stream";
}
