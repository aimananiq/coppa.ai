import { z } from "zod";

/**
 * Versioned academic rulesets.
 *
 * A ruleset holds the *parameters* that validators use (e.g. notional hours
 * per credit, required assessment total). Validators never hardcode
 * regulator values — they read them from a ruleset, and every ruleset must
 * cite its source and carry a verification status. See docs/ACADEMIC-RULES.md.
 */

export const rulesetSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "version must be semver"),
  status: z.enum(["draft_unverified", "verified", "retired"]),
  sourceReference: z.string().min(5, "every ruleset must cite its source document"),
  rules: z.object({
    /** Notional student learning hours per credit. Null = not yet verified for this institution. */
    notionalHoursPerCredit: z.number().positive().nullable(),
    /** Required total of assessment weights, in percent. */
    assessmentTotalPercent: z.number().positive().max(100),
    /** Allowed taxonomy level codes for CLOs (e.g. C1..C6). */
    taxonomyLevels: z.array(z.string().min(1)).min(1),
    /** Measurable verbs accepted per taxonomy level. */
    measurableVerbs: z.record(z.string(), z.array(z.string().min(2))),
    /** Verbs that are not observable/measurable and should be flagged. */
    discouragedVerbs: z.array(z.string()),
    /** Whether each PLO must be covered by at least one CLO in a programme matrix. */
    requireFullPloCoverage: z.boolean(),
    /** Score (0–100) at or above which a student attains a CLO. Null = not set by the institution. */
    cloAttainmentThresholdPercent: z.number().min(0).max(100).nullable().default(null),
    /** Share of students (0–100) that must attain a CLO for it to be met. Null = not set. */
    cloTargetPercent: z.number().min(0).max(100).nullable().default(null),
  }),
});

export type Ruleset = z.infer<typeof rulesetSchema>;
export type RulesetParameters = Ruleset["rules"];

export function parseRuleset(input: unknown): Ruleset {
  return rulesetSchema.parse(input);
}

/** Human-readable summary injected into agent prompts. */
export function summariseRuleset(ruleset: Ruleset): string {
  const r = ruleset.rules;
  const lines = [
    `Ruleset ${ruleset.key}@${ruleset.version} (status: ${ruleset.status})`,
    `Source: ${ruleset.sourceReference}`,
    `Notional learning hours per credit: ${r.notionalHoursPerCredit ?? "[TO VERIFY — not set]"}`,
    `Assessment weights must total: ${r.assessmentTotalPercent}%`,
    `Taxonomy levels: ${r.taxonomyLevels.join(", ")}`,
    `Every PLO must be covered by a CLO: ${r.requireFullPloCoverage ? "yes" : "no"}`,
    `CLO attainment threshold (student score): ${r.cloAttainmentThresholdPercent ?? "[TO VERIFY — not set]"}${r.cloAttainmentThresholdPercent != null ? "%" : ""}`,
    `CLO attainment target (share of students): ${r.cloTargetPercent ?? "[TO VERIFY — not set]"}${r.cloTargetPercent != null ? "%" : ""}`,
  ];
  if (ruleset.status !== "verified") {
    lines.push("WARNING: this ruleset has NOT been verified by a QA officer. Present its values as provisional.");
  }
  return lines.join("\n");
}

/**
 * Baseline pedagogical ruleset shipped with the platform.
 *
 * It contains only widely published, non-regulator-specific conventions
 * (Bloom's revised taxonomy cognitive levels and example verbs). Every
 * regulator-specific parameter is left null/unverified until a QA officer
 * supplies and verifies it against the authoritative document.
 */
export const BASELINE_RULESET: Ruleset = {
  key: "baseline-pedagogy",
  version: "0.1.0",
  status: "draft_unverified",
  sourceReference:
    "Anderson & Krathwohl (2001), A Taxonomy for Learning, Teaching, and Assessing (revised Bloom's taxonomy) — cognitive domain only. Regulator parameters intentionally unset.",
  rules: {
    notionalHoursPerCredit: null,
    assessmentTotalPercent: 100,
    taxonomyLevels: ["C1", "C2", "C3", "C4", "C5", "C6"],
    measurableVerbs: {
      C1: ["define", "list", "recall", "identify", "name", "state", "recognise"],
      C2: ["explain", "describe", "summarise", "classify", "interpret", "compare", "discuss"],
      C3: ["apply", "demonstrate", "solve", "use", "implement", "calculate", "execute"],
      C4: ["analyse", "differentiate", "examine", "organise", "distinguish", "investigate"],
      C5: ["evaluate", "justify", "critique", "assess", "judge", "defend", "appraise"],
      C6: ["create", "design", "construct", "develop", "formulate", "propose", "produce"],
    },
    discouragedVerbs: ["understand", "know", "learn", "appreciate", "be aware of", "be familiar with"],
    requireFullPloCoverage: true,
    cloAttainmentThresholdPercent: null,
    cloTargetPercent: null,
  },
};
