# Standard-Driven Coursefile Generation — Design Spec

**Date:** 2026-12-06
**Status:** Approved
**Approach:** C — Standard-driven generation with multi-pass LLM, academic grounding, and validation

## Problem

The WhatsApp bot generates 7 coursefile documents from an uploaded Table 4, but output quality is ~40-50/100 compared to MQA-verified standards. Issues: "undefined" fields, fabricated references, shallow analysis (one-liners instead of item-level mappings), generic activities ("Lecture, tutorials"), no quality gate. The MBA1113 standard documents passed MQA verification at IUC — the generated output must match that depth and rigour for any course.

## Goal

A user uploads a Table 4 (PDF/DOCX/XLSX) via WhatsApp or web. The system generates 7 coursefile documents scoring 85-95/100 against MQA-verified structural standards, grounded in real Q1 academic references, with zero fabricated data. Missing data (e.g., student marks for CQI) is requested from the user, not invented.

## Economics

| Item | Value |
|------|-------|
| LLM model | GPT-4o-mini via OpenRouter (`openai/gpt-4o-mini`) |
| Cost per generation | ~RM0.57 (~34 calls) |
| Academic search | Free (OpenAlex) |
| Subscription: Basic | RM9.90/mo, 2 generations included |
| Subscription: Pro | RM19.90/mo, 5 generations included |
| Subscription: Team | RM49.90/mo, 15 generations included |
| Profit at Basic (typical 1 gen/mo) | ~RM9.33 |
| Infrastructure change | None — same Dominion2 server |
| Cache storage | ~20-40 KB per course topic, negligible |

## Architecture Overview

```
User uploads Table 4 (WhatsApp or Web)
       |
[1] EXTRACT --- single LLM call ---> CourseContext (Zod-validated)
       |
[2] VALIDATE INPUT --- code check ---> Ask user for missing data
       |
[3] SEARCH --- OpenAlex API ---> Q1 academic references (cached 30 days)
       |
[4] GENERATE --- per document:
       |   Standard Profile (structure blueprint)
       |   + CourseContext (extracted data)
       |   + Academic References (Q1 papers)
       |       |
       |   Pass 1: Section-by-section (2-4 LLM calls)
       |   Pass 2: Assembly + consistency (1 LLM call)
       |   Pass 3: Validation against checklist (1 LLM call + code checks)
       |       |
       |   FAIL? --> Targeted regeneration (max 2 retries)
       |
[5] DELIVER --- Template fill -> PDF -> Send via WhatsApp / show on Web
```

## 1. Standard Profiles

Each of the 7 document types has a JSON profile stored in `src/lib/whatsapp/standards/profiles/`. Profiles are derived from the MBA1113 MQA-verified standards — they define structure and rules, not content.

A profile defines:
- **Required sections** with minimum depth expectations
- **Required tables** with column structure
- **Data dependencies** (what input data each section needs)
- **Validation rules** (structural checks run as code, quality checks run as LLM call)

### Profile structure

```typescript
interface StandardProfile {
  docType: string;                    // "jsu", "lesson_plan", etc.
  title: string;                     // "JSU and CLO-PLO Analysis"
  sections: SectionSpec[];
  dataDependencies: {
    required: string[];              // fields that must exist in CourseContext
    optional: string[];              // fields that enhance output if present
    askUser: string[];               // fields to request from user if missing
  };
  validation: {
    structural: StructuralCheck[];   // automated, no LLM
    quality: QualityCheck[];         // LLM-evaluated
  };
  generationPasses: PassSpec[];      // how to split generation into focused calls
}

interface SectionSpec {
  id: string;
  required: boolean;
  type: "prose" | "table" | "matrix" | "list";
  columns?: string[];               // for table/matrix types
  minFields?: string[];             // fields that must be non-empty
  prompt: string;                   // instruction for LLM generation
}

interface StructuralCheck {
  id: string;
  check: string;                    // human-readable
  rule: string;                     // code-evaluable expression
}

interface QualityCheck {
  id: string;
  check: string;
  criteria: string;                 // what the LLM evaluates
}

interface PassSpec {
  pass: number;
  sections: string[];               // section IDs to generate in this pass
  contextFromPrevious: boolean;     // include output from earlier passes
}
```

