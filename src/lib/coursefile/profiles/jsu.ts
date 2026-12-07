import type { StandardProfile } from "../types";
import { hasKeysMatching, valuesMatching } from "./check-helpers";

export const jsuProfile: StandardProfile = {
  docType: "jsu",
  title: "JSU and CLO-PLO Analysis",
  sections: [
    {
      id: "executive_summary",
      required: true,
      type: "prose",
      minFields: ["totalMarks", "cloCount", "mappedItems", "weeksReviewed"],
      prompt:
        "Write an executive summary with specific metrics: total course marks, CLO count, number of mapped assessment items, weeks reviewed, CLO mark distribution, and 3-5 specific key findings. Include the per-CLO mark allocation showing which CLO has strongest and weakest emphasis.",
    },
    {
      id: "clo_plo_mapping",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Bloom/MQF", "PLO", "Lesson-Plan Coverage"],
      prompt:
        "List CLOs with Bloom taxonomy code and MQF domain, mapped PLO, and specific lesson-plan week coverage. Include an interpretation paragraph explaining the mapping progression.",
    },
    {
      id: "assessment_framework",
      required: true,
      type: "table",
      columns: ["Code", "Component", "Course Weight", "Raw Basis", "Items", "Allocation"],
      prompt:
        "List each assessment component with its code (A1, A2, etc.), name, weight, raw mark basis, number of items, and mark allocation per item (stated or formulated).",
    },
    {
      id: "weighted_mark_matrix",
      required: true,
      type: "matrix",
      columns: ["Assessment", "CLO1 Marks", "CLO2 Marks", "CLO3 Marks", "CLO4 Marks", "Total"],
      prompt:
        "Create a numerical weighted-mark matrix. Each cell shows the EXACT marks from that assessment component that are allocated to that CLO.\n\nCalculation method: for each assessment component (A1, A2, …), use the item-level mapping to determine how many raw marks are assigned to each CLO, then scale by that component's course weight to yield weighted marks.\n\nExample: A1 carries 30% of the course (raw basis 50 marks). Items 1-3 worth 4 marks each map to CLO1 (12 raw marks); items 4-5 worth 4 marks each map to CLO2 (8 raw marks). After scaling, A1 contributes 30×12/50 = 7.2 weighted marks to CLO1 and 30×8/50 = 4.8 weighted marks to CLO2.\n\nAll cells must contain numbers. ROW totals must match the component's course weight (tolerance ±0.1). COLUMN totals show the total weighted emphasis on each CLO across all assessments; include the per-CLO percentage share. If the Table 4 does not specify item marks, formulate reasonable allocations from the total marks and CLO mapping — standard JSU practice.",
    },
    {
      id: "coverage_analysis",
      required: true,
      type: "prose",
      prompt:
        "Analyse CLO coverage: per-CLO raw marks mapped, weighted marks, percentage share, and interpretation (Strong/Adequate/Light emphasis). Include a CQI implication paragraph recommending mark redistribution if any CLO is below the equal-share reference line.",
    },
    {
      id: "item_level_mapping",
      required: true,
      type: "table",
      columns: ["Item", "Question/Criterion", "Topic", "Primary CLO", "PLO", "Raw Marks", "Weighted Marks"],
      prompt:
        "Map EVERY individual assessment item to its CLO. This must be item-level — a single row per question or criterion — NEVER a single row per assessment component.\n\nItem code format:\n- Assignments / coursework: A1-C1, A1-C2 … (C = rubric criterion)\n- Exams / tests: A3-Q1, A3-Q2 … (Q = question)\n- Quizzes: A2-Q1, A2-Q2 …\n\nFor each item provide:\n- Item code (e.g., A1-C1)\n- Description: a noun phrase naming the criterion or question (e.g., 'Problem identification and scoping', 'Compare leadership styles using contingency theory')\n- Topic coverage: the week topic or subtopic this item addresses\n- Primary CLO (e.g., CLO2)\n- PLO (e.g., PLO3)\n- Raw marks: the marks for this item on its native scale\n- Weighted marks: raw marks scaled to the component's course weight\n\nIf the Table 4 / assessment brief does NOT list individual items, FORMULATE them from the assessment description and CLO mapping — this is standard JSU practice. When formulating, distribute marks proportionally across CLOs covered. Mark formulated items with an asterisk (*) in the Item column.\n\nRow count must match or exceed the number of rubric criteria plus exam questions declared in the assessment framework section.",
    },
    {
      id: "conclusion",
      required: true,
      type: "prose",
      minFields: ["conclusionText", "sourceDocuments"],
      prompt:
        "Summarise specific findings and recommendations. List source documents. Include a formal judgement on assessment suitability.",
    },
  ],
  dataDependencies: {
    required: ["course", "clos", "assessments"],
    optional: ["topics", "mapping"],
    askUser: [],
  },
  validation: {
    structural: [
      {
        id: "has_matrix",
        check: "Weighted-mark matrix is present",
        // Matches: weighted_mark_matrix_0_Assessment, matrix_a1_clo1, weightedMarkMatrix, …
        rule: (d) =>
          hasKeysMatching(d, /weighted.*mark|matrix.*(?:clo|assess)/i) ||
          Boolean(d["matrix_a1_clo1"] || d["weightedMarkMatrix"]),
      },
      {
        id: "has_item_mapping",
        check: "Item-level mapping has individual marks",
        // Matches: item_level_mapping_0_Item, a1_q1_clo, itemMapping, …
        rule: (d) =>
          hasKeysMatching(d, /item.*(?:mapping|level|_\d)|a\d+[_-](?:q|c)\d+/i) ||
          Boolean(d["a1_q1_clo"] || d["itemMapping"]),
      },
      {
        id: "weights_sum",
        check: "Assessment weights sum to 100%",
        rule: (d) => {
          // Try pattern-based keys first: assessment_framework_0_Course Weight, assess1_weight, …
          const patternWeights = valuesMatching(
            d,
            /(?:assess.*_weight|assessment.*(?:weight|course.?weight))/i,
          )
            .map((v) => parseFloat(v.replace("%", "")))
            .filter((n) => !isNaN(n));

          if (patternWeights.length >= 2) {
            return Math.abs(patternWeights.reduce((a, b) => a + b, 0) - 100) <= 2;
          }

          // Fall back to legacy keys
          const weights = [
            d["assess1_weight"],
            d["assess2_weight"],
            d["assess3_weight"],
            d["assess4_weight"],
          ].map((w) => parseFloat(String(w ?? "0")));
          return Math.abs(weights.reduce((a, b) => a + b, 0) - 100) <= 1;
        },
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values",
        rule: (d) => !Object.values(d).some((v) => v === "undefined"),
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
        id: "matrix_has_numbers",
        check: "Weighted-mark matrix contains numerical values",
        rule: (d) => {
          // Check pattern-based matrix keys: weighted_mark_matrix_0_CLO1 Marks, matrix_a1_clo1, …
          const matrixVals = valuesMatching(
            d,
            /weighted.*mark|matrix.*(?:clo|marks?)|_clo\d+\s*marks?/i,
          );
          if (matrixVals.length > 0) {
            return matrixVals.some((v) => /\d/.test(v));
          }

          // Legacy check
          const matrixVal = String(
            d["weightedMarkMatrix"] ?? d["matrix_a1_clo1"] ?? "",
          );
          if (matrixVal === "undefined" || matrixVal === "") return false;
          const matrixFields = Object.entries(d).filter(([k]) =>
            k.startsWith("matrix_"),
          );
          if (matrixFields.length > 0)
            return matrixFields.some(([, v]) => !isNaN(Number(v)));
          return matrixVal.length > 10;
        },
      },
      {
        id: "item_mapping_has_marks",
        check: "Item-level mapping includes mark allocations",
        rule: (d) => {
          // Check pattern-based keys: item_level_mapping_0_Raw Marks, item_level_mapping_0_Weighted Marks, …
          const mappingVals = valuesMatching(
            d,
            /item.*(?:mapping|level).*(?:raw|mark|weight)|a\d+[_-](?:q|c)\d+.*marks?/i,
          );
          if (mappingVals.some((v) => /\d/.test(v))) return true;

          // Also check if any item_level_mapping row contains marks
          const allItemVals = valuesMatching(d, /item.*_\d+_(?:raw|weighted)/i);
          if (allItemVals.some((v) => /\d/.test(v))) return true;

          // Legacy check
          const mapping = String(
            d["a1_mapping"] ?? d["itemMapping"] ?? d["a1_q1_marks"] ?? "",
          );
          return (
            /\d+\s*(marks?|raw|weighted)/i.test(mapping) ||
            Object.keys(d).some((k) => /^a\d+_q\d+_marks$/.test(k))
          );
        },
      },
      {
        id: "coverage_has_percentages",
        check: "Coverage analysis includes percentage calculations",
        rule: (d) => {
          // Pattern-based: coverage_analysis (prose), executive_summary_total_course_marks, …
          const coverageVals = valuesMatching(
            d,
            /coverage|clo.*(?:percent|share|emphasis)/i,
          );
          if (coverageVals.some((v) => /\d+(\.\d+)?%/.test(v))) return true;

          // Legacy
          const coverage = String(d["coverageAnalysis"] ?? "");
          return /\d+(\.\d+)?%/.test(coverage);
        },
      },
    ],
    quality: [
      {
        id: "exec_metrics",
        check: "Executive summary has specific metrics",
        criteria:
          "Must include total marks, CLO count, mapped items count, and per-CLO mark distribution with percentages.",
      },
      {
        id: "matrix_real",
        check: "Weighted-mark matrix has real numbers",
        criteria:
          "Matrix cells must contain numerical mark values, not 'undefined' or empty. Row totals must match assessment weights.",
      },
      {
        id: "item_depth",
        check: "Item-level mapping has individual questions",
        criteria:
          "Each assessment must be broken into individual items (A1-Q1, A1-Q2...) with per-item CLO, PLO, and mark allocation.",
      },
      {
        id: "coverage_percentages",
        check: "Coverage analysis has mark counts, percentages, and interpretation",
        criteria:
          "Must show per-CLO weighted marks, percentage share, and interpretive labels (Strong/Adequate/Light). Must reference the equal-share line.",
      },
    ],
  },
  generationPasses: [
    {
      pass: 1,
      sections: ["executive_summary", "clo_plo_mapping", "assessment_framework"],
      contextFromPrevious: false,
    },
    {
      pass: 2,
      sections: ["weighted_mark_matrix", "coverage_analysis"],
      contextFromPrevious: true,
    },
    {
      pass: 3,
      sections: ["item_level_mapping", "conclusion"],
      contextFromPrevious: true,
    },
  ],
};
