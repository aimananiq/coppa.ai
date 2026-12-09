import { notFound } from "next/navigation";
import { z } from "zod";
import { EditorShell } from "@/components/editor/editor-shell";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { getAgent } from "@/lib/agents/registry";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { DOCUMENT_TYPES } from "@/lib/documents/types";
import type { PmNode } from "@/lib/export/model";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { checkDocument } from "@/lib/templates/checks";
import { templateDefinitionSchema } from "@/lib/templates/schema";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { toModelChoices } from "@/lib/ai/model-choices";
import { chooseModel } from "@/lib/ai/models";

export default async function DocumentPage({ params }: PageProps<"/workspace/documents/[documentId]">) {
  const { documentId } = await params;
  if (!z.uuid().safeParse(documentId).success) notFound();
  const user = await requireUser();
  const membership = await requireMembership();
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, title, doc_type, status, current_version, created_by, submitted_by, approved_version, course:courses(id, code, name), template:templates(name, version, status, definition)")
    .eq("id", documentId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!doc) notFound();

  const [{ data: current }, { data: versions }, active, { data: courseClos }, { data: reviews }] = await Promise.all([
    supabase.from("document_versions").select("content").eq("document_id", doc.id).eq("version", doc.current_version).single(),
    supabase.from("document_versions").select("version, created_at").eq("document_id", doc.id).order("version", { ascending: false }).limit(20),
    loadActiveRuleset(supabase, membership.institutionId),
    doc.course
      ? supabase.from("course_outcomes").select("code").eq("course_id", doc.course.id)
      : Promise.resolve({ data: null as { code: string }[] | null }),
    supabase.from("document_reviews").select("id, decision, comment, version, actor_id, created_at").eq("document_id", doc.id).order("created_at"),
  ]);

  const actorIds = [...new Set((reviews ?? []).map((r) => r.actor_id).filter((v): v is string => Boolean(v)))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const actorName = new Map((actors ?? []).map((a) => [a.id, a.full_name ?? a.email ?? "Member"]));
  const history = (reviews ?? []).map((r) => ({
    id: r.id,
    decision: r.decision,
    comment: r.comment,
    version: r.version,
    actor: r.actor_id ? (actorName.get(r.actor_id) ?? "Former member") : "Former member",
    createdAt: r.created_at,
  }));

  const loadedAi = await loadAiConfig(supabase, membership.institutionId);
  const aiConfig = { ...loadedAi, models: modelsForRole(loadedAi, membership.role) };
  const definition = doc.template ? templateDefinitionSchema.safeParse(doc.template.definition) : null;
  const findings =
    definition?.success && current?.content
      ? checkDocument(definition.data, current.content as unknown as PmNode, {
          rules: active.ruleset.rules,
          courseClos: courseClos ? courseClos.map((c) => c.code) : null,
        })
      : null;

  const { count: myVersions } = await supabase
    .from("document_versions")
    .select("version", { count: "exact", head: true })
    .eq("document_id", doc.id)
    .eq("created_by", user.id);
  const editedByMe = (myVersions ?? 0) > 0;
  const mayEdit =
    can(membership.role, "documents.edit_any") || (doc.created_by === user.id && can(membership.role, "documents.create"));
  const locked = doc.status === "in_review";
  const canEdit = mayEdit && !locked;
  const specialist = DOCUMENT_TYPES.find((t) => t.id === doc.doc_type)?.agent ?? "jarvis";
  const agent = getAgent(specialist);

  return (
    <EditorShell
      doc={{
        id: doc.id,
        title: doc.title,
        doc_type: doc.doc_type,
        status: doc.status,
        current_version: doc.current_version,
        created_by: doc.created_by,
        submitted_by: doc.submitted_by,
        approved_version: doc.approved_version,
        course: doc.course ?? null,
        template: doc.template
          ? { name: doc.template.name, version: String(doc.template.version), status: doc.template.status }
          : null,
      }}
      initialContent={current?.content ?? null}
      canEdit={canEdit}
      mayEdit={mayEdit}
      lockedReason={locked ? "This document is under review — editing is locked until it is approved, withdrawn or returned." : undefined}
      canReview={can(membership.role, "documents.approve")}
      isAuthorOrSubmitter={doc.created_by === user.id || doc.submitted_by === user.id || editedByMe}
      findings={findings}
      active={active}
      history={history}
      versions={versions ?? []}
      agentName={agent.codename}
      agentId={specialist}
      aiModels={toModelChoices(aiConfig.models.filter((m) => m.structuredOutputs))}
      aiInitialModel={chooseModel(aiConfig.models.filter((m) => m.structuredOutputs), null, aiConfig.defaultModel)}
      showAiPanel={canEdit && can(membership.role, "agents.use")}
    />
  );
}
