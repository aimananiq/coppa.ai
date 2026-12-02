import { describe, expect, it } from "vitest";
import { markdownToBlocks, inlineRuns } from "@/lib/document-generation/markdown";
import { renderPdf, pdfSafe } from "@/lib/document-generation/pdf";
import { checkContent, checkFile } from "@/lib/document-generation/validate";
import { documentRequestSchema, safeFileName } from "@/lib/document-generation/schema";
import { renderDocx } from "@/lib/export/docx";

const stamp = { institutionName: "Demo University", agentName: "JEBAT", authorName: "Dr Aisyah", generatedAt: new Date("2026-12-01T08:00:00Z"), status: "Draft for academic review" as const };

const MD = `# Table 4 — Principles of Marketing (DBA 4123)

**Status:** draft for review. ⚠️ Values need checking.

## Part A — Course identification

| Field | Entry | Status |
|---|---|---|
| Course code | DBA 4123 | From user |
| Credit value | 3 | [TO VERIFY: confirm with programme structure] |

## Part B — CLOs

1. Explain core marketing concepts (C2)
2. Apply the marketing mix to a case (C3)
   - nested point

- Synopsis pending
`;

describe("markdown → document blocks", () => {
  it("keeps headings, tables, ordered/bullet lists and bold markers", () => {
    const blocks = markdownToBlocks(MD);
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "heading", "table", "heading", "bulletList", "bulletList"]);
    const table = blocks[3];
    expect(table).toMatchObject({ type: "table", header: ["Field", "Entry", "Status"] });
    expect(table && table.type === "table" ? table.rows[1]?.[2] : "").toContain("[TO VERIFY");
    expect(blocks[5]).toMatchObject({ ordered: true });
    expect(blocks[5]?.type === "bulletList" ? blocks[5].items[1] : "").toContain("– nested point");
    expect(inlineRuns("a **b** c")).toEqual([{ text: "a ", bold: false }, { text: "b", bold: true }, { text: " c", bold: false }]);
    expect(pdfSafe("⚠️ Check")).toBe(" Check");
  });
});

describe("PDF engine", () => {
  it("renders a real multi-page A4 PDF with extractable text (Malay labels too)", async () => {
    const req = documentRequestSchema.parse({
      format: "pdf",
      title: "Table 4 — Principles of Marketing (DBA 4123)",
      documentType: "Table 4",
      language: "ms",
      orientation: "landscape",
      includeTableOfContents: true,
      blocks: [
        ...markdownToBlocks(MD),
        { type: "table", header: ["Week", "Topic", "CLO", "SLT (h)"], rows: Array.from({ length: 80 }, (_, i) => [`W${i + 1}`, `Topik ${i + 1}: Pemasaran digital`, "CLO1", "8"]) },
      ],
    });
    const bytes = await renderPdf(req, stamp);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const check = await checkFile(bytes, "pdf", req.title);
    expect(check.problems).toEqual([]);
    expect(check.pageCount).toBeGreaterThanOrEqual(4); // cover + contents + long table across pages
    const { getDocumentProxy, extractText } = await import("unpdf");
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true });
    const flat = Array.isArray(text) ? text.join(" ") : text;
    expect(flat).toContain("Halaman 2 daripada");
    expect(flat).toContain("Kandungan");
    expect(flat).toContain("[TO VERIFY: confirm with programme structure]");
    expect(flat).toContain("Topik 80");
  }, 30_000);

  it("rejects bad files and inconsistent content", async () => {
    expect((await checkFile(Buffer.from("hello"), "pdf", "x")).ok).toBe(false);
    expect((await checkFile(Buffer.alloc(0), "docx", "x")).ok).toBe(false);
    const req = documentRequestSchema.parse({ format: "pdf", title: "Bad table", blocks: [{ type: "table", header: ["A", "B"], rows: [["only one"]] }] });
    expect(checkContent(req).problems[0]).toMatch(/row 1 has 1 cells/);
    expect(documentRequestSchema.safeParse({ format: "exe", title: "x", blocks: [] }).success).toBe(false);
    expect(safeFileName("Table 4: DBA/4123 ✓", "pdf")).toBe("Table-4-DBA4123.pdf");
  });

  it("DOCX output from the same blocks is a valid OOXML zip", async () => {
    const bytes = await renderDocx({ title: "T", metadata: {}, blocks: markdownToBlocks(MD) });
    expect((await checkFile(bytes, "docx", "T")).ok).toBe(true);
  });
});

describe("document engine hardening (GF-M1)", () => {
  it("breaks very long words and renders the reviewer's worst case quickly", async () => {
    expect(pdfSafe("x".repeat(100)).split("​").map((p) => p.length)).toEqual([40, 40, 20]);
    const huge = "W".repeat(3900);
    const req = documentRequestSchema.parse({
      format: "pdf",
      title: "Stress test",
      blocks: [{ type: "table", header: Array.from({ length: 20 }, (_, i) => `C${i}`), rows: [Array.from({ length: 20 }, () => huge)] }],
    });
    const started = Date.now();
    const bytes = await renderPdf(req, stamp);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(Date.now() - started).toBeLessThan(10_000);
  }, 30_000);

  it("caps total document size", () => {
    const blocks = Array.from({ length: 60 }, () => ({ type: "paragraph", text: "y".repeat(3000) }));
    const r = documentRequestSchema.safeParse({ format: "pdf", title: "Too long", blocks });
    expect(r.success).toBe(false);
  });
});
