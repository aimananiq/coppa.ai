import type { StandardProfile } from "../types";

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
    },
    {
      id: "synopsis",
      required: true,
      type: "prose",
      minFields: ["synopsis"],
      prompt:
        "Write a synopsis that reflects the CLOs and topics — not outcome language, but a description of what the course covers and its purpose.",
    },
    {
      id: "clos",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Mapped PLO", "Teaching Methods", "Assessment Methods"],
      minFields: ["clo1_id", "clo1_statement", "clo1_plo"],
      prompt:
        "List all CLOs with full outcome statements including Bloom taxonomy code and level, mapped PLO, teaching methods, and assessment methods. Each CLO must have one measurable action verb.",
    },
    {
      id: "clo_plo_matrix",
      required: true,
      type: "matrix",
      prompt: "Show CLO-PLO mapping as a matrix: CLO1→PLO1, CLO2→PLO2, etc.",
    },
    {
      id: "slt_distribution",
      required: true,
      type: "table",
      columns: ["Activity", "F2F Physical", "F2F Online", "Non-F2F Independent", "Total"],
      prompt:
        "Break down Student Learning Time by delivery mode: F2F Physical (Lecture/Tutorial/Practical/Other), F2F Online synchronous, Non-F2F independent. Totals must align with credits × 40 hours (within tolerance). If the input only has a total, distribute reasonably across modes and mark [ESTIMATED].",
    },
    {
      id: "compliance_findings",
      required: true,
      type: "table",
      columns: ["Section", "Issue", "Severity", "Recommended Fix"],
      prompt:
        "Review the Table 4 for compliance issues. For each finding: cite the specific section, describe the issue with evidence, assign severity (Critical/Major/Minor/Observation), and recommend a specific fix. Must have at least 3 findings — no document is perfect.",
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
        rule: (d) => Boolean(d["clo1_id"]),
      },
      {
        id: "has_slt",
        check: "SLT distribution present (not just total)",
        rule: (d) => Boolean(d["slt_f2f_physical"] || d["slt_lecture"]),
      },
      {
        id: "has_findings",
        check: "Compliance findings table is not empty",
        rule: (d) => Boolean(d["finding1_section"]),
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null"),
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
