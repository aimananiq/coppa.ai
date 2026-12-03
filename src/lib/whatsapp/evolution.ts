import { createHmac, timingSafeEqual } from "node:crypto";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface EvolutionConfig {
  apiUrl: string;
  apiKey: string;
  instance: string;
}

export function getEvolutionConfig(): EvolutionConfig | null {
  const apiUrl = process.env.EVOLUTION_API_URL;
  const apiKey = process.env.EVOLUTION_API_KEY;
  const instance = process.env.EVOLUTION_INSTANCE;
  if (!apiUrl || !apiKey || !instance) return null;
  return { apiUrl, apiKey, instance };
}

// ---------------------------------------------------------------------------
// Webhook signature validation
// ---------------------------------------------------------------------------

export function verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  try {
    return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Inbound message parsing
// ---------------------------------------------------------------------------

export interface DocumentInfo {
  /** Media URL to download from Evolution API. */
  url: string;
  mimetype: string;
  fileName: string | null;
  /** Base64-encoded file content (from webhookBase64=true). */
  base64?: string;
}

export interface InboundMessage {
  event: string;
  instance: string;
  phone: string;
  /** Original remoteJid — use this for sending replies (handles @lid format). */
  remoteJid: string;
  text: string;
  pushName: string | null;
  messageId: string;
  timestamp: number;
  /** Attached document, if any. */
  document: DocumentInfo | null;
}

/**
 * Parse an Evolution API webhook payload into a normalised inbound message.
 * Returns null for events we don't handle (status updates, fromMe echoes, etc.).
 */
export function parseWebhookPayload(body: unknown): InboundMessage | null {
  if (!body || typeof body !== "object") return null;
  const payload = body as Record<string, unknown>;

  if (payload.event !== "messages.upsert") return null;

  const data = payload.data as Record<string, unknown> | undefined;
  if (!data) return null;

  const key = data.key as Record<string, unknown> | undefined;
  if (!key) return null;

  // Ignore messages sent by us (echoes) — covers both boolean and string "true".
  if (key.fromMe === true || key.fromMe === "true") return null;

  // Ignore status/delivery updates that look like message events.
  const status = data.status as string | undefined;
  if (status && ["DELIVERY_ACK", "READ", "PLAYED", "SERVER_ACK"].includes(status)) return null;

  const remoteJid = key.remoteJid as string | undefined;
  if (!remoteJid) return null;
  // Accept both @s.whatsapp.net (personal) and @lid (business/linked ID) formats.
  // Reject group messages (@g.us).
  if (remoteJid.endsWith("@g.us")) return null;
  const phone = remoteJid.replace("@s.whatsapp.net", "").replace("@lid", "");

  // For @lid senders, prefer remoteJidAlt (real phone JID) for replies.
  const remoteJidAlt = key.remoteJidAlt as string | undefined;
  const replyJid = remoteJidAlt ?? remoteJid;

  // Extract text from various message types.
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
    // documentWithCaptionMessage wraps the actual document message
    const inner = (docMsg.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined;
    const doc = inner ?? docMsg;
    const mimetype = (doc.mimetype as string) ?? "";
    const url = (doc.url as string) ?? (doc.directPath as string) ?? "";
    const fileName = (doc.fileName as string) ?? null;
    if (url && SUPPORTED_DOC_MIMES.has(mimetype)) {
      // Extract base64 from webhook payload (when webhookBase64=true).
      const base64 = (doc.base64 as string) ?? (data.base64 as string) ?? undefined;
      document = { url, mimetype, fileName, base64 };
    }
  }

  // Caption text from document messages.
  const caption = docMsg
    ? ((docMsg.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined)?.caption ??
      (docMsg as Record<string, unknown>).caption ??
      null
    : null;

  const finalText = (typeof text === "string" && text.trim()) ? text.trim()
    : (typeof caption === "string" && caption.trim()) ? caption.trim()
    : document ? `[Uploaded document: ${document.fileName ?? "file"}]`
    : null;

  if (!finalText) return null;

  return {
    event: payload.event as string,
    instance: (payload.instance as string) ?? "",
    phone,
    remoteJid: replyJid,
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
]);

// ---------------------------------------------------------------------------
// Download document from Evolution API
// ---------------------------------------------------------------------------

export async function downloadMedia(config: EvolutionConfig, messageId: string, remoteJid?: string): Promise<{ data: Uint8Array; mimetype: string } | null> {
  const url = `${config.apiUrl}/chat/getBase64FromMediaMessage/${config.instance}`;
  const key: Record<string, unknown> = { id: messageId, fromMe: false };
  if (remoteJid) key.remoteJid = remoteJid;
  log.info("evolution.download_attempt", { messageId: messageId.slice(0, 15), remoteJid: remoteJid?.slice(-15) });
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.apiKey },
    body: JSON.stringify({ message: { key } }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    log.error("evolution.download_failed", { status: res.status, detail: detail.slice(0, 200), messageId: messageId.slice(0, 15) });
    return null;
  }

  const json = await res.json() as Record<string, unknown>;
  const base64 = (json.base64 as string) ?? "";
  const mimetype = (json.mimetype as string) ?? "";
  if (!base64) {
    log.error("evolution.download_empty", { messageId: messageId.slice(0, 15), keys: Object.keys(json).join(",") });
    return null;
  }

  log.info("evolution.download_ok", { messageId: messageId.slice(0, 15), mimetype, bytes: base64.length });
  return { data: Uint8Array.from(Buffer.from(base64, "base64")), mimetype };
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
async function sendTypingIndicator(config: EvolutionConfig, phone: string, durationMs: number): Promise<void> {
  const jid = toJid(phone);
  try {
    await fetch(`${config.apiUrl}/chat/sendPresence/${config.instance}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.apiKey },
      body: JSON.stringify({ number: jid, presence: "composing" }),
    });
    await new Promise((resolve) => setTimeout(resolve, Math.min(durationMs, 5000)));
    await fetch(`${config.apiUrl}/chat/sendPresence/${config.instance}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.apiKey },
      body: JSON.stringify({ number: jid, presence: "paused" }),
    });
  } catch {
    // Non-critical — don't fail the message send.
  }
}

