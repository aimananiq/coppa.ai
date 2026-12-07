import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ExternalLink, FileEdit, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Coursefile" };

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

type Generation = {
  id: string;
  course_code: string | null;
  course_name: string | null;
  credits: number | null;
  status: string | null;
  quality_score: number | null;
  channel: string | null;
  created_at: string;
};

type CoursefileDocument = {
  id: string;
  doc_type: string | null;
  doc_label: string | null;
  quality_score: number | null;
  page_count: number | null;
  file_id: string | null;
  created_at: string;
};

type GenerationEvent = {
  id: string;
  total_tokens: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_myr: number | null;
  duration_ms: number | null;
  drive_folder_url: string | null;
};

function qualityBadge(score: number | null) {
  if (score === null) return <span className="text-muted-foreground">—</span>;
  const pct = Math.round(score * 100);
  const variant: "default" | "secondary" | "destructive" =
    pct >= 80 ? "default" : pct >= 60 ? "secondary" : "destructive";
  return <Badge variant={variant}>{pct}%</Badge>;
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export default async function CoursefileDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const membership = await requireMembership();
  const supabase = await createClient();

  // Tables not yet in generated types — use `as never` casts per project pattern.
  const { data: generation } = await (
    supabase
      .from("coursefile_generations" as never)
      .select("id, course_code, course_name, credits, status, quality_score, channel, created_at")
      .eq("institution_id" as never, membership.institutionId)
      .eq("id" as never, id)
      .single() as unknown as Promise<{ data: Generation | null; error: unknown }>
  );

  if (!generation) notFound();

  const { data: documents } = await (
    supabase
      .from("coursefile_documents" as never)
      .select("id, doc_type, doc_label, quality_score, page_count, file_id, created_at")
      .eq("generation_id" as never, generation.id)
      .order("created_at" as never, { ascending: true }) as unknown as Promise<{
      data: CoursefileDocument[] | null;
      error: unknown;
    }>
  );

  // Query generation_events for metadata matching this institution + course.
  // The table is not in generated types — use `as never` casts.
  const { data: eventRow } = await (
    supabase
      .from("generation_events" as never)
      .select(
        "id, total_tokens, input_tokens, output_tokens, cost_myr, duration_ms, drive_folder_url"
      )
      .eq("institution_id" as never, membership.institutionId)
      .eq("course_code" as never, generation.course_code ?? "")
      .order("started_at" as never, { ascending: false })
      .limit(1)
      .maybeSingle() as unknown as Promise<{ data: GenerationEvent | null; error: unknown }>
  );

  const docs = documents ?? [];
  const event: GenerationEvent | null = eventRow;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/workspace/coursefiles" className="hover:text-foreground hover:underline">
          Coursefiles
        </Link>
        <span className="mx-2" aria-hidden>
          /
        </span>
        <span className="text-foreground">{generation.course_code ?? "Unknown course"}</span>
      </nav>

      <header className="grid gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {generation.course_code ?? "—"}
              {generation.course_name ? (
                <span className="ml-2 font-normal text-muted-foreground">
                  {generation.course_name}
                </span>
              ) : null}
            </h1>
            {generation.credits !== null && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {generation.credits} credit{generation.credits !== 1 ? "s" : ""}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {generation.channel && (
              <Badge variant="outline" className="capitalize">
                {generation.channel === "whatsapp" ? "WhatsApp" : generation.channel}
              </Badge>
            )}
            {generation.status && (
              <Badge variant="secondary" className="capitalize">
                {generation.status}
              </Badge>
            )}
            {qualityBadge(generation.quality_score)}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Generated {dateFmt.format(new Date(generation.created_at))}
        </p>

        {/* Generation metadata */}
        {event && (
          <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-2 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
            <div className="flex items-center gap-1.5">
              <dt className="text-muted-foreground">Tokens</dt>
              <dd className="font-medium tabular-nums">
                {event.total_tokens !== null
                  ? event.total_tokens.toLocaleString()
                  : "—"}
              </dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="text-muted-foreground">Cost</dt>
              <dd className="font-medium tabular-nums">
                {event.cost_myr !== null
                  ? `MYR ${event.cost_myr.toFixed(4)}`
                  : "—"}
              </dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="text-muted-foreground">Duration</dt>
              <dd className="font-medium tabular-nums">{formatDuration(event.duration_ms)}</dd>
            </div>
            {event.drive_folder_url && (
              <div className="flex items-center gap-1.5">
                <dt className="sr-only">Google Drive</dt>
                <dd>
                  <a
                    href={event.drive_folder_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                    View in Drive
                  </a>
                </dd>
              </div>
            )}
          </dl>
        )}
      </header>

      {docs.length === 0 ? (
        <div className="rounded-2xl border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">No documents in this generation yet.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Document</th>
                <th className="px-4 py-2 font-medium">Score</th>
                <th className="px-4 py-2 font-medium">Pages</th>
                <th className="px-4 py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {docs.map((doc) => (
                <tr key={doc.id}>
                  <td className="px-4 py-3 font-medium">
                    {doc.doc_label ?? doc.doc_type ?? "Document"}
                  </td>
                  <td className="px-4 py-3">{qualityBadge(doc.quality_score)}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {doc.page_count !== null ? doc.page_count : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-3">
                      {doc.file_id ? (
                        <>
                          <Link
                            href={`/api/files/${doc.file_id}?inline=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Preview
                          </Link>
                          <Link
                            href={`/api/files/${doc.file_id}`}
                            className="text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Download
                          </Link>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not available</span>
                      )}
                      {doc.doc_type && (
                        <Link
                          href={`/workspace/coursefiles/${generation.id}/edit/${doc.doc_type}`}
                          className="inline-flex items-center gap-1 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`Edit ${doc.doc_label ?? doc.doc_type}`}
                        >
                          <FileEdit aria-hidden="true" className="h-3.5 w-3.5" />
                          Edit
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled
                        aria-label={`Re-generate ${doc.doc_label ?? doc.doc_type ?? "document"}`}
                        className="inline-flex cursor-not-allowed items-center gap-1 text-muted-foreground opacity-50"
                        title="Re-generate (coming soon)"
                      >
                        <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                        Re-generate
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
