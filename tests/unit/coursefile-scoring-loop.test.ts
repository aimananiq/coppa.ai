import { describe, expect, it, vi } from "vitest";
import { generateWithScoringLoop } from "@/lib/coursefile/scoring";
import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const mockCtx: CourseContext = {
  course: {
    name: "Test",
    code: "T1",
    credits: 3,
    classification: "",
    synopsis: "",
    prerequisite: "None",
    programme: "",
    semester: null,
    yearOffered: null,
    staff: [],
  },
  clos: [
    {
      id: "CLO1",
      statement: "Test outcome",
      bloomCode: "C3",
      bloomDomain: "Cognitive",
      bloomLevel: 3,
      plo: "PLO1",
      teaching: [],
      assessment: [],
    },
  ],
  topics: [{ week: 1, title: "Intro", subtopics: [], clo: "CLO1" }],
  assessments: [
    { name: "Exam", weight: 100, type: "Written", clos: ["CLO1"], timing: "" },
  ],
  slt: { total: 120, breakdown: null },
  mapping: {
    cloPlo: [{ clo: "CLO1", plo: "PLO1" }],
    skills: [],
  },
  references: ["Ref 1", "Ref 2", "Ref 3"],
  raw: "",
};

const mockRefs: AcademicReference[] = [];

// ---------------------------------------------------------------------------
// Valid JSON responses that satisfy table4 structural checks
// ---------------------------------------------------------------------------

/** Passes all 5 structural checks for table4Profile */
const validSections = JSON.stringify({
  courseName: "Test",
  courseCode: "T1",
  classification: "Core",
  creditValue: "3",
  prerequisite: "None",
  synopsis: "A thorough introduction to the topic.",
  clo1_id: "CLO1",
  clo1_statement: "Apply theory to practice at Bloom level C3.",
  clo1_plo: "PLO1",
  slt_f2f_physical: "42",
  slt_f2f_online: "14",
  slt_independent: "64",
  finding1_section: "CLO Section",
  finding1_issue: "CLO1 verb could be more specific",
  finding1_severity: "Minor",
  finding1_fix: "Replace 'Apply' with 'Demonstrate'",
});

/** All quality checks pass */
const qualityAllPass = JSON.stringify([
  { id: "slt_breakdown", passed: true, reason: "SLT has delivery mode breakdown" },
  { id: "findings_depth", passed: true, reason: "Findings have severity and fixes" },
  { id: "clo_verbs", passed: true, reason: "CLOs use measurable verbs" },
]);

/** All quality checks fail — forces score below any realistic target */
const qualityAllFail = JSON.stringify([
  { id: "slt_breakdown", passed: false, reason: "Missing breakdown" },
  { id: "findings_depth", passed: false, reason: "Findings too generic" },
  { id: "clo_verbs", passed: false, reason: "Vague verbs detected" },
]);

// ---------------------------------------------------------------------------
// Helper: build a sequenced mock llmCall
// After the list is exhausted the last entry repeats.
// ---------------------------------------------------------------------------

function makeMockLlm(responses: string[]) {
  let idx = 0;
  return vi.fn(async (_system: string, _user: string): Promise<string> => {
    const r = responses[idx] ?? responses[responses.length - 1]!;
    idx++;
    return r;
  });
}

/**
 * table4Profile has 2 generation passes + 1 assembly pass + 1 quality check = 4 calls
 * per generateDocument invocation when maxRetries is 0 inside the loop.
 *
 * generateWithScoringLoop sets inner maxRetries=1 on the first outer attempt, which adds
 * one more quality check only when validation initially fails (triggering the inner retry).
 * We use all-passing structural+quality responses so no inner retry fires, keeping the
 * per-attempt call count predictable at 4.
 */
const CALLS_PER_ATTEMPT = 4; // passes(2) + assembly(1) + quality(1)

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("generateWithScoringLoop", () => {
  it("calls the LLM and returns a score for each attempt", async () => {
    // Supply enough responses for one full attempt (qualityTarget=50, low enough to pass on first try)
    const responses = [
      validSections, // pass 1
      validSections, // pass 2
      validSections, // assembly
      qualityAllPass, // quality check
    ];

    const llmCall = makeMockLlm(responses);

    const result = await generateWithScoringLoop("table4", mockCtx, mockRefs, {
      llmCall,
      maxRetries: 2,
      qualityTarget: 50,
    });

    // LLM must have been called (structural+quality passes → score ≥ 50 → loop exits)
    expect(llmCall).toHaveBeenCalled();

    // Result must carry a numeric score from the validation pipeline
    expect(typeof result.validation.score).toBe("number");
    expect(result.validation.score).toBeGreaterThanOrEqual(0);
    expect(result.validation.score).toBeLessThanOrEqual(100);
  });

  it("stops retrying when quality target is met on the first attempt", async () => {
    // qualityTarget=50 is easily met with all checks passing (structural 5/5 + quality 3/3 = 100)
    const responses = [
      validSections,
      validSections,
      validSections,
      qualityAllPass,
    ];

    const llmCall = makeMockLlm(responses);

    const result = await generateWithScoringLoop("table4", mockCtx, mockRefs, {
      llmCall,
      maxRetries: 5,
      qualityTarget: 50,
    });

    // Target met on first attempt → no outer retries consumed
    expect(result.retriesUsed).toBe(0);

    // LLM was called only for the first attempt
    expect(llmCall).toHaveBeenCalledTimes(CALLS_PER_ATTEMPT);
  });

  it("respects maxRetries limit and does not exceed it", async () => {
    // qualityTarget=100 is impossible when quality checks all fail.
    // structural checks pass (5/5) but quality checks fail (0/3) → score = 63 each attempt.
    //
    // Call-count breakdown:
    //   attempt 0 (inner maxRetries=1): pass1, pass2, assembly, quality-fail,
    //                                    inner-retry-fix, quality-recheck = 6 calls
    //   attempt 1 (inner maxRetries=0): pass1, pass2, assembly, quality-fail = 4 calls
    //   attempt 2 (inner maxRetries=0): pass1, pass2, assembly, quality-fail = 4 calls
    //   Total = 14 calls maximum
    const responses = [
      // attempt 0 — inner maxRetries=1 fires one inner retry
      validSections,  // pass 1
      validSections,  // pass 2
      validSections,  // assembly
      qualityAllFail, // quality check → fails → inner retry triggered
      validSections,  // inner retry fix
      qualityAllFail, // inner quality recheck → still fails
      // attempt 1 — inner maxRetries=0
      validSections,
      validSections,
      validSections,
      qualityAllFail,
      // attempt 2 — inner maxRetries=0
      validSections,
      validSections,
      validSections,
      qualityAllFail,
    ];

    const llmCall = makeMockLlm(responses);

    const result = await generateWithScoringLoop("table4", mockCtx, mockRefs, {
      llmCall,
      maxRetries: 2,
      qualityTarget: 100,
    });

    // Must not have used more retries than the allowed maxRetries
    expect(result.retriesUsed).toBeLessThanOrEqual(2);

    // Total LLM calls must not exceed the computed maximum for 3 attempts
    expect(llmCall.mock.calls.length).toBeLessThanOrEqual(14);
  });
});
