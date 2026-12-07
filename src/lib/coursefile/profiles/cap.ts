import type { StandardProfile } from "../types";

export const capProfile: StandardProfile = {
  docType: "cap",
  title: "Course Assessment Plan (CAP)",
  sections: [
    {
      id: "assessment_strategy",
      required: true,
      type: "prose",
      minFields: ["strategyText"],
      prompt:
        "Write the overall assessment design philosophy for this course: how the mix of formative and summative assessments is designed to measure attainment of each CLO, the rationale for the weighting distribution, and how assessments collectively provide triangulated evidence of student learning.",
    },
    {
      id: "clo_assessment_mapping",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Assessment 1", "Assessment 2", "Assessment 3", "Assessment 4", "Assessment 5"],
      minFields: ["clo1_id", "clo1_assess1"],
      prompt:
        "Create a mapping table showing which assessments measure each CLO. Mark each cell with the marks or weight allocated from that assessment to that CLO, or leave blank if not applicable. Every CLO must be measured by at least one assessment.",
    },
    {
      id: "assessment_details",
      required: true,
      type: "table",
      columns: ["Assessment", "Criterion", "Excellent (4)", "Good (3)", "Satisfactory (2)", "Unsatisfactory (1)", "Weight"],
      minFields: ["assess1_criterion1", "assess1_level4_desc"],
      prompt:
        "For each assessment, list rubric criteria with 4-level descriptors and mark weight per criterion. Each level descriptor must be meaningfully distinct — do not repeat or paraphrase the same text across levels. Include marking scheme notes.",
    },
    {
      id: "moderation_notes",
      required: true,
      type: "prose",
      minFields: ["moderationText"],
      prompt:
        "Describe the moderation and feedback plan: how assessments will be moderated before submission (internal/external), how student feedback will be provided, the timeline for moderation activities, and the escalation process for disputed marks.",
    },
  ],
  dataDependencies: {
    required: ["course", "clos", "assessments"],
    optional: ["mapping"],
    askUser: [],
  },
  validation: {
    structural: [
      {
        id: "rubric_criteria_present",
        check: "Rubric criteria are present in assessment details",
        rule: (d) => Boolean(d["assess1_criterion1"]),
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
    ],
    quality: [
      {
        id: "distinct_rubric_descriptors",
        check: "Rubric criteria have distinct descriptors per level",
        criteria:
          "Each rubric criterion must have 4 meaningfully distinct level descriptors. Descriptors must not be copy-pasted or only superficially rephrased across levels (e.g., 'clearly demonstrates' vs 'demonstrates' vs 'partially demonstrates' vs 'does not demonstrate').",
      },
      {
        id: "all_clos_mapped",
        check: "All CLOs are mapped to at least one assessment",
        criteria:
          "Every CLO listed in the course must appear in the CLO-assessment mapping table with at least one assessment allocated to measure it.",
      },
    ],
  },
  generationPasses: [
    {
      pass: 1,
      sections: ["assessment_strategy", "clo_assessment_mapping"],
      contextFromPrevious: false,
    },
    {
      pass: 2,
      sections: ["assessment_details"],
      contextFromPrevious: true,
    },
    {
      pass: 3,
      sections: ["moderation_notes"],
      contextFromPrevious: true,
    },
  ],
};
