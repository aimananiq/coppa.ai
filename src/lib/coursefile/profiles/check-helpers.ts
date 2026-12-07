/**
 * Pattern-based helpers for structural validation checks.
 *
 * The flattened LLM output uses key patterns like:
 *   clos_0_CLO, weekly_plan_0_Week, assessment_framework_0_Code …
 *
 * Instead of hardcoding exact key names we test for regex patterns so the
 * checks work regardless of the exact index suffix or section prefix chosen
 * by the multi-pass generator.
 */

export function hasKeysMatching(
  d: Record<string, unknown>,
  pattern: RegExp,
): boolean {
  return Object.keys(d).some((k) => pattern.test(k));
}

export function valuesMatching(
  d: Record<string, unknown>,
  pattern: RegExp,
): string[] {
  return Object.entries(d)
    .filter(([k]) => pattern.test(k))
    .map(([, v]) => String(v ?? ""));
}

export function countKeysMatching(
  d: Record<string, unknown>,
  pattern: RegExp,
): number {
  return Object.keys(d).filter((k) => pattern.test(k)).length;
}
