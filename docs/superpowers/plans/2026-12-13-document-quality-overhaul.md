# Document Quality Overhaul — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the generation pipeline so all 7 document types produce MQA-quality output with populated tables, correct form formats, and charts — matching IUC's MQA-passing standard.

**Architecture:** Replace the broken flatten→regex pipeline with a schema-driven approach: each profile section defines its exact JSON output schema with key names, the LLM prompt includes the schema + examples, and the DOCX builder receives structured JSON directly instead of flat key-value pairs. Each document type gets a dedicated MQA-template builder function.

**Tech Stack:** TypeScript, Zod, `docx` library, QuickChart.io, DeepSeek v4.1 Flash

**Spec:** `docs/superpowers/specs/2026-12-13-document-quality-overhaul.md`

---

### Task 1: Add output schemas to SectionSpec type

**Files:**
- Modify: `src/lib/coursefile/types.ts`
- Test: `tests/unit/coursefile-types.test.ts`

- [ ] **Step 1: Update SectionSpec interface**

In `src/lib/coursefile/types.ts`, find the `SectionSpec` interface (around line 104) and replace it with:

```typescript
export interface OutputColumn {
  key: string;    // exact JSON key the LLM must use
  label: string;  // human-readable label for DOCX table header
}

export interface SectionSpec {
  id: string;
  required: boolean;
  type: "prose" | "table" | "matrix" | "list";
  /** For table/matrix: exact columns the LLM must output. Builder uses these for table headers. */
  outputColumns?: OutputColumn[];
  /** For prose: the JSON key name for the text content. */
  outputKey?: string;
  /** Example output (2-3 rows for tables, 1 paragraph for prose). Included in LLM prompt. */
  outputExample?: unknown;
  minFields?: string[];
  prompt: string;
}
```

- [ ] **Step 2: Write test**

```typescript
// tests/unit/coursefile-types.test.ts — add to existing file
import { type SectionSpec } from "@/lib/coursefile/types";

describe("SectionSpec", () => {
  it("accepts outputColumns and outputExample", () => {
    const spec: SectionSpec = {
      id: "test",
      required: true,
      type: "table",
      outputColumns: [
        { key: "week", label: "Week" },
        { key: "topic", label: "Topic" },
      ],
      outputExample: [{ week: 1, topic: "Intro" }],
      prompt: "Generate a weekly plan",
    };
    expect(spec.outputColumns).toHaveLength(2);
    expect(spec.outputColumns![0]!.key).toBe("week");
  });
});
```

- [ ] **Step 3: Run tests and commit**

```bash
pnpm vitest run tests/unit/coursefile-types.test.ts
git add src/lib/coursefile/types.ts tests/unit/coursefile-types.test.ts
git commit -m "feat: add outputColumns/outputExample to SectionSpec"
```

---

### Task 2: Update generation prompt to include JSON schemas

**Files:**
- Modify: `src/lib/coursefile/generate.ts`

- [ ] **Step 1: Create `buildSectionPromptWithSchema` function**

In `generate.ts`, add a new function that builds section prompts including the JSON schema:

```typescript
/** Build section prompt with explicit output schema and example. */
function buildSectionPromptWithSchema(section: SectionSpec): string {
  const parts: string[] = [`Section "${section.id}" (${section.type}): ${section.prompt}`];

  if (section.type === "table" && section.outputColumns && section.outputColumns.length > 0) {
    const keys = section.outputColumns.map((c) => `"${c.key}"`).join(", ");
    parts.push(`\nOutput as JSON key "${section.id}" containing an array of objects with these exact keys: [${keys}]`);
  } else if (section.type === "prose") {
    const key = section.outputKey ?? section.id;
    parts.push(`\nOutput as JSON key "${key}" containing a string with the full text.`);
  }

  if (section.outputExample) {
    parts.push(`\nExample output:\n${JSON.stringify({ [section.id]: section.outputExample }, null, 2)}`);
  }

  return parts.join("");
}
```

- [ ] **Step 2: Replace the old section prompt builder**

