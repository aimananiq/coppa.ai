import { describe, expect, it } from "vitest";
import { loadFewShotExample, getFewShotForDocType } from "@/lib/whatsapp/few-shot";

describe("few-shot examples", () => {
  it("loads mba1113 CLO mapping file", () => {
    const content = loadFewShotExample("mba1113-clo-mapping");
    expect(content).toContain("CLO1");
    expect(content).toContain("PLO1");
    expect(content).toContain("C4");
  });

  it("returns all relevant examples for lesson_plan docType", () => {
    const examples = getFewShotForDocType("lesson_plan");
    expect(examples).toContain("CLO1");
    expect(examples).toContain("Week 1");
    expect(examples).toContain("Assignment");
  });

  it("returns empty string for unknown docType", () => {
    const examples = getFewShotForDocType("unknown_type");
    expect(examples).toBe("");
  });

  it("returns CLO + assessment + CQI for cqi docType", () => {
    const examples = getFewShotForDocType("cqi");
    expect(examples).toContain("CLO1");
  });
});
