import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { renderDocx } from "@/lib/export/docx";
import { renderXlsx } from "@/lib/export/xlsx";
import type { ExportDocument } from "@/lib/export/model";
import type { AgentId } from "@/lib/agents/registry";
import { getAgent } from "@/lib/agents/registry";
import { audit } from "@/lib/audit/log";
import { log } from "@/lib/log";
import { stripInline } from "./markdown";
import { renderPdf } from "./pdf";
import { CONTENT_TYPES, bookRequestSchema, documentRequestSchema, safeFileName, type DocumentRequest, type GeneratedFileCard } from "./schema";
import { checkContent, checkFile } from "./validate";

export const GENERATED_BUCKET = "generated";

export interface GenerateContext {
  supabase: SupabaseClient<Database>;
  institutionId: string;
  institutionName: string;
  userId: string;
  userName: string | null;
  conversationId: string | null;
  agentId: AgentId | null;
  source: "agent" | "message_export";
  /** Status line on the cover/footer (default: draft for academic review). */
  status?: string;
  /** Larger limits for textbooks compiled from the user's own persisted chapters. */
  large?: boolean;
}

export type GenerateResult =
  | { ok: true; file: GeneratedFileCard; toVerify: number }
  | { ok: false; error: string; problems?: string[] };

function toExport(req: DocumentRequest, ctx: GenerateContext, generatedAt: Date): ExportDocument {
  const strip = (s: string) => stripInline(s);
  return {
    title: req.title,
    subtitle: req.subtitle ?? "Draft generated with coursefile.ai — requires academic review before use",
    metadata: {
      Institution: ctx.institutionName,
      ...(req.documentType ? { "Document type": req.documentType } : {}),
      "Prepared with": ctx.agentId ? `${getAgent(ctx.agentId).codename} (coursefile.ai)` : "coursefile.ai",
      Generated: generatedAt.toISOString().slice(0, 16).replace("T", " ") + " UTC",
      Status: ctx.status ?? "Draft for academic review",
    },
    blocks: req.blocks.map((b) =>
      b.type === "heading" || b.type === "paragraph"
        ? { ...b, text: strip(b.text) }
        : b.type === "bulletList"
          ? { ...b, items: b.items.map(strip) }
          : { ...b, header: b.header.map(strip), rows: b.rows.map((r) => r.map(strip)) },
    ),
  };
}

/**
 * Render → validate → store → record. Only returns ok after the bytes were checked and both the object and its
 * database row exist, so the UI never shows a file that is not really downloadable.
 */
export async function generateFile(input: unknown, ctx: GenerateContext): Promise<GenerateResult> {
  const parsed = (ctx.large ? bookRequestSchema : documentRequestSchema).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "The document content is not valid.", problems: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`) };
  }
  const req = parsed.data;
  const content = checkContent(req);
  if (content.problems.length > 0) return { ok: false, error: "The document content has structural problems.", problems: content.problems };

  const generatedAt = new Date();
  let bytes: Buffer;
  try {
    bytes =
      req.format === "pdf"
        ? await renderPdf(req, {
            institutionName: ctx.institutionName,
            agentName: ctx.agentId ? getAgent(ctx.agentId).codename : null,
            authorName: ctx.userName,
            generatedAt,
            status: ctx.status ?? "Draft for academic review",
          })
        : req.format === "docx"
          ? await renderDocx(toExport(req, ctx, generatedAt))
          : await renderXlsx(toExport(req, ctx, generatedAt));
  } catch (err) {
    log.error("documents.render_failed", { err, format: req.format });
    return { ok: false, error: `The ${req.format.toUpperCase()} file could not be rendered.` };
  }
  if (bytes.length > 25 * 1024 * 1024) return { ok: false, error: "The generated file is larger than 25 MB." };

  const check = await checkFile(bytes, req.format, req.title);
  if (!check.ok) {
    log.error("documents.validation_failed", { format: req.format, problems: check.problems });
    return { ok: false, error: "The generated file failed validation.", problems: check.problems };
  }

  const id = randomUUID();
  const path = `${ctx.institutionId}/${ctx.userId}/${id}.${req.format}`;
  const { error: upErr } = await ctx.supabase.storage
    .from(GENERATED_BUCKET)
    .upload(path, bytes, { contentType: CONTENT_TYPES[req.format], upsert: false });
  if (upErr) {
    log.error("documents.upload_failed", { message: upErr.message });
    return { ok: false, error: "The file could not be stored." };
  }
  const { error: rowErr } = await ctx.supabase.from("generated_files").insert({
    id,
    institution_id: ctx.institutionId,
    created_by: ctx.userId,
    conversation_id: ctx.conversationId,
    agent_id: ctx.agentId,
    title: req.title,
    document_type: req.documentType ?? null,
    format: req.format,
    size_bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    page_count: check.pageCount,
    language: req.language,
    source: ctx.source,
    storage_path: path,
  });
  if (rowErr) {
    await ctx.supabase.storage.from(GENERATED_BUCKET).remove([path]);
    log.error("documents.record_failed", { message: rowErr.message });
    return { ok: false, error: "The file could not be recorded in your library." };
  }
  await audit({
    institutionId: ctx.institutionId,
    actorId: ctx.userId,
    action: "file.generated",
    entityType: "generated_file",
    entityId: id,
    details: { format: req.format, agent: ctx.agentId, source: ctx.source, sizeBytes: bytes.length, pages: check.pageCount },
  });
  return {
    ok: true,
    toVerify: content.toVerify,
    file: {
      id,
      title: req.title,
      fileName: safeFileName(req.title, req.format),
      format: req.format,
      sizeBytes: bytes.length,
      pageCount: check.pageCount,
      documentType: req.documentType ?? null,
    },
  };
}
