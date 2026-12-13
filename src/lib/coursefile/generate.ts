import type {
  StandardProfile,
  SectionSpec,
  CourseContext,
  AcademicReference,
  GenerationResult,
  DocType,
} from "./types";
import {
  runStructuralChecks,
  runQualityChecks,
  buildValidationResult,
} from "./validate";
import { formatStandardsForPrompt } from "@/lib/standards/prompt";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface GenerateOptions {
  llmCall: (system: string, user: string) => Promise<string>;
  maxRetries?: number;
  /** Extra context injected into every generation pass (e.g. CQI trigger results). */
  extraContext?: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Strips markdown fences, extracts the first {...} JSON object, and parses it. */
function parseJson(response: string): Record<string, unknown> {
  // Strip optional markdown code fences
  const stripped = response
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error(
      `Failed to parse LLM response as JSON: no JSON object found. Response started with: "${stripped.slice(0, 100)}"`,
    );
  }

  const jsonSlice = stripped.slice(start, end + 1);
  return JSON.parse(jsonSlice) as Record<string, unknown>;
}

/** Formats course context into a readable prompt block. */
function formatContextForPrompt(ctx: CourseContext): string {
  const { course, clos, topics, assessments, slt } = ctx;

  const lines: string[] = [
    `COURSE: ${course.name} (${course.code})`,
    `Credits: ${course.credits} | Classification: ${course.classification || "N/A"}`,
    `Programme: ${course.programme || "N/A"} | Semester: ${course.semester ?? "N/A"} | Year: ${course.yearOffered ?? "N/A"}`,
    `Prerequisite: ${course.prerequisite || "None"}`,
    `Synopsis: ${course.synopsis || "Not provided"}`,
    `Staff: ${course.staff.length > 0 ? course.staff.join(", ") : "Not specified"}`,
    "",
    "COURSE LEARNING OUTCOMES (CLOs):",
  ];

  for (const clo of clos) {
    lines.push(
      `  ${clo.id}: ${clo.statement} [${clo.bloomCode}, Level ${clo.bloomLevel}, ${clo.bloomDomain}] → ${clo.plo}`,
    );
    if (clo.teaching.length > 0) lines.push(`    Teaching: ${clo.teaching.join(", ")}`);
    if (clo.assessment.length > 0) lines.push(`    Assessment: ${clo.assessment.join(", ")}`);
  }

  if (topics.length > 0) {
    lines.push("", "WEEKLY TOPICS:");
    for (const t of topics) {
      lines.push(`  Week ${t.week}: ${t.title} (CLO: ${t.clo})`);
      if (t.subtopics.length > 0) lines.push(`    Subtopics: ${t.subtopics.join("; ")}`);
    }
  }

  if (assessments.length > 0) {
    lines.push("", "ASSESSMENTS:");
    for (const a of assessments) {
      lines.push(`  ${a.name}: ${a.weight}% | Type: ${a.type} | Timing: ${a.timing || "N/A"} | CLOs: ${a.clos.join(", ")}`);
    }
  }

  if (slt.total !== null) {
    lines.push("", `STUDENT LEARNING TIME (SLT): ${slt.total} hours total`);
    if (slt.breakdown) {
      for (const [mode, hrs] of Object.entries(slt.breakdown)) {
        lines.push(`  ${mode}: ${hrs} hours`);
      }
    }
  }

  return lines.join("\n");
}

/** Formats academic references into a readable prompt block. */
function formatRefsForPrompt(refs: AcademicReference[]): string {
  if (refs.length === 0) return "No academic references provided.";

  const lines: string[] = ["ACADEMIC REFERENCES:"];
  for (const ref of refs) {
    lines.push(
      `  ${ref.authors} (${ref.year}). "${ref.title}". ${ref.journal}. [${ref.quartile}, ${ref.citations} citations]`,
    );
    if (ref.abstract) {
      const truncated = ref.abstract.length > 200 ? ref.abstract.slice(0, 200) + "…" : ref.abstract;
      lines.push(`  Abstract: ${truncated}`);
    }
  }
  return lines.join("\n");
}

/** Build section prompt with explicit output schema and example. */
function buildSectionPromptWithSchema(section: SectionSpec): string {
  const parts: string[] = [`Section "${section.id}" (${section.type}): ${section.prompt}`];

  if ((section.type === "table" || section.type === "matrix") && section.outputColumns && section.outputColumns.length > 0) {
    const keys = section.outputColumns.map((c) => `"${c.key}"`).join(", ");
    parts.push(`\nOutput as JSON key "${section.id}" containing an array of objects with these exact keys: [${keys}]`);
  } else if (section.type === "prose") {
    const key = section.outputKey ?? section.id;
    parts.push(`\nOutput as JSON key "${key}" containing a string with the full text.`);
  } else if (section.type === "list") {
    parts.push(`\nOutput as JSON key "${section.id}" containing an array of strings.`);
  }

  if (section.outputExample) {
    parts.push(`\nExample output:\n${JSON.stringify({ [section.id]: section.outputExample }, null, 2)}`);
  }

  return parts.join("");
}

/** Converts accumulated sections object to a flat Record<string, string>. */
function flattenSections(sections: Record<string, unknown>): Record<string, string> {
  const flat: Record<string, string> = {};

  function traverse(obj: unknown, prefix: string): void {
    if (obj === null || obj === undefined) return;

    if (typeof obj === "object" && !Array.isArray(obj)) {
      for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
        const fullKey = prefix ? `${prefix}_${key}` : key;
        traverse(value, fullKey);
      }
    } else if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        const fullKey = prefix ? `${prefix}_${i}` : String(i);
        traverse(obj[i], fullKey);
      }
    } else {
      const str = String(obj);
      if (str !== "null" && str !== "undefined") {
        flat[prefix] = str;
      }
    }
  }

  traverse(sections, "");
  return flat;
}

