import "server-only";
import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { SURVEY_SCHEMAS } from "@/lib/survey/schemas";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Surveys — Admin" };

export default async function AdminSurveysPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  const { data: surveys } = await db
    .from("surveys")
    .select("id, slug, title, status, created_at")
    .order("created_at", { ascending: false });

  // Get response counts per survey
  const surveyList = (surveys ?? []) as Array<{ id: string; slug: string; title: string; status: string; created_at: string }>;
  const counts = new Map<string, number>();
  for (const s of surveyList) {
    const { count } = await db
      .from("survey_responses")
      .select("*", { count: "exact", head: true })
      .eq("survey_id", s.id);
    counts.set(s.id, count ?? 0);
  }

  return (
    <div className="grid gap-6 max-w-5xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Surveys
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Research survey instruments and response data.
        </p>
      </div>

      {/* Available survey links */}
      <Card variant="outlined" className="p-6 grid gap-3">
        <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">Survey links</p>
        <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
          Share these links with respondents. No login required.
        </p>
        <div className="grid gap-2">
          {Object.entries(SURVEY_SCHEMAS).map(([slug, schema]) => (
            <div key={slug} className="flex items-center justify-between gap-4 rounded-[8px] border border-[var(--md-sys-color-outline-variant)] px-4 py-3">
              <div>
                <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">{schema.title}</p>
                <p className="text-[12px] font-mono text-[var(--md-sys-color-on-surface-variant)]">
                  /survey/{slug}
                </p>
              </div>
              <Button variant="tonal" icon="open_in_new" href={`/survey/${slug}`}>
                Open
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {/* Survey response data */}
      {surveyList.length > 0 ? (
        <div className="grid gap-4">
          <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
            Response data
          </h2>
          {surveyList.map((s) => (
            <Link
              key={s.id}
              href={`/workspace/admin/surveys/${s.id}`}
              className="rounded-[16px] border border-[var(--md-sys-color-outline-variant)] p-5 hover-lift transition-[transform,box-shadow] block"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">{s.title}</p>
                  <p className="text-[12px] font-mono text-[var(--md-sys-color-on-surface-variant)]">{s.slug}</p>
                </div>
                <div className="text-right">
                  <p className="text-[28px] leading-[36px] tabular-nums font-normal text-[var(--md-sys-color-primary)]">
                    {counts.get(s.id) ?? 0}
                  </p>
                  <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">responses</p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-3 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                <span className={`inline-flex items-center gap-1 font-medium ${s.status === "active" ? "text-[var(--md-sys-color-primary)]" : "text-[var(--md-sys-color-error)]"}`}>
                  <Icon name={s.status === "active" ? "check_circle" : "cancel"} size={18} />
                  {s.status}
                </span>
                <span>Created {new Date(s.created_at).toLocaleDateString("en-MY", { dateStyle: "medium" })}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
          <Icon name="poll" size={48} className="text-[var(--md-sys-color-outline)]" />
          <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
            No responses yet. Share the survey links above to start collecting data.
          </p>
        </Card>
      )}
    </div>
  );
}
