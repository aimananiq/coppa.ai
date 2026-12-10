import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/app/action-form";
import { FileCard } from "@/components/files/file-card";
import { EmptyState } from "@/components/m3";
import { deleteGeneratedFile, renameGeneratedFile } from "@/lib/actions/files";
import { getAgent, isAgentId } from "@/lib/agents/registry";
import { requireMembership } from "@/lib/auth/dal";
import { safeFileName, type GeneratedFormat } from "@/lib/document-generation/schema";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Generated files" };

export default async function FilesPage() {
  const membership = await requireMembership();
  const supabase = await createClient();
  const { data: files } = await supabase
    .from("generated_files")
    .select("id, title, format, size_bytes, page_count, document_type, agent_id, conversation_id, source, created_at")
    .eq("institution_id", membership.institutionId)
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div className="mx-auto grid max-w-4xl gap-6 p-4 sm:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Generated files</h1>
        <p className="mt-1 text-sm text-[var(--md-sys-color-on-surface-variant)]">
          PDF, Word and Excel files created by the academic agents or exported from chat answers. Only you can see them. Every file is a
          draft for academic review.
        </p>
      </div>
      {!files || files.length === 0 ? (
        <EmptyState
          icon="file_present"
          title="No files yet"
          description='Ask an agent to "generate a PDF", or use the PDF / Word / Excel buttons under any answer.'
          action={{ label: "Open JARVIS", href: "/workspace/agents/jarvis" }}
        />
      ) : (
        <ul className="grid gap-4" aria-label="Generated files">
          {files.map((f) => {
            const format = f.format as GeneratedFormat;
            return (
              <li key={f.id} className="grid gap-2 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-4" aria-label={f.title}>
                <FileCard
                  file={{ id: f.id, title: f.title, fileName: safeFileName(f.title, format), format, sizeBytes: f.size_bytes, pageCount: f.page_count, documentType: f.document_type }}
                />
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  {new Date(f.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                  {f.agent_id && isAgentId(f.agent_id) ? ` · ${getAgent(f.agent_id).codename}` : ""}
                  {f.source === "message_export" ? " · exported from a chat answer" : ""}
                  {f.conversation_id && f.agent_id ? (
                    <>
                      {" · "}
                      <Link href={`/workspace/agents/${f.agent_id}?c=${f.conversation_id}`} className="text-[var(--md-sys-color-primary)] hover:underline">
                        open conversation
                      </Link>
                    </>
                  ) : null}
                </p>
                <details className="text-sm">
                  <summary className="cursor-pointer text-xs text-[var(--md-sys-color-on-surface-variant)]">Rename or delete</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <ActionForm action={renameGeneratedFile} submitLabel="Rename" size="sm" variant="outline" ariaLabel={`Rename ${f.title}`} resetOnSuccess={false}>
                      <input type="hidden" name="fileId" value={f.id} />
                      <div className="grid gap-1">
                        <label htmlFor={`rename-${f.id}`} className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">New name</label>
                        <input id={`rename-${f.id}`} name="title" defaultValue={f.title} minLength={3} maxLength={200} required className="h-9 w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]" />
                      </div>
                    </ActionForm>
                    <ActionForm action={deleteGeneratedFile} submitLabel="Delete file" size="sm" variant="destructive" ariaLabel={`Delete ${f.title}`} confirmMessage="Delete this file permanently.">
                      <input type="hidden" name="fileId" value={f.id} />
                    </ActionForm>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