Find the line (around 183-185):
```typescript
const sectionPrompts = passeSections
  .map((s) => `Section "${s.id}" (${s.type}): ${s.prompt}`)
  .join("\n\n");
```

Replace with:
```typescript
const sectionPrompts = passeSections
  .map((s) => buildSectionPromptWithSchema(s))
  .join("\n\n");
```

- [ ] **Step 3: Update the system prompt to enforce key naming**

Replace `GENERATION_SYSTEM` (line 151-152):

```typescript
const GENERATION_SYSTEM =
  "You are an academic document generator producing MQA-quality coursefile documents for Malaysian higher education institutions. " +
  "Generate ONLY valid JSON. Use the EXACT key names specified in the section instructions — do not rename, abbreviate, or restructure them. " +
  "Every table section must contain ALL rows with real data — never return empty arrays or placeholder rows. " +
  "Every prose section must contain substantive paragraphs — never return empty strings.";
```

- [ ] **Step 4: Remove flattenSections call and pass structured JSON to builder**

Find where `flattenSections` is called in the pipeline. In `generate.ts`, the `assembled` object is returned as `GenerationResult.assembled`. Check the type:

```typescript
export interface GenerationResult {
  assembled: Record<string, unknown>;  // Keep as structured JSON — do NOT flatten
  validation: ValidationResult;
  retriesUsed: number;
}
```

