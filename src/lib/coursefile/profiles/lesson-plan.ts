import type { StandardProfile } from "../types";
import { hasKeysMatching, valuesMatching, countKeysMatching } from "./check-helpers";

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
      outputColumns: [
        { key: "field", label: "Field" },
        { key: "value", label: "Value" },
      ],
      outputExample: [
        { field: "Course Code", value: "MBA1113" },
        { field: "Course Title", value: "Organisational Behaviour" },
        { field: "Credits", value: "3" },
      ],
    },
    {
      id: "synopsis",
      required: true,
      type: "prose",
      minFields: ["synopsis"],
      prompt:
        "Write the course synopsis describing what the course covers, its purpose, and relevance to the programme.",
      outputKey: "synopsis",
      outputExample: "This course provides a comprehensive examination of human behaviour within organisational settings...",
    },
    {
      id: "clo_mapping",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "PLO", "Teaching Methods", "Assessment Methods"],
      minFields: ["clo1_id", "clo1_statement", "clo1_plo"],
      prompt:
        "List all CLOs with full outcome statements, mapped PLO, teaching methods, and assessment methods used to measure each CLO.",
      outputColumns: [
        { key: "id", label: "CLO" },
        { key: "statement", label: "Outcome Statement" },
        { key: "plo", label: "PLO" },
        { key: "teaching", label: "Teaching Methods" },
        { key: "assessment", label: "Assessment Methods" },
      ],
      outputExample: [
        { id: "CLO1", statement: "Apply organisational behaviour theories to workplace challenges", plo: "PLO1", teaching: "Lecture, Case discussion", assessment: "Assignment" },
      ],
    },
    {
      id: "weekly_plan",
      required: true,
      type: "table",
      columns: ["Week", "Topic", "CLO", "Activities", "Student Prep", "Assessment Milestone"],
      minFields: ["week1_topic", "week14_topic"],
      prompt:
        "Create a 14-week plan. For each week provide: topic, CLO covered, a SPECIFIC named teaching activity, student preparation task, and assessment milestone.\n\nThe activity name MUST be unique and descriptive — NEVER write 'Lecture', 'Tutorial', 'Class activity', or 'Group discussion' alone. Each activity entry must follow this format: '[Descriptive Name]: [Pedagogical method]. Students [specific action] using [specific resource/framework]. Expected deliverable: [concrete output].'\n\nExamples of acceptable activities:\n- 'Financial Statement Autopsy (Week 3): Case-based analysis. Students receive anonymised annual reports and diagnose financial health using five ratio categories. Expected deliverable: one-page diagnostic report.'\n- 'Time Value Calculator Lab (Week 6): Problem-based learning. Students solve three escalating TVM scenarios using spreadsheet models built from scratch. Expected deliverable: annotated spreadsheet with formula explanations.'\n- 'Capital Budget War Room (Week 7): Simulation. Teams compete to allocate a fixed budget across four projects using NPV and IRR calculations. Expected deliverable: investment brief defending the chosen portfolio.'\n\nPedagogical methods to use (match Bloom level): C1-C2 → structured exercises, guided reading, Socratic questioning; C3-C4 → case-based analysis, problem-based learning, flipped classroom; C5-C6 / A3+ → simulation, design sprint, structured debate, peer teaching.\n\nUse the academic references provided to ground activity design in published frameworks. Each activity must explicitly state the CLO it addresses.",
      outputColumns: [
        { key: "week", label: "Week" },
        { key: "topic", label: "Topic" },
        { key: "subtopics", label: "Subtopics" },
        { key: "clo", label: "CLO" },
        { key: "teaching_activity", label: "Teaching & Learning Activity" },
        { key: "student_preparation", label: "Student Preparation" },
        { key: "assessment_milestone", label: "Assessment Milestone" },
      ],
      outputExample: [
        { week: 1, topic: "Introduction to OB", subtopics: "History, scope, relevance", clo: "CLO1", teaching_activity: "Interactive lecture and guided discussion", student_preparation: "Read Chapter 1", assessment_milestone: "Assessment briefing" },
      ],
    },
    {
      id: "assessment_summary",
      required: true,
      type: "table",
      columns: ["Assessment", "Weight (%)", "Timing", "CLOs Measured", "Mode"],
      minFields: ["assess1_name", "assess1_weight"],
      prompt:
        "List 4-5 assessments with weights (summing to 100%), timing (week number or exam period), CLOs measured, and delivery mode (individual/group/online/invigilated).",
      outputColumns: [
        { key: "name", label: "Assessment" },
        { key: "weight", label: "Weight (%)" },
        { key: "timing", label: "Timing" },
        { key: "clos", label: "CLOs Measured" },
        { key: "mode", label: "Mode" },
      ],
      outputExample: [
        { name: "Assignment", weight: 20, timing: "Week 5", clos: "CLO1, CLO2", mode: "Individual" },
        { name: "Final Exam", weight: 40, timing: "Week 15", clos: "CLO1, CLO2, CLO3, CLO4", mode: "Invigilated" },
      ],
    },
    {
      id: "assessment_briefs",
      required: true,
      type: "table",
      columns: ["Assessment", "Purpose", "Requirements", "Evidence", "Rubric"],
      minFields: ["brief1_assessment", "brief1_purpose"],
      prompt:
        "Write complete briefs for each assessment listed in the assessment summary (4-5 briefs). Each brief must contain:\n\n1. PURPOSE (2-3 sentences): Connect the assessment explicitly to the CLOs it measures and explain the authentic learning context.\n2. SUBMISSION REQUIREMENTS: word count or page limit, file format, referencing style (APA 7th / Harvard / IEEE as appropriate), submission platform.\n3. REQUIRED EVIDENCE: describe what the student MUST demonstrate — specific skills, analyses, arguments, or artefacts.\n4. ANALYTIC RUBRIC with 4-6 criteria. For each criterion, write 4 performance level descriptors (Excellent / Good / Satisfactory / Weak). Rules for descriptors:\n   - Each descriptor MUST be a full sentence describing OBSERVABLE student performance differences.\n   - Descriptors must escalate meaningfully: quantity, quality, independence, and sophistication must all differ across levels.\n   - NEVER use one-word labels (e.g., 'Excellent application') or copy the same sentence across levels.\n   - NEVER copy the same descriptor text across different criteria.\n\nExample for criterion 'Theory Application':\n  Excellent: 'Selects and integrates three or more relevant frameworks accurately, building a coherent argument with explicit, well-evidenced connections to course concepts and current literature.'\n  Good: 'Applies at least two relevant frameworks accurately; connections between frameworks and argument are present but occasionally underdeveloped.'\n  Satisfactory: 'Identifies an appropriate framework but application is surface-level, inconsistent, or relies on description rather than analysis.'\n  Weak: 'Applies frameworks inaccurately, selects an inappropriate framework, or offers only unsupported assertions without theoretical grounding.'\n\nEvery assessment in the summary must have a corresponding complete brief.",
      outputColumns: [
        { key: "name", label: "Assessment" },
        { key: "weight", label: "Weight (%)" },
        { key: "week", label: "Submission Week" },
        { key: "clos", label: "CLOs" },
        { key: "type", label: "Type" },
        { key: "purpose", label: "Purpose & Task" },
        { key: "submission_requirements", label: "Submission Requirements" },
        { key: "rubric", label: "Rubric Criteria" },
      ],
      outputExample: [{
        name: "Assignment",
        weight: 20,
        week: 5,
        clos: "CLO1, CLO2",
        type: "Individual analytical report",
        purpose: "Students analyse a real organisational issue using OB theories.",
        submission_requirements: "2000-word report, APA format, Turnitin submission",
        rubric: [
          { criterion: "Problem identification", weight: 15, excellent: "Complex issue precisely defined and contextualised", good: "Clear issue and relevant context", satisfactory: "Issue identified with limited depth", weak: "Unclear or inaccurate problem" },
          { criterion: "Theory application", weight: 25, excellent: "Critical integration of multiple relevant theories", good: "Accurate application of appropriate theories", satisfactory: "Basic application with limited integration", weak: "Minimal or incorrect theory use" },
        ],
      }],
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
        // Matches: weekly_plan_0_Week … weekly_plan_13_Week, week1_topic … week14_topic
        rule: (d) => {
          const weekCount = countKeysMatching(
            d,
            /(?:weekly_plan_\d+_(?:Week|Topic)|week\d+_topic)/i,
          );
          if (weekCount >= 14) return true;
          // Legacy: check first and last week keys
          return Boolean(
            (d["week1_topic"] || d["weekly_plan_0_Week"]) &&
            (d["week14_topic"] || d["weekly_plan_13_Week"]),
          );
        },
      },
      {
        id: "weights_sum_100",
        check: "Assessment weights sum to 100%",
        rule: (d) => {
          // Pattern-based: assessment_summary_0_Weight (%), assess1_weight, …
          const patternWeights = valuesMatching(
            d,
            /assess.*(?:_weight|_Weight|summary.*weight)/i,
          )
            .map((v) => parseFloat(v.replace("%", "").trim()))
            .filter((n) => !isNaN(n) && n > 0);

          if (patternWeights.length >= 2) {
            return Math.abs(patternWeights.reduce((a, b) => a + b, 0) - 100) <= 2;
          }

          // Legacy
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
        rule: (d) =>
          !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
      {
        id: "at_least_one_brief",
        check: "At least 1 assessment brief filled",
        // Matches: assessment_briefs_0_Purpose, brief1_purpose, …
        rule: (d) =>
          hasKeysMatching(
            d,
            /(?:assessment_briefs?|brief\d+).*(?:purpose|Purpose|assessment)/i,
          ) || Boolean(d["brief1_assessment"] && d["brief1_purpose"]),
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
        id: "activities_specific",
        check: "Weekly activities are specific, not generic",
        rule: (d) => {
          // Check both legacy week{n}_activities and pattern-based weekly_plan_{n}_Activities
          const activityVals = valuesMatching(
            d,
            /(?:week\d+_activities|weekly_plan_\d+_(?:Activities|Activity))/i,
          );
          for (const act of activityVals) {
            if (act && /^(lecture|tutorial|discussion|groupwork)[,.\s]*$/i.test(act))
              return false;
          }
          return true;
        },
      },
      {
        id: "briefs_filled",
        check: "All assessment briefs are filled (not undefined)",
        rule: (d) => {
          // Pattern-based: assessment_briefs_0_Purpose, assessment_briefs_1_Purpose, …
          const briefPurposeVals = valuesMatching(
            d,
            /(?:assessment_briefs?_\d+_(?:purpose|Purpose)|brief\d+_purpose)/i,
          );
          if (briefPurposeVals.length > 0) {
            return briefPurposeVals.every(
              (v) => v !== "" && v !== "undefined",
            );
          }
          // Legacy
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
          // Pattern-based: assessment_briefs_0_criterion_excellent / good / …, brief1_rubric1_excellent
          const excellentVals = valuesMatching(
            d,
            /(?:rubric|criterion).*excellent|brief\d+_rubric\d+_excellent/i,
          );
          const goodVals = valuesMatching(
            d,
            /(?:rubric|criterion).*(?:_good|_Good)|brief\d+_rubric\d+_good/i,
          );

          if (excellentVals.length > 0 && goodVals.length > 0) {
            // All excellent descriptors must be substantial
            if (excellentVals.some((v) => v.length > 0 && v.length < 10))
              return false;
            // Check for duplicate excellent/good pairs
            const minLen = Math.min(excellentVals.length, goodVals.length);
            for (let i = 0; i < minLen; i++) {
              const exc = excellentVals[i] ?? "";
              const good = goodVals[i] ?? "";
              if (exc && good && exc === good) return false;
            }
            return excellentVals.length > 0;
          }

          // Legacy
          let foundAny = false;
          for (let b = 1; b <= 4; b++) {
            for (let r = 1; r <= 3; r++) {
              const exc = String(d[`brief${b}_rubric${r}_excellent`] ?? "");
              const good = String(d[`brief${b}_rubric${r}_good`] ?? "");
              if (!exc && !good) continue;
              foundAny = true;
              if (exc && good && exc === good) return false;
              if ((exc && exc.length < 10) || (good && good.length < 10))
                return false;
            }
          }
          return foundAny;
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
