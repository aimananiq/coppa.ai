import { describe, expect, it } from "vitest";
import {
  runProgrammaticTriggers,
  type TriggerResult,
} from "@/lib/standards/triggers";
import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";

function makeCtx(overrides: Partial<CourseContext> = {}): CourseContext {
  return {
    course: { name: "Test Course", code: "TST101", credits: 3, classification: "", synopsis: "", prerequisite: "None", programme: "", semester: null, yearOffered: null, staff: [] },
    clos: [
      { id: "CLO1", statement: "Apply basic concepts", bloomCode: "C3", bloomDomain: "Cognitive", bloomLevel: 3, plo: "PLO1", teaching: [], assessment: ["Assignment"] },
      { id: "CLO2", statement: "Analyse case studies", bloomCode: "C4", bloomDomain: "Cognitive", bloomLevel: 4, plo: "PLO2", teaching: [], assessment: ["Exam"] },
    ],
    topics: [
      { week: 1, title: "Introduction", subtopics: [], clo: "CLO1" },
      { week: 2, title: "Foundations", subtopics: [], clo: "CLO1" },
      { week: 3, title: "Analysis Methods", subtopics: [], clo: "CLO2" },
      { week: 4, title: "Case Study Review", subtopics: [], clo: "CLO2" },
    ],
    assessments: [
      { name: "Assignment", weight: 40, type: "coursework", clos: ["CLO1"], timing: "Week 7" },
      { name: "Final Exam", weight: 60, type: "exam", clos: ["CLO2"], timing: "Week 14" },
    ],
    slt: { total: 120, breakdown: { lecture: 42, tutorial: 14, independent: 64 } },
    mapping: { cloPlo: [{ clo: "CLO1", plo: "PLO1" }, { clo: "CLO2", plo: "PLO2" }], skills: [] },
    references: ["Smith (2024). Modern Methods. Journal of Testing."],
    raw: "",
    ...overrides,
  };
}

function makeRefs(years: number[]): AcademicReference[] {
  return years.map((y, i) => ({
    doi: `10.1000/test${i}`,
    title: `Paper ${i}`,
    authors: `Author ${i}`,
    year: y,
    journal: "Test Journal",
    quartile: "Q1" as const,
    citations: 10,
    abstract: "",
    relevance: "subject" as const,
    verified: true,
  }));
}

