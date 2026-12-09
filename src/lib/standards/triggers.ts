import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";
import type { AiPolicyElement } from "./schema";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SLT_HOURS_PER_CREDIT = 40;
const SLT_VARIANCE_THRESHOLD = 0.1;
const MIN_WEIGHT_PER_CLO_PCT = 20;
const MIN_WEEKS_PER_CLO = 2;
const REFERENCE_CURRENCY_YEARS = 5;

// ---------------------------------------------------------------------------
// TriggerResult
// ---------------------------------------------------------------------------

export interface TriggerResult {
  trigger: number;
  status: "pass" | "flag" | "not_assessable";
  evidence: string;
  finding: string;
  impact: string;
  recommendation: string;
}

// ---------------------------------------------------------------------------
// Fallback AI policy elements (used when loader is unavailable in tests)
// ---------------------------------------------------------------------------

const FALLBACK_AI_ELEMENTS: AiPolicyElement[] = [
  {
    id: "ai_enhanced_activities",
    name: "AI-Enhanced Learning Activities",
    description: "Course includes activities where students use AI tools",
    scanFields: ["topics.subtopics", "topics.title", "assessments.name"],
    keywords: [
      "AI",
      "artificial intelligence",
      "machine learning",
      "prompt engineering",
      "ChatGPT",
      "generative AI",
      "AI-assisted",
      "AI-mediated",
      "AI tool",
      "large language model",
      "LLM",
      "Copilot",
      "Gemini",
      "AI literacy",
      "responsible AI use",
    ],
    sources: [],
  },
  {
    id: "digital_competency_outcomes",
    name: "Digital Competency Outcomes",
    description: "At least one CLO addresses AI literacy or computational thinking",
    scanFields: ["clos.statement"],
    keywords: [
      "AI literacy",
      "computational thinking",
      "digital competency",
      "data analytics",
      "algorithmic",
      "digital literacy",
      "technology fluency",
      "data-driven",
      "digital skills",
      "information literacy",
      "critical evaluation of AI",
      "AI tools proficiency",
    ],
    sources: [],
  },
  {
    id: "tech_mediated_assessment",
    name: "Technology-Mediated Assessment",
    description: "At least one assessment involves students using or evaluating AI tools",
    scanFields: ["assessments.name", "assessments.type"],
    keywords: [
      "AI tool",
      "digital portfolio",
      "online assessment",
      "technology-enhanced",
      "simulation",
      "AI-generated",
      "automated",
      "e-assessment",
      "AI-assisted project",
      "prompt engineering task",
      "AI output evaluation",
      "AI reflection",
    ],
    sources: [],
  },
  {
    id: "academic_integrity_ai",
    name: "Academic Integrity in AI Context",
    description: "Course materials reference AI-generated content policies",
    scanFields: ["topics.title", "topics.subtopics", "references"],
    keywords: [
      "AI ethics",
      "academic integrity",
      "plagiarism",
      "AI-generated content",
      "citation policy",
      "ethical use",
      "responsible AI",
      "AI disclosure",
      "turnitin",
      "AI declaration",
      "originality",
      "AI acknowledgement",
      "undisclosed AI use",
      "AI-assisted writing",
    ],
    sources: [],
  },
  {
    id: "faculty_ai_readiness",
    name: "Faculty AI Readiness",
    description: "Evidence of instructor preparation for AI-integrated teaching",
    scanFields: ["course.staff", "clos.teaching"],
    keywords: [
      "AI training",
      "digital pedagogy",
      "technology integration",
      "AI tools in teaching",
      "AI-enhanced instruction",
      "faculty development",
      "professional development AI",
      "GenAI competency",
      "AI-informed curriculum design",
      "educator AI skills",
    ],
    sources: [],
  },
];

function getAiElements(): AiPolicyElement[] {
  try {
    // Dynamic require to avoid loading fs in edge/browser contexts
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getAiPolicyElements } = require("./loader") as {
      getAiPolicyElements: () => AiPolicyElement[];
    };
    return getAiPolicyElements();
  } catch {
    return FALLBACK_AI_ELEMENTS;
  }
}

// ---------------------------------------------------------------------------
// Helper: check if a string contains any of the keywords (case-insensitive)
// ---------------------------------------------------------------------------

function containsKeyword(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((kw) => lower.includes(kw.toLowerCase()));
}

