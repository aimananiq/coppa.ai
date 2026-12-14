import { z } from "zod";
import { AGENT_IDS } from "@/lib/agents/registry";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { markdownToBlocks, stripInline } from "@/lib/document-generation/markdown";
import { GENERATED_FORMATS } from "@/lib/document-generation/schema";
import { generateFile } from "@/lib/document-generation/service.server";
import { fromZod, jsonError } from "@/lib/http/errors";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  format: z.enum(GENERATED_FORMATS),
  content: z.string().trim().min(1).max(60_000),
  title: z.string().trim().min(3).max(200).optional(),
  agentId: z.enum(AGENT_IDS).optional(),
  conversationId: z.uuid().optional(),
  orientation: z.enum(["portrait", "landscape"]).optional(),
});

/** Convert a chat answer (Markdown) into a real PDF / DOCX / XLSX in the user's library — no model call. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");
  if (!can(membership.role, "agents.use")) return jsonError(403, "forbidden", "Your role cannot create files.");
  const limited = await rateLimit("fileExport", user.id);
  if (!limited.ok) return tooManyRequests(limited);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);
  const { format, content, agentId, conversationId } = parsed.data;

  let blocks = markdownToBlocks(content);
  const firstHeading = blocks.find((b) => b.type === "heading");
  const fallbackTitle = stripInline(content.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "") ?? "").slice(0, 120);
  const title = parsed.data.title ?? (firstHeading?.type === "heading" ? firstHeading.text : fallbackTitle) ?? "coursefile.ai answer";
  // The title is on the cover; drop a duplicate leading heading.
  if (blocks[0]?.type === "heading" && blocks[0].text === title) blocks = blocks.slice(1);
  if (blocks.length === 0) blocks = [{ type: "paragraph", text: content }];
  const wide = blocks.some((b) => b.type === "table" && b.header.length > 4);

  const supabase = await createClient();
  const result = await generateFile(
    {
      format,
      title: title.length >= 3 ? title : "coursefile.ai answer",
      documentType: "Chat answer",
      language: /\b(dan|untuk|yang|kursus|pelajar|hasil)\b/i.test(content) ? "ms" : "en",
      orientation: parsed.data.orientation ?? (wide ? "landscape" : "portrait"),
      blocks,
    },
    {
      supabase,
      institutionId: membership.institutionId,
      institutionName: membership.institutionName,
      userId: user.id,
      userName: user.fullName ?? user.email,
      conversationId: conversationId ?? null,
      agentId: agentId ?? null,
      source: "message_export",
    },
  );
  if (!result.ok) return jsonError(422, "generation_failed", [result.error, ...(result.problems ?? [])].join(" "));
  return Response.json({ file: result.file }, { status: 201 });
}
