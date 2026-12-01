import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { rowToRuleset } from "@/lib/academic/active-ruleset";
import { createRuleset, deleteDraftRuleset, retireRuleset, setActiveRuleset, verifyRuleset } from "@/lib/actions/rulesets";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Rulesets" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

const STATUS_VARIANT = { draft_unverified: "outline", verified: "default", retired: "secondary" } as const;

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
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        Rulesets hold the parameters used by validators and AI agents. Every ruleset must cite its source. Values not yet
        confirmed against an authoritative document stay empty and are reported as <span className="font-medium">[TO VERIFY]</span>.
        Verified rulesets cannot be edited — publish a new version instead.
      </p>

      <ul className="grid gap-3">
        {(rows ?? []).map((row) => {
          const ruleset = rowToRuleset(row);
          const isActive = row.id === activeId;
          const own = row.institution_id !== null;
          return (
            <li key={row.id} className="rounded-2xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{row.key}@{row.version}</p>
                <Badge variant={STATUS_VARIANT[row.status]}>{row.status.replace("_", " ")}</Badge>
                {!own && <Badge variant="secondary">platform</Badge>}
                {isActive && <Badge>active</Badge>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">Source: {row.source_reference}</p>
              {ruleset ? (
                <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                  <div><dt className="text-xs text-muted-foreground">Notional hours / credit</dt><dd>{ruleset.rules.notionalHoursPerCredit ?? "[TO VERIFY]"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Assessment total</dt><dd>{ruleset.rules.assessmentTotalPercent}%</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Full PLO coverage required</dt><dd>{ruleset.rules.requireFullPloCoverage ? "Yes" : "No"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">CLO attainment threshold</dt><dd>{ruleset.rules.cloAttainmentThresholdPercent !== null ? `${ruleset.rules.cloAttainmentThresholdPercent}%` : "[TO VERIFY]"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">CLO attainment target</dt><dd>{ruleset.rules.cloTargetPercent !== null ? `${ruleset.rules.cloTargetPercent}% of students` : "[TO VERIFY]"}</dd></div>
                  <div className="sm:col-span-3"><dt className="text-xs text-muted-foreground">Taxonomy levels</dt><dd>{ruleset.rules.taxonomyLevels.join(", ")}</dd></div>
                </dl>
              ) : (
                <p className="mt-2 text-sm text-destructive">Stored rules are invalid and will be ignored.</p>
              )}
              {row.verified_at && <p className="mt-1 text-xs text-muted-foreground">Verified {dateFmt.format(new Date(row.verified_at))}</p>}
              {manage && (
                <div className="mt-3 flex flex-wrap gap-2">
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
            </li>
          );
        })}
      </ul>

      {manage && baseOptions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>New draft ruleset</CardTitle>
            <CardDescription>Starts from an existing ruleset (taxonomy levels and verb lists are copied) with your parameters.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={createRuleset} submitLabel="Create draft" ariaLabel="New draft ruleset">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="rs-base">Based on</Label>
                  <select id="rs-base" name="baseRulesetId" className="h-8 rounded-lg border bg-background px-2 text-sm">
                    {baseOptions.map((r) => (
                      <option key={r.id} value={r.id}>{r.key}@{r.version}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="rs-key">Key</Label>
                    <Input id="rs-key" name="key" required placeholder="my-institution" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="rs-version">Version</Label>
                    <Input id="rs-version" name="version" required placeholder="1.0.0" />
                  </div>
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="rs-source">Source reference</Label>
                  <Textarea id="rs-source" name="sourceReference" required minLength={5} placeholder="Document title, issuing body, version/date, section" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rs-hours">Notional hours per credit</Label>
                  <Input id="rs-hours" name="notionalHoursPerCredit" type="number" min={1} step="any" placeholder="Leave empty if not confirmed" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rs-total">Assessment weights total (%)</Label>
                  <Input id="rs-total" name="assessmentTotalPercent" type="number" min={1} max={100} defaultValue={100} required />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rs-threshold">CLO attainment threshold (student score %)</Label>
                  <Input id="rs-threshold" name="cloAttainmentThresholdPercent" type="number" min={0} max={100} step="any" placeholder="Leave empty if not confirmed" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rs-target">CLO attainment target (% of students)</Label>
                  <Input id="rs-target" name="cloTargetPercent" type="number" min={0} max={100} step="any" placeholder="Leave empty if not confirmed" />
                </div>
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" name="requireFullPloCoverage" defaultChecked /> Every PLO must be covered by at least one CLO
                </label>
              </div>
            </ActionForm>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