// ---------------------------------------------------------------------------
// T2: Assessment weight imbalance
// Each CLO should have >= MIN_WEIGHT_PER_CLO_PCT% coverage from assessments.
// ---------------------------------------------------------------------------

function triggerT2(ctx: CourseContext): TriggerResult {
  const cloWeights: Record<string, number> = {};
  for (const clo of ctx.clos) {
    cloWeights[clo.id] = 0;
  }

  for (const assessment of ctx.assessments) {
    if (assessment.clos.length === 0) continue;
    // Weight is shared equally across all CLOs covered by this assessment
    const share = assessment.weight / assessment.clos.length;
    for (const cloId of assessment.clos) {
      if (cloId in cloWeights) {
        cloWeights[cloId] = (cloWeights[cloId] ?? 0) + share;
      }
    }
  }

  const underweighted = Object.entries(cloWeights)
    .filter(([, w]) => w < MIN_WEIGHT_PER_CLO_PCT)
    .map(([id]) => id);

  if (underweighted.length === 0) {
    return {
      trigger: 2,
      status: "pass",
      evidence: `All CLOs have >= ${MIN_WEIGHT_PER_CLO_PCT}% assessment weight coverage.`,
      finding: "Assessment weight distribution is balanced across all CLOs.",
      impact: "Low",
      recommendation: "No action required.",
    };
  }

  const details = underweighted
    .map((id) => `${id} (${(cloWeights[id] ?? 0).toFixed(1)}%)`)
    .join(", ");

  return {
    trigger: 2,
    status: "flag",
    evidence: `CLOs with < ${MIN_WEIGHT_PER_CLO_PCT}% weight: ${details}`,
    finding: `${underweighted.length} CLO(s) have insufficient assessment weight: ${underweighted.join(", ")}.`,
    impact: "High — under-assessed CLOs may not be adequately evaluated.",
    recommendation: `Increase assessment coverage for ${underweighted.join(", ")} to at least ${MIN_WEIGHT_PER_CLO_PCT}% each.`,
  };
}

// ---------------------------------------------------------------------------
// T5: CLO coverage gap
// Every CLO must appear in at least one assessment's clos list.
// ---------------------------------------------------------------------------

function triggerT5(ctx: CourseContext): TriggerResult {
  const assessedClos = new Set<string>();
  for (const assessment of ctx.assessments) {
    for (const cloId of assessment.clos) {
      assessedClos.add(cloId);
    }
  }

  // Also treat CLO.assessment[] as coverage
  for (const clo of ctx.clos) {
    if (clo.assessment.length > 0) {
      assessedClos.add(clo.id);
    }
  }

  const uncovered = ctx.clos
    .filter((clo) => !assessedClos.has(clo.id))
    .map((clo) => clo.id);

  if (uncovered.length === 0) {
    return {
      trigger: 5,
      status: "pass",
      evidence: "All CLOs are covered by at least one assessment.",
      finding: "No CLO coverage gaps detected.",
      impact: "Low",
      recommendation: "No action required.",
    };
  }

  return {
    trigger: 5,
    status: "flag",
    evidence: `CLOs with no assessment: ${uncovered.join(", ")}`,
    finding: `${uncovered.length} CLO(s) are not assessed by any component: ${uncovered.join(", ")}.`,
    impact: "Critical — unassessed CLOs cannot demonstrate student achievement.",
    recommendation: `Add assessments that explicitly cover ${uncovered.join(", ")}.`,
  };
}

// ---------------------------------------------------------------------------
// T6: SLT variance
// Expected SLT = credits * SLT_HOURS_PER_CREDIT. Flag if deviation > 10%.
// ---------------------------------------------------------------------------

