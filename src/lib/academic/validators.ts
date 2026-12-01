import { z } from "zod";
import type { RulesetParameters } from "./ruleset";

export type Severity = "error" | "warning" | "info";

export interface Finding {
  code: string;
  severity: Severity;
  message: string;
  path?: string;
}

// ---------------------------------------------------------------------------
// Outcome statements (CLO / PLO)
// ---------------------------------------------------------------------------

export const outcomeSchema = z.object({
  code: z.string().regex(/^(CLO|PLO)\d+$/, "code must look like CLO1 or PLO1"),
  statement: z.string().trim().min(10),
  taxonomyLevel: z.string().optional(),
});
export type Outcome = z.infer<typeof outcomeSchema>;

function normalise(text: string): string {
  return text.toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/\s+/g, " ").trim();
}

/** Regular English inflections of a verb: apply → applies, applied, applying. */
export function inflections(verb: string): Set<string> {
  const forms = new Set([verb, `${verb}s`, `${verb}es`, `${verb}ed`, `${verb}d`, `${verb}ing`]);
  if (verb.endsWith("e")) forms.add(`${verb.slice(0, -1)}ing`);
  if (verb.endsWith("y")) {
    forms.add(`${verb.slice(0, -1)}ies`);
    forms.add(`${verb.slice(0, -1)}ied`);
  }
  return forms;
}

const LEAD_INS = [
  "upon completion of this course students will be able to",
  "upon completion of the course students will be able to",
  "at the end of this course students will be able to",
  "at the end of the course students will be able to",
  "students will be able to",
  "students should be able to",
  "learners will be able to",
  "be able to",
  "able to",
  "to",
];

/** Remove a conventional lead-in so the statement starts at its action verb. */
export function stripLeadIn(statement: string): string {
  let text = normalise(statement);
  for (const lead of LEAD_INS) {
    if (text.startsWith(`${lead} `)) {
      text = text.slice(lead.length + 1);
      break;
    }
  }
  return text;
}

/**
 * Detect the outcome's action verb: the first word after any lead-in.
 * Only the leading word is considered, so nouns later in the sentence
 * ("linked lists", "state machines") are not mistaken for verbs.
 */
export function detectVerb(statement: string, rules: RulesetParameters): { verb: string; level: string } | null {
  const first = stripLeadIn(statement).split(" ")[0] ?? "";
  for (const [level, verbs] of Object.entries(rules.measurableVerbs)) {
    if (verbs.some((v) => inflections(v).has(first))) return { verb: first, level };
  }
  return null;
}

export function validateOutcome(outcome: Outcome, rules: RulesetParameters): Finding[] {
  const findings: Finding[] = [];
  const text = normalise(outcome.statement);

  for (const bad of rules.discouragedVerbs) {
    if (new RegExp(`\\b${bad}\\b`).test(text)) {
      findings.push({
        code: "OUTCOME_UNMEASURABLE_VERB",
        severity: "error",
        message: `${outcome.code} uses "${bad}", which is not directly observable. Use a measurable action verb.`,
        path: outcome.code,
      });
    }
  }

  const detected = detectVerb(outcome.statement, rules);
  if (!detected) {
    findings.push({
      code: "OUTCOME_NO_MEASURABLE_VERB",
      severity: "warning",
      message: `${outcome.code} has no recognised measurable verb from the active ruleset.`,
      path: outcome.code,
    });
  } else if (outcome.taxonomyLevel && outcome.taxonomyLevel !== detected.level) {
    findings.push({
      code: "OUTCOME_LEVEL_MISMATCH",
      severity: "warning",
      message: `${outcome.code} is tagged ${outcome.taxonomyLevel} but its verb "${detected.verb}" suggests ${detected.level}.`,
      path: outcome.code,
    });
  }

  if (outcome.taxonomyLevel && !rules.taxonomyLevels.includes(outcome.taxonomyLevel)) {
    findings.push({
      code: "OUTCOME_UNKNOWN_LEVEL",
      severity: "error",
      message: `${outcome.code} uses taxonomy level ${outcome.taxonomyLevel}, which is not defined in the active ruleset.`,
      path: outcome.code,
    });
  }
  return findings;
}

