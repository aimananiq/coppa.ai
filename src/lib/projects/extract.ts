import { zipUncompressedSize } from "../knowledge/files";
import { PROJECT_MIME, PROJECT_UNCOMPRESSED_MAX, type ProjectMime } from "./files";

/**
 * Structure-preserving extraction. Runs inside an isolated worker thread (relative imports only).
 * Complex academic spreadsheets are NOT flattened: worksheets, cell grids, formulas and merged cells are kept.
 */
export type DocBlock =
  | { t: "heading"; level: number; text: string }
  | { t: "p"; text: string }
  | { t: "li"; text: string; level: number; ordered: boolean }
  | { t: "table"; rows: string[][] };

export interface SheetData {
  name: string;
  hidden: boolean;
  protected: boolean;
  rowCount: number;
  colCount: number;
  merges: string[];
  /** rows[i] is spreadsheet row i + 1; cells are display text ("" when empty). */
  rows: string[][];
  formulas: Array<{ ref: string; formula: string; result: string | null }>;
  truncated: boolean;
}

export type Extracted =
  | { kind: "docx"; blocks: DocBlock[]; truncated: boolean }
  | { kind: "xlsx"; sheets: SheetData[] }
  | { kind: "pdf"; pages: Array<{ page: number; text: string }>; scanned: boolean }
  | { kind: "text"; text: string };

export const LIMITS = { blocks: 6000, tableRows: 600, tableCols: 30, textPerBlock: 5000, sheets: 40, sheetRows: 1500, sheetCols: 60, formulas: 3000, pdfPages: 500, textChars: 1_500_000 };

const clip = (s: string, n = LIMITS.textPerBlock) => (s.length > n ? `${s.slice(0, n)}…` : s);
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

// --- DOCX ---------------------------------------------------------------------------------------------------------
interface MNode {
  type: string;
  value?: string;
  children?: MNode[];
  styleName?: string;
  numbering?: { level?: string | number; isOrdered?: boolean } | null;
}

function textOf(n: MNode): string {
  if (n.type === "text") return n.value ?? "";
  if (n.type === "tab") return " ";
  if (n.type === "break") return "\n";
  return (n.children ?? []).map(textOf).join("");
}

function walkDocx(nodes: MNode[], out: DocBlock[], state: { truncated: boolean }) {
  for (const n of nodes) {
    if (out.length >= LIMITS.blocks) {
      state.truncated = true;
      return;
    }
    if (n.type === "paragraph") {
      const text = clean(textOf(n));
      if (!text) continue;
      const style = (n.styleName ?? "").toLowerCase();
      const heading = /^(heading|tajuk)\s*(\d)/.exec(style);
      if (heading) out.push({ t: "heading", level: Math.min(Number(heading[2]), 6), text: clip(text) });
      else if (style === "title" || style === "subtitle") out.push({ t: "heading", level: 1, text: clip(text) });
      else if (n.numbering) out.push({ t: "li", text: clip(text), level: Number(n.numbering.level ?? 0) || 0, ordered: Boolean(n.numbering.isOrdered) });
      else out.push({ t: "p", text: clip(text) });
    } else if (n.type === "table") {
      const rows: string[][] = [];
      for (const row of (n.children ?? []).filter((r) => r.type === "tableRow").slice(0, LIMITS.tableRows)) {
        rows.push((row.children ?? []).filter((c) => c.type === "tableCell").slice(0, LIMITS.tableCols).map((c) => clip(clean(textOf(c)), 1500)));
      }
      if (rows.length) out.push({ t: "table", rows });
    } else if (n.children) {
      walkDocx(n.children, out, state);
    }
  }
}

async function extractDocx(bytes: Uint8Array): Promise<Extracted> {
  const declared = zipUncompressedSize(bytes);
  if (declared === null) throw new Error("The Word file is damaged or uses an unsupported format.");
  if (declared > PROJECT_UNCOMPRESSED_MAX) throw new Error("The Word file expands to more than 100 MB and was rejected.");
  const mammoth = await import("mammoth");
  let tree: MNode | null = null;
  await mammoth.convertToHtml(
    { buffer: Buffer.from(bytes) },
    { transformDocument: ((doc: MNode) => ((tree = doc), doc)) as never },
  );
  const blocks: DocBlock[] = [];
  const state = { truncated: false };
  walkDocx(((tree as MNode | null)?.children ?? []) as MNode[], blocks, state);
  return { kind: "docx", blocks, truncated: state.truncated };
}

