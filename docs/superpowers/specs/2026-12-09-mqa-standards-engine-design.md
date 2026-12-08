# Sub-project B: MQA Standards Engine — Design Spec

**Goal:** Transform MQA COPPA standards, existing reference documents, and Malaysian university AI policies into structured, versioned JSON rulesets that feed both document generation (standards-aware prompts) and validation (hybrid clause-level scoring), pushing average quality from 86/100 to 95+/100 with full MQA traceability.

**Architecture:** Standards-as-Data approach. MQA requirements are extracted once into versioned JSON rulesets stored in `src/lib/standards/rulesets/`. At generation time, relevant clauses are injected into LLM prompts. At validation time, a hybrid scoring engine evaluates output against binary compliance checks, rubric-based quality checks, and cross-document consistency checks. Every score deduction is traceable to a specific MQA clause.

**Tech Stack:** TypeScript, Zod (schema validation), existing coursefile pipeline (`generate.ts`, `validate.ts`, `pipeline.ts`, `scoring.ts`), OpenAlex (references, already integrated), web research tools (one-time extraction).

---

## 1. Standards Data Model

### 1.1 Directory Structure

```
src/lib/standards/
  rulesets/
    mqa-coppa@1.0.0.json           # ~40 document-relevant MQA COPPA clauses (7 areas)
    ai-policy@1.0.0.json           # Malaysian university AI policy maturity model
    baseline-pedagogy@1.0.0.json   # Migrated from current ACADEMIC-RULES.md validators
  schema.ts                         # Zod schemas for ruleset JSON format
  loader.ts                         # Load, validate, filter rulesets by docType
  triggers.ts                       # 6 programmatic CQI triggers (T2, T5, T6, T7, T8, T9)
  cross-validate.ts                 # 7 cross-document consistency checks
  scoring.ts                        # Hybrid scoring engine (replaces current flat scoring)
  index.ts                          # Public API
```

### 1.2 Ruleset JSON Schema

Each ruleset file follows this structure:

```json
{
  "id": "mqa-coppa",
  "version": "1.0.0",
  "status": "draft_unverified",
  "sourceReference": "MQA COPPA 2nd Edition (2024)",
  "areas": [
    {
      "code": "A1",
      "name": "Programme Development and Delivery",
      "standards": [
        {
          "clause": "A1.1.1",
          "statement": "Programme learning outcomes must be clearly stated and aligned with MQF level descriptors",
          "docTypes": ["table4", "jsu"],
          "checkType": "binary",
          "validator": "plo_aligned_to_mqf",
          "category": "standards",
          "weight": 1
        }
      ]
    }
  ]
}
```

**Field definitions:**

| Field | Type | Description |
|---|---|---|
| `clause` | string | MQA clause reference (e.g., "A1.1.1") |
| `statement` | string | Human-readable requirement text |
| `docTypes` | DocType[] | Which document types this clause applies to |
| `checkType` | "binary" \| "rubric" | Binary = pass/fail, Rubric = 4-level (0-3) |
| `validator` | string | Function name in the validator registry |
| `category` | "structural" \| "standards" \| "quality" | Scoring category |
| `weight` | number | Relative weight within category (default 1) |

### 1.3 Zod Schema (`schema.ts`)

Validates ruleset JSON on load. Rejects rulesets with:
- Missing clause references
- Unknown docTypes
- Unknown checkTypes
- Duplicate clause IDs within a ruleset

### 1.4 Loader (`loader.ts`)

```typescript
// Load all rulesets from disk, validate with Zod
export function loadRulesets(): Ruleset[]

// Filter to clauses relevant to a specific document type
export function getClausesForDocType(docType: DocType): StandardClause[]

// Get all clauses across all rulesets
export function getAllClauses(): StandardClause[]
```

Rulesets are loaded once at startup and cached. No runtime file I/O during generation.

---

## 2. Hybrid Validation Engine

### 2.1 Scoring Model

Replaces the current flat `(passed / total) * 100` with weighted category scoring:

```
structural_score   = (passed / total) x 30    # 30% — baseline data quality
standards_score    = (passed / total) x 40    # 40% — MQA clause compliance
quality_score      = (weighted_sum / max) x 20 # 20% — pedagogical quality (rubric)
cross_doc_score    = (passed / total) x 10    # 10% — inter-document consistency
                                        ----
final_score        =                     100
```

