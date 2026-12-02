import type { DocBlock, Extracted, SheetData } from "./extract";

const MAX_OUT = 12_000;

export function colLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

const mdTable = (rows: string[][]) => {
  const w = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: w }, (_, i) => (r[i] ?? "").replace(/\|/g, "/").replace(/\n/g, " "));
  const [head, ...body] = rows;
  return [`| ${pad(head ?? []).join(" | ")} |`, `|${" --- |".repeat(w)}`, ...body.map((r) => `| ${pad(r).join(" | ")} |`)].join("\n");
};

export function renderBlock(b: DocBlock, i: number): string {
  if (b.t === "heading") return `[#${i}] ${"#".repeat(b.level)} ${b.text}`;
  if (b.t === "li") return `[#${i}] ${"  ".repeat(b.level)}${b.ordered ? "1." : "-"} ${b.text}`;
  if (b.t === "table") return `[#${i}] TABLE (${b.rows.length} rows × ${Math.max(...b.rows.map((r) => r.length))} cols)\n${mdTable(b.rows)}`;
  return `[#${i}] ${b.text}`;
}

/** Structure overview so the model can navigate large files without receiving everything. */
export function outline(e: Extracted): string {
  if (e.kind === "docx") {
    const lines = [`Word document: ${e.blocks.length} blocks${e.truncated ? " (truncated at the processing limit)" : ""}`];
    e.blocks.forEach((b, i) => {
      if (b.t === "heading") lines.push(`[#${i}] ${"  ".repeat(Math.max(0, b.level - 1))}${b.text}`);
      else if (b.t === "table") lines.push(`[#${i}] TABLE ${b.rows.length}×${Math.max(...b.rows.map((r) => r.length))} — first row: ${b.rows[0]?.slice(0, 6).join(" | ")}`);
    });
    return lines.join("\n").slice(0, MAX_OUT);
  }
  if (e.kind === "xlsx") {
    return [
      `Excel workbook: ${e.sheets.length} worksheet(s)`,
      ...e.sheets.map((s, i) => {
        const preview = s.rows.slice(0, 3).map((r, n) => `    R${n + 1}: ${r.filter(Boolean).slice(0, 8).join(" | ")}`).join("\n");
        return `Sheet ${i + 1} "${s.name}"${s.hidden ? " [HIDDEN]" : ""}${s.protected ? " [PROTECTED]" : ""}: ${s.rowCount} rows × ${s.colCount} cols, ${s.merges.length} merged ranges, ${s.formulas.length} formulas${s.truncated ? " (truncated at the processing limit)" : ""}\n${preview}`;
      }),
    ].join("\n").slice(0, MAX_OUT);
  }
  if (e.kind === "pdf") {
    return [
      `PDF: ${e.pages.length} page(s)${e.scanned ? " — LIMITED: very little extractable text (likely a scan; OCR is not available)" : ""}`,
      ...e.pages.slice(0, 80).map((p) => `p.${p.page}: ${p.text.split("\n").find((l) => l.trim().length > 3)?.trim().slice(0, 110) ?? "(no text)"}`),
    ].join("\n").slice(0, MAX_OUT);
  }
  return `Text file: ${e.text.length} characters`;
}

export interface SliceArgs {
  blockStart?: number;
  blockEnd?: number;
  sheet?: string;
  rowStart?: number;
  rowEnd?: number;
  pageStart?: number;
  pageEnd?: number;
}

function renderSheet(s: SheetData, rowStart: number, rowEnd: number): string {
  const start = Math.max(1, rowStart);
  const end = Math.min(rowEnd, s.rows.length, start + 79);
  const cols = Math.min(s.colCount, 60);
  const lines = [`Sheet "${s.name}" rows ${start}–${end} of ${s.rowCount} (columns A–${colLetter(cols)})${s.truncated ? " [sheet truncated at processing limit]" : ""}`];
  for (let r = start; r <= end; r++) {
    const cells = (s.rows[r - 1] ?? []).map((v, i) => (v ? `${colLetter(i + 1)}=${v}` : "")).filter(Boolean);
    if (cells.length) lines.push(`R${r}: ${cells.join(" | ")}`);
  }
  const inRange = s.formulas.filter((f) => {
    const row = Number(/\d+/.exec(f.ref)?.[0] ?? 0);
    return row >= start && row <= end;
  });
  if (inRange.length) lines.push("Formulas: " + inRange.slice(0, 80).map((f) => `${f.ref} ${f.formula} → ${f.result ?? "?"}`).join("; "));
  const merged = s.merges.filter((m) => {
    const row = Number(/\d+/.exec(m)?.[0] ?? 0);
    return row >= start && row <= end;
  });
  if (merged.length) lines.push(`Merged ranges: ${merged.slice(0, 60).join(", ")}`);
  return lines.join("\n");
}

export function slice(e: Extracted, a: SliceArgs): string {
  let out: string;
  if (e.kind === "docx") {
    const start = Math.max(0, a.blockStart ?? 0);
    const end = Math.min(e.blocks.length, a.blockEnd ?? start + 60);
    const lines: string[] = [];
    let size = 0;
    let i = start;
    for (; i < end; i++) {
      const line = renderBlock(e.blocks[i]!, i);
      if (size + line.length > MAX_OUT) break;
      lines.push(line);
      size += line.length;
    }
    out = `${lines.join("\n")}\n(blocks ${start}–${i - 1} of ${e.blocks.length}${i < end ? "; output limit reached — continue from block " + i : ""})`;
  } else if (e.kind === "xlsx") {
    const sheet = e.sheets.find((s) => s.name === a.sheet) ?? e.sheets[0];
    if (!sheet) return "The workbook has no worksheets.";
    out = renderSheet(sheet, a.rowStart ?? 1, a.rowEnd ?? (a.rowStart ?? 1) + 79);
  } else if (e.kind === "pdf") {
    const start = Math.max(1, a.pageStart ?? 1);
    const end = Math.min(e.pages.length, a.pageEnd ?? start + 2);
    const parts: string[] = [];
    let size = 0;
    for (let p = start; p <= end; p++) {
      const t = `--- page ${p} ---\n${e.pages[p - 1]?.text ?? ""}`;
      if (size + t.length > MAX_OUT) {
        parts.push(`(output limit reached — continue from page ${p})`);
        break;
      }
      parts.push(t);
      size += t.length;
    }
    out = parts.join("\n");
  } else {
    const start = a.blockStart ?? 0;
    out = e.text.slice(start, start + MAX_OUT) + (e.text.length > start + MAX_OUT ? `\n(continue from character ${start + MAX_OUT})` : "");
  }
  return out.slice(0, MAX_OUT + 400);
}
