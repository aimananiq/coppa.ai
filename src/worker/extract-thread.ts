/**
 * Runs inside a worker_thread with memory limits (see runExtraction in knowledge.ts), so a
 * malicious or pathological file can only kill this thread, not the shared worker process.
 * Relative imports only: path aliases are not resolved inside the thread.
 */
import { parentPort, workerData } from "node:worker_threads";
import { extractText } from "../lib/knowledge/extract";
import type { KnowledgeMime } from "../lib/knowledge/files";

const { bytes, mime } = workerData as { bytes: Uint8Array; mime: KnowledgeMime };
extractText(bytes, mime).then(
  (text) => parentPort?.postMessage({ ok: true, text }),
  (err: unknown) => parentPort?.postMessage({ ok: false, error: err instanceof Error ? err.message : "Extraction failed" }),
);
