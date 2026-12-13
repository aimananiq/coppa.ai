import { describe, it, expect } from "vitest";
import { validateVoucher, generateCode, voucherPeriodEnd } from "@/lib/payment/vouchers";

describe("voucher validation", () => {
  const validVoucher = {
    id: "v1", code: "DEMO2026", tier: "pro" as const, durationDays: 90,
    maxUses: 50, usesCount: 3, label: "Demo", status: "active" as const,
    validUntil: "2027-12-31T23:59:59Z", createdBy: "u1",
    createdAt: "2026-01-01", updatedAt: "2026-01-01",
  };

  it("accepts a valid voucher", () => {
    expect(validateVoucher(validVoucher, false)).toEqual({ valid: true });
  });
  it("rejects a disabled voucher", () => {
    expect(validateVoucher({ ...validVoucher, status: "disabled" }, false)).toEqual({ valid: false, reason: "voucher_invalid" });
  });
  it("rejects an expired voucher", () => {
    expect(validateVoucher({ ...validVoucher, validUntil: "2020-01-01T00:00:00Z" }, false)).toEqual({ valid: false, reason: "voucher_expired" });
  });
  it("rejects a fully used voucher", () => {
    expect(validateVoucher({ ...validVoucher, maxUses: 3, usesCount: 3 }, false)).toEqual({ valid: false, reason: "voucher_used" });
  });
  it("accepts unlimited use voucher", () => {
    expect(validateVoucher({ ...validVoucher, maxUses: null, usesCount: 999 }, false)).toEqual({ valid: true });
  });
  it("rejects already redeemed by institution", () => {
    expect(validateVoucher(validVoucher, true)).toEqual({ valid: false, reason: "already_redeemed" });
  });
  it("accepts voucher with no expiry", () => {
    expect(validateVoucher({ ...validVoucher, validUntil: null }, false)).toEqual({ valid: true });
  });
});

describe("generateCode", () => {
  it("generates 8-char uppercase alphanumeric code", () => {
    const code = generateCode();
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
    expect(code).toHaveLength(8);
  });
  it("generates unique codes", () => {
    const codes = new Set(Array.from({ length: 100 }, () => generateCode()));
    expect(codes.size).toBe(100);
  });
});

describe("voucherPeriodEnd", () => {
  it("adds duration days", () => {
    const end = voucherPeriodEnd(30, new Date("2026-12-01T00:00:00Z"));
    expect(end.toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });
  it("returns 2099 for unlimited", () => {
    const end = voucherPeriodEnd(null);
    expect(end.getFullYear()).toBe(2099);
  });
});
