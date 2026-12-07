import type { StandardProfile } from "../types";

export const lessonPlanProfile: StandardProfile = {
  docType: "lesson_plan",
  title: "Lesson Plan",
  sections: [
    {
      id: "course_info",
      required: true,
      type: "table",
      columns: ["Field", "Value"],
      minFields: ["courseCode", "courseTitle", "credits", "prerequisite"],
      prompt:
        "Extract course code, title, credits, and prerequisite into a key-value table.",
    },
    {
      id: "synopsis",
      required: true,
      type: "prose",
      minFields: ["synopsis"],
      prompt:
        "Write the course synopsis describing what the course covers, its purpose, and relevance to the programme.",
    },
    {
      id: "clo_mapping",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "PLO", "Teaching Methods", "Assessment Methods"],
      minFields: ["clo1_id", "clo1_statement", "clo1_plo"],
      prompt:
        "List all CLOs with full outcome statements, mapped PLO, teaching methods, and assessment methods used to measure each CLO.",
    },
    {
      id: "weekly_plan",
      required: true,
      type: "table",
      columns: ["Week", "Topic", "CLO", "Activities", "Student Prep", "Assessment Milestone"],
      minFields: ["week1_topic", "week14_topic"],
      prompt:
        "Create a 14-week plan. For each week: topic, CLO covered, specific named activities (e.g., 'Case study: supply chain disruption', 'Peer critique session', 'Lab: network packet analysis'), student preparation tasks, and assessment milestones. Activities must be specific named activities, not generic labels like 'Lecture, tutorials'.",
    },
    {
      id: "assessment_summary",
      required: true,
      type: "table",
      columns: ["Assessment", "Weight (%)", "Timing", "CLOs Measured", "Mode"],
      minFields: ["assess1_name", "assess1_weight"],
      prompt:
        "List 4-5 assessments with weights (summing to 100%), timing (week number or exam period), CLOs measured, and delivery mode (individual/group/online/invigilated).",
    },
    {
      id: "assessment_briefs",
      required: true,
      type: "table",
      columns: ["Assessment", "Purpose", "Requirements", "Evidence", "Rubric"],
      minFields: ["brief1_assessment", "brief1_purpose"],
      prompt:
        "Write complete briefs for each assessment (4-5 briefs). Each brief must include: purpose, task requirements, evidence of learning, and a rubric with 4 criteria each scored across 4 levels (Excellent/Good/Satisfactory/Unsatisfactory or equivalent). Each level descriptor must be distinct — do not repeat the same text across levels.",
    },
  ],
  dataDependencies: {
    required: ["course", "clos"],
    optional: ["topics", "assessments"],
    askUser: [],
  },
  validation: {
    structural: [
      {
        id: "all_14_weeks",
        check: "All 14 weeks present in weekly plan",
        rule: (d) => Boolean(d["week1_topic"] && d["week14_topic"]),
      },
      {
        id: "weights_sum_100",
        check: "Assessment weights sum to 100%",
        rule: (d) => {
          const weights = [
            d["assess1_weight"],
            d["assess2_weight"],
            d["assess3_weight"],
            d["assess4_weight"],
            d["assess5_weight"],
          ].map((w) => parseFloat(String(w ?? "0")));
          return Math.abs(weights.reduce((a, b) => a + b, 0) - 100) <= 1;
        },
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
      {
        id: "at_least_one_brief",
        check: "At least 1 assessment brief filled",
        rule: (d) => Boolean(d["brief1_assessment"] && d["brief1_purpose"]),
      },
    ],
    quality: [
      {
        id: "specific_activities",
        check: "Weekly activities are specifically named, not generic",
        criteria:
          "Each week's Activities column must contain specifically named activities (e.g., 'Case study: X', 'Debate on Y', 'Lab: Z'), not generic labels like 'Lecture, tutorials' or 'Class activity'.",
      },
      {
        id: "rubric_distinct_descriptors",
        check: "Rubric levels have distinct descriptors per criterion",
        criteria:
          "Each rubric criterion must have 4 distinct level descriptors — text must differ meaningfully across Excellent/Good/Satisfactory/Unsatisfactory levels. Descriptors must not repeat across levels.",
      },
      {
        id: "all_briefs_filled",
        check: "All assessment briefs are complete",
        criteria:
          "Every assessment listed in the summary must have a corresponding complete brief with purpose, requirements, evidence, and rubric.",
      },
    ],
  },
  generationPasses: [
    {
      pass: 1,
      sections: ["course_info", "synopsis", "clo_mapping", "weekly_plan"],
      contextFromPrevious: false,
    },
    {
      pass: 2,
      sections: ["assessment_summary"],
      contextFromPrevious: true,
    },
    {
      pass: 3,
      sections: ["assessment_briefs"],
      contextFromPrevious: true,
    },
  ],
};
