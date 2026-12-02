import { jsonError } from "@/lib/http/errors";
import { authenticateBookRequest, uuid } from "@/lib/generation/route-helpers.server";

export const dynamic = "force-dynamic";

/** Chapter text (for preview/editing in the Studio). */
export async function GET(_request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]/chapters/[chapterId]">) {
  const { textbookId, chapterId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success || !uuid.safeParse(chapterId).success) return jsonError(404, "not_found", "Chapter not found.");
  const { data: chapter } = await a.supabase.from("textbook_chapters").select("id, position, title, status, summary").eq("id", chapterId).eq("textbook_id", textbookId).eq("institution_id", a.institutionId).maybeSingle();
  if (!chapter) return jsonError(404, "not_found", "Chapter not found.");
  const { data: sections } = await a.supabase.from("textbook_sections").select("id, position, heading, status, content, word_count, instruction").eq("chapter_id", chapterId).order("position");
  return Response.json({ chapter, sections: sections ?? [] });
}
