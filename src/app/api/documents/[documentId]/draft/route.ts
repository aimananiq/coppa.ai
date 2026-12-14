import { z } from "zod";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { formatCourseContext } from "@/lib/agents/course-context";
import { loadCourseContext } from "@/lib/agents/course-context.server";
import { buildSystemPrompt, getAgent } from "@/lib/agents/registry";
import { providerFor, ProviderUnavailableError } from "@/lib/ai";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { chooseModel, parseModelKey } from "@/lib/ai/models";
import { audit } from "@/lib/audit/log";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { DOCUMENT_TYPES, documentTypeLabel } from "@/lib/documents/types";
import { draftSchema, draftToTiptap } from "@/lib/drafting/schema";
import { buildDraftPrompt } from "@/lib/drafting/prompt";
import { tiptapToBlocks, type PmNode } from "@/lib/export/model";
import { fromZod, jsonError } from "@/lib/http/errors";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { templateDefinitionSchema } from "@/lib/templates/schema";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.object({
  instructions: z.string().trim().max(4000).optional(),
  model: z
    .string()
    .max(170)
    .refine((v) => parseModelKey(v) !== null, "Invalid model")
    .optional(),
});
const MAX_CURRENT_CHARS = 60_000;

function blocksToText(doc: PmNode): string {
  return tiptapToBlocks(doc)
    .map((b) =>
      b.type === "heading"
        ? `${"#".repeat(b.level)} ${b.text}`
        : b.type === "paragraph"
          ? b.text
          : b.type === "bulletList"
            ? b.items.map((i) => `- ${i}`).join("\n")
            : [b.header.join(" | "), ...b.rows.map((r) => r.join(" | "))].join("\n"),
    )
    .filter(Boolean)
    .join("\n");
}

/** Generate a structured AI draft for a document. Returns content for preview; nothing is saved here. */
export async function POST(request: Request, ctx: RouteContext<"/api/documents/[documentId]/draft">) {
  const { documentId } = await ctx.params;
  if (!z.uuid().safeParse(documentId).success) return jsonError(404, "not_found", "Document not found.");
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return fromZod(parsed.error);

  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");
  if (!can(membership.role, "agents.use")) return jsonError(403, "forbidden", "Your role cannot use AI agents.");
  const limited = await rateLimit("draft", user.id);
  if (!limited.ok) return tooManyRequests(limited);

  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, title, doc_type, current_version, created_by, course_id, template_id, institution_id")
    .eq("id", documentId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!doc) return jsonError(404, "not_found", "Document not found.");
  const mayEdit = can(membership.role, "documents.edit_any") || (doc.created_by === user.id && can(membership.role, "documents.create"));
  if (!mayEdit) return jsonError(403, "forbidden", "You cannot edit this document.");

  const loaded = await loadAiConfig(supabase, membership.institutionId);
  const aiConfig = { ...loaded, models: modelsForRole(loaded, membership.role) };
  if (aiConfig.models.length === 0) {
    return jsonError(503, "ai_unavailable", aiConfig.problem ?? "AI provider is not configured. An owner or admin can add an API key in Settings → AI.");
  }
  const model = chooseModel(aiConfig.models, parsed.data.model, aiConfig.defaultModel);
  const option = aiConfig.models.find((m) => m.key === model) ?? null;
  if (model && option && !option.structuredOutputs) {
    return jsonError(400, "model_unsupported", `${option.displayName} cannot produce structured drafts. Choose another model.`);
  }
  let provider;
  try {
    if (!model) throw new ProviderUnavailableError(aiConfig.problem ?? "AI provider is not configured. An owner or admin can add an API key in Settings → AI.");
    provider = providerFor(aiConfig, model);
  } catch (err) {
    if (err instanceof ProviderUnavailableError) return jsonError(503, "ai_unavailable", err.message);
    throw err;
  }

  const [{ data: version }, { data: templateRow }, active, course, sources] = await Promise.all([
    supabase.from("document_versions").select("content").eq("document_id", doc.id).eq("version", doc.current_version).single(),
    doc.template_id
      ? supabase.from("templates").select("definition").eq("id", doc.template_id).maybeSingle()
      : Promise.resolve({ data: null }),
    loadActiveRuleset(supabase, membership.institutionId),
    doc.course_id ? loadCourseContext(supabase, membership.institutionId, doc.course_id) : Promise.resolve(null),
    retrieveSources(supabase, membership.institutionId, `${doc.title} ${documentTypeLabel(doc.doc_type)} ${parsed.data.instructions ?? ""}`),
  ]);
  const template = templateRow ? (templateDefinitionSchema.safeParse(templateRow.definition).data ?? null) : null;
  const currentText = version?.content ? blocksToText(version.content as unknown as PmNode) : "";
  if (currentText.length > MAX_CURRENT_CHARS) {
    return jsonError(413, "document_too_large", "This document is too long to draft in one pass. Draft a shorter section in a separate document.");
  }

  const agentId = DOCUMENT_TYPES.find((t) => t.id === doc.doc_type)?.agent ?? "jarvis";
  const system = buildSystemPrompt(agentId, {
    rulesetSummary: summariseRuleset(active.ruleset),
    institutionContext: [
      `Institution: ${membership.institutionName}. User role: ${membership.role}.`,
      course ? `COURSE CONTEXT:\n${formatCourseContext(course)}` : "COURSE CONTEXT: this document is not linked to a course.",
      sources.block,
    ]
      .filter(Boolean)
      .join("\n"),
  });
  const prompt = buildDraftPrompt({
    title: doc.title,
    docTypeLabel: documentTypeLabel(doc.doc_type),
    template,
    currentText,
    instructions: parsed.data.instructions || null,
  });

  const result = await provider.generateStructured({ system, prompt, schema: draftSchema, signal: request.signal });
  await audit({
    institutionId: membership.institutionId,
    actorId: user.id,
    action: "document.ai_draft",
    entityType: "document",
    entityId: doc.id,
    details: result.ok
      ? { agent: agentId, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, rulesetId: active.id }
      : { agent: agentId, failed: result.reason },
  });
  if (!result.ok) {
    const message =
      result.reason === "refusal"
        ? "The AI declined this request. Please rephrase your instructions."
        : result.reason === "truncated"
          ? "The draft was too long to complete. Try narrower instructions."
          : "The AI returned an unexpected format. Please try again.";
    return jsonError(502, `draft_${result.reason}`, message);
  }

  return Response.json({
    agent: getAgent(agentId).codename,
    baseVersion: doc.current_version,
    content: draftToTiptap(doc.title, result.data),
    toVerify: result.data.toVerify,
    sources: sources.refs,
  });
}
