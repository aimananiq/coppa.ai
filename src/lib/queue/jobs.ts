import { z } from "zod";

export const QUEUE_NAMES = { exports: "coppa-exports" } as const;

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
