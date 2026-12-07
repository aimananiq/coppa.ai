import { courseContextSchema, type CourseContext } from "./types";

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface LlmCallFn {
  (system: string, user: string): Promise<string>;
}

export interface ExtractionOptions {
  llmCall: LlmCallFn;
}

export interface InputIssue {
  field: string;
  message: string;
  severity: "ask" | "warn";
}

// ---------------------------------------------------------------------------
// Prompt constants
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT =
  "Extract ONLY what is explicitly in the document. Use null for anything not present. Do NOT infer or invent.";

const USER_PROMPT_TEMPLATE = (rawText: string) => `
Extract the course context from the following Table 4 document text and return a JSON object with this structure:

{
  "course": {
    "name": "string (required)",
    "code": "string (required)",
    "credits": "number (required, integer)",
    "classification": "string or empty string",
    "synopsis": "string or empty string",
    "prerequisite": "string, default None",
    "programme": "string or empty string",
    "semester": "integer or null",
    "yearOffered": "integer or null",
    "staff": ["array of staff name strings"]
  },
  "clos": [
    {
      "id": "string e.g. CLO1",
      "statement": "string",
      "bloomCode": "string e.g. C2",
      "bloomDomain": "string e.g. Cognitive",
      "bloomLevel": "integer 1-6",
      "plo": "string",
      "teaching": ["array of strings"],
      "assessment": ["array of strings"]
    }
  ],
  "topics": [
    {
      "week": "integer",
      "title": "string",
      "subtopics": ["array of strings"],
      "clo": "string e.g. CLO1"
    }
  ],
  "assessments": [
    {
      "name": "string",
      "weight": "number (percentage)",
      "type": "string",
      "clos": ["array of CLO ids"],
      "timing": "string or empty string"
    }
  ],
  "slt": {
    "total": "number or null",
    "breakdown": { "key": "number" } or null
  },
  "mapping": {
    "cloPlo": [{ "clo": "string", "plo": "string" }],
    "skills": ["array of strings"]
  },
  "references": ["array of reference strings"]
}

Document text:
${rawText}
`;

// ---------------------------------------------------------------------------
// JSON parsing helpers
// ---------------------------------------------------------------------------

function stripCodeFences(text: string): string {
  return text.replace(/^```[a-zA-Z]*\n?/gm, "").replace(/^```$/gm, "").trim();
}

function extractJsonObject(text: string): string {
  const stripped = stripCodeFences(text);
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in LLM response");
  }
  return stripped.slice(start, end + 1);
}

// ---------------------------------------------------------------------------
// extractCourseContext
// ---------------------------------------------------------------------------

export async function extractCourseContext(
  rawText: string,
  options: ExtractionOptions,
): Promise<CourseContext> {
  const { llmCall } = options;

  const responseText = await llmCall(SYSTEM_PROMPT, USER_PROMPT_TEMPLATE(rawText));

  const jsonString = extractJsonObject(responseText);
  const parsed: unknown = JSON.parse(jsonString);

  // Validate with Zod; throws ZodError on invalid structure
  const result = courseContextSchema.parse(parsed);

  // Always overwrite raw with the original input text
  return { ...result, raw: rawText };
}

// ---------------------------------------------------------------------------
// validateInputCompleteness
// ---------------------------------------------------------------------------

export function validateInputCompleteness(ctx: Partial<CourseContext>): InputIssue[] {
  const issues: InputIssue[] = [];

  // Check at least 1 CLO
  const clos = ctx.clos ?? [];
  if (clos.length === 0) {
    issues.push({
      field: "clos",
      message: "At least one Course Learning Outcome (CLO) is required.",
      severity: "ask",
    });
  }

  // Check topics exist
  const topics = ctx.topics ?? [];
  if (topics.length === 0) {
    issues.push({
      field: "topics",
      message: "At least one topic is required.",
      severity: "ask",
    });
  }

  // Check assessment weights sum to 100 (±1 tolerance)
  const assessments = ctx.assessments ?? [];
  if (assessments.length > 0) {
    const total = assessments.reduce((sum, a) => sum + a.weight, 0);
    if (Math.abs(total - 100) > 1) {
      issues.push({
        field: "assessmentWeights",
        message: `Assessment weights sum to ${total.toFixed(1)}% — they must total 100%.`,
        severity: "warn",
      });
    }
  }

  // Check all CLOs have valid Bloom codes
  const hasInvalidBloom = clos.some(c => !c.bloomCode || c.bloomLevel <= 0);
  if (hasInvalidBloom) {
    issues.push({
      field: "bloomCodes",
      message: "One or more CLOs are missing a Bloom taxonomy code or level.",
      severity: "warn",
    });
  }

  // Check CLO references in topics are consistent with defined CLOs
  const definedCloIds = new Set(clos.map(c => c.id));
  const phantomClos = new Set<string>();
  for (const topic of topics) {
    if (topic.clo && !definedCloIds.has(topic.clo)) {
      phantomClos.add(topic.clo);
    }
  }
  if (phantomClos.size > 0) {
    issues.push({
      field: "cloConsistency",
      message: `Weekly topics reference ${[...phantomClos].join(", ")} but only ${[...definedCloIds].join(", ")} are defined. Please verify — is there a missing CLO or should these weeks be remapped?`,
      severity: "ask",
    });
  }

  // Check CLO references in assessments are consistent
  const phantomAssessmentClos = new Set<string>();
  for (const assessment of assessments) {
    for (const cloRef of assessment.clos ?? []) {
      if (!definedCloIds.has(cloRef)) {
        phantomAssessmentClos.add(cloRef);
      }
    }
  }
  if (phantomAssessmentClos.size > 0) {
    issues.push({
      field: "cloConsistency",
      message: `Assessments reference ${[...phantomAssessmentClos].join(", ")} but these CLOs are not defined.`,
      severity: "ask",
    });
  }

  // Check topic-CLO alignment (topics mapped to CLOs that don't match their content)
  // This is a heuristic — flag if a CLO's key verb appears in a topic mapped to a different CLO
  for (const clo of clos) {
    const verb = clo.statement.split(/\s+/)[0]?.toLowerCase() ?? "";
    if (!verb) continue;
    for (const topic of topics) {
      if (topic.clo !== clo.id && topic.title.toLowerCase().includes(verb) && verb.length > 4) {
        issues.push({
          field: "cloAlignment",
          message: `Week ${topic.week} "${topic.title}" contains the verb "${verb}" from ${clo.id} but is mapped to ${topic.clo}. Check alignment.`,
          severity: "warn",
        });
        break; // one warning per CLO is enough
      }
    }
  }

  // Check reference count for postgraduate courses
  const refs = ctx.references ?? [];
  if (refs.length < 3) {
    issues.push({
      field: "references",
      message: `Only ${refs.length} reference(s) listed. Postgraduate courses typically need 5+ references including seminal textbooks and journal articles.`,
      severity: "warn",
    });
  }

  return issues;
}
