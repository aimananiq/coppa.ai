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

  // Table not yet in generated types — use `as never` casts per project pattern.
  const { data: generations } = await (
    supabase
      .from("coursefile_generations" as never)
      .select("id, course_code, course_name, status, quality_score, created_at")
      .eq("institution_id" as never, membership.institutionId)
      .order("created_at" as never, { ascending: false })
      .limit(50) as unknown as Promise<{ data: Generation[] | null; error: unknown }>
  );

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
