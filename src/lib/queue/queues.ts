import "server-only";
import { Queue } from "bullmq";
import { getRedis } from "./connection";
import { QUEUE_NAMES, exportJobSchema, knowledgeJobSchema, mailJobSchema, projectDocJobSchema, type ExportJobData, type KnowledgeJobData, type MailJobData, type ProjectDocJobData } from "./jobs";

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

let knowledgeQueue: Queue<KnowledgeJobData> | null = null;

export async function enqueueKnowledge(data: KnowledgeJobData, jobId: string): Promise<void> {
  const parsed = knowledgeJobSchema.parse(data);
  knowledgeQueue ??= new Queue<KnowledgeJobData>(QUEUE_NAMES.knowledge, {
    connection: getRedis(),
    defaultJobOptions: { attempts: 2, backoff: { type: "exponential", delay: 3000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  // BullMQ ignores re-adds of an existing job id, so callers derive the id from the source's state.
  await knowledgeQueue.add("ingest", parsed, { jobId });
}

let mailQueue: Queue<MailJobData> | null = null;

/** Fails fast when Redis is not ready so callers can fall back to inline sending. */
export async function enqueueMail(data: MailJobData): Promise<void> {
  const parsed = mailJobSchema.parse(data);
  const redis = getRedis();
  if (redis.status !== "ready") {
    if (redis.status === "wait") await Promise.race([redis.connect(), new Promise((_, r) => setTimeout(() => r(new Error("redis connect timeout")), 1000))]);
    // Status changed during the await above; re-read it (TypeScript narrowed the earlier check).
    if ((redis.status as string) !== "ready") throw new Error("queue unavailable");
  }
  mailQueue ??= new Queue<MailJobData>(QUEUE_NAMES.mail, {
    connection: redis,
    defaultJobOptions: { attempts: 5, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  await mailQueue.add("send", parsed);
}

let projectDocQueue: Queue<ProjectDocJobData> | null = null;

export async function enqueueProjectDocument(data: ProjectDocJobData, jobId: string): Promise<void> {
  const parsed = projectDocJobSchema.parse(data);
  projectDocQueue ??= new Queue<ProjectDocJobData>(QUEUE_NAMES.projectDocs, {
    connection: getRedis(),
    defaultJobOptions: { attempts: 2, backoff: { type: "exponential", delay: 3000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  await projectDocQueue.add("process", parsed, { jobId });
}