The flattening happens later when the DOCX builder receives it. We'll fix that in Task 5.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/generate.ts
git commit -m "feat: generation prompts include JSON schema + exact key names"
```

---

### Task 3: Add output schemas to Table 4 profile

**Files:**
- Modify: `src/lib/coursefile/profiles/table4.ts`

- [ ] **Step 1: Read the current profile and add schemas**

Read `src/lib/coursefile/profiles/table4.ts`. For each section, add `outputColumns` and `outputExample`. The Table 4 has sections like `course_information`, `clos`, `slt_distribution`, etc.

For the `clos` section:
```typescript
{
  id: "clos",
  required: true,
  type: "table",
  outputColumns: [
    { key: "id", label: "CLO" },
    { key: "statement", label: "Outcome Statement" },
    { key: "bloomCode", label: "Bloom Code" },
    { key: "bloomDomain", label: "Domain" },
    { key: "plo", label: "Mapped PLO" },
    { key: "teaching", label: "Teaching Methods" },
    { key: "assessment", label: "Assessment Methods" },
  ],
  outputExample: [
    { id: "CLO1", statement: "Apply organisational behaviour theories to workplace challenges", bloomCode: "C4", bloomDomain: "Cognitive", plo: "PLO1", teaching: "Lecture, Case discussion", assessment: "Assignment, Presentation" },
  ],
  // ... rest of section spec
}
```

For the `slt_distribution` section:
```typescript
{
  id: "slt_distribution",
  required: true,
  type: "table",
  outputColumns: [
    { key: "week", label: "Week" },
    { key: "topic", label: "Topic" },
    { key: "lecture", label: "L" },
    { key: "tutorial", label: "T" },
    { key: "practical", label: "P" },
    { key: "other", label: "O" },
    { key: "online", label: "Online" },
    { key: "independent", label: "Independent" },
    { key: "total", label: "Total" },
  ],
  outputExample: [
    { week: 1, topic: "Introduction to OB", lecture: 2, tutorial: 1, practical: 0, other: 0, online: 1, independent: 4, total: 8 },
    { week: 2, topic: "Personality and Values", lecture: 2, tutorial: 1, practical: 0, other: 0, online: 1, independent: 4, total: 8 },
  ],
  // ... rest
}
```

Add similar schemas for ALL sections in the Table 4 profile.

- [ ] **Step 2: Commit**

```bash
git add src/lib/coursefile/profiles/table4.ts
git commit -m "feat: Table 4 profile with output schemas and examples"
```

---

### Task 4: Add output schemas to remaining 4 profiles

**Files:**
- Modify: `src/lib/coursefile/profiles/lesson-plan.ts`
- Modify: `src/lib/coursefile/profiles/jsu.ts`
- Modify: `src/lib/coursefile/profiles/cap.ts`
- Modify: `src/lib/coursefile/profiles/cqi.ts`

- [ ] **Step 1: Lesson Plan profile**

Add schemas for: `weekly_plan` (14 rows), `assessment_summary` (4 rows), `assessment_briefs` (4 objects with nested rubric arrays).

The `weekly_plan` section:
```typescript
outputColumns: [
  { key: "week", label: "Week" },
  { key: "topic", label: "Topic" },
  { key: "subtopics", label: "Subtopics" },
  { key: "clo", label: "CLO" },
  { key: "teaching_activity", label: "Teaching & Learning Activity" },
  { key: "student_preparation", label: "Student Preparation" },
  { key: "assessment_milestone", label: "Assessment Milestone" },
],
outputExample: [
  { week: 1, topic: "Introduction to OB", subtopics: "History, scope, relevance", clo: "CLO1", teaching_activity: "Interactive lecture and guided discussion", student_preparation: "Read Chapter 1", assessment_milestone: "Assessment briefing" },
],
```

The `assessment_briefs` section:
```typescript
outputColumns: [
  { key: "name", label: "Assessment" },
  { key: "weight", label: "Weight (%)" },
  { key: "week", label: "Submission Week" },
  { key: "clos", label: "CLOs" },
  { key: "type", label: "Type" },
  { key: "purpose", label: "Purpose & Task" },
  { key: "submission_requirements", label: "Submission Requirements" },
  { key: "rubric", label: "Rubric Criteria" },
],
outputExample: [{
  name: "Assignment",
  weight: 20,
  week: 5,
  clos: "CLO1, CLO2",
  type: "Individual analytical report",
  purpose: "Students analyse a real organisational issue using OB theories.",
  submission_requirements: "2000-word report, APA format, Turnitin submission",
  rubric: [
    { criterion: "Problem identification", weight: 15, excellent: "Complex issue precisely defined and contextualised", good: "Clear issue and relevant context", satisfactory: "Issue identified with limited depth", weak: "Unclear or inaccurate problem" },
    { criterion: "Theory application", weight: 25, excellent: "Critical integration of multiple relevant theories", good: "Accurate application of appropriate theories", satisfactory: "Basic application with limited integration", weak: "Minimal or incorrect theory use" },
  ]
}],
```

- [ ] **Step 2: JSU profile**

Add schemas for: `clo_plo_mapping` (table), `assessment_framework` (table), `weighted_mark_matrix` (table), `item_level_mapping` (table), `coverage_analysis` (prose), `conclusion` (prose).

- [ ] **Step 3: CAP profile**

Add schemas for all sections. For the rubric sections, use the same nested rubric structure as lesson plan assessment briefs.

- [ ] **Step 4: CQI profile**

Add schemas for: `clo_plo_mapping` (table), `student_performance` (table with [DATA REQUIRED]), `clo_attainment` (table), `rubric_findings` (table), `action_plan` (table with Issue/Evidence/Action/Target), `cqi_statement` (prose), `measurement_notes` (prose).

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/profiles/
git commit -m "feat: all 5 profiles with output schemas and examples"
```

---

### Task 5: Update DOCX builder to use structured JSON

**Files:**
- Modify: `src/lib/document-generation/docx-builder.ts`

This is the largest task. The builder currently uses `extractArray(data, prefix)` with regex matching on flattened keys. We need to change it to read structured JSON directly.

- [ ] **Step 1: Add structured data access helpers**

At the top of `docx-builder.ts`, add helpers that read from structured JSON:

```typescript
/** Get an array from structured data by section ID. */
function getSection(data: Record<string, unknown>, sectionId: string): unknown[] {
  const value = data[sectionId];
  if (Array.isArray(value)) return value;
  return [];
}

/** Get a prose string from structured data by section ID. */
function getProse(data: Record<string, unknown>, sectionId: string): string {
  const value = data[sectionId];
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) {
    // Try common sub-keys: text, content, body
    const obj = value as Record<string, unknown>;
    for (const key of ["text", "content", "body", sectionId]) {
      if (typeof obj[key] === "string") return obj[key] as string;
    }
    // Last resort: stringify
    return JSON.stringify(value);
  }
  return "";
}

/** Get a cell value from a row object, trying multiple key variants. */
function cell(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const v = row[key];
    if (v !== undefined && v !== null) return String(v);
  }
  return "";
}
```

