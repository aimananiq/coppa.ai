export const KNOWLEDGE_MAX_BYTES = 10 * 1024 * 1024;
export const KNOWLEDGE_MAX_CHARS = 2_000_000;

export const KNOWLEDGE_MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
} as const;
export type KnowledgeMime = (typeof KNOWLEDGE_MIME)[keyof typeof KNOWLEDGE_MIME];

/**
 * Determine the file type from its content (magic bytes) and extension together.
 * The browser-supplied MIME type is never trusted. Returns null if unsupported or inconsistent.
 */
export function detectKnowledgeType(bytes: Uint8Array, fileName: string): KnowledgeMime | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const startsWith = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (ext === "pdf") return startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]) ? KNOWLEDGE_MIME.pdf : null; // %PDF-
  if (ext === "docx") return startsWith([0x50, 0x4b, 0x03, 0x04]) ? KNOWLEDGE_MIME.docx : null; // PK zip
  if (ext === "txt" || ext === "md") {
    // Must be valid UTF-8 text without NUL bytes.
    if (bytes.includes(0)) return null;
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return null;
    }
    return ext === "md" ? KNOWLEDGE_MIME.md : KNOWLEDGE_MIME.txt;
  }
  return null;
}

/** Max uncompressed size of a DOCX (zip) before parsing — zip-bomb guard. */
export const DOCX_MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
export const PDF_MAX_PAGES = 500;

/**
 * Safe storage object name: <institution>/knowledge/<uuid>-<sanitised name>.
 * Must satisfy the DB CHECK knowledge_sources_path_exact (no "..", safe charset, ≤100 chars).
 */
export function knowledgeStoragePath(institutionId: string, id: string, fileName: string): string {
  const base =
    fileName
      .normalize("NFKD")
      .replace(/[^A-Za-z0-9_.-]+/g, "_")
      .replace(/\.{2,}/g, ".")
      .replace(/_+/g, "_")
      .replace(/^[.-]+/, "")
      .slice(-100) || "file";
  return `${institutionId}/knowledge/${id}-${/^[A-Za-z0-9_]/.test(base) ? base : `f${base}`.slice(0, 100)}`;
}

const SAFE_PATH = /^[0-9a-f-]{36}\/knowledge\/[0-9a-f-]{36}-[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;

/** Defence in depth for the worker: the path must be a plain object inside the institution's knowledge folder. */
export function isSafeKnowledgePath(path: string, institutionId: string, sourceId: string): boolean {
  return SAFE_PATH.test(path) && !path.includes("..") && path.startsWith(`${institutionId}/knowledge/${sourceId}-`);
}

/**
 * Sum the uncompressed sizes declared in a zip's central directory without inflating anything.
 * Returns null if the archive is malformed or uses ZIP64 (rejected).
 */
export function zipUncompressedSize(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End of central directory record: signature 0x06054b50, within the last 64 KiB + 22 bytes.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const entries = view.getUint16(eocd + 10, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (entries === 0xffff || cdOffset === 0xffffffff || cdOffset >= bytes.length) return null;
  let total = 0;
  let p = cdOffset;
  for (let n = 0; n < entries; n += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) return null;
    const size = view.getUint32(p + 24, true);
    if (size === 0xffffffff) return null;
    total += size;
    p += 46 + view.getUint16(p + 28, true) + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return total;
}
