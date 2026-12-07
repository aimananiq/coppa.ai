import { describe, expect, it } from "vitest";
import {
  extractCourseContext,
  validateInputCompleteness,
  type LlmCallFn,
} from "@/lib/coursefile/extract";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeLlmCall(payload: unknown): LlmCallFn {
  return async (_system: string, _user: string) => JSON.stringify(payload);
}

const validPayload = {
  course: {
    name: "Financial Accounting",
    code: "ACC1013",
    credits: 3,
    classification: "Core",
    synopsis: "Introduction to financial accounting principles.",
    prerequisite: "None",
    programme: "Bachelor of Accounting",
    semester: 1,
    yearOffered: 1,
    staff: ["Dr. Ahmad"],
  },
  clos: [
    {
      id: "CLO1",
      statement: "Explain the accounting equation",
      bloomCode: "C2",
      bloomDomain: "Cognitive",
      bloomLevel: 2,
      plo: "PLO1",
      teaching: ["Lecture"],
      assessment: ["Quiz"],
    },
    {
      id: "CLO2",
      statement: "Prepare financial statements",
      bloomCode: "C3",
      bloomDomain: "Cognitive",
      bloomLevel: 3,
      plo: "PLO2",
      teaching: ["Tutorial"],
      assessment: ["Assignment"],
    },
  ],
  topics: [
    { week: 1, title: "Introduction to Accounting", subtopics: ["History"], clo: "CLO1" },
    { week: 2, title: "The Accounting Equation", subtopics: ["Assets", "Liabilities"], clo: "CLO1" },
  ],
  assessments: [
    { name: "Quiz 1", weight: 20, type: "Quiz", clos: ["CLO1"], timing: "Week 4" },
    { name: "Final Exam", weight: 80, type: "Exam", clos: ["CLO1", "CLO2"], timing: "End" },
  ],
  slt: { total: 120, breakdown: { lecture: 42, tutorial: 28, independent: 50 } },
  mapping: {
    cloPlo: [
      { clo: "CLO1", plo: "PLO1" },
      { clo: "CLO2", plo: "PLO2" },
    ],
    skills: ["Critical thinking"],
  },
  references: ["Weygandt, J.J. (2019). Financial Accounting. Wiley."],
  raw: "",
};

// ---------------------------------------------------------------------------
// extractCourseContext
// ---------------------------------------------------------------------------

describe("extractCourseContext", () => {
  it("extracts valid CourseContext from Table 4 text", async () => {
    const rawText = "Sample Table 4 document text";
    const ctx = await extractCourseContext(rawText, { llmCall: makeLlmCall(validPayload) });

    expect(ctx.course.code).toBe("ACC1013");
    expect(ctx.course.name).toBe("Financial Accounting");
    expect(ctx.course.credits).toBe(3);
    expect(ctx.clos).toHaveLength(2);
    expect(ctx.clos[0]?.bloomCode).toBe("C2");
    expect(ctx.topics).toHaveLength(2);
    expect(ctx.assessments).toHaveLength(2);
  });

  it("validates with Zod — rejects missing required fields", async () => {
    const badPayload = { course: { name: "" }, clos: [] };
    await expect(
      extractCourseContext("some text", { llmCall: makeLlmCall(badPayload) }),
    ).rejects.toThrow();
  });

  it("preserves raw text in context", async () => {
    const rawText = "Raw document content goes here";
    const ctx = await extractCourseContext(rawText, { llmCall: makeLlmCall(validPayload) });
    expect(ctx.raw).toBe(rawText);
  });
});

// ---------------------------------------------------------------------------
// validateInputCompleteness
// ---------------------------------------------------------------------------

describe("validateInputCompleteness", () => {
  it("flags missing assessment weights that don't sum to 100", () => {
    const issues = validateInputCompleteness({
      assessments: [
        { name: "Quiz", weight: 30, type: "Quiz", clos: [], timing: "" },
        { name: "Assignment", weight: 30, type: "Assignment", clos: [], timing: "" },
      ],
      clos: [
        {
          id: "CLO1",
          statement: "Test",
          bloomCode: "C1",
          bloomDomain: "Cognitive",
          bloomLevel: 1,
          plo: "PLO1",
          teaching: [],
          assessment: [],
        },
      ],
      topics: [{ week: 1, title: "Topic 1", subtopics: [], clo: "CLO1" }],
    });
    expect(issues.some(i => i.field === "assessmentWeights")).toBe(true);
  });

  it("flags missing Bloom codes", () => {
    const issues = validateInputCompleteness({
      assessments: [{ name: "Exam", weight: 100, type: "Exam", clos: [], timing: "" }],
      clos: [
        {
          id: "CLO1",
          statement: "Test",
          bloomCode: "",
          bloomDomain: "Cognitive",
          bloomLevel: 0,
          plo: "PLO1",
          teaching: [],
          assessment: [],
        },
      ],
      topics: [{ week: 1, title: "Topic 1", subtopics: [], clo: "CLO1" }],
    });
    expect(issues.some(i => i.field === "bloomCodes")).toBe(true);
  });

  it("returns empty array for complete input", () => {
    const issues = validateInputCompleteness({
      assessments: [
        { name: "Quiz", weight: 20, type: "Quiz", clos: [], timing: "" },
        { name: "Exam", weight: 80, type: "Exam", clos: [], timing: "" },
      ],
      clos: [
        {
          id: "CLO1",
          statement: "Explain something",
          bloomCode: "C2",
          bloomDomain: "Cognitive",
          bloomLevel: 2,
          plo: "PLO1",
          teaching: [],
          assessment: [],
        },
      ],
      topics: [{ week: 1, title: "Topic 1", subtopics: [], clo: "CLO1" }],
    });
    expect(issues).toHaveLength(0);
  });
});
