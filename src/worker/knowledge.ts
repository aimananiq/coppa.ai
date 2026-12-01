import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { chunkText } from "@/lib/knowledge/chunk";
import { Worker } from "node:worker_threads";
import { isSafeKnowledgePath, KNOWLEDGE_MAX_CHARS, type KnowledgeMime } from "@/lib/knowledge/files";
import { knowledgeJobSchema, type KnowledgeJobData } from "@/lib/queue/jobs";

const EXTRACTION_TIMEOUT_MS = 90_000;
const EXTRACTION_HEAP_MB = 512;

/** Extract text in an isolated thread with a heap cap and a hard timeout. */
export function runExtraction(bytes: Uint8Array, mime: KnowledgeMime): Promise<string> {
  return new Promise((resolve, reject) => {
    const thread = new Worker(new URL("./extract-thread.ts", import.meta.url), {
      workerData: { bytes, mime },
      execArgv: ["--import", "tsx"],
      resourceLimits: { maxOldGenerationSizeMb: EXTRACTION_HEAP_MB, maxYoungGenerationSizeMb: 64 },
    });
    const timer = setTimeout(() => {
      void thread.terminate();
      reject(new Error("Text extraction took too long and was stopped."));
    }, EXTRACTION_TIMEOUT_MS);
    thread.once("message", (msg: { ok: boolean; text?: string; error?: string }) => {
      clearTimeout(timer);
      void thread.terminate();
      if (msg.ok) resolve(msg.text ?? "");
      else reject(new Error(msg.error ?? "Extraction failed"));
    });
    thread.once("error", (err) => {
      clearTimeout(timer);
      reject(new Error(err.message.includes("memory") ? "The file needs too much memory to process." : `Extraction failed: ${err.message}`));
    });
    thread.once("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error("The file could not be processed safely."));
    });
  });
}

/** Download → extract → chunk → store. Re-checks that the source belongs to the job's institution. */
export async function processKnowledge(supabase: SupabaseClient<Database>, raw: KnowledgeJobData): Promise<{ chunks: number }> {
  const data = knowledgeJobSchema.parse(raw);
  const { data: source } = await supabase
    .from("knowledge_sources")
    .select("id, institution_id, storage_path, mime_type")
    .eq("id", data.sourceId)
    .eq("institution_id", data.institutionId)
    .maybeSingle();
  if (!source) throw new Error("Knowledge source not found for institution");
  if (!isSafeKnowledgePath(source.storage_path, source.institution_id, source.id)) {
    await supabase.from("knowledge_sources").update({ status: "failed", error: "Invalid storage path." }).eq("id", source.id);
    throw new Error(`Refusing unsafe storage path for source ${source.id}`);
  }
  await supabase.from("knowledge_sources").update({ status: "processing", error: null }).eq("id", source.id);

  try {
    const { data: file, error: dlError } = await supabase.storage.from("documents").download(source.storage_path);
    if (dlError || !file) throw new Error(`Could not read the uploaded file (${dlError?.message ?? "missing"})`);
    const text = await runExtraction(new Uint8Array(await file.arrayBuffer()), source.mime_type as KnowledgeMime);
    if (text.length > KNOWLEDGE_MAX_CHARS) throw new Error("Document text is too long (limit 2 million characters).");
    const chunks = chunkText(text);
    if (chunks.length === 0) throw new Error("No readable text found (scanned PDFs need OCR, which is not supported yet).");

    await supabase.from("knowledge_chunks").delete().eq("source_id", source.id);
    for (let i = 0; i < chunks.length; i += 200) {
      const batch = chunks.slice(i, i + 200).map((content, j) => ({
        institution_id: source.institution_id,
        source_id: source.id,
        source_path: source.storage_path,
        chunk_index: i + j,
        content,
      }));
      const { error } = await supabase.from("knowledge_chunks").insert(batch);
      if (error) throw new Error(`Could not store text chunks: ${error.message}`);
    }
    await supabase.from("knowledge_sources").update({ status: "ready", chunk_count: chunks.length, error: null }).eq("id", source.id);
    return { chunks: chunks.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing failed";
    await supabase.from("knowledge_sources").update({ status: "failed", error: message.slice(0, 500) }).eq("id", source.id);
    throw err;
  }
}
