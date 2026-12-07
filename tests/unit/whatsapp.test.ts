import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { parseWebhookPayload, splitMessage } from "@/lib/whatsapp/evolution";
import { extractXlsxText } from "@/lib/whatsapp/xlsx-extract";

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

describe("XLSX webhook acceptance", () => {
  const makeXlsxPayload = (mimetype: string, filename: string) => ({
    event: "message",
    session: "coursefile",
    payload: {
      id: "false_60123@c.us_XLSX001",
      from: "60123@c.us",
      fromMe: false,
      to: "601151517137@c.us",
      body: "",
      hasMedia: true,
      media: { url: "http://localhost:3000/api/files/test.xlsx", mimetype, filename },
      timestamp: 1733100000,
      _data: { pushName: "Ahmad" },
    },
  });

  it("accepts .xlsx files", () => {
    const result = parseWebhookPayload(makeXlsxPayload(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "table4.xlsx",
    ));
    expect(result).not.toBeNull();
    expect(result!.document).not.toBeNull();
    expect(result!.document!.mimetype).toContain("spreadsheetml");
  });

  it("accepts .xlsm (macro-enabled) files", () => {
    const result = parseWebhookPayload(makeXlsxPayload(
      "application/vnd.ms-excel.sheet.macroenabled.12", "table4.xlsm",
    ));
    expect(result).not.toBeNull();
    expect(result!.document).not.toBeNull();
  });

  it("accepts legacy .xls files", () => {
    const result = parseWebhookPayload(makeXlsxPayload(
      "application/vnd.ms-excel", "table4.xls",
    ));
    expect(result).not.toBeNull();
    expect(result!.document).not.toBeNull();
  });
});

describe("extractXlsxText", () => {
  async function makeWorkbook(): Promise<Uint8Array> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Course Info");
    ws.addRow(["Course Code", "MBA1113"]);
    ws.addRow(["Course Name", "Organisational Behaviour"]);
    ws.addRow(["Credits", 3]);
    ws.addRow(["Total SLT", { formula: "B3*40", result: 120 }]);

    const ws2 = wb.addWorksheet("CLO-PLO Matrix");
    ws2.addRow(["CLO", "Statement", "PLO"]);
    ws2.addRow(["CLO1", "Apply OB theories", "PLO1"]);
    ws2.addRow(["CLO2", "Demonstrate leadership", "PLO8"]);
    return new Uint8Array(await wb.xlsx.writeBuffer());
  }

  it("extracts all sheets with headers", async () => {
    const text = await extractXlsxText(await makeWorkbook());
    expect(text).toContain("[Sheet: Course Info]");
    expect(text).toContain("[Sheet: CLO-PLO Matrix]");
  });

  it("preserves cell values as tab-separated rows", async () => {
    const text = await extractXlsxText(await makeWorkbook());
    expect(text).toContain("Course Code\tMBA1113");
    expect(text).toContain("CLO1\tApply OB theories\tPLO1");
  });

  it("resolves formula results instead of showing [object Object]", async () => {
    const text = await extractXlsxText(await makeWorkbook());
    expect(text).toContain("Total SLT\t120");
    expect(text).not.toContain("[object Object]");
  });

  it("handles empty workbooks gracefully", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Empty");
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const text = await extractXlsxText(bytes);
    expect(text).toContain("[Sheet: Empty]");
  });

  it("handles merged cells without crashing", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Merged");
    ws.addRow(["Table 4: Course Information"]);
    ws.mergeCells("A1:D1");
    ws.addRow(["Course Code", "MBA1113", "", ""]);
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const text = await extractXlsxText(bytes);
    expect(text).toContain("Table 4: Course Information");
    expect(text).toContain("MBA1113");
  });

  it("skips hidden sheets", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Visible").addRow(["data"]);
    wb.addWorksheet("Calculations").state = "hidden";
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const text = await extractXlsxText(bytes);
    expect(text).toContain("[Sheet: Visible]");
    expect(text).not.toContain("Calculations");
  });

  it("caps output at maxChars", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Big");
    for (let i = 0; i < 500; i++) ws.addRow(["A".repeat(100), "B".repeat(100)]);
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const text = await extractXlsxText(bytes, 5000);
    expect(text.length).toBeLessThanOrEqual(5100); // small overshoot from last row is ok
  });
});

describe("extractXlsx cellText bug fix (extract.ts)", () => {
  it("resolves formula cell values instead of [object Object]", async () => {
    const { extractStructured } = await import("@/lib/projects/extract");
    const { PROJECT_MIME } = await import("@/lib/projects/files");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("SLT");
    ws.addRow(["Activity", "Hours"]);
    ws.addRow(["Lectures", 28]);
    ws.addRow(["Self study", 92]);
    ws.addRow(["Total", { formula: "SUM(B2:B3)", result: 120 }]);
    // Add a formula without a cached result
    ws.addRow(["Check", { formula: "IF(B4>100,\"OK\",\"LOW\")" }]);
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());

    const e = await extractStructured(bytes, PROJECT_MIME.xlsx);
    if (e.kind !== "xlsx") throw new Error("expected xlsx");
    const rows = e.sheets[0]!.rows;
    // Row 4 (index 3): "Total" cell B should be "120", not "[object Object]"
    expect(rows[3]![1]).toBe("120");
    // Row 5 (index 4): formula without result should NOT be "[object Object]"
    expect(rows[4]![1]).not.toBe("[object Object]");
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
