/**
 * Worker thread for structure-preserving extraction (heap-capped by the caller). Relative imports only.
 */
import { parentPort, workerData } from "node:worker_threads";
import { extractStructured } from "../lib/projects/extract";
import type { ProjectMime } from "../lib/projects/files";

const { bytes, mime } = workerData as { bytes: Uint8Array; mime: ProjectMime };
extractStructured(bytes, mime).then(
  (extracted) => parentPort?.postMessage({ ok: true, extracted }),
  (err: unknown) => parentPort?.postMessage({ ok: false, error: err instanceof Error ? err.message : "Extraction failed" }),
);