// ---------------------------------------------------------------------------
// CLO–PLO mapping
// ---------------------------------------------------------------------------

export interface MappingInput {
  clos: string[];
  plos: string[];
  /** Pairs of [CLO code, PLO code]. */
  mappings: Array<[string, string]>;
}

export function validateMapping(input: MappingInput, rules: RulesetParameters): Finding[] {
  const findings: Finding[] = [];
  const cloSet = new Set(input.clos);
  const ploSet = new Set(input.plos);

  for (const [clo, plo] of input.mappings) {
    if (!cloSet.has(clo)) findings.push({ code: "MAPPING_UNKNOWN_CLO", severity: "error", message: `Mapping references unknown ${clo}.` });
    if (!ploSet.has(plo)) findings.push({ code: "MAPPING_UNKNOWN_PLO", severity: "error", message: `Mapping references unknown ${plo}.` });
  }
  for (const clo of input.clos) {
    if (!input.mappings.some(([c]) => c === clo)) {
      findings.push({ code: "CLO_UNMAPPED", severity: "error", message: `${clo} is not mapped to any PLO.`, path: clo });
    }
  }
  if (rules.requireFullPloCoverage) {
    for (const plo of input.plos) {
      if (!input.mappings.some(([, p]) => p === plo)) {
        findings.push({ code: "PLO_UNCOVERED", severity: "warning", message: `${plo} is not covered by any CLO.`, path: plo });
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Assessment plan
// ---------------------------------------------------------------------------

export const assessmentItemSchema = z.object({
  name: z.string().min(1),
  weightPercent: z.number().min(0).max(100),
  clos: z.array(z.string()).default([]),
});
export type AssessmentItem = z.infer<typeof assessmentItemSchema>;

export function validateAssessmentPlan(items: AssessmentItem[], clos: string[], rules: RulesetParameters): Finding[] {
  const findings: Finding[] = [];
  const total = Math.round(items.reduce((sum, i) => sum + i.weightPercent, 0) * 100) / 100;
  if (total !== rules.assessmentTotalPercent) {
    findings.push({
      code: "ASSESSMENT_TOTAL",
      severity: "error",
      message: `Assessment weights total ${total}%, expected ${rules.assessmentTotalPercent}%.`,
    });
  }
  for (const item of items) {
    if (item.clos.length === 0) {
      findings.push({ code: "ASSESSMENT_NO_CLO", severity: "error", message: `"${item.name}" is not mapped to any CLO.`, path: item.name });
    }
  }
  for (const clo of clos) {
    if (!items.some((i) => i.clos.includes(clo))) {
      findings.push({ code: "CLO_UNASSESSED", severity: "error", message: `${clo} is not assessed by any task.`, path: clo });
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Student learning time
// ---------------------------------------------------------------------------

export interface SltResult {
  expectedHours: number | null;
  actualHours: number;
  findings: Finding[];
}

export function validateSlt(credits: number, activityHours: number[], rules: RulesetParameters): SltResult {
  const actualHours = activityHours.reduce((a, b) => a + b, 0);
  if (rules.notionalHoursPerCredit === null) {
    return {
      expectedHours: null,
      actualHours,
      findings: [
        {
          code: "SLT_RULE_UNVERIFIED",
          severity: "info",
          message: "Notional hours per credit is not set in the active ruleset; SLT total cannot be checked. [TO VERIFY]",
        },
      ],
    };
  }
  const expectedHours = credits * rules.notionalHoursPerCredit;
  const findings: Finding[] =
    actualHours === expectedHours
      ? []
      : [
          {
            code: "SLT_TOTAL_MISMATCH",
            severity: "error",
            message: `SLT totals ${actualHours} h; ${credits} credit(s) × ${rules.notionalHoursPerCredit} h = ${expectedHours} h expected.`,
          },
        ];
  return { expectedHours, actualHours, findings };
}
