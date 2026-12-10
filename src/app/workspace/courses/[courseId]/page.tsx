import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Icon } from "@/components/m3/icon";
import { ActionForm } from "@/components/app/action-form";
import { AttainmentImport } from "@/components/academic/attainment-import";
import { FindingsPanel } from "@/components/academic/findings-panel";
import { Card } from "@/components/m3/card";
import { createClo, deleteClo, deleteCourse, saveMappings, updateClo } from "@/lib/actions/academic";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { validateMapping, validateOutcome, type Finding } from "@/lib/academic/validators";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

function LevelSelect({ id, levels, defaultValue }: { id: string; levels: string[]; defaultValue?: string | null }) {
  return (
    <select id={id} name="taxonomyLevel" defaultValue={defaultValue ?? ""} className="h-8 rounded-lg border bg-background px-2 text-sm">
      <option value="">Not set</option>
      {levels.map((l) => (
        <option key={l} value={l}>{l}</option>
      ))}
    </select>
  );
}

export default async function CoursePage({ params }: PageProps<"/workspace/courses/[courseId]">) {
  const { courseId } = await params;
  if (!z.uuid().safeParse(courseId).success) notFound();
  const membership = await requireMembership();
  const canWrite = can(membership.role, "academic_structure.write");
  const supabase = await createClient();

  const { data: course } = await supabase
    .from("courses")
    .select("id, code, name, credits, programme:programmes(id, code, name)")
    .eq("id", courseId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!course) notFound();

  const [{ data: clos }, { data: plos }, active, { data: offerings }] = await Promise.all([
    supabase.from("course_outcomes").select("id, code, statement, taxonomy_level, clo_plo_mappings(plo_id)").eq("course_id", course.id).order("code"),
    course.programme
      ? supabase.from("programme_outcomes").select("id, code, statement").eq("programme_id", course.programme.id).order("code")
      : Promise.resolve({ data: [] as { id: string; code: string; statement: string }[] }),
    loadActiveRuleset(supabase, membership.institutionId),
    supabase.from("course_offerings").select("id, session_label, students, imported_at").eq("course_id", courseId).order("imported_at", { ascending: false }),
  ]);
  const rules = active.ruleset.rules;
  const ploCode = new Map((plos ?? []).map((p) => [p.id, p.code]));
  const mapped = new Set((clos ?? []).flatMap((c) => c.clo_plo_mappings.map((m) => `${c.id}:${m.plo_id}`)));

  const findings: Finding[] = [];
  for (const clo of clos ?? []) {
    findings.push(...validateOutcome({ code: clo.code, statement: clo.statement, taxonomyLevel: clo.taxonomy_level ?? undefined }, rules));
  }
  if (course.programme && (clos ?? []).length > 0) {
    // PLO coverage is a programme-level concern; at course level only report unmapped CLOs.
    findings.push(
      ...validateMapping(
        {
          clos: (clos ?? []).map((c) => c.code),
          plos: (plos ?? []).map((p) => p.code),
          mappings: (clos ?? []).flatMap((c) => c.clo_plo_mappings.map((m) => [c.code, ploCode.get(m.plo_id) ?? "?"] as [string, string])),
        },
        rules,
      ).filter((f) => f.code !== "PLO_UNCOVERED"),
    );
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <Link
        href={course.programme ? `/workspace/programmes/${course.programme.id}` : "/workspace/programmes"}
        className="inline-flex items-center gap-1 text-sm text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]"
      >
        <Icon name="arrow_back" size={18} aria-hidden /> {course.programme ? course.programme.code : "Curriculum"}
      </Link>
      <header>
        <p className="text-sm font-medium text-[var(--md-sys-color-primary)]">{course.code}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{course.name}</h1>
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          {course.credits ? `${course.credits} credits · ` : ""}
          {course.programme ? `${course.programme.code} — ${course.programme.name}` : "Not assigned to a programme"}
        </p>
        <p className="mt-2 flex flex-wrap gap-3 text-sm">
          <Link href={`/workspace/agents/lekir?course=${course.id}`} className="text-[var(--md-sys-color-primary)] hover:underline">Analyse outcomes with Hermes CLO-PLO</Link>
          <Link href={`/workspace/agents/jarvis?course=${course.id}`} className="text-[var(--md-sys-color-primary)] hover:underline">Plan documents with HERMES</Link>
        </p>
      </header>

      <FindingsPanel title="Course outcome checks" findings={findings} active={active} />

      <section aria-labelledby="clo-heading" className="grid gap-3">
        <h2 id="clo-heading" className="font-semibold">Course learning outcomes</h2>
        {clos && clos.length > 0 ? (
          <ul className="grid gap-2">
            {clos.map((clo) => (
              <li key={clo.id} className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {clo.code}
                      {clo.taxonomy_level && <span className="ml-2 text-xs font-normal text-[var(--md-sys-color-on-surface-variant)]">{clo.taxonomy_level}</span>}
                    </p>
                    <p className="text-sm">{clo.statement}</p>
                  </div>
                  {canWrite && (
                    <ActionForm action={deleteClo} submitLabel={<><Icon name="delete" size={18} aria-hidden /> Delete</>} variant="ghost" size="sm" pendingLabel="Deleting…">
                      <input type="hidden" name="id" value={clo.id} />
                    </ActionForm>
                  )}
                </div>
                {canWrite && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-[var(--md-sys-color-primary)]">Edit {clo.code}</summary>
                    <ActionForm action={updateClo} submitLabel="Save" resetOnSuccess={false} className="mt-2">
                      <input type="hidden" name="id" value={clo.id} />
                      <label htmlFor={`clo-statement-${clo.id}`} className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Statement</label>
                      <textarea id={`clo-statement-${clo.id}`} name="statement" defaultValue={clo.statement} required minLength={10} className="w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 py-2 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)] min-h-[80px]" />
                      <label htmlFor={`clo-level-${clo.id}`} className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Taxonomy level</label>
                      <LevelSelect id={`clo-level-${clo.id}`} levels={rules.taxonomyLevels} defaultValue={clo.taxonomy_level} />
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">No CLOs yet.</p>
        )}
        {canWrite && (
          <Card variant="outlined">
            <p className="mb-1 font-semibold text-[var(--md-sys-color-on-surface)]">Add CLO</p>
            <p className="mb-3 text-sm text-[var(--md-sys-color-on-surface-variant)]">Start with one measurable action verb, e.g. "Analyse the time complexity of sorting algorithms".</p>
            <ActionForm action={createClo} submitLabel="Add CLO" ariaLabel="Add CLO">
              <input type="hidden" name="courseId" value={course.id} />
              <div className="grid gap-3 sm:grid-cols-[8rem_1fr_9rem]">
                <div className="grid gap-1.5">
                  <label htmlFor="clo-code" className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Code</label>
                  <input id="clo-code" name="code" required placeholder="CLO1" pattern="[Cc][Ll][Oo][0-9]{1,3}" className="h-9 w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]" />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="clo-statement" className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Statement</label>
                  <input id="clo-statement" name="statement" required minLength={10} maxLength={1000} className="h-9 w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]" />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="clo-level" className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Taxonomy level</label>
                  <LevelSelect id="clo-level" levels={rules.taxonomyLevels} />
                </div>
              </div>
            </ActionForm>
          </Card>
        )}
      </section>

      <section aria-labelledby="mapping-heading" className="grid gap-3">
        <h2 id="mapping-heading" className="font-semibold">CLO–PLO mapping</h2>
        {!course.programme ? (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">Assign this course to a programme to map its CLOs to PLOs.</p>
        ) : (clos ?? []).length === 0 || (plos ?? []).length === 0 ? (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">Add at least one CLO and one PLO (in {course.programme.code}) to build the matrix.</p>
        ) : (
          <ActionForm action={saveMappings} submitLabel="Save mapping" resetOnSuccess={false} ariaLabel="CLO–PLO mapping" readOnly={!canWrite}>
            <input type="hidden" name="courseId" value={course.id} />
            <div className="overflow-x-auto rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)]">
              <table className="text-sm">
                <thead className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)]/50">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">CLO \ PLO</th>
                    {(plos ?? []).map((p) => (
                      <th key={p.id} className="px-3 py-2 font-medium" title={p.statement} scope="col">{p.code}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(clos ?? []).map((c) => (
                    <tr key={c.id}>
                      <th scope="row" className="px-3 py-2 text-left font-medium" title={c.statement}>{c.code}</th>
                      {(plos ?? []).map((p) => (
                        <td key={p.id} className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            name="map"
                            value={`${c.id}:${p.id}`}
                            defaultChecked={mapped.has(`${c.id}:${p.id}`)}
                            disabled={!canWrite}
                            aria-label={`Map ${c.code} to ${p.code}`}
                            className="size-4 accent-primary"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ActionForm>
        )}
      </section>

      <section aria-labelledby="attainment-heading" className="grid gap-3">
        <h2 id="attainment-heading" className="font-semibold">Attainment</h2>
        {offerings && offerings.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {offerings.map((o) => (
              <li key={o.id}>
                <Link href={`/workspace/courses/${course.id}/attainment/${o.id}`} className="block rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-3 hover:border-[var(--md-sys-color-primary)]/40">
                  <span className="font-medium">{o.session_label}</span>
                  <span className="block text-xs text-[var(--md-sys-color-on-surface-variant)]">{o.students} students</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">No results imported yet.</p>
        )}
        {can(membership.role, "documents.create") && (clos ?? []).length > 0 && (
          <Card variant="outlined">
            <p className="mb-1 font-semibold text-[var(--md-sys-color-on-surface)]">Import results</p>
            <p className="mb-3 text-sm text-[var(--md-sys-color-on-surface-variant)]">
              <a href={`/api/courses/${course.id}/attainment/template`} className="text-[var(--md-sys-color-primary)] hover:underline">Download the template</a> for this
              course, enter each student&apos;s CLO scores (0–100), then import it. Only per-CLO totals are stored — never student names or individual scores.
            </p>
            <AttainmentImport courseId={course.id} />
          </Card>
        )}
      </section>

      {canWrite && (
        <section className="rounded-2xl border border-[var(--md-sys-color-error)]/30 p-4">
          <h2 className="font-semibold text-[var(--md-sys-color-error)]">Delete course</h2>
          <p className="mb-2 text-sm text-[var(--md-sys-color-on-surface-variant)]">Deletes the course, its CLOs and their mappings.</p>
          <ActionForm action={deleteCourse} submitLabel="Delete course" variant="destructive" confirmMessage={`I understand ${course.code} and its CLOs will be deleted.`}>
            <input type="hidden" name="id" value={course.id} />
          </ActionForm>
        </section>
      )}
    </div>
  );
}
