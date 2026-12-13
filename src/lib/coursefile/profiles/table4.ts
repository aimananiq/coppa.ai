import type { StandardProfile } from "../types";
import { hasKeysMatching } from "./check-helpers";

export const table4Profile: StandardProfile = {
  docType: "table4",
  title: "Table 4: Summary of Course Information — Improvement",
  sections: [
    {
      id: "course_info",
      required: true,
      type: "table",
      columns: ["Field", "Value"],
      minFields: ["courseName", "courseCode", "classification", "creditValue", "prerequisite"],
      prompt:
        "Extract course name, code, classification, credits, prerequisite into a key-value table.",
      outputColumns: [
        { key: "field", label: "Field" },
        { key: "value", label: "Value" },
      ],
      outputExample: [
        { field: "Course Name", value: "Organisational Behaviour" },
        { field: "Course Code", value: "MBA1113" },
        { field: "Credit Value", value: "3" },
      ],
    },
    {
      id: "synopsis",
      required: true,
      type: "prose",
      minFields: ["synopsis"],
      prompt:
        "Write a synopsis that reflects the CLOs and topics — not outcome language, but a description of what the course covers and its purpose.",
      outputKey: "synopsis",
      outputExample:
        "This course provides a comprehensive examination of human behaviour within organisational settings...",
    },
    {
      id: "clos",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Mapped PLO", "Teaching Methods", "Assessment Methods"],
      minFields: ["clo1_id", "clo1_statement", "clo1_plo"],
      prompt:
        "List all CLOs with full outcome statements including Bloom taxonomy code and level, mapped PLO, teaching methods, and assessment methods. Each CLO must have one measurable action verb.",
      outputColumns: [
        { key: "id", label: "CLO" },
        { key: "statement", label: "Outcome Statement" },
        { key: "bloomCode", label: "Bloom Code" },
        { key: "bloomDomain", label: "Domain" },
        { key: "plo", label: "Mapped PLO" },
        { key: "teaching", label: "Teaching Methods" },
        { key: "assessment", label: "Assessment Methods" },
      ],
      outputExample: [
        { id: "CLO1", statement: "Apply organisational behaviour theories to workplace challenges", bloomCode: "C3", bloomDomain: "Cognitive", plo: "PLO1", teaching: "Lecture, Case discussion", assessment: "Assignment, Presentation" },
      ],
    },
    {
      id: "clo_plo_matrix",
      required: true,
      type: "matrix",
      prompt: "Show CLO-PLO mapping as a matrix: CLO1→PLO1, CLO2→PLO2, etc.",
      outputColumns: [
        { key: "clo", label: "CLO" },
        { key: "plo1", label: "PLO1" },
        { key: "plo2", label: "PLO2" },
        { key: "plo3", label: "PLO3" },
        { key: "plo4", label: "PLO4" },
        { key: "plo5", label: "PLO5" },
      ],
      outputExample: [
        { clo: "CLO1", plo1: "✓", plo2: "", plo3: "", plo4: "", plo5: "" },
        { clo: "CLO2", plo1: "", plo2: "✓", plo3: "", plo4: "", plo5: "" },
      ],
    },
    {
      id: "slt_distribution",
      required: true,
      type: "table",
      columns: ["Activity", "F2F Physical", "F2F Online", "Non-F2F Independent", "Total"],
      prompt:
        "Break down Student Learning Time (SLT) across all delivery modes.\n\nIf the original Table 4 provides L/T/P/O columns (Lecture / Tutorial / Practical / Other), preserve those EXACT values and use them as the row breakdown. Do NOT overwrite source values.\n\nStructure the table with these rows and columns:\n- Rows: Lecture, Tutorial, Practical, Other F2F Physical, F2F Online Synchronous, Non-F2F Independent (self-directed study, assignments, revision)\n- Columns: Hours per session × Sessions = Subtotal; then aggregate into three categories: A (F2F Physical), B (F2F Online + Independent), C (Practical)\n\nAfter the table:\n1. State the expected total: credits × 40 hours (e.g., 3 credits = 120 hours).\n2. State the calculated total from the table.\n3. If variance exists: 'Variance: [actual] − [expected] = [±X hours] ([±Y%])'. Flag variances above ±5% as [TO VERIFY].\n4. Show the percentage split across categories A, B, and C.\n\nIf the input provides only a total SLT figure without mode breakdown, distribute reasonably (typical split: ~40% Lecture, ~15% Tutorial, ~45% Independent) and mark every distributed value [ESTIMATED]. Do not present estimates as verified data.",
      outputColumns: [
        { key: "week", label: "Week" },
        { key: "topic", label: "Topic" },
        { key: "lecture", label: "L" },
        { key: "tutorial", label: "T" },
        { key: "practical", label: "P" },
        { key: "other", label: "O" },
        { key: "online", label: "Online" },
        { key: "independent", label: "Independent" },
        { key: "total", label: "Total" },
      ],
      outputExample: [
        { week: 1, topic: "Introduction to OB", lecture: 2, tutorial: 1, practical: 0, other: 0, online: 1, independent: 4, total: 8 },
        { week: 2, topic: "Personality and Values", lecture: 2, tutorial: 1, practical: 0, other: 0, online: 1, independent: 4, total: 8 },
      ],
    },
    {
      id: "compliance_findings",
      required: true,
      type: "table",
      columns: ["Section", "Issue", "Severity", "Recommended Fix"],
      prompt:
        "Review the Table 4 systematically for compliance issues. You MUST produce a minimum of 3 findings — no document is perfect.\n\nCheck each of the following areas in order and produce a finding for every issue identified:\n1. CLO verb appropriateness: Does each CLO verb match its stated Bloom level? (e.g., a C4 CLO using 'Understand' is a mismatch — flag it with the CLO code and the offending verb.)\n2. CLO-topic alignment: Does the weekly topic in the lesson plan connect meaningfully to its mapped CLO? Flag any week where the topic appears unrelated to the CLO.\n3. SLT variance: Does the SLT total equal credits × 40 hours? Quote the actual total, the expected total, and the variance.\n4. Assessment-CLO coverage: Is every CLO measured by at least one assessment? Is any CLO over- or under-assessed relative to its importance? Quote the weighted mark percentage per CLO.\n5. Reference quality and recency: Are references predominantly within the last 10 years? Are there Q1/Q2 journals or reputable textbooks? Flag if references are absent or all older than 10 years.\n6. CLO-PLO mapping completeness: Is every CLO mapped to a PLO? Is any PLO not covered at all?\n7. Internal consistency: Do the CLO statements in Section 7 (Course Outcomes) match exactly with those used in Section 8 (Assessment Matrix)? Flag any discrepancy with quoted text from both sections.\n\nFor each finding provide:\n- Section: the exact section number or name from the Table 4\n- Issue: a specific description with an evidence quote from the document\n- Severity: Critical (blocks accreditation) / Major (significant gap, must fix before submission) / Minor (improvement needed) / Observation (best practice recommendation)\n- Recommended Fix: a specific, actionable instruction — not generic advice like 'improve CLO writing'",
      outputColumns: [
        { key: "section", label: "Section" },
        { key: "issue", label: "Issue" },
        { key: "severity", label: "Severity" },
        { key: "fix", label: "Recommended Fix" },
      ],
      outputExample: [
        { section: "Section 7 — CLOs", issue: "CLO3 uses 'Understand' (C2) but is mapped to PLO4 which requires higher-order thinking", severity: "Major", fix: "Revise CLO3 verb to 'Analyse' (C4) to align with PLO4 requirements" },
      ],
    },
  ],
  dataDependencies: {
    required: ["course", "clos"],
    optional: ["topics", "assessments", "slt", "mapping"],
    askUser: [],
  },
  validation: {
    structural: [
      {
        id: "has_clos",
        check: "At least 1 CLO present",
        // Matches: clos_0_CLO, clo1_id, clo1_statement, clos_0_statement, …
        rule: (d) =>
          hasKeysMatching(d, /clo[s_].*(?:CLO|_id|statement)/i) ||
          Boolean(d["clo1_id"]),
      },
      {
        id: "has_slt",
        check: "SLT distribution present (not just total)",
        // Matches: slt_distribution_0_Activity, slt_f2f_physical, slt_lecture, …
        rule: (d) =>
          hasKeysMatching(
            d,
            /slt.*(?:physical|lecture|f2f|online|independent|activity)/i,
          ) ||
          Boolean(d["slt_f2f_physical"] || d["slt_lecture"]),
      },
      {
        id: "has_findings",
        check: "Compliance findings table is not empty",
        // Matches: compliance_findings_0_Section, finding1_section, …
        rule: (d) =>
          hasKeysMatching(
            d,
            /(?:finding|compliance_finding).*(?:section|issue|severity)/i,
          ) ||
          Boolean(d["finding1_section"]),
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
      {
        id: "no_placeholder_text",
        check: "No placeholder or type-description text in output",
        rule: (d) => !Object.values(d).some((v) => typeof v === "string" && /^(string|paragraph|statement|name|\.\.\.|PLO#|undefined|null)$/i.test(String(v))),
      },
    ],
    quality: [
      {
        id: "slt_breakdown",
        check: "SLT has delivery mode breakdown",
        criteria:
          "SLT section must show hours per delivery mode (F2F Physical, Online, Independent), not just a total number.",
      },
      {
        id: "findings_depth",
        check: "Compliance findings have severity and specific fix",
        criteria:
          "Each finding must have a severity level and a specific actionable recommendation, not generic advice.",
      },
      {
        id: "clo_verbs",
        check: "CLO statements use measurable action verbs",
        criteria:
          "Each CLO must start with one specific measurable action verb (e.g., Apply, Analyse, Evaluate), not vague verbs (Understand, Know, Learn).",
      },
    ],
  },
  generationPasses: [
    {
      pass: 1,
      sections: ["course_info", "synopsis", "clos", "clo_plo_matrix"],
      contextFromPrevious: false,
    },
    {
      pass: 2,
      sections: ["slt_distribution", "compliance_findings"],
      contextFromPrevious: true,
    },
  ],
};
