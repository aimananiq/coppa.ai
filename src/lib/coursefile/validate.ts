import type {
  StructuralCheck,
  QualityCheck,
  CheckResult,
  ValidationResult,
  HybridCheckResult,
} from "./types";
import { computeHybridScore } from "@/lib/standards/scoring";

export type { StructuralCheck, QualityCheck, CheckResult, ValidationResult };

// ---------------------------------------------------------------------------
// runStructuralChecks
// ---------------------------------------------------------------------------

/**
 * Runs each structural check's rule function against the data.
 * Catches any thrown errors and marks the check as failed with the error message.
 */
export function runStructuralChecks(
  data: Record<string, unknown>,
  checks: StructuralCheck[],
): CheckResult[] {
  return checks.map((check) => {
    try {
      const passed = check.rule(data);
      return {
        check: check.check,
        passed,
        reason: passed ? "" : `Check "${check.check}" did not pass`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        check: check.check,
        passed: false,
        reason: message,
      };
    }
  });
}

// ---------------------------------------------------------------------------
// runQualityChecks
// ---------------------------------------------------------------------------

type LlmCallFn = (system: string, user: string) => Promise<string>;

interface LlmQualityItem {
  id: string;
  passed: boolean;
  reason: string;
}

const QUALITY_SYSTEM_PROMPT =
  "You are a document quality auditor. Evaluate each criterion strictly. Return JSON array: [{ id, passed, reason }]";

const MAX_DOC_CHARS = 20_000;

/**
 * Sends the document JSON + quality checklist to an LLM.
 * Maps the LLM response back to CheckResult[].
 * On parse failure, all checks are returned as failed.
 */
export async function runQualityChecks(
  data: Record<string, unknown>,
  checks: QualityCheck[],
  options: { llmCall: LlmCallFn },
): Promise<CheckResult[]> {
  const docJson = JSON.stringify(data).slice(0, MAX_DOC_CHARS);
  const checklist = checks.map((c) => `- ${c.id}: ${c.criteria}`).join("\n");
  const userPrompt = `Document:\n${docJson}\n\nQuality checklist:\n${checklist}`;

  let raw: string;
  try {
    raw = await options.llmCall(QUALITY_SYSTEM_PROMPT, userPrompt);
  } catch {
    return checks.map((c) => ({
      check: c.check,
      passed: false,
      reason: "Quality check failed",
    }));
  }

  let items: LlmQualityItem[];
  try {
    // Handle responses that may wrap JSON in markdown code fences
    const stripped = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const parsed: unknown = JSON.parse(stripped);
    if (!Array.isArray(parsed)) throw new Error("Expected array");
    items = parsed as LlmQualityItem[];
  } catch {
    return checks.map((c) => ({
      check: c.check,
      passed: false,
      reason: "Quality check failed",
    }));
  }

  // Build a lookup by id so order in LLM response doesn't matter
  const byId = new Map<string, LlmQualityItem>(items.map((item) => [item.id, item]));

  return checks.map((c) => {
    const item = byId.get(c.id);
    if (!item) {
      return { check: c.check, passed: false, reason: "Quality check failed" };
    }
    return {
      check: c.check,
      passed: Boolean(item.passed),
      reason: item.reason ?? "",
    };
  });
}

// ---------------------------------------------------------------------------
// computeScore
// ---------------------------------------------------------------------------

/**
 * Returns the percentage of passed checks (0–100), rounded to the nearest integer.
 * Returns 100 when both arrays are empty.
 *
 * @deprecated Use computeHybridScore for weighted MQA-aware scoring.
 * Kept for backward compatibility with tests.
 */
export function computeScore(
  structural: CheckResult[],
  quality: CheckResult[],
): number {
  const all = [...structural, ...quality];
  if (all.length === 0) return 100;
  const passed = all.filter((r) => r.passed).length;
  return Math.round((passed / all.length) * 100);
}

// ---------------------------------------------------------------------------
// Hybrid scoring bridge
// ---------------------------------------------------------------------------

/**
 * Converts a CheckResult (from profile validation) into a HybridCheckResult
 * with the appropriate category for weighted scoring.
 *
 * Quality checks use rubric scoring (0-3). When an LLM quality check passes,
 * it gets score=3 (Excellent); when it fails, score=0 (Unsatisfactory).
 * Structural checks are binary: score=1 (pass) or score=0 (fail).
 */
function toHybrid(
  result: CheckResult,
  category: HybridCheckResult["category"],
): HybridCheckResult {
  const isRubric = category === "quality";
  return {
    check: result.check,
    passed: result.passed,
    score: result.passed ? (isRubric ? 3 : 1) : 0,
    clause: null,
    reason: result.reason,
    category,
  };
}

// ---------------------------------------------------------------------------
// buildValidationResult
// ---------------------------------------------------------------------------

/**
 * Combines structural + quality results into a ValidationResult.
 * Uses the hybrid scoring engine for weighted MQA-aware scoring:
 * - structural checks → "structural" category (30% weight)
 * - quality checks → "quality" category (20% weight)
 * - standards (40%) and cross-doc (10%) arrays are empty at per-document
 *   level — they get full marks (no deductions), so the per-document score
 *   reflects only structural + quality. Standards/cross-doc are layered
 *   in at the pipeline level.
 */
export function buildValidationResult(
  structural: CheckResult[],
  quality: CheckResult[],
): ValidationResult {
  const all = [...structural, ...quality];
  const failures = all.filter((r) => !r.passed).map((r) => r.check);

  // Convert to hybrid format for weighted scoring
  const hybridStructural = structural.map((r) => toHybrid(r, "structural"));
  const hybridQuality = quality.map((r) => toHybrid(r, "quality"));

  // Empty standards + crossDoc arrays get full marks (40% + 10%),
  // so score reflects structural (30%) + quality (20%) deductions only
  const hybridResult = computeHybridScore(hybridStructural, [], hybridQuality, []);

  return {
    passed: failures.length === 0,
    score: hybridResult.score,
    structural,
    quality,
    failures,
  };
}
