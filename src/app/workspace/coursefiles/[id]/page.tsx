import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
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

function qualityBadge(score: number | null) {
  if (score === null) return <span className="text-muted-foreground">—</span>;
  const pct = Math.round(score * 100);
  const variant: "default" | "secondary" | "destructive" =
    pct >= 80 ? "default" : pct >= 60 ? "secondary" : "destructive";
  return <Badge variant={variant}>{pct}%</Badge>;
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

  const docs = documents ?? [];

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
                    {doc.file_id ? (
                      <div className="flex flex-wrap gap-3">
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
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Not available</span>
                    )}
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
