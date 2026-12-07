import { describe, expect, it, vi } from "vitest";
import { generateDocument } from "@/lib/coursefile/generate";
import { table4Profile } from "@/lib/coursefile/profiles/table4";
import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const minimalCtx: CourseContext = {
  course: {
    name: "Financial Accounting",
    code: "ACC1013",
    credits: 3,
    classification: "Core",
    synopsis: "Introduces accounting principles.",
    prerequisite: "None",
    programme: "Bachelor of Accounting",
    semester: 1,
    yearOffered: 1,
    staff: ["Dr. Ahmad"],
  },
  clos: [
    {
      id: "CLO1",
      statement: "Apply double-entry bookkeeping to record transactions.",
      bloomCode: "C3",
      bloomDomain: "Cognitive",
      bloomLevel: 3,
      plo: "PLO1",
      teaching: ["Lecture", "Tutorial"],
      assessment: ["Assignment 1", "Final Exam"],
    },
    {
      id: "CLO2",
      statement: "Analyse financial statements to evaluate performance.",
      bloomCode: "C4",
      bloomDomain: "Cognitive",
      bloomLevel: 4,
      plo: "PLO2",
      teaching: ["Lecture"],
      assessment: ["Mid-term", "Final Exam"],
    },
  ],
  topics: [
    {
      week: 1,
      title: "Introduction to Accounting",
      subtopics: ["History of accounting", "Accounting equation"],
      clo: "CLO1",
    },
  ],
  assessments: [
    { name: "Assignment 1", weight: 20, type: "Coursework", clos: ["CLO1"], timing: "Week 6" },
    { name: "Final Exam", weight: 60, type: "Exam", clos: ["CLO1", "CLO2"], timing: "End of semester" },
  ],
  slt: { total: 120, breakdown: { lecture: 42, tutorial: 14, independent: 64 } },
  mapping: {
    cloPlo: [
      { clo: "CLO1", plo: "PLO1" },
      { clo: "CLO2", plo: "PLO2" },
    ],
    skills: ["Critical Thinking", "Communication"],
  },
  references: ["Weygandt et al., Financial Accounting, 2022"],
  raw: "",
};

const minimalRefs: AcademicReference[] = [
  {
    doi: "10.1000/xyz123",
    title: "Teaching Financial Accounting with Technology",
    authors: "Weygandt, J.J., Kimmel, P.D.",
    year: 2022,
    journal: "Journal of Accounting Education",
    quartile: "Q1",
    citations: 150,
    abstract: "This paper discusses modern approaches to teaching financial accounting concepts using technology-enhanced learning environments.",
    relevance: "pedagogy",
    verified: true,
  },
];

// ---------------------------------------------------------------------------
// Valid JSON responses that satisfy the table4Profile structural checks
// ---------------------------------------------------------------------------

/** Full valid data that passes all 4 structural checks for table4Profile */
const validPassData: Record<string, string> = {
  courseName: "Financial Accounting",
  courseCode: "ACC1013",
  classification: "Core",
  creditValue: "3",
  prerequisite: "None",
  synopsis: "Introduces double-entry bookkeeping and financial statement analysis.",
  clo1_id: "CLO1",
  clo1_statement: "Apply double-entry bookkeeping to record transactions.",
  clo1_plo: "PLO1",
  slt_f2f_physical: "42",
  slt_f2f_online: "14",
  slt_independent: "64",
  finding1_section: "CLO Section",
  finding1_issue: "CLO2 uses vague verb",
  finding1_severity: "Major",
  finding1_fix: "Replace 'Understand' with 'Analyse'",
};

/** Quality check responses — all pass */
const qualityPassResponse = JSON.stringify([
  { id: "slt_breakdown", passed: true, reason: "SLT has delivery mode breakdown" },
  { id: "findings_depth", passed: true, reason: "Findings have severity and fixes" },
  { id: "clo_verbs", passed: true, reason: "CLOs use measurable verbs" },
]);

