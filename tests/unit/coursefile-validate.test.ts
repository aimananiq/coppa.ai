import { describe, expect, it, vi } from "vitest";
import {
  runStructuralChecks,
  runQualityChecks,
  computeScore,
  buildValidationResult,
} from "@/lib/coursefile/validate";
import type { StructuralCheck, QualityCheck } from "@/lib/coursefile/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeLlmCall(response: string) {
  return vi.fn(async (_system: string, _user: string): Promise<string> => response);
}

// ---------------------------------------------------------------------------
// runStructuralChecks
// ---------------------------------------------------------------------------

describe("runStructuralChecks", () => {
  it("passes when all structural checks succeed", () => {
    const checks: StructuralCheck[] = [
      { id: "has-title", check: "Document has a title", rule: (d) => typeof d["title"] === "string" },
      { id: "has-code", check: "Document has a code", rule: (d) => typeof d["code"] === "string" },
    ];
    const data = { title: "Financial Accounting", code: "ACC1013" };

    const results = runStructuralChecks(data, checks);

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.passed)).toBe(true);
  });

  it("fails when a structural check detects a problem", () => {
    const checks: StructuralCheck[] = [
      {
        id: "no-undefined-values",
        check: "No undefined string values",
        rule: (d) => !Object.values(d).some((v) => v === "undefined"),
      },
    ];
    const data = { title: "undefined", code: "ACC1013" };

    const results = runStructuralChecks(data, checks);

    expect(results.some((r) => !r.passed)).toBe(true);
  });

  it("catches errors thrown by rule functions and marks check as failed", () => {
    const checks: StructuralCheck[] = [
      {
        id: "throws",
        check: "Throws during evaluation",
        rule: () => {
          throw new Error("boom");
        },
      },
    ];

    const results = runStructuralChecks({}, checks);

    expect(results[0]?.passed).toBe(false);
    expect(results[0]?.reason).toContain("boom");
  });
});

// ---------------------------------------------------------------------------
// runQualityChecks
// ---------------------------------------------------------------------------

describe("runQualityChecks", () => {
  it("returns check results from LLM quality evaluation", async () => {
    const checks: QualityCheck[] = [
      { id: "clo-alignment", check: "CLO alignment check", criteria: "CLOs align with assessments" },
    ];
    const llmResponse = JSON.stringify([{ id: "clo-alignment", passed: true, reason: "CLOs are well aligned" }]);
    const llmCall = makeLlmCall(llmResponse);

    const results = await runQualityChecks({ title: "Test" }, checks, { llmCall });

    expect(results).toHaveLength(1);
    expect(results[0]?.passed).toBe(true);
    expect(results[0]?.reason).toBe("CLOs are well aligned");
  });

  it("handles LLM returning failures", async () => {
    const checks: QualityCheck[] = [
      { id: "bloom-levels", check: "Bloom levels check", criteria: "All CLOs specify Bloom level" },
    ];
    const llmResponse = JSON.stringify([
      { id: "bloom-levels", passed: false, reason: "CLO2 missing Bloom level specification" },
    ]);
    const llmCall = makeLlmCall(llmResponse);

    const results = await runQualityChecks({}, checks, { llmCall });

    expect(results[0]?.passed).toBe(false);
    expect(results[0]?.reason).toBe("CLO2 missing Bloom level specification");
  });

  it("handles LLM parse failure gracefully", async () => {
    const checks: QualityCheck[] = [
      { id: "check-a", check: "Check A", criteria: "Some criteria A" },
      { id: "check-b", check: "Check B", criteria: "Some criteria B" },
    ];
    const llmCall = makeLlmCall("not valid json at all %%%");

    const results = await runQualityChecks({}, checks, { llmCall });

    expect(results).toHaveLength(2);
    expect(results.every((r) => !r.passed)).toBe(true);
    expect(results.every((r) => r.reason === "Quality check failed")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// computeScore
// ---------------------------------------------------------------------------

describe("computeScore", () => {
  it("calculates percentage correctly with 3 passed and 1 failed", () => {
    const structural = [
      { check: "A", passed: true, reason: "" },
      { check: "B", passed: true, reason: "" },
    ];
    const quality = [
      { check: "C", passed: true, reason: "" },
      { check: "D", passed: false, reason: "failed" },
    ];

    const score = computeScore(structural, quality);

    expect(score).toBe(75);
  });

  it("returns 100 when all checks pass", () => {
    const structural = [
      { check: "A", passed: true, reason: "" },
      { check: "B", passed: true, reason: "" },
    ];
    const quality = [{ check: "C", passed: true, reason: "" }];

    expect(computeScore(structural, quality)).toBe(100);
  });

  it("returns 0 when all checks fail", () => {
    const structural = [{ check: "A", passed: false, reason: "x" }];
    const quality = [{ check: "B", passed: false, reason: "y" }];

    expect(computeScore(structural, quality)).toBe(0);
  });

  it("returns 100 when arrays are empty", () => {
    expect(computeScore([], [])).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// buildValidationResult
// ---------------------------------------------------------------------------

describe("buildValidationResult", () => {
  it("aggregates correctly and sets passed=false when any check fails", () => {
    const structural = [
      { check: "Has title", passed: true, reason: "" },
      { check: "Has code", passed: false, reason: "Missing course code" },
    ];
    const quality = [
      { check: "CLO alignment", passed: true, reason: "Good alignment" },
    ];

    const result = buildValidationResult(structural, quality);

    expect(result.passed).toBe(false);
    // Hybrid scoring: structural 1/2 pass = 15/30, quality 1/1 pass = 20/20,
    // empty standards = 40/40, empty crossDoc = 10/10 → total 85/100
    expect(result.score).toBe(85);
    expect(result.structural).toHaveLength(2);
    expect(result.quality).toHaveLength(1);
    expect(result.failures).toContain("Has code");
  });

  it("sets passed=true when all checks pass", () => {
    const structural = [{ check: "Has title", passed: true, reason: "" }];
    const quality = [{ check: "CLO alignment", passed: true, reason: "Good" }];

    const result = buildValidationResult(structural, quality);

    expect(result.passed).toBe(true);
    expect(result.failures).toHaveLength(0);
  });

  it("includes all failing checks in the failures list", () => {
    const structural = [
      { check: "Has title", passed: false, reason: "No title" },
      { check: "Has code", passed: false, reason: "No code" },
    ];
    const quality = [
      { check: "CLO alignment", passed: false, reason: "Bad alignment" },
    ];

    const result = buildValidationResult(structural, quality);

    expect(result.failures).toHaveLength(3);
    expect(result.failures).toContain("Has title");
    expect(result.failures).toContain("Has code");
    expect(result.failures).toContain("CLO alignment");
  });
});
