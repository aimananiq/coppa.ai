import type { HybridCheckResult, HybridScoreResult } from "@/lib/coursefile/types";

const WEIGHT_STRUCTURAL = 30;
const WEIGHT_STANDARDS = 40;
const WEIGHT_QUALITY = 20;
const WEIGHT_CROSS_DOC = 10;
const MAX_RUBRIC_SCORE = 3;
const DEFAULT_QUALITY_TARGET = 80;

function binaryScore(checks: HybridCheckResult[], weight: number): number {
  if (checks.length === 0) return weight;
  const passed = checks.filter((c) => c.passed).length;
  return (passed / checks.length) * weight;
}

function rubricScore(checks: HybridCheckResult[], weight: number): number {
  if (checks.length === 0) return weight;
  const totalScore = checks.reduce((sum, c) => sum + c.score, 0);
  const maxScore = checks.length * MAX_RUBRIC_SCORE;
  return (totalScore / maxScore) * weight;
}

export function computeHybridScore(
  structural: HybridCheckResult[],
  standards: HybridCheckResult[],
  quality: HybridCheckResult[],
  crossDoc: HybridCheckResult[],
  qualityTarget: number = DEFAULT_QUALITY_TARGET,
): HybridScoreResult {
  const structuralScore = binaryScore(structural, WEIGHT_STRUCTURAL);
  const standardsScore = binaryScore(standards, WEIGHT_STANDARDS);
  const qualityScore = rubricScore(quality, WEIGHT_QUALITY);
  const crossDocScore = binaryScore(crossDoc, WEIGHT_CROSS_DOC);

  const totalScore = Math.round(structuralScore + standardsScore + qualityScore + crossDocScore);

  const all = [...structural, ...standards, ...quality, ...crossDoc];
  const failures = all.filter((c) => !c.passed);

  const clauseMap: Record<string, HybridCheckResult> = {};
  for (const c of all) {
    if (c.clause) {
      clauseMap[c.clause] = c;
    }
  }

  return {
    score: totalScore,
    passed: totalScore >= qualityTarget,
    breakdown: {
      structural: Math.round(structuralScore * 10) / 10,
      standards: Math.round(standardsScore * 10) / 10,
      quality: Math.round(qualityScore * 10) / 10,
      crossDoc: Math.round(crossDocScore * 10) / 10,
    },
    failures,
    clauseMap,
  };
}
