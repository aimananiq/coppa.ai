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
        "Create a 14-week plan. For each week provide: topic, CLO covered, a SPECIFIC named teaching activity, student preparation task, and assessment milestone.\n\nThe activity name MUST be unique and descriptive — NEVER write 'Lecture', 'Tutorial', 'Class activity', or 'Group discussion' alone. Each activity entry must follow this format: '[Descriptive Name]: [Pedagogical method]. Students [specific action] using [specific resource/framework]. Expected deliverable: [concrete output].'\n\nExamples of acceptable activities:\n- 'Financial Statement Autopsy (Week 3): Case-based analysis. Students receive anonymised annual reports and diagnose financial health using five ratio categories. Expected deliverable: one-page diagnostic report.'\n- 'Time Value Calculator Lab (Week 6): Problem-based learning. Students solve three escalating TVM scenarios using spreadsheet models built from scratch. Expected deliverable: annotated spreadsheet with formula explanations.'\n- 'Capital Budget War Room (Week 7): Simulation. Teams compete to allocate a fixed budget across four projects using NPV and IRR calculations. Expected deliverable: investment brief defending the chosen portfolio.'\n\nPedagogical methods to use (match Bloom level): C1-C2 → structured exercises, guided reading, Socratic questioning; C3-C4 → case-based analysis, problem-based learning, flipped classroom; C5-C6 / A3+ → simulation, design sprint, structured debate, peer teaching.\n\nUse the academic references provided to ground activity design in published frameworks. Each activity must explicitly state the CLO it addresses.",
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
        "Write complete briefs for each assessment listed in the assessment summary (4-5 briefs). Each brief must contain:\n\n1. PURPOSE (2-3 sentences): Connect the assessment explicitly to the CLOs it measures and explain the authentic learning context.\n2. SUBMISSION REQUIREMENTS: word count or page limit, file format, referencing style (APA 7th / Harvard / IEEE as appropriate), submission platform.\n3. REQUIRED EVIDENCE: describe what the student MUST demonstrate — specific skills, analyses, arguments, or artefacts.\n4. ANALYTIC RUBRIC with 4-6 criteria. For each criterion, write 4 performance level descriptors (Excellent / Good / Satisfactory / Weak). Rules for descriptors:\n   - Each descriptor MUST be a full sentence describing OBSERVABLE student performance differences.\n   - Descriptors must escalate meaningfully: quantity, quality, independence, and sophistication must all differ across levels.\n   - NEVER use one-word labels (e.g., 'Excellent application') or copy the same sentence across levels.\n   - NEVER copy the same descriptor text across different criteria.\n\nExample for criterion 'Theory Application':\n  Excellent: 'Selects and integrates three or more relevant frameworks accurately, building a coherent argument with explicit, well-evidenced connections to course concepts and current literature.'\n  Good: 'Applies at least two relevant frameworks accurately; connections between frameworks and argument are present but occasionally underdeveloped.'\n  Satisfactory: 'Identifies an appropriate framework but application is surface-level, inconsistent, or relies on description rather than analysis.'\n  Weak: 'Applies frameworks inaccurately, selects an inappropriate framework, or offers only unsupported assertions without theoretical grounding.'\n\nEvery assessment in the summary must have a corresponding complete brief.",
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
      {
        id: "no_placeholder_text",
        check: "No placeholder or type-description text in output",
        rule: (d) => !Object.values(d).some((v) => typeof v === "string" && /^(string|paragraph|statement|name|\.\.\.|PLO#|undefined|null)$/i.test(String(v))),
      },
      {
        id: "activities_specific",
        check: "Weekly activities are specific, not generic",
        rule: (d) => {
          for (let w = 1; w <= 14; w++) {
            const act = String(d[`week${w}_activities`] ?? "");
            if (act && /^(lecture|tutorial|discussion|groupwork)[,.\s]*$/i.test(act)) return false;
          }
          return true;
        },
      },
      {
        id: "briefs_filled",
        check: "All assessment briefs are filled (not undefined)",
        rule: (d) => {
          for (let b = 1; b <= 4; b++) {
            const purpose = String(d[`brief${b}_purpose`] ?? "");
            if (purpose === "undefined" || purpose === "") return false;
          }
          return true;
        },
      },
      {
        id: "rubric_descriptors_distinct",
        check: "Rubric descriptors are distinct per criterion",
        rule: (d) => {
          let foundAny = false;
          for (let b = 1; b <= 4; b++) {
            for (let r = 1; r <= 3; r++) {
              const exc = String(d[`brief${b}_rubric${r}_excellent`] ?? "");
              const good = String(d[`brief${b}_rubric${r}_good`] ?? "");
              if (!exc && !good) continue; // skip unfilled rubric rows
              foundAny = true;
              if (exc && good && exc === good) return false;
              if ((exc && exc.length < 10) || (good && good.length < 10)) return false;
            }
          }
          return foundAny; // at least one rubric row must exist
        },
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
