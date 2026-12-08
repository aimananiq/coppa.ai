import "server-only";
import Link from "next/link";
import type { Metadata } from "next";
import { Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS } from "@/lib/tenant/types";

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

/** Returns a coloured percentage span based on task thresholds (90+, 70-89, <70). */
function qualityDisplay(score: number | null) {
  if (score === null) return null;
  // Score is stored as integer 0-100 (not 0-1 decimal)
  const pct = score > 1 ? Math.round(score) : Math.round(score * 100);
  let colorClass: string;
  if (pct >= 90) {
    colorClass = "text-green-600 dark:text-green-400";
  } else if (pct >= 70) {
    colorClass = "text-amber-500 dark:text-amber-400";
  } else {
    colorClass = "text-destructive";
  }
  return (
    <span className={`text-sm font-medium tabular-nums ${colorClass}`} aria-label={`Quality score ${pct}/100`}>
      {pct}/100
    </span>
  );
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

  // Fetch tier config and monthly usage in parallel.
  const [tenantConfig, monthlyCount] = await Promise.all([
    getTenantConfig(supabase, membership.institutionId),
    getMonthlyGenerationCount(supabase, membership.institutionId).catch(() => 0),
  ]);

  const tier = tenantConfig?.tier ?? "free";
  const limits = TIER_LIMITS[tier];
  const isUnlimited = limits.maxGenerations === -1;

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
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Coursefiles</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            AI-generated course file packages for {membership.institutionName}.
          </p>
        </div>
        <Link
          href="/workspace/upload"
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Upload aria-hidden="true" className="h-4 w-4" />
          Upload Table 4
        </Link>
      </header>

      {/* Tier usage indicator */}
      <div
        className="flex items-center justify-between rounded-xl border bg-muted/40 px-4 py-3 text-sm"
        aria-label="Monthly generation usage"
      >
        <span className="text-muted-foreground capitalize">
          {tier} plan
        </span>
        {isUnlimited ? (
          <span className="font-medium">
            {monthlyCount} generated this month &mdash; unlimited
          </span>
        ) : (
          <span className="font-medium">
            {monthlyCount} / {limits.maxGenerations} generations used this month
          </span>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load coursefiles.
        </p>
      ) : !generations || generations.length === 0 ? (
        <div className="rounded-2xl border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No coursefiles yet. Upload a Table 4 or send a request via WhatsApp to generate one.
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
                  {qualityDisplay(g.quality_score)}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
