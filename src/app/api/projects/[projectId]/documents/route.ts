import { createHash, randomUUID } from "node:crypto";
import { audit } from "@/lib/audit/log";
import { jsonError } from "@/lib/http/errors";
import { log } from "@/lib/log";
import { authenticateProjectRequest, loadOwnProject, uuidParam } from "@/lib/projects/api.server";
import { sanitizeFileName } from "@/lib/projects/sanitize";
import { detectProjectDocType, PROJECT_DOC_MAX_BYTES, PROJECT_MAX_DOCUMENTS, projectStoragePath } from "@/lib/projects/files";
import { projectDocJobId } from "@/lib/queue/jobs";
import { enqueueProjectDocument } from "@/lib/queue/queues";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Upload one document into a project (multipart: file, replaceId?). Processing runs in the background worker. */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[projectId]/documents">) {
  const { projectId } = await ctx.params;
  const auth = await authenticateProjectRequest();
  if (auth instanceof Response) return auth;
  const limited = await rateLimit("projectUpload", auth.user.id);
  if (!limited.ok) return tooManyRequests(limited);
  const project = await loadOwnProject(auth, projectId);
  if (!project) return jsonError(404, "not_found", "Project not found.");

  // Chunked bodies without a length would be buffered before any size check.
  const length = Number(request.headers.get("content-length") ?? 0);
  if (!length) return jsonError(411, "length_required", "The upload must declare its size.");
  if (length > PROJECT_DOC_MAX_BYTES + 64 * 1024) return jsonError(413, "too_large", "Files must be 15 MB or smaller.");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return jsonError(400, "invalid_request", "Choose a file to upload.");
  if (file.size > PROJECT_DOC_MAX_BYTES) return jsonError(413, "too_large", "Files must be 15 MB or smaller.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectProjectDocType(bytes, file.name);
  if (!detected.ok) return jsonError(415, "unsupported_type", detected.message);

  const { count } = await auth.supabase.from("project_documents").select("id", { count: "exact", head: true }).eq("project_id", project.id);
  if ((count ?? 0) >= PROJECT_MAX_DOCUMENTS) return jsonError(409, "too_many", `A project can hold up to ${PROJECT_MAX_DOCUMENTS} documents. Remove one first.`);

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { data: dup } = await auth.supabase.from("project_documents").select("id, file_name").eq("project_id", project.id).eq("sha256", sha256).maybeSingle();
  if (dup) return jsonError(409, "duplicate", `This file is already in the project as “${dup.file_name}”.`);

  let version = 1;
  let replacesId: string | null = null;
  const rawReplace = form?.get("replaceId");
  if (typeof rawReplace === "string" && rawReplace) {
    if (!uuidParam.safeParse(rawReplace).success) return jsonError(400, "invalid_request", "Invalid document to replace.");
    const { data: old } = await auth.supabase.from("project_documents").select("id, version").eq("id", rawReplace).eq("project_id", project.id).maybeSingle();
    if (!old) return jsonError(404, "not_found", "The document to replace was not found.");
    version = old.version + 1;
    replacesId = old.id;
  }

  const id = randomUUID();
  const path = projectStoragePath(auth.membership.institutionId, auth.user.id, id, detected.mime);
  // Register first: the bucket only accepts an upload for a registered, queued row (no direct uploads), and the
  // database enforces quotas and the duplicate rule atomically.
  const { data: created, error } = await auth.supabase
    .from("project_documents")
    .insert({
      id,
      project_id: project.id,
      institution_id: auth.membership.institutionId,
      uploaded_by: auth.user.id,
      file_name: sanitizeFileName(file.name),
      mime_type: detected.mime,
      size_bytes: file.size,
      sha256,
      storage_path: path,
      version,
      replaces_id: replacesId,
    })
    .select("id, created_at")
    .single();
  if (error || !created) {
    if (error?.code === "23505") return jsonError(409, "duplicate", "This file is already in the project.");
    if (error?.code === "54000") return jsonError(409, "quota", error.message);
    return jsonError(500, "create_failed", "Could not register the file.");
  }
  const { error: uploadError } = await auth.supabase.storage.from("project-docs").upload(path, bytes, { contentType: detected.mime, upsert: false });
  if (uploadError) {
    await auth.supabase.from("project_documents").delete().eq("id", id);
    return jsonError(500, "upload_failed", "The file could not be stored.");
  }
  await audit({ institutionId: auth.membership.institutionId, actorId: auth.user.id, action: "project.document_upload", entityType: "project_document", entityId: id, details: { mime: detected.mime, size: file.size, version } });

  try {
    await enqueueProjectDocument({ documentId: id, institutionId: auth.membership.institutionId }, projectDocJobId(id, created.created_at));
  } catch (err) {
    log.error("project_docs.enqueue_failed", { err, documentId: id });
    return Response.json({ id, status: "queued", warning: "The file is saved, but processing could not be started. Use Reprocess." }, { status: 202 });
  }
  return Response.json({ id, status: "queued" }, { status: 202 });
}
