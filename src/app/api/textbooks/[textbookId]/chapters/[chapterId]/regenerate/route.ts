import { z } from "zod";
import { fromZod, jsonError } from "@/lib/http/errors";
import { regenerate } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ instruction: z.string().trim().max(1000).optional() });

/** Regenerate a whole chapter (other chapters are untouched). */
export async function POST(request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]/chapters/[chapterId]/regenerate">) {
  const { textbookId, chapterId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success || !uuid.safeParse(chapterId).success) return jsonError(404, "not_found", "Chapter not found.");
  const limited = await rateLimit("bookGenerate", a.userId);
  if (!limited.ok) return tooManyRequests(limited);
  const parsed = bodySchema.safeParse((await request.json().catch(() => ({}))) ?? {});
  if (!parsed.success) return fromZod(parsed.error);
  return outcomeResponse(await regenerate(a, textbookId, { chapterId }, parsed.data.instruction), 202);
}
