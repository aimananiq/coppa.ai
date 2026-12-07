import type { StandardProfile } from "../types";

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
        "Create a weighted-mark matrix showing how many marks each assessment allocates to each CLO. This must be a real numerical matrix, not 'undefined'. Calculate from the item-level mappings.",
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
        "Map each individual assessment item (question, criterion, rubric row) to its primary CLO, PLO, topic, and mark allocation. This must be item-level (e.g., A1-Q1, A1-Q2), not just 'A1 maps CLO1'. Formulate item marks from total if not stated explicitly.",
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
        rule: (d) => Boolean(d["matrix_a1_clo1"] || d["weightedMarkMatrix"]),
      },
      {
        id: "has_item_mapping",
        check: "Item-level mapping has individual marks",
        rule: (d) => Boolean(d["a1_q1_clo"] || d["itemMapping"]),
      },
      {
        id: "weights_sum",
        check: "Assessment weights sum to 100%",
        rule: (d) => {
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
