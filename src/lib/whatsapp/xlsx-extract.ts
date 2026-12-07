/**
 * Extract text from an XLSX/XLSM workbook for the WhatsApp handler.
 * Returns tab-separated rows with sheet headers — suitable for LLM consumption.
 *
 * Uses the same cellText approach as src/lib/projects/extract.ts but fixes the
 * bug where cell.text returns "[object Object]" for formula cells.
 */

const MAX_SHEETS = 20;
const MAX_ROWS = 500;
const MAX_COLS = 40;
const DEFAULT_MAX_CHARS = 30_000;

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("richText" in o && Array.isArray(o.richText))
      return (o.richText as Array<{ text?: string }>).map((r) => r.text ?? "").join("");
    if ("result" in o) return cellText(o.result);
    if ("text" in o) return String(o.text ?? "");
    if ("error" in o) return String(o.error);
    return "";
  }
  return String(v);
}

/** Returns true if a cell.text value is usable (not the "[object Object]" bug). */
function isUsableText(t: string): boolean {
  return t !== "" && t !== "[object Object]";
}

export async function extractXlsxText(bytes: Uint8Array, maxChars: number = DEFAULT_MAX_CHARS): Promise<string> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as never);

  const parts: string[] = [];
  let totalChars = 0;

  for (const ws of wb.worksheets.slice(0, MAX_SHEETS)) {
    if (ws.state === "hidden" || ws.state === "veryHidden") continue;

    const rows: string[] = [`[Sheet: ${ws.name}]`];
    const maxRow = Math.min(ws.rowCount, MAX_ROWS);
    const maxCol = Math.min(ws.columnCount, MAX_COLS);

    for (let r = 1; r <= maxRow; r++) {
      const row = ws.getRow(r);
      const cells: string[] = [];
      let hasContent = false;

      for (let c = 1; c <= maxCol; c++) {
        const cell = row.getCell(c);
        const value = cell.value as unknown;

        // Fix: prefer cellText(value) for formula cells where cell.text is "[object Object]"
        let text: string;
        try {
          text = isUsableText(cell.text) ? cell.text : cellText(value);
        } catch {
          text = cellText(value);
        }

        const cleaned = text.replace(/\s+/g, " ").trim();
        cells.push(cleaned);
        if (cleaned) hasContent = true;
      }

      // Trim trailing empty cells
      while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();

      if (hasContent) {
        rows.push(cells.join("\t"));
        totalChars += cells.join("\t").length + 1;
        if (totalChars >= maxChars) break;
      }
    }

    parts.push(rows.join("\n"));
    if (totalChars >= maxChars) break;
  }

  return parts.join("\n\n");
}
