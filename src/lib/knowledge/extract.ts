import { DOCX_MAX_UNCOMPRESSED_BYTES, KNOWLEDGE_MIME, PDF_MAX_PAGES, zipUncompressedSize, type KnowledgeMime } from "./files";

/** Extract plain text from an uploaded knowledge file. Heavy parsers are loaded lazily. */
export async function extractText(bytes: Uint8Array, mime: KnowledgeMime): Promise<string> {
  switch (mime) {
    case KNOWLEDGE_MIME.txt:
    case KNOWLEDGE_MIME.md:
      return new TextDecoder("utf-8").decode(bytes);
    case KNOWLEDGE_MIME.docx: {
      const declared = zipUncompressedSize(bytes);
      if (declared === null) throw new Error("The Word file is damaged or uses an unsupported format.");
      if (declared > DOCX_MAX_UNCOMPRESSED_BYTES) throw new Error("The Word file expands to more than 50 MB and was rejected.");
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      return result.value;
    }
    case KNOWLEDGE_MIME.pdf: {
      const { extractText: extractPdf, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      if (pdf.numPages > PDF_MAX_PAGES) throw new Error(`PDFs are limited to ${PDF_MAX_PAGES} pages.`);
      const { text } = await extractPdf(pdf, { mergePages: false });
      return (Array.isArray(text) ? text : [text]).join("\n\n");
    }
  }
}
