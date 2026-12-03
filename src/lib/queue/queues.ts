import "server-only";
import { Queue } from "bullmq";
import { getRedis, queuePrefix } from "./connection";
import { QUEUE_NAMES, exportJobSchema, knowledgeJobSchema, mailJobSchema, projectDocJobSchema, generationJobSchema, whatsappJobSchema, type GenerationJobData, type ExportJobData, type KnowledgeJobData, type MailJobData, type ProjectDocJobData, type WhatsAppJobData } from "./jobs";

let exportQueue: Queue<ExportJobData> | null = null;

function getExportQueue(): Queue<ExportJobData> {
  if (!exportQueue) {
    exportQueue = new Queue<ExportJobData>(QUEUE_NAMES.exports, {
      connection: getRedis(), prefix: queuePrefix(),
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
    connection: getRedis(), prefix: queuePrefix(),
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
    connection: redis, prefix: queuePrefix(),
    defaultJobOptions: { attempts: 5, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  await mailQueue.add("send", parsed);
}

let projectDocQueue: Queue<ProjectDocJobData> | null = null;

export async function enqueueProjectDocument(data: ProjectDocJobData, jobId: string): Promise<void> {
  const parsed = projectDocJobSchema.parse(data);
  projectDocQueue ??= new Queue<ProjectDocJobData>(QUEUE_NAMES.projectDocs, {
    connection: getRedis(), prefix: queuePrefix(),
    defaultJobOptions: { attempts: 2, backoff: { type: "exponential", delay: 3000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  await projectDocQueue.add("process", parsed, { jobId });
}

let generationQueue: Queue<GenerationJobData> | null = null;

/** The engine itself retries, checkpoints and resumes, so BullMQ makes a single attempt per job. */
export async function enqueueGeneration(data: GenerationJobData): Promise<void> {
  const parsed = generationJobSchema.parse(data);
  generationQueue ??= new Queue<GenerationJobData>(QUEUE_NAMES.generation, {
    connection: getRedis(), prefix: queuePrefix(),
    defaultJobOptions: { attempts: 1, removeOnComplete: 500, removeOnFail: 2000 },
  });
  // One job per (book, action, chapter) while it is waiting or running: double clicks and retries do not stack up jobs.
  // A finished job with the same id is removed first, otherwise BullMQ would silently ignore a legitimate resume.
  const jobId = `${parsed.textbookId}-${parsed.action}-${parsed.chapterId ?? "all"}`;
  const existing = await generationQueue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state === "waiting" || state === "active" || state === "delayed" || state === "prioritized") return;
    await existing.remove().catch(() => undefined);
  }
  await generationQueue.add(parsed.action, parsed, { jobId });
}

let whatsappQueue: Queue<WhatsAppJobData> | null = null;

export async function enqueueWhatsApp(data: WhatsAppJobData): Promise<void> {
  const parsed = whatsappJobSchema.parse(data);
  whatsappQueue ??= new Queue<WhatsAppJobData>(QUEUE_NAMES.whatsapp, {
    connection: getRedis(), prefix: queuePrefix(),
    defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 3000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  await whatsappQueue.add("message", parsed, { jobId: parsed.messageId || undefined });
}
