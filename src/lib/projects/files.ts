import { zipUncompressedSize } from "../knowledge/files";

export const PROJECT_DOC_MAX_BYTES = 15 * 1024 * 1024;
export const PROJECT_MAX_DOCUMENTS = 40;
export const PROJECT_UNCOMPRESSED_MAX = 100 * 1024 * 1024;

export const PROJECT_MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  md: "text/markdown",
} as const;
export type ProjectMime = (typeof PROJECT_MIME)[keyof typeof PROJECT_MIME];

export { PROJECT_ACCEPT } from "./files-client";

export type DetectResult = { ok: true; mime: ProjectMime } | { ok: false; message: string };

/** Type from content (magic bytes) + extension; the browser MIME type is never trusted. */
export function detectProjectDocType(bytes: Uint8Array, fileName: string): DetectResult {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (ext === "doc" || ext === "xls") {
    return { ok: false, message: "Legacy .doc/.xls files cannot be converted on this server yet. Save the file as .docx or .xlsx and upload it again." };
  }
  if (ext === "pdf") return starts([0x25, 0x50, 0x44, 0x46, 0x2d]) ? { ok: true, mime: PROJECT_MIME.pdf } : { ok: false, message: "This file is not a valid PDF." };
  if (ext === "docx" || ext === "xlsx") {
    if (!starts([0x50, 0x4b, 0x03, 0x04])) return { ok: false, message: `This file is not a valid .${ext} document.` };
    const size = zipUncompressedSize(bytes);
    if (size === null) return { ok: false, message: `This .${ext} file is damaged or uses an unsupported format.` };
    if (size > PROJECT_UNCOMPRESSED_MAX) return { ok: false, message: `This .${ext} file expands to more than 100 MB and was rejected.` };
    return { ok: true, mime: ext === "docx" ? PROJECT_MIME.docx : PROJECT_MIME.xlsx };
  }
  if (ext === "txt" || ext === "md") {
    if (bytes.includes(0)) return { ok: false, message: "This file is not plain text." };
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { ok: false, message: "Text files must be UTF-8 encoded." };
    }
    return { ok: true, mime: ext === "md" ? PROJECT_MIME.md : PROJECT_MIME.txt };
  }
  return { ok: false, message: "Upload a Word (.docx), Excel (.xlsx), PDF, plain text or Markdown file." };
}

/** Safe object name: <institution>/<user>/<document id>.<ext> (ids only — the original name is never in the path). */
export function projectStoragePath(institutionId: string, userId: string, id: string, mime: ProjectMime): string {
  const ext = mime === PROJECT_MIME.pdf ? "pdf" : mime === PROJECT_MIME.docx ? "docx" : mime === PROJECT_MIME.xlsx ? "xlsx" : mime === PROJECT_MIME.md ? "md" : "txt";
  return `${institutionId}/${userId}/${id}.${ext}`;
}

const SAFE_PROJECT_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|docx|xlsx|txt|md)$/;
export function isSafeProjectPath(path: string, institutionId: string, userId: string, docId: string): boolean {
  return SAFE_PROJECT_PATH.test(path) && path.startsWith(`${institutionId}/${userId}/${docId}.`);
}
