import "server-only";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";
import { TIER_LIMITS } from "@/lib/tenant/types";
import { getCreditBalance, totalCredits, reserveCredit } from "@/lib/credits/balance";
import { runPipeline } from "@/lib/coursefile/pipeline";
import { jsonError } from "@/lib/http/errors";
import { startGenerationEvent } from "@/lib/tenant/events";
import { createServiceClient } from "@/lib/supabase/server";

// ---------------------------------------------------------------------------
// SSE progress mapping
// ---------------------------------------------------------------------------

interface ProgressEvent {
  stage:
    | "extract"
    | "validate"
    | "refs"
    | "triggers"
    | "doc"
    | "crosscheck"
    | "build"
    | "upload"
    | "complete";
  message: string;
  percent: number;
  docIndex?: number;
  score?: number;
  done?: boolean;
}

/**
 * Map a free-text progress message from `runPipeline` to a typed SSE event
 * with a stage identifier and approximate percentage.
 */
function mapProgress(message: string): ProgressEvent {
  // Extraction phase: 0-10%
  if (message.startsWith("Extracting")) {
    return { stage: "extract", message, percent: 2 };
  }
  if (message.startsWith("Extracted:")) {
    return { stage: "extract", message, percent: 10 };
  }

  // Validation: 10-12%
  if (message.startsWith("Input validation")) {
    return { stage: "validate", message, percent: 12 };
  }

  // References: 12-15%
  if (message.startsWith("Searching academic")) {
    return { stage: "refs", message, percent: 13 };
  }
  if (message.startsWith("Found") && message.includes("reference")) {
    return { stage: "refs", message, percent: 15 };
  }

  // Triggers: 15-20%
  if (message.includes("triggers")) {
    return { stage: "triggers", message, percent: 18 };
  }

  // Document generation: 20-90% (7 docs, ~10% each)
  const genMatch = message.match(/^Generating (\d+)\./);
  if (genMatch?.[1]) {
    const idx = parseInt(genMatch[1], 10);
    const percent = 20 + (idx - 1) * 10;
    return { stage: "doc", message, percent, docIndex: idx };
  }
  const scoreMatch = message.match(/^(\d+)\..+?score (\d+)\/100/);
  if (scoreMatch?.[1] && scoreMatch[2]) {
    const idx = parseInt(scoreMatch[1], 10);
    const score = parseInt(scoreMatch[2], 10);
    const percent = 20 + (idx - 1) * 10 + 9; // near end of that doc's slice
    return { stage: "doc", message, percent, docIndex: idx, score };
  }

  // Cross-check: 90%
  if (message.startsWith("Checking cross-document")) {
    return { stage: "crosscheck", message, percent: 90 };
  }

  // Build: 92%
  if (message.startsWith("Generating DOCX")) {
    return { stage: "build", message, percent: 92 };
  }

  // Storage: 94%
  if (message.startsWith("Storing documents")) {
    return { stage: "build", message, percent: 94 };
  }

  // Drive upload: 95-98%
  if (message.startsWith("Uploading to Google")) {
    return { stage: "upload", message, percent: 96 };
  }

  // Final: 100%
  if (message.startsWith("Generation complete")) {
    return { stage: "complete", message, percent: 100, done: true };
  }

  // Fallback for unrecognised messages — keep current progress moving
  return { stage: "extract", message, percent: 0 };
}

export const dynamic = "force-dynamic";
// Generation can take 3-5 minutes — extend the timeout
export const maxDuration = 300;

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const SUPPORTED = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroenabled.12",
  "application/vnd.ms-excel",
]);

async function extractText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = file.type;

  if (mime === "application/pdf") {
    const { getDocumentProxy, extractText: pdfExtractText } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await pdfExtractText(pdf, { mergePages: true });
    return text;
  }

  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/msword"
  ) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return result.value;
  }

  if (
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "application/vnd.ms-excel.sheet.macroenabled.12" ||
    mime === "application/vnd.ms-excel"
  ) {
    const { extractXlsxText } = await import("@/lib/whatsapp/xlsx-extract");
    return extractXlsxText(bytes);
  }

  throw new Error(`Unsupported MIME type: ${mime}`);
}