**Rationale for weights:**
- Standards compliance (40%) is highest because MQA auditors primarily check clause adherence
- Structural (30%) is baseline — a document missing sections can't score well regardless
- Quality (20%) captures pedagogical depth that goes beyond checkbox compliance
- Cross-document (10%) is a consistency guardrail, not the primary quality signal

### 2.2 Check Result Format

```typescript
interface CheckResult {
  check: string;                                        // validator ID
  passed: boolean;                                      // binary result
  score: 0 | 1 | 2 | 3;                                // rubric score (3=Excellent, 0=Unsatisfactory)
  clause: string | null;                                // MQA clause reference
  reason: string;                                       // human-readable explanation
  category: "structural" | "standards" | "quality" | "cross_doc";
}
```

### 2.3 Rubric Quality Checks

For `checkType: "rubric"`, the LLM evaluates against a 4-level scale:

| Level | Score | Meaning |
|---|---|---|
| Excellent | 3 | Exceeds MQA requirement with specific, grounded content |
| Good | 2 | Meets MQA requirement adequately |
| Satisfactory | 1 | Partially meets requirement, gaps present |
| Unsatisfactory | 0 | Does not meet requirement |

Rubric checks apply to pedagogical quality dimensions:
- Rubric descriptor escalation (CAP, Lesson Plan)
- Activity specificity and naming (Lesson Plan, Teaching Activities)
- CQI action plan specificity (CQI)
- Reference quality and currency (Textbook, Table 4)

### 2.4 Scoring Engine (`scoring.ts`)

```typescript
export function computeHybridScore(
  structural: CheckResult[],
  standards: CheckResult[],
  quality: CheckResult[],
  crossDoc: CheckResult[],
): HybridScoreResult

interface HybridScoreResult {
  score: number;              // 0-100
  passed: boolean;            // score >= qualityTarget
  breakdown: {
    structural: number;       // 0-30
    standards: number;        // 0-40
    quality: number;          // 0-20
    crossDoc: number;         // 0-10
  };
  failures: CheckResult[];    // all failed checks with clause references
  clauseMap: Record<string, CheckResult>; // lookup by clause ID
}
```

---

## 3. Standards Research & Extraction

### 3.1 Source 1: MQA COPPA Guidelines

**Input:** MQA COPPA 2nd Edition (2024), 98 standards across 7 areas.

**Filtering criteria:** Only extract standards that can be validated from generated coursefile documents. Exclude institutional-level standards (e.g., "adequate library resources", "staff qualifications").

**Expected output:** ~35-45 document-relevant clauses in `mqa-coppa@1.0.0.json`.

**7 MQA areas and relevance:**

| Area | Name | Relevance to Coursefiles |
|---|---|---|
| A1 | Programme Development and Delivery | HIGH — CLO design, curriculum structure, delivery methods |
| A2 | Assessment of Student Learning | HIGH — assessment design, rubrics, CLO-assessment mapping |
| A3 | Student Selection and Support Services | LOW — institutional, mostly excluded |
| A4 | Academic Staff | LOW — institutional, mostly excluded |
| A5 | Educational Resources | MEDIUM — reference quality, learning materials |
| A6 | Programme Management | LOW — institutional, mostly excluded |
| A7 | Programme Monitoring, Review and CQI | HIGH — CQI triggers, quality improvement cycle |

### 3.2 Source 2: Existing Reference PDFs

Parse the 5 reference documents already in `src/lib/whatsapp/standards/reference/`:

| File | Extracts To |
|---|---|
| `cqi-standard.pdf` | CQI section requirements, trigger definitions |
| `jso-plo-clo-standard.pdf` | JSU format rules, CLO-PLO mapping requirements |
| `standard-for-course-outline-lesson-plan.pdf` | Lesson plan structure, weekly plan rules |
| `teaching-activities-standard.pdf` | Activity design requirements, evidence specifications |
| `course-assessment-plan.docx` | CAP structure, rubric requirements, moderation rules |

These supplement the MQA COPPA clauses with document-specific structural rules.

### 3.3 Source 3: Malaysian University AI Policies

Research AI policies from: UM, UKM, UTM, USM, UPM.

**Output:** `ai-policy@1.0.0.json` containing:
- Policy source references (university, document title, year)
- Concrete requirements mapped to the 5 maturity model elements
- Keywords/patterns for programmatic detection

