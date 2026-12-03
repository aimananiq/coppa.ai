import { describe, expect, it } from "vitest";
import { parseWebhookPayload, splitMessage } from "@/lib/whatsapp/evolution";

describe("WAHA webhook parsing", () => {
  const makePayload = (overrides: Record<string, unknown> = {}) => ({
    event: "message",
    session: "coursefile",
    payload: {
      id: "false_60123456789@c.us_MSG001",
      from: "60123456789@c.us",
      fromMe: false,
      to: "601151517137@c.us",
      body: "Hello JARVIS, help me with Table 4",
      hasMedia: false,
      media: null,
      timestamp: 1733100000,
      _data: { pushName: "Ahmad" },
      ...overrides,
    },
  });

  it("parses a valid text message", () => {
    const result = parseWebhookPayload(makePayload());
    expect(result).not.toBeNull();
    expect(result!.phone).toBe("60123456789");
    expect(result!.text).toBe("Hello JARVIS, help me with Table 4");
    expect(result!.pushName).toBe("Ahmad");
    expect(result!.messageId).toBe("false_60123456789@c.us_MSG001");
    expect(result!.remoteJid).toBe("60123456789@c.us");
  });

  it("ignores fromMe messages (echoes)", () => {
    const payload = makePayload({ fromMe: true });
    expect(parseWebhookPayload(payload)).toBeNull();
  });

  it("ignores non-message events", () => {
    expect(parseWebhookPayload({ event: "session.status", session: "coursefile", payload: {} })).toBeNull();
    expect(parseWebhookPayload({ event: "message.ack", session: "coursefile", payload: {} })).toBeNull();
  });

  it("ignores group messages", () => {
    const payload = makePayload({ from: "12345@g.us" });
    expect(parseWebhookPayload(payload)).toBeNull();
  });

  it("ignores messages without text or media", () => {
    const payload = makePayload({ body: "", hasMedia: false });
    expect(parseWebhookPayload(payload)).toBeNull();
  });

  it("returns null for null/undefined input", () => {
    expect(parseWebhookPayload(null)).toBeNull();
    expect(parseWebhookPayload(undefined)).toBeNull();
    expect(parseWebhookPayload("string")).toBeNull();
  });

  it("handles missing pushName gracefully", () => {
    const result = parseWebhookPayload(makePayload({ _data: {} }));
    expect(result).not.toBeNull();
    expect(result!.pushName).toBeNull();
  });

  it("handles @lid format sender IDs", () => {
    const result = parseWebhookPayload(makePayload({ from: "17674713190569@lid" }));
    expect(result).not.toBeNull();
    expect(result!.phone).toBe("17674713190569");
    expect(result!.remoteJid).toBe("17674713190569@lid");
  });

  it("parses raw Baileys messages.upsert events (NOWEB engine)", () => {
    const result = parseWebhookPayload({
      event: "messages.upsert",
      session: "coursefile",
      data: {
        key: { remoteJid: "60134739063@s.whatsapp.net", fromMe: false, id: "3EB0BAILEYSID" },
        message: { conversation: "hi" },
        pushName: "Ahmad",
        messageTimestamp: 1796297470,
      },
    });
    expect(result).not.toBeNull();
    expect(result!.phone).toBe("60134739063");
    expect(result!.text).toBe("hi");
    expect(result!.pushName).toBe("Ahmad");
    expect(result!.messageId).toBe("3EB0BAILEYSID");
    expect(result!.event).toBe("messages.upsert");
  });

  it("parses document messages with media", () => {
    const result = parseWebhookPayload(makePayload({
      body: "Here is my Table 4",
      hasMedia: true,
      media: {
        url: "http://localhost:3000/api/files/test.pdf",
        mimetype: "application/pdf",
        filename: "table4.pdf",
      },
    }));
    expect(result).not.toBeNull();
    expect(result!.text).toBe("Here is my Table 4");
    expect(result!.document).not.toBeNull();
    expect(result!.document!.mimetype).toBe("application/pdf");
    expect(result!.document!.fileName).toBe("table4.pdf");
  });

  it("generates placeholder text for media-only messages", () => {
    const result = parseWebhookPayload(makePayload({
      body: "",
      hasMedia: true,
      media: {
        url: "http://localhost:3000/api/files/test.pdf",
        mimetype: "application/pdf",
        filename: "report.pdf",
      },
    }));
    expect(result).not.toBeNull();
    expect(result!.text).toBe("[Uploaded document: report.pdf]");
  });

  it("ignores unsupported media types", () => {
    const result = parseWebhookPayload(makePayload({
      body: "",
      hasMedia: true,
      media: {
        url: "http://localhost:3000/api/files/photo.jpg",
        mimetype: "image/jpeg",
        filename: "photo.jpg",
      },
    }));
    // No text body and unsupported media = null
    expect(result).toBeNull();
  });
});

describe("splitMessage", () => {
  it("returns a single chunk for short messages", () => {
    const result = splitMessage("Hello!");
    expect(result).toEqual(["Hello!"]);
  });

  it("splits long messages at paragraph boundaries", () => {
    const para1 = "A".repeat(2000);
    const para2 = "B".repeat(2000);
    const para3 = "C".repeat(500);
    const text = `${para1}\n\n${para2}\n\n${para3}`;
    const chunks = splitMessage(text);
    expect(chunks.length).toBeGreaterThan(1);
    // Every chunk should be within WhatsApp's limit (plus prefix overhead).
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(4200); // 4096 + numbering prefix
    }
  });

  it("numbers multi-part messages", () => {
    const text = "A".repeat(5000);
    const chunks = splitMessage(text);
    expect(chunks.length).toBe(2);
    expect(chunks[0]).toMatch(/^\(1\/2\)/);
    expect(chunks[1]).toMatch(/^\(2\/2\)/);
  });

  it("handles exact boundary length", () => {
    const text = "A".repeat(4096);
    expect(splitMessage(text)).toEqual([text]);
  });
});
