import "server-only";
import { Queue } from "bullmq";
import { getRedis } from "./connection";
import { QUEUE_NAMES, exportJobSchema, type ExportJobData } from "./jobs";

let exportQueue: Queue<ExportJobData> | null = null;

function getExportQueue(): Queue<ExportJobData> {
  if (!exportQueue) {
    exportQueue = new Queue<ExportJobData>(QUEUE_NAMES.exports, {
      connection: getRedis(),
      defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000, removeOnFail: 5000 },
    });
  }
  return exportQueue;
}

export async function enqueueExport(data: ExportJobData): Promise<void> {
  const parsed = exportJobSchema.parse(data);
  await getExportQueue().add("export", parsed, { jobId: parsed.jobRowId });
}