function triggerT6(ctx: CourseContext): TriggerResult {
  const total = ctx.slt.total;

  if (total === null || total === undefined) {
    return {
      trigger: 6,
      status: "not_assessable",
      evidence: "SLT total is not provided.",
      finding: "Student Learning Time data is unavailable — cannot assess variance.",
      impact: "Unknown",
      recommendation: "Populate the SLT breakdown in the course file.",
    };
  }

  const expected = ctx.course.credits * SLT_HOURS_PER_CREDIT;
  if (expected === 0) {
    return {
      trigger: 6,
      status: "not_assessable",
      evidence: "Credit hours are zero — cannot compute expected SLT.",
      finding: "Course credit value is 0; SLT variance cannot be calculated.",
      impact: "Unknown",
      recommendation: "Set the correct credit value for this course.",
    };
  }

  const deviation = Math.abs(total - expected) / expected;

  if (deviation <= SLT_VARIANCE_THRESHOLD) {
    return {
      trigger: 6,
      status: "pass",
      evidence: `SLT total ${total}h vs expected ${expected}h (${(deviation * 100).toFixed(1)}% deviation).`,
      finding: `SLT is within ${SLT_VARIANCE_THRESHOLD * 100}% of the ${SLT_HOURS_PER_CREDIT}h/credit standard.`,
      impact: "Low",
      recommendation: "No action required.",
    };
  }

  const direction = total > expected ? "over" : "under";
  return {
    trigger: 6,
    status: "flag",
    evidence: `SLT total ${total}h vs expected ${expected}h (${(deviation * 100).toFixed(1)}% deviation — ${direction}).`,
    finding: `SLT deviates by ${(deviation * 100).toFixed(1)}% from the expected ${expected}h for ${ctx.course.credits} credits.`,
    impact: "Medium — SLT misalignment may affect regulatory compliance.",
    recommendation: `Revise the SLT breakdown so total hours are within 10% of ${expected}h.`,
  };
}

// ---------------------------------------------------------------------------
// T7: Reference currency
// At least one reference must be within REFERENCE_CURRENCY_YEARS of current year.
// Falls back to regex extraction when AcademicReference[] is empty.
// ---------------------------------------------------------------------------

function triggerT7(ctx: CourseContext, refs: AcademicReference[]): TriggerResult {
  // Use current year constant from context date (env-agnostic)
  const currentYear = new Date().getFullYear();
  const cutoff = currentYear - REFERENCE_CURRENCY_YEARS;

  let recentCount = 0;
  let totalRefs = 0;

  if (refs.length > 0) {
    totalRefs = refs.length;
    recentCount = refs.filter((r) => r.year >= cutoff).length;
  } else {
    // Fall back to regex extraction from raw reference strings
    const yearPattern = /\b(19|20)\d{2}\b/g;
    for (const refStr of ctx.references) {
      const matches = refStr.match(yearPattern);
      if (matches) {
        totalRefs++;
        const years = matches.map(Number);
        if (years.some((y) => y >= cutoff)) {
          recentCount++;
        }
      }
    }
  }

  if (totalRefs === 0) {
    return {
      trigger: 7,
      status: "flag",
      evidence: "No references found in the course file.",
      finding: "No references are listed — reference currency cannot be established.",
      impact: "Medium — absence of references indicates insufficient scholarly grounding.",
      recommendation: `Add at least 3 references, including publications from ${cutoff} or later.`,
    };
  }

  if (recentCount === 0) {
    return {
      trigger: 7,
      status: "flag",
      evidence: `0 of ${totalRefs} references are within the past ${REFERENCE_CURRENCY_YEARS} years (since ${cutoff}).`,
      finding: `All ${totalRefs} references pre-date ${cutoff} — the reference list may be outdated.`,
      impact: "Medium — outdated references may not reflect current discipline standards.",
      recommendation: `Include at least one publication from ${cutoff} or later.`,
    };
  }

  return {
    trigger: 7,
    status: "pass",
    evidence: `${recentCount} of ${totalRefs} references are from ${cutoff} or later.`,
    finding: "Reference list includes recent publications meeting currency requirements.",
    impact: "Low",
    recommendation: "No action required.",
  };
}

// ---------------------------------------------------------------------------
// T8: Topic-CLO misalignment
// Each CLO should appear in at least MIN_WEEKS_PER_CLO topic weeks.
// ---------------------------------------------------------------------------

