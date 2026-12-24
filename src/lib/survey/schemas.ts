/**
 * SurveyJS JSON schemas for Coursefile.AI research survey instruments.
 *
 * Three instruments aligned to a UTAUT-based study of AI-assisted coursefile
 * generation in Malaysian higher education:
 *   1. Academic Staff Survey  (academic-staff)
 *   2. Independent Reviewer Survey  (reviewer)
 *   3. Institutional Leadership Survey  (leadership)
 */

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const LIKERT_COLUMNS = [
  { value: 1, text: "Strongly Disagree" },
  { value: 2, text: "Disagree" },
  { value: 3, text: "Neutral" },
  { value: 4, text: "Agree" },
  { value: 5, text: "Strongly Agree" },
] as const;

function likertMatrix(
  name: string,
  title: string,
  rows: { value: string; text: string }[],
) {
  return {
    type: "matrix",
    name,
    title,
    isRequired: true,
    columns: [...LIKERT_COLUMNS],
    rows,
  };
}

const COMPLETED_HTML =
  '<h3>Thank you for completing this survey!</h3><p>Your responses have been recorded and will contribute to the Coursefile.AI research evaluation.</p>';

// ---------------------------------------------------------------------------
// Part A — Academic Staff Survey
// ---------------------------------------------------------------------------

const academicStaffSchema = {
  title: "Coursefile.AI Academic Staff Survey",
  description:
    "This survey measures academic staff perceptions of AI-assisted coursefile preparation. Your responses are anonymous and will inform the Coursefile.AI research evaluation. Estimated time: 12–15 minutes.",
  showProgressBar: "top",
  progressBarType: "pages",
  showQuestionNumbers: "off",
  completedHtml: COMPLETED_HTML,
  pages: [
    // ── Page 1 ─────────────────────────────────────────────────────────
    {
      name: "demographics",
      title: "Demographics and Current Practice",
      elements: [
        {
          type: "dropdown",
          name: "A1",
          title: "Your primary role in coursefile preparation:",
          isRequired: true,
          choices: [
            "Course Owner",
            "Subject Expert",
            "Editor",
            "Lecturer",
            "Programme Coordinator",
          ],
        },
        {
          type: "dropdown",
          name: "A2",
          title: "Years of academic experience:",
          isRequired: true,
          choices: [
            "Less than 2",
            "2–5",
            "6–10",
            "11–20",
            "More than 20",
          ],
        },
        {
          type: "dropdown",
          name: "A3",
          title: "Highest academic qualification:",
          isRequired: true,
          choices: ["Bachelor", "Master", "PhD", "Professional"],
        },
        {
          type: "text",
          name: "A4",
          title:
            "How many coursefiles have you prepared or contributed to in the past 12 months?",
          isRequired: true,
          inputType: "number",
          min: 0,
        },
        {
          type: "dropdown",
          name: "A5",
          title:
            "On average, how many hours to prepare a complete coursefile package?",
          isRequired: true,
          choices: [
            "Less than 5",
            "5–10",
            "11–20",
            "21–40",
            "More than 40",
          ],
        },
        {
          type: "checkbox",
          name: "A6",
          title: "Which documents do you typically prepare?",
          isRequired: true,
          choices: [
            "Programme Structure",
            "Textbook/E-book",
            "Course Outline & Lesson Plan",
            "Teaching Notes",
            "JSU/Test Specification",
            "Course Assessment Plan",
            "Teaching Activities",
            "CQI Report",
          ],
        },
        {
          type: "rating",
          name: "A7",
          title: "How familiar are you with AI tools for academic work?",
          isRequired: true,
          rateCount: 5,
          rateMin: 1,
          rateMax: 5,
          minRateDescription: "Not familiar at all",
          maxRateDescription: "Very familiar",
        },
      ],
    },

    // ── Page 2 ─────────────────────────────────────────────────────────
    {
      name: "performance_expectancy",
      title: "Performance Expectancy",
      elements: [
        likertMatrix("performance_expectancy_matrix", "Please indicate your level of agreement with each statement:", [
          {
            value: "A8",
            text: "An AI-assisted system using a shared academic context would reduce inconsistencies across my coursefile documents.",
          },
          {
            value: "A9",
            text: "AI-generated first drafts would save me significant preparation time.",
          },
          {
            value: "A10",
            text: "A coordinated AI workflow would improve constructive alignment (CLO-PLO-assessment) of my documents.",
          },
          {
            value: "A11",
            text: "AI-assisted preparation would allow me to spend more time on substantive academic tasks (mentoring, research, curriculum renewal).",
          },
          {
            value: "A12",
            text: "Integrating CQI records with versioned coursefiles would make improvement decisions more traceable.",
          },
        ]),
      ],
    },

    // ── Page 3 ─────────────────────────────────────────────────────────
    {
      name: "effort_expectancy",
      title: "Effort Expectancy",
      elements: [
        likertMatrix("effort_expectancy_matrix", "Please indicate your level of agreement with each statement:", [
          {
            value: "A13",
            text: "I would find an AI-assisted coursefile system easy to learn and use.",
          },
          {
            value: "A14",
            text: "Reviewing and correcting AI-generated academic drafts would not require excessive additional effort.",
          },
          {
            value: "A15",
            text: "Verifying AI-generated references and evidence would be manageable within my workload.",
          },
          {
            value: "A16",
            text: "The governed workflow (intake → draft → review → approve) would be clear enough without extensive training.",
          },
        ]),
      ],
    },

    // ── Page 4 ─────────────────────────────────────────────────────────
    {
      name: "perceived_academic_quality",
      title: "Perceived Academic Quality",
      elements: [
        likertMatrix(
          "perceived_academic_quality_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "A17",
              text: "AI-generated drafts could meet MQA/COPPA quality standards after appropriate human review.",
            },
            {
              value: "A18",
              text: "A shared input context (approved CLOs, PLOs, assessment weightings) is essential for consistent academic documents.",
            },
            {
              value: "A19",
              text: "The eight interdependent Coursefile.AI outputs form a coherent unit of academic quality assurance.",
            },
            {
              value: "A20",
              text: "AI can identify constructive alignment gaps that I might miss when preparing documents manually.",
            },
            {
              value: "A21",
              text: "I am concerned that AI-generated content may contain fabricated references or culturally inappropriate examples.",
            },
          ],
        ),
      ],
    },

    // ── Page 5 ─────────────────────────────────────────────────────────
    {
      name: "trust_in_ai_governance",
      title: "Trust in AI Governance",
      elements: [
        likertMatrix(
          "trust_in_ai_governance_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "A22",
              text: "The five-gate approval process (input readiness → accuracy → consistency → review → approval) provides adequate safeguards.",
            },
            {
              value: "A23",
              text: "Separating roles (subject expert, editor, independent reviewer, technical) strengthens output quality.",
            },
            {
              value: "A24",
              text: "Version control and decision records make the production process auditable and accountable.",
            },
            {
              value: "A25",
              text: "The institution should retain the right to halt or override AI-generated outputs at any stage.",
            },
            {
              value: "A26",
              text: "My academic judgment and expertise remain central in a governed AI workflow.",
            },
          ],
        ),
      ],
    },

    // ── Page 6 ─────────────────────────────────────────────────────────
    {
      name: "professional_autonomy",
      title: "Professional Autonomy and Behavioural Intention",
      elements: [
        likertMatrix(
          "professional_autonomy_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "A27",
              text: "I am concerned that AI-assisted workflows may reduce the value of my disciplinary expertise.",
            },
            {
              value: "A28",
              text: "My colleagues' positive experience with AI tools would influence my willingness to adopt them.",
            },
            {
              value: "A29",
              text: "Institutional leadership support encourages me to try AI-assisted coursefile production.",
            },
            {
              value: "A30",
              text: "I would adopt the Coursefile.AI workflow if adequate training and technical support were provided.",
            },
          ],
        ),
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Part B — Reviewer Survey
// ---------------------------------------------------------------------------

