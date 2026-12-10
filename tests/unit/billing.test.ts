import { describe, it, expect } from "vitest";
import { parseReference, buildReference } from "@/lib/payment/payments";

describe("payment references", () => {
  it("builds reference with channel", () => {
    const ref = buildReference("inst-123", "basic", "web");
    expect(ref).toMatch(/^inst-123:basic:web:\d+$/);
  });

  it("parses reference with channel", () => {
    const parsed = parseReference("inst-123:basic:web:1733900000000");
    expect(parsed).toEqual({
      institutionId: "inst-123",
      tier: "basic",
      channel: "web",
      timestamp: "1733900000000",
    });
  });

  it("parses legacy reference without channel", () => {
    const parsed = parseReference("inst-123:basic:1733900000000");
    expect(parsed).toEqual({
      institutionId: "inst-123",
      tier: "basic",
      channel: "web",
      timestamp: "1733900000000",
    });
  });

  it("returns null for invalid reference", () => {
    expect(parseReference("bad")).toBeNull();
  });
});

import { formatInvoiceNumber } from "@/lib/payment/invoices";

describe("invoices", () => {
  it("formats invoice number with year and padded sequence", () => {
    expect(formatInvoiceNumber(1, 2026)).toBe("INV-2026-0001");
    expect(formatInvoiceNumber(42, 2027)).toBe("INV-2027-0042");
    expect(formatInvoiceNumber(999, 2026)).toBe("INV-2026-0999");
  });
});

import { isExpired, periodEnd } from "@/lib/payment/subscriptions";

describe("subscriptions", () => {
  it("calculates period end as 30 days from start", () => {
    const start = new Date("2026-12-01T00:00:00Z");
    const end = periodEnd(start);
    expect(end.toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });

  it("detects expired subscription", () => {
    const sub = { currentPeriodEnd: "2026-12-01T00:00:00Z", autoRenew: false, status: "active" as const };
    expect(isExpired(sub, new Date("2026-12-02T00:00:00Z"))).toBe(true);
  });

  it("does not expire active auto-renew subscription", () => {
    const sub = { currentPeriodEnd: "2026-12-01T00:00:00Z", autoRenew: true, status: "active" as const };
    expect(isExpired(sub, new Date("2026-12-02T00:00:00Z"))).toBe(false);
  });

  it("does not expire future subscription", () => {
    const sub = { currentPeriodEnd: "2026-12-31T00:00:00Z", autoRenew: false, status: "active" as const };
    expect(isExpired(sub, new Date("2026-12-15T00:00:00Z"))).toBe(false);
  });
});
