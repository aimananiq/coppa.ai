import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { renderDocx } from "@/lib/export/docx";
import { renderXlsx } from "@/lib/export/xlsx";
import { tiptapToBlocks, type ExportDocument } from "@/lib/export/model";
import { toExportDocument } from "@/lib/export/build";
import { exportStoragePath } from "@/lib/queue/jobs";

const sample: ExportDocument = {
  title: "BIT2023 Data Structures — Table 4",
  metadata: { Course: "BIT2023", Credits: "3" },
  blocks: [
    { type: "heading", level: 1, text: "Course Learning Outcomes" },
    { type: "paragraph", text: "Draft for review." },
    { type: "bulletList", items: ["CLO1", "CLO2"] },
    { type: "table", caption: "CLO-PLO Mapping", header: ["CLO", "PLO"], rows: [["CLO1", "PLO1"], ["CLO2"]] },
    { type: "table", caption: "CLO-PLO Mapping", header: ["X"], rows: [] },
  ],
};

describe("tiptapToBlocks", () => {
  it("converts headings, paragraphs, lists and tables", () => {
    const blocks = tiptapToBlocks({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Synopsis" }] },
        { type: "paragraph", content: [{ type: "text", text: "Hello " }, { type: "text", text: "world" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }] }] },
        {
          type: "table",
          content: [
            { type: "tableRow", content: [{ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }] }] },
            { type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "v" }] }] }] },
          ],
        },
      ],
    });
    expect(blocks).toEqual([
      { type: "heading", level: 2, text: "Synopsis" },
      { type: "paragraph", text: "Hello world" },
      { type: "bulletList", items: ["a"] },
      { type: "table", header: ["H"], rows: [["v"]] },
    ]);
  });

  it("toExportDocument labels drafts and versions", () => {
    const doc = toExportDocument({ title: "T", docType: "table4", version: 3, content: { type: "doc", content: [] } });
    expect(doc.metadata.Version).toBe("3");
    expect(doc.metadata.Status).toBe("Not approved");
    expect(doc.subtitle).toMatch(/requires academic review/);
  });

  it("toExportDocument marks only the approved version as approved", () => {
    const empty = { type: "doc", content: [] };
    expect(toExportDocument({ title: "T", docType: "x", version: 2, content: empty, approvedVersion: 2 }).metadata.Status).toBe("Approved");
    expect(toExportDocument({ title: "T", docType: "x", version: 3, content: empty, approvedVersion: 2 }).metadata.Status).toBe("Not approved");
  });
});

describe("exporters", () => {
  it("renders a valid .docx (zip) buffer", async () => {
    const buffer = await renderDocx(sample);
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it("renders an .xlsx with one sheet per table and unique sheet names", async () => {
    const buffer = await renderXlsx(sample);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(["Summary", "CLO-PLO Mapping", "CLO-PLO Mapping 2"]);
    const sheet = wb.getWorksheet("CLO-PLO Mapping")!;
    expect(sheet.getRow(1).values).toEqual([undefined, "CLO", "PLO"]);
    expect(sheet.getRow(3).getCell(2).value).toBe("");
  });

  it("rejects invalid documents", async () => {
    await expect(renderDocx({ title: "", metadata: {}, blocks: [] })).rejects.toThrow();
  });
});

describe("export jobs", () => {
  it("storage path starts with the institution id (required by storage RLS)", () => {
    const path = exportStoragePath({ institutionId: "inst", documentId: "doc", version: 2, format: "docx" });
    expect(path).toBe("inst/exports/doc/v2.docx");
  });
});