// ---------------------------------------------------------------------------
// Main orchestrator
// ---------------------------------------------------------------------------

const GENERATION_SYSTEM =
  "You are an academic document generator producing MQA-quality coursefile documents for Malaysian higher education institutions. " +
  "Generate ONLY valid JSON. Use the EXACT key names specified in the section instructions — do not rename, abbreviate, or restructure them. " +
  "Every table section must contain ALL rows with real data — never return empty arrays or placeholder rows. " +
  "Every prose section must contain substantive paragraphs — never return empty strings.";

const ASSEMBLY_SYSTEM =
  "Fix contradictions between sections. Return corrected JSON only.";

const RETRY_SYSTEM =
  "Fix specific quality issues. Only change fields related to the failures.";

const MAX_CONTEXT_CHARS = 8_000;

export async function generateDocument(
  profile: StandardProfile,
  ctx: CourseContext,
  refs: AcademicReference[],
  options: GenerateOptions,
): Promise<GenerationResult> {
  const { llmCall, maxRetries = 2, extraContext } = options;

  const courseBlock = formatContextForPrompt(ctx);
  const refsBlock = formatRefsForPrompt(refs);
  const standardsBlock = formatStandardsForPrompt(profile.docType as DocType);

  // -------------------------------------------------------------------------
  // 1. Generation passes
  // -------------------------------------------------------------------------

  const accumulated: Record<string, unknown> = {};

  for (const pass of profile.generationPasses) {
    // Build section prompts for this pass
    const passeSections = profile.sections.filter((s) => pass.sections.includes(s.id));
    const sectionPrompts = passeSections
      .map((s) => buildSectionPromptWithSchema(s))
      .join("\n\n");

    const userParts: string[] = [
      courseBlock,
      "",
      refsBlock,
    ];

    if (standardsBlock) {
      userParts.push("", standardsBlock);
    }

    if (extraContext) {
      userParts.push("", extraContext);
    }

    if (pass.contextFromPrevious && Object.keys(accumulated).length > 0) {
      const previousJson = JSON.stringify(accumulated);
      const truncated =
        previousJson.length > MAX_CONTEXT_CHARS
          ? previousJson.slice(0, MAX_CONTEXT_CHARS) + "... [truncated]"
          : previousJson;
      userParts.push("", "PREVIOUSLY GENERATED SECTIONS (for context and consistency):", truncated);
    }

    userParts.push(
      "",
      "GENERATE THE FOLLOWING SECTIONS as a single JSON object:",
      sectionPrompts,
    );

    const userPrompt = userParts.join("\n");
    const raw = await llmCall(GENERATION_SYSTEM, userPrompt);
    const parsed = parseJson(raw);

    // Merge into accumulated
    Object.assign(accumulated, parsed);
  }

  // -------------------------------------------------------------------------
  // 2. Assembly pass — consistency check
  // -------------------------------------------------------------------------

  const assemblyPrompt = [
    "Review these generated sections for contradictions and inconsistencies. Return the corrected and complete JSON.",
    "",
    JSON.stringify(accumulated),
  ].join("\n");

  let assembled: Record<string, unknown>;
  try {
    const assemblyRaw = await llmCall(ASSEMBLY_SYSTEM, assemblyPrompt);
    assembled = parseJson(assemblyRaw);
  } catch {
    // Fall back to unassembled if parsing fails
    assembled = { ...accumulated };
  }

  // -------------------------------------------------------------------------
  // 3. Flatten for template
  // -------------------------------------------------------------------------

  let flat = flattenSections(assembled);

  // -------------------------------------------------------------------------
  // 4. Validation
  // -------------------------------------------------------------------------

  const structuralResults = runStructuralChecks(flat, profile.validation.structural);
  const qualityResults = await runQualityChecks(flat, profile.validation.quality, { llmCall });
  let validation = buildValidationResult(structuralResults, qualityResults);

  // -------------------------------------------------------------------------
  // 5. Targeted retry on failure
  // -------------------------------------------------------------------------

  if (!validation.passed && maxRetries > 0) {
    const failureReasons = validation.failures.join("; ");

    const retryPrompt = [
      "The document has validation failures. Fix ONLY the fields related to these failures:",
      failureReasons,
      "",
      "Current document data:",
      JSON.stringify(flat),
      "",
      "Return a JSON object with the corrected fields (you may include all fields).",
    ].join("\n");

    try {
      const retryRaw = await llmCall(RETRY_SYSTEM, retryPrompt);
      const retryParsed = parseJson(retryRaw);

      // Flatten and merge fixes over current flat data
      const retryFlat = flattenSections(retryParsed);
      flat = { ...flat, ...retryFlat };

      // Re-validate
      const retryStructural = runStructuralChecks(flat, profile.validation.structural);
      const retryQuality = await runQualityChecks(flat, profile.validation.quality, { llmCall });
      validation = buildValidationResult(retryStructural, retryQuality);
      assembled = { ...assembled, ...retryParsed };
    } catch {
      // Keep original validation if retry parsing fails
    }
  }

  // -------------------------------------------------------------------------
  // 6. Return GenerationResult
  // -------------------------------------------------------------------------

  return {
    docType: profile.docType as GenerationResult["docType"],
    sections: assembled,
    assembled: flat,
    validation,
    filePath: null,
    fileFormat: "pdf",
  };
}
