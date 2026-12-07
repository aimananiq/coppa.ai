import { describe, expect, it } from "vitest";
import { TIER_LIMITS } from "@/lib/tenant/types";

describe("TIER_LIMITS", () => {
  it("defines correct values for the free tier", () => {
    expect(TIER_LIMITS.free.maxGenerations).toBe(2);
    expect(TIER_LIMITS.free.maxRetries).toBe(0);
    expect(TIER_LIMITS.free.qualityTarget).toBe(85);
    expect(TIER_LIMITS.free.maxRefs).toBe(5);
  });

  it("defines correct values for the basic tier", () => {
    expect(TIER_LIMITS.basic.maxGenerations).toBe(10);
    expect(TIER_LIMITS.basic.maxRetries).toBe(3);
    expect(TIER_LIMITS.basic.qualityTarget).toBe(90);
    expect(TIER_LIMITS.basic.maxRefs).toBe(10);
  });

  it("defines correct values for the pro tier", () => {
    expect(TIER_LIMITS.pro.maxGenerations).toBe(-1);
    expect(TIER_LIMITS.pro.maxRetries).toBe(5);
    expect(TIER_LIMITS.pro.qualityTarget).toBe(90);
    expect(TIER_LIMITS.pro.maxRefs).toBe(15);
  });

  it("pro tier has unlimited generations (-1)", () => {
    expect(TIER_LIMITS.pro.maxGenerations).toBe(-1);
  });

  it("all tiers have qualityTarget >= 85", () => {
    for (const tier of ["free", "basic", "pro"] as const) {
      expect(TIER_LIMITS[tier].qualityTarget).toBeGreaterThanOrEqual(85);
    }
  });
});
