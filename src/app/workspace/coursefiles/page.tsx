import "server-only";
import Link from "next/link";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Coursefiles" };

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

type Generation = {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string | null;
  quality_score: number | null;
  channel: string | null;
  created_at: string;
};

function qualityBadge(score: number | null) {
  if (score === null) return null;
  const pct = Math.round(score * 100);
  const variant: "default" | "secondary" | "destructive" =
    pct >= 80 ? "default" : pct >= 60 ? "secondary" : "destructive";
  return <Badge variant={variant}>{pct}%</Badge>;
}

function channelBadge(channel: string | null) {
  if (!channel) return null;
  return (
    <Badge variant="outline" className="capitalize">
      {channel === "whatsapp" ? "WhatsApp" : channel}
    </Badge>
  );
}

export default async function CoursefilesPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  // Table not yet in generated types — use `as never` casts per project pattern.
  const { data: generations, error } = await (
    supabase
      .from("coursefile_generations" as never)
      .select("id, course_code, course_name, status, quality_score, channel, created_at")
      .eq("institution_id" as never, membership.institutionId)
      .order("created_at" as never, { ascending: false })
      .limit(50) as unknown as Promise<{ data: Generation[] | null; error: unknown }>
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Coursefiles</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          AI-generated course file packages for {membership.institutionName}.
        </p>
      </header>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load coursefiles.
        </p>
      ) : !generations || generations.length === 0 ? (
        <div className="rounded-2xl border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No coursefiles yet. Send a course file request via WhatsApp to generate one.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3" aria-label="Coursefile generations">
          {generations.map((g) => (
            <li key={g.id}>
              <Link
                href={`/workspace/coursefiles/${g.id}`}
                className="flex flex-col gap-2 rounded-2xl border bg-card p-4 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="grid gap-0.5">
                  <span className="font-medium">
                    {g.course_code ? (
                      <>
                        <span className="text-primary">{g.course_code}</span>
                        {g.course_name ? ` — ${g.course_name}` : ""}
                      </>
                    ) : (
                      <span className="text-muted-foreground">Unknown course</span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {dateFmt.format(new Date(g.created_at))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {channelBadge(g.channel)}
                  {g.status && (
                    <Badge variant="secondary" className="capitalize">
                      {g.status}
                    </Badge>
                  )}
                  {qualityBadge(g.quality_score)}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
