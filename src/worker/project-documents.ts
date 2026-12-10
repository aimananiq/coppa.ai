import { Worker } from "node:worker_threads";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { classifyDocument } from "@/lib/projects/classify";
import type { Extracted } from "@/lib/projects/extract";
import { isSafeProjectPath, type ProjectMime } from "@/lib/projects/files";
import { stripNul } from "@/lib/projects/sanitize";
import { projectDocJobSchema, type ProjectDocJobData } from "@/lib/queue/jobs";

const EXTRACTION_TIMEOUT_MS = 120_000;
const EXTRACTION_HEAP_MB = 768;
const MAX_EXTRACTED_JSON = 5_500_000;

/** Structure-preserving extraction in an isolated, heap-capped thread with a hard timeout. */
export function runStructuredExtraction(bytes: Uint8Array, mime: ProjectMime): Promise<Extracted> {
  return new Promise((resolve, reject) => {
    const thread = new Worker(new URL("./extract-structured-thread.ts", import.meta.url), {
      workerData: { bytes, mime },
      execArgv: ["--import", "tsx"],
      resourceLimits: { maxOldGenerationSizeMb: EXTRACTION_HEAP_MB, maxYoungGenerationSizeMb: 64 },
    });
    const timer = setTimeout(() => {
      void thread.terminate();
      reject(new Error("Reading the file took too long and was stopped."));
    }, EXTRACTION_TIMEOUT_MS);
    thread.once("message", (msg: { ok: boolean; extracted?: Extracted; error?: string }) => {
      clearTimeout(timer);
      void thread.terminate();
      if (msg.ok && msg.extracted) resolve(msg.extracted);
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

function stats(e: Extracted): Record<string, number | boolean> {
  if (e.kind === "docx") return { blocks: e.blocks.length, tables: e.blocks.filter((b) => b.t === "table").length, headings: e.blocks.filter((b) => b.t === "heading").length, truncated: e.truncated };
  if (e.kind === "xlsx") return { sheets: e.sheets.length, formulas: e.sheets.reduce((n, s) => n + s.formulas.length, 0), hiddenSheets: e.sheets.filter((s) => s.hidden).length, protectedSheets: e.sheets.filter((s) => s.protected).length, truncated: e.sheets.some((s) => s.truncated) };
  if (e.kind === "pdf") return { pages: e.pages.length, scanned: e.scanned };
  return { characters: e.text.length };
}

/** Download → extract → classify → store. Re-checks that the document belongs to the job's institution. */
export async function processProjectDocument(supabase: SupabaseClient<Database>, raw: ProjectDocJobData): Promise<{ status: string }> {
  const data = projectDocJobSchema.parse(raw);
  const { data: doc } = await supabase
    .from("project_documents")
    .select("id, institution_id, uploaded_by, project_id, storage_path, mime_type, file_name, category_source")
    .eq("id", data.documentId)
    .eq("institution_id", data.institutionId)
    .maybeSingle();
  if (!doc) throw new Error("Project document not found for institution");
  if (!isSafeProjectPath(doc.storage_path, doc.institution_id, doc.uploaded_by, doc.id)) {
    await supabase.from("project_documents").update({ status: "failed", status_detail: "Invalid storage path." }).eq("id", doc.id);
    throw new Error(`Refusing unsafe storage path for document ${doc.id}`);
  }
  await supabase.from("project_documents").update({ status: "processing", status_detail: null }).eq("id", doc.id);

  try {
    const { data: file, error } = await supabase.storage.from("project-docs").download(doc.storage_path);
    if (error || !file) throw new Error(`Could not read the uploaded file (${error?.message ?? "missing"})`);
    // Postgres jsonb rejects \u0000; strip it from every string before storing.
    const extracted = stripNul(await runStructuredExtraction(new Uint8Array(await file.arrayBuffer()), doc.mime_type as ProjectMime));
    const json = JSON.stringify(extracted);
    if (json.length > MAX_EXTRACTED_JSON) throw new Error("The document is too large to analyse in full. Split it into smaller files.");

    const st = stats(extracted);
    const classified = classifyDocument(doc.file_name, extracted);
    let status: "ready" | "limited" = "ready";
    let detail: string | null = null;
    if (extracted.kind === "pdf" && extracted.scanned) {
      status = "limited";
      detail = "Very little text could be extracted (probably a scanned PDF). OCR is not available, so JARVIS Table 4 cannot read this file reliably.";
    } else if (st.truncated) {
      status = "limited";
      detail = "The file is larger than the processing limits; only the first part was read.";
    } else if (extracted.kind === "docx" && extracted.blocks.length === 0) {
      status = "limited";
      detail = "No readable content was found in this Word file.";
    } else if (extracted.kind === "xlsx" && extracted.sheets.every((s) => s.rows.length === 0)) {
      status = "limited";
      detail = "No cell values were found in this workbook.";
    }
    const update: Database["public"]["Tables"]["project_documents"]["Update"] = {
      status,
      status_detail: detail,
      extracted: extracted as unknown as Json,
      extract_stats: st as unknown as Json,
      processed_at: new Date().toISOString(),
    };
    if (doc.category_source === "auto") {
      update.category = classified.category;
      update.category_confidence = classified.confidence;
    }
    const { error: upErr } = await supabase.from("project_documents").update(update).eq("id", doc.id);
    if (upErr) throw new Error(`Could not store the extracted content: ${upErr.message}`);

    // The first Table 4 recognised in a project becomes its canonical curriculum source (never overwritten later).
    const category = doc.category_source === "auto" ? classified.category : null;
    if (category === "table4" && status === "ready") {
      await supabase.from("academic_projects").update({ canonical_table4_id: doc.id }).eq("id", doc.project_id).is("canonical_table4_id", null);
    }
    return { status };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing failed";
    await supabase.from("project_documents").update({ status: "failed", status_detail: message.slice(0, 500), processed_at: new Date().toISOString() }).eq("id", doc.id);
    throw err;
  }
}
