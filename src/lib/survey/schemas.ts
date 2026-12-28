/**
 * SurveyJS JSON schemas for Coursefile.AI research survey instruments.
 *
 * UTAUT-based study of AI-assisted coursefile generation in Malaysian
 * higher education. Item sources (all adapted for Coursefile.AI context):
 *
 *   PE1–3, EE1–4, BI1–3: Weis, L., Lapuh Bele, J., & Erčulj, V. (2026).
 *     Acceptance and use of generative artificial intelligence in higher
 *     education: A UTAUT-based model integrating trust and privacy.
 *     Education Sciences, 16, 173. https://doi.org/10.3390/educsci16020173
 *
 *   SI1–3: Cabero-Almenara, J., Palacios-Rodríguez, A., Loaiza-Aguirre,
 *     M. I., & Andrade-Abarca, P. S. (2024). The impact of pedagogical
 *     beliefs on the adoption of generative AI in higher education:
 *     Predictive model from UTAUT2. Frontiers in Artificial Intelligence,
 *     7, 1497705. https://doi.org/10.3389/frai.2024.1497705
 *
 *   IQ1–3: Cheng, Y., & Liu, H. (2026). When crisis awareness weakens
 *     rational evaluation: The conditional role of information quality in
 *     college English teachers' adoption of generative AI. Frontiers in
 *     Psychology, 17, 1822948. https://doi.org/10.3389/fpsyg.2026.1822948
 *
 *   CA1–3: Self-drafted (exploratory items, reported separately).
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
// Academic Staff Survey
// ---------------------------------------------------------------------------

const academicStaffSchema = {
  title: "Coursefile.AI Academic Staff Survey",
  description:
    "This survey asks for your views on using AI to prepare coursefiles. It takes about 10 minutes. Participation is voluntary, your answers are anonymous, and you may stop at any time.",
  showProgressBar: "top",
  progressBarType: "pages",
  showQuestionNumbers: "off",
  completedHtml: COMPLETED_HTML,
  firstPageIsStarted: true,
  pages: [
    // ── Start page ──────────────────────────────────────────────────────
    {
      name: "intro",
      elements: [
        {
          type: "html",
          name: "intro_text",
          html: `<div style="max-width:640px">
            <p><strong>About Coursefile.AI:</strong> a system that helps academic staff prepare coursefile documents, such as Table 4, lesson plans, CLO–PLO analysis, assessment plans and CQI reports. Please view the demo and sample documents before answering.</p>
          </div>`,
        },
        {
          type: "checkbox",
          name: "consent",
          title: " ",
          isRequired: true,
          choices: [
            {
              value: "agreed",
              text: "I have read the information above and agree to take part.",
            },
          ],
          validators: [
            {
              type: "answercount",
              minCount: 1,
              text: "Please confirm your consent to continue.",
            },
          ],
        },
      ],
    },

    // ── Section A: Background ───────────────────────────────────────────
    {
      name: "background",
      title: "Section A: Background",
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
            "Coursefiles you prepared or contributed to in the past 12 months:",
          isRequired: true,
          inputType: "number",
          min: 0,
        },
        {
          type: "dropdown",
          name: "A5",
          title: "Average hours to prepare a complete coursefile:",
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
          type: "dropdown",
          name: "A6",
          title: "Have you used Coursefile.AI before?",
          isRequired: true,
          choices: [
            "Yes",
            "No, I have only seen the demo",
            "No",
          ],
        },
      ],
    },

    // ── Section B: Performance Expectancy (PE1–3) ───────────────────────
    // Source: Weis et al. (2026), α = .91, CC BY
    {
      name: "performance_expectancy",
      title: "Section B: Performance Expectancy",
      elements: [
        likertMatrix(
          "pe_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "PE1",
              text: "I would find Coursefile.AI useful in my job.",
            },
            {
              value: "PE2",
              text: "Using Coursefile.AI would help me finish tasks faster.",
            },
            {
              value: "PE3",
              text: "Using Coursefile.AI would increase my productivity.",
            },
          ],
        ),
      ],
    },

    // ── Section C: Effort Expectancy (EE1–4) ────────────────────────────
    // Source: Weis et al. (2026), α = .83, CC BY
    {
      name: "effort_expectancy",
      title: "Section C: Effort Expectancy",
      elements: [
        likertMatrix(
          "ee_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "EE1",
              text: "My interaction with Coursefile.AI would be understandable.",
            },
            {
              value: "EE2",
              text: "It would be easy for me to become skilful at using Coursefile.AI.",
            },
            {
              value: "EE3",
              text: "I would find Coursefile.AI easy to use.",
            },
            {
              value: "EE4",
              text: "Learning to operate Coursefile.AI would be easy for me.",
            },
          ],
        ),
      ],
    },

    // ── Section D: Social Influence (SI1–3) ─────────────────────────────
    // Source: Cabero-Almenara et al. (2024), α = .835 (for 4 items), CC BY
    {
      name: "social_influence",
      title: "Section D: Social Influence",
      elements: [
        likertMatrix(
          "si_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "SI1",
              text: "People who influence my behaviour think I should use Coursefile.AI.",
            },
            {
              value: "SI2",
              text: "People who are important to me think I should use Coursefile.AI.",
            },
            {
              value: "SI3",
              text: "My university's management supports the use of Coursefile.AI.",
            },
          ],
        ),
      ],
    },

    // ── Section E: Information Quality (IQ1–3) ──────────────────────────
    // Source: Cheng & Liu (2026), α = .867, CC BY 4.0
    {
      name: "information_quality",
      title: "Section E: Information Quality",
      elements: [
        likertMatrix(
          "iq_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "IQ1",
              text: "Documents generated by Coursefile.AI would be complete enough for my needs.",
            },
            {
              value: "IQ2",
              text: "Documents generated by Coursefile.AI would be accurate enough for my needs.",
            },
            {
              value: "IQ3",
              text: "Information in documents generated by Coursefile.AI would be up to date.",
            },
          ],
        ),
      ],
    },

    // ── Section F: CLO–PLO Alignment (CA1–3) ────────────────────────────
    // Self-drafted exploratory items, reported separately
    {
      name: "clo_plo_alignment",
      title: "Section F: CLO–PLO Alignment",
      elements: [
        likertMatrix(
          "ca_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "CA1",
              text: "The CLO–PLO mapping suggested by Coursefile.AI would be appropriate.",
            },
            {
              value: "CA2",
              text: "The assessments suggested by Coursefile.AI would match the CLOs.",
            },
            {
              value: "CA3",
              text: "Coursefile.AI would keep CLOs and PLOs consistent across coursefile documents.",
            },
          ],
        ),
      ],
    },

    // ── Section G: Behavioural Intention (BI1–3) ────────────────────────
    // Source: Weis et al. (2026), α = .86, CC BY; BI3 rewritten
    {
      name: "behavioural_intention",
      title: "Section G: Behavioural Intention",
      elements: [
        likertMatrix(
          "bi_matrix",
          "Please indicate your level of agreement with each statement:",
          [
            {
              value: "BI1",
              text: "I intend to use Coursefile.AI in the future.",
            },
            {
              value: "BI2",
              text: "I will try to use Coursefile.AI whenever I prepare coursefiles.",
            },
            {
              value: "BI3",
              text: "I expect to use Coursefile.AI for my next coursefile.",
            },
          ],
        ),
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Expert Review Form (I-CVI)
// ---------------------------------------------------------------------------

/** All 19 survey items for expert relevance rating */
const EXPERT_ITEMS: { value: string; construct: string; text: string }[] = [
  { value: "PE1", construct: "Performance expectancy", text: "I would find Coursefile.AI useful in my job." },
  { value: "PE2", construct: "Performance expectancy", text: "Using Coursefile.AI would help me finish tasks faster." },
  { value: "PE3", construct: "Performance expectancy", text: "Using Coursefile.AI would increase my productivity." },
  { value: "EE1", construct: "Effort expectancy", text: "My interaction with Coursefile.AI would be understandable." },
  { value: "EE2", construct: "Effort expectancy", text: "It would be easy for me to become skilful at using Coursefile.AI." },
  { value: "EE3", construct: "Effort expectancy", text: "I would find Coursefile.AI easy to use." },
  { value: "EE4", construct: "Effort expectancy", text: "Learning to operate Coursefile.AI would be easy for me." },
  { value: "SI1", construct: "Social influence", text: "People who influence my behaviour think I should use Coursefile.AI." },
  { value: "SI2", construct: "Social influence", text: "People who are important to me think I should use Coursefile.AI." },
  { value: "SI3", construct: "Social influence", text: "My university's management supports the use of Coursefile.AI." },
  { value: "IQ1", construct: "Information quality", text: "Documents generated by Coursefile.AI would be complete enough for my needs." },
  { value: "IQ2", construct: "Information quality", text: "Documents generated by Coursefile.AI would be accurate enough for my needs." },
  { value: "IQ3", construct: "Information quality", text: "Information in documents generated by Coursefile.AI would be up to date." },
  { value: "CA1", construct: "CLO–PLO alignment", text: "The CLO–PLO mapping suggested by Coursefile.AI would be appropriate." },
  { value: "CA2", construct: "CLO–PLO alignment", text: "The assessments suggested by Coursefile.AI would match the CLOs." },
  { value: "CA3", construct: "CLO–PLO alignment", text: "Coursefile.AI would keep CLOs and PLOs consistent across coursefile documents." },
  { value: "BI1", construct: "Behavioural intention", text: "I intend to use Coursefile.AI in the future." },
  { value: "BI2", construct: "Behavioural intention", text: "I will try to use Coursefile.AI whenever I prepare coursefiles." },
  { value: "BI3", construct: "Behavioural intention", text: "I expect to use Coursefile.AI for my next coursefile." },
];

