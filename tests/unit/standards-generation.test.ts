import { describe, expect, it } from "vitest";

describe("formatStandardsForPrompt", () => {
  it("is importable and returns a string for a valid docType", async () => {
    const { formatStandardsForPrompt } = await import("@/lib/standards/prompt");
    const result = formatStandardsForPrompt("table4");
    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
    expect(result).toContain("mqa_standards");
  });

  it("includes clause references in the output", async () => {
    const { formatStandardsForPrompt } = await import("@/lib/standards/prompt");
    const result = formatStandardsForPrompt("table4");
    expect(result).toMatch(/\[[A-Z][A-Z0-9.]+\]/);
  });

  it("filters to only clauses relevant to the docType", async () => {
    const { formatStandardsForPrompt } = await import("@/lib/standards/prompt");
    const table4Result = formatStandardsForPrompt("table4");
    const cqiResult = formatStandardsForPrompt("cqi");
    expect(table4Result).not.toBe(cqiResult);
  });
});
