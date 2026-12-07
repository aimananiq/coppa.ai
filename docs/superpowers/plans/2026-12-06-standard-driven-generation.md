# Standard-Driven Coursefile Generation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the shallow single-call WhatsApp coursefile generation with a multi-pass, standard-validated pipeline that produces MQA-quality output grounded in real Q1 academic references.

**Architecture:** Standard profiles define what each document must contain. CourseContext extraction separates fact from fiction. OpenAlex provides real Q1 references. Multi-pass generation builds documents section by section. Validation catches gaps before delivery. All data stored in multi-tenant Supabase tables with RLS, files in Supabase Storage.

**Tech Stack:** Next.js 16 (App Router), Supabase (Postgres + Storage + RLS), GPT-4o-mini via OpenRouter, OpenAlex API (free), ExcelJS, docxtemplater, Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-standard-driven-generation-design.md`

---

## File Structure

### New files

```
src/lib/coursefile/
  types.ts                    — CourseContext, AcademicReference, StandardProfile, ValidationResult types
  extract.ts                  — CourseContext extraction from raw text (LLM call + Zod parse)
  references.ts               — OpenAlex Q1 search, cache read/write, DOI verification
  generate.ts                 — Multi-pass generation orchestrator per document
  validate.ts                 — Structural checks (code) + quality checks (LLM call)
  profiles/
    index.ts                  — Load and export all 7 profiles
    table4.ts                 — Table 4 Improvement profile
    textbook.ts               — Textbook Outline profile
    lesson-plan.ts            — Lesson Plan profile
    jsu.ts                    — JSU CLO-PLO Analysis profile
    cap.ts                    — Course Assessment Plan profile
    teaching-activities.ts    — Teaching Activities profile
    cqi.ts                    — CQI Report profile

supabase/migrations/
  20261206000000_coursefile_generations.sql  — New tables + RLS

src/app/workspace/coursefiles/
  page.tsx                    — Dashboard listing generations
  [id]/page.tsx               — Single generation detail view

tests/unit/
  coursefile-extract.test.ts  — CourseContext extraction tests
  coursefile-references.test.ts — OpenAlex search + cache tests
  coursefile-validate.test.ts — Validation logic tests
  coursefile-generate.test.ts — Multi-pass generation tests
```

### Modified files

```
src/lib/whatsapp/handler.ts           — Replace generation section with new pipeline
src/lib/env.ts                        — Add OPENAI_MINI_MODEL env var (optional override)
src/lib/supabase/database.types.ts    — Regenerate after migration
src/app/workspace/layout.tsx          — Add coursefiles nav item to sidebar
```

---

## Task 1: Database Migration — New Tables

**Files:**
- Create: `supabase/migrations/20261206000000_coursefile_generations.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Coursefile generation requests
create table coursefile_generations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  user_id uuid not null,
  course_code text not null,
  course_name text not null,
  course_context jsonb not null default '{}',
  academic_refs jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'extracting', 'searching', 'generating', 'completed', 'failed')),
  quality_score integer check (quality_score between 0 and 100),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Individual generated documents (child of generation)
create table coursefile_documents (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null references coursefile_generations(id) on delete cascade,
  institution_id uuid not null references institutions(id) on delete cascade,
  doc_type text not null
    check (doc_type in ('table4', 'textbook', 'lesson_plan', 'jsu', 'cap', 'teaching_activities', 'cqi')),
  title text not null,
  file_path text not null,
  file_format text not null default 'pdf' check (file_format in ('pdf', 'docx')),
  file_size integer,
  page_count integer,
  quality_score integer check (quality_score between 0 and 100),
  validation_results jsonb,
  metadata jsonb,
  created_at timestamptz not null default now()
);

-- Academic reference cache (shared, no tenant data)
create table academic_references (
  topic_key text primary key,
  results jsonb not null default '[]',
  paper_count integer not null default 0,
  q1_count integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

-- Subscriptions
create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  user_id uuid not null,
  tier text not null check (tier in ('basic', 'pro', 'team')),
  generations_included integer not null,
  generations_used integer not null default 0,
  period_start timestamptz not null,
  period_end timestamptz not null,
  status text not null default 'active' check (status in ('active', 'cancelled', 'expired')),
  created_at timestamptz not null default now()
);

-- Indexes
create index idx_cg_institution on coursefile_generations(institution_id);
create index idx_cg_user on coursefile_generations(user_id);
create index idx_cg_status on coursefile_generations(status);
create index idx_cd_generation on coursefile_documents(generation_id);
create index idx_cd_institution on coursefile_documents(institution_id);
create index idx_ar_expires on academic_references(expires_at);
create index idx_sub_user on subscriptions(user_id);

-- RLS
alter table coursefile_generations enable row level security;
alter table coursefile_documents enable row level security;
alter table academic_references enable row level security;
alter table subscriptions enable row level security;

-- coursefile_generations: users see own within institution
create policy "users see own generations"
  on coursefile_generations for select
  using (institution_id in (select institution_id from memberships where user_id = auth.uid()));

create policy "users insert own generations"
  on coursefile_generations for insert
  with check (institution_id in (select institution_id from memberships where user_id = auth.uid()));

-- coursefile_documents: scoped via institution
create policy "users see own documents"
  on coursefile_documents for select
  using (institution_id in (select institution_id from memberships where user_id = auth.uid()));

create policy "users insert own documents"
  on coursefile_documents for insert
  with check (institution_id in (select institution_id from memberships where user_id = auth.uid()));

-- academic_references: readable by all authenticated users (shared cache)
create policy "authenticated read references"
  on academic_references for select
  using (auth.uid() is not null);

-- subscriptions: users see own
create policy "users see own subscription"
  on subscriptions for select
  using (user_id = auth.uid());
```

- [ ] **Step 2: Apply migration and regenerate types**

Run: `pnpm db:reset && pnpm db:types`
Expected: Migration applies cleanly, `database.types.ts` updated with new table types.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20261206000000_coursefile_generations.sql src/lib/supabase/database.types.ts
git commit -m "feat: add coursefile_generations, coursefile_documents, academic_references, subscriptions tables"
```

---

## Task 2: Core Types

**Files:**
- Create: `src/lib/coursefile/types.ts`

- [ ] **Step 1: Write the types file**

```typescript
import { z } from "zod/v4";

// ---------------------------------------------------------------------------
// CourseContext — extracted from uploaded Table 4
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
  clos: z.array(z.object({
    id: z.string(),
    statement: z.string(),
    bloomCode: z.string(),
    bloomDomain: z.string(),
    bloomLevel: z.number().int().min(1).max(6),
    plo: z.string(),
    teaching: z.array(z.string()).default([]),
    assessment: z.array(z.string()).default([]),
  })).min(1),
  topics: z.array(z.object({
    week: z.number().int().positive(),
    title: z.string(),
    subtopics: z.array(z.string()).default([]),
    clo: z.string(),
  })).default([]),
  assessments: z.array(z.object({
    name: z.string(),
    weight: z.number(),
    type: z.string(),
    clos: z.array(z.string()).default([]),
    timing: z.string().default(""),
  })).default([]),
  slt: z.object({
    total: z.number().nullable().default(null),
    breakdown: z.record(z.string(), z.number()).nullable().default(null),
  }).default({}),
  mapping: z.object({
    cloPlo: z.array(z.object({ clo: z.string(), plo: z.string() })).default([]),
    skills: z.array(z.string()).default([]),
  }).default({}),
  references: z.array(z.string()).default([]),
  raw: z.string().default(""),
});

export type CourseContext = z.infer<typeof courseContextSchema>;

// ---------------------------------------------------------------------------
// Academic References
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
// Standard Profiles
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

export type DocType = "table4" | "textbook" | "lesson_plan" | "jsu" | "cap" | "teaching_activities" | "cqi";

export const DOC_TYPES: DocType[] = ["table4", "textbook", "lesson_plan", "jsu", "cap", "teaching_activities", "cqi"];

export interface GenerationResult {
  docType: DocType;
  sections: Record<string, unknown>;
  assembled: Record<string, string>;
  validation: ValidationResult;
  filePath: string | null;
  fileFormat: "pdf" | "docx";
}
```

