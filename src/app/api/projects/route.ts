import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { fromZod, jsonError } from "@/lib/http/errors";
import { authenticateProjectRequest } from "@/lib/projects/api.server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ title: z.string().trim().min(3).max(200) });

/** Create an academic project (private to the creator). */
export async function POST(request: Request) {
  const auth = await authenticateProjectRequest();
  if (auth instanceof Response) return auth;
  const limited = await rateLimit("projectCreate", auth.user.id);
  if (!limited.ok) return tooManyRequests(limited);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);

  const { data, error } = await auth.supabase
    .from("academic_projects")
    .insert({ institution_id: auth.membership.institutionId, created_by: auth.user.id, title: parsed.data.title })
    .select("id, title")
    .single();
  if (error || !data) return jsonError(500, "create_failed", "Could not create the project.");
  await audit({ institutionId: auth.membership.institutionId, actorId: auth.user.id, action: "project.create", entityType: "academic_project", entityId: data.id });
  return Response.json({ project: data }, { status: 201 });
}
