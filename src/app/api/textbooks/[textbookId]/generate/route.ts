import { z } from "zod";
import { fromZod, jsonError } from "@/lib/http/errors";
import { startGeneration } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ chapterId: z.uuid().optional() });

/** Start or resume generation (whole book, or one chapter). Unfinished sections continue from their checkpoints. */
export async function POST(request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]/generate">) {
  const { textbookId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success) return jsonError(404, "not_found", "Textbook not found.");
  const limited = await rateLimit("bookGenerate", a.userId);
  if (!limited.ok) return tooManyRequests(limited);
  const parsed = bodySchema.safeParse((await request.json().catch(() => ({}))) ?? {});
  if (!parsed.success) return fromZod(parsed.error);
  return outcomeResponse(await startGeneration(a, textbookId, parsed.data.chapterId), 202);
}
