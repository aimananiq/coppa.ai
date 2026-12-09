import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { KnowledgeUpload } from "@/components/settings/knowledge-upload";
import { Card } from "@/components/m3/card";
import { StatusChip } from "@/components/m3/status-chip";
import { SearchBar } from "@/components/m3/search-bar";
import { Button } from "@/components/m3/button";
import { deleteKnowledgeSource, retryKnowledgeSource } from "@/lib/actions/knowledge";
import { requireMembership } from "@/lib/auth/dal";
import { buildSearchQuery } from "@/lib/knowledge/query";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Knowledge base" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

type KnowledgeStatus = "queued" | "processing" | "ready" | "failed";

function knowledgeStatusVariant(status: KnowledgeStatus) {
  if (status === "ready") return "completed" as const;
  if (status === "failed") return "failed" as const;
  if (status === "processing") return "processing" as const;
  return "needs-attention" as const;
}

export default async function KnowledgePage({ searchParams }: PageProps<"/workspace/settings/knowledge">) {
  const membership = await requireMembership();
  const manage = can(membership.role, "knowledge.manage");
  const supabase = await createClient();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 300) : "";

  const [{ data: sources }, search] = await Promise.all([
    supabase
      .from("knowledge_sources")
      .select("id, title, file_name, size_bytes, status, error, chunk_count, created_at")
      .eq("institution_id", membership.institutionId)
      .order("created_at", { ascending: false }),
    q && buildSearchQuery(q)
      ? supabase.rpc("search_knowledge", { p_institution: membership.institutionId, p_query: buildSearchQuery(q)!, p_limit: 5 })
      : Promise.resolve({ data: null }),
  ]);

  return (
    <div className="grid gap-6 max-w-3xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Knowledge base</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Upload your institution&apos;s official documents (academic regulations, programme handbooks, QA manuals). Agents search
          them for each request and cite excerpts as [S1], [S2]… Text stays in your coursefile.ai database; only the excerpts
          relevant to a request are sent to the AI provider.
        </p>
      </div>

      {manage && (
        <Card variant="outlined" className="p-6 grid gap-3">
          <div>
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Add a document</h2>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Scanned PDFs without a text layer are not supported yet.</p>
          </div>
          <KnowledgeUpload />
        </Card>
      )}

      <section aria-labelledby="sources-heading" className="grid gap-3">
        <h2 id="sources-heading" className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Sources</h2>
        {sources && sources.length > 0 ? (
          <ul className="grid gap-2">
            {sources.map((s) => (
              <li key={s.id}>
                <Card variant="outlined" className="p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">{s.title}</p>
                      <StatusChip variant={knowledgeStatusVariant(s.status as KnowledgeStatus)} />
                    </div>
                    <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
                      {s.file_name} · {(s.size_bytes / 1024).toFixed(0)} KB · {s.chunk_count} passages · added {dateFmt.format(new Date(s.created_at))}
                    </p>
                    {s.error && <p className="mt-1 text-[14px] text-[var(--md-sys-color-error)]">{s.error}</p>}
                  </div>
                  {manage && (
                    <div className="flex gap-2 shrink-0">
                      {(s.status === "failed" || s.status === "queued") && (
                        <ActionForm action={retryKnowledgeSource} submitLabel="Retry processing" size="sm" variant="outline">
                          <input type="hidden" name="id" value={s.id} />
                        </ActionForm>
                      )}
                      <ActionForm action={deleteKnowledgeSource} submitLabel="Delete" size="sm" variant="ghost" pendingLabel="Deleting…">
                        <input type="hidden" name="id" value={s.id} />
                      </ActionForm>
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">No documents yet.</p>
        )}
      </section>

      <section aria-labelledby="kb-search-heading" className="grid gap-3">
        <h2 id="kb-search-heading" className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Test search</h2>
        <form className="flex gap-2" role="search">
          <label htmlFor="kb-q" className="sr-only">Search the knowledge base</label>
          <div className="flex-1">
            <input
              id="kb-q"
              name="q"
              defaultValue={q}
              placeholder="e.g. final examination weightage"
              className="w-full h-14 rounded-full border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:outline-[var(--md-sys-color-primary)]"
            />
          </div>
          <Button type="submit" variant="tonal">Search</Button>
        </form>
        {search.data && (
          search.data.length === 0 ? (
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">No matching passages.</p>
          ) : (
            <ol className="grid gap-2">
              {search.data.map((r, i) => (
                <li key={r.chunk_id}>
                  <Card variant="outlined" className="p-4">
                    <p className="text-[12px] font-medium text-[var(--md-sys-color-primary)]">S{i + 1} · {r.title}</p>
                    <p className="mt-1 text-[14px] line-clamp-4 whitespace-pre-wrap text-[var(--md-sys-color-on-surface)]">{r.content}</p>
                  </Card>
                </li>
              ))}
            </ol>
          )
        )}
      </section>
    </div>
  );
}
