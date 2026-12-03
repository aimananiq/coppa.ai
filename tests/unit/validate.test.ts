import { describe, expect, it } from "vitest";
import { validateDocuments } from "@/lib/whatsapp/validate";

describe("cross-document validation", () => {
  it("passes when CLOs are consistent and weights sum to 100", () => {
    const result = validateDocuments({
      courseCode: "MBA1123",
      creditValue: 3,
      clos: [
        { id: "CLO1", statement: "Interpret financial statements", plo: "PLO2" },
        { id: "CLO2", statement: "Analyze time value of money", plo: "PLO7" },
        { id: "CLO3", statement: "Conceptualize investment", plo: "PLO8" },
      ],
      assessmentWeights: [20, 20, 20, 40],
      sltGrandTotal: 121,
      weekCount: 14,
    });
    expect(result.passed).toBe(true);
  });

  it("fails when assessment weights do not sum to 100", () => {
    const result = validateDocuments({
      courseCode: "MBA1123",
      creditValue: 3,
      clos: [{ id: "CLO1", statement: "Test", plo: "PLO1" }],
      assessmentWeights: [20, 20, 20, 30],
      sltGrandTotal: 120,
      weekCount: 14,
    });
    expect(result.passed).toBe(false);
    expect(result.errors[0]?.field).toBe("assessmentWeights");
  });

  it("warns when SLT does not match credit value x 40", () => {
    const result = validateDocuments({
      courseCode: "MBA1123",
      creditValue: 3,
      clos: [{ id: "CLO1", statement: "Test", plo: "PLO1" }],
      assessmentWeights: [60, 40],
      sltGrandTotal: 100,
      weekCount: 14,
    });
    expect(result.errors.some(e => e.field === "sltGrandTotal")).toBe(true);
  });
});
