import { z } from "zod";
import { fromZod, jsonError } from "@/lib/http/errors";
import { createTextbook } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  model: z.string().max(170).optional(),
  depth: z.enum(["concise", "standard", "in-depth"]).optional(),
  level: z.string().trim().max(60).optional(),
  language: z.enum(["en", "ms"]).optional(),
});

/** Create a textbook for the project and start planning in the background. */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[projectId]/textbooks">) {
  const { projectId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(projectId).success) return jsonError(404, "not_found", "Project not found.");
  const limited = await rateLimit("projectCreate", a.userId);
  if (!limited.ok) return tooManyRequests(limited);
  const parsed = bodySchema.safeParse((await request.json().catch(() => ({}))) ?? {});
  if (!parsed.success) return fromZod(parsed.error);
  return outcomeResponse(await createTextbook(a, projectId, { ...parsed.data, modelKey: parsed.data.model }), 202);
}
