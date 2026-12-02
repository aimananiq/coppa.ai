import { z } from "zod";
import { blockSchema } from "@/lib/export/model";

export const GENERATED_FORMATS = ["pdf", "docx", "xlsx"] as const;
export type GeneratedFormat = (typeof GENERATED_FORMATS)[number];

export const CONTENT_TYPES: Record<GeneratedFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const MAX_TEXT = 4000;
/** Total content bound per document (security review GF-M1). */
export const MAX_TOTAL_CHARS = 150_000;
const limitedBlock = blockSchema.superRefine((b, ctx) => {
  const texts =
    b.type === "table" ? [b.caption ?? "", ...b.header, ...b.rows.flat()] : b.type === "bulletList" ? b.items : [b.text];
  if (texts.some((t) => t.length > MAX_TEXT)) ctx.addIssue({ code: "custom", message: `Text longer than ${MAX_TEXT} characters` });
  if (b.type === "table" && b.rows.length > 400) ctx.addIssue({ code: "custom", message: "Table has more than 400 rows" });
  if (b.type === "table" && b.header.length > 20) ctx.addIssue({ code: "custom", message: "Table has more than 20 columns" });
});

/** What an agent (or the message exporter) asks the document engine to produce. */
function requestSchema(limits: { blocks: number; chars: number }) {
  return z.object({
  format: z.enum(GENERATED_FORMATS),
  title: z.string().trim().min(3).max(200),
  subtitle: z.string().trim().max(300).optional(),
  documentType: z.string().trim().max(60).optional(),
  language: z.enum(["en", "ms", "bilingual"]).default("en"),
  orientation: z.enum(["portrait", "landscape"]).default("portrait"),
  includeTableOfContents: z.boolean().default(false),
  blocks: z
    .array(limitedBlock)
    .min(1)
    .max(limits.blocks)
    .refine((blocks) => JSON.stringify(blocks).length <= limits.chars, `The document is longer than ${limits.chars} characters; split it into several documents.`),
  });
}
export const documentRequestSchema = requestSchema({ blocks: 600, chars: MAX_TOTAL_CHARS });
/** Textbooks are compiled server-side from the user's own generated chapters (never from arbitrary input). */
export const bookRequestSchema = requestSchema({ blocks: 8000, chars: 3_000_000 });
export type DocumentRequest = z.infer<typeof documentRequestSchema>;

/** Context stamped on every generated document (never supplied by the model). */
export interface DocumentStamp {
  institutionName: string;
  agentName: string | null;
  authorName: string | null;
  generatedAt: Date;
  /** Shown on the cover and in the footer; generated files are always drafts for academic review. */
  status: string;
}

/** Card returned to the chat UI and stored in message metadata (no storage paths, no URLs that bypass auth). */
export interface GeneratedFileCard {
  id: string;
  title: string;
  fileName: string;
  format: GeneratedFormat;
  sizeBytes: number;
  pageCount: number | null;
  documentType: string | null;
}

export function safeFileName(title: string, format: GeneratedFormat): string {
  const base = title
    .normalize("NFKD")
    .replace(/[^\w\s.-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${base || "document"}.${format}`;
}
