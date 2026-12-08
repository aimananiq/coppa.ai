import { describe, expect, it } from "vitest";
import { crossValidate } from "@/lib/standards/cross-validate";
import type { DocType, HybridCheckResult } from "@/lib/coursefile/types";

function makeDocMap(overrides: Partial<Record<DocType, Record<string, unknown>>> = {}): Map<DocType, Record<string, unknown>> {
  const defaults: Record<DocType, Record<string, unknown>> = {
    table4: {
      clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
      clos_1_id: "CLO2", clos_1_statement: "Analyse cases", clos_1_bloomCode: "C4",
      slt_total: "120",
    },
    cap: {
      assessment_0_name: "Assignment", assessment_0_weight: "40",
      assessment_1_name: "Final Exam", assessment_1_weight: "60",
    },
    lesson_plan: {
      assessment_0_name: "Assignment", assessment_0_weight: "40",
      assessment_1_name: "Final Exam", assessment_1_weight: "60",
      weekly_plan_0_week: "1", weekly_plan_0_topic: "Introduction",
      clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
      slt_total: "120",
    },
    jsu: {
      assessment_0_name: "Assignment", assessment_0_weight: "40",
      assessment_1_name: "Final Exam", assessment_1_weight: "60",
    },
    teaching_activities: {
      weekly_activities_0_week: "1", weekly_activities_0_topic: "Introduction",
    },
    textbook: {
      chapter_0_references: "Smith (2024)",
    },
    cqi: {
      action_plan_0_evidence: "CLO1 attainment 72%",
    },
  };

  const map = new Map<DocType, Record<string, unknown>>();
  for (const [key, value] of Object.entries(defaults)) {
    const docType = key as DocType;
    map.set(docType, { ...value, ...(overrides[docType] ?? {}) });
  }
  return map;
}

describe("crossValidate", () => {
  it("returns results for all cross-document checks", () => {
    const results = crossValidate(makeDocMap());
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.category).toBe("cross_doc");
    }
  });

  it("passes assessment_weights_match when CAP, lesson_plan, and JSU have same weights", () => {
    const results = crossValidate(makeDocMap());
    const weightCheck = results.find((r) => r.check === "assessment_weights_match");
    expect(weightCheck?.passed).toBe(true);
  });

  it("fails assessment_weights_match when weights differ between CAP and lesson_plan", () => {
    const docs = makeDocMap({
      lesson_plan: {
        assessment_0_name: "Assignment", assessment_0_weight: "30",
        assessment_1_name: "Final Exam", assessment_1_weight: "70",
        weekly_plan_0_week: "1", weekly_plan_0_topic: "Introduction",
        clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
        slt_total: "120",
      },
    });
    const results = crossValidate(docs);
    const weightCheck = results.find((r) => r.check === "assessment_weights_match");
    expect(weightCheck?.passed).toBe(false);
  });

  it("passes clo_definitions_match when CLO IDs are consistent", () => {
    const results = crossValidate(makeDocMap());
    const cloCheck = results.find((r) => r.check === "clo_definitions_match");
    expect(cloCheck?.passed).toBe(true);
  });

  it("passes slt_consistent when SLT matches between table4 and lesson_plan", () => {
    const results = crossValidate(makeDocMap());
    const sltCheck = results.find((r) => r.check === "slt_consistent");
    expect(sltCheck?.passed).toBe(true);
  });

  it("fails slt_consistent when SLT differs", () => {
    const docs = makeDocMap({
      lesson_plan: {
        assessment_0_name: "Assignment", assessment_0_weight: "40",
        assessment_1_name: "Final Exam", assessment_1_weight: "60",
        weekly_plan_0_week: "1", weekly_plan_0_topic: "Introduction",
        clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
        slt_total: "100",
      },
    });
    const results = crossValidate(docs);
    const sltCheck = results.find((r) => r.check === "slt_consistent");
    expect(sltCheck?.passed).toBe(false);
  });
});