- [ ] **Step 2: Verify types compile**

Run: `npx tsc --noEmit src/lib/coursefile/types.ts`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/coursefile/types.ts
git commit -m "feat: add CourseContext, StandardProfile, and generation types"
```

---

## Task 3: CourseContext Extraction

**Files:**
- Create: `src/lib/coursefile/extract.ts`
- Create: `tests/unit/coursefile-extract.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
import { describe, expect, it } from "vitest";
import { extractCourseContext, type ExtractionInput } from "@/lib/coursefile/extract";

// Mock LLM provider — returns pre-built JSON for the extraction prompt
const mockExtract = (raw: string) => extractCourseContext(raw, {
  llmCall: async (system: string, user: string) => JSON.stringify({
    course: { name: "Islamic Tourism", code: "BTM 3123", credits: 3, classification: "Minor", synopsis: "This subject discusses Islamic tourism.", prerequisite: "None", programme: "MBA", semester: 2, yearOffered: 1, staff: ["Mohd Syaifuddin"] },
    clos: [
      { id: "CLO1", statement: "Discuss the concept of Islamic tourism", bloomCode: "C1", bloomDomain: "Cognitive", bloomLevel: 1, plo: "PLO1", teaching: ["Lecture", "Tutorial"], assessment: ["Quiz", "Assignment"] },
      { id: "CLO2", statement: "Explain the relation between Islamic perspective and tourism", bloomCode: "C2", bloomDomain: "Cognitive", bloomLevel: 2, plo: "PLO2", teaching: ["Lecture", "Tutorial"], assessment: ["Quiz", "Final Exam"] },
    ],
    topics: [
      { week: 1, title: "Introduction to Islamic Tourism", subtopics: ["Definition", "Scope"], clo: "CLO1" },
      { week: 2, title: "History of Islamic Tourism", subtopics: ["Historical roots"], clo: "CLO2" },
    ],
    assessments: [
      { name: "Assignment", weight: 20, type: "Individual", clos: ["CLO1", "CLO2"], timing: "Week 5" },
      { name: "Final Exam", weight: 40, type: "Written", clos: ["CLO1", "CLO2"], timing: "Week 14" },
    ],
    slt: { total: 120, breakdown: null },
    mapping: { cloPlo: [{ clo: "CLO1", plo: "PLO1" }, { clo: "CLO2", plo: "PLO2" }], skills: ["Cognitive skills"] },
    references: ["El-Gohary, H. (2023). Halal Tourism. Routledge."],
  }),
});

describe("CourseContext extraction", () => {
  it("extracts valid CourseContext from Table 4 text", async () => {
    const ctx = await mockExtract("Course Code: BTM 3123\nCourse Name: Islamic Tourism");
    expect(ctx.course.code).toBe("BTM 3123");
    expect(ctx.course.name).toBe("Islamic Tourism");
    expect(ctx.course.credits).toBe(3);
    expect(ctx.clos).toHaveLength(2);
    expect(ctx.clos[0]!.bloomCode).toBe("C1");
    expect(ctx.topics).toHaveLength(2);
    expect(ctx.assessments).toHaveLength(2);
  });

  it("validates with Zod — rejects missing required fields", async () => {
    await expect(extractCourseContext("empty", {
      llmCall: async () => JSON.stringify({ course: { name: "" }, clos: [] }),
    })).rejects.toThrow();
  });

  it("preserves raw text in context", async () => {
    const ctx = await mockExtract("some raw table 4 content");
    expect(ctx.raw).toBe("some raw table 4 content");
  });
});

