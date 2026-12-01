import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { DocumentEditor } from "@/components/editor/document-editor";
import { Badge } from "@/components/ui/badge";
import { getAgent } from "@/lib/agents/registry";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { DOCUMENT_TYPES, documentTypeLabel } from "@/lib/documents/types";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default async function DocumentPage({ params }: PageProps<"/workspace/documents/[documentId]">) {
  const { documentId } = await params;
  if (!z.uuid().safeParse(documentId).success) notFound();
  const user = await requireUser();
  const membership = await requireMembership();
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, title, doc_type, status, current_version, created_by")
    .eq("id", documentId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!doc) notFound();

  const [{ data: current }, { data: versions }] = await Promise.all([
    supabase.from("document_versions").select("content").eq("document_id", doc.id).eq("version", doc.current_version).single(),
    supabase.from("document_versions").select("version, created_at").eq("document_id", doc.id).order("version", { ascending: false }).limit(20),
  ]);

  const canEdit =
    can(membership.role, "documents.edit_any") || (doc.created_by === user.id && can(membership.role, "documents.create"));
  const specialist = DOCUMENT_TYPES.find((t) => t.id === doc.doc_type)?.agent;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8 lg:grid-cols-[1fr_14rem]">
      <div className="grid min-w-0 gap-4">
        <Link href="/workspace/documents" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Documents
        </Link>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{doc.title}</h1>
          <Badge variant="secondary">{documentTypeLabel(doc.doc_type)}</Badge>
          <Badge variant="outline">{doc.status}</Badge>
        </header>
        <DocumentEditor
          documentId={doc.id}
          version={doc.current_version}
          initialContent={current?.content ?? null}
          editable={canEdit}
        />
      </div>
      <aside className="grid content-start gap-4 text-sm">
        {specialist && (
          <div className="rounded-xl border bg-card p-4">
            <p className="font-medium">Need help drafting?</p>
            <p className="mt-1 text-muted-foreground">{getAgent(specialist).codename} specialises in this document type.</p>
            <Link href={`/workspace/agents/${specialist}`} className="mt-2 inline-block font-medium text-primary hover:underline">
              Ask {getAgent(specialist).codename}
            </Link>
          </div>
        )}
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 font-medium">Version history</p>
          <ul className="grid gap-1.5">
            {(versions ?? []).map((v) => (
              <li key={v.version} className="flex items-center justify-between gap-2">
                <span>v{v.version}</span>
                <span className="text-xs text-muted-foreground">{dateFmt.format(new Date(v.created_at))}</span>
                <a href={`/api/documents/${doc.id}/export?format=docx&version=${v.version}`} className="text-xs text-primary hover:underline">
                  .docx
                </a>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