const reviewerSchema = {
  title: "Coursefile.AI Independent Reviewer Survey",
  description:
    "For independent reviewers and QA officers who have reviewed AI-assisted coursefile packages. Estimated time: 8–10 minutes.",
  showProgressBar: "top",
  progressBarType: "pages",
  showQuestionNumbers: "off",
  completedHtml: COMPLETED_HTML,
  pages: [
    // ── Page 1 ─────────────────────────────────────────────────────────
    {
      name: "reviewer_profile",
      title: "Reviewer Profile",
      elements: [
        {
          type: "dropdown",
          name: "B1",
          title: "Your review role:",
          isRequired: true,
          choices: [
            "Independent Reviewer",
            "QA Officer",
            "Programme Coordinator",
          ],
        },
        {
          type: "text",
          name: "B2",
          title:
            "How many AI-assisted coursefile packages have you reviewed?",
          isRequired: true,
          inputType: "number",
          min: 0,
        },
        {
          type: "dropdown",
          name: "B3",
          title: "Years of review/QA experience:",
          isRequired: true,
          choices: [
            "Less than 2 years",
            "2–5",
            "6–10",
            "More than 10",
          ],
        },
      ],
    },

    // ── Page 2 ─────────────────────────────────────────────────────────
    {
      name: "review_burden",
      title: "Review Burden and Error Detection",
      elements: [
        likertMatrix(
          "review_burden_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "B4",
              text: "AI-assisted packages required more review effort than conventionally prepared packages.",
            },
            {
              value: "B5",
              text: "The types of errors in AI-assisted packages were different from conventional packages.",
            },
            {
              value: "B6",
              text: "AI-assisted packages contained more fabricated or unverifiable references.",
            },
            {
              value: "B7",
              text: "AI-assisted packages showed better internal consistency across the eight documents.",
            },
            {
              value: "B8",
              text: "I was able to identify the boundary between AI-generated and human-authored content.",
            },
            {
              value: "B9",
              text: "Critical defects (invented outcomes, fabricated data, assessment-CLO mismatch) were present.",
            },
            {
              value: "B10",
              text: "The five-gate approval process gave me adequate authority to halt or return documents.",
            },
          ],
        ),
      ],
    },

    // ── Page 3 ─────────────────────────────────────────────────────────
    {
      name: "confidence_in_outputs",
      title: "Confidence in Outputs",
      elements: [
        likertMatrix(
          "confidence_in_outputs_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "B11",
              text: "After review, I was confident the AI-assisted package met the academic standard for release.",
            },
            {
              value: "B12",
              text: "Version control and audit trail made it easier to verify what changes were made and by whom.",
            },
            {
              value: "B13",
              text: "The governed workflow produced a more reliable final package than unsupervised AI generation.",
            },
            {
              value: "B14",
              text: "I would be comfortable recommending AI-assisted packages for formal institutional approval.",
            },
          ],
        ),
        {
          type: "comment",
          name: "B15",
          title:
            "What was the single most concerning type of error you encountered?",
          isRequired: false,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Part C — Leadership Survey
// ---------------------------------------------------------------------------

const leadershipSchema = {
  title: "Coursefile.AI Institutional Leadership Survey",
  description:
    "For deans, programme coordinators, and senior management. Estimated time: 5–7 minutes.",
  showProgressBar: "top",
  progressBarType: "pages",
  showQuestionNumbers: "off",
  completedHtml: COMPLETED_HTML,
  pages: [
    // ── Page 1 ─────────────────────────────────────────────────────────
    {
      name: "strategic_context",
      title: "Strategic Context",
      elements: [
        {
          type: "dropdown",
          name: "C1",
          title: "Your institutional role:",
          isRequired: true,
          choices: [
            "Dean",
            "Programme Coordinator",
            "VP Academic",
            "QA Director",
            "President",
            "Other",
          ],
        },
        {
          type: "dropdown",
          name: "C2",
          title:
            "Number of programmes offered by your faculty/institution:",
          isRequired: true,
          choices: ["1–5", "6–15", "16–30", "More than 30"],
        },
        {
          type: "radiogroup",
          name: "C3",
          title:
            "Has your institution established a formal policy on AI use in academic document preparation?",
          isRequired: true,
          choices: ["Yes", "In development", "No"],
        },
      ],
    },

    // ── Page 2 ─────────────────────────────────────────────────────────
    {
      name: "institutional_readiness",
      title: "Institutional Readiness",
      elements: [
        likertMatrix(
          "institutional_readiness_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "C4",
              text: "Our institution has sufficient infrastructure to support AI-assisted coursefile production.",
            },
            {
              value: "C5",
              text: "Our academic staff have adequate training to verify and approve AI-assisted outputs.",
            },
            {
              value: "C6",
              text: "Our institution can assign independent reviewers genuinely separate from content creators.",
            },
            {
              value: "C7",
              text: "We have clear accountability structures for when AI-assisted documents contain errors.",
            },
            {
              value: "C8",
              text: "We are prepared to invest in review and correction effort even if drafting becomes faster.",
            },
          ],
        ),
      ],
    },

    // ── Page 3 ─────────────────────────────────────────────────────────
    {
      name: "strategic_intention",
      title: "Strategic Intention",
      elements: [
        likertMatrix(
          "strategic_intention_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "C9",
              text: "AI-assisted coursefile production aligns with our strategic direction for the next 3–5 years.",
            },
            {
              value: "C10",
              text: "We would pilot Coursefile.AI across a limited set of programmes before full rollout.",
            },
            {
              value: "C11",
              text: "We would share pilot findings (including negative results) with the broader HE community.",
            },
          ],
        ),
        {
          type: "dropdown",
          name: "C12",
          title:
            "The greatest barrier to adopting AI-assisted academic workflows at our institution is:",
          isRequired: true,
          choices: [
            "Staff capability",
            "Cost",
            "Governance complexity",
            "Quality concerns",
            "Regulatory uncertainty",
            "Other",
          ],
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Public export
// ---------------------------------------------------------------------------

export const SURVEY_SCHEMAS: Record<
  string,
  { title: string; description: string; schema: Record<string, unknown> }
> = {
  "academic-staff": {
    title: academicStaffSchema.title,
    description: academicStaffSchema.description,
    schema: academicStaffSchema as unknown as Record<string, unknown>,
  },
  reviewer: {
    title: reviewerSchema.title,
    description: reviewerSchema.description,
    schema: reviewerSchema as unknown as Record<string, unknown>,
  },
  leadership: {
    title: leadershipSchema.title,
    description: leadershipSchema.description,
    schema: leadershipSchema as unknown as Record<string, unknown>,
  },
};
// deploy trigger 1798093451
