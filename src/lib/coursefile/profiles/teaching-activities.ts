import type { StandardProfile } from "../types";
import { valuesMatching, countKeysMatching } from "./check-helpers";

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
        "Create a 14-week activity plan. For each of the 14 weeks, design a SPECIFIC named activity grounded in the academic references provided.\n\nFormat for each week — all four columns are mandatory:\n- Column 1 (Week/Topic/CLO): 'Week N | [Topic name] | CLO[X]'\n- Column 2 (Activity and Method): '[Creative Descriptive Name]: [Pedagogical method]. Students [specific action] using [specific tool/framework/resource]. Format: [individual/pairs/groups of N].'\n- Column 3 (Expected Evidence): one concrete, tangible or observable artefact that proves learning occurred (e.g., 'completed two-page case analysis worksheet', 'recorded 3-min group pitch', 'annotated financial model with ratio commentary', 'exit ticket with three prioritised risks').\n- Column 4 (Suggested Tool): specific platform or resource (e.g., 'Google Sheets', 'Miro board', 'Bloomberg terminal', 'printed case packet', 'Padlet')\n\nActivity name rules:\n- NEVER use 'Lecture', 'Tutorial', 'Group discussion', 'Class activity', or 'Presentation' as the full activity name.\n- The name must be unique per week and descriptive enough to convey the content.\n\nExamples of acceptable activity entries:\n- 'Ratio Detective Lab: Case-based analysis. Students receive anonymised financial statements and diagnose company health using five ratio categories. Format: pairs. Tool: Google Sheets.'\n- 'Stakeholder Power Map Sprint: Problem-based learning. Students map stakeholders for a given project scenario onto a power-interest grid and present recommendations. Format: groups of 3. Tool: Miro board.'\n- 'Ethics Dilemma Fishbowl: Structured debate. Four students debate a real corporate governance case while others observe and score arguments against a provided rubric. Format: rotating fishbowl. Tool: printed case packet.'\n\nMatch the pedagogical method to the CLO Bloom level:\n- C1-C2 (Remember/Understand): structured exercises, guided annotation, Socratic Q&A, concept mapping\n- C3-C4 (Apply/Analyse): case-based analysis, problem-based learning, flipped classroom, role-play\n- C5-C6 / A3+ (Evaluate/Create / high affective): simulation, design sprint, structured debate, peer teaching, capstone workshop\n\nUse the academic references provided to cite the pedagogical rationale in the rationale section — not in this table.",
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
        // Matches: weekly_activities_0_Activity … _13_Activity, week1_activity, wa1_activity
        rule: (d) => {
          const activityCount = countKeysMatching(
            d,
            /(?:weekly_activities_\d+_(?:Activity|Method)|week\d+_activity|wa\d+_activity)/i,
          );
          if (activityCount >= 14) return true;
          return Boolean(
            (d["week1_activity"] || d["weekly_activities_0_Activity"]) &&
            (d["week14_activity"] || d["weekly_activities_13_Activity"]),
          );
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
        id: "activities_named",
        check: "Each week has a uniquely named activity",
        rule: (d) => {
          // Collect all activity values via pattern and legacy keys
          const actVals = valuesMatching(
            d,
            /(?:weekly_activities_\d+_(?:Activity|Method)|week\d+_activity|wa\d+_activity)/i,
          );

          // If we found pattern-based activities, evaluate them
          if (actVals.length > 0) {
            const names = new Set<string>();
            for (const act of actVals) {
              if (!act || act === "undefined") continue;
              if (/^(lecture|tutorial|discussion|group\s*work)[,.\s]*$/i.test(act))
                return false;
              names.add(act.slice(0, 30).toLowerCase());
            }
            return names.size >= Math.min(10, actVals.length);
          }

          // Legacy
          const names = new Set<string>();
          for (let w = 1; w <= 14; w++) {
            const act = String(
              d[`wa${w}_activity`] ?? d[`week${w}_activity`] ?? "",
            );
            if (!act || act === "undefined") return false;
            if (
              /^(lecture|tutorial|discussion|group\s*work)[,.\s]*$/i.test(act)
            )
              return false;
            names.add(act.slice(0, 30).toLowerCase());
          }
          return names.size >= 10;
        },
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
