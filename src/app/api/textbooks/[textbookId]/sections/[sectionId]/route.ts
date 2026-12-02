import { z } from "zod";
import { fromZod, jsonError } from "@/lib/http/errors";
import { editSection } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ content: z.string().min(20).max(120_000) });

/** Save the user's edit of a generated section (other sections are untouched). */
export async function PATCH(request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]/sections/[sectionId]">) {
  const { textbookId, sectionId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success || !uuid.safeParse(sectionId).success) return jsonError(404, "not_found", "Section not found.");
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);
  return outcomeResponse(await editSection(a, textbookId, sectionId, parsed.data.content));
}
