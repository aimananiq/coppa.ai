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