// --- XLSX ---------------------------------------------------------------------------------------------------------
function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("richText" in o && Array.isArray(o.richText)) return (o.richText as Array<{ text?: string }>).map((r) => r.text ?? "").join("");
    if ("result" in o) return cellText(o.result);
    if ("text" in o) return String(o.text ?? "");
    if ("error" in o) return String(o.error);
    return "";
  }
  return String(v);
}

async function extractXlsx(bytes: Uint8Array): Promise<Extracted> {
  const declared = zipUncompressedSize(bytes);
  if (declared === null) throw new Error("The Excel file is damaged or uses an unsupported format.");
  if (declared > PROJECT_UNCOMPRESSED_MAX) throw new Error("The Excel file expands to more than 100 MB and was rejected.");
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as never);
  const sheets: SheetData[] = [];
  let formulaCount = 0;
  for (const ws of wb.worksheets.slice(0, LIMITS.sheets)) {
    const rowCount = ws.rowCount;
    const colCount = ws.columnCount;
    const maxRow = Math.min(rowCount, LIMITS.sheetRows);
    const maxCol = Math.min(colCount, LIMITS.sheetCols);
    const rows: string[][] = [];
    const formulas: SheetData["formulas"] = [];
    for (let r = 1; r <= maxRow; r++) {
      const row = ws.getRow(r);
      const cells: string[] = Array.from({ length: maxCol }, () => "");
      row.eachCell({ includeEmpty: false }, (cell, c) => {
        if (c > maxCol) return;
        const value = cell.value as unknown;
        // cell.text returns "[object Object]" for formula cells — prefer cellText(value) in that case.
        let display: string;
        try {
          display = cell.text !== "[object Object]" && cell.text ? cell.text : cellText(value);
        } catch {
          display = cellText(value);
        }
        cells[c - 1] = clip(clean(display), 1500);
        if (value && typeof value === "object" && ("formula" in (value as object) || "sharedFormula" in (value as object)) && formulaCount < LIMITS.formulas) {
          const f = value as { formula?: string; sharedFormula?: string; result?: unknown };
          formulas.push({ ref: cell.address, formula: clip(f.formula ?? `=shared(${f.sharedFormula})`, 500), result: f.result === undefined ? null : clip(cellText(f.result), 200) });
          formulaCount += 1;
        }
      });
      rows.push(cells);
    }
    while (rows.length > 0 && rows[rows.length - 1]!.every((c) => c === "")) rows.pop();
    const merges = ((ws.model as { merges?: string[] }).merges ?? []).slice(0, 500);
    sheets.push({
      name: ws.name,
      hidden: ws.state === "hidden" || ws.state === "veryHidden",
      protected: Boolean((ws as unknown as { sheetProtection?: unknown }).sheetProtection),
      rowCount,
      colCount,
      merges,
      rows,
      formulas,
      truncated: rowCount > maxRow || colCount > maxCol,
    });
  }
  return { kind: "xlsx", sheets };
}

// --- PDF / text -----------------------------------------------------------------------------------------------------
async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  if (pdf.numPages > LIMITS.pdfPages) throw new Error(`PDFs are limited to ${LIMITS.pdfPages} pages.`);
  const { text } = await extractText(pdf, { mergePages: false });
  const list = Array.isArray(text) ? text : [text];
  const pages = list.map((t, i) => ({ page: i + 1, text: t.replace(/[ \t]+\n/g, "\n").trim().slice(0, 20000) }));
  const chars = pages.reduce((n, p) => n + p.text.length, 0);
  return { kind: "pdf", pages, scanned: pages.length > 0 && chars / pages.length < 25 };
}

export async function extractStructured(bytes: Uint8Array, mime: ProjectMime): Promise<Extracted> {
  switch (mime) {
    case PROJECT_MIME.docx:
      return extractDocx(bytes);
    case PROJECT_MIME.xlsx:
      return extractXlsx(bytes);
    case PROJECT_MIME.pdf:
      return extractPdf(bytes);
    default: {
      const text = new TextDecoder("utf-8").decode(bytes);
      return { kind: "text", text: text.slice(0, LIMITS.textChars) };
    }
  }
}
