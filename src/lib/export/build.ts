import { tiptapToBlocks, type ExportDocument, type PmNode } from "./model";
import { renderDocx } from "./docx";
import { renderXlsx } from "./xlsx";

export const EXPORT_CONTENT_TYPES = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;
export type ExportFormat = keyof typeof EXPORT_CONTENT_TYPES;

export function toExportDocument(input: { title: string; docType: string; version: number; content: unknown }): ExportDocument {
  return {
    title: input.title,
    subtitle: "Draft generated with COPPA.ai — requires academic review before submission",
    metadata: { "Document type": input.docType, Version: String(input.version) },
    blocks: tiptapToBlocks(input.content as PmNode),
  };
}

export function renderExport(doc: ExportDocument, format: ExportFormat): Promise<Buffer> {
  return format === "docx" ? renderDocx(doc) : renderXlsx(doc);
}
