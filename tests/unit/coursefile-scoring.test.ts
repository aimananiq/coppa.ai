/**
 * Scoring test: feeds MBA1123 Table 4 data through the extraction + validation pipeline
 * and measures quality against standard profiles.
 *
 * This tests the STRUCTURAL side — validation rules, CLO consistency, completeness.
 * Quality checks (LLM-based) cannot be tested without API keys.
 */
import { describe, expect, it } from "vitest";
import { writeFileSync } from "fs";
import { validateInputCompleteness, type InputIssue } from "@/lib/coursefile/extract";
import { runStructuralChecks, computeScore, buildValidationResult } from "@/lib/coursefile/validate";
import { getProfile, allProfiles } from "@/lib/coursefile/profiles";
import type { CourseContext } from "@/lib/coursefile/types";

// ---------------------------------------------------------------------------
// MBA1123 — Accounting and Finance for Decision Making (real Table 4 data)
// ---------------------------------------------------------------------------

const mba1123Context: CourseContext = {
  course: {
    name: "Accounting and Finance for Decision Making",
    code: "MBA1123",
    credits: 3,
    classification: "Major (core)",
    synopsis: "Accounting and Finance for Decision Making is a subject designed to equip MBA students with the financial acumen necessary for strategic leadership and effective decision-making.",
    prerequisite: "",
    programme: "Master of Business Administration (MBA)",
    semester: 1,
    yearOffered: 1,
    staff: ["Assoc. Prof. Dr. Mohamad Azrillah Ahmad"],
  },
  clos: [
    { id: "CLO1", statement: "Interpret financial statements to assess a company's financial performance and health", bloomCode: "C3", bloomDomain: "Cognitive", bloomLevel: 3, plo: "PLO2", teaching: ["Lecture", "Discussion", "Groupwork"], assessment: ["Case Study", "Project"] },
    { id: "CLO2", statement: "Analyze the principles of time value of money to make informed financial decisions", bloomCode: "C4", bloomDomain: "Cognitive", bloomLevel: 4, plo: "PLO7", teaching: ["Lecture", "Discussion", "Groupwork"], assessment: ["Case Study", "Project"] },
    { id: "CLO3", statement: "Conceptualize investment opportunities and make capital budgeting decisions using various appraisal methods", bloomCode: "A4", bloomDomain: "Affective", bloomLevel: 4, plo: "PLO8", teaching: ["Lecture", "Discussion", "Groupwork"], assessment: ["Project", "Final Assessment"] },
  ],
  topics: [
    { week: 1, title: "Accounting and its Relationship to Shareholder Value and Business Structure", subtopics: ["Accounting and strategy", "Structure of business organisations", "Capital and product markets", "Value-based management", "Malaysian Code of Corporate Governance", "Case studies"], clo: "CLO1" },
    { week: 2, title: "Recording Financial Transactions and the Limitations of Accounting", subtopics: ["Business events, transactions and the accounting system", "The double entry: recording transactions", "Extracting financial information from the accounting system", "Principles and limitations of accounting", "Cost terms and concepts", "Case studies"], clo: "CLO1" },
    { week: 3, title: "Constructing Financial Statements and the Framework of Accounting", subtopics: ["Financial accounting", "Reporting profitability", "Reporting financial position"], clo: "CLO1" },
    { week: 4, title: "Interpreting financial statements", subtopics: ["Ratio analysis", "Profitability", "Liquidity", "Gearing", "Activity/efficiency"], clo: "CLO2" },
    { week: 5, title: "Introduction to Financial Management", subtopics: ["Role of finance information and technology in Business", "Impact of Technology on Financial Management", "Integration of Finance and Technology in Business"], clo: "CLO2" },
    { week: 6, title: "Financial Ratios and Time Value for Money (NPV and IRR)", subtopics: ["The theory and Practice of Investment and Financial, Investment Evaluation", "The Time of Money (TVM) in Investment Theory", "The Time Value of Money (TVM) in Investment Theory", "Net Present Value (NPV) as a Core Investment Evaluation Tool"], clo: "CLO2" },
    { week: 7, title: "Capital Budgeting – Capital Structure and Cost of Capital", subtopics: ["Forecasting Earnings", "Determining Free Cash Flow and NPV", "Choosing Among Alternatives", "Analyzing the Project", "Further Adjustments to Free Cash Flow"], clo: "CLO2" },
    { week: 8, title: "Dividend Policy", subtopics: ["Dividend Policy and Financial Strategy", "Dividend Policy and Capital Structure Decisions", "Impact of Dividend Policy on Firm Value"], clo: "CLO3" },
    { week: 9, title: "Decision making in Finance", subtopics: ["Capital Structure and Business Financing Decisions", "Liquidity Management and Short-term Financial Decisions"], clo: "CLO3" },
    { week: 10, title: "FINANCIAL DISTRESS, MANAGERIAL INCENTIVES, AND INFORMATION", subtopics: ["Default and Bankruptcy in a Perfect Market", "The Costs of Bankruptcy and Financial Distress"], clo: "CLO3" },
    { week: 11, title: "Financial Distress Costs and Firm Value", subtopics: ["Optimal Capital Structure: The Trade-Off Theory", "Exploiting Debt Holders: The Agency Costs of Leverage"], clo: "CLO3" },
    // Weeks 12-14 reference CLO4 in the original — this is the phantom CLO bug
    { week: 12, title: "Motivating Managers: The Agency Benefits of Leverage", subtopics: ["Agency Costs and the Trade-Off Theory", "Asymmetric Information and Capital Structure", "Capital Structure: The Bottom Line"], clo: "CLO4" },
    { week: 13, title: "THE TIME VALUE OF MONEY", subtopics: ["The Three Rules of Time Travel", "Valuing a Stream of Cash Flows", "Calculating the Net Present Value"], clo: "CLO4" },
    { week: 14, title: "Perpetuities and Annuities", subtopics: ["Non-Annual Cash Flows", "Solving for the Cash Payments", "The Internal Rate of Return"], clo: "CLO4" },
  ],
  assessments: [
    { name: "Assignment", weight: 20, type: "Individual", clos: ["CLO1", "CLO2"], timing: "" },
    { name: "Presentation", weight: 20, type: "Group", clos: ["CLO1", "CLO2"], timing: "" },
    { name: "Case Study", weight: 20, type: "Individual", clos: ["CLO2", "CLO3"], timing: "" },
    { name: "Final Assessment", weight: 40, type: "Written", clos: ["CLO1", "CLO2", "CLO3"], timing: "Week 14" },
  ],
  slt: {
    total: 121,
    breakdown: { "F2F Physical": 33, "Online Synchronous": 0, "NF2F Independent": 45, "Assessment Continuous": 27, "Assessment Final": 16 },
  },
  mapping: {
    cloPlo: [{ clo: "CLO1", plo: "PLO2" }, { clo: "CLO2", plo: "PLO7" }, { clo: "CLO3", plo: "PLO8" }],
    skills: ["Cognitive skills", "Personal Skills", "Numeracy Skills"],
  },
  references: [
    "Trotman, P. K., Humphreys, K., Clout, V., & Morgan, K. (2022). Fundamentals of Accounting and Financial Management. Cengage AU.",
    "Sun, F. A. (2023). The Secrets of Accounting and Financial Management. Individual Unfold.",
  ],
  raw: "",
};

