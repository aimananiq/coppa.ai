import "server-only";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";
import { SurveyResponseTable } from "./response-table";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Survey Responses — Admin" };

export default async function SurveyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  const { data: survey } = await db
    .from("surveys")
    .select("id, slug, title, description, status, created_at")
    .eq("id", id)
    .maybeSingle();

  if (!survey) notFound();
  const s = survey as { id: string; slug: string; title: string; description: string; status: string; created_at: string };

  const { data: responses, count } = await db
    .from("survey_responses")
    .select("id, data, respondent_meta, submitted_at", { count: "exact" })
    .eq("survey_id", id)
    .order("submitted_at", { ascending: false });

  const responseList = (responses ?? []) as Array<{
    id: string;
    data: Record<string, unknown>;
    respondent_meta: Record<string, unknown>;
    submitted_at: string;
  }>;

  return (
    <div className="grid gap-6 max-w-6xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          {s.title}
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          {count ?? 0} responses · {s.status} · /survey/{s.slug}
        </p>
      </div>

      {/* Export button */}
      <div className="flex gap-3">
        <Button variant="tonal" icon="download" href={`/api/admin/surveys/${id}/export`}>
          Export CSV
        </Button>
        <Button variant="outlined" icon="open_in_new" href={`/survey/${s.slug}`}>
          Open survey
        </Button>
      </div>

      {/* Response table */}
      {responseList.length > 0 ? (
        <SurveyResponseTable responses={responseList} />
      ) : (
        <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
          <Icon name="inbox" size={48} className="text-[var(--md-sys-color-outline)]" />
          <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">No responses yet.</p>
        </Card>
      )}
    </div>
  );
}
