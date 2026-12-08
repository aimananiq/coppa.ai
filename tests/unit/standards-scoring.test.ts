import { describe, expect, it } from "vitest";
import type {
  HybridCheckResult,
  HybridScoreResult,
} from "@/lib/coursefile/types";

describe("HybridCheckResult type", () => {
  it("can be constructed with all required fields", () => {
    const result: HybridCheckResult = {
      check: "has_clos",
      passed: true,
      score: 3,
      clause: "A1.3.1",
      reason: "CLOs present",
      category: "structural",
    };
    expect(result.check).toBe("has_clos");
    expect(result.score).toBe(3);
    expect(result.clause).toBe("A1.3.1");
    expect(result.category).toBe("structural");
  });

  it("allows null clause for non-MQA checks", () => {
    const result: HybridCheckResult = {
      check: "no_undefined",
      passed: true,
      score: 1,
      clause: null,
      reason: "",
      category: "structural",
    };
    expect(result.clause).toBeNull();
  });
});

describe("HybridScoreResult type", () => {
  it("can be constructed with breakdown", () => {
    const result: HybridScoreResult = {
      score: 92,
      passed: true,
      breakdown: {
        structural: 28,
        standards: 38,
        quality: 18,
        crossDoc: 8,
      },
      failures: [],
      clauseMap: {},
    };
    expect(result.score).toBe(92);
    expect(result.breakdown.structural).toBe(28);
  });
});

import { computeHybridScore } from "@/lib/standards/scoring";

// Helper to build check results
function check(
  overrides: Partial<HybridCheckResult> & { check: string; category: HybridCheckResult["category"] },
): HybridCheckResult {
  return {
    passed: true,
    score: 1,
    clause: null,
    reason: "",
    ...overrides,
  };
}

describe("computeHybridScore", () => {
  it("returns 100 when all checks pass across all categories", () => {
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", score: 3 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc" })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    expect(result.score).toBe(100);
    expect(result.passed).toBe(true);
    expect(result.breakdown.structural).toBe(30);
    expect(result.breakdown.standards).toBe(40);
    expect(result.breakdown.quality).toBe(20);
    expect(result.breakdown.crossDoc).toBe(10);
    expect(result.failures).toHaveLength(0);
  });

  it("returns 0 when all checks fail", () => {
    const structural = [check({ check: "s1", category: "structural", passed: false, score: 0 })];
    const standards = [check({ check: "st1", category: "standards", passed: false, score: 0, clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", passed: false, score: 0 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc", passed: false, score: 0 })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    expect(result.score).toBe(0);
    expect(result.passed).toBe(false);
    expect(result.failures).toHaveLength(4);
  });

  it("weights categories correctly: structural 30%, standards 40%, quality 20%, crossDoc 10%", () => {
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", passed: false, score: 0, clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", passed: false, score: 0 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc", passed: false, score: 0 })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    expect(result.score).toBe(30);
    expect(result.breakdown.structural).toBe(30);
    expect(result.breakdown.standards).toBe(0);
    expect(result.breakdown.quality).toBe(0);
    expect(result.breakdown.crossDoc).toBe(0);
  });

  it("handles rubric scores (0-3) for quality checks", () => {
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", passed: true, score: 2 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc" })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    // structural: 30, standards: 40, quality: (2/3)*20 = 13.33 → 13, crossDoc: 10 = 93
    expect(result.score).toBe(93);
    expect(result.breakdown.quality).toBeCloseTo(13.3, 0);
  });

  it("handles empty category arrays gracefully (category gets full marks)", () => {
    const result = computeHybridScore([], [], [], []);
    expect(result.score).toBe(100);
    expect(result.passed).toBe(true);
  });

  it("builds clauseMap from checks with clause references", () => {
    const standards = [
      check({ check: "st1", category: "standards", clause: "A1.1.1" }),
      check({ check: "st2", category: "standards", clause: "A2.1.3", passed: false, score: 0 }),
    ];

    const result = computeHybridScore([], standards, [], []);

    expect(result.clauseMap["A1.1.1"]).toBeDefined();
    expect(result.clauseMap["A1.1.1"]!.passed).toBe(true);
    expect(result.clauseMap["A2.1.3"]).toBeDefined();
    expect(result.clauseMap["A2.1.3"]!.passed).toBe(false);
  });

  it("uses qualityTarget parameter for passed determination", () => {
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", score: 2 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc" })];

    const result = computeHybridScore(structural, standards, quality, crossDoc, 95);
    expect(result.passed).toBe(false);

    const result2 = computeHybridScore(structural, standards, quality, crossDoc, 90);
    expect(result2.passed).toBe(true);
  });
});
