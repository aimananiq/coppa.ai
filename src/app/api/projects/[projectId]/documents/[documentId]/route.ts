import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { fromZod, jsonError } from "@/lib/http/errors";
import { DOCUMENT_CATEGORIES } from "@/lib/projects/classify";
import type { Extracted } from "@/lib/projects/extract";
import { outline, slice } from "@/lib/projects/read";
import { authenticateProjectRequest, loadOwnProject, uuidParam } from "@/lib/projects/api.server";

export const dynamic = "force-dynamic";

async function load(projectId: string, documentId: string) {
  const auth = await authenticateProjectRequest();
  if (auth instanceof Response) return { error: auth } as const;
  if (!uuidParam.safeParse(documentId).success) return { error: jsonError(404, "not_found", "Document not found.") } as const;
  const project = await loadOwnProject(auth, projectId);
  if (!project) return { error: jsonError(404, "not_found", "Project not found.") } as const;
  return { auth, project } as const;
}

/** Preview: structure outline plus the first slice of content (never the raw file). */
export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[projectId]/documents/[documentId]">) {
  const { projectId, documentId } = await ctx.params;
  const r = await load(projectId, documentId);
  if ("error" in r) return r.error;
  const { data: doc } = await r.auth.supabase
    .from("project_documents")
    .select("id, file_name, category, status, status_detail, extracted, version, approval_status")
    .eq("id", documentId)
    .eq("project_id", r.project.id)
    .maybeSingle();
  if (!doc) return jsonError(404, "not_found", "Document not found.");
  const extracted = doc.extracted as Extracted | null;
  return Response.json({
    id: doc.id,
    fileName: doc.file_name,
    category: doc.category,
    status: doc.status,
    statusDetail: doc.status_detail,
    version: doc.version,
    approvalStatus: doc.approval_status,
    outline: extracted ? outline(extracted) : null,
    preview: extracted ? slice(extracted, {}).slice(0, 4000) : null,
  });
}

const patchSchema = z.object({ category: z.enum(DOCUMENT_CATEGORIES) });

/** Change the document category (the user's choice overrides automatic classification). */
export async function PATCH(request: Request, ctx: RouteContext<"/api/projects/[projectId]/documents/[documentId]">) {
  const { projectId, documentId } = await ctx.params;
  const r = await load(projectId, documentId);
  if ("error" in r) return r.error;
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);
  const { data, error } = await r.auth.supabase
    .from("project_documents")
    .update({ category: parsed.data.category, category_source: "user" })
    .eq("id", documentId)
    .eq("project_id", r.project.id)
    .select("id, status")
    .maybeSingle();
  if (error || !data) return jsonError(404, "not_found", "Document not found.");
  // A user-confirmed Table 4 becomes the canonical curriculum source when the project has none yet.
  if (parsed.data.category === "table4" && data.status === "ready" && !r.project.canonical_table4_id) {
    await r.auth.supabase.from("academic_projects").update({ canonical_table4_id: documentId }).eq("id", r.project.id);
  }
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/projects/[projectId]/documents/[documentId]">) {
  const { projectId, documentId } = await ctx.params;
  const r = await load(projectId, documentId);
  if ("error" in r) return r.error;
  const { data: doc } = await r.auth.supabase.from("project_documents").select("id, storage_path").eq("id", documentId).eq("project_id", r.project.id).maybeSingle();
  if (!doc) return jsonError(404, "not_found", "Document not found.");
  const { error: rm } = await r.auth.supabase.storage.from("project-docs").remove([doc.storage_path]);
  if (rm) return jsonError(500, "delete_failed", "The stored file could not be deleted.");
  const { error } = await r.auth.supabase.from("project_documents").delete().eq("id", doc.id);
  if (error) return jsonError(500, "delete_failed", "Could not delete the document.");
  await audit({ institutionId: r.auth.membership.institutionId, actorId: r.auth.user.id, action: "project.document_delete", entityType: "project_document", entityId: doc.id });
  return Response.json({ ok: true });
}
