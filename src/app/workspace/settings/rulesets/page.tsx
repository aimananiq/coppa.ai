import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { Card } from "@/components/m3/card";
import { StatusChip } from "@/components/m3/status-chip";
import { rowToRuleset } from "@/lib/academic/active-ruleset";
import { createRuleset, deleteDraftRuleset, retireRuleset, setActiveRuleset, verifyRuleset } from "@/lib/actions/rulesets";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Rulesets" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

type RulesetStatus = "draft_unverified" | "verified" | "retired";

function rulesetStatusVariant(status: RulesetStatus) {
  if (status === "verified") return "completed" as const;
  if (status === "retired") return "not-configured" as const;
  return "needs-attention" as const;
}

export default async function RulesetsPage() {
  const membership = await requireMembership();
  const manage = can(membership.role, "rulesets.manage");
  const supabase = await createClient();
  const [{ data: rows }, { data: inst }] = await Promise.all([
    supabase
      .from("academic_rulesets")
      .select("*")
      .or(`institution_id.is.null,institution_id.eq.${membership.institutionId}`)
      .order("created_at", { ascending: false }),
    supabase.from("institutions").select("active_ruleset_id").eq("id", membership.institutionId).single(),
  ]);
  const globalBaseline = (rows ?? []).find((r) => r.institution_id === null);
  const activeId = inst?.active_ruleset_id ?? globalBaseline?.id ?? null;
  const baseOptions = (rows ?? []).filter((r) => r.status !== "retired" && rowToRuleset(r));

  return (
    <div className="grid gap-6 max-w-3xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Rulesets</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Rulesets hold the parameters used by validators and AI agents. Every ruleset must cite its source. Values not yet
          confirmed against an authoritative document stay empty and are reported as <span className="font-medium">[TO VERIFY]</span>.
          Verified rulesets cannot be edited — publish a new version instead.
        </p>
      </div>

      <ul className="grid gap-3">
        {(rows ?? []).map((row) => {
          const ruleset = rowToRuleset(row);
          const isActive = row.id === activeId;
          const own = row.institution_id !== null;
          return (
            <li key={row.id}>
              <Card variant="outlined" className="p-4 grid gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[16px] font-semibold text-[var(--md-sys-color-on-surface)]">{row.key}@{row.version}</p>
                  <StatusChip variant={rulesetStatusVariant(row.status as RulesetStatus)} />
                  {!own && (
                    <span className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                      platform
                    </span>
                  )}
                  {isActive && (
                    <span className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]">
                      active
                    </span>
                  )}
                </div>
                <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Source: {row.source_reference}</p>
                {ruleset ? (
                  <dl className="grid gap-x-6 gap-y-1 text-[14px] sm:grid-cols-3">
                    <div><dt className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">Notional hours / credit</dt><dd className="text-[var(--md-sys-color-on-surface)]">{ruleset.rules.notionalHoursPerCredit ?? "[TO VERIFY]"}</dd></div>
                    <div><dt className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">Assessment total</dt><dd className="text-[var(--md-sys-color-on-surface)]">{ruleset.rules.assessmentTotalPercent}%</dd></div>
                    <div><dt className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">Full PLO coverage required</dt><dd className="text-[var(--md-sys-color-on-surface)]">{ruleset.rules.requireFullPloCoverage ? "Yes" : "No"}</dd></div>
                    <div><dt className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">CLO attainment threshold</dt><dd className="text-[var(--md-sys-color-on-surface)]">{ruleset.rules.cloAttainmentThresholdPercent !== null ? `${ruleset.rules.cloAttainmentThresholdPercent}%` : "[TO VERIFY]"}</dd></div>
                    <div><dt className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">CLO attainment target</dt><dd className="text-[var(--md-sys-color-on-surface)]">{ruleset.rules.cloTargetPercent !== null ? `${ruleset.rules.cloTargetPercent}% of students` : "[TO VERIFY]"}</dd></div>
                    <div className="sm:col-span-3"><dt className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">Taxonomy levels</dt><dd className="text-[var(--md-sys-color-on-surface)]">{ruleset.rules.taxonomyLevels.join(", ")}</dd></div>
                  </dl>
                ) : (
                  <p className="text-[14px] text-[var(--md-sys-color-error)]">Stored rules are invalid and will be ignored.</p>
                )}
                {row.verified_at && <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">Verified {dateFmt.format(new Date(row.verified_at))}</p>}
                {manage && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {!isActive && row.status !== "retired" && ruleset && (
                      <ActionForm action={setActiveRuleset} submitLabel="Make active" size="sm" variant="outline">
                        <input type="hidden" name="id" value={row.id} />
                      </ActionForm>
                    )}
                    {own && row.status === "draft_unverified" && (
                      <>
                        <ActionForm
                          action={verifyRuleset}
                          submitLabel="Verify"
                          size="sm"
                          confirmMessage="I have checked every value against the cited source."
                        >
                          <input type="hidden" name="id" value={row.id} />
                        </ActionForm>
                        <ActionForm action={deleteDraftRuleset} submitLabel="Delete draft" size="sm" variant="ghost">
                          <input type="hidden" name="id" value={row.id} />
                        </ActionForm>
                      </>
                    )}
                    {own && row.status === "verified" && !isActive && (
                      <ActionForm action={retireRuleset} submitLabel="Retire" size="sm" variant="ghost" confirmMessage="Retiring is permanent.">
                        <input type="hidden" name="id" value={row.id} />
                      </ActionForm>
                    )}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      {manage && baseOptions.length > 0 && (
        <Card variant="outlined" className="p-6 grid gap-4">
          <div>
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">New draft ruleset</h2>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Starts from an existing ruleset (taxonomy levels and verb lists are copied) with your parameters.</p>
          </div>
          <ActionForm action={createRuleset} submitLabel="Create draft" ariaLabel="New draft ruleset">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label htmlFor="rs-base" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Based on</label>
                <select
                  id="rs-base"
                  name="baseRulesetId"
                  className="h-10 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-[16px] text-[var(--md-sys-color-on-surface)]"
                >
                  {baseOptions.map((r) => (
                    <option key={r.id} value={r.id}>{r.key}@{r.version}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <label htmlFor="rs-key" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Key</label>
                  <input
                    id="rs-key"
                    name="key"
                    required
                    placeholder="my-institution"
                    className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]"
                  />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="rs-version" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Version</label>
                  <input
                    id="rs-version"
                    name="version"
                    required
                    placeholder="1.0.0"
                    className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]"
                  />
                </div>
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <label htmlFor="rs-source" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Source reference</label>
                <textarea
                  id="rs-source"
                  name="sourceReference"
                  required
                  minLength={5}
                  placeholder="Document title, issuing body, version/date, section"
                  className="min-h-20 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 py-3 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] resize-y"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="rs-hours" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Notional hours per credit</label>
                <input
                  id="rs-hours"
                  name="notionalHoursPerCredit"
                  type="number"
                  min={1}
                  step="any"
                  placeholder="Leave empty if not confirmed"
                  className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="rs-total" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Assessment weights total (%)</label>
                <input
                  id="rs-total"
                  name="assessmentTotalPercent"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={100}
                  required
                  className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)]"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="rs-threshold" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">CLO attainment threshold (student score %)</label>
                <input
                  id="rs-threshold"
                  name="cloAttainmentThresholdPercent"
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  placeholder="Leave empty if not confirmed"
                  className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="rs-target" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">CLO attainment target (% of students)</label>
                <input
                  id="rs-target"
                  name="cloTargetPercent"
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  placeholder="Leave empty if not confirmed"
                  className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]"
                />
              </div>
              <label className="flex items-center gap-2 text-[14px] text-[var(--md-sys-color-on-surface)] sm:col-span-2">
                <input type="checkbox" name="requireFullPloCoverage" defaultChecked /> Every PLO must be covered by at least one CLO
              </label>
            </div>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
