import { describe, it, expect } from "vitest";
import { totalCredits, deductionSource } from "@/lib/credits/balance";

describe("totalCredits", () => {
  it("sums monthly and purchased credits", () => {
    expect(totalCredits({ monthly_credits: 2, purchased_credits: 5 })).toBe(7);
  });
  it("returns 0 when both are 0", () => {
    expect(totalCredits({ monthly_credits: 0, purchased_credits: 0 })).toBe(0);
  });
  it("sums monthly and purchased", () => {
    expect(totalCredits({ monthly_credits: 3, purchased_credits: 7 })).toBe(10);
  });
});

describe("deductionSource", () => {
  it("deducts from monthly first", () => {
    expect(deductionSource({ monthly_credits: 2, purchased_credits: 5 })).toBe("monthly");
  });
  it("prefers monthly over purchased", () => {
    expect(deductionSource({ monthly_credits: 3, purchased_credits: 5 })).toBe("monthly");
  });
  it("falls back to purchased when monthly is 0", () => {
    expect(deductionSource({ monthly_credits: 0, purchased_credits: 5 })).toBe("purchased");
  });
  it("returns null when both are 0", () => {
    expect(deductionSource({ monthly_credits: 0, purchased_credits: 0 })).toBeNull();
  });
});