// ---------------------------------------------------------------------------
// Simulated "good" LLM output — what the generation pipeline should produce
// This represents the MINIMUM ACCEPTABLE quality after multi-pass generation
// ---------------------------------------------------------------------------

function makeGoodTable4Output(): Record<string, unknown> {
  return {
    courseName: "Accounting and Finance for Decision Making",
    courseCode: "MBA1123",
    classification: "Major (core)",
    creditValue: "3",
    prerequisite: "None",
    synopsis: "Accounting and Finance for Decision Making equips MBA students with financial acumen for strategic leadership.",
    clo1_id: "CLO1", clo1_statement: "Interpret financial statements to assess a company's financial performance and health (C3, PLO2)",
    clo1_plo: "PLO2", clo1_teaching: "Lecture, Discussion, Groupwork", clo1_assessment: "Case Study, Project",
    clo2_id: "CLO2", clo2_statement: "Analyze the principles of time value of money to make informed financial decisions (C4, PLO7)",
    clo2_plo: "PLO7", clo2_teaching: "Lecture, Discussion, Groupwork", clo2_assessment: "Case Study, Project",
    clo3_id: "CLO3", clo3_statement: "Conceptualize investment opportunities and make capital budgeting decisions using various appraisal methods (A4, PLO8)",
    clo3_plo: "PLO8", clo3_teaching: "Lecture, Discussion, Groupwork", clo3_assessment: "Project, Final Assessment",
    slt_f2f_physical: "33", slt_lecture: "28", slt_tutorial: "14", slt_online: "0", slt_independent: "45",
    slt_assessment_continuous: "27", slt_assessment_final: "16", slt_total: "121",
    finding1_section: "Section 7: CLOs", finding1_issue: "Weeks 12-14 reference CLO4 which is not defined in the CLO list. Only CLO1, CLO2, CLO3 exist.", finding1_severity: "Critical", finding1_fix: "Either add a 4th CLO covering agency theory, capital structure and time value topics, or remap weeks 12-14 to CLO2/CLO3.",
    finding2_section: "Section 7: CLO3", finding2_issue: "CLO3 uses 'Conceptualize' classified as A4 (Affective). 'Conceptualize' is typically a Cognitive verb. For A4 (Organization), verbs like 'Integrate' or 'Defend' would be more appropriate.", finding2_severity: "Major", finding2_fix: "Reclassify CLO3 as C5 (Cognitive/Evaluate) with verb 'Evaluate', or change verb to 'Integrate' if Affective domain is intended.",
    finding3_section: "Section 10: SLT", finding3_issue: "Grand Total SLT is 121 hours vs expected 120 (3 credits × 40). Variance of +1 hour.", finding3_severity: "Observation", finding3_fix: "Reduce one NF2F independent learning hour in a topic row to bring total to 120, or document the +1 variance as acceptable.",
    finding4_section: "Section 12: References", finding4_issue: "Only 2 references listed. For a postgraduate course, at least 5 references including established textbooks and journal articles are expected.", finding4_severity: "Minor", finding4_fix: "Add: Brealey, R., Myers, S., & Allen, F. (2023). Principles of Corporate Finance. McGraw-Hill; Ross, S., Westerfield, R., & Jordan, B. (2022). Fundamentals of Corporate Finance. McGraw-Hill.",
    finding5_section: "Section 10: Topics", finding5_issue: "Week 4 'Interpreting Financial Statements' is mapped to CLO2 (Analyze time value of money) but its content aligns more naturally with CLO1 (Interpret financial statements).", finding5_severity: "Minor", finding5_fix: "Remap Week 4 from CLO2 to CLO1, or revise the topic title to reflect time value analysis.",
  };
}

