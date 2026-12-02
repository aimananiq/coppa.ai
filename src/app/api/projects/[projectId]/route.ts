import { jsonError } from "@/lib/http/errors";
import { academicContextSchema, summariseContext } from "@/lib/projects/context";
import { authenticateProjectRequest, listDocuments, loadOwnProject } from "@/lib/projects/api.server";

export const dynamic = "force-dynamic";

/** Project overview + document statuses (polled by the workspace while files are processing). */
export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[projectId]">) {
  const { projectId } = await ctx.params;
  const auth = await authenticateProjectRequest();
  if (auth instanceof Response) return auth;
  const project = await loadOwnProject(auth, projectId);
  if (!project) return jsonError(404, "not_found", "Project not found.");
  const context = academicContextSchema.safeParse(project.context);
  return Response.json({
    project: {
      id: project.id,
      title: project.title,
      status: project.status,
      contextVersion: project.context_version,
      canonicalTable4Id: project.canonical_table4_id,
      contextSummary: context.success ? summariseContext(context.data) : "",
    },
    documents: await listDocuments(auth, project.id),
  });
}