### Documents and their profiles

| Document | Sections | Generation Passes | Key Validations |
|----------|----------|-------------------|-----------------|
| Table 4 Improvement | Course info, synopsis, CLOs with Bloom codes, CLO-PLO matrix, SLT breakdown by delivery mode, compliance findings with severity | 2 | SLT breakdown present (not just total), compliance findings have severity + fix |
| Textbook Outline | Metadata, book overview, 14 chapters with CLO, objectives, topics, summary, real references | 2 | Each chapter has 3+ objectives, references from academic_references cache |
| Lesson Plan | Course info, CLO mapping, 14-week plan with specific activities, 4-5 assessments, 4-5 assessment briefs with rubrics (4-level, distinct descriptors) | 3 | All 14 weeks have specific named activities, ALL briefs filled (no "undefined"), rubrics have 4 levels with distinct descriptors, weights sum to 100% |
| JSU CLO-PLO Analysis | Executive summary with metrics, CLO-PLO mapping with Bloom/MQF, assessment framework, weighted-mark matrix, coverage analysis with percentages, item-level mapping with marks, conclusion | 3 | Matrix is a real table, item-level mapping has individual marks, coverage has per-CLO percentages + interpretation |
| Course Assessment Plan | Assessment strategy, CLO-assessment mapping, rubrics with criteria and 4-level descriptors, marking schemes, moderation notes | 3 | Rubric criteria have distinct descriptors per level, all assessments have briefs |
| Teaching Activities | Proposal overview, rationale, lesson plan review, activity framework, 14 weekly activities with named method + expected evidence + tool, assessment alignment, implementation plan | 3 | Each week has a named activity (not generic), evidence specified, CLO alignment explicit |
| CQI Report | Executive summary, CLO mapping, student performance, CLO attainment, rubric-level findings, action plan, CQI statement, measurement notes, sources | 2-3 | If student data: attainment calculated correctly. If not: template with [DATA REQUIRED] placeholders, no fabricated student names or marks |

## 2. CourseContext Extraction

A single LLM call extracts the uploaded Table 4 into a structured, Zod-validated object. This is the source of truth for all subsequent generation.

```typescript
interface CourseContext {
  course: {
    name: string;
    code: string;
    credits: number;
    classification: string;
    synopsis: string;
    prerequisite: string;
    programme: string;
    semester: number | null;
    yearOffered: number | null;
    staff: string[];
  };
  clos: Array<{
    id: string;
    statement: string;
    bloomCode: string;
    bloomDomain: string;
    bloomLevel: number;
    plo: string;
    teaching: string[];
    assessment: string[];
  }>;
  topics: Array<{
    week: number;
    title: string;
    subtopics: string[];
    clo: string;
  }>;
  assessments: Array<{
    name: string;
    weight: number;
    type: string;
    clos: string[];
    timing: string;
  }>;
  slt: {
    total: number | null;
    breakdown: Record<string, number> | null;
  };
  mapping: {
    cloPlo: Array<{ clo: string; plo: string }>;
    skills: string[];
  };
  references: string[];
  raw: string;
}
```

**Key principle:** Extract ONLY what is explicitly in the document. Use null for anything not present. Do not infer or invent. Separation of extraction (factual) from generation (creative).

### Input validation

After extraction, code checks for completeness:

| Check | If missing | Action |
|-------|-----------|--------|
| Assessment weights sum to 100% | Weights don't add up | Ask user via WhatsApp/web |
| CLOs have Bloom codes | Missing taxonomy levels | Ask user |
| Weekly topics present | No topics found | Ask user |
| Student marks (for CQI) | Not in Table 4 | Ask user; allow "skip" for template output |
| At least 1 CLO | No CLOs found | Reject: "Could not find CLOs in your document" |

## 3. Academic Reference Discovery

