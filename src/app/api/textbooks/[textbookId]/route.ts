import { jsonError } from "@/lib/http/errors";
import { bookStatus, deleteTextbook } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";

export const dynamic = "force-dynamic";

/** Textbook status: derived from persisted rows (no estimated progress). */
export async function GET(_request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]">) {
  const { textbookId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success) return jsonError(404, "not_found", "Textbook not found.");
  const status = await bookStatus(a, textbookId);
  return status ? Response.json(status) : jsonError(404, "not_found", "Textbook not found.");
}

/** Delete a textbook (and its chapters/sections). Not allowed while a run holds the lease. */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]">) {
  const { textbookId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success) return jsonError(404, "not_found", "Textbook not found.");
  return outcomeResponse(await deleteTextbook(a, textbookId));
}
