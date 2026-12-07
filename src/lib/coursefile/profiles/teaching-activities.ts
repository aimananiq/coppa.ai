import type { StandardProfile } from "../types";

export const teachingActivitiesProfile: StandardProfile = {
  docType: "teaching_activities",
  title: "Teaching Activities Proposal",
  sections: [
    {
      id: "proposal_overview",
      required: true,
      type: "prose",
      minFields: ["purposeText", "summaryText"],
      prompt:
        "Write the proposal overview covering: the purpose of the teaching activities proposal, a summary of the activity design approach, the design priorities (e.g., active learning, CLO alignment, authentic tasks), and expected benefits for student learning outcomes.",
    },
    {
      id: "rationale",
      required: true,
      type: "prose",
      minFields: ["rationaleText"],
      prompt:
        "Write the rationale section in two parts: (1) a narrative explaining how the proposed activities align with each CLO and why each activity type was chosen for that CLO; (2) a table summarising observations from reviewing the existing lesson plan, identifying gaps or improvement opportunities that informed the activity design.",
    },
    {
      id: "activity_framework",
      required: true,
      type: "prose",
      minFields: ["frameworkText"],
      prompt:
        "Describe the activity framework: explain the four-component structure used (e.g., engagement, instruction, practice, reflection), the standard class routine structure, and how the framework ensures consistent delivery quality across all 14 weeks.",
    },
    {
      id: "weekly_activities",
      required: true,
      type: "table",
      columns: ["Week/Topic/CLO", "Activity and Method", "Expected Evidence", "Suggested Tool"],
      minFields: ["week1_activity", "week14_activity"],
      prompt:
        "Create a 14-week activity plan. For each week: combine week number, topic, and CLO in the first column; provide a specifically named activity with method (e.g., 'Jigsaw reading: supply chain case — small groups', 'Think-Pair-Share on network topology diagram'); specify the expected evidence of learning; and suggest a tool or platform. Activities must be specifically named, not generic labels like 'Lecture' or 'Discussion'.",
    },
    {
      id: "assessment_alignment",
      required: true,
      type: "table",
      columns: ["Assessment", "Preparatory Activities", "Weeks", "Skills Developed"],
      minFields: ["assess1_name", "assess1_activities"],
      prompt:
        "For each assessment, describe which weekly activities directly prepare students for it, the weeks in which preparation occurs, and the specific skills or competencies those activities develop that are measured in the assessment.",
    },
    {
      id: "implementation_plan",
      required: true,
      type: "prose",
      minFields: ["implementationText"],
      prompt:
        "Describe the implementation plan: the standard class routine (e.g., 10-min review, 60-min main activity, 20-min reflection), operational requirements (room setup, technology, materials), contingency planning for absent students or technology failures, and lecturer facilitation notes.",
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
        id: "all_14_weekly_activities",
        check: "All 14 weekly activities present",
        rule: (d) => Boolean(d["week1_activity"] && d["week14_activity"]),
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
    ],
    quality: [
      {
        id: "specific_activity_names",
        check: "Each week has a specifically named activity",
        criteria:
          "Every weekly activity must be specifically named (e.g., 'Jigsaw reading: X', 'Role-play: Y', 'Problem-based lab: Z'). Generic labels like 'Lecture', 'Tutorial', or 'Class activity' are not acceptable.",
      },
      {
        id: "evidence_specified",
        check: "Expected evidence of learning specified for each week",
        criteria:
          "Each week's Expected Evidence column must describe what observable or tangible evidence of learning the activity produces (e.g., 'completed case analysis worksheet', 'recorded group presentation', 'annotated diagram').",
      },
      {
        id: "clo_alignment_explicit",
        check: "CLO alignment is explicit for each weekly activity",
        criteria:
          "Each week must reference the specific CLO(s) the activity addresses. The CLO reference must appear in the Week/Topic/CLO column and be consistent with the CLO-activity rationale in the rationale section.",
      },
    ],
  },
  generationPasses: [
    {
      pass: 1,
      sections: ["proposal_overview", "rationale"],
      contextFromPrevious: false,
    },
    {
      pass: 2,
      sections: ["activity_framework", "weekly_activities"],
      contextFromPrevious: true,
    },
    {
      pass: 3,
      sections: ["assessment_alignment", "implementation_plan"],
      contextFromPrevious: true,
    },
  ],
};
