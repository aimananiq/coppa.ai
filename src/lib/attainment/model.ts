/**
 * CLO/PLO attainment from aggregate score histograms.
 *
 * Method (documented in docs/ACADEMIC-RULES.md; institutions may define others — [TO VERIFY]):
 * - A student attains a CLO when their score ≥ the ruleset's cloAttainmentThresholdPercent.
 * - CLO attainment rate = students attaining ÷ students assessed.
 * - A CLO is "met" when its rate ≥ the ruleset's cloTargetPercent.
 * - PLO attainment rate (per course) = unweighted mean of the rates of the CLOs mapped to it.
 */

export const HISTOGRAM_SIZE = 101;

export interface CloAggregate {
  code: string;
  assessed: number;
  scoreSum: number;
  /** histogram[s] = students whose rounded score is s (0..100). */
  histogram: number[];
}

export interface CloAttainment {
  code: string;
  assessed: number;
  mean: number | null;
  /** Null when the threshold is not set. */
  attained: number | null;
  rate: number | null;
  /** "met" | "not_met" when both threshold and target are set; otherwise "target_not_set" / "threshold_not_set". */
  status: "met" | "not_met" | "threshold_not_set" | "target_not_set" | "no_data";
}

export function emptyHistogram(): number[] {
  return Array.from({ length: HISTOGRAM_SIZE }, () => 0);
}

/** Students with rounded score ≥ threshold. Threshold is rounded up to the next whole percent. */
export function countAtOrAbove(histogram: number[], threshold: number): number {
  const start = Math.min(HISTOGRAM_SIZE, Math.max(0, Math.ceil(threshold)));
  let total = 0;
  for (let s = start; s < HISTOGRAM_SIZE; s += 1) total += histogram[s] ?? 0;
  return total;
}

export function computeCloAttainment(agg: CloAggregate, threshold: number | null, target: number | null): CloAttainment {
  if (agg.assessed === 0) return { code: agg.code, assessed: 0, mean: null, attained: null, rate: null, status: "no_data" };
  const mean = Math.round((agg.scoreSum / agg.assessed) * 10) / 10;
  if (threshold === null) return { code: agg.code, assessed: agg.assessed, mean, attained: null, rate: null, status: "threshold_not_set" };
  const attained = countAtOrAbove(agg.histogram, threshold);
  const rate = Math.round((attained / agg.assessed) * 1000) / 10;
  const status = target === null ? "target_not_set" : rate >= target ? "met" : "not_met";
  return { code: agg.code, assessed: agg.assessed, mean, attained, rate, status };
}

export interface PloAttainment {
  code: string;
  /** CLO codes contributing (mapped and with a rate). */
  from: string[];
  rate: number | null;
  status: "met" | "not_met" | "target_not_set" | "no_data";
}

export function computePloAttainment(
  plos: string[],
  mappings: Array<[clo: string, plo: string]>,
  clos: CloAttainment[],
  target: number | null,
): PloAttainment[] {
  const rateByClo = new Map(clos.filter((c) => c.rate !== null).map((c) => [c.code, c.rate as number]));
  return plos.map((plo) => {
    const from = mappings.filter(([clo, p]) => p === plo && rateByClo.has(clo)).map(([clo]) => clo);
    if (from.length === 0) return { code: plo, from, rate: null, status: "no_data" };
    const rate = Math.round((from.reduce((sum, clo) => sum + rateByClo.get(clo)!, 0) / from.length) * 10) / 10;
    return { code: plo, from, rate, status: target === null ? "target_not_set" : rate >= target ? "met" : "not_met" };
  });
}
