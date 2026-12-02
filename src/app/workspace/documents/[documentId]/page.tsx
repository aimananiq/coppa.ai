import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { FindingsPanel } from "@/components/academic/findings-panel";
import { AiDraftPanel } from "@/components/documents/ai-draft-panel";
import { DocumentEditor } from "@/components/editor/document-editor";
import { ReviewPanel } from "@/components/documents/review-panel";
import { Badge } from "@/components/ui/badge";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { getAgent } from "@/lib/agents/registry";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { DOCUMENT_TYPES, documentTypeLabel } from "@/lib/documents/types";
import type { PmNode } from "@/lib/export/model";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { checkDocument } from "@/lib/templates/checks";
import { templateDefinitionSchema } from "@/lib/templates/schema";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { toModelChoices } from "@/lib/ai/model-choices";
import { chooseModel } from "@/lib/ai/models";

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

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

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8 lg:grid-cols-[1fr_18rem]">
      <div className="grid min-w-0 content-start gap-4">
        <Link href="/workspace/documents" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Documents
        </Link>
        <header className="grid gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{doc.title}</h1>
            <Badge variant="secondary">{documentTypeLabel(doc.doc_type)}</Badge>
            <Badge variant="outline">{doc.status}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {doc.course ? (
              <>Course: <Link href={`/workspace/courses/${doc.course.id}`} className="text-primary hover:underline">{doc.course.code} — {doc.course.name}</Link></>
            ) : (
              "Not linked to a course"
            )}
            {doc.template && (
              <> · Template: {doc.template.name} v{doc.template.version}{doc.template.status !== "verified" && " (unverified)"}</>
            )}
          </p>
        </header>
        {findings && <FindingsPanel title="Document checks" findings={findings} active={active} />}
        <DocumentEditor
          documentId={doc.id}
          version={doc.current_version}
          initialContent={current?.content ?? null}
          editable={canEdit}
          lockedReason={locked ? "This document is under review — editing is locked until it is approved, withdrawn or returned." : undefined}
        />
      </div>
      <aside className="grid content-start gap-4 text-sm">
        <ReviewPanel
          documentId={doc.id}
          currentVersion={doc.current_version}
          status={doc.status}
          approvedVersion={doc.approved_version}
          canEdit={mayEdit}
          canReview={can(membership.role, "documents.approve")}
          isAuthorOrSubmitter={doc.created_by === user.id || doc.submitted_by === user.id || editedByMe}
          history={history}
        />
        {canEdit && can(membership.role, "agents.use") && (
          <AiDraftPanel
            documentId={doc.id}
            agentName={getAgent(specialist).codename}
            models={toModelChoices(aiConfig.models.filter((m) => m.structuredOutputs))}
            initialModel={chooseModel(aiConfig.models.filter((m) => m.structuredOutputs), null, aiConfig.defaultModel)}
          />
        )}
        <div className="rounded-xl border bg-card p-4">
          <p className="font-medium">Discuss with {getAgent(specialist).codename}</p>
          <p className="mt-1 text-muted-foreground">{getAgent(specialist).title}{doc.course ? `, with ${doc.course.code} as context` : ""}.</p>
          <Link
            href={`/workspace/agents/${specialist}${doc.course ? `?course=${doc.course.id}` : ""}`}
            className="mt-2 inline-block font-medium text-primary hover:underline"
          >
            Open chat
          </Link>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 font-medium">Version history</p>
          <ul className="grid gap-1.5">
            {(versions ?? []).map((v) => (
              <li key={v.version} className="flex items-center justify-between gap-2">
                <span>v{v.version}</span>
                <span className="text-xs text-muted-foreground">{dateFmt.format(new Date(v.created_at))}</span>
                <a href={`/api/documents/${doc.id}/export?format=docx&version=${v.version}`} className="text-xs text-primary hover:underline">.docx</a>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