After extraction, before generation, the system finds real Q1 academic papers to ground all outputs. No fabricated references.

### Search strategy

Three targeted queries per course:
1. **Subject matter** — the course topic (e.g., "Islamic tourism development")
2. **Pedagogy** — teaching methodology for that discipline (e.g., "tourism education active learning")
3. **Assessment** — assessment design in that field (e.g., "outcome-based assessment higher education")

### Q1 filtering via OpenAlex

```
Priority 1: Q1 journals, 10+ citations, within 5 years
Priority 2: Q1 journals, any citations, within 10 years
Priority 3: Q2 journals, 20+ citations, within 5 years (fallback if Q1 sparse)
```

Target: 8-12 verified Q1/Q2 references per course.

For niche topics with limited Q1 results, Q2 is accepted as fallback. Output labels the mix: "8 Q1, 3 Q2".

### Verification

DOI existence check via `HEAD https://doi.org/{doi}`. Confirms the paper is real. No paid dependencies.

### Caching

```sql
create table academic_references (
  topic_key text primary key,
  results jsonb not null,
  paper_count integer not null default 0,
  q1_count integer not null default 0,
  created_at timestamptz default now(),
  expires_at timestamptz default now() + interval '30 days'
);
```

Readable by all tenants (shared cache, no tenant data). ~20-40 KB per topic. At 5,000 unique topics: ~200 MB. Negligible.

### Reference data structure

```typescript
interface AcademicReference {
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
```

### Reference usage per document type

| Document | Reference subset |
|----------|-----------------|
| Table 4 Improvement | Subject matter (for references section) |
| Textbook Outline | Subject matter (chapter references) |
| Lesson Plan | Subject + pedagogy (activities, delivery) |
| JSU CLO-PLO | Assessment (mapping methodology) |
| CAP | Assessment (rubric design grounding) |
| Teaching Activities | Pedagogy (activity design) |
| CQI Report | Assessment (CQI methodology) |

### API stack

| Service | Role | Cost | Required |
|---------|------|------|----------|
| OpenAlex | Search + Q1 filter + abstracts | Free forever | Yes |
| Scite | Verify not retracted | Free tier | Optional |
| DOI.org | HEAD request to confirm existence | Free | Fallback |

No paid dependencies. Fully free.

## 4. Multi-Pass Generation

Each document generated in focused passes guided by the standard profile, not one massive JSON dump.

### Per-document flow

```
Standard Profile (sections, rules)
+ CourseContext (extracted data)
+ Academic References (relevant subset)
       |
Pass 1: Section-by-section (2-4 LLM calls, each handling 2-4 sections)
       |
Pass 2: Assembly + cross-reference consistency (1 LLM call)
       |
Pass 3: Validation (structural checks as code + quality checks as 1 LLM call)
       |
FAIL? -> Targeted regeneration of failed sections only (max 2 retries)
       |
Template fill -> PDF
```

### Pass 1 — Section generation

Each call generates 2-4 sections. Each call receives:
1. Standard profile requirements for those sections
2. CourseContext data
3. Relevant academic references
4. Output from previous calls (so sections cross-reference consistently)

Example for JSU (3 calls):

| Call | Sections | Key output |
|------|----------|-----------|
| 1 | Executive summary + CLO-PLO mapping + interpretation | Metrics, CLO table with Bloom/MQF, mapping interpretation |
| 2 | Assessment framework + weighted-mark matrix + coverage analysis | Component table, marks-per-CLO matrix, per-CLO percentages with CQI interpretation |
| 3 | Item-level mapping (A1-A4) + conclusion | Question-level CLO mapping with mark allocations, findings, source documents |

### Pass 2 — Assembly

One call receives all sections, checks internal consistency:
- Mark allocations in matrix match item-level mappings
- Executive summary metrics match actual counts
- CLO codes consistent throughout
- Academic references cited consistently

### Pass 3 — Validation (see Section 5)

### Token budget

Each call: ~12K input tokens, ~4K output. Well within model limits. Compared to current approach (25K input, truncated output), each call is focused and produces deeper content.

