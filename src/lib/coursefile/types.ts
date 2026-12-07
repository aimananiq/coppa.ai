import { z } from "zod/v4";

// ---------------------------------------------------------------------------
// CourseContext
// ---------------------------------------------------------------------------

export const courseContextSchema = z.object({
  course: z.object({
    name: z.string().min(1),
    code: z.string().min(1),
    credits: z.number().int().positive(),
    classification: z.string().default(""),
    synopsis: z.string().default(""),
    prerequisite: z.string().default("None"),
    programme: z.string().default(""),
    semester: z.number().int().positive().nullable().default(null),
    yearOffered: z.number().int().positive().nullable().default(null),
    staff: z.array(z.string()).default([]),
  }),
  clos: z
    .array(
      z.object({
        id: z.string(),
        statement: z.string(),
        bloomCode: z.string(),
        bloomDomain: z.string(),
        bloomLevel: z.number().int().min(1).max(6),
        plo: z.string(),
        teaching: z.array(z.string()).default([]),
        assessment: z.array(z.string()).default([]),
      }),
    )
    .min(1),
  topics: z
    .array(
      z.object({
        week: z.number().int().positive(),
        title: z.string(),
        subtopics: z.array(z.string()).default([]),
        clo: z.string(),
      }),
    )
    .default([]),
  assessments: z
    .array(
      z.object({
        name: z.string(),
        weight: z.number(),
        type: z.string(),
        clos: z.array(z.string()).default([]),
        timing: z.string().default(""),
      }),
    )
    .default([]),
  slt: z
    .object({
      total: z.number().nullable().default(null),
      breakdown: z.record(z.string(), z.number()).nullable().default(null),
    })
    .default({ total: null, breakdown: null }),
  mapping: z
    .object({
      cloPlo: z
        .array(z.object({ clo: z.string(), plo: z.string() }))
        .default([]),
      skills: z.array(z.string()).default([]),
    })
    .default({ cloPlo: [], skills: [] }),
  references: z.array(z.string()).default([]),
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

export interface SectionSpec {
  id: string;
  required: boolean;
  type: "prose" | "table" | "matrix" | "list";
  columns?: string[];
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