- [ ] **Step 2: Rewrite `buildTable4Content` to use structured access**

Replace the existing Table 4 builder with one that uses `getSection()` and renders the MQA form format with 13 numbered sections:

The builder should:
1. Render Section 1-6 from `CourseContext` (not from LLM output — this data comes from extraction)
2. Render Section 7 (CLOs) from `CourseContext.clos` — build a proper table
3. Render Section 8 (CLO-PLO mapping matrix) from `CourseContext.clos` and `CourseContext.mapping`
4. Render Section 9 (Transferable Skills) from LLM data `getSection(data, "transferable_skills")`
5. Render Section 10 (SLT grid) from LLM data `getSection(data, "slt_distribution")` — this is the critical 14-week grid
6. Render Section 11-13 from LLM data or defaults

Key: Sections 1-8 use `CourseContext` data (already extracted, reliable). Sections 9-13 use LLM-generated data with schema-enforced keys.

- [ ] **Step 3: Rewrite `buildLessonPlanContent` to use structured access**

The lesson plan builder should:
1. Course header table from `CourseContext`
2. CLO-PLO mapping table from `CourseContext`
3. 14-week plan table from `getSection(data, "weekly_plan")` — iterate rows, render each week
4. Assessment summary table from `getSection(data, "assessment_summary")`
5. Assessment briefs from `getSection(data, "assessment_briefs")` — for each brief, render metadata + rubric table with 4-level descriptors

- [ ] **Step 4: Rewrite `buildJsuContent` to use structured access**

Render as structured tables:
1. Executive summary from `getProse(data, "executive_summary")`
2. CLO-PLO mapping table from `getSection(data, "clo_plo_mapping")`
3. Assessment framework table from `getSection(data, "assessment_framework")`
4. Weighted mark matrix from `getSection(data, "weighted_mark_matrix")`
5. Item-level mapping tables from `getSection(data, "item_level_mapping")`
6. Coverage analysis and conclusion as prose

- [ ] **Step 5: Rewrite `buildCapContent` to use structured access**

Render as multi-chapter document:
1. Chapter 1: Assessment Governance — prose sections
2. Chapter 2: Course Information — tables from CourseContext
3. Chapter 3: Constructive Alignment — CLO-PLO table, activity matrix, weekly matrix
4. Chapter 4: Assessment Blueprint — schedule, weightage, timeline, blueprint tables
5. Chapter 5: Rubrics — render from `getSection(data, "assessment_rubrics")` with 4-level descriptors

- [ ] **Step 6: Rewrite `buildCqiContent` to use structured access**

Fix data pipeline:
1. CLO-PLO mapping table from `getSection(data, "clo_plo_mapping")`
2. MQA triggers — use CourseContext data directly for trigger calculations (not 0% values)
3. Student performance table with [DATA REQUIRED] placeholders
4. CLO attainment table with [DATA REQUIRED] placeholders
5. Action plan table from `getSection(data, "action_plan")`
6. CQI statement and measurement notes as prose

- [ ] **Step 7: Keep `buildTeachingActivitiesContent` as-is**

This builder already works well. Only change: replace any `extractArray` calls with `getSection`.

- [ ] **Step 8: Remove `extractArray` and `val` helpers if no longer used**

Search for remaining uses of `extractArray` and `val`. If none remain, delete them.

- [ ] **Step 9: Run typecheck and tests**

```bash
pnpm typecheck
pnpm vitest run
```

- [ ] **Step 10: Commit**

```bash
git add src/lib/document-generation/docx-builder.ts
git commit -m "feat: DOCX builder uses structured JSON — no more flatten/regex"
```

---

### Task 6: Fix CQI trigger data pipeline

**Files:**
- Modify: `src/lib/coursefile/pipeline.ts`

