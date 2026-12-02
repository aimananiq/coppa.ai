import { z } from "zod";
import { fromZod, jsonError } from "@/lib/http/errors";
import { controlTextbook } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ action: z.enum(["pause", "cancel"]) });

/** Ask the running job to pause or cancel (honoured between sections; completed sections are kept). */
export async function POST(request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]/control">) {
  const { textbookId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success) return jsonError(404, "not_found", "Textbook not found.");
  const limited = await rateLimit("bookControl", a.userId);
  if (!limited.ok) return tooManyRequests(limited);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);
  return outcomeResponse(await controlTextbook(a, textbookId, parsed.data.action), 202);
}