export async function POST(request: Request) {
  // Auth
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in to generate documents.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_membership", "No active institution membership.");

  const supabase = await createClient();

  // Tenant config
  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  // Credit check
  const balance = await getCreditBalance(supabase, membership.institutionId);
  const remaining = totalCredits(balance);
  if (remaining < 1) {
    return jsonError(
      429,
      "no_credits",
      "You have no credits remaining. Purchase more credits or upgrade your plan to continue generating.",
    );
  }

  // Parse multipart form
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError(400, "invalid_form", "Request must be multipart/form-data.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError(400, "missing_file", "A file field is required.");
  }

  if (file.size === 0) {
    return jsonError(400, "empty_file", "The uploaded file is empty.");
  }

  if (file.size > MAX_FILE_SIZE) {
    return jsonError(400, "file_too_large", "File must be 10 MB or smaller.");
  }

  if (!SUPPORTED.has(file.type)) {
    return jsonError(
      415,
      "unsupported_type",
      "Unsupported file type. Upload a PDF, Word (.docx), or Excel (.xlsx/.xlsm) file.",
    );
  }

  // Magic byte validation: reject files whose header doesn't match the claimed MIME type.
  {
    const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const isPdf = header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46; // %PDF
    const isZip = header[0] === 0x50 && header[1] === 0x4b; // PK (ZIP — DOCX/XLSX are ZIP archives)
    if (file.type === "application/pdf" && !isPdf) {
      return jsonError(415, "magic_mismatch", "File content does not match PDF format.");
    }
    if (file.type !== "application/pdf" && !isZip) {
      return jsonError(415, "magic_mismatch", "File content does not match Office document format.");
    }
  }

  // Extract text
  let documentText: string;
  try {
    documentText = await extractText(file);
  } catch (err) {
    return jsonError(
      422,
      "extraction_failed",
      `Could not extract text from the file: ${err instanceof Error ? err.message : "unknown error"}`,
    );
  }

  if (!documentText.trim()) {
    return jsonError(422, "empty_document", "No readable text found in the file.");
  }

  // Run pipeline — stream progress via SSE
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();

  const send = async (event: string, data: object) => {
    try {
      await writer.write(
        encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
      );
    } catch {
      /* client disconnected */
    }
  };

  // Create generation event and reserve credit before starting pipeline
  const serviceClient = createServiceClient();
  const eventId = await startGenerationEvent(serviceClient, {
    institutionId: membership.institutionId,
    userId: user.id,
    courseCode: "pending",
    courseName: "pending",
    channel: "web",
    model: null,
  });

  const reservation = await reserveCredit(supabase, membership.institutionId, eventId);
  if (!reservation) {
    return jsonError(429, "no_credits", "No credits remaining after reservation attempt.");
  }

  void (async () => {
    try {
      const result = await runPipeline({
        documentText,
        tenantConfig: config,
        userId: user.id,
        channel: "web",
        supabase,
        onProgress: async (message) => {
          console.log("[generate] progress:", message);
          const evt = mapProgress(message);
          if (evt.percent > 0) await send("progress", evt);
        },
        eventId,
        creditReservation: {
          transactionId: reservation.transactionId,
          source: reservation.source,
          institutionId: membership.institutionId,
        },
      });

      await send("complete", {
        generationId: result.eventId,
        courseCode: result.courseContext.course.code,
        courseName: result.courseContext.course.name,
        avgScore: result.avgScore,
        documentsGenerated: result.results.length,
        driveFolderUrl: result.driveFolderUrl,
      });
    } catch (err) {
      console.error("[generate] pipeline error:", err);
      await send("error", {
        message: err instanceof Error ? err.message : "Generation failed",
      });
    } finally {
      try {
        await writer.close();
      } catch {
        /* ignore */
      }
    }
  })();

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
