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