### Generation calls per document

| Document | Pass 1 calls | Pass 2 | Pass 3 | Total |
|----------|-------------|--------|--------|-------|
| Table 4 Improvement | 2 | 1 | 1 | 4 |
| Textbook Outline | 2 | 1 | 1 | 4 |
| Lesson Plan | 3 | 1 | 1 | 5 |
| JSU CLO-PLO | 3 | 1 | 1 | 5 |
| CAP | 3 | 1 | 1 | 5 |
| Teaching Activities | 3 | 1 | 1 | 5 |
| CQI Report | 2 | 1 | 1 | 4 |
| **Total** | **18** | **7** | **7** | **~32** |

Plus 1 extraction call + 1 academic ref processing = ~34 calls total.

### CQI missing data handling

```
Before generating CQI:
  if no studentMarks in CourseContext:
    WhatsApp: "To generate a CQI report, I need student assessment marks.
              Please send an Excel file with scores, or reply 'skip' for
              a CQI template without student data."
    Web: Show file upload form in the generation page
    
    If skip: generate CQI with [DATA REQUIRED] placeholders
    If file sent: extract marks, proceed with real attainment analysis
```

## 5. Validation Layer

The quality gate that ensures output meets MQA structure before delivery. This is what distinguishes Approach C.

### Structural checks (automated, free)

Code-based checks run on the assembled JSON before template fill:

- All required sections present
- Assessment weights sum to 100%
- Every CLO appears in at least one assessment mapping
- Matrix row totals match assessment weights
- No "undefined", "null", "string", "..." in any field value
- All DOIs in references resolve
- No empty tables or placeholder text

### Quality checks (1 LLM call per document)

The LLM receives the assembled document JSON + the standard profile's quality checklist and scores each check PASS or FAIL with reason.

Example checks:
- Executive summary has specific metrics (not vague paragraphs)
- Coverage analysis has per-CLO mark counts AND percentages AND interpretation
- Item-level mapping has individual question/criterion marks
- Rubric criteria have distinct 4-level descriptors (not copy-paste or one-word)
- Interpretation paragraphs reference specific numbers from the analysis

### Validation result

```typescript
interface ValidationResult {
  passed: boolean;
  score: number;              // 0-100
  structural: CheckResult[];
  quality: CheckResult[];
  failures: string[];
}

interface CheckResult {
  check: string;
  passed: boolean;
  reason: string;
}
```

### Failure handling

Only failed sections get regenerated — not the whole document:

```
Validation fails:
  "Coverage analysis is a single generic paragraph"
  "Item-level mapping missing mark allocations for A3"
       |
Targeted regeneration call:
  Input: CourseContext + existing good sections + failure reasons
  Prompt: "Regenerate ONLY these sections, fixing: [reasons]"
       |
Re-validate failed sections only
       |
Max 2 retry rounds, then deliver with warnings
```

## 6. Data Model

Generated outputs live in the existing COPPA.ai multi-tenant system. WhatsApp is a channel, not a separate system.

### User linking

```
WhatsApp user sends first message
  -> Lookup by phone in auth.users
  -> Not found: create pending user (phone, default institution, lecturer role)
  -> Later: user claims account on web (sign up + verify phone -> history transfers)
```

### New tables

```sql
create table coursefile_generations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id),
  user_id uuid not null references auth.users(id),
  course_code text not null,
  course_name text not null,
  course_context jsonb not null,
  academic_refs jsonb,
  status text not null default 'pending',
  quality_score integer,
  channel text not null default 'whatsapp',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table coursefile_documents (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null references coursefile_generations(id),
  institution_id uuid not null references institutions(id),
  doc_type text not null,
  title text not null,
  file_path text not null,
  file_format text not null default 'pdf',
  file_size integer,
  page_count integer,
  quality_score integer,
  validation_results jsonb,
  metadata jsonb,
  created_at timestamptz default now()
);

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id),
  user_id uuid not null references auth.users(id),
  tier text not null,
  generations_included integer not null,
  generations_used integer not null default 0,
  period_start timestamptz not null,
  period_end timestamptz not null,
  status text not null default 'active',
  created_at timestamptz default now()
);
```