The CQI triggers show 0% for assessment weights and 0 topic weeks because the trigger functions read from the wrong data source.

- [ ] **Step 1: Verify trigger functions receive CourseContext**

Read `src/lib/standards/triggers.ts` to understand what data `runProgrammaticTriggers` expects. Ensure it receives the full `CourseContext` with populated `assessments`, `topics`, and `course.credits`.

- [ ] **Step 2: Add debug logging for trigger inputs**

In the pipeline, before calling `runProgrammaticTriggers`, log the data being passed:

```typescript
log.info("pipeline: trigger input", {
  assessmentCount: courseContext.assessments.length,
  topicCount: courseContext.topics.length,
  credits: courseContext.course.credits,
  cloCount: courseContext.clos.length,
});
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/coursefile/pipeline.ts
git commit -m "fix: ensure CQI triggers receive full CourseContext data"
```

---

### Task 7: Add charts to JSU and CQI documents

**Files:**
- Modify: `src/lib/document-generation/docx-builder.ts`

Using the existing `tryRenderChart` function (QuickChart.io), add charts where IUC has them.

- [ ] **Step 1: Add assessment weight distribution chart to JSU**

After the weighted mark matrix table, add:

```typescript
// Assessment weight distribution bar chart
const assessNames = assessments.map(a => cell(a, "name", "assessment"));
const assessWeights = assessments.map(a => Number(cell(a, "weight", "percentage")) || 0);
if (assessNames.length > 0) {
  const chartBuf = await tryRenderChart("renderAssessmentWeightChart", assessNames, assessWeights);
  if (chartBuf) {
    content.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({ data: chartBuf, transformation: { width: 550, height: 320 }, type: "png" })],
    }));
  }
}
```

- [ ] **Step 2: Add `renderAssessmentWeightChart` to tryRenderChart**

Add a new chart type in the `tryRenderChart` function:

```typescript
if (fn === "renderAssessmentWeightChart") {
  const [labels, weights] = args as [string[], number[]];
  config = {
    type: "bar",
    data: { labels, datasets: [{ label: "Weight (%)", data: weights, backgroundColor: "#014181" }] },
    options: {
      title: { display: true, text: "Assessment Weight Distribution", fontSize: 14 },
      legend: { display: false },
      scales: { yAxes: [{ ticks: { beginAtZero: true, max: 50 } }] },
    },
  };
}
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/document-generation/docx-builder.ts
git commit -m "feat: add assessment weight chart to JSU + CQI documents"
```

---

### Task 8: Integration test with real generation

- [ ] **Step 1: Run a full generation locally or via WhatsApp**

Upload a Table 4 PDF and generate all 7 documents with the new pipeline. Verify:
- Table 4: has 13 numbered sections with SLT grid populated
- Lesson Plan: has 14 weekly rows + rubric descriptors
- JSU: has structured tables + charts
- CAP: has multi-chapter structure with tables
- CQI: has correct trigger values (not 0%) + tables
- Teaching Activities: still good
- Textbook: unchanged

- [ ] **Step 2: Compare output quality against IUC MBA1113**

Open each generated doc and visually compare against the IUC equivalent. Check:
- Tables have data (not empty)
- Correct number of rows (14 weeks, 4 assessments, etc.)
- Charts render properly
- Form structure matches MQA expectations

- [ ] **Step 3: Commit and deploy**

```bash
pnpm verify
git push fork feature/v2-improvements
# Deploy to Coolify
```

---

### Task 9: Final verification and cleanup

- [ ] **Step 1: Run full test suite**

```bash
pnpm verify
pnpm test:db
```

- [ ] **Step 2: Remove dead code**

If `flattenSections`, `extractArray`, and `val` are no longer used anywhere:
- Delete them from `generate.ts` and `docx-builder.ts`
- Remove related tests

- [ ] **Step 3: Update quality scoring**

The quality scoring may need adjustment since the LLM output structure has changed. Run scoring on a few generated documents and verify scores are still meaningful.

- [ ] **Step 4: Commit**

```bash
git commit -m "chore: remove dead flatten/extractArray helpers"
```
