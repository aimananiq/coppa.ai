import { jsonError } from "@/lib/http/errors";
import { log } from "@/lib/log";
import { authenticateProjectRequest, loadOwnProject, uuidParam } from "@/lib/projects/api.server";
import { projectDocJobId } from "@/lib/queue/jobs";
import { enqueueProjectDocument } from "@/lib/queue/queues";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Queue the document for processing again (e.g. after a failure). */
export async function POST(_request: Request, ctx: RouteContext<"/api/projects/[projectId]/documents/[documentId]/reprocess">) {
  const { projectId, documentId } = await ctx.params;
  const auth = await authenticateProjectRequest();
  if (auth instanceof Response) return auth;
  const limited = await rateLimit("projectUpload", auth.user.id);
  if (!limited.ok) return tooManyRequests(limited);
  if (!uuidParam.safeParse(documentId).success) return jsonError(404, "not_found", "Document not found.");
  const project = await loadOwnProject(auth, projectId);
  if (!project) return jsonError(404, "not_found", "Project not found.");
  const { data: doc } = await auth.supabase.from("project_documents").select("id, status, created_at, processed_at").eq("id", documentId).eq("project_id", project.id).maybeSingle();
  if (!doc) return jsonError(404, "not_found", "Document not found.");
  // A job that never started (queue was down) or a crashed worker would otherwise leave the document stuck:
  // queued > 1 minute or processing > 10 minutes may be retried.
  const age = Date.now() - new Date(doc.processed_at ?? doc.created_at).getTime();
  if ((doc.status === "queued" && age < 60_000) || (doc.status === "processing" && age < 600_000)) {
    return jsonError(409, "busy", "This document is already being processed.");
  }
  if (doc.status === "ready") return jsonError(409, "already_processed", "This document was processed successfully; there is nothing to retry.");
  try {
    await enqueueProjectDocument({ documentId: doc.id, institutionId: auth.membership.institutionId }, projectDocJobId(doc.id, new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString()));
  } catch (err) {
    log.error("project_docs.enqueue_failed", { err, documentId: doc.id });
    return jsonError(503, "queue_unavailable", "Processing could not be started. Check that the worker and Redis are running.");
  }
  return Response.json({ ok: true, status: "queued" }, { status: 202 });
}