const RELEVANCE_COLUMNS = [
  { value: 1, text: "1 — Not relevant" },
  { value: 2, text: "2 — Somewhat relevant" },
  { value: 3, text: "3 — Quite relevant" },
  { value: 4, text: "4 — Highly relevant" },
] as const;

const expertReviewSchema = {
  title: "Coursefile.AI Expert Review Form",
  description:
    "Content validity review (I-CVI). Please rate how relevant each item is to its construct. With 3–5 experts, aim for I-CVI = 1.00.",
  showProgressBar: "top",
  progressBarType: "pages",
  showQuestionNumbers: "off",
  completedHtml:
    '<h3>Thank you for your expert review!</h3><p>Your ratings have been recorded and will be used for content validity analysis (I-CVI).</p>',
  pages: [
    // ── Expert profile ──────────────────────────────────────────────────
    {
      name: "expert_profile",
      title: "Expert Profile",
      elements: [
        {
          type: "text",
          name: "expert_name",
          title: "Your name:",
          isRequired: true,
        },
        {
          type: "text",
          name: "expert_qualification",
          title: "Qualification and position:",
          isRequired: true,
        },
        {
          type: "text",
          name: "expert_obe_years",
          title: "Years of OBE (Outcome-Based Education) experience:",
          isRequired: true,
          inputType: "number",
          min: 0,
        },
      ],
    },

    // ── Performance Expectancy items ────────────────────────────────────
    {
      name: "review_pe",
      title: "Performance Expectancy Items",
      elements: [
        {
          type: "matrix",
          name: "relevance_pe",
          title: "Rate the relevance of each item to Performance Expectancy:",
          isRequired: true,
          columns: [...RELEVANCE_COLUMNS],
          rows: EXPERT_ITEMS.filter((i) => i.value.startsWith("PE")).map((i) => ({
            value: i.value,
            text: `${i.value}: ${i.text}`,
          })),
        },
        {
          type: "comment",
          name: "comment_pe",
          title: "Comments on PE items (unclear or overlapping wording):",
          isRequired: false,
        },
      ],
    },

    // ── Effort Expectancy items ─────────────────────────────────────────
    {
      name: "review_ee",
      title: "Effort Expectancy Items",
      elements: [
        {
          type: "matrix",
          name: "relevance_ee",
          title: "Rate the relevance of each item to Effort Expectancy:",
          isRequired: true,
          columns: [...RELEVANCE_COLUMNS],
          rows: EXPERT_ITEMS.filter((i) => i.value.startsWith("EE")).map((i) => ({
            value: i.value,
            text: `${i.value}: ${i.text}`,
          })),
        },
        {
          type: "comment",
          name: "comment_ee",
          title: "Comments on EE items:",
          isRequired: false,
        },
      ],
    },

    // ── Social Influence items ──────────────────────────────────────────
    {
      name: "review_si",
      title: "Social Influence Items",
      elements: [
        {
          type: "matrix",
          name: "relevance_si",
          title: "Rate the relevance of each item to Social Influence:",
          isRequired: true,
          columns: [...RELEVANCE_COLUMNS],
          rows: EXPERT_ITEMS.filter((i) => i.value.startsWith("SI")).map((i) => ({
            value: i.value,
            text: `${i.value}: ${i.text}`,
          })),
        },
        {
          type: "comment",
          name: "comment_si",
          title: "Comments on SI items:",
          isRequired: false,
        },
      ],
    },

    // ── Information Quality items ───────────────────────────────────────
    {
      name: "review_iq",
      title: "Information Quality Items",
      elements: [
        {
          type: "matrix",
          name: "relevance_iq",
          title: "Rate the relevance of each item to Information Quality:",
          isRequired: true,
          columns: [...RELEVANCE_COLUMNS],
          rows: EXPERT_ITEMS.filter((i) => i.value.startsWith("IQ")).map((i) => ({
            value: i.value,
            text: `${i.value}: ${i.text}`,
          })),
        },
        {
          type: "comment",
          name: "comment_iq",
          title: "Comments on IQ items:",
          isRequired: false,
        },
      ],
    },

    // ── CLO–PLO Alignment items ─────────────────────────────────────────
    {
      name: "review_ca",
      title: "CLO–PLO Alignment Items",
      elements: [
        {
          type: "matrix",
          name: "relevance_ca",
          title: "Rate the relevance of each item to CLO–PLO Alignment:",
          isRequired: true,
          columns: [...RELEVANCE_COLUMNS],
          rows: EXPERT_ITEMS.filter((i) => i.value.startsWith("CA")).map((i) => ({
            value: i.value,
            text: `${i.value}: ${i.text}`,
          })),
        },
        {
          type: "comment",
          name: "comment_ca",
          title: "Comments on CA items:",
          isRequired: false,
        },
      ],
    },

    // ── Behavioural Intention items ─────────────────────────────────────
    {
      name: "review_bi",
      title: "Behavioural Intention Items",
      elements: [
        {
          type: "matrix",
          name: "relevance_bi",
          title: "Rate the relevance of each item to Behavioural Intention:",
          isRequired: true,
          columns: [...RELEVANCE_COLUMNS],
          rows: EXPERT_ITEMS.filter((i) => i.value.startsWith("BI")).map((i) => ({
            value: i.value,
            text: `${i.value}: ${i.text}`,
          })),
        },
        {
          type: "comment",
          name: "comment_bi",
          title: "Comments on BI items:",
          isRequired: false,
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
  "expert-review": {
    title: expertReviewSchema.title,
    description: expertReviewSchema.description,
    schema: expertReviewSchema as unknown as Record<string, unknown>,
  },
};
