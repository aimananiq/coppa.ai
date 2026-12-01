/**
 * Background worker: `pnpm worker`. Processes document export jobs from Redis
 * (BullMQ), renders DOCX/XLSX, uploads to Supabase Storage and updates the
 * `jobs` row. Uses the service-role client — job payloads are validated and
 * the document is re-checked against the job's institution before use.
 */
import { Worker } from "bullmq";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getRedis } from "@/lib/queue/connection";
import { QUEUE_NAMES, exportJobSchema, exportStoragePath, type ExportJobData, type KnowledgeJobData } from "@/lib/queue/jobs";
import { processKnowledge } from "./knowledge";
import { EXPORT_CONTENT_TYPES, renderExport, toExportDocument } from "@/lib/export/build";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error("[worker] NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required");
  process.exit(1);
}
const supabase = createClient<Database>(url, secret, { auth: { persistSession: false } });

async function processExport(raw: ExportJobData) {
  const data = exportJobSchema.parse(raw);
  await supabase.from("jobs").update({ status: "running" }).eq("id", data.jobRowId);

  const { data: doc, error: docError } = await supabase
    .from("documents")
    .select("id, title, doc_type, institution_id, approved_version")
    .eq("id", data.documentId)
    .eq("institution_id", data.institutionId)
    .single();
  if (docError || !doc) throw new Error(`Document not found for institution: ${docError?.message ?? "missing"}`);

  const { data: version, error: versionError } = await supabase
    .from("document_versions")
    .select("content, version")
    .eq("document_id", data.documentId)
    .eq("version", data.version)
    .single();
  if (versionError || !version) throw new Error(`Version not found: ${versionError?.message ?? "missing"}`);

  const buffer = await renderExport(
    toExportDocument({
      title: doc.title,
      docType: doc.doc_type,
      version: version.version,
      content: version.content,
      approvedVersion: doc.approved_version,
    }),
    data.format,
  );
  const path = exportStoragePath(data);
  const { error: uploadError } = await supabase.storage
    .from("documents")
    .upload(path, buffer, { contentType: EXPORT_CONTENT_TYPES[data.format], upsert: true });
  if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

  await supabase.from("jobs").update({ status: "succeeded", result: { path } }).eq("id", data.jobRowId);
  return { path };
}

const worker = new Worker<ExportJobData>(QUEUE_NAMES.exports, (job) => processExport(job.data), {
  connection: getRedis(),
  concurrency: 4,
});

worker.on("failed", async (job, err) => {
  console.error(`[worker] job ${job?.id} failed:`, err.message);
  if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
    await supabase.from("jobs").update({ status: "failed", error: err.message }).eq("id", job.data.jobRowId);
  }
});
worker.on("completed", (job) => console.log(`[worker] job ${job.id} completed`));

const knowledgeWorker = new Worker<KnowledgeJobData>(QUEUE_NAMES.knowledge, (job) => processKnowledge(supabase, job.data), {
  connection: getRedis(),
  concurrency: 2,
});
knowledgeWorker.on("failed", (job, err) => console.error(`[worker] knowledge ${job?.id} failed:`, err.message));
knowledgeWorker.on("completed", (job, result) => console.log(`[worker] knowledge ${job.id} ready (${result.chunks} chunks)`));

async function shutdown() {
  await Promise.all([worker.close(), knowledgeWorker.close()]);
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
console.log(`[worker] listening on queues ${QUEUE_NAMES.exports}, ${QUEUE_NAMES.knowledge}`);
