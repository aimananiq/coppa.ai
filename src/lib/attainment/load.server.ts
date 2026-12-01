import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { loadActiveRuleset, type ActiveRuleset } from "@/lib/academic/active-ruleset";
import { computeCloAttainment, computePloAttainment, type CloAttainment, type PloAttainment } from "./model";

export interface OfferingAttainment {
  offering: { id: string; session: string; students: number; importedAt: string };
  course: { id: string; code: string; name: string; programme: { id: string; code: string } | null };
  clos: Array<CloAttainment & { statement: string }>;
  plos: Array<PloAttainment & { statement: string }>;
  active: ActiveRuleset;
}

/** Load one offering's results (RLS-scoped) and compute attainment with the active ruleset's thresholds. */
export async function loadOfferingAttainment(
  supabase: SupabaseClient<Database>,
  institutionId: string,
  offeringId: string,
): Promise<OfferingAttainment | null> {
  const { data: offering } = await supabase
    .from("course_offerings")
    .select("id, session_label, students, imported_at, course_id")
    .eq("id", offeringId)
    .eq("institution_id", institutionId)
    .maybeSingle();
  if (!offering) return null;
  const [{ data: course }, { data: results }, { data: clos }, active] = await Promise.all([
    supabase.from("courses").select("id, code, name, programme:programmes(id, code)").eq("id", offering.course_id).single(),
    supabase.from("clo_results").select("clo_id, assessed, score_sum, histogram").eq("offering_id", offering.id),
    supabase.from("course_outcomes").select("id, code, statement, clo_plo_mappings(plo_id)").eq("course_id", offering.course_id).order("code"),
    loadActiveRuleset(supabase, institutionId),
  ]);
  if (!course) return null;
  const { data: plos } = course.programme
    ? await supabase.from("programme_outcomes").select("id, code, statement").eq("programme_id", course.programme.id).order("code")
    : { data: [] as Array<{ id: string; code: string; statement: string }> };

  const { cloAttainmentThresholdPercent: threshold, cloTargetPercent: target } = active.ruleset.rules;
  const byClo = new Map((results ?? []).map((r) => [r.clo_id, r]));
  const cloRows = (clos ?? []).map((c) => {
    const r = byClo.get(c.id);
    const att = computeCloAttainment(
      { code: c.code, assessed: r?.assessed ?? 0, scoreSum: Number(r?.score_sum ?? 0), histogram: r?.histogram ?? [] },
      threshold,
      target,
    );
    return { ...att, statement: c.statement };
  });
  const ploCode = new Map((plos ?? []).map((p) => [p.id, p.code]));
  const mappings = (clos ?? []).flatMap((c) => c.clo_plo_mappings.map((m) => [c.code, ploCode.get(m.plo_id) ?? ""] as [string, string]));
  const ploRows = computePloAttainment((plos ?? []).map((p) => p.code), mappings, cloRows, target).map((p) => ({
    ...p,
    statement: (plos ?? []).find((x) => x.code === p.code)?.statement ?? "",
  }));
  return {
    offering: { id: offering.id, session: offering.session_label, students: offering.students, importedAt: offering.imported_at },
    course: { id: course.id, code: course.code, name: course.name, programme: course.programme },
    clos: cloRows,
    plos: ploRows,
    active,
  };
}

/** Plain-text attainment summary for agent context (facts only). */
export function formatAttainment(a: OfferingAttainment): string {
  const r = a.active.ruleset.rules;
  const lines = [
    `Attainment for ${a.course.code}, session ${a.offering.session} (${a.offering.students} students; ruleset ${a.active.ruleset.key}@${a.active.ruleset.version}, ${a.active.ruleset.status}).`,
    `Threshold: ${r.cloAttainmentThresholdPercent ?? "[TO VERIFY — not set]"}; target: ${r.cloTargetPercent ?? "[TO VERIFY — not set]"}.`,
  ];
  for (const c of a.clos) {
    lines.push(`- ${c.code}: assessed ${c.assessed}, mean ${c.mean ?? "n/a"}%, attained ${c.rate ?? "n/a"}${c.rate !== null ? "%" : ""} (${c.status.replace(/_/g, " ")})`);
  }
  for (const p of a.plos) {
    lines.push(`- ${p.code} (from ${p.from.join(", ") || "no mapped CLO data"}): ${p.rate ?? "n/a"}${p.rate !== null ? "%" : ""} (${p.status.replace(/_/g, " ")})`);
  }
  return lines.join("\n");
}
