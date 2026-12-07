import type { StandardProfile } from "../types";
import { hasKeysMatching, valuesMatching } from "./check-helpers";

export const cqiProfile: StandardProfile = {
  docType: "cqi",
  title: "Continuous Quality Improvement (CQI) Report",
  sections: [
    {
      id: "executive_summary",
      required: true,
      type: "prose",
      minFields: ["classMean", "passRate", "cqiPriorities"],
      prompt:
        "Write an executive summary including: class mean mark, pass rate, which CLOs were attained (at or above benchmark), which were not, achievement band distribution (Distinction/Credit/Pass/Fail counts and percentages), and 3-5 specific CQI priorities identified from the data. All figures must come from the student data provided — do not fabricate statistics.",
    },
    {
      id: "clo_plo_mapping",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "PLO", "Coverage (%)", "Interpretation"],
      minFields: ["clo1_id", "clo1_coverage"],
      prompt:
        "List each CLO with its mapped PLO, the percentage of assessments covering it, and an interpretation of the coverage adequacy (Adequate/Needs Review). Coverage percentages must be derived from the assessment mapping data.",
    },
    {
      id: "student_performance",
      required: true,
      type: "table",
      columns: ["Student ID", "Assessment 1", "Assessment 2", "Assessment 3", "Assessment 4", "Assessment 5", "Total", "Grade"],
      minFields: ["studentData"],
      prompt:
        "Create a student performance table using ONLY the student marks data explicitly provided.\n\nIf student marks are NOT available, insert a single-row placeholder at the top of the table:\n'[DATA REQUIRED] Student assessment marks are needed to complete this section. Please provide an Excel file with student scores per assessment component (one row per student, one column per assessment). Do NOT fabricate student names, IDs, marks, or attainment data under any circumstances.'\nLeave all data cells as [DATA REQUIRED].\n\nIf student data IS provided:\n- Use student ID numbers only — NEVER use student names.\n- One row per student; one column per assessment component plus Total and Grade.\n- Add a class average row at the bottom, clearly labelled 'Class Average'.\n- Grade must follow the institution's grading scheme; if unknown, use: A (80-100), B (70-79), C (60-69), D (50-59), F (<50) and mark [TO VERIFY].\n- Do NOT interpolate, estimate, or modify the provided marks in any way.",
    },
    {
      id: "clo_attainment",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Attainment Rate (%)", "Benchmark (%)", "Status"],
      minFields: ["clo1_attainment_rate", "clo1_benchmark", "clo1_status"],
      prompt:
        "Calculate CLO attainment rates from the student marks data. Use a 65% benchmark for each CLO attainment rate. Status is Attained if the attainment rate meets or exceeds the benchmark, Not Attained if below. If student data is absent, mark all attainment rates as [DATA REQUIRED]. Note: the 65% benchmark is [TO VERIFY] — confirm against the institution's current MQA programme standard before publishing.",
    },
    {
      id: "rubric_findings",
      required: true,
      type: "table",
      columns: ["Assessment", "Criterion", "Mean Score", "Attainment Rate (%)", "CQI Interpretation"],
      minFields: ["rubricFinding1_assessment"],
      prompt:
        "For each rubric criterion across all assessments, report the mean score, attainment rate (percentage of students at satisfactory or above), and a specific CQI interpretation explaining what the data reveals about student learning on that criterion.",
    },
    {
      id: "action_plan",
      required: true,
      type: "table",
      columns: ["Issue", "Evidence", "Planned Action", "Target", "Timeline"],
      minFields: ["action1_issue", "action1_evidence", "action1_action"],
      prompt:
        "Create a CQI action plan. For each issue: describe the specific problem, cite the specific evidence from the attainment or rubric data, state the planned action (specific, not generic), set a measurable target, and give a timeline. Actions must be specific and evidence-based — do not write generic advice like 'improve teaching quality'.",
    },
    {
      id: "cqi_statement",
      required: true,
      type: "prose",
      minFields: ["cqiStatementText"],
      prompt:
        "Write the overall CQI summary statement: a formal conclusion on course performance for this delivery cycle, acknowledging strengths and areas for improvement, and committing to specific actions from the action plan. This statement will be submitted as part of the programme QA record.",
    },
    {
      id: "measurement_notes",
      required: true,
      type: "prose",
      minFields: ["measurementNotesText"],
      prompt:
        "Document methodology notes and limitations: how CLO attainment was measured, any limitations in the data (e.g., incomplete submissions, cohort size caveats), and any assumptions made in the analysis. Be transparent about data gaps rather than omitting them.",
    },
  ],
  dataDependencies: {
    required: ["course", "clos"],
    optional: ["assessments", "mapping"],
    askUser: ["studentMarks"],
  },
  validation: {
    structural: [
      {
        id: "attainment_table_or_placeholder",
        check: "Attainment table filled or DATA REQUIRED placeholders used",
        // Matches: clo_attainment_0_Attainment Rate (%), clo1_attainment_rate, …
        rule: (d) => {
          // Pattern-based: check for attainment rate keys
          if (hasKeysMatching(d, /clo.*attainment.*(?:rate|Rate|%)/i)) {
            const vals = valuesMatching(
              d,
              /clo.*attainment.*(?:rate|Rate|%)/i,
            );
            return vals.some(
              (v) => v !== "" && v !== "undefined",
            );
          }
          return (
            Boolean(d["clo1_attainment_rate"]) ||
            String(d["clo1_attainment_rate"] ?? "").includes("DATA REQUIRED")
          );
        },
      },
      {
        id: "no_fabricated_names",
        check: "Student performance table uses IDs only, no student names",
        rule: (d) => {
          // Check all student-performance-related keys for full names
          const studentVals = valuesMatching(
            d,
            /student.*(?:performance|id|name)|student_performance/i,
          );
          const allStudentText = studentVals.join(" ") + String(d["studentData"] ?? "");
          return !allStudentText.match(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/);
        },
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) =>
          !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
      {
        id: "no_placeholder_text",
        check: "No placeholder or type-description text in output",
        rule: (d) =>
          !Object.values(d).some(
            (v) =>
              typeof v === "string" &&
              /^(string|paragraph|statement|name|\.\.\.|PLO#|undefined|null)$/i.test(
                String(v),
              ),
          ),
      },
      {
        id: "no_fabricated_data",
        check: "No fabricated student names or marks when data is missing",
        rule: (d) => {
          // If there's no real student data, check that placeholders are used
          const hasRealData = Boolean(
            d["student1_name"] ??
            hasKeysMatching(d, /student_performance_\d+_Student ID/i),
          );
          if (!hasRealData) {
            // Check student_performance section uses DATA REQUIRED markers
            const perfVals = valuesMatching(
              d,
              /student.*(?:performance|data)|studentPerformance/i,
            );
            const allPerfText = perfVals.join(" ") + String(d["studentPerformance"] ?? d["student_performance"] ?? "");
            if (
              allPerfText.length > 20 &&
              !allPerfText.includes("DATA REQUIRED") &&
              !allPerfText.includes("[")
            )
              return false;
          }
          return true;
        },
      },
    ],
    quality: [
      {
        id: "specific_action_plan",
        check: "Action plan has specific evidence-based actions",
        criteria:
          "Each action in the action plan must cite specific evidence (e.g., 'CLO3 attainment rate 48%, below 65% benchmark') and propose a specific targeted action (e.g., 'introduce weekly formative quizzes on topic X in Weeks 5-8'). Generic advice like 'improve teaching quality' or 'review curriculum' is not acceptable.",
      },
      {
        id: "benchmark_65_used",
        check: "CLO attainment uses 65% benchmark",
        criteria:
          "The CLO attainment table must reference the 65% benchmark for each CLO. Status (Attained/Not Attained) must be determined against this benchmark. The benchmark value is [TO VERIFY] — flag if a different institution-specific benchmark is applicable.",
      },
    ],
  },
  generationPasses: [
    {
      pass: 1,
      sections: ["executive_summary", "clo_plo_mapping", "student_performance"],
      contextFromPrevious: false,
    },
    {
      pass: 2,
      sections: ["clo_attainment", "rubric_findings"],
      contextFromPrevious: true,
    },
    {
      pass: 3,
      sections: ["action_plan", "cqi_statement", "measurement_notes"],
      contextFromPrevious: true,
    },
  ],
};
