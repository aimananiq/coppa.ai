import "server-only";
import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { CoursefileFilterBar } from "@/components/coursefiles/coursefile-filter-bar";

export const metadata: Metadata = { title: "Coursefiles" };

type Generation = {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string | null;
  quality_score: number | null;
  created_at: string;
};

export default async function CoursefilesPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  // Query generation_events (the table the pipeline actually writes to).
  const { data: rawGenerations, error: genError } = await (
    supabase
      .from("generation_events" as never)
      .select("id, course_code, course_name, status, avg_quality_score, started_at")
      .eq("institution_id" as never, membership.institutionId)
      .order("started_at" as never, { ascending: false })
      .limit(50) as unknown as Promise<{ data: Array<{ id: string; course_code: string | null; course_name: string | null; status: string | null; avg_quality_score: number | null; started_at: string }> | null; error: unknown }>
  );
  if (genError) console.error("[coursefiles] query error:", genError);
  const generations: Generation[] | null = rawGenerations?.map((r) => ({
    id: r.id,
    course_code: r.course_code,
    course_name: r.course_name,
    status: r.status,
    quality_score: r.avg_quality_score,
    created_at: r.started_at,
  })) ?? null;

  return (
    <div className="grid gap-4 p-4 sm:p-6">
      <header>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Coursefiles
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          AI-generated course file packages for {membership.institutionName}.
        </p>
      </header>
      <CoursefileFilterBar generations={generations ?? []} />
    </div>
  );
}