### 3.4 Source 4: Baseline Pedagogy Migration

Migrate the 9 existing validators from `ACADEMIC-RULES.md` into `baseline-pedagogy@1.0.0.json`:

| Current Validator | New Clause ID |
|---|---|
| OUTCOME_UNMEASURABLE_VERB | BP.1.1 |
| OUTCOME_NO_MEASURABLE_VERB | BP.1.2 |
| OUTCOME_LEVEL_MISMATCH | BP.1.3 |
| OUTCOME_UNKNOWN_LEVEL | BP.1.4 |
| MAPPING_UNKNOWN_CLO | BP.2.1 |
| MAPPING_UNKNOWN_PLO | BP.2.2 |
| CLO_UNMAPPED | BP.2.3 |
| PLO_UNCOVERED | BP.2.4 |
| ASSESSMENT_TOTAL | BP.3.1 |

Status upgrades from `draft_unverified` to `verified` once MQA source references are confirmed.

---

## 4. Standards-Aware Generation

### 4.1 Prompt Injection

At generation time, relevant MQA clauses are injected into the LLM prompt as a structured block:

```xml
<mqa_standards>
You MUST comply with the following MQA requirements for this document:

[A2.1.3] Assessment methods must directly measure the stated CLOs, not proxy indicators.
[A2.2.1] Each CLO must be assessed by at least one summative assessment component.
[A1.3.2] CLO action verbs must match the declared Bloom taxonomy level.
...
</mqa_standards>
```

**Token budget:** Typically 15-25 clauses per document type, adding ~500-800 tokens to the prompt. Well within the 8192 max_tokens generation budget.

### 4.2 Integration Point

`src/lib/coursefile/generate.ts` gains one new function:

```typescript
function formatStandardsForPrompt(docType: DocType): string
```

Called alongside existing `formatContextForPrompt(ctx)` and `formatRefsForPrompt(refs)`. No changes to the multi-pass generation logic, assembly pass, or retry mechanism.

### 4.3 What Changes in Profiles

Profile files (`src/lib/coursefile/profiles/*.ts`) gain `clause` references on their existing validation checks:

```typescript
// Before:
{ check: "has_clos", rule: (d) => ..., reason: "..." }

// After:
{ check: "has_clos", clause: "A1.3.1", rule: (d) => ..., reason: "..." }
```

The generation prompts within profiles stay the same — MQA compliance instructions come from the standards loader, not from hardcoded profile text.

---

## 5. Cross-Document Consistency Checks

### 5.1 Check Definitions

| Check ID | Documents | Rule |
|---|---|---|
| `assessment_weights_match` | CAP, Lesson Plan, JSU | Assessment names and percentage weights identical across all three |
| `clo_definitions_match` | Table 4, all others | CLO IDs, statements, and Bloom codes consistent in every document |
| `weekly_topics_match` | Lesson Plan, Teaching Activities | Week numbers and topic names align between both |
| `activity_assessment_link` | Teaching Activities, CAP | Preparatory activities reference assessments that exist in CAP |
| `slt_consistent` | Table 4, Lesson Plan | SLT total hours and credit calculation match |
| `references_consistent` | Textbook, Lesson Plan | References cited in textbook chapters appear in lesson plan |
| `cqi_triggers_grounded` | CQI, all others | CQI findings reference real data from other documents |

### 5.2 Implementation

```typescript
// src/lib/standards/cross-validate.ts
export function crossValidate(
  results: Map<DocType, Record<string, unknown>>
): CheckResult[]
```

Takes assembled output of all 7 documents. Each check returns a `CheckResult` with `category: "cross_doc"`. Feeds into the 10% cross-document weight.

### 5.3 Repair Strategy

Cross-document failures trigger targeted regeneration of the less expensive document:
- JSU marks vs CAP weights mismatch → regenerate JSU (1-pass) with CAP weights as constraint
- Teaching Activities vs Lesson Plan topic mismatch → regenerate Teaching Activities (pass 2 only)
- CQI findings not grounded → regenerate CQI (pass 3 only) with other documents as evidence

The pipeline attempts one cross-doc repair cycle. If the second cross-validation still fails, the failures are reported but the documents are accepted (since individual scores may still be 95+).

---

## 6. CQI Trigger Engine

