import { inflateRawSync } from "node:zlib";

/**
 * Minimal, bounded XLSX reader for attainment imports (P4-F1).
 *
 * - Decompresses only the parts it needs with a HARD output cap (zlib maxOutputLength),
 *   never trusting the sizes an archive declares about itself.
 * - Parses the first worksheet in a single linear pass and stops at the row limit.
 * - Rejects cells beyond the column limit instead of allocating for them.
 */

export const XLSX_LIMITS = {
  maxPartBytes: 20 * 1024 * 1024,
  maxTotalBytes: 30 * 1024 * 1024,
  maxRows: 5001, // header + 5000 students
  maxColumns: 200,
} as const;

export class XlsxReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XlsxReadError";
  }
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

function listEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new XlsxReadError("The file is not a valid .xlsx workbook.");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const entries = new Map<string, ZipEntry>();
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) throw new XlsxReadError("The workbook is damaged.");
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    if (compressedSize === 0xffffffff || localOffset === 0xffffffff) throw new XlsxReadError("ZIP64 workbooks are not supported.");
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { name, method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

class Budget {
  used = 0;
  take(n: number) {
    this.used += n;
    if (this.used > XLSX_LIMITS.maxTotalBytes) throw new XlsxReadError("The workbook expands too much to process.");
  }
}

function readPart(bytes: Uint8Array, entries: Map<string, ZipEntry>, name: string, budget: Budget): string | null {
  const e = entries.get(name);
  if (!e) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (e.localOffset + 30 > bytes.length || view.getUint32(e.localOffset, true) !== 0x04034b50) throw new XlsxReadError("The workbook is damaged.");
  const start = e.localOffset + 30 + view.getUint16(e.localOffset + 26, true) + view.getUint16(e.localOffset + 28, true);
  const data = bytes.subarray(start, start + e.compressedSize);
  let out: Buffer;
  if (e.method === 0) {
    out = Buffer.from(data);
    if (out.length > XLSX_LIMITS.maxPartBytes) throw new XlsxReadError("The workbook expands too much to process.");
  } else if (e.method === 8) {
    try {
      out = inflateRawSync(data, { maxOutputLength: XLSX_LIMITS.maxPartBytes });
    } catch (err) {
      const code = (err as { code?: string }).code;
      throw new XlsxReadError(code === "ERR_BUFFER_TOO_LARGE" ? "The workbook expands too much to process." : "The workbook is damaged.");
    }
  } else {
    throw new XlsxReadError("Unsupported compression in workbook.");
  }
  budget.take(out.length);
  return out.toString("utf8");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g: string) => {
    if (g[0] === "#") {
      const code = g[1] === "x" || g[1] === "X" ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[g.toLowerCase()] ?? m;
  });
}

function textRuns(xml: string): string {
  let out = "";
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += decodeXml(m[1] ?? "");
  return out;
}

/** "A1" → 0, "Z" → 25, "AA" → 26 */
export function columnIndex(ref: string): number {
  const letters = /^([A-Z]{1,3})/.exec(ref)?.[1];
  if (!letters) return -1;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function firstSheetPath(bytes: Uint8Array, entries: Map<string, ZipEntry>, budget: Budget): string {
  const workbook = readPart(bytes, entries, "xl/workbook.xml", budget);
  const rels = readPart(bytes, entries, "xl/_rels/workbook.xml.rels", budget);
  const rid = workbook && /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  if (rid && rels) {
    for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const attrs = m[1] ?? "";
      if (new RegExp(`\\bId="${rid.replace(/[^\w-]/g, "")}"`).test(attrs)) {
        const target = /\bTarget="([^"]+)"/.exec(attrs)?.[1];
        if (target) {
          const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
          if (/^xl\/worksheets\/[\w.-]+\.xml$/.test(path)) return path;
        }
      }
    }
  }
  if (entries.has("xl/worksheets/sheet1.xml")) return "xl/worksheets/sheet1.xml";
  throw new XlsxReadError("The workbook has no worksheet.");
}

/** Read the first worksheet as rows of primitive values (strings, numbers, booleans, null). */
export function readFirstSheetBounded(bytes: Uint8Array): unknown[][] {
  const budget = new Budget();
  const entries = listEntries(bytes);
  const sheetPath = firstSheetPath(bytes, entries, budget);

  const shared: string[] = [];
  const sst = readPart(bytes, entries, "xl/sharedStrings.xml", budget);
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textRuns(m[1] ?? ""));

  const sheet = readPart(bytes, entries, sheetPath, budget);
  if (!sheet) throw new XlsxReadError("The workbook has no worksheet.");

  const rows: unknown[][] = [];
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  for (const rm of sheet.matchAll(rowRe)) {
    const rAttr = /\br="(\d+)"/.exec(rm[1] ?? "")?.[1];
    const rowIndex = rAttr ? Number(rAttr) - 1 : rows.length;
    if (rowIndex >= XLSX_LIMITS.maxRows) throw new XlsxReadError(`At most ${XLSX_LIMITS.maxRows - 1} student rows are supported.`);
    const body = rm[2];
    if (!body) continue;
    const values: unknown[] = [];
    for (const cm of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const col = ref ? columnIndex(ref) : values.length;
      if (col < 0 || col >= XLSX_LIMITS.maxColumns) throw new XlsxReadError(`At most ${XLSX_LIMITS.maxColumns} columns are supported.`);
      const type = /\bt="(\w+)"/.exec(attrs)?.[1];
      const inner = cm[2] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let value: unknown = null;
      if (type === "s") value = v !== undefined ? (shared[Number(v)] ?? null) : null;
      else if (type === "inlineStr") value = textRuns(inner);
      else if (type === "str") value = v !== undefined ? decodeXml(v) : null;
      else if (type === "b") value = v === "1";
      else if (type === "e") value = null;
      else if (v !== undefined) {
        const num = Number(v);
        value = Number.isFinite(num) ? num : null;
      }
      values[col] = value;
    }
    rows[rowIndex] = Array.from(values, (x) => (x === undefined ? null : x));
  }
  return Array.from(rows, (r) => r ?? []);
}
