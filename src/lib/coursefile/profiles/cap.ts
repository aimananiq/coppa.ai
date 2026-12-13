import type { StandardProfile } from "../types";
import { hasKeysMatching, valuesMatching } from "./check-helpers";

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
      outputKey: "assessment_strategy",
      outputExample: "The assessment design for this course employs a balanced mix of formative and summative approaches...",
    },
    {
      id: "clo_assessment_mapping",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Assessment 1", "Assessment 2", "Assessment 3", "Assessment 4", "Assessment 5"],
      minFields: ["clo1_id", "clo1_assess1"],
      prompt:
        "Create a mapping table showing which assessments measure each CLO. Mark each cell with the marks or weight allocated from that assessment to that CLO, or leave blank if not applicable. Every CLO must be measured by at least one assessment.",
      outputColumns: [
        { key: "clo", label: "CLO" },
        { key: "statement", label: "Outcome Statement" },
        { key: "a1", label: "Assessment 1" },
        { key: "a2", label: "Assessment 2" },
        { key: "a3", label: "Assessment 3" },
        { key: "a4", label: "Assessment 4" },
      ],
      outputExample: [
        { clo: "CLO1", statement: "Apply organisational behaviour theories", a1: "10%", a2: "5%", a3: "", a4: "15%" },
      ],
    },
    {
      id: "assessment_details",
      required: true,
      type: "table",
      columns: ["Assessment", "Criterion", "Excellent (4)", "Good (3)", "Satisfactory (2)", "Unsatisfactory (1)", "Weight"],
      minFields: ["assess1_criterion1", "assess1_level4_desc"],
      prompt:
        "For each assessment, create an analytic rubric with 4-6 criteria. Each criterion must have FOUR performance level descriptors: Excellent (4), Good (3), Satisfactory (2), Weak (1).\n\nRules for descriptors — strictly enforced:\n1. Each descriptor MUST be a full sentence describing OBSERVABLE student performance at that level.\n2. Descriptors must differ in quantity, quality, independence, and sophistication — not just by adverb (e.g., 'clearly demonstrates' vs 'demonstrates' is NOT acceptable as a meaningful distinction).\n3. NEVER copy the same descriptor text across different criteria.\n4. NEVER use one-word or one-phrase labels (e.g., 'Excellent', 'Good analysis') as the entire descriptor.\n\nExample criterion 'Theory Application':\n  Excellent (4): 'Selects and integrates three or more relevant frameworks to build a coherent argument, with explicit, well-evidenced connections to course concepts and current literature.'\n  Good (3): 'Applies at least two relevant frameworks accurately; connections between frameworks and the central argument are present but occasionally underdeveloped.'\n  Satisfactory (2): 'Identifies an appropriate framework but application is surface-level, inconsistent, or relies on description rather than analytical engagement.'\n  Weak (1): 'Applies frameworks inaccurately, selects an inappropriate framework, or offers unsupported assertions without theoretical grounding.'\n\nExample criterion 'Critical Evaluation':\n  Excellent (4): 'Evaluates competing perspectives using explicit criteria, acknowledges limitations of the chosen position, and synthesises evidence into a nuanced, well-supported conclusion.'\n  Good (3): 'Identifies multiple perspectives and evaluates them with reasonable justification; conclusion is supported but depth of critique is uneven.'\n  Satisfactory (2): 'Presents more than one perspective but evaluation is descriptive or one-sided; conclusion is stated but inadequately justified.'\n  Weak (1): 'Presents only one perspective or makes assertions without evaluation; conclusion is absent or unsupported.'\n\nAfter the rubric, add a marking scheme note specifying: how marks per criterion are summed to the component total, and any mandatory requirements (e.g., minimum pass on a specific criterion).",
      outputColumns: [
        { key: "assessment", label: "Assessment" },
        { key: "criterion", label: "Criterion" },
        { key: "excellent", label: "Excellent (4)" },
        { key: "good", label: "Good (3)" },
        { key: "satisfactory", label: "Satisfactory (2)" },
        { key: "weak", label: "Weak (1)" },
        { key: "weight", label: "Weight (%)" },
      ],
      outputExample: [
        { assessment: "Assignment", criterion: "Theory Application", excellent: "Selects and integrates three or more relevant frameworks accurately", good: "Applies at least two relevant frameworks accurately", satisfactory: "Identifies an appropriate framework but application is surface-level", weak: "Applies frameworks inaccurately or offers unsupported assertions", weight: 25 },
      ],
    },
    {
      id: "moderation_notes",
      required: true,
      type: "prose",
      minFields: ["moderationText"],
      prompt:
        "Describe the moderation and feedback plan: how assessments will be moderated before submission (internal/external), how student feedback will be provided, the timeline for moderation activities, and the escalation process for disputed marks.",
      outputKey: "moderation_notes",
      outputExample: "Internal moderation will be conducted by the course coordinator prior to assessment deployment...",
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
        // Matches: assessment_details_0_criterion, assess1_criterion1, …
        rule: (d) =>
          hasKeysMatching(
            d,
            /(?:assessment_details?|assess\d+).*(?:criteri|rubric)|rubric.*criteri/i,
          ) || Boolean(d["assess1_criterion1"]),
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
        id: "rubric_4_levels",
        check: "Rubrics have 4 performance levels with distinct descriptors",
        rule: (d) => {
          // Pattern-based: assessment_details_0_Excellent (4), assessment_details_0_Good (3), …
          const excellentVals = valuesMatching(
            d,
            /(?:assessment_details?|assess\d*|rubric\d*).*(?:excellent|Excellent|\(4\))/i,
          );
          const goodVals = valuesMatching(
            d,
            /(?:assessment_details?|assess\d*|rubric\d*).*(?:_good|Good|\(3\))/i,
          );
          const satVals = valuesMatching(
            d,
            /(?:assessment_details?|assess\d*|rubric\d*).*(?:satisfactory|Satisfactory|\(2\))/i,
          );
          const weakVals = valuesMatching(
            d,
            /(?:assessment_details?|assess\d*|rubric\d*).*(?:_weak|Weak|unsatisfactory|\(1\))/i,
          );

          if (
            excellentVals.length > 0 &&
            goodVals.length > 0 &&
            satVals.length > 0 &&
            weakVals.length > 0
          ) {
            // Check first entry of each is substantial and distinct
            const exc = excellentVals[0] ?? "";
            const good = goodVals[0] ?? "";
            const sat = satVals[0] ?? "";
            const weak = weakVals[0] ?? "";
            const vals = new Set([exc, good, sat, weak].filter((v) => v));
            return (
              vals.size >= 3 && [...vals].every((v) => v.length > 15)
            );
          }

          // Legacy keys
          const exc = String(
            d["rubric1_criterion1_excellent"] ??
            d["assess1_rubric1_excellent"] ??
            "",
          );
          const good = String(
            d["rubric1_criterion1_good"] ?? d["assess1_rubric1_good"] ?? "",
          );
          const sat = String(
            d["rubric1_criterion1_satisfactory"] ??
            d["assess1_rubric1_satisfactory"] ??
            "",
          );
          const weak = String(
            d["rubric1_criterion1_weak"] ?? d["assess1_rubric1_weak"] ?? "",
          );
          if (!exc || !good || !sat || !weak) return false;
          const vals = new Set([exc, good, sat, weak]);
          return vals.size === 4 && [...vals].every((v) => v.length > 15);
        },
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