### 6.1 Programmatic Triggers

6 of 9 triggers become pure functions — no LLM involvement:

| Trigger | Function | Input | Threshold |
|---|---|---|---|
| T2: Weight imbalance | Any CLO gets <20% of total marks | `ctx.assessments` | 20% minimum per CLO |
| T5: Coverage gap | Any CLO without direct assessment | `ctx.assessments + ctx.clos` | Every CLO assessed |
| T6: SLT variance | Total SLT outside ±10% of credits x 40 | `ctx.slt + ctx.course.credits` | ±10% tolerance |
| T7: Reference currency | No references within last 5 years | `refs[]` | >0 current refs; >50% ideal |
| T8: Topic-CLO misalignment | Any CLO with <2 weeks coverage | `ctx.topics + ctx.clos` | >=2 weeks per CLO |
| T9: AI readiness | Maturity model score | CourseContext structure | 5-element scan |

### 6.2 LLM-Required Triggers

3 triggers require student data and stay LLM-judged:

| Trigger | Requirement | Without Data |
|---|---|---|
| T1: CLO attainment <65% | Student marks per CLO | `[DATA REQUIRED]` |
| T3: Rubric criterion weakness | Student rubric scores | `[DATA REQUIRED]` |
| T4: Presentation uniformity | Score frequency distribution | `[DATA REQUIRED]` |

### 6.3 Trigger Result Format

```typescript
interface TriggerResult {
  trigger: number;                              // 1-9
  status: "pass" | "flag" | "not_assessable";
  evidence: string;                             // specific data points
  finding: string;                              // what was found
  impact: string;                               // why it matters for MQA
  recommendation: string;                       // actionable improvement
  clause: string;                               // MQA clause reference
}
```

### 6.4 Integration with CQI Generation

The CQI document profile consumes trigger results as structured input:

```
Current flow:  CourseContext → LLM generates CQI analysis → validate
New flow:      CourseContext → programmatic triggers → TriggerResult[] → LLM formats into prose → validate
```

The LLM's job becomes formatting and narrative — the analysis is already done deterministically. This eliminates hallucinated CQI findings.

---

## 7. AI Policy Maturity Model

### 7.1 Maturity Levels

| Level | Score | Criteria |
|---|---|---|
| Not Ready | 0 | No AI integration evidence in course structure |
| Emerging | 1 | 1-2 of 5 elements present |
| Developing | 2 | 3-4 of 5 elements present |
| Integrated | 3 | All 5 elements present |

### 7.2 Assessment Elements

**Element 1: AI-Enhanced Learning Activities**
- Scan: `topics[].subtopics`, `assessments[].name` for AI-related terms
- Keywords: AI, machine learning, prompt engineering, ChatGPT, generative AI, AI-assisted, AI-mediated
- Source: UM AI Policy 2026, UKM GenAI Guidelines

**Element 2: Digital Competency Outcomes**
- Scan: `clos[].statement` for digital/AI/computational keywords
- Keywords: AI literacy, computational thinking, digital competency, data analytics, algorithmic
- Source: UTM Graduate Attributes Framework

**Element 3: Technology-Mediated Assessment**
- Scan: `assessments[].type`, assessment descriptions
- Keywords: AI tool, digital portfolio, online assessment, technology-enhanced, simulation
- Source: UM Assessment Guidelines for AI Era

**Element 4: Academic Integrity in AI Context**
- Scan: Course materials, references, topic descriptions
- Keywords: AI ethics, academic integrity, plagiarism detection, AI-generated content, citation policy
- Source: All 5 research universities

**Element 5: Faculty AI Readiness**
- Scan: `course.staff` notes, teaching methods
- Keywords: AI training, digital pedagogy, technology integration, AI tools in teaching
- Source: UPM Teaching & Learning Policy

### 7.3 Detection Approach

Pattern matching first (keyword/regex scan of CourseContext fields). Each element returns present/absent. The maturity level is determined by count of present elements.

---

## 8. Modified Files Summary

### New Files