/** Ensure we have a full JID for Evolution API. */
function toJid(phoneOrJid: string): string {
  if (phoneOrJid.includes("@")) return phoneOrJid;
  return `${phoneOrJid}@s.whatsapp.net`;
}

/** Mark a message as read. */
export async function markAsRead(config: EvolutionConfig, phone: string, messageId: string): Promise<void> {
  try {
    await fetch(`${config.apiUrl}/chat/markMessageAsRead/${config.instance}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.apiKey },
      body: JSON.stringify({ readMessages: [{ remoteJid: toJid(phone), id: messageId }] }),
    });
  } catch {
    // Non-critical.
  }
}

// Track last send time per phone to enforce cooldown.
const lastSendTime = new Map<string, number>();
const MIN_COOLDOWN_MS = 1000; // Minimum 1 second between messages to same number
const MAX_COOLDOWN_MS = 3000; // Maximum 3 seconds

export async function sendText(config: EvolutionConfig, phone: string, text: string): Promise<void> {
  const chunks = splitMessage(text);

  for (const chunk of chunks) {
    // Cooldown: enforce minimum gap between messages.
    const lastSent = lastSendTime.get(phone) ?? 0;
    const elapsed = Date.now() - lastSent;
    if (elapsed < MIN_COOLDOWN_MS) {
      await randomDelay(MIN_COOLDOWN_MS - elapsed, MAX_COOLDOWN_MS - elapsed);
    }

    // Typing indicator: simulate typing for 1-3 seconds.
    const typingDuration = Math.min(chunk.length * 15, 1500); // ~15ms per char, max 1.5s
    await sendTypingIndicator(config, phone, Math.max(typingDuration, 500));

    // Small random delay before sending (human-like).
    await randomDelay(300, 800);

    const jid = toJid(phone);
    const url = `${config.apiUrl}/message/sendText/${config.instance}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.apiKey },
      body: JSON.stringify({ number: jid, text: chunk }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      log.error("evolution.send_failed", { phone: phone.slice(-4), status: res.status, detail });
      throw new Error(`Evolution API sendText failed: ${res.status}`);
    }

    lastSendTime.set(phone, Date.now());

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
  phone: string,
  media: string,
  fileName: string,
  caption?: string,
): Promise<void> {
  const jid = toJid(phone);
  const url = `${config.apiUrl}/message/sendMedia/${config.instance}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.apiKey },
    body: JSON.stringify({ number: jid, mediatype: "document", media, fileName, caption }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    log.error("evolution.send_document_failed", { phone: phone.slice(-4), status: res.status, detail });
    throw new Error(`Evolution API sendMedia failed: ${res.status}`);
  }
}