function makeGoodJsuOutput(): Record<string, unknown> {
  return {
    totalMarks: "100",
    cloCount: "3",
    mappedItems: "20",
    weeksReviewed: "14",
    executiveSummary: "MBA1123 Accounting and Finance for Decision Making has 100 total marks distributed across 4 assessment components mapping to 3 CLOs. CLO1 receives 32% of marks (strongest emphasis on financial statement interpretation), CLO2 receives 40% (time value of money and financial decisions), and CLO3 receives 28% (investment and capital budgeting). Assessment-to-CLO mapping covers 20 formulated items across all components.",
    assess1_weight: "20", assess2_weight: "20", assess3_weight: "20", assess4_weight: "40",
    weightedMarkMatrix: "A1(20%): CLO1=10, CLO2=10; A2(20%): CLO1=10, CLO2=10; A3(20%): CLO2=10, CLO3=10; A4(40%): CLO1=12, CLO2=12, CLO3=16",
    matrix_a1_clo1: "10", matrix_a1_clo2: "10",
    matrix_a2_clo1: "10", matrix_a2_clo2: "10",
    matrix_a3_clo2: "10", matrix_a3_clo3: "10",
    matrix_a4_clo1: "12", matrix_a4_clo2: "12", matrix_a4_clo3: "16",
    coverageAnalysis: "CLO1 receives 32 marks (32%) — strong emphasis on financial statement interpretation. CLO2 receives 42 marks (42%) — strongest emphasis, covering time value and financial decisions. CLO3 receives 26 marks (26%) — adequate emphasis on capital budgeting. The equal-share reference is 33.3%. CLO3 is below equal share by 7.3%, suggesting future revision could redistribute 3-5 marks from CLO2 to CLO3.",
    a1_q1_clo: "CLO1", a1_q1_marks: "10",
    a1_mapping: "A1 Individual Assignment (20 marks): A1-C1 Financial statement analysis (CLO1, 5 marks), A1-C2 Ratio interpretation (CLO1, 5 marks), A1-C3 TVM application (CLO2, 5 marks), A1-C4 Investment recommendation (CLO2, 5 marks)",
    itemMapping: "20 items mapped across 4 assessments with individual mark allocations per CLO",
    conclusionText: "The assessment structure provides adequate coverage of all three CLOs with CLO2 receiving strongest emphasis. Item-level mapping demonstrates traceable CLO evidence across all assessment components. The CLO4 phantom reference in weeks 12-14 should be resolved before formal moderation.",
    sourceDocuments: "MBA1123 Table 4: Summary of Course Information",
  };
}

