import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Icon } from "@/components/m3/icon";
import { ActionForm } from "@/components/app/action-form";
import { AttainmentMeter, StatusLabel } from "@/components/academic/attainment-meter";
import { createCqiReport, deleteOffering } from "@/lib/actions/attainment";
import { loadOfferingAttainment } from "@/lib/attainment/load.server";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

export default async function OfferingPage({ params }: PageProps<"/workspace/courses/[courseId]/attainment/[offeringId]">) {
  const { courseId, offeringId } = await params;
  if (!z.uuid().safeParse(offeringId).success) notFound();
  const membership = await requireMembership();
  const supabase = await createClient();
  const a = await loadOfferingAttainment(supabase, membership.institutionId, offeringId);
  if (!a || a.course.id !== courseId) notFound();
  const r = a.active.ruleset.rules;
  const target = r.cloTargetPercent;
  const notMet = a.clos.filter((c) => c.status === "not_met").length;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-8">
      <Link href={`/workspace/courses/${a.course.id}`} className="inline-flex items-center gap-1 text-sm text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]">
        <Icon name="arrow_back" size={18} aria-hidden /> {a.course.code}
      </Link>
      <header className="grid gap-1">
        <p className="text-sm font-medium text-[var(--md-sys-color-primary)]">{a.course.code} — {a.course.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Attainment · {a.offering.session}</h1>
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          {a.offering.students} students · imported {dateFmt.format(new Date(a.offering.importedAt))}
        </p>
      </header>

      <div className="grid gap-2 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-4 text-sm">
        <p>
          Ruleset <span className="font-medium">{a.active.ruleset.key}@{a.active.ruleset.version}</span>{" "}
          <span className={`inline-flex items-center rounded-[6px] px-2 py-0.5 text-xs font-medium ${a.active.ruleset.status === "verified" ? "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]" : "border border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface-variant)]"}`}>{a.active.ruleset.status.replace("_", " ")}</span>
        </p>
        <p className="text-[var(--md-sys-color-on-surface-variant)]">
          A student attains a CLO at a score of <span className="font-medium text-[var(--md-sys-color-on-surface)]">{r.cloAttainmentThresholdPercent ?? "[TO VERIFY — not set]"}{r.cloAttainmentThresholdPercent !== null && "%"}</span>;
          a CLO is met when at least <span className="font-medium text-[var(--md-sys-color-on-surface)]">{target ?? "[TO VERIFY — not set]"}{target !== null && "%"}</span> of students attain it.
          {(r.cloAttainmentThresholdPercent === null || target === null) && (
            <> Set these in <Link href="/workspace/settings/rulesets" className="text-[var(--md-sys-color-primary)] hover:underline">Settings → Rulesets</Link>.</>
          )}
        </p>
        <p className="text-[var(--md-sys-color-on-surface-variant)]">PLO attainment = average attainment of the CLOs mapped to each PLO (method [TO VERIFY] against your institution&apos;s policy).</p>
      </div>

      <section aria-labelledby="clo-att" className="grid gap-2">
        <h2 id="clo-att" className="font-semibold">CLO attainment {target !== null && <span className="text-sm font-normal text-[var(--md-sys-color-on-surface-variant)]">· tick = target</span>}</h2>
        <div className="overflow-x-auto rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)]">
          <table className="w-full text-sm">
            <thead className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)]/50 text-left text-[var(--md-sys-color-on-surface-variant)]">
              <tr>
                <th className="px-4 py-2 font-medium">CLO</th>
                <th className="px-4 py-2 font-medium">Assessed</th>
                <th className="px-4 py-2 font-medium">Mean</th>
                <th className="w-2/5 px-4 py-2 font-medium">Students attaining</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {a.clos.map((c) => (
                <tr key={c.code}>
                  <th scope="row" className="px-4 py-2 text-left font-medium" title={c.statement}>{c.code}</th>
                  <td className="px-4 py-2 tabular-nums">{c.assessed}</td>
                  <td className="px-4 py-2 tabular-nums">{pct(c.mean)}</td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-3">
                      <AttainmentMeter rate={c.rate} target={target} status={c.status} name={c.code} />
                      <span className="w-12 text-right tabular-nums">{pct(c.rate)}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2"><StatusLabel status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {a.plos.length > 0 && (
        <section aria-labelledby="plo-att" className="grid gap-2">
          <h2 id="plo-att" className="font-semibold">PLO attainment (this course)</h2>
          <div className="overflow-x-auto rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)]">
            <table className="w-full text-sm">
              <thead className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)]/50 text-left text-[var(--md-sys-color-on-surface-variant)]">
                <tr>
                  <th className="px-4 py-2 font-medium">PLO</th>
                  <th className="px-4 py-2 font-medium">From CLOs</th>
                  <th className="w-2/5 px-4 py-2 font-medium">Attainment</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {a.plos.map((p) => (
                  <tr key={p.code}>
                    <th scope="row" className="px-4 py-2 text-left font-medium" title={p.statement}>{p.code}</th>
                    <td className="px-4 py-2 text-[var(--md-sys-color-on-surface-variant)]">{p.from.join(", ") || "—"}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-3">
                        <AttainmentMeter rate={p.rate} target={target} status={p.status} name={p.code} />
                        <span className="w-12 text-right tabular-nums">{pct(p.rate)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2"><StatusLabel status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="grid gap-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-4">
        <h2 className="font-semibold">Continual quality improvement</h2>
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          {notMet > 0 ? `${notMet} CLO(s) did not meet the target.` : "Create a CQI report to record findings and actions."} The report is pre-filled with
          these figures; use "Draft with JARVIS QA" in the report to propose analysis and actions.
        </p>
        <div className="flex flex-wrap gap-3">
          {can(membership.role, "documents.create") && (
            <ActionForm action={createCqiReport} submitLabel="Create CQI report" pendingLabel="Creating…">
              <input type="hidden" name="offeringId" value={a.offering.id} />
            </ActionForm>
          )}
          <Link href={`/workspace/agents/tuah?course=${a.course.id}`} className="self-center text-sm text-[var(--md-sys-color-primary)] hover:underline">Discuss with JARVIS QA</Link>
        </div>
      </section>

      {can(membership.role, "documents.approve") && (
        <section className="rounded-2xl border border-[var(--md-sys-color-error)]/30 p-4">
          <h2 className="font-semibold text-[var(--md-sys-color-error)]">Delete these results</h2>
          <ActionForm action={deleteOffering} submitLabel="Delete results" variant="destructive" confirmMessage={`I understand the ${a.offering.session} results will be deleted.`}>
            <input type="hidden" name="offeringId" value={a.offering.id} />
          </ActionForm>
        </section>
      )}
    </div>
  );
}