| File | Purpose |
|---|---|
| `src/lib/standards/schema.ts` | Zod schemas for ruleset JSON validation |
| `src/lib/standards/loader.ts` | Load, validate, cache, filter rulesets |
| `src/lib/standards/scoring.ts` | Hybrid scoring engine with weighted categories |
| `src/lib/standards/triggers.ts` | 6 programmatic CQI triggers |
| `src/lib/standards/cross-validate.ts` | 7 cross-document consistency checks |
| `src/lib/standards/index.ts` | Public API |
| `src/lib/standards/rulesets/mqa-coppa@1.0.0.json` | MQA COPPA clauses |
| `src/lib/standards/rulesets/ai-policy@1.0.0.json` | AI policy maturity model |
| `src/lib/standards/rulesets/baseline-pedagogy@1.0.0.json` | Migrated existing validators |

### Modified Files

| File | Change |
|---|---|
| `src/lib/coursefile/generate.ts` | Add `formatStandardsForPrompt(docType)` call |
| `src/lib/coursefile/validate.ts` | Wire hybrid scoring engine, keep existing check functions |
| `src/lib/coursefile/scoring.ts` | Call new hybrid scorer instead of flat percentage |
| `src/lib/coursefile/pipeline.ts` | Add cross-validation pass after all 7 documents complete |
| `src/lib/coursefile/profiles/*.ts` | Add `clause` references to existing checks |
| `src/lib/hermes/templates/cqi-bot.md` | Reference trigger engine output |
| `docs/ACADEMIC-RULES.md` | Update ruleset status and references |

### Unchanged Files

| File | Reason |
|---|---|
| `src/lib/coursefile/extract.ts` | CourseContext extraction stays the same |
| `src/lib/coursefile/types.ts` | CourseContext schema unchanged |
| `src/lib/coursefile/references.ts` | OpenAlex search unchanged |
| `src/lib/coursefile/profiles/index.ts` | Profile registry unchanged |

---

## 9. Execution Plan

### Phase 1: Research & Extract Standards (one-time)
1. Web research: MQA COPPA 2nd Edition — extract document-relevant clauses
2. Web research: Malaysian university AI policies (UM, UKM, UTM, USM, UPM)
3. Parse existing reference PDFs into structured clause format
4. Migrate baseline-pedagogy validators
5. Commit all 3 rulesets as JSON

### Phase 2: Build Standards Module
6. Implement `schema.ts` — Zod schemas for ruleset format
7. Implement `loader.ts` — load, validate, cache, filter
8. Implement `scoring.ts` — hybrid scoring engine
9. Implement `triggers.ts` — 6 programmatic CQI triggers
10. Implement `cross-validate.ts` — 7 cross-document checks
11. Unit test all of the above

### Phase 3: Pipeline Integration
12. Integrate `formatStandardsForPrompt()` into `generate.ts`
13. Wire hybrid scoring into `validate.ts` and `scoring.ts`
14. Add cross-validation pass to `pipeline.ts`
15. Add clause references to profile checks
16. Update CQI bot template to consume trigger results

### Phase 4: Test & Iterate
17. Run full pipeline with real Table 4 (MBA1123)
18. Compare scores: old system vs new system
19. Iterate on rulesets and scoring weights until 95+/100
20. Update `ACADEMIC-RULES.md` and `PROGRESS.md`

---

## 10. Success Criteria

| Metric | Current | Target |
|---|---|---|
| Average quality score | 86/100 | 95+/100 |
| Score traceability | None — flat pass/fail | Every deduction maps to MQA clause |
| CQI trigger accuracy | LLM-dependent (may hallucinate) | 6/9 deterministic, 3/9 LLM with data guard |
| Cross-document consistency | Not checked | 7 consistency checks |
| AI readiness assessment | Generic checklist | 4-level maturity model from real policies |
| Standards versioning | `draft_unverified` | `draft_unverified` with source references (upgradeable to `verified` after SME review) |

---

## 11. Constraints & Non-Goals

**Constraints:**
- No new runtime dependencies — standards are static JSON loaded at startup
- No changes to CourseContext schema — standards engine consumes existing data
- No web scraping at runtime — all standards extracted once and committed
- Scoring weights (30/40/20/10) are initial values — tuned during Phase 4 iteration
- Rulesets start as `draft_unverified` — upgrade to `verified` requires SME review (outside this sub-project)

**Non-goals:**
- Student data collection or processing (triggers 1, 3, 4 stay `[DATA REQUIRED]`)
- MQA institutional-level standards (areas A3, A4, A6)
- Automated MQA website scraping pipeline
- Exemplar-based comparison scoring
- Real-time standards updates
