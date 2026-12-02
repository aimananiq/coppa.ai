import { z } from "zod";
import { fromZod, jsonError } from "@/lib/http/errors";
import { compileTextbook } from "@/lib/generation/actions.server";
import { authenticateBookRequest, outcomeResponse, uuid } from "@/lib/generation/route-helpers.server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({ format: z.enum(["pdf", "docx"]), chapterId: z.uuid().optional() });

/** Compile the completed chapters into a PDF/DOCX in the library. Partial books are labelled INCOMPLETE. */
export async function POST(request: Request, ctx: RouteContext<"/api/textbooks/[textbookId]/compile">) {
  const { textbookId } = await ctx.params;
  const a = await authenticateBookRequest();
  if (a instanceof Response) return a;
  if (!uuid.safeParse(textbookId).success) return jsonError(404, "not_found", "Textbook not found.");
  const limited = await rateLimit("bookCompile", a.userId);
  if (!limited.ok) return tooManyRequests(limited);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);
  return outcomeResponse(await compileTextbook(a, textbookId, parsed.data), 201);
}