All tables have `institution_id` with RLS policies scoping to user's institution. Generated files stored in Supabase Storage at `coursefiles/{institution_id}/{generation_id}/{doc_type}.pdf`.

### RLS policies

- `coursefile_generations`: users see own within their institution
- `coursefile_documents`: scoped via institution_id
- `academic_references`: readable by all (shared cache, no tenant data)
- `subscriptions`: users see own

## 7. Web UI

New pages added to existing `/workspace/` in the COPPA.ai web app. Uses existing layout, components, auth, and RLS.

### New routes

```
/workspace/coursefiles              -- Dashboard: list all generations
/workspace/coursefiles/[id]         -- Detail: 7 documents with preview/download/regenerate
/workspace/settings/subscription   -- Subscription tier management
```

### Dashboard features

- List all generations with course name, quality score, document count, date, channel
- Upload Table 4 via drag-drop (triggers same pipeline as WhatsApp)
- Subscription usage indicator (e.g., "3/5 generations used this month")

### Detail view features

- Course metadata summary with extracted CourseContext
- 7 documents table: title, quality score, page count, actions (preview/download/regenerate)
- Inline PDF preview
- Download as PDF or DOCX
- Regenerate single document (re-runs that document's generation passes)
- Quality report: detailed validation breakdown per document

### Upload via web flow

Same pipeline as WhatsApp: Extract -> Validate (questions shown as in-page form) -> Search refs -> Generate (progress via SSE/polling) -> Display results.

## 8. WhatsApp Flow Update

Updated conversation flow with progress updates and missing-data questions.

```
USER: [sends Table 4]

BOT: Document received. Analysing...

BOT: Extracted: BTM 3123 - Islamic Tourism (3 credits)
     * 3 CLOs (CLO1: C1/PLO1, CLO2: C2/PLO2, CLO3: A3/PLO9)
     * 14 weekly topics
     * 5 assessments (Quiz 10%, Assignment 20%, Group 20%, Midterm 10%, Final 40%)
     
     To generate your CQI Report, I need student assessment marks.
     Send an Excel file with scores, or reply "skip" for a blank template.

USER: skip

BOT: Finding Q1 academic references for Islamic Tourism...
     Found 11 papers (8 Q1, 3 Q2)

BOT: Generating 7 coursefile documents to MQA standard. This takes 3-5 minutes.

BOT: 1/7 Table 4 Improvement... done (95/100)
BOT: 2/7 Textbook Outline... done (92/100)
     ... (progress per document)

BOT: COURSEFILE.AI - COMPLETE OUTPUT
     Course: BTM 3123 - Islamic Tourism
     Quality: 7/7 passed (avg 91/100)
     References: 11 verified Q1/Q2 papers
     
     [7 download links]
     
     CQI Report generated as template - send student marks for full analysis.
```

## 9. Scope

### v1 (this spec)

- 7 standard profiles extracted from MBA1113 standards
- CourseContext extraction with Zod validation
- OpenAlex Q1 reference search + cache
- Multi-pass generation (GPT-4o-mini, ~34 calls per upload)
- Structural + quality validation with targeted retry
- Updated WhatsApp flow with progress and missing-data questions
- Data model: `coursefile_generations`, `coursefile_documents`, `academic_references`, `subscriptions`
- File storage in Supabase Storage (not base64 in DB)
- Web: `/workspace/coursefiles` dashboard + `/workspace/coursefiles/[id]` detail
- Web: upload via drag-drop

### v2+ (deferred)

- In-browser document editor
- Subscription billing automation (Stripe/ToyyibPay)
- Phone-to-account OTP linking
- WhatsApp payment flow
- Migration of existing 545 generated_files
- Collaboration / shared editing
- Model upgrade path (4o-mini -> Haiku -> 4o)
- Regenerate single section (v1: whole document only)
- Download all as ZIP
- MQA compliance checker for existing coursefiles (upload and score without generating)