function triggerT8(ctx: CourseContext): TriggerResult {
  const cloWeekCount: Record<string, number> = {};
  for (const clo of ctx.clos) {
    cloWeekCount[clo.id] = 0;
  }

  for (const topic of ctx.topics) {
    const cloId = topic.clo;
    if (cloId && cloId in cloWeekCount) {
      cloWeekCount[cloId] = (cloWeekCount[cloId] ?? 0) + 1;
    }
  }

  const underrepresented = Object.entries(cloWeekCount)
    .filter(([, count]) => count < MIN_WEEKS_PER_CLO)
    .map(([id, count]) => ({ id, count }));

  if (underrepresented.length === 0) {
    return {
      trigger: 8,
      status: "pass",
      evidence: `All CLOs have >= ${MIN_WEEKS_PER_CLO} weeks of topic coverage.`,
      finding: "Topic schedule provides adequate coverage for all CLOs.",
      impact: "Low",
      recommendation: "No action required.",
    };
  }

  const details = underrepresented
    .map((u) => `${u.id} (${u.count} week${u.count === 1 ? "" : "s"})`)
    .join(", ");
  const ids = underrepresented.map((u) => u.id);

  return {
    trigger: 8,
    status: "flag",
    evidence: `CLOs with < ${MIN_WEEKS_PER_CLO} topic weeks: ${details}`,
    finding: `${ids.length} CLO(s) have insufficient topic coverage: ${ids.join(", ")}.`,
    impact: "Medium — inadequate topic coverage may prevent students from achieving the CLO.",
    recommendation: `Allocate at least ${MIN_WEEKS_PER_CLO} topic weeks to ${ids.join(", ")}.`,
  };
}

// ---------------------------------------------------------------------------
// T9: AI integration readiness
// Scans course content against the AI policy elements from the ruleset.
// Reports: Not Ready (0 elements), Emerging (1-2), Developing (3), Ready (4-5).
// ---------------------------------------------------------------------------

function triggerT9(ctx: CourseContext): TriggerResult {
  const elements = getAiElements();

  // Build a flat list of text strings per scan field category
  const fieldTexts: Record<string, string[]> = {
    "topics.title": ctx.topics.map((t) => t.title),
    "topics.subtopics": ctx.topics.flatMap((t) => t.subtopics),
    "assessments.name": ctx.assessments.map((a) => a.name),
    "assessments.type": ctx.assessments.map((a) => a.type),
    "clos.statement": ctx.clos.map((c) => c.statement),
    "clos.teaching": ctx.clos.flatMap((c) => c.teaching),
    "course.staff": ctx.course.staff,
    references: ctx.references,
  };

  let matchedCount = 0;
  const matchedElements: string[] = [];

  for (const element of elements) {
    const textsToScan = element.scanFields.flatMap(
      (field) => fieldTexts[field] ?? [],
    );
    const combined = textsToScan.join(" ");
    if (containsKeyword(combined, element.keywords)) {
      matchedCount++;
      matchedElements.push(element.name);
    }
  }

  let readinessLabel: string;
  if (matchedCount === 0) {
    readinessLabel = "Not Ready";
  } else if (matchedCount <= 2) {
    readinessLabel = "Emerging";
  } else if (matchedCount === 3) {
    readinessLabel = "Developing";
  } else {
    readinessLabel = "Ready";
  }

  const totalElements = elements.length;
  const evidence =
    matchedCount === 0
      ? "No AI policy elements detected in course content."
      : `${matchedCount}/${totalElements} AI policy elements matched: ${matchedElements.join("; ")}.`;

  if (matchedCount === 0) {
    return {
      trigger: 9,
      status: "flag",
      evidence,
      finding: `AI Integration Readiness: Not Ready (0/${totalElements} elements present).`,
      impact: "High — course does not address institutional AI policy requirements.",
      recommendation:
        "Integrate AI literacy activities, digital competency outcomes, or responsible AI content into the course.",
    };
  }

  return {
    trigger: 9,
    status: matchedCount >= 3 ? "pass" : "flag",
    evidence,
    finding: `AI Integration Readiness: ${readinessLabel} (${matchedCount}/${totalElements} elements present).`,
    impact:
      matchedCount >= 3
        ? "Low"
        : "Medium — course partially addresses AI policy requirements.",
    recommendation:
      matchedCount >= totalElements
        ? "No action required."
        : `Strengthen AI integration by addressing remaining elements: ${elements
            .filter((e) => !matchedElements.includes(e.name))
            .map((e) => e.name)
            .join(", ")}.`,
  };
}

// ---------------------------------------------------------------------------
// runProgrammaticTriggers — entry point
// ---------------------------------------------------------------------------

export function runProgrammaticTriggers(
  ctx: CourseContext,
  refs: AcademicReference[],
): TriggerResult[] {
  return [
    triggerT2(ctx),
    triggerT5(ctx),
    triggerT6(ctx),
    triggerT7(ctx, refs),
    triggerT8(ctx),
    triggerT9(ctx),
  ];
}
