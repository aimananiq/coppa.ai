import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { rowToRuleset } from "@/lib/academic/active-ruleset";
import { BASELINE_RULESET } from "@/lib/academic/ruleset";
import { safeRedirectPath } from "@/lib/http/safe-redirect";
import { generateInviteToken, hashInviteToken } from "@/lib/invitations/token";

describe("safeRedirectPath", () => {
  it.each([
    ["/workspace/documents", "/workspace/documents"],
    ["/invite/abc", "/invite/abc"],
  ])("accepts %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([["https://evil.test"], ["//evil.test"], ["/\\evil.test"], ["evil"], [""], [null], ["/ok\nSet-Cookie: x"], ["/" + "a".repeat(3000)]])(
    "rejects %j",
    (input) => {
      expect(safeRedirectPath(input)).toBe("/workspace");
    },
  );

  it("uses the provided fallback", () => {
    expect(safeRedirectPath("//x", "/login")).toBe("/login");
  });
});

describe("invitation tokens", () => {
  it("are 256-bit URL-safe and unique", () => {
    const a = generateInviteToken();
    const b = generateInviteToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it("hash as lowercase sha256 hex (matches Postgres encode(digest(...),'hex'))", () => {
    expect(hashInviteToken("tok-good")).toBe(createHash("sha256").update("tok-good").digest("hex"));
    expect(hashInviteToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("rowToRuleset", () => {
  const row = {
    key: BASELINE_RULESET.key,
    version: BASELINE_RULESET.version,
    status: BASELINE_RULESET.status,
    source_reference: BASELINE_RULESET.sourceReference,
    rules: BASELINE_RULESET.rules as never,
  };

  it("parses a valid stored ruleset", () => {
    expect(rowToRuleset(row)).toEqual(BASELINE_RULESET);
  });

  it("returns null for invalid stored rules instead of throwing", () => {
    expect(rowToRuleset({ ...row, rules: { assessmentTotalPercent: 100 } as never })).toBeNull();
    expect(rowToRuleset({ ...row, source_reference: "" })).toBeNull();
  });
});
