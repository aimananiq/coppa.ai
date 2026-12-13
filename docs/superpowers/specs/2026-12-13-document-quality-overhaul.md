# Document Quality Overhaul — Design Spec

**Date:** 2026-12-13
**Status:** Draft
**Priority:** P0 — current output quality is unacceptable for MQA submission

## Problem

Coursefile.ai's 7 generated documents are structurally broken. A side-by-side comparison with IUC's MQA-passing MBA1113 coursefile reveals:

- **Table 4**: Not an MQA form at all — it's an analytical report with blank fields. Missing the SLT grid entirely.
- **Lesson Plan**: Weekly plan table has headers but zero data rows. Rubric descriptors are empty cells.
- **JSU**: Good analysis as prose, but no tables — a Table of Specifications with no tables.
- **CAP**: 3 prose paragraphs vs IUC's 40-page, 16-chapter document.
- **CQI**: Triggers misfiring (shows 0% when data exists). Tables empty.
- **Teaching Activities**: The only good output — specific activities, tools, evidence.

### Root Causes

8 systemic issues in the generation pipeline:

1. **No JSON schema given to LLM** — the LLM guesses key names for each section. The DOCX builder expects specific keys. When they don't match, tables are empty.
2. **Prefix mismatch** — builder appends `_table`, `_table_rows`, `_components` suffixes that the LLM doesn't know about.
3. **Flatten destroys structure** — `flattenSections()` converts nested JSON to flat `Record<string, string>`, then `extractArray()` tries to reconstruct arrays via regex. Lossy and fragile.
4. **Profile `type`/`columns` metadata never used** — marked as `"table"` with column names but neither the LLM prompt nor the builder reads them.
5. **No output examples** — LLM invents JSON structure each run. Different models/runs produce different keys.
6. **Builder expects impossible nesting** — assessment brief rubrics need 4-level key hierarchy (`assessment_briefs_{N}_rubric_{M}_levels_Excellent`) that the LLM cannot produce without explicit instruction.
7. **Prose rendered as single paragraph** — `renderTextWithTables()` exists but only used for Teaching Activities.
8. **No MQA form templates** — the builder creates generic academic reports, not actual MQA form layouts.

## Goal

Each of the 7 document types produces output that matches or exceeds IUC's MQA-passing quality standard:
- Table 4 follows the actual MQA form format with all 13 sections
- Tables are populated with data, not empty headers
- Charts are included where IUC has them
- Structure matches what QA officers expect

## Architecture

### New pipeline design

```
Profile (defines sections + JSON schema per section)
  ↓
Generation prompt (includes JSON schema + 2-row example)
  ↓
LLM returns structured JSON (validated against schema)
  ↓
Structured JSON passed to builder (NOT flattened)
  ↓
Builder renders using MQA-template layout functions
  ↓
QuickChart.io for charts
  ↓
DOCX output
```

### Key changes

**1. Profile defines output schema per section**

```typescript
interface SectionSpec {
  id: string;
  type: "prose" | "table" | "matrix";
  required: boolean;
  prompt: string;
  // NEW: explicit output schema
  outputSchema: {
    // For table type: array of objects with these keys
    columns?: Array<{ key: string; label: string }>;
    // For prose type: just a string field
    field?: string;
    // Example output (2-3 rows) included in LLM prompt
    example?: unknown;
  };
  // Existing fields
  minFields?: string[];
  dataDependencies?: { required: string[]; optional: string[]; askUser?: string[] };
  validation?: { structural: ValidationRule[]; quality: QualityCheck[] };
}
```

**2. Generation prompt includes schema**

Instead of "Generate a 14-week plan", the prompt becomes:

```
Section "weekly_plan" (table):
Generate a 14-week teaching plan.

Output as a JSON array with these exact keys:
[
  { "week": 1, "topic": "...", "subtopics": "...", "clo": "CLO1", "teaching_activity": "...", "student_preparation": "...", "assessment_milestone": "..." },
  { "week": 2, ... }
]

Example (first 2 rows):
[
  { "week": 1, "topic": "Introduction to OB", "subtopics": "History, scope, relevance", "clo": "CLO1", "teaching_activity": "Interactive lecture and guided discussion", "student_preparation": "Read Chapter 1", "assessment_milestone": "Assessment briefing" },
  { "week": 2, "topic": "Personality and Values", "subtopics": "Big Five, MBTI, values framework", "clo": "CLO1", "teaching_activity": "Case exercise and personality inventory", "student_preparation": "Complete self-assessment", "assessment_milestone": "Tutorial" }
]
```

**3. Builder receives structured JSON (not flattened)**

Replace `flattenSections()` + `extractArray()` pattern with direct structured access:

```typescript
// OLD (broken):
const data: Record<string, string> = flattenSections(llmOutput);
const rows = extractArray(data, "weekly_plan"); // regex matching

// NEW:
const data: Record<string, unknown> = llmOutput;
const rows = data["weekly_plan"] as Array<Record<string, string>>; // direct access
```

**4. MQA form template functions**

Each document type gets a dedicated template builder that produces the correct MQA form layout:

- `buildTable4Form(courseContext, generatedData)` — 13 numbered sections with SLT grid
- `buildLessonPlanForm(courseContext, generatedData)` — weekly table + assessment briefs with rubrics
- `buildJsuReport(courseContext, generatedData)` — structured tables + charts
- `buildCapDocument(courseContext, generatedData)` — multi-chapter structure (initially 7 chapters, expandable to 16)
- `buildCqiReport(courseContext, generatedData)` — tables with [DATA REQUIRED] placeholders + charts

## Document-by-Document Specifications

### 1. Table 4 — MQA Form Format

