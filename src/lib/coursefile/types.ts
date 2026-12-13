import { z } from "zod/v4";

// ---------------------------------------------------------------------------
// CourseContext
// ---------------------------------------------------------------------------

// Helper: coerce null to a default value (LLMs often return explicit nulls)
const nullStr = (fallback = "") => z.preprocess((v) => (v === null || v === undefined ? fallback : v), z.string().default(fallback));
const nullNum = () => z.preprocess((v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") { const n = Number(v); return isNaN(n) ? null : n; }
  return v;
}, z.number().nullable().default(null));

export const courseContextSchema = z.object({
  course: z.object({
    name: z.string().min(1),
    code: z.string().min(1),
    credits: z.preprocess((v) => (v === null ? 0 : v), z.number().int().nonnegative()),
    classification: nullStr(""),
    synopsis: nullStr(""),
    prerequisite: nullStr("None"),
    programme: nullStr(""),
    semester: nullNum(),
    yearOffered: nullNum(),
    staff: z.preprocess((v) => (v === null ? [] : v), z.array(z.preprocess((v) => (v === null ? "" : v), z.string())).default([])),
  }),
  clos: z
    .array(
      z.object({
        id: z.string(),
        statement: z.string(),
        bloomCode: nullStr(""),
        bloomDomain: nullStr(""),
        bloomLevel: z.preprocess((v) => (v === null ? 0 : v), z.number().int().min(0).max(6)),
        plo: nullStr(""),
        teaching: z.preprocess((v) => (v === null ? [] : v), z.array(z.preprocess((v) => (v === null ? "" : v), z.string())).default([])),
        assessment: z.preprocess((v) => (v === null ? [] : v), z.array(z.preprocess((v) => (v === null ? "" : v), z.string())).default([])),
      }),
    )
    .min(1),
  topics: z
    .array(
      z.object({
        week: z.number().int().positive(),
        title: z.string(),
        subtopics: z.preprocess((v) => (v === null ? [] : v), z.array(z.preprocess((v) => (v === null ? "" : v), z.string())).default([])),
        clo: nullStr(""),
      }),
    )
    .default([]),
  assessments: z
    .array(
      z.object({
        name: z.string(),
        weight: z.number(),
        type: nullStr(""),
        clos: z.preprocess((v) => (v === null ? [] : v), z.array(z.preprocess((v) => (v === null ? "" : v), z.string())).default([])),
        timing: nullStr(""),
      }),
    )
    .default([]),
  slt: z
    .object({
      total: z.number().nullable().default(null),
      breakdown: z.record(z.string(), z.preprocess((v) => (v === null ? 0 : v), z.number())).nullable().default(null),
    })
    .default({ total: null, breakdown: null }),
  mapping: z
    .object({
      cloPlo: z
        .array(z.object({ clo: z.string(), plo: z.string() }))
        .default([]),
      skills: z.array(z.preprocess((v) => (v === null ? "" : v), z.string())).default([]),
    })
    .default({ cloPlo: [], skills: [] }),
  references: z.array(z.preprocess((v) => (v === null ? "" : v), z.string())).default([]),
  raw: z.string().default(""),
});

export type CourseContext = z.infer<typeof courseContextSchema>;

// ---------------------------------------------------------------------------
// AcademicReference
// ---------------------------------------------------------------------------

export interface AcademicReference {
  doi: string;
  title: string;
  authors: string;
  year: number;
  journal: string;
  quartile: "Q1" | "Q2";
  citations: number;
  abstract: string;
  relevance: "subject" | "pedagogy" | "assessment";
  verified: boolean;
}

// ---------------------------------------------------------------------------
// StandardProfile
// ---------------------------------------------------------------------------

export interface OutputColumn {
  key: string;    // exact JSON key the LLM must use
  label: string;  // human-readable label for DOCX table header
}

export interface SectionSpec {
  id: string;
  required: boolean;
  type: "prose" | "table" | "matrix" | "list";
  columns?: string[];  // keep existing field for backwards compat
  /** For table/matrix: exact columns the LLM must output. Builder uses these for table headers. */
  outputColumns?: OutputColumn[];
  /** For prose: the JSON key name for the text content. */
  outputKey?: string;
  /** Example output (2-3 rows for tables, 1 paragraph for prose). Included in LLM prompt. */
  outputExample?: unknown;
  minFields?: string[];
  prompt: string;
}

export interface StructuralCheck {
  id: string;
  check: string;
  rule: (data: Record<string, unknown>) => boolean;
}

export interface QualityCheck {
  id: string;
  check: string;
  criteria: string;
}

export interface PassSpec {
  pass: number;
  sections: string[];
  contextFromPrevious: boolean;
}

export interface StandardProfile {
  docType: string;
  title: string;
  sections: SectionSpec[];
  dataDependencies: {
    required: string[];
    optional: string[];
    askUser: string[];
  };
  validation: {
    structural: StructuralCheck[];
    quality: QualityCheck[];
  };
  generationPasses: PassSpec[];
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface CheckResult {
  check: string;
  passed: boolean;
  reason: string;
}

export interface ValidationResult {
  passed: boolean;
  score: number;
  structural: CheckResult[];
  quality: CheckResult[];
  failures: string[];
}

// ---------------------------------------------------------------------------
// Hybrid Validation (Standards Engine)
// ---------------------------------------------------------------------------

export interface HybridCheckResult {
  check: string;
  passed: boolean;
  /** 0=Unsatisfactory, 1=Satisfactory, 2=Good, 3=Excellent. Binary checks use 0 or 1. */
  score: 0 | 1 | 2 | 3;
  /** MQA clause reference (e.g. "A1.3.1") or null for non-MQA checks. */
  clause: string | null;
  reason: string;
  category: "structural" | "standards" | "quality" | "cross_doc";
}

export interface HybridScoreResult {
  score: number;
  passed: boolean;
  breakdown: {
    structural: number;
    standards: number;
    quality: number;
    crossDoc: number;
  };
  failures: HybridCheckResult[];
  clauseMap: Record<string, HybridCheckResult>;
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

export type DocType =
  | "table4"
  | "textbook"
  | "lesson_plan"
  | "jsu"
  | "cap"
  | "teaching_activities"
  | "cqi";

export const DOC_TYPES: DocType[] = [
  "table4",
  "textbook",
  "lesson_plan",
  "jsu",
  "cap",
  "teaching_activities",
  "cqi",
];

export interface GenerationResult {
  docType: DocType;
  sections: Record<string, unknown>;
  assembled: Record<string, string>;
  validation: ValidationResult;
  filePath: string | null;
  fileFormat: "pdf" | "docx";
}
