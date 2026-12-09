import { Icon } from "@/components/m3/icon";
import type { Finding } from "@/lib/academic/validators";
import type { ActiveRuleset } from "@/lib/academic/active-ruleset";
import { Badge } from "@/components/ui/badge";

const ICON_NAME = { error: "error", warning: "warning", info: "info" } as const;
const TONE = { error: "text-destructive", warning: "text-amber-600 dark:text-amber-400", info: "text-muted-foreground" } as const;

export function FindingsPanel({ title, findings, active }: { title: string; findings: Finding[]; active: ActiveRuleset }) {
  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return (
    <section aria-labelledby="findings-heading" className="grid gap-3 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="findings-heading" className="font-semibold">
          {title}
        </h2>
        <span className="flex gap-1.5">
          <Badge variant={errors ? "destructive" : "secondary"}>{errors} errors</Badge>
          <Badge variant="secondary">{warnings} warnings</Badge>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Checked against <span className="font-medium">{active.ruleset.key}@{active.ruleset.version}</span> ({active.ruleset.status.replace("_", " ")}
        {active.source === "builtin" ? ", built-in" : ""}).
        {active.ruleset.status !== "verified" && " Not yet verified by a QA officer — treat results as provisional."}
      </p>
      {findings.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-primary">
          <Icon name="check_circle" size={18} aria-hidden /> No issues found.
        </p>
      ) : (
        <ul className="grid gap-2">
          {findings.map((f, i) => (
            <li key={`${f.code}-${i}`} className="flex gap-2 text-sm">
              <Icon name={ICON_NAME[f.severity]} size={18} className={`mt-0.5 shrink-0 ${TONE[f.severity]}`} label={f.severity} />
              <span>
                {f.message} <code className="text-xs text-muted-foreground">{f.code}</code>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