Must produce the actual MQA Table 4 form with 13 numbered sections:

| Section | Content | Data Source |
|---|---|---|
| 1 | Course Name, Code, Classification | CourseContext.course |
| 2 | Synopsis | CourseContext.course.synopsis |
| 3 | Academic Staff | LLM or [TO VERIFY] |
| 4 | Semester/Year | [TO VERIFY] |
| 5 | Credit Value | CourseContext.course.credits |
| 6 | Prerequisites | CourseContext.course.prerequisite |
| 7 | CLOs with Bloom codes + PLO mapping | CourseContext.clos + mapping |
| 8 | CLO-PLO mapping matrix (tick grid) + teaching/assessment methods | CourseContext.clos + assessments |
| 9 | Transferable Skills | LLM generated |
| 10 | **SLT Distribution Grid** (14 weeks × L/T/P/O columns) + CA/FA hours + totals + percentages | CourseContext.slt + topics |
| 11 | Special Requirements | LLM or blank |
| 12 | References | CourseContext.references |
| 13 | Additional Information | LLM or blank |

The SLT grid (Section 10) is the most critical — it must show weekly hour allocation across teaching modes with subtotals.

### 2. Lesson Plan — Weekly Table + Assessment Briefs

Must produce:
- Course header table (code, title, credit, prerequisite)
- CLO-PLO mapping table with teaching/assessment methods
- **14-week lesson plan table** (Week, Topic, Subtopics, CLO, Activities, Student Preparation, Milestone) — ALL 14 ROWS POPULATED
- Assessment summary table (4 assessments with weight, week, CLOs)
- **4 Assessment Briefs** each with:
  - Metadata table (purpose, submission, evidence)
  - **Complete rubric** with criteria, weights, and 4-level descriptors (Excellent/Good/Satisfactory/Weak)
  - Academic integrity statement

### 3. JSU — Structured Tables + Charts

Must produce:
- Executive summary with key metrics
- CLO-PLO mapping table
- Assessment framework table (components, weights, raw basis, item count)
- **Assessment-to-CLO weighted-mark matrix** (heatmap-style)
- CLO weighted-mark distribution with bar chart
- **Item-level mapping tables** per assessment (item, topic, CLO, PLO, raw marks, weighted marks)
- Conclusion with CQI implications

### 4. CAP — Initially 7 Chapters (expandable to 16 for Pro)

Default output (all tiers):
- Chapter 1: Assessment Governance (purpose, philosophy, alignment, governance flow)
- Chapter 2: Course Information (profile, synopsis, graduate attributes)
- Chapter 3: Constructive Alignment (CLO-PLO mapping, activity matrix, weekly matrix)
- Chapter 4: Assessment Blueprint (schedule, weightage, timeline, blueprint, distribution chart)
- Chapter 5: Analytic Rubrics (4 rubrics with criteria, weights, 4-level descriptors)
- Chapter 6: Assessment Blueprint by CLO (per-CLO spec pages)
- Chapter 7: PLO Measurement (direct/indirect matrices, achievement matrix)

Pro toggle (Chapters 8-16 as empty templates):
- Chapters 8-15: Marker Calibration, Internal/External Moderation, Sample Evidence, Analytics, CQI Loop, FAC Report, Senate Report
- Appendices A-N

### 5. CQI — Fix Data Pipeline + Tables

Fix triggers:
- T2 (assessment weight): must read actual assessment weights, not 0%
- T8 (topic weeks): must read actual topic count, not 0
- T6 (credit value): must read actual credits, not 0

Add tables:
- Student performance summary (with [DATA REQUIRED] placeholders)
- CLO attainment table (with [DATA REQUIRED])
- Rubric-level findings table
- CQI action plan table (Issue, Evidence, Action, Target)

Add charts:
- Assessment attainment bar chart (with benchmark line)
- CLO attainment bar chart

### 6. Teaching Activities — Keep Current Quality

Already good. Minor improvements:
- Ensure weekly activities reference correct CLO codes from CourseContext
- Add learning domain classification per activity

### 7. Textbook — Review Separately

Not compared in this audit. Review in a future cycle.

## Implementation Strategy

### Phase 1: Fix data binding (highest impact, lowest effort)
- Add JSON schema + examples to each profile's section prompts
- Include column keys explicitly in the LLM prompt
- Fix `extractArray` prefix mismatches in the DOCX builder

### Phase 2: Structured JSON pipeline
- Replace `flattenSections()` with direct structured JSON passing
- Update builder functions to access data directly (not via regex)
- Add Zod schemas for LLM output validation per section

### Phase 3: MQA form templates
- Build Table 4 form renderer (13 numbered sections + SLT grid)
- Build lesson plan renderer (weekly table + rubrics)
- Build JSU renderer (structured tables + charts)
- Build CAP renderer (7-chapter structure)
- Build CQI renderer (tables + charts + triggers)

### Phase 4: Charts
- SLT distribution pie chart (Table 4)
- Assessment weight bar chart (CAP)
- CLO weight distribution (JSU)
- CLO attainment with benchmark (CQI)
- PLO radar chart (CAP — Pro only)
- Weekly curriculum heatmap (CAP — Pro only)

## Success Criteria

Each generated document must:
1. Follow MQA form/template format (not free-form prose)
2. Have all tables populated with data (no empty rows)
3. Include charts where IUC has them
4. Score ≥90/100 on our quality scoring
5. Be accepted by a QA officer as a valid first draft for the coursefile

## Out of Scope

- Expanded CAP (Chapters 8-16) — toggled separately by admin
- New document types (demographic, assessment briefs, teaching notes) — separate spec
- Student data integration for CQI — requires mark upload feature
- HWCG architecture — separate spec