/** Quality check responses — all pass (used in retry scenario) */
const qualityPassResponseRetry = JSON.stringify([
  { id: "slt_breakdown", passed: true, reason: "SLT has delivery mode breakdown" },
  { id: "findings_depth", passed: true, reason: "Findings have severity and fixes" },
  { id: "clo_verbs", passed: true, reason: "CLOs use measurable verbs" },
]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Returns a mock llmCall that sequences through the provided responses.
 * After exhausting the list the last entry is repeated.
 */
function makeMockLlm(responses: string[]) {
  let idx = 0;
  return vi.fn(async (_system: string, _user: string): Promise<string> => {
    const r = responses[idx] ?? responses[responses.length - 1]!;
    idx++;
    return r;
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("generateDocument", () => {
  it("produces assembled sections for all profile passes", async () => {
    const numPasses = table4Profile.generationPasses.length; // 2

    // Responses: pass1, pass2, assembly, quality-check
    const responses = [
      JSON.stringify(validPassData),   // pass 1
      JSON.stringify(validPassData),   // pass 2
      JSON.stringify(validPassData),   // assembly
      qualityPassResponse,             // quality check
    ];

    const llmCall = makeMockLlm(responses);

    const result = await generateDocument(table4Profile, minimalCtx, minimalRefs, { llmCall });

    // LLM must be called at least (numPasses + 1) times: each pass + assembly
    expect(llmCall).toHaveBeenCalledTimes(numPasses + 1 + 1); // passes + assembly + quality

    // Key fields must be present in assembled output
    expect(result.assembled["courseName"]).toBeDefined();
    expect(result.assembled["courseCode"]).toBeDefined();

    // Validation object must exist
    expect(result.validation).toBeDefined();

    // Top-level shape
    expect(result.docType).toBe("table4");
    expect(result.filePath).toBeNull();
    expect(result.fileFormat).toBe("pdf");
  });

  it("includes validation results with score between 0 and 100", async () => {
    const responses = [
      JSON.stringify(validPassData),
      JSON.stringify(validPassData),
      JSON.stringify(validPassData),
      qualityPassResponse,
    ];

    const llmCall = makeMockLlm(responses);

    const result = await generateDocument(table4Profile, minimalCtx, minimalRefs, { llmCall });

    expect(typeof result.validation.score).toBe("number");
    expect(result.validation.score).toBeGreaterThanOrEqual(0);
    expect(result.validation.score).toBeLessThanOrEqual(100);
  });

  it("retries on validation failure and calls LLM more times than passes+1", async () => {
    const numPasses = table4Profile.generationPasses.length; // 2

    // Missing required structural fields in first pass data — no clo1_id, no slt, no finding
    const incompleteData: Record<string, string> = {
      courseName: "Financial Accounting",
      courseCode: "ACC1013",
      classification: "Core",
      creditValue: "3",
      prerequisite: "None",
      synopsis: "Introduces accounting.",
      // deliberately missing: clo1_id, slt_f2f_physical, finding1_section
    };

    const qualityFailResponse = JSON.stringify([
      { id: "slt_breakdown", passed: false, reason: "No delivery mode breakdown found" },
      { id: "findings_depth", passed: false, reason: "No compliance findings" },
      { id: "clo_verbs", passed: false, reason: "No CLOs found to evaluate" },
    ]);

    const responses = [
      JSON.stringify(incompleteData),  // pass 1 — incomplete
      JSON.stringify(incompleteData),  // pass 2 — incomplete
      JSON.stringify(incompleteData),  // assembly — still incomplete
      qualityFailResponse,             // quality check — fails
      JSON.stringify(validPassData),   // retry — fixed data
      qualityPassResponseRetry,        // quality re-check after retry
    ];

    const llmCall = makeMockLlm(responses);

    const result = await generateDocument(table4Profile, minimalCtx, minimalRefs, {
      llmCall,
      maxRetries: 2,
    });

    // More calls than passes + assembly means retry happened
    expect(llmCall.mock.calls.length).toBeGreaterThan(numPasses + 1);

    // Result should still be a valid GenerationResult
    expect(result.docType).toBe("table4");
    expect(result.validation).toBeDefined();
  });

  it("throws with a meaningful error message when LLM returns non-parseable text in a pass", async () => {
    const llmCall = vi.fn(async (_system: string, _user: string): Promise<string> => {
      return "I cannot generate JSON for this request.";
    });

    await expect(
      generateDocument(table4Profile, minimalCtx, minimalRefs, { llmCall }),
    ).rejects.toThrow(/JSON|parse|generate/i);
  });
});
