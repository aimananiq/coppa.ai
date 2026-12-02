import { z } from "zod";

export const QUEUE_NAMES = { exports: "coppa-exports", knowledge: "coppa-knowledge", mail: "coppa-mail" } as const;

export const exportJobSchema = z.object({
  jobRowId: z.uuid(),
  institutionId: z.uuid(),
  documentId: z.uuid(),
  version: z.number().int().positive(),
  format: z.enum(["docx", "xlsx"]),
});
export type ExportJobData = z.infer<typeof exportJobSchema>;

export function exportStoragePath(data: Pick<ExportJobData, "institutionId" | "documentId" | "version" | "format">): string {
  // Storage RLS requires the first path segment to be the institution id.
  return `${data.institutionId}/exports/${data.documentId}/v${data.version}.${data.format}`;
}

export const knowledgeJobSchema = z.object({
  sourceId: z.uuid(),
  institutionId: z.uuid(),
});

/** One job per source state: repeated clicks while a job is pending dedupe; a later failure allows a new attempt. */
export function knowledgeJobId(sourceId: string, stateStamp: string): string {
  return `${sourceId}-${new Date(stateStamp).getTime()}`;
}
export type KnowledgeJobData = z.infer<typeof knowledgeJobSchema>;

export const mailJobSchema = z.object({
  to: z.email(),
  subject: z.string().min(1).max(300),
  text: z.string().max(20000),
  html: z.string().max(60000),
});
export type MailJobData = z.infer<typeof mailJobSchema>;
