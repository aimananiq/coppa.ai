import "server-only";
import type { DocumentRequest, GeneratedFormat } from "./schema";
import { stripInline } from "./markdown";

export interface FileCheck {
  ok: boolean;
  pageCount: number | null;
  problems: string[];
}

/** Structural checks on the requested content (reported back to the agent so it can fix and retry). */
export function checkContent(req: DocumentRequest): { problems: string[]; toVerify: number } {
  const problems: string[] = [];
  let toVerify = 0;
  req.blocks.forEach((b, i) => {
    const texts = b.type === "table" ? [...b.header, ...b.rows.flat(), b.caption ?? ""] : b.type === "bulletList" ? b.items : [b.text];
    for (const t of texts) toVerify += (t.match(/\[TO VERIFY/g) ?? []).length;
    if (b.type === "table") {
      b.rows.forEach((r, j) => {
        if (r.length !== b.header.length) problems.push(`Block ${i + 1} (table): row ${j + 1} has ${r.length} cells but the header has ${b.header.length}.`);
      });
      if (b.rows.length === 0) problems.push(`Block ${i + 1} (table) has a header but no rows.`);
    }
    if (b.type === "bulletList" && b.items.length === 0) problems.push(`Block ${i + 1} (list) is empty.`);
  });
  if (!req.blocks.some((b) => b.type !== "heading")) problems.push("The document has headings but no content.");
  return { problems, toVerify };
}

const SIGNATURES: Record<GeneratedFormat, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  docx: [0x50, 0x4b, 0x03, 0x04], // ZIP (OOXML)
  xlsx: [0x50, 0x4b, 0x03, 0x04],
};

/** Inspect the produced bytes: signature, size and — for PDFs — page count and that the title is extractable text. */
export async function checkFile(bytes: Buffer, format: GeneratedFormat, title: string): Promise<FileCheck> {
  const problems: string[] = [];
  if (bytes.length === 0) return { ok: false, pageCount: null, problems: ["The file is empty."] };
  if (!SIGNATURES[format].every((byte, i) => bytes[i] === byte)) problems.push(`The file does not have a valid ${format.toUpperCase()} signature.`);
  let pageCount: number | null = null;
  if (format === "pdf" && problems.length === 0) {
    try {
      const { getDocumentProxy, extractText } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      pageCount = pdf.numPages;
      const { text } = await extractText(pdf, { mergePages: true });
      const flat = (Array.isArray(text) ? text.join(" ") : text).replace(/\s+/g, " ");
      const probe = stripInline(title).replace(/\s+/g, " ").slice(0, 40).trim();
      if (pageCount < 2) problems.push("The PDF has fewer pages than expected (cover + content).");
      if (probe && !flat.includes(probe.replace(/[\p{Extended_Pictographic}️‍]/gu, "").trim())) {
        problems.push("The PDF text could not be verified (title not found in extracted text).");
      }
    } catch {
      problems.push("The PDF could not be parsed.");
    }
  }
  return { ok: problems.length === 0, pageCount, problems };
}