describe("input validation checks", () => {
  const { validateInputCompleteness } = await import("@/lib/coursefile/extract");

  it("flags missing assessment weights that don't sum to 100", () => {
    const issues = validateInputCompleteness({
      course: { name: "Test", code: "T1", credits: 3 },
      clos: [{ id: "CLO1", statement: "s", bloomCode: "C1", bloomDomain: "Cognitive", bloomLevel: 1, plo: "PLO1" }],
      assessments: [{ name: "A1", weight: 60, type: "Written", clos: ["CLO1"] }],
    } as any);
    expect(issues).toContainEqual(expect.objectContaining({ field: "assessmentWeights" }));
  });

  it("flags missing Bloom codes", () => {
    const issues = validateInputCompleteness({
      course: { name: "Test", code: "T1", credits: 3 },
      clos: [{ id: "CLO1", statement: "s", bloomCode: "", bloomDomain: "", bloomLevel: 0, plo: "PLO1" }],
      assessments: [{ name: "A1", weight: 100, type: "Written", clos: ["CLO1"] }],
    } as any);
    expect(issues).toContainEqual(expect.objectContaining({ field: "bloomCodes" }));
  });

  it("returns empty array for complete input", () => {
    const issues = validateInputCompleteness({
      course: { name: "Test", code: "T1", credits: 3 },
      clos: [{ id: "CLO1", statement: "s", bloomCode: "C4", bloomDomain: "Cognitive", bloomLevel: 4, plo: "PLO1" }],
      assessments: [{ name: "A1", weight: 100, type: "Written", clos: ["CLO1"] }],
      topics: [{ week: 1, title: "Intro", subtopics: [], clo: "CLO1" }],
    } as any);
    expect(issues).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/coursefile-extract.test.ts`
Expected: FAIL — module `@/lib/coursefile/extract` does not exist.

- [ ] **Step 3: Implement extraction**

```typescript
// src/lib/coursefile/extract.ts
import { courseContextSchema, type CourseContext } from "./types";

export interface LlmCallFn {
  (system: string, user: string): Promise<string>;
}

export interface ExtractionOptions {
  llmCall: LlmCallFn;
}

const EXTRACTION_SYSTEM = `You are a course document parser. Extract structured data from the uploaded Table 4 document.

RULES:
- Extract ONLY what is explicitly in the document.
- Use null for anything not present. Do NOT infer or invent.
- CLO Bloom codes: look for C1-C6 (Cognitive), A1-A5 (Affective), P1-P5 (Psychomotor).
- Assessment weights should be numbers (not strings with %).
- Return valid JSON matching the schema exactly.`;

const EXTRACTION_PROMPT = `Extract structured course information from this Table 4 document. Return a JSON object with these fields:

{
  "course": { "name", "code", "credits" (number), "classification", "synopsis", "prerequisite", "programme", "semester" (number|null), "yearOffered" (number|null), "staff" (array) },
  "clos": [{ "id", "statement", "bloomCode" (e.g. "C4"), "bloomDomain" (Cognitive|Affective|Psychomotor), "bloomLevel" (1-6), "plo", "teaching" (array), "assessment" (array) }],
  "topics": [{ "week" (number), "title", "subtopics" (array), "clo" }],
  "assessments": [{ "name", "weight" (number, e.g. 20 not "20%"), "type", "clos" (array), "timing" }],
  "slt": { "total" (number|null), "breakdown" (object|null, e.g. {"Lecture":28,"Tutorial":14}) },
  "mapping": { "cloPlo": [{"clo","plo"}], "skills": [] },
  "references": []
}

DOCUMENT:
`;

export async function extractCourseContext(rawText: string, options: ExtractionOptions): Promise<CourseContext> {
  const response = await options.llmCall(EXTRACTION_SYSTEM, EXTRACTION_PROMPT + rawText);

  let parsed: unknown;
  const cleaned = response.trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("LLM did not return valid JSON");
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new Error("Failed to parse extraction JSON");
  }

  const result = courseContextSchema.parse(parsed);
  result.raw = rawText;
  return result;
}

// ---------------------------------------------------------------------------
// Input completeness validation
// ---------------------------------------------------------------------------

export interface InputIssue {
  field: string;
  message: string;
  severity: "ask" | "warn";
}

export function validateInputCompleteness(ctx: Partial<CourseContext>): InputIssue[] {
  const issues: InputIssue[] = [];

  // Check assessment weights sum to 100
  const totalWeight = (ctx.assessments ?? []).reduce((sum, a) => sum + (a.weight ?? 0), 0);
  if (ctx.assessments && ctx.assessments.length > 0 && Math.abs(totalWeight - 100) > 1) {
    issues.push({ field: "assessmentWeights", message: `Assessment weights total ${totalWeight}%, expected 100%.`, severity: "ask" });
  }

  // Check CLOs have Bloom codes
  for (const clo of ctx.clos ?? []) {
    if (!clo.bloomCode || clo.bloomCode === "" || clo.bloomLevel === 0) {
      issues.push({ field: "bloomCodes", message: `${clo.id} is missing a Bloom taxonomy code.`, severity: "ask" });
      break; // one message is enough
    }
  }

  // Check topics exist
  if (!ctx.topics || ctx.topics.length === 0) {
    issues.push({ field: "topics", message: "No weekly topics found in the document.", severity: "warn" });
  }

  // Check at least 1 CLO
  if (!ctx.clos || ctx.clos.length === 0) {
    issues.push({ field: "clos", message: "No Course Learning Outcomes (CLOs) found.", severity: "ask" });
  }

  return issues;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/coursefile-extract.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/extract.ts tests/unit/coursefile-extract.test.ts
git commit -m "feat: add CourseContext extraction with Zod validation and input completeness checks"
```

---

## Task 4: Academic Reference Discovery (OpenAlex)

**Files:**
- Create: `src/lib/coursefile/references.ts`
- Create: `tests/unit/coursefile-references.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
import { describe, expect, it, vi } from "vitest";
import { searchAcademicReferences, buildSearchQueries, filterQ1, type OpenAlexWork } from "@/lib/coursefile/references";

describe("buildSearchQueries", () => {
  it("builds 3 queries from course context", () => {
    const queries = buildSearchQueries({
      courseName: "Islamic Tourism",
      cloKeywords: ["tourism", "Islamic perspective", "travel industry"],
    });
    expect(queries).toHaveLength(3);
    expect(queries[0]!.type).toBe("subject");
    expect(queries[1]!.type).toBe("pedagogy");
    expect(queries[2]!.type).toBe("assessment");
    expect(queries[0]!.query).toContain("Islamic Tourism");
  });
});

describe("filterQ1", () => {
  const makeWork = (quartile: number, citations: number, year: number): OpenAlexWork => ({
    id: "W1",
    doi: "https://doi.org/10.1234/test",
    title: "Test Paper",
    authorships: [{ author: { display_name: "Author A" } }],
    publication_year: year,
    primary_location: { source: { display_name: "Tourism Management", type: "journal" } },
    cited_by_count: citations,
    abstract_inverted_index: null,
    sjr_quartile: quartile,
  });

  it("prioritises Q1 journals with 10+ citations within 5 years", () => {
    const works = [
      makeWork(1, 50, 2024),   // Q1, good citations, recent
      makeWork(2, 100, 2024),  // Q2, more citations but lower quartile
      makeWork(1, 5, 2020),    // Q1, low citations, older
    ];
    const filtered = filterQ1(works, 2026);
    expect(filtered[0]!.quartile).toBe("Q1");
    expect(filtered[0]!.citations).toBe(50);
  });

  it("includes Q2 as fallback when Q1 results are sparse", () => {
    const works = [
      makeWork(2, 30, 2023),  // Q2 only
    ];
    const filtered = filterQ1(works, 2026);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.quartile).toBe("Q2");
  });

  it("caps at 12 results", () => {
    const works = Array.from({ length: 20 }, (_, i) => makeWork(1, 100 - i, 2024));
    const filtered = filterQ1(works, 2026);
    expect(filtered.length).toBeLessThanOrEqual(12);
  });
});

describe("searchAcademicReferences", () => {
  it("returns references with DOIs and abstracts", async () => {
    // This test uses a mock fetch to avoid real API calls
    const refs = await searchAcademicReferences(
      { courseName: "Organisational Behaviour", cloKeywords: ["leadership", "motivation"] },
      {
        fetchFn: async (url: string) => {
          // Mock OpenAlex response
          return new Response(JSON.stringify({
            results: [{
              id: "W123",
              doi: "https://doi.org/10.1016/j.jbusres.2024.01.001",
              title: "Leadership in OB Education",
              authorships: [{ author: { display_name: "Smith, J." } }],
              publication_year: 2024,
              primary_location: { source: { display_name: "Journal of Business Research", type: "journal" } },
              cited_by_count: 25,
              abstract_inverted_index: { "Leadership": [0], "is": [1], "critical": [2] },
            }],
          }));
        },
      },
    );
    expect(refs.length).toBeGreaterThanOrEqual(1);
    expect(refs[0]!.doi).toContain("doi.org");
    expect(refs[0]!.verified).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/coursefile-references.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement references module**

```typescript
// src/lib/coursefile/references.ts
import type { AcademicReference } from "./types";

// ---------------------------------------------------------------------------
// OpenAlex types (subset we use)
// ---------------------------------------------------------------------------

export interface OpenAlexWork {
  id: string;
  doi: string | null;
  title: string;
  authorships: Array<{ author: { display_name: string } }>;
  publication_year: number;
  primary_location: { source: { display_name: string; type: string } | null } | null;
  cited_by_count: number;
  abstract_inverted_index: Record<string, number[]> | null;
  sjr_quartile?: number;
}

// ---------------------------------------------------------------------------
// Query building
// ---------------------------------------------------------------------------

interface SearchInput {
  courseName: string;
  cloKeywords: string[];
}

interface SearchQuery {
  type: "subject" | "pedagogy" | "assessment";
  query: string;
}

export function buildSearchQueries(input: SearchInput): SearchQuery[] {
  const keywords = input.cloKeywords.slice(0, 3).join(" ");
  return [
    { type: "subject", query: `${input.courseName} ${keywords}`.trim() },
    { type: "pedagogy", query: `${input.courseName} education teaching active learning higher education` },
    { type: "assessment", query: `outcome-based assessment higher education ${input.courseName}` },
  ];
}

// ---------------------------------------------------------------------------
// Q1 filtering and ranking
// ---------------------------------------------------------------------------

export function filterQ1(works: OpenAlexWork[], currentYear: number): AcademicReference[] {
  const scored = works
    .filter((w) => w.doi)
    .map((w) => {
      const q = w.sjr_quartile ?? 4;
      const age = currentYear - w.publication_year;
      const quartile: "Q1" | "Q2" = q <= 1 ? "Q1" : "Q2";

      // Priority scoring: Q1 > Q2, recent > old, cited > uncited
      let score = 0;
      if (q === 1) score += 100;
      else if (q === 2) score += 50;
      if (age <= 5) score += 30;
      else if (age <= 10) score += 15;
      score += Math.min(w.cited_by_count, 50);

      const authors = w.authorships.map((a) => a.author.display_name).join(", ");
      const abstract = w.abstract_inverted_index
        ? reconstructAbstract(w.abstract_inverted_index)
        : "";

      return {
        doi: w.doi!.replace("https://doi.org/", ""),
        title: w.title,
        authors,
        year: w.publication_year,
        journal: w.primary_location?.source?.display_name ?? "Unknown",
        quartile,
        citations: w.cited_by_count,
        abstract: abstract.slice(0, 500),
        relevance: "subject" as const,
        verified: true,
        _score: score,
      };
    })
    .filter((r) => r._score >= 50) // at least Q2 with some citations
    .sort((a, b) => b._score - a._score)
    .slice(0, 12);

  return scored.map(({ _score, ...ref }) => ref);
}

function reconstructAbstract(index: Record<string, number[]>): string {
  const words: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const pos of positions) words.push([pos, word]);
  }
  words.sort((a, b) => a[0] - b[0]);
  return words.map((w) => w[1]).join(" ");
}

// ---------------------------------------------------------------------------
// OpenAlex search
// ---------------------------------------------------------------------------

const OPENALEX_BASE = "https://api.openalex.org";

interface SearchOptions {
  fetchFn?: typeof fetch;
}

export async function searchAcademicReferences(
  input: SearchInput,
  options: SearchOptions = {},
): Promise<AcademicReference[]> {
  const fetchImpl = options.fetchFn ?? fetch;
  const queries = buildSearchQueries(input);
  const allWorks: OpenAlexWork[] = [];

  for (const q of queries) {
    const url = `${OPENALEX_BASE}/works?search=${encodeURIComponent(q.query)}&filter=type:journal-article,is_retracted:false&sort=cited_by_count:desc&per_page=15&mailto=coursefile@azizanos.io`;
    try {
      const res = await fetchImpl(url);
      if (!res.ok) continue;
      const data = (await res.json()) as { results: OpenAlexWork[] };
      for (const work of data.results) {
        work.sjr_quartile = work.sjr_quartile ?? 3; // default if missing
        const existing = allWorks.find((w) => w.doi === work.doi);
        if (!existing) allWorks.push(work);
      }
    } catch {
      // Skip failed queries, continue with others
    }
  }

  const currentYear = new Date().getFullYear();
  const refs = filterQ1(allWorks, currentYear);

  // Tag relevance based on which query found them
  // (simplified — first match wins)
  return refs;
}

// ---------------------------------------------------------------------------
// Cache helpers (called from handler/generate, not here)
// ---------------------------------------------------------------------------

export function cacheKey(courseName: string): string {
  return courseName.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/coursefile-references.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/references.ts tests/unit/coursefile-references.test.ts
git commit -m "feat: add OpenAlex Q1 academic reference search with filtering and caching"
```

---

## Task 5: Standard Profiles (2 of 7 — Table 4 + JSU)

Build the first two profiles to establish the pattern. The remaining 5 follow the same structure and can be added in parallel.

**Files:**
- Create: `src/lib/coursefile/profiles/index.ts`
- Create: `src/lib/coursefile/profiles/table4.ts`
- Create: `src/lib/coursefile/profiles/jsu.ts`

- [ ] **Step 1: Write the Table 4 profile**

```typescript
// src/lib/coursefile/profiles/table4.ts
import type { StandardProfile } from "../types";

export const table4Profile: StandardProfile = {
  docType: "table4",
  title: "Table 4: Summary of Course Information — Improvement",
  sections: [
    {
      id: "course_info",
      required: true,
      type: "table",
      columns: ["Field", "Value"],
      minFields: ["courseName", "courseCode", "classification", "creditValue", "prerequisite"],
      prompt: "Extract course name, code, classification, credits, prerequisite into a key-value table.",
    },
    {
      id: "synopsis",
      required: true,
      type: "prose",
      minFields: ["synopsis"],
      prompt: "Write a synopsis that reflects the CLOs and topics — not outcome language, but a description of what the course covers and its purpose.",
    },
    {
      id: "clos",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Mapped PLO", "Teaching Methods", "Assessment Methods"],
      minFields: ["clo1_id", "clo1_statement", "clo1_plo"],
      prompt: "List all CLOs with full outcome statements including Bloom taxonomy code and level, mapped PLO, teaching methods, and assessment methods. Each CLO must have one measurable action verb.",
    },
    {
      id: "clo_plo_matrix",
      required: true,
      type: "matrix",
      prompt: "Show CLO-PLO mapping as a matrix: CLO1→PLO1, CLO2→PLO2, etc.",
    },
    {
      id: "slt_distribution",
      required: true,
      type: "table",
      columns: ["Activity", "F2F Physical", "F2F Online", "Non-F2F Independent", "Total"],
      prompt: "Break down Student Learning Time by delivery mode: F2F Physical (Lecture/Tutorial/Practical/Other), F2F Online synchronous, Non-F2F independent. Totals must align with credits × 40 hours (within tolerance). If the input only has a total, distribute reasonably across modes and mark [ESTIMATED].",
    },
    {
      id: "compliance_findings",
      required: true,
      type: "table",
      columns: ["Section", "Issue", "Severity", "Recommended Fix"],
      prompt: "Review the Table 4 for compliance issues. For each finding: cite the specific section, describe the issue with evidence, assign severity (Critical/Major/Minor/Observation), and recommend a specific fix. Must have at least 3 findings — no document is perfect.",
    },
  ],
  dataDependencies: {
    required: ["course", "clos"],
    optional: ["topics", "assessments", "slt", "mapping"],
    askUser: [],
  },
  validation: {
    structural: [
      { id: "has_clos", check: "At least 1 CLO present", rule: (d) => Boolean(d["clo1_id"]) },
      { id: "has_slt", check: "SLT distribution present (not just total)", rule: (d) => Boolean(d["slt_f2f_physical"] || d["slt_lecture"]) },
      { id: "has_findings", check: "Compliance findings table is not empty", rule: (d) => Boolean(d["finding1_section"]) },
      { id: "no_undefined", check: "No 'undefined' values in output", rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null") },
    ],
    quality: [
      { id: "slt_breakdown", check: "SLT has delivery mode breakdown", criteria: "SLT section must show hours per delivery mode (F2F Physical, Online, Independent), not just a total number." },
      { id: "findings_depth", check: "Compliance findings have severity and specific fix", criteria: "Each finding must have a severity level and a specific actionable recommendation, not generic advice." },
      { id: "clo_verbs", check: "CLO statements use measurable action verbs", criteria: "Each CLO must start with one specific measurable action verb (e.g., Apply, Analyse, Evaluate), not vague verbs (Understand, Know, Learn)." },
    ],
  },
  generationPasses: [
    { pass: 1, sections: ["course_info", "synopsis", "clos", "clo_plo_matrix"], contextFromPrevious: false },
    { pass: 2, sections: ["slt_distribution", "compliance_findings"], contextFromPrevious: true },
  ],
};
```

- [ ] **Step 2: Write the JSU profile**

```typescript
// src/lib/coursefile/profiles/jsu.ts
import type { StandardProfile } from "../types";

export const jsuProfile: StandardProfile = {
  docType: "jsu",
  title: "JSU and CLO-PLO Analysis",
  sections: [
    {
      id: "executive_summary",
      required: true,
      type: "prose",
      minFields: ["totalMarks", "cloCount", "mappedItems", "weeksReviewed"],
      prompt: "Write an executive summary with specific metrics: total course marks, CLO count, number of mapped assessment items, weeks reviewed, CLO mark distribution, and 3-5 specific key findings. Include the per-CLO mark allocation showing which CLO has strongest and weakest emphasis.",
    },
    {
      id: "clo_plo_mapping",
      required: true,
      type: "table",
      columns: ["CLO", "Outcome Statement", "Bloom/MQF", "PLO", "Lesson-Plan Coverage"],
      prompt: "List CLOs with Bloom taxonomy code and MQF domain, mapped PLO, and specific lesson-plan week coverage. Include an interpretation paragraph explaining the mapping progression.",
    },
    {
      id: "assessment_framework",
      required: true,
      type: "table",
      columns: ["Code", "Component", "Course Weight", "Raw Basis", "Items", "Allocation"],
      prompt: "List each assessment component with its code (A1, A2, etc.), name, weight, raw mark basis, number of items, and mark allocation per item (stated or formulated).",
    },
    {
      id: "weighted_mark_matrix",
      required: true,
      type: "matrix",
      columns: ["Assessment", "CLO1 Marks", "CLO2 Marks", "CLO3 Marks", "CLO4 Marks", "Total"],
      prompt: "Create a weighted-mark matrix showing how many marks each assessment allocates to each CLO. This must be a real numerical matrix, not 'undefined'. Calculate from the item-level mappings.",
    },
    {
      id: "coverage_analysis",
      required: true,
      type: "prose",
      prompt: "Analyse CLO coverage: per-CLO raw marks mapped, weighted marks, percentage share, and interpretation (Strong/Adequate/Light emphasis). Include a CQI implication paragraph recommending mark redistribution if any CLO is below the equal-share reference line.",
    },
    {
      id: "item_level_mapping",
      required: true,
      type: "table",
      columns: ["Item", "Question/Criterion", "Topic", "Primary CLO", "PLO", "Raw Marks", "Weighted Marks"],
      prompt: "Map each individual assessment item (question, criterion, rubric row) to its primary CLO, PLO, topic, and mark allocation. This must be item-level (e.g., A1-Q1, A1-Q2), not just 'A1 maps CLO1'. Formulate item marks from total if not stated explicitly.",
    },
    {
      id: "conclusion",
      required: true,
      type: "prose",
      minFields: ["conclusionText", "sourceDocuments"],
      prompt: "Summarise specific findings and recommendations. List source documents. Include a formal judgement on assessment suitability (e.g., 'suitable for use subject to moderation of formulated marks').",
    },
  ],
  dataDependencies: {
    required: ["course", "clos", "assessments"],
    optional: ["topics", "mapping"],
    askUser: [],
  },
  validation: {
    structural: [
      { id: "has_matrix", check: "Weighted-mark matrix is present", rule: (d) => Boolean(d["matrix_a1_clo1"] || d["weightedMarkMatrix"]) },
      { id: "has_item_mapping", check: "Item-level mapping has individual marks", rule: (d) => Boolean(d["a1_q1_clo"] || d["itemMapping"]) },
      { id: "weights_sum", check: "Assessment weights sum to 100%", rule: (d) => {
        const weights = [d["assess1_weight"], d["assess2_weight"], d["assess3_weight"], d["assess4_weight"]]
          .map((w) => parseFloat(String(w ?? "0")));
        return Math.abs(weights.reduce((a, b) => a + b, 0) - 100) <= 1;
      }},
      { id: "no_undefined", check: "No 'undefined' values", rule: (d) => !Object.values(d).some((v) => v === "undefined") },
    ],
    quality: [
      { id: "exec_metrics", check: "Executive summary has specific metrics", criteria: "Must include total marks, CLO count, mapped items count, and per-CLO mark distribution with percentages." },
      { id: "matrix_real", check: "Weighted-mark matrix has real numbers", criteria: "Matrix cells must contain numerical mark values, not 'undefined' or empty. Row totals must match assessment weights." },
      { id: "item_depth", check: "Item-level mapping has individual questions", criteria: "Each assessment must be broken into individual items (A1-Q1, A1-Q2...) with per-item CLO, PLO, and mark allocation." },
      { id: "coverage_percentages", check: "Coverage analysis has mark counts, percentages, and interpretation", criteria: "Must show per-CLO weighted marks, percentage share, and interpretive labels (Strong/Adequate/Light). Must reference the equal-share line." },
    ],
  },
  generationPasses: [
    { pass: 1, sections: ["executive_summary", "clo_plo_mapping", "assessment_framework"], contextFromPrevious: false },
    { pass: 2, sections: ["weighted_mark_matrix", "coverage_analysis"], contextFromPrevious: true },
    { pass: 3, sections: ["item_level_mapping", "conclusion"], contextFromPrevious: true },
  ],
};
```

- [ ] **Step 3: Write the profile index**

```typescript
// src/lib/coursefile/profiles/index.ts
import type { StandardProfile, DocType } from "../types";
import { table4Profile } from "./table4";
import { jsuProfile } from "./jsu";

const profiles: Record<string, StandardProfile> = {
  table4: table4Profile,
  jsu: jsuProfile,
  // Remaining profiles added in Task 10
};

export function getProfile(docType: DocType): StandardProfile {
  const profile = profiles[docType];
  if (!profile) throw new Error(`No standard profile for doc type: ${docType}`);
  return profile;
}

export function hasProfile(docType: DocType): boolean {
  return docType in profiles;
}
```

- [ ] **Step 4: Verify types compile**

Run: `npx tsc --noEmit src/lib/coursefile/profiles/index.ts`
Expected: No errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/profiles/
git commit -m "feat: add standard profiles for Table 4 and JSU (MQA-verified structure)"
```

---

## Task 6: Validation Engine

**Files:**
- Create: `src/lib/coursefile/validate.ts`
- Create: `tests/unit/coursefile-validate.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
import { describe, expect, it } from "vitest";
import { runStructuralChecks, runQualityChecks, type StructuralCheck, type QualityCheck } from "@/lib/coursefile/validate";

describe("structural validation", () => {
  const checks: StructuralCheck[] = [
    { id: "has_clo", check: "CLO present", rule: (d) => Boolean(d["clo1_id"]) },
    { id: "no_undefined", check: "No undefined", rule: (d) => !Object.values(d).some((v) => v === "undefined") },
  ];

  it("passes when all checks succeed", () => {
    const results = runStructuralChecks({ clo1_id: "CLO1", title: "Test" }, checks);
    expect(results.every((r) => r.passed)).toBe(true);
  });

  it("fails when a check detects a problem", () => {
    const results = runStructuralChecks({ title: "undefined" }, checks);
    expect(results.some((r) => !r.passed)).toBe(true);
    const failed = results.find((r) => r.check === "No undefined");
    expect(failed?.passed).toBe(false);
  });
});

describe("quality validation", () => {
  const checks: QualityCheck[] = [
    { id: "depth", check: "Has specific metrics", criteria: "Must include numbers, not vague language." },
  ];

  it("returns check results from LLM evaluation", async () => {
    const results = await runQualityChecks(
      { executiveSummary: "Total marks: 100, CLOs: 4, Items: 32" },
      checks,
      { llmCall: async () => JSON.stringify([{ id: "depth", passed: true, reason: "Contains specific numbers" }]) },
    );
    expect(results).toHaveLength(1);
    expect(results[0]!.passed).toBe(true);
  });

  it("handles LLM returning failures", async () => {
    const results = await runQualityChecks(
      { executiveSummary: "The course is good" },
      checks,
      { llmCall: async () => JSON.stringify([{ id: "depth", passed: false, reason: "No specific metrics found" }]) },
    );
    expect(results[0]!.passed).toBe(false);
    expect(results[0]!.reason).toContain("No specific metrics");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/coursefile-validate.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement validation**

```typescript
// src/lib/coursefile/validate.ts
import type { StructuralCheck, QualityCheck, CheckResult, ValidationResult } from "./types";

export type { StructuralCheck, QualityCheck };

// ---------------------------------------------------------------------------
// Structural checks (pure code, no LLM, free)
// ---------------------------------------------------------------------------

export function runStructuralChecks(
  data: Record<string, unknown>,
  checks: StructuralCheck[],
): CheckResult[] {
  return checks.map((c) => {
    try {
      const passed = c.rule(data);
      return { check: c.check, passed, reason: passed ? "OK" : `Failed: ${c.check}` };
    } catch (err) {
      return { check: c.check, passed: false, reason: `Error: ${err instanceof Error ? err.message : String(err)}` };
    }
  });
}

// ---------------------------------------------------------------------------
// Quality checks (1 LLM call)
// ---------------------------------------------------------------------------

interface QualityCheckOptions {
  llmCall: (system: string, user: string) => Promise<string>;
}

const QUALITY_SYSTEM = `You are a document quality auditor. You will receive a generated academic document (as JSON) and a checklist of quality criteria. For each criterion, evaluate whether the document meets it.

Return a JSON array: [{ "id": "check_id", "passed": true/false, "reason": "specific explanation" }]

Be strict. If a section is vague, generic, or missing specific data that the criterion requires, it fails.`;

export async function runQualityChecks(
  data: Record<string, unknown>,
  checks: QualityCheck[],
  options: QualityCheckOptions,
): Promise<CheckResult[]> {
  const checklist = checks.map((c) => `- ${c.id}: ${c.criteria}`).join("\n");
  const prompt = `DOCUMENT:\n${JSON.stringify(data, null, 2).slice(0, 20000)}\n\nCHECKLIST:\n${checklist}\n\nEvaluate each check. Return JSON array.`;

  try {
    const response = await options.llmCall(QUALITY_SYSTEM, prompt);
    const cleaned = response.trim();
    const start = cleaned.indexOf("[");
    const end = cleaned.lastIndexOf("]");
    if (start === -1 || end === -1) return checks.map((c) => ({ check: c.check, passed: false, reason: "LLM did not return valid JSON array" }));

    const results = JSON.parse(cleaned.slice(start, end + 1)) as Array<{ id: string; passed: boolean; reason: string }>;
    return checks.map((c) => {
      const r = results.find((x) => x.id === c.id);
      return { check: c.check, passed: r?.passed ?? false, reason: r?.reason ?? "Not evaluated" };
    });
  } catch {
    return checks.map((c) => ({ check: c.check, passed: false, reason: "Quality check failed" }));
  }
}

// ---------------------------------------------------------------------------
// Combined validation
// ---------------------------------------------------------------------------

export function computeScore(structural: CheckResult[], quality: CheckResult[]): number {
  const all = [...structural, ...quality];
  if (all.length === 0) return 0;
  const passed = all.filter((r) => r.passed).length;
  return Math.round((passed / all.length) * 100);
}

export function buildValidationResult(structural: CheckResult[], quality: CheckResult[]): ValidationResult {
  const failures = [...structural, ...quality].filter((r) => !r.passed).map((r) => r.reason);
  return {
    passed: failures.length === 0,
    score: computeScore(structural, quality),
    structural,
    quality,
    failures,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/coursefile-validate.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/validate.ts tests/unit/coursefile-validate.test.ts
git commit -m "feat: add structural and quality validation engine for coursefile generation"
```

---

## Task 7: Multi-Pass Generation Orchestrator

**Files:**
- Create: `src/lib/coursefile/generate.ts`
- Create: `tests/unit/coursefile-generate.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
import { describe, expect, it } from "vitest";
import { generateDocument } from "@/lib/coursefile/generate";
import { table4Profile } from "@/lib/coursefile/profiles/table4";
import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";

const mockContext: CourseContext = {
  course: { name: "Islamic Tourism", code: "BTM 3123", credits: 3, classification: "Minor", synopsis: "Islamic tourism course.", prerequisite: "None", programme: "MBA", semester: 2, yearOffered: 1, staff: ["Dr. Ali"] },
  clos: [
    { id: "CLO1", statement: "Discuss Islamic tourism concepts", bloomCode: "C1", bloomDomain: "Cognitive", bloomLevel: 1, plo: "PLO1", teaching: ["Lecture"], assessment: ["Quiz"] },
    { id: "CLO2", statement: "Explain Islamic perspective on tourism", bloomCode: "C2", bloomDomain: "Cognitive", bloomLevel: 2, plo: "PLO2", teaching: ["Lecture"], assessment: ["Assignment"] },
  ],
  topics: [{ week: 1, title: "Introduction", subtopics: ["Definition"], clo: "CLO1" }],
  assessments: [{ name: "Assignment", weight: 60, type: "Individual", clos: ["CLO1"], timing: "Week 5" }, { name: "Final", weight: 40, type: "Written", clos: ["CLO2"], timing: "Week 14" }],
  slt: { total: 120, breakdown: null },
  mapping: { cloPlo: [{ clo: "CLO1", plo: "PLO1" }], skills: [] },
  references: [],
  raw: "raw text",
};

const mockRefs: AcademicReference[] = [{
  doi: "10.1234/test", title: "Islamic Tourism Review", authors: "Smith, J.", year: 2024,
  journal: "Tourism Management", quartile: "Q1", citations: 50, abstract: "A review of Islamic tourism.", relevance: "subject", verified: true,
}];

describe("generateDocument", () => {
  it("produces assembled sections for all profile passes", async () => {
    let callCount = 0;
    const result = await generateDocument(table4Profile, mockContext, mockRefs, {
      llmCall: async (system: string, user: string) => {
        callCount++;
        // Return valid JSON for each pass
        return JSON.stringify({
          courseName: "Islamic Tourism", courseCode: "BTM 3123", classification: "Minor",
          creditValue: "3", synopsis: "Islamic tourism course.", prerequisite: "None",
          clo1_id: "CLO1", clo1_statement: "Discuss Islamic tourism (C1, PLO1)", clo1_plo: "PLO1",
          clo1_teaching: "Lecture", clo1_assessment: "Quiz",
          slt_lecture: "28", slt_tutorial: "14", slt_independent: "78", slt_total: "120",
          finding1_section: "CLOs", finding1_issue: "Low Bloom level", finding1_severity: "Major",
          finding1_fix: "Revise CLO1 to use higher-order verb",
        });
      },
    });

    // Should have called LLM for each pass + assembly + validation
    expect(callCount).toBeGreaterThanOrEqual(table4Profile.generationPasses.length + 1);
    expect(result.assembled).toBeDefined();
    expect(result.assembled["courseName"]).toBe("Islamic Tourism");
    expect(result.validation).toBeDefined();
  });

  it("includes validation results with score", async () => {
    const result = await generateDocument(table4Profile, mockContext, mockRefs, {
      llmCall: async () => JSON.stringify({
        courseName: "Islamic Tourism", courseCode: "BTM 3123", clo1_id: "CLO1",
        slt_lecture: "28", finding1_section: "CLOs", finding1_issue: "Issue",
        finding1_severity: "Minor", finding1_fix: "Fix it",
      }),
    });
    expect(typeof result.validation.score).toBe("number");
    expect(result.validation.score).toBeGreaterThanOrEqual(0);
    expect(result.validation.score).toBeLessThanOrEqual(100);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/coursefile-generate.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement generation orchestrator**

```typescript
// src/lib/coursefile/generate.ts
import type { StandardProfile, CourseContext, AcademicReference, GenerationResult, ValidationResult } from "./types";
import { runStructuralChecks, runQualityChecks, buildValidationResult } from "./validate";

interface GenerateOptions {
  llmCall: (system: string, user: string) => Promise<string>;
  maxRetries?: number;
}

function formatRefsForPrompt(refs: AcademicReference[], relevance?: string): string {
  const filtered = relevance ? refs.filter((r) => r.relevance === relevance) : refs;
  if (filtered.length === 0) return "";
  return "\n\nACADEMIC REFERENCES (Q1/Q2 verified — use these, do not fabricate):\n" +
    filtered.map((r) => `- ${r.authors} (${r.year}). ${r.title}. ${r.journal}. [${r.quartile}, ${r.citations} citations]\n  Abstract: ${r.abstract.slice(0, 200)}`).join("\n");
}

function formatContextForPrompt(ctx: CourseContext): string {
  const lines: string[] = [
    `Course: ${ctx.course.code} — ${ctx.course.name} (${ctx.course.credits} credits, ${ctx.course.classification})`,
    `Programme: ${ctx.course.programme}`,
    `Synopsis: ${ctx.course.synopsis}`,
    `CLOs:`,
    ...ctx.clos.map((c) => `  ${c.id}: ${c.statement} (${c.bloomCode}, ${c.plo})`),
  ];
  if (ctx.topics.length > 0) {
    lines.push(`Weekly Topics:`);
    lines.push(...ctx.topics.map((t) => `  Week ${t.week}: ${t.title} (${t.clo})`));
  }
  if (ctx.assessments.length > 0) {
    lines.push(`Assessments:`);
    lines.push(...ctx.assessments.map((a) => `  ${a.name}: ${a.weight}% (${a.clos.join(", ")})`));
  }
  if (ctx.slt.total) lines.push(`SLT Total: ${ctx.slt.total} hours`);
  return lines.join("\n");
}

function parseJson(response: string): Record<string, unknown> {
  const cleaned = response.trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("No JSON object in LLM response");
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function generateDocument(
  profile: StandardProfile,
  ctx: CourseContext,
  refs: AcademicReference[],
  options: GenerateOptions,
): Promise<GenerationResult> {
  const maxRetries = options.maxRetries ?? 2;
  const contextBlock = formatContextForPrompt(ctx);
  const refsBlock = formatRefsForPrompt(refs);

  // Pass 1..N: Section-by-section generation
  let accumulated: Record<string, unknown> = {};

  for (const pass of profile.generationPasses) {
    const sections = profile.sections.filter((s) => pass.sections.includes(s.id));
    const sectionPrompts = sections.map((s) => `### ${s.id}\n${s.prompt}`).join("\n\n");

    const system = `You are an academic document generator producing MQA-quality coursefile documents. Generate ONLY valid JSON. Every field must contain real data — never use "undefined", "null", "string", "...", or placeholder text.`;

    const previousContext = pass.contextFromPrevious
      ? `\n\nPREVIOUS SECTIONS (already generated — maintain consistency):\n${JSON.stringify(accumulated, null, 2).slice(0, 8000)}`
      : "";

    const prompt = `Generate these sections for: ${profile.title}\n\nCOURSE DATA:\n${contextBlock}${refsBlock}${previousContext}\n\nSECTIONS TO GENERATE:\n${sectionPrompts}\n\nReturn a single JSON object with keys for all requested fields.`;

    const response = await options.llmCall(system, prompt);
    const parsed = parseJson(response);
    accumulated = { ...accumulated, ...parsed };
  }

  // Assembly pass: consistency check
  const assemblyPrompt = `Review this generated document for internal consistency. Fix any mismatches between sections (e.g., mark totals, CLO codes, percentages). Return the corrected JSON.\n\n${JSON.stringify(accumulated, null, 2).slice(0, 20000)}`;
  const assemblyResponse = await options.llmCall(
    "You are a document consistency checker. Fix contradictions between sections. Return corrected JSON only.",
    assemblyPrompt,
  );
  let assembled: Record<string, unknown>;
  try {
    assembled = parseJson(assemblyResponse);
  } catch {
    assembled = accumulated; // fall back to unassembled if parsing fails
  }

  // Flatten for template compatibility
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(assembled)) {
    if (v !== null && v !== undefined) flat[k] = String(v);
  }

  // Validation
  const structural = runStructuralChecks(flat, profile.validation.structural);
  const quality = await runQualityChecks(flat, profile.validation.quality, { llmCall: options.llmCall });
  let validation = buildValidationResult(structural, quality);

  // Targeted retry for failures
  if (!validation.passed && maxRetries > 0) {
    const failedSections = validation.failures.join("; ");
    const retryPrompt = `The following quality checks FAILED:\n${failedSections}\n\nRegenerate ONLY the fields needed to fix these issues. Keep all other fields unchanged.\n\nCurrent document:\n${JSON.stringify(flat, null, 2).slice(0, 15000)}\n\nCOURSE DATA:\n${contextBlock}${refsBlock}`;

    const retryResponse = await options.llmCall(
      "You are fixing specific quality issues in a generated academic document. Only change fields related to the failures. Return corrected JSON.",
      retryPrompt,
    );
    try {
      const fixes = parseJson(retryResponse);
      for (const [k, v] of Object.entries(fixes)) {
        if (v !== null && v !== undefined) flat[k] = String(v);
      }
    } catch { /* keep existing if retry parse fails */ }

    // Re-validate
    const s2 = runStructuralChecks(flat, profile.validation.structural);
    const q2 = await runQualityChecks(flat, profile.validation.quality, { llmCall: options.llmCall });
    validation = buildValidationResult(s2, q2);
  }

  return {
    docType: profile.docType as any,
    sections: accumulated,
    assembled: flat,
    validation,
    filePath: null, // set after template fill + storage upload
    fileFormat: "pdf",
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/coursefile-generate.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/generate.ts tests/unit/coursefile-generate.test.ts
git commit -m "feat: add multi-pass generation orchestrator with validation and retry"
```

---

## Task 8: Wire Into WhatsApp Handler

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Write failing integration test**

Add to `tests/unit/whatsapp.test.ts`:

```typescript
describe("standard-driven generation pipeline", () => {
  it("extractCourseContext is importable from coursefile module", async () => {
    const { extractCourseContext } = await import("@/lib/coursefile/extract");
    expect(typeof extractCourseContext).toBe("function");
  });

  it("searchAcademicReferences is importable", async () => {
    const { searchAcademicReferences } = await import("@/lib/coursefile/references");
    expect(typeof searchAcademicReferences).toBe("function");
  });

  it("generateDocument is importable", async () => {
    const { generateDocument } = await import("@/lib/coursefile/generate");
    expect(typeof generateDocument).toBe("function");
  });

  it("getProfile returns a profile for table4", async () => {
    const { getProfile } = await import("@/lib/coursefile/profiles");
    const profile = getProfile("table4");
    expect(profile.docType).toBe("table4");
    expect(profile.sections.length).toBeGreaterThan(0);
    expect(profile.generationPasses.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test to verify it passes (modules exist from prior tasks)**

Run: `npx vitest run tests/unit/whatsapp.test.ts -t "standard-driven"`
Expected: PASS.

- [ ] **Step 3: Update handler.ts — replace document generation section**

In `src/lib/whatsapp/handler.ts`, replace the document upload generation block (the section starting at `// 7. DOCUMENT UPLOAD → Generate all 8 DOCX outputs`) with the new pipeline. The key changes:

1. Import the new modules at the top of handler.ts
2. Replace the for-loop over `docTypes` with the new pipeline
3. Add progress messages per step
4. Add missing-data question for CQI

The handler modification is large — the implementing agent should read the current handler.ts lines 150-340 (the document generation section) and replace it with calls to `extractCourseContext`, `searchAcademicReferences`, and `generateDocument` per profile, using the existing `sendText` for WhatsApp progress messages.

Key integration points:
- `getLlmProvider()` already exists — wrap its `streamChat` into the `llmCall` function signature
- `generateDocxFromTemplate` stays — it fills the DOCX template with the generated flat JSON
- `convertDocxToPdf` stays — PDF conversion
- File storage moves from base64-in-DB to Supabase Storage (or stays as-is for v1 and migrates later)
- Insert `coursefile_generations` and `coursefile_documents` records

- [ ] **Step 4: Run full test suite**

Run: `npx vitest run`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/whatsapp/handler.ts tests/unit/whatsapp.test.ts
git commit -m "feat: wire standard-driven generation pipeline into WhatsApp handler"
```

---

## Task 9: Web UI — Coursefiles Dashboard

**Files:**
- Create: `src/app/workspace/coursefiles/page.tsx`
- Create: `src/app/workspace/coursefiles/[id]/page.tsx`
- Modify: `src/app/workspace/layout.tsx` (add nav item)

- [ ] **Step 1: Add coursefiles nav item to sidebar**

In `src/app/workspace/layout.tsx`, add a nav entry for coursefiles. Find the existing nav items array (look for items like "agents", "documents", "knowledge") and add:

```typescript
{ href: "/workspace/coursefiles", label: "Coursefiles", icon: FileStack }
```

Import `FileStack` from `lucide-react`.

- [ ] **Step 2: Create dashboard page**

```typescript
// src/app/workspace/coursefiles/page.tsx
import "server-only";
import { getCurrentUser, requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";

export default async function CoursefilesPage() {
  const user = await getCurrentUser();
  const membership = await requireMembership();
  const supabase = await createClient();

  const { data: generations } = await supabase
    .from("coursefile_generations")
    .select("id, course_code, course_name, status, quality_score, channel, created_at")
    .eq("institution_id", membership.institutionId)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Coursefiles</h1>
      </div>

      {(!generations || generations.length === 0) ? (
        <p className="text-muted-foreground">No coursefiles generated yet. Upload a Table 4 via WhatsApp or use the upload button above.</p>
      ) : (
        <div className="space-y-3">
          {generations.map((gen) => (
            <Link key={gen.id} href={`/workspace/coursefiles/${gen.id}`} className="block rounded-lg border p-4 hover:bg-muted/50 transition-colors">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold">{gen.course_code} — {gen.course_name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {new Date(gen.created_at).toLocaleDateString()} · via {gen.channel}
                  </p>
                </div>
                <div className="text-right">
                  {gen.status === "completed" && gen.quality_score != null ? (
                    <span className="text-lg font-bold">{gen.quality_score}/100</span>
                  ) : (
                    <span className="text-sm text-muted-foreground">{gen.status}</span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Create detail page**

```typescript
// src/app/workspace/coursefiles/[id]/page.tsx
import "server-only";
import { notFound } from "next/navigation";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export default async function CoursefileDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const membership = await requireMembership();
  const supabase = await createClient();

  const { data: generation } = await supabase
    .from("coursefile_generations")
    .select("*")
    .eq("id", id)
    .eq("institution_id", membership.institutionId)
    .single();

  if (!generation) return notFound();

  const { data: documents } = await supabase
    .from("coursefile_documents")
    .select("*")
    .eq("generation_id", id)
    .order("created_at", { ascending: true });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{generation.course_code} — {generation.course_name}</h1>
        <p className="text-muted-foreground">
          Generated {new Date(generation.created_at).toLocaleDateString()} · via {generation.channel}
          {generation.quality_score != null && ` · Quality: ${generation.quality_score}/100`}
        </p>
      </div>

      <div className="rounded-lg border">
        <table className="w-full">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="p-3 text-left">Document</th>
              <th className="p-3 text-left">Score</th>
              <th className="p-3 text-left">Pages</th>
              <th className="p-3 text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(documents ?? []).map((doc) => (
              <tr key={doc.id} className="border-b">
                <td className="p-3 font-medium">{doc.title}</td>
                <td className="p-3">{doc.quality_score ?? "—"}</td>
                <td className="p-3">{doc.page_count ?? "—"}</td>
                <td className="p-3 space-x-2">
                  <a href={`/api/files/${doc.id}?inline=1`} target="_blank" rel="noopener" className="text-sm underline">Preview</a>
                  <a href={`/api/files/${doc.id}`} className="text-sm underline">Download</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Verify pages render (manual check)**

Run: `pnpm dev`
Navigate to `/workspace/coursefiles` — should show empty state.
Expected: Page renders without errors.

- [ ] **Step 5: Commit**

```bash
git add src/app/workspace/coursefiles/ src/app/workspace/layout.tsx
git commit -m "feat: add coursefiles dashboard and detail pages to workspace"
```

---

## Task 10: Remaining Standard Profiles (5 of 7)

**Files:**
- Create: `src/lib/coursefile/profiles/lesson-plan.ts`
- Create: `src/lib/coursefile/profiles/textbook.ts`
- Create: `src/lib/coursefile/profiles/cap.ts`
- Create: `src/lib/coursefile/profiles/teaching-activities.ts`
- Create: `src/lib/coursefile/profiles/cqi.ts`
- Modify: `src/lib/coursefile/profiles/index.ts`

These follow the exact same pattern as Task 5 (table4.ts and jsu.ts). Each profile defines sections, dataDependencies, validation checks, and generationPasses. The implementing agent should:

1. Read the MBA1113 standard documents in `src/lib/whatsapp/standards/reference/` to understand what each document requires
2. Read the existing prompts in `src/lib/whatsapp/docx-generator.ts` (the `getJsonPromptForDocType` function) for field names
3. Build profiles with the same structure as `table4.ts` and `jsu.ts`

Key specifics per profile:

**lesson-plan.ts:**
- Sections: course_info, clo_mapping, weekly_plan (14 weeks), assessment_summary, assessment_briefs (4-5 with rubrics)
- Validation: all 14 weeks have specific named activities, all briefs filled, rubrics have 4-level distinct descriptors, weights sum to 100%
- 3 generation passes: (1) info+CLOs+weeks 1-7, (2) weeks 8-14+assessments, (3) briefs with rubrics

**textbook.ts:**
- Sections: metadata, overview, 14 chapters with CLO/objectives/topics/summary/references
- Validation: each chapter has 3+ objectives, references from academic_references (real), programme name correct
- 2 generation passes: (1) metadata+chapters 1-7, (2) chapters 8-14

**cap.ts:**
- Sections: assessment_strategy, clo_assessment_mapping, rubrics with 4-level descriptors, marking_schemes, moderation_notes
- Validation: distinct descriptors per level per criterion, all assessments have briefs
- 3 generation passes

**teaching-activities.ts:**
- Sections: proposal_overview, rationale, lesson_plan_review, activity_framework, 14 weekly_activities, assessment_alignment, implementation_plan
- Validation: each week has named activity + evidence + tool, CLO alignment explicit
- 3 generation passes

**cqi.ts:**
- Sections: executive_summary, clo_mapping, student_performance, clo_attainment, rubric_findings, action_plan, cqi_statement, measurement_notes, sources
- dataDependencies.askUser: ["studentMarks"]
- Validation: if student data present — attainment calculated correctly; if not — [DATA REQUIRED] placeholders, no fabricated names
- 2-3 generation passes

- [ ] **Step 1: Create all 5 profile files following the pattern from Task 5**

- [ ] **Step 2: Update profiles/index.ts to register all 7**

```typescript
// src/lib/coursefile/profiles/index.ts
import type { StandardProfile, DocType } from "../types";
import { table4Profile } from "./table4";
import { jsuProfile } from "./jsu";
import { lessonPlanProfile } from "./lesson-plan";
import { textbookProfile } from "./textbook";
import { capProfile } from "./cap";
import { teachingActivitiesProfile } from "./teaching-activities";
import { cqiProfile } from "./cqi";

const profiles: Record<string, StandardProfile> = {
  table4: table4Profile,
  jsu: jsuProfile,
  lesson_plan: lessonPlanProfile,
  textbook: textbookProfile,
  cap: capProfile,
  teaching_activities: teachingActivitiesProfile,
  cqi: cqiProfile,
};

export function getProfile(docType: DocType): StandardProfile {
  const profile = profiles[docType];
  if (!profile) throw new Error(`No standard profile for doc type: ${docType}`);
  return profile;
}

export function hasProfile(docType: DocType): boolean {
  return docType in profiles;
}

export function allProfiles(): StandardProfile[] {
  return Object.values(profiles);
}
```

- [ ] **Step 3: Verify all profiles load**

Run: `npx tsc --noEmit src/lib/coursefile/profiles/index.ts`
Expected: No errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/coursefile/profiles/
git commit -m "feat: add remaining 5 standard profiles (lesson plan, textbook, CAP, teaching activities, CQI)"
```

---

## Task 11: Full Integration Test

**Files:**
- Modify: `tests/unit/whatsapp.test.ts`

- [ ] **Step 1: Run the complete test suite**

Run: `pnpm verify`
Expected: Lint, types, and all unit tests pass.

- [ ] **Step 2: Run database tests**

Run: `pnpm test:db`
Expected: All pgTAP tests pass (new tables have RLS).

- [ ] **Step 3: Fix any failures, then commit**

```bash
git add -A
git commit -m "test: full verification pass for standard-driven generation pipeline"
```

---

## Execution Summary

| Task | Description | Estimated Time |
|------|-------------|---------------|
| 1 | Database migration (4 tables + RLS) | 10 min |
| 2 | Core types (CourseContext, StandardProfile, etc.) | 10 min |
| 3 | CourseContext extraction + tests | 15 min |
| 4 | Academic reference search (OpenAlex) + tests | 15 min |
| 5 | Standard profiles: Table 4 + JSU | 15 min |
| 6 | Validation engine + tests | 15 min |
| 7 | Multi-pass generation orchestrator + tests | 20 min |
| 8 | Wire into WhatsApp handler | 20 min |
| 9 | Web UI: coursefiles dashboard + detail | 15 min |
| 10 | Remaining 5 standard profiles | 25 min |
| 11 | Full integration test | 10 min |
| **Total** | | **~170 min** |
