import { z } from "zod";
import { fromZod, jsonError } from "@/lib/http/errors";
import { regenerate } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ instruction: z.string().trim().max(1000).optional() });

/** Regenerate one section, optionally with an instruction (e.g. "add a practical example"). */
export async function POST(request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]/sections/[sectionId]/regenerate">) {
  const { textbookId, sectionId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success || !uuid.safeParse(sectionId).success) return jsonError(404, "not_found", "Section not found.");
  const limited = await rateLimit("bookGenerate", a.userId);
  if (!limited.ok) return tooManyRequests(limited);
  const parsed = bodySchema.safeParse((await request.json().catch(() => ({}))) ?? {});
  if (!parsed.success) return fromZod(parsed.error);
  return outcomeResponse(await regenerate(a, textbookId, { sectionId }, parsed.data.instruction), 202);
}
