import "server-only";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle, FileUp, Search, Sparkles } from "lucide-react";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS } from "@/lib/tenant/types";

export const metadata: Metadata = { title: "Upload Table 4" };

const STEPS = [
  {
    icon: FileUp,
    title: "File is processed",
    desc: "Your Table 4 is parsed and its structure preserved as versioned records. The original is never modified.",
  },
  {
    icon: Search,
    title: "Research is retrieved",
    desc: "JEBAT searches Q1 journals for evidence aligned to your course outcomes and assessment strategy.",
  },
  {
    icon: Sparkles,
    title: "7 documents are generated",
    desc: "Course outline, assessment plan, rubrics and more — each validated against COPPA standards with a quality score above target.",
  },
  {
    icon: CheckCircle,
    title: "Files land in your Drive",
    desc: "Generated PDFs are delivered to your connected Google Drive folder and appear in Generated files.",
  },
] as const;

export default async function UploadPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const monthlyCount = await getMonthlyGenerationCount(supabase, membership.institutionId);
  const limits = TIER_LIMITS[config.tier];
  const isUnlimited = limits.maxGenerations === -1;
  const remaining = isUnlimited ? null : limits.maxGenerations - monthlyCount;
  const overLimit = !isUnlimited && monthlyCount >= limits.maxGenerations;

  return (
    <div className="mx-auto grid max-w-2xl gap-8 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Upload Table 4</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload your Table 4 (Word or Excel) and JEBAT will generate 7 MQA-compliant coursefile
          documents automatically.
        </p>
      </header>

      {overLimit ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
          <div className="grid gap-2">
            <p className="font-medium text-destructive">Monthly generation limit reached</p>
            <p className="text-muted-foreground">
              Your <strong>{config.tier}</strong> plan allows{" "}
              {limits.maxGenerations} generation{limits.maxGenerations === 1 ? "" : "s"} per month.
              You have used all {monthlyCount} this month.
            </p>
            <Link
              href="/workspace/settings/subscription"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Upgrade your plan <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed bg-card p-8 text-center">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-muted">
            <FileUp className="size-7 text-muted-foreground" aria-hidden />
          </div>
          <p className="text-sm font-medium">Drag and drop your Table 4 here</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Word (.docx) or Excel (.xlsx) · max 20 MB
          </p>
          <p className="mt-4 text-xs text-muted-foreground">
            File upload will be enabled in the next release.
          </p>
        </div>
      )}

      {!overLimit && remaining !== null && (
        <p className="text-xs text-muted-foreground">
          {remaining} generation{remaining === 1 ? "" : "s"} remaining this month on your{" "}
          <strong>{config.tier}</strong> plan.{" "}
          <Link
            href="/workspace/settings/subscription"
            className="text-primary hover:underline"
          >
            Upgrade
          </Link>
        </p>
      )}

      {!overLimit && isUnlimited && (
        <p className="text-xs text-muted-foreground">
          Unlimited generations on your <strong>{config.tier}</strong> plan.
        </p>
      )}

      <section aria-labelledby="steps-heading">
        <h2 id="steps-heading" className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          What happens next
        </h2>
        <ol className="grid gap-4">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="flex items-start gap-4">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                  {i + 1}
                </div>
                <div className="grid gap-0.5 pt-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Icon className="size-4 text-muted-foreground" aria-hidden />
                    {step.title}
                  </div>
                  <p className="text-xs text-muted-foreground">{step.desc}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