describe("Trigger T2: Assessment weight imbalance", () => {
  it("passes when all CLOs have >= 20% weight", () => {
    const ctx = makeCtx();
    const results = runProgrammaticTriggers(ctx, []);
    const t2 = results.find((r) => r.trigger === 2)!;
    expect(t2.status).toBe("pass");
  });

  it("flags when a CLO has < 20% weight", () => {
    const ctx = makeCtx({
      assessments: [
        { name: "Quiz", weight: 10, type: "quiz", clos: ["CLO1"], timing: "" },
        { name: "Exam", weight: 90, type: "exam", clos: ["CLO2"], timing: "" },
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t2 = results.find((r) => r.trigger === 2)!;
    expect(t2.status).toBe("flag");
    expect(t2.evidence).toContain("CLO1");
  });
});

describe("Trigger T5: CLO coverage gap", () => {
  it("passes when every CLO has at least one assessment", () => {
    const ctx = makeCtx();
    const results = runProgrammaticTriggers(ctx, []);
    const t5 = results.find((r) => r.trigger === 5)!;
    expect(t5.status).toBe("pass");
  });

  it("flags when a CLO has no assessment", () => {
    const ctx = makeCtx({
      clos: [
        { id: "CLO1", statement: "Apply", bloomCode: "C3", bloomDomain: "Cognitive", bloomLevel: 3, plo: "PLO1", teaching: [], assessment: [] },
        { id: "CLO2", statement: "Analyse", bloomCode: "C4", bloomDomain: "Cognitive", bloomLevel: 4, plo: "PLO2", teaching: [], assessment: ["Exam"] },
      ],
      assessments: [
        { name: "Exam", weight: 100, type: "exam", clos: ["CLO2"], timing: "" },
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t5 = results.find((r) => r.trigger === 5)!;
    expect(t5.status).toBe("flag");
    expect(t5.evidence).toContain("CLO1");
  });
});

describe("Trigger T6: SLT variance", () => {
  it("passes when SLT is within 10% of credits x 40", () => {
    const ctx = makeCtx({ slt: { total: 120, breakdown: null } });
    const results = runProgrammaticTriggers(ctx, []);
    const t6 = results.find((r) => r.trigger === 6)!;
    expect(t6.status).toBe("pass");
  });

  it("flags when SLT deviates > 10%", () => {
    const ctx = makeCtx({ slt: { total: 90, breakdown: null } });
    const results = runProgrammaticTriggers(ctx, []);
    const t6 = results.find((r) => r.trigger === 6)!;
    expect(t6.status).toBe("flag");
  });

  it("returns not_assessable when SLT total is null", () => {
    const ctx = makeCtx({ slt: { total: null, breakdown: null } });
    const results = runProgrammaticTriggers(ctx, []);
    const t6 = results.find((r) => r.trigger === 6)!;
    expect(t6.status).toBe("not_assessable");
  });
});

describe("Trigger T7: Reference currency", () => {
  it("passes when refs include recent publications", () => {
    const refs = makeRefs([2024, 2023, 2022]);
    const results = runProgrammaticTriggers(makeCtx(), refs);
    const t7 = results.find((r) => r.trigger === 7)!;
    expect(t7.status).toBe("pass");
  });

  it("flags when no refs are within 5 years", () => {
    const refs = makeRefs([2015, 2010]);
    const results = runProgrammaticTriggers(makeCtx(), refs);
    const t7 = results.find((r) => r.trigger === 7)!;
    expect(t7.status).toBe("flag");
  });

  it("flags when no refs at all", () => {
    const results = runProgrammaticTriggers(makeCtx({ references: [] }), []);
    const t7 = results.find((r) => r.trigger === 7)!;
    expect(t7.status).toBe("flag");
  });
});

describe("Trigger T8: Topic-CLO misalignment", () => {
  it("passes when each CLO has >= 2 weeks of topic coverage", () => {
    const ctx = makeCtx();
    const results = runProgrammaticTriggers(ctx, []);
    const t8 = results.find((r) => r.trigger === 8)!;
    expect(t8.status).toBe("pass");
  });

  it("flags when a CLO has < 2 weeks coverage", () => {
    const ctx = makeCtx({
      topics: [
        { week: 1, title: "Intro", subtopics: [], clo: "CLO1" },
        { week: 2, title: "Foundations", subtopics: [], clo: "CLO1" },
        { week: 3, title: "Analysis", subtopics: [], clo: "CLO2" },
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t8 = results.find((r) => r.trigger === 8)!;
    expect(t8.status).toBe("flag");
    expect(t8.evidence).toContain("CLO2");
  });
});

describe("Trigger T9: AI integration readiness", () => {
  it("returns 'Not Ready' when no AI-related content found", () => {
    const ctx = makeCtx();
    const results = runProgrammaticTriggers(ctx, []);
    const t9 = results.find((r) => r.trigger === 9)!;
    expect(t9.status).toBe("flag");
    expect(t9.finding).toContain("Not Ready");
  });

  it("returns 'Emerging' when 1-2 AI elements present", () => {
    const ctx = makeCtx({
      topics: [
        { week: 1, title: "Introduction to AI tools", subtopics: ["prompt engineering basics"], clo: "CLO1" },
        { week: 2, title: "Foundations", subtopics: [], clo: "CLO1" },
        { week: 3, title: "Analysis", subtopics: [], clo: "CLO2" },
        { week: 4, title: "Case Study", subtopics: [], clo: "CLO2" },
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t9 = results.find((r) => r.trigger === 9)!;
    expect(t9.finding).toContain("Emerging");
  });
});

describe("runProgrammaticTriggers", () => {
  it("returns exactly 6 trigger results (T2, T5, T6, T7, T8, T9)", () => {
    const results = runProgrammaticTriggers(makeCtx(), []);
    expect(results).toHaveLength(6);
    const triggers = results.map((r) => r.trigger).sort();
    expect(triggers).toEqual([2, 5, 6, 7, 8, 9]);
  });

  it("every result has required fields", () => {
    const results = runProgrammaticTriggers(makeCtx(), []);
    for (const r of results) {
      expect(r.trigger).toBeGreaterThanOrEqual(2);
      expect(["pass", "flag", "not_assessable"]).toContain(r.status);
      expect(typeof r.evidence).toBe("string");
      expect(typeof r.finding).toBe("string");
      expect(typeof r.impact).toBe("string");
      expect(typeof r.recommendation).toBe("string");
    }
  });
});
