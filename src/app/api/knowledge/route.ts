import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { jsonError } from "@/lib/http/errors";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { detectKnowledgeType, knowledgeStoragePath, KNOWLEDGE_MAX_BYTES } from "@/lib/knowledge/files";
import { knowledgeJobId } from "@/lib/queue/jobs";
import { enqueueKnowledge } from "@/lib/queue/queues";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

const titleSchema = z.string().trim().min(1).max(300);

/** Upload a knowledge file (multipart: file, title?). QA/admin/owner only. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");
  if (!can(membership.role, "knowledge.manage")) return jsonError(403, "forbidden", "Your role cannot manage the knowledge base.");
  const limited = await rateLimit("knowledgeUpload", user.id);
  if (!limited.ok) return tooManyRequests(limited);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > KNOWLEDGE_MAX_BYTES + 64 * 1024) return jsonError(413, "too_large", "Files must be 10 MB or smaller.");

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return jsonError(400, "invalid_request", "Choose a file to upload.");
  if (file.size > KNOWLEDGE_MAX_BYTES) return jsonError(413, "too_large", "Files must be 10 MB or smaller.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectKnowledgeType(bytes, file.name);
  if (!mime) return jsonError(415, "unsupported_type", "Upload a PDF, Word (.docx), plain text or Markdown file.");
  const rawTitle = form?.get("title");
  const title = titleSchema.safeParse(typeof rawTitle === "string" && rawTitle.trim() ? rawTitle : file.name.replace(/\.[^.]+$/, ""));
  if (!title.success) return jsonError(400, "invalid_request", "Title must be 1–300 characters.");

  const supabase = await createClient();
  const id = randomUUID();
  const path = knowledgeStoragePath(membership.institutionId, id, file.name);

  const { error: uploadError } = await supabase.storage.from("documents").upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) return jsonError(500, "upload_failed", "The file could not be stored.");

  const { data: created, error: insertError } = await supabase.from("knowledge_sources").insert({
    id,
    institution_id: membership.institutionId,
    title: title.data,
    file_name: file.name.slice(0, 255),
    mime_type: mime,
    size_bytes: file.size,
    storage_path: path,
    uploaded_by: user.id,
  }).select("updated_at").single();
  if (insertError || !created) {
    await supabase.storage.from("documents").remove([path]);
    return jsonError(500, "create_failed", "Could not register the file.");
  }

  await audit({
    institutionId: membership.institutionId,
    actorId: user.id,
    action: "knowledge.upload",
    entityType: "knowledge_source",
    entityId: id,
    details: { mime, size: file.size },
  });

  try {
    await enqueueKnowledge({ sourceId: id, institutionId: membership.institutionId }, knowledgeJobId(id, created.updated_at));
  } catch (err) {
    log.error("knowledge.enqueue_failed", { err, sourceId: id });
    return Response.json(
      { id, status: "queued", warning: "The file is saved, but processing could not be started. Use “Retry processing” on the Knowledge page." },
      { status: 202 },
    );
  }
  return Response.json({ id, status: "queued" }, { status: 202 });
}
