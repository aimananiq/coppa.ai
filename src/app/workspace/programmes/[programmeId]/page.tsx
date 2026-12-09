import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Icon } from "@/components/m3/icon";
import { ActionForm } from "@/components/app/action-form";
import { FindingsPanel } from "@/components/academic/findings-panel";
import { Card } from "@/components/m3/card";
import { createPlo, deletePlo, deleteProgramme, updatePlo } from "@/lib/actions/academic";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { validateMapping } from "@/lib/academic/validators";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export default async function ProgrammePage({ params }: PageProps<"/workspace/programmes/[programmeId]">) {
  const { programmeId } = await params;
  if (!z.uuid().safeParse(programmeId).success) notFound();
  const membership = await requireMembership();
  const canWrite = can(membership.role, "academic_structure.write");
  const supabase = await createClient();

  const { data: programme } = await supabase
    .from("programmes")
    .select("id, code, name, level")
    .eq("id", programmeId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!programme) notFound();

  const [{ data: plos }, { data: courses }, active] = await Promise.all([
    supabase.from("programme_outcomes").select("id, code, statement, domain").eq("programme_id", programme.id).order("code"),
    supabase
      .from("courses")
      .select("id, code, name, credits, course_outcomes(id, code, clo_plo_mappings(plo_id))")
      .eq("programme_id", programme.id)
      .order("code"),
    loadActiveRuleset(supabase, membership.institutionId),
  ]);

  const ploById = new Map((plos ?? []).map((p) => [p.id, p.code]));
  const cloLabels: string[] = [];
  const mappings: Array<[string, string]> = [];
  for (const course of courses ?? []) {
    for (const clo of course.course_outcomes) {
      const label = `${course.code} ${clo.code}`;
      cloLabels.push(label);
      for (const m of clo.clo_plo_mappings) {
        const plo = ploById.get(m.plo_id);
        if (plo) mappings.push([label, plo]);
      }
    }
  }
  const findings = validateMapping({ clos: cloLabels, plos: (plos ?? []).map((p) => p.code), mappings }, active.ruleset.rules);
  const coverage = new Map<string, number>();
  for (const [, plo] of mappings) coverage.set(plo, (coverage.get(plo) ?? 0) + 1);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <Link href="/workspace/programmes" className="inline-flex items-center gap-1 text-sm text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]">
        <Icon name="arrow_back" size={18} aria-hidden /> Curriculum
      </Link>
      <header>
        <p className="text-sm font-medium text-[var(--md-sys-color-primary)]">{programme.code}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{programme.name}</h1>
        {programme.level && <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">{programme.level}</p>}
      </header>

      <FindingsPanel title="Programme alignment" findings={findings} active={active} />

      <section aria-labelledby="plo-heading" className="grid gap-3">
        <h2 id="plo-heading" className="font-semibold">Programme learning outcomes</h2>
        {plos && plos.length > 0 ? (
          <ul className="grid gap-2">
            {plos.map((plo) => (
              <li key={plo.id} className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {plo.code}
                      {plo.domain && <span className="ml-2 text-xs font-normal text-[var(--md-sys-color-on-surface-variant)]">{plo.domain}</span>}
                    </p>
                    <p className="text-sm">{plo.statement}</p>
                    <p className="mt-1 text-xs text-[var(--md-sys-color-on-surface-variant)]">Covered by {coverage.get(plo.code) ?? 0} CLO(s)</p>
                  </div>
                  {canWrite && (
                    <ActionForm action={deletePlo} submitLabel={<><Icon name="delete" size={18} aria-hidden /> Delete</>} variant="ghost" size="sm" pendingLabel="Deleting…">
                      <input type="hidden" name="id" value={plo.id} />
                    </ActionForm>
                  )}
                </div>
                {canWrite && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-[var(--md-sys-color-primary)]">Edit {plo.code}</summary>
                    <ActionForm action={updatePlo} submitLabel="Save" resetOnSuccess={false} className="mt-2">
                      <input type="hidden" name="id" value={plo.id} />
                      <label htmlFor={`plo-statement-${plo.id}`} className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Statement</label>
                      <textarea id={`plo-statement-${plo.id}`} name="statement" defaultValue={plo.statement} required minLength={10} className="w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 py-2 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)] min-h-[80px]" />
                      <label htmlFor={`plo-domain-${plo.id}`} className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Domain (optional)</label>
                      <input id={`plo-domain-${plo.id}`} name="domain" defaultValue={plo.domain ?? ""} maxLength={120} className="h-9 w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]" />
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">No PLOs yet.</p>
        )}
        {canWrite && (
          <Card variant="outlined">
            <p className="mb-3 font-semibold text-[var(--md-sys-color-on-surface)]">Add PLO</p>
            <ActionForm action={createPlo} submitLabel="Add PLO" ariaLabel="Add PLO">
              <input type="hidden" name="programmeId" value={programme.id} />
              <div className="grid gap-3 sm:grid-cols-[8rem_1fr_14rem]">
                <div className="grid gap-1.5">
                  <label htmlFor="plo-code" className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Code</label>
                  <input id="plo-code" name="code" required placeholder="PLO1" pattern="[Pp][Ll][Oo][0-9]{1,3}" className="h-9 w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]" />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="plo-statement" className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Statement</label>
                  <input id="plo-statement" name="statement" required minLength={10} maxLength={1000} className="h-9 w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]" />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="plo-domain" className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Domain (optional)</label>
                  <input id="plo-domain" name="domain" maxLength={120} placeholder="As defined by your framework" className="h-9 w-full rounded-md border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]" />
                </div>
              </div>
            </ActionForm>
          </Card>
        )}
      </section>

      <section aria-labelledby="programme-courses-heading" className="grid gap-3">
        <h2 id="programme-courses-heading" className="font-semibold">Courses in this programme</h2>
        {courses && courses.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {courses.map((c) => (
              <li key={c.id}>
                <Link href={`/workspace/courses/${c.id}`} className="block rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-3 hover:border-[var(--md-sys-color-primary)]/40">
                  <span className="font-medium">{c.code}</span> — {c.name}
                  <span className="block text-xs text-[var(--md-sys-color-on-surface-variant)]">
                    {c.credits ? `${c.credits} credits · ` : ""}
                    {c.course_outcomes.length} CLOs
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
            No courses yet. Add one from the <Link href="/workspace/programmes" className="text-[var(--md-sys-color-primary)] hover:underline">Curriculum</Link> page.
          </p>
        )}
      </section>

      {can(membership.role, "academic_structure.write") && (
        <section className="rounded-2xl border border-[var(--md-sys-color-error)]/30 p-4">
          <h2 className="font-semibold text-[var(--md-sys-color-error)]">Delete programme</h2>
          <p className="mb-2 text-sm text-[var(--md-sys-color-on-surface-variant)]">Deletes the programme and its PLOs. Courses are kept but unassigned.</p>
          <ActionForm action={deleteProgramme} submitLabel="Delete programme" variant="destructive" confirmMessage={`I understand ${programme.code} and its PLOs will be deleted.`}>
            <input type="hidden" name="id" value={programme.id} />
          </ActionForm>
        </section>
      )}
    </div>
  );
}
