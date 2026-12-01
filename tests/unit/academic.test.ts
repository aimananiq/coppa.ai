import { describe, expect, it } from "vitest";
import { BASELINE_RULESET, parseRuleset, summariseRuleset } from "@/lib/academic/ruleset";
import {
  detectVerb,
  inflections,
  validateAssessmentPlan,
  validateMapping,
  validateOutcome,
  validateSlt,
} from "@/lib/academic/validators";

const rules = BASELINE_RULESET.rules;

describe("ruleset", () => {
  it("baseline ruleset is valid, unverified, cites a source and leaves regulator values unset", () => {
    const parsed = parseRuleset(BASELINE_RULESET);
    expect(parsed.status).toBe("draft_unverified");
    expect(parsed.sourceReference.length).toBeGreaterThan(5);
    expect(parsed.rules.notionalHoursPerCredit).toBeNull();
  });

  it("rejects a ruleset without a source reference", () => {
    expect(() => parseRuleset({ ...BASELINE_RULESET, sourceReference: "" })).toThrow();
  });

  it("summary warns when unverified and marks unset values TO VERIFY", () => {
    const summary = summariseRuleset(BASELINE_RULESET);
    expect(summary).toContain("NOT been verified");
    expect(summary).toContain("[TO VERIFY");
  });
});

describe("outcome validation", () => {
  it("inflections cover regular forms", () => {
    expect(inflections("apply")).toEqual(new Set(["apply", "applys", "applyes", "applyed", "applyd", "applying", "applies", "applied"]));
    expect(inflections("analyse").has("analysing")).toBe(true);
  });

  it("detects the verb and level", () => {
    expect(detectVerb("Apply sorting algorithms to datasets", rules)).toEqual({ verb: "apply", level: "C3" });
    expect(detectVerb("Students will be listening", rules)).toBeNull();
  });

  it("only considers the leading verb, after common lead-ins", () => {
    expect(detectVerb("Understand linked lists and trees", rules)).toBeNull();
    expect(detectVerb("Students will be able to design a database", rules)).toEqual({ verb: "design", level: "C6" });
    expect(detectVerb("Upon completion of this course, students will be able to: evaluate designs", rules)).toEqual({
      verb: "evaluate",
      level: "C5",
    });
    expect(detectVerb("Explain state machines", rules)?.level).toBe("C2");
  });

  it("accepts a well-formed outcome", () => {
    expect(validateOutcome({ code: "CLO1", statement: "Analyse the complexity of sorting algorithms", taxonomyLevel: "C4" }, rules)).toEqual([]);
  });

  it("flags unmeasurable verbs", () => {
    const findings = validateOutcome({ code: "CLO2", statement: "Understand the concept of recursion" }, rules);
    expect(findings.map((f) => f.code)).toContain("OUTCOME_UNMEASURABLE_VERB");
    expect(findings.map((f) => f.code)).toContain("OUTCOME_NO_MEASURABLE_VERB");
  });

  it("flags level mismatch and unknown levels", () => {
    expect(validateOutcome({ code: "CLO3", statement: "Design a relational database schema", taxonomyLevel: "C2" }, rules)[0]?.code).toBe(
      "OUTCOME_LEVEL_MISMATCH",
    );
    expect(validateOutcome({ code: "CLO4", statement: "Design a relational database schema", taxonomyLevel: "Z9" }, rules).map((f) => f.code)).toContain(
      "OUTCOME_UNKNOWN_LEVEL",
    );
  });
});

describe("CLO–PLO mapping", () => {
  it("passes when every CLO maps and every PLO is covered", () => {
    expect(validateMapping({ clos: ["CLO1", "CLO2"], plos: ["PLO1"], mappings: [["CLO1", "PLO1"], ["CLO2", "PLO1"]] }, rules)).toEqual([]);
  });

  it("reports unmapped CLOs, uncovered PLOs and unknown references", () => {
    const codes = validateMapping(
      { clos: ["CLO1", "CLO2"], plos: ["PLO1", "PLO2"], mappings: [["CLO1", "PLO1"], ["CLO9", "PLO1"]] },
      rules,
    ).map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["MAPPING_UNKNOWN_CLO", "CLO_UNMAPPED", "PLO_UNCOVERED"]));
  });
});

describe("assessment plan", () => {
  it("passes when weights total 100 and all CLOs are assessed", () => {
    expect(
      validateAssessmentPlan(
        [
          { name: "Quiz", weightPercent: 20, clos: ["CLO1"] },
          { name: "Project", weightPercent: 30, clos: ["CLO2"] },
          { name: "Final", weightPercent: 50, clos: ["CLO1", "CLO2"] },
        ],
        ["CLO1", "CLO2"],
        rules,
      ),
    ).toEqual([]);
  });

  it("handles floating point totals and reports errors", () => {
    const codes = validateAssessmentPlan(
      [
        { name: "A", weightPercent: 33.33, clos: ["CLO1"] },
        { name: "B", weightPercent: 33.33, clos: [] },
      ],
      ["CLO1", "CLO2"],
      rules,
    ).map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["ASSESSMENT_TOTAL", "ASSESSMENT_NO_CLO", "CLO_UNASSESSED"]));
  });
});

describe("student learning time", () => {
  it("refuses to check when the ruleset constant is unverified", () => {
    const result = validateSlt(3, [40, 40, 40], rules);
    expect(result.expectedHours).toBeNull();
    expect(result.findings[0]?.code).toBe("SLT_RULE_UNVERIFIED");
  });

  it("checks totals against an institution-supplied constant", () => {
    const custom = { ...rules, notionalHoursPerCredit: 40 };
    expect(validateSlt(3, [60, 60], custom).findings).toEqual([]);
    expect(validateSlt(3, [60, 50], custom).findings[0]?.code).toBe("SLT_TOTAL_MISMATCH");
  });
});
