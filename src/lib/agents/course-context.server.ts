import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { CourseContextData } from "./course-context";
import { formatAttainment, loadOfferingAttainment } from "@/lib/attainment/load.server";

/** Load a course (scoped to the institution, through RLS) with CLOs, mappings and programme PLOs. */
export async function loadCourseContext(
  supabase: SupabaseClient<Database>,
  institutionId: string,
  courseId: string,
): Promise<CourseContextData | null> {
  const { data: course } = await supabase
    .from("courses")
    .select("id, code, name, credits, programme:programmes(id, code, name)")
    .eq("id", courseId)
    .eq("institution_id", institutionId)
    .maybeSingle();
  if (!course) return null;
  const [{ data: clos }, { data: plos }] = await Promise.all([
    supabase.from("course_outcomes").select("code, statement, taxonomy_level, clo_plo_mappings(plo_id)").eq("course_id", course.id).order("code"),
    course.programme
      ? supabase.from("programme_outcomes").select("id, code, statement").eq("programme_id", course.programme.id).order("code")
      : Promise.resolve({ data: [] as Array<{ id: string; code: string; statement: string }> }),
  ]);
  const ploCode = new Map((plos ?? []).map((p) => [p.id, p.code]));
  const { data: latest } = await supabase
    .from("course_offerings")
    .select("id")
    .eq("course_id", course.id)
    .order("imported_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const attainment = latest ? await loadOfferingAttainment(supabase, institutionId, latest.id) : null;
  return {
    attainmentSummary: attainment ? formatAttainment(attainment) : null,
    code: course.code,
    name: course.name,
    credits: course.credits,
    programme: course.programme ? { code: course.programme.code, name: course.programme.name } : null,
    clos: (clos ?? []).map((c) => ({
      code: c.code,
      statement: c.statement,
      level: c.taxonomy_level,
      plos: c.clo_plo_mappings.map((m) => ploCode.get(m.plo_id)).filter((v): v is string => Boolean(v)),
    })),
    plos: (plos ?? []).map((p) => ({ code: p.code, statement: p.statement })),
  };
}
