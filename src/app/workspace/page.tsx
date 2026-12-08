import Link from "next/link";
import type { Metadata } from "next";
import { Upload, FileText, ArrowRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAgent, isAgentId } from "@/lib/agents/registry";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { documentTypeLabel } from "@/lib/documents/types";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/rbac/roles";
import { getT } from "@/lib/i18n/server";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { getTenantConfig } from "@/lib/tenant/config";
import { TIER_LIMITS } from "@/lib/tenant/types";

export const metadata: Metadata = { title: "Dashboard" };

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default async function DashboardPage() {
  const user = await requireUser();
  const membership = await requireMembership();
  const supabase = await createClient();
  const t = await getT();
  const reviewer = can(membership.role, "documents.approve");
  const [{ data: documents }, { data: conversations }, { data: awaiting }, tenantConfig, monthlyCount] = await Promise.all([
    supabase
      .from("documents")
      .select("id, title, doc_type, status, updated_at")
      .eq("institution_id", membership.institutionId)
      .order("updated_at", { ascending: false })
      .limit(5),
    supabase
      .from("conversations")
      .select("id, title, agent_id, updated_at")
      .eq("institution_id", membership.institutionId)
      .order("updated_at", { ascending: false })
      .limit(5),
    reviewer
      ? supabase
          .from("documents")
          .select("id, title, doc_type, submitted_at, created_by, submitted_by")
          .eq("institution_id", membership.institutionId)
          .eq("status", "in_review")
          .order("submitted_at", { ascending: true })
          .limit(20)
      : Promise.resolve({ data: [] as { id: string; title: string; doc_type: string; submitted_at: string | null; created_by: string; submitted_by: string | null }[] }),
    getTenantConfig(supabase, membership.institutionId),
    getMonthlyGenerationCount(supabase, membership.institutionId).catch(() => 0),
  ]);
  const toReview = (awaiting ?? []).filter((d) => d.created_by !== user.id && d.submitted_by !== user.id);

  const tier = tenantConfig?.tier ?? "free";
  const limits = TIER_LIMITS[tier];
  const isUnlimited = limits.maxGenerations === -1;

  return (
    <div className="mx-auto grid max-w-6xl gap-8 p-4 sm:p-8">
      <header>
        <p className="text-sm text-muted-foreground">{membership.institutionName}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{t("dash.welcome")}{user.fullName ? `, ${user.fullName}` : ""}</h1>
      </header>

      {/* Upload CTA */}
      <section aria-labelledby="upload-cta-heading" className="grid gap-4">
        <div className="flex flex-col gap-4 rounded-2xl border bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-1">
            <h2 id="upload-cta-heading" className="text-lg font-semibold">
              Generate MQA-quality coursefiles
            </h2>
            <p className="text-sm text-muted-foreground">
              Upload a Table 4 to generate 7 MQA-quality coursefiles automatically.
            </p>
          </div>
          <Link
            href="/workspace/upload"
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            Upload Table 4
          </Link>
        </div>

        {/* Quick stats */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div
            className="flex items-center justify-between rounded-xl border bg-muted/40 px-4 py-3 text-sm"
            aria-label="Monthly generation usage"
          >
            <span className="text-muted-foreground capitalize">{tier} plan</span>
            <span className="font-medium tabular-nums">
              {isUnlimited
                ? `${monthlyCount} generated this month`
                : `${monthlyCount} / ${limits.maxGenerations} this month`}
            </span>
          </div>
          <Link
            href="/workspace/coursefiles"
            className="flex items-center justify-between rounded-xl border bg-muted/40 px-4 py-3 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="View all coursefiles"
          >
            <span className="flex items-center gap-2 text-muted-foreground">
              <FileText aria-hidden="true" className="h-4 w-4" />
              View all coursefiles
            </span>
            <ArrowRight aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
          </Link>
        </div>
      </section>

      {reviewer && (
        <Card>
          <CardHeader>
            <CardTitle>{t("dash.awaiting")}</CardTitle>
            <CardDescription>{t("dash.awaitingDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {toReview.length > 0 ? (
              <ul className="divide-y">
                {toReview.map((d) => (
                  <li key={d.id} className="py-2">
                    <Link href={`/workspace/documents/${d.id}`} className="font-medium hover:underline">{d.title}</Link>
                    <p className="text-xs text-muted-foreground">
                      {documentTypeLabel(d.doc_type)}
                      {d.submitted_at ? ` · submitted ${dateFmt.format(new Date(d.submitted_at))}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("dash.nothingToReview")}</p>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("dash.recentDocs")}</CardTitle>
            <CardDescription>{t("dash.recentDocsDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {documents && documents.length > 0 ? (
              <ul className="divide-y">
                {documents.map((d) => (
                  <li key={d.id} className="py-2">
                    <Link href={`/workspace/documents/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {documentTypeLabel(d.doc_type)} · {d.status} · {dateFmt.format(new Date(d.updated_at))}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("dash.noDocs")} <Link href="/workspace/documents" className="text-primary hover:underline">{t("dash.createOne")}</Link>.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("dash.recentChats")}</CardTitle>
            <CardDescription>{t("dash.recentChatsDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {conversations && conversations.length > 0 ? (
              <ul className="divide-y">
                {conversations.map((c) => (
                  <li key={c.id} className="py-2">
                    <Link href={`/workspace/agents/${c.agent_id}?c=${c.id}`} className="font-medium hover:underline">
                      {c.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {isAgentId(c.agent_id) ? getAgent(c.agent_id).codename : c.agent_id} · {dateFmt.format(new Date(c.updated_at))}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("dash.noChats")} <Link href="/workspace/agents/jarvis" className="text-primary hover:underline">JARVIS</Link>.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