function makeGoodLessonPlanOutput(): Record<string, unknown> {
  return {
    courseCode: "MBA1123", courseTitle: "Accounting and Finance for Decision Making", creditValue: "3", prerequisite: "None",
    week1_topic: "Accounting and Shareholder Value", week1_clo: "CLO1",
    week2_topic: "Recording Financial Transactions", week2_clo: "CLO1",
    week3_topic: "Constructing Financial Statements", week3_clo: "CLO1",
    week4_topic: "Interpreting Financial Statements", week4_clo: "CLO2",
    week5_topic: "Introduction to Financial Management", week5_clo: "CLO2",
    week6_topic: "Financial Ratios and TVM", week6_clo: "CLO2",
    week7_topic: "Capital Budgeting", week7_clo: "CLO2",
    week8_topic: "Dividend Policy", week8_clo: "CLO3",
    week9_topic: "Decision Making in Finance", week9_clo: "CLO3",
    week10_topic: "Financial Distress", week10_clo: "CLO3",
    week11_topic: "Optimal Capital Structure", week11_clo: "CLO3",
    week12_topic: "Agency Costs", week12_clo: "CLO3",
    week13_topic: "Time Value of Money", week13_clo: "CLO2",
    week14_topic: "Perpetuities and Annuities", week14_clo: "CLO2",
    week1_activities: "Financial Ecosystem Map: Case-based analysis. Students map how accounting information flows from transactions to shareholder decisions in a Malaysian public-listed company. Expected deliverable: one-page ecosystem diagram with annotated decision points.",
    week2_activities: "Transaction Detective Workshop: Problem-based learning. Students diagnose errors in a set of journal entries and trace their impact through the accounting system. Expected deliverable: corrected trial balance with error analysis report.",
    week3_activities: "Financial Statement Construction Lab: Scaffolded exercise. Students build income statement, balance sheet, and cash flow statement from raw transaction data. Expected deliverable: completed three-statement model with reconciliation notes.",
    week4_activities: "Ratio Autopsy Clinic: Case-based analysis. Students receive anonymised financial statements from two competing companies and diagnose relative financial health using profitability, liquidity, gearing, and efficiency ratios. Expected deliverable: comparative diagnostic report with investment recommendation.",
    week5_activities: "FinTech Impact Assessment: Flipped classroom. Students research a financial technology innovation and present its impact on financial management practices. Expected deliverable: 5-minute pitch with supporting evidence.",
    week6_activities: "Time Value Calculator Lab: Problem-based learning. Students solve progressively complex NPV and IRR problems using both manual calculation and spreadsheet tools. Expected deliverable: completed NPV/IRR workbook with sensitivity analysis.",
    week7_activities: "Capital Budget War Room: Simulation. Teams compete to evaluate and select investment projects under budget constraints, defending their choices to a mock board. Expected deliverable: investment proposal with NPV, IRR, payback analysis and risk assessment.",
    week8_activities: "Dividend Policy Debate: Structured debate. Teams argue for/against dividend payment using Miller-Modigliani, bird-in-hand, and signalling theories. Expected deliverable: position paper with theoretical justification.",
    week9_activities: "Financial Decision Tribunal: Role-play simulation. Students role-play CFO, CEO, and board members making capital structure and liquidity decisions under uncertainty. Expected deliverable: board minutes with rationale.",
    week10_activities: "Distress Diagnosis Lab: Case-based analysis. Students analyze a real bankruptcy case, identifying warning signs and evaluating alternative outcomes. Expected deliverable: distress timeline with intervention recommendations.",
    week11_activities: "Capital Structure Optimiser: Spreadsheet modelling. Students model the trade-off between debt tax shields and financial distress costs to find optimal leverage. Expected deliverable: optimal capital structure model with sensitivity graphs.",
    week12_activities: "Agency Cost Audit: Problem-based learning. Students identify agency conflicts in a case study and propose governance mechanisms. Expected deliverable: agency risk register with mitigation strategies.",
    week13_activities: "Cash Flow Time Machine: Progressive problem set. Students apply the three rules of time travel to complex multi-period cash flow scenarios. Expected deliverable: solved problem set with annotated decision trees.",
    week14_activities: "Perpetuity and Annuity Masterclass: Integrative workshop. Students value real financial instruments (bonds, mortgages, retirement plans) using annuity and perpetuity formulas. Expected deliverable: instrument valuation report.",
    week1_preparation: "Read Trotman Ch. 1; prepare notes on corporate governance", week1_milestone: "Assessment briefing",
    // Assessment summary
    assess1_name: "Assignment", assess1_weight: "20%", assess1_submission: "Week 5", assess1_clo: "CLO1, CLO2", assess1_mode: "Individual written",
    assess2_name: "Presentation", assess2_weight: "20%", assess2_submission: "Week 8", assess2_clo: "CLO1, CLO2", assess2_mode: "Group oral",
    assess3_name: "Case Study", assess3_weight: "20%", assess3_submission: "Week 11", assess3_clo: "CLO2, CLO3", assess3_mode: "Individual written",
    assess4_name: "Final Assessment", assess4_weight: "40%", assess4_submission: "Week 14", assess4_clo: "CLO1, CLO2, CLO3", assess4_mode: "Written exam",
    // Assessment briefs
    brief1_assessment: "Assignment",
    brief1_purpose: "Evaluate students' ability to interpret financial statements and apply ratio analysis to assess organizational financial health, connecting theoretical frameworks to practical diagnostic scenarios.",
    brief1_requirements: "2000-3000 words, APA 7th edition referencing, executive summary required",
    brief1_evidence: "Demonstrated application of at least three financial analysis frameworks with evidence-based conclusions",
    brief1_rubric1_criterion: "Financial Analysis",
    brief1_rubric1_weight: "30%",
    brief1_rubric1_excellent: "Applies four or more ratio categories systematically, integrates cross-ratio insights to identify trends, and draws well-evidenced conclusions about financial health",
    brief1_rubric1_good: "Applies three ratio categories accurately with clear interpretation, minor gaps in cross-ratio integration do not affect overall argument",
    brief1_rubric1_satisfactory: "Identifies relevant ratios but analysis remains descriptive rather than diagnostic, limited connection between ratio findings",
    brief1_rubric1_weak: "Calculates ratios without meaningful interpretation, or applies inappropriate ratios to the scenario",
    brief1_rubric2_criterion: "Theory Application",
    brief1_rubric2_weight: "25%",
    brief1_rubric2_excellent: "Selects and integrates three or more theoretical frameworks to build a coherent analytical argument with explicit connections to course concepts",
    brief1_rubric2_good: "Applies relevant frameworks accurately with clear reasoning, minor gaps in integration do not weaken the analysis",
    brief1_rubric2_satisfactory: "Identifies appropriate frameworks but application is surface-level or inconsistent across sections",
    brief1_rubric2_weak: "Relies on description rather than theoretical analysis, or applies frameworks inaccurately",
    brief1_rubric3_criterion: "Evidence and Reasoning",
    brief1_rubric3_weight: "25%",
    brief1_rubric3_excellent: "Supports every major claim with specific data points from the case, synthesizes evidence from multiple sources to build a compelling argument",
    brief1_rubric3_good: "Provides adequate supporting evidence for most claims, reasoning is logical and traceable",
    brief1_rubric3_satisfactory: "Some claims lack supporting evidence, or evidence is used descriptively without analytical connection to the argument",
    brief1_rubric3_weak: "Assertions are unsupported or contradicted by available evidence",
    brief2_assessment: "Presentation",
    brief2_purpose: "Assess students' ability to present financial analysis findings professionally, demonstrate command of accounting concepts through oral defence, and respond to critical questions.",
    brief2_rubric1_criterion: "Content Mastery", brief2_rubric1_weight: "30%",
    brief2_rubric1_excellent: "Demonstrates comprehensive command of financial concepts with accurate application to the selected problem, anticipates counter-arguments",
    brief2_rubric1_good: "Shows solid understanding of relevant concepts with accurate application, handles most questions competently",
    brief2_rubric1_satisfactory: "Covers key concepts at a surface level, struggles with follow-up questions requiring deeper analysis",
    brief2_rubric1_weak: "Shows limited understanding of core concepts, unable to apply theory to the problem",
    brief3_assessment: "Case Study",
    brief3_purpose: "Evaluate students' analytical and problem-solving capabilities through case-based reasoning involving time value of money, capital budgeting, and investment appraisal.",
    brief3_rubric1_criterion: "Case Analysis", brief3_rubric1_weight: "30%",
    brief3_rubric1_excellent: "Identifies root causes accurately, distinguishes symptoms from underlying issues, applies structured analytical framework with clear logic chain",
    brief3_rubric1_good: "Identifies main issues with adequate analysis, framework application is sound but may miss secondary factors",
    brief3_rubric1_satisfactory: "Identifies obvious issues but analysis lacks depth, framework application is mechanical rather than insightful",
    brief3_rubric1_weak: "Fails to identify core issues or confuses symptoms with causes, no structured analytical approach",
    brief4_assessment: "Final Assessment",
    brief4_purpose: "Assess comprehensive understanding of accounting and financial management concepts through integrative written examination covering all three CLOs.",
    brief4_rubric1_criterion: "Conceptual Accuracy", brief4_rubric1_weight: "30%",
    brief4_rubric1_excellent: "Demonstrates precise and nuanced understanding of financial concepts with accurate application across diverse scenarios",
    brief4_rubric1_good: "Shows accurate understanding with competent application, minor conceptual gaps do not affect overall quality",
    brief4_rubric1_satisfactory: "Demonstrates basic understanding but application is inconsistent or formulaic across different question types",
    brief4_rubric1_weak: "Contains significant conceptual errors that undermine the analysis",
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("MBA1123 Input Validation — CLO Consistency", () => {
  it("detects CLO4 phantom reference in weeks 12-14", () => {
    const issues = validateInputCompleteness(mba1123Context);
    const cloIssue = issues.find(i => i.field === "cloConsistency");
    expect(cloIssue).toBeDefined();
    expect(cloIssue!.message).toContain("CLO4");
    expect(cloIssue!.severity).toBe("ask");
  });

  it("flags thin reference list", () => {
    const issues = validateInputCompleteness(mba1123Context);
    expect(issues.some(i => i.field === "references")).toBe(true);
  });

  it("detects topic-CLO misalignment (Week 4 Interpreting → CLO2 not CLO1)", () => {
    const issues = validateInputCompleteness(mba1123Context);
    const alignIssue = issues.find(i => i.field === "cloAlignment");
    expect(alignIssue).toBeDefined();
    expect(alignIssue!.message).toContain("interpret");
  });

  it("assessment weights sum to 100%", () => {
    const issues = validateInputCompleteness(mba1123Context);
    expect(issues.some(i => i.field === "assessmentWeights")).toBe(false);
  });
});

describe("Structural scoring — good output must score >= 90", () => {
  it("Table 4 Improvement scores >= 90", () => {
    const profile = getProfile("table4");
    const results = runStructuralChecks(makeGoodTable4Output() as Record<string, unknown>, profile.validation.structural);
    const score = computeScore(results, []);
    const failed = results.filter(r => !r.passed);
    expect(score, `Table4 score ${score}/100. Failed: ${failed.map(f => f.check).join(", ")}`).toBeGreaterThanOrEqual(90);
  });

  it("JSU CLO-PLO Analysis scores >= 90", () => {
    const profile = getProfile("jsu");
    const results = runStructuralChecks(makeGoodJsuOutput() as Record<string, unknown>, profile.validation.structural);
    const score = computeScore(results, []);
    const failed = results.filter(r => !r.passed);
    expect(score, `JSU score ${score}/100. Failed: ${failed.map(f => f.check).join(", ")}`).toBeGreaterThanOrEqual(90);
  });

  it("Lesson Plan scores >= 90", () => {
    const profile = getProfile("lesson_plan");
    const results = runStructuralChecks(makeGoodLessonPlanOutput() as Record<string, unknown>, profile.validation.structural);
    const score = computeScore(results, []);
    const failed = results.filter(r => !r.passed);
    expect(score, `Lesson Plan score ${score}/100. Failed: ${failed.map(f => f.check).join(", ")}`).toBeGreaterThanOrEqual(90);
  });
});

describe("DIAGNOSTIC — Full scoring report", () => {
  it("prints detailed scoring for all 3 tested documents", () => {
    const reports: string[] = [];

    for (const [name, docType, makeData] of [
      ["Table 4 Improvement", "table4", makeGoodTable4Output],
      ["JSU CLO-PLO Analysis", "jsu", makeGoodJsuOutput],
      ["Lesson Plan", "lesson_plan", makeGoodLessonPlanOutput],
    ] as const) {
      const profile = getProfile(docType);
      const data = makeData();
      const results = runStructuralChecks(data as Record<string, unknown>, profile.validation.structural);
      const score = computeScore(results, []);

      const lines: string[] = [];
      lines.push(`\n┌─── ${name} ───`);
      for (const r of results) {
        lines.push(`│ ${r.passed ? "✓" : "✗"} ${r.check}${r.passed ? "" : ` → ${r.reason}`}`);
      }
      lines.push(`│ SCORE: ${score}/100 ${score >= 90 ? "✓ PASS" : "✗ BELOW TARGET"}`);
      lines.push(`└───\n`);
      reports.push(lines.join("\n"));
    }

    // Input validation
    const issues = validateInputCompleteness(mba1123Context);
    const inputLines = ["\n┌─── INPUT VALIDATION (MBA1123) ───"];
    for (const i of issues) {
      inputLines.push(`│ ${i.severity === "ask" ? "⚠" : "△"} [${i.severity.toUpperCase()}] ${i.field}: ${i.message}`);
    }
    inputLines.push(`│ Total issues: ${issues.length} (${issues.filter(i => i.severity === "ask").length} ask, ${issues.filter(i => i.severity === "warn").length} warn)`);
    inputLines.push("└───\n");
    reports.push(inputLines.join("\n"));

    // Profile summary
    const profileLines = ["\n┌─── PROFILE COVERAGE ───"];
    for (const p of allProfiles()) {
      profileLines.push(`│ ${p.docType.padEnd(22)} ${p.sections.length} sections  ${p.validation.structural.length} struct  ${p.validation.quality.length} quality  ${p.generationPasses.length} passes`);
    }
    profileLines.push("└───");
    reports.push(profileLines.join("\n"));

    // This test always passes — it's for output visibility
    const output = reports.join("\n");
    expect(output).toContain("SCORE:");

    // Write to a file for the user to see
    writeFileSync("tests/unit/scoring-report.txt", output);
  });
});

describe("All profiles have validation coverage", () => {
  it("every profile has at least 3 structural checks and 2 quality checks", () => {
    for (const profile of allProfiles()) {
      expect(profile.validation.structural.length, `${profile.docType} structural checks`).toBeGreaterThanOrEqual(3);
      expect(profile.validation.quality.length, `${profile.docType} quality checks`).toBeGreaterThanOrEqual(2);
    }
  });

  it("every profile has at least 2 generation passes", () => {
    for (const profile of allProfiles()) {
      expect(profile.generationPasses.length, `${profile.docType} passes`).toBeGreaterThanOrEqual(2);
    }
  });

  it("every profile section has a non-empty prompt", () => {
    for (const profile of allProfiles()) {
      for (const section of profile.sections) {
        expect(section.prompt.length, `${profile.docType}.${section.id} prompt`).toBeGreaterThan(50);
      }
    }
  });
});
