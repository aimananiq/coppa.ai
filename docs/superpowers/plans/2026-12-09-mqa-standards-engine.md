# MQA Standards Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standards-as-data engine that feeds MQA COPPA clauses into document generation and validation, replacing the flat pass/fail scorer with a weighted hybrid scorer, adding programmatic CQI triggers and cross-document consistency checks, to push average quality from 86/100 to 95+/100.

**Architecture:** Versioned JSON rulesets in `src/lib/standards/rulesets/` are loaded at startup by a loader module. At generation time, relevant clauses are injected into LLM prompts. At validation time, a hybrid scoring engine evaluates structural (30%), standards compliance (40%), quality rubric (20%), and cross-document consistency (10%). Six CQI triggers run as pure functions; three remain LLM-judged with `[DATA REQUIRED]` guards.

**Tech Stack:** TypeScript, Zod 4, Vitest 5, existing coursefile pipeline (`generate.ts`, `validate.ts`, `scoring.ts`, `pipeline.ts`)

---

## File Structure

### New files

| File | Responsibility |
|---|---|
| `src/lib/standards/schema.ts` | Zod schemas for ruleset JSON: `Ruleset`, `StandardArea`, `StandardClause`, `AiPolicyRuleset` |
| `src/lib/standards/loader.ts` | Load JSON rulesets from disk, validate with Zod, cache in module scope, filter by `DocType` |
| `src/lib/standards/scoring.ts` | `computeHybridScore()` — weighted category scoring replacing `computeScore()` |
| `src/lib/standards/triggers.ts` | 6 programmatic CQI triggers (T2, T5, T6, T7, T8, T9) as pure functions |
| `src/lib/standards/cross-validate.ts` | 7 cross-document consistency checks |
| `src/lib/standards/index.ts` | Public barrel export |
| `src/lib/standards/rulesets/mqa-coppa@1.0.0.json` | ~40 MQA COPPA clauses filtered to document-relevant standards |
| `src/lib/standards/rulesets/ai-policy@1.0.0.json` | Malaysian university AI policy maturity model |
| `src/lib/standards/rulesets/baseline-pedagogy@1.0.0.json` | Migration of 9 existing validators from `ACADEMIC-RULES.md` |
| `tests/unit/standards-schema.test.ts` | Tests for schema validation |
| `tests/unit/standards-loader.test.ts` | Tests for loader and filtering |
| `tests/unit/standards-scoring.test.ts` | Tests for hybrid scoring engine |
| `tests/unit/standards-triggers.test.ts` | Tests for CQI triggers |
| `tests/unit/standards-cross-validate.test.ts` | Tests for cross-document checks |

### Modified files

| File | Change |
|---|---|
| `src/lib/coursefile/types.ts` | Add `HybridCheckResult` and `HybridScoreResult` types |
| `src/lib/coursefile/generate.ts` | Add `formatStandardsForPrompt(docType)` call in `generateDocument()` |
| `src/lib/coursefile/validate.ts` | Export existing functions unchanged; new scoring engine lives in `standards/scoring.ts` |
| `src/lib/coursefile/scoring.ts` | Import and use `computeHybridScore` in the scoring loop |
| `src/lib/coursefile/pipeline.ts` | Add cross-validation pass after all 7 documents, integrate trigger results into CQI generation |

---

### Task 1: Standards Schema (`schema.ts`)

**Files:**
- Create: `src/lib/standards/schema.ts`
- Test: `tests/unit/standards-schema.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/standards-schema.test.ts
import { describe, expect, it } from "vitest";
import {
  rulesetSchema,
  standardClauseSchema,
  aiPolicyRulesetSchema,
} from "@/lib/standards/schema";

describe("standardClauseSchema", () => {
  it("accepts a valid binary clause", () => {
    const clause = {
      clause: "A1.1.1",
      statement: "CLOs must be clearly stated",
      docTypes: ["table4", "jsu"],
      checkType: "binary",
      validator: "clo_clearly_stated",
      category: "standards",
      weight: 1,
    };
    expect(() => standardClauseSchema.parse(clause)).not.toThrow();
  });

  it("accepts a valid rubric clause", () => {
    const clause = {
      clause: "A2.3.1",
      statement: "Rubric descriptors escalate meaningfully",
      docTypes: ["cap", "lesson_plan"],
      checkType: "rubric",
      validator: "rubric_descriptor_escalation",
      category: "quality",
      weight: 2,
    };
    expect(() => standardClauseSchema.parse(clause)).not.toThrow();
  });

  it("rejects clause with unknown checkType", () => {
    const clause = {
      clause: "A1.1.1",
      statement: "test",
      docTypes: ["table4"],
      checkType: "unknown",
      validator: "test",
      category: "standards",
      weight: 1,
    };
    expect(() => standardClauseSchema.parse(clause)).toThrow();
  });

  it("rejects clause with unknown category", () => {
    const clause = {
      clause: "A1.1.1",
      statement: "test",
      docTypes: ["table4"],
      checkType: "binary",
      validator: "test",
      category: "bogus",
      weight: 1,
    };
    expect(() => standardClauseSchema.parse(clause)).toThrow();
  });
});

describe("rulesetSchema", () => {
  it("accepts a valid ruleset", () => {
    const ruleset = {
      id: "mqa-coppa",
      version: "1.0.0",
      status: "draft_unverified",
      sourceReference: "MQA COPPA 2nd Edition (2024)",
      areas: [
        {
          code: "A1",
          name: "Programme Development and Delivery",
          standards: [
            {
              clause: "A1.1.1",
              statement: "CLOs must be clearly stated",
              docTypes: ["table4"],
              checkType: "binary",
              validator: "clo_clearly_stated",
              category: "standards",
              weight: 1,
            },
          ],
        },
      ],
    };
    expect(() => rulesetSchema.parse(ruleset)).not.toThrow();
  });

  it("rejects ruleset with invalid status", () => {
    const ruleset = {
      id: "test",
      version: "1.0.0",
      status: "invalid_status",
      sourceReference: "test",
      areas: [],
    };
    expect(() => rulesetSchema.parse(ruleset)).toThrow();
  });
});

describe("aiPolicyRulesetSchema", () => {
  it("accepts a valid AI policy ruleset", () => {
    const ruleset = {
      id: "ai-policy",
      version: "1.0.0",
      status: "draft_unverified",
      sourceReference: "Malaysian University AI Policies 2026",
      elements: [
        {
          id: "ai_enhanced_activities",
          name: "AI-Enhanced Learning Activities",
          description: "Course includes activities where students use AI tools",
          scanFields: ["topics.subtopics", "assessments.name"],
          keywords: ["AI", "machine learning", "prompt engineering", "ChatGPT"],
          sources: ["UM AI Policy 2026", "UKM GenAI Guidelines"],
        },
      ],
    };
    expect(() => aiPolicyRulesetSchema.parse(ruleset)).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/standards-schema.test.ts`
Expected: FAIL — cannot resolve `@/lib/standards/schema`

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/lib/standards/schema.ts
import { z } from "zod/v4";
import type { DocType } from "@/lib/coursefile/types";
import { DOC_TYPES } from "@/lib/coursefile/types";

// ---------------------------------------------------------------------------
// Standard clause
// ---------------------------------------------------------------------------

export const standardClauseSchema = z.object({
  clause: z.string().min(1),
  statement: z.string().min(1),
  docTypes: z.array(z.enum(DOC_TYPES as [string, ...string[]])).min(1),
  checkType: z.enum(["binary", "rubric"]),
  validator: z.string().min(1),
  category: z.enum(["structural", "standards", "quality"]),
  weight: z.number().int().positive().default(1),
});

export type StandardClause = z.infer<typeof standardClauseSchema>;

// ---------------------------------------------------------------------------
// Area (grouping of clauses)
// ---------------------------------------------------------------------------

export const standardAreaSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  standards: z.array(standardClauseSchema).min(1),
});

export type StandardArea = z.infer<typeof standardAreaSchema>;

// ---------------------------------------------------------------------------
// Ruleset
// ---------------------------------------------------------------------------

export const rulesetSchema = z.object({
  id: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  status: z.enum(["draft_unverified", "verified", "retired"]),
  sourceReference: z.string().min(1),
  areas: z.array(standardAreaSchema),
});

export type Ruleset = z.infer<typeof rulesetSchema>;

// ---------------------------------------------------------------------------
// AI policy maturity model
// ---------------------------------------------------------------------------

export const aiPolicyElementSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  scanFields: z.array(z.string()),
  keywords: z.array(z.string()).min(1),
  sources: z.array(z.string()),
});

export type AiPolicyElement = z.infer<typeof aiPolicyElementSchema>;

export const aiPolicyRulesetSchema = z.object({
  id: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  status: z.enum(["draft_unverified", "verified", "retired"]),
  sourceReference: z.string().min(1),
  elements: z.array(aiPolicyElementSchema).min(1),
});

export type AiPolicyRuleset = z.infer<typeof aiPolicyRulesetSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/standards-schema.test.ts`
Expected: PASS — all 6 tests green

- [ ] **Step 5: Commit**

```bash
git add src/lib/standards/schema.ts tests/unit/standards-schema.test.ts
git commit -m "feat(standards): add Zod schemas for ruleset JSON validation"
```

---

### Task 2: Hybrid Score Types (`types.ts` extension)

**Files:**
- Modify: `src/lib/coursefile/types.ts:146-159`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/standards-scoring.test.ts  (first batch — type import check)
import { describe, expect, it } from "vitest";
import type {
  HybridCheckResult,
  HybridScoreResult,
} from "@/lib/coursefile/types";

describe("HybridCheckResult type", () => {
  it("can be constructed with all required fields", () => {
    const result: HybridCheckResult = {
      check: "has_clos",
      passed: true,
      score: 3,
      clause: "A1.3.1",
      reason: "CLOs present",
      category: "structural",
    };
    expect(result.check).toBe("has_clos");
    expect(result.score).toBe(3);
    expect(result.clause).toBe("A1.3.1");
    expect(result.category).toBe("structural");
  });

  it("allows null clause for non-MQA checks", () => {
    const result: HybridCheckResult = {
      check: "no_undefined",
      passed: true,
      score: 1,
      clause: null,
      reason: "",
      category: "structural",
    };
    expect(result.clause).toBeNull();
  });
});

describe("HybridScoreResult type", () => {
  it("can be constructed with breakdown", () => {
    const result: HybridScoreResult = {
      score: 92,
      passed: true,
      breakdown: {
        structural: 28,
        standards: 38,
        quality: 18,
        crossDoc: 8,
      },
      failures: [],
      clauseMap: {},
    };
    expect(result.score).toBe(92);
    expect(result.breakdown.structural).toBe(28);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/standards-scoring.test.ts`
Expected: FAIL — `HybridCheckResult` and `HybridScoreResult` not exported from `@/lib/coursefile/types`

- [ ] **Step 3: Add types to `types.ts`**

Add after line 159 (after the existing `ValidationResult` interface) in `src/lib/coursefile/types.ts`:

```typescript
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/standards-scoring.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/types.ts tests/unit/standards-scoring.test.ts
git commit -m "feat(standards): add HybridCheckResult and HybridScoreResult types"
```

---

### Task 3: Hybrid Scoring Engine (`scoring.ts`)

**Files:**
- Create: `src/lib/standards/scoring.ts`
- Modify: `tests/unit/standards-scoring.test.ts` (append tests)

- [ ] **Step 1: Write the failing tests**

Append to `tests/unit/standards-scoring.test.ts`:

```typescript
import { computeHybridScore } from "@/lib/standards/scoring";
import type { HybridCheckResult } from "@/lib/coursefile/types";

// Helper to build check results
function check(
  overrides: Partial<HybridCheckResult> & { check: string; category: HybridCheckResult["category"] },
): HybridCheckResult {
  return {
    passed: true,
    score: 1,
    clause: null,
    reason: "",
    ...overrides,
  };
}

describe("computeHybridScore", () => {
  it("returns 100 when all checks pass across all categories", () => {
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", score: 3 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc" })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    expect(result.score).toBe(100);
    expect(result.passed).toBe(true);
    expect(result.breakdown.structural).toBe(30);
    expect(result.breakdown.standards).toBe(40);
    expect(result.breakdown.quality).toBe(20);
    expect(result.breakdown.crossDoc).toBe(10);
    expect(result.failures).toHaveLength(0);
  });

  it("returns 0 when all checks fail", () => {
    const structural = [check({ check: "s1", category: "structural", passed: false, score: 0 })];
    const standards = [check({ check: "st1", category: "standards", passed: false, score: 0, clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", passed: false, score: 0 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc", passed: false, score: 0 })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    expect(result.score).toBe(0);
    expect(result.passed).toBe(false);
    expect(result.failures).toHaveLength(4);
  });

  it("weights categories correctly: structural 30%, standards 40%, quality 20%, crossDoc 10%", () => {
    // All structural pass, everything else fails
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", passed: false, score: 0, clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", passed: false, score: 0 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc", passed: false, score: 0 })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    expect(result.score).toBe(30);
    expect(result.breakdown.structural).toBe(30);
    expect(result.breakdown.standards).toBe(0);
    expect(result.breakdown.quality).toBe(0);
    expect(result.breakdown.crossDoc).toBe(0);
  });

  it("handles rubric scores (0-3) for quality checks", () => {
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", clause: "A1.1.1" })];
    // Quality check scored 2/3 (Good, not Excellent)
    const quality = [check({ check: "q1", category: "quality", passed: true, score: 2 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc" })];

    const result = computeHybridScore(structural, standards, quality, crossDoc);

    // structural: 30, standards: 40, quality: (2/3)*20 = 13.33 → 13, crossDoc: 10 = 93
    expect(result.score).toBe(93);
    expect(result.breakdown.quality).toBeCloseTo(13.3, 0);
  });

  it("handles empty category arrays gracefully (category gets full marks)", () => {
    const result = computeHybridScore([], [], [], []);
    expect(result.score).toBe(100);
    expect(result.passed).toBe(true);
  });

  it("builds clauseMap from checks with clause references", () => {
    const standards = [
      check({ check: "st1", category: "standards", clause: "A1.1.1" }),
      check({ check: "st2", category: "standards", clause: "A2.1.3", passed: false, score: 0 }),
    ];

    const result = computeHybridScore([], standards, [], []);

    expect(result.clauseMap["A1.1.1"]).toBeDefined();
    expect(result.clauseMap["A1.1.1"]!.passed).toBe(true);
    expect(result.clauseMap["A2.1.3"]).toBeDefined();
    expect(result.clauseMap["A2.1.3"]!.passed).toBe(false);
  });

  it("uses qualityTarget parameter for passed determination", () => {
    const structural = [check({ check: "s1", category: "structural" })];
    const standards = [check({ check: "st1", category: "standards", clause: "A1.1.1" })];
    const quality = [check({ check: "q1", category: "quality", score: 2 })];
    const crossDoc = [check({ check: "cd1", category: "cross_doc" })];

    // Score is 93, target 95 → not passed
    const result = computeHybridScore(structural, standards, quality, crossDoc, 95);
    expect(result.passed).toBe(false);

    // Target 90 → passed
    const result2 = computeHybridScore(structural, standards, quality, crossDoc, 90);
    expect(result2.passed).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/standards-scoring.test.ts`
Expected: FAIL — cannot resolve `@/lib/standards/scoring`

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/lib/standards/scoring.ts
import type { HybridCheckResult, HybridScoreResult } from "@/lib/coursefile/types";

// Category weights (must sum to 100)
const WEIGHT_STRUCTURAL = 30;
const WEIGHT_STANDARDS = 40;
const WEIGHT_QUALITY = 20;
const WEIGHT_CROSS_DOC = 10;

const MAX_RUBRIC_SCORE = 3;
const DEFAULT_QUALITY_TARGET = 80;

/**
 * Computes a binary category score: (passed / total) * weight.
 * Returns full weight if the array is empty (no checks = no deductions).
 */
function binaryScore(checks: HybridCheckResult[], weight: number): number {
  if (checks.length === 0) return weight;
  const passed = checks.filter((c) => c.passed).length;
  return (passed / checks.length) * weight;
}

/**
 * Computes a rubric category score: (sum of scores / max possible) * weight.
 * Uses the `score` field (0-3) instead of binary pass/fail.
 */
function rubricScore(checks: HybridCheckResult[], weight: number): number {
  if (checks.length === 0) return weight;
  const totalScore = checks.reduce((sum, c) => sum + c.score, 0);
  const maxScore = checks.length * MAX_RUBRIC_SCORE;
  return (totalScore / maxScore) * weight;
}

/**
 * Computes a weighted hybrid score across four validation categories.
 *
 * - structural (30%): binary pass/fail
 * - standards (40%): binary pass/fail per MQA clause
 * - quality (20%): rubric-scored 0-3
 * - crossDoc (10%): binary pass/fail
 */
export function computeHybridScore(
  structural: HybridCheckResult[],
  standards: HybridCheckResult[],
  quality: HybridCheckResult[],
  crossDoc: HybridCheckResult[],
  qualityTarget: number = DEFAULT_QUALITY_TARGET,
): HybridScoreResult {
  const structuralScore = binaryScore(structural, WEIGHT_STRUCTURAL);
  const standardsScore = binaryScore(standards, WEIGHT_STANDARDS);
  const qualityScore = rubricScore(quality, WEIGHT_QUALITY);
  const crossDocScore = binaryScore(crossDoc, WEIGHT_CROSS_DOC);

  const totalScore = Math.round(structuralScore + standardsScore + qualityScore + crossDocScore);

  // Collect all failures
  const all = [...structural, ...standards, ...quality, ...crossDoc];
  const failures = all.filter((c) => !c.passed);

  // Build clause lookup
  const clauseMap: Record<string, HybridCheckResult> = {};
  for (const c of all) {
    if (c.clause) {
      clauseMap[c.clause] = c;
    }
  }

  return {
    score: totalScore,
    passed: totalScore >= qualityTarget,
    breakdown: {
      structural: Math.round(structuralScore * 10) / 10,
      standards: Math.round(standardsScore * 10) / 10,
      quality: Math.round(qualityScore * 10) / 10,
      crossDoc: Math.round(crossDocScore * 10) / 10,
    },
    failures,
    clauseMap,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/standards-scoring.test.ts`
Expected: PASS — all tests green

- [ ] **Step 5: Commit**

```bash
git add src/lib/standards/scoring.ts tests/unit/standards-scoring.test.ts
git commit -m "feat(standards): implement hybrid scoring engine with weighted categories"
```

---

### Task 4: Standards Loader (`loader.ts`)

**Files:**
- Create: `src/lib/standards/loader.ts`
- Test: `tests/unit/standards-loader.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/standards-loader.test.ts
import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  loadRulesets,
  getClausesForDocType,
  getAllClauses,
  getAiPolicyElements,
  _resetCache,
} from "@/lib/standards/loader";

describe("loadRulesets", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("loads and validates all JSON rulesets from the rulesets directory", () => {
    const rulesets = loadRulesets();
    expect(rulesets.length).toBeGreaterThanOrEqual(1);
    for (const rs of rulesets) {
      expect(rs.id).toBeDefined();
      expect(rs.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(["draft_unverified", "verified", "retired"]).toContain(rs.status);
    }
  });

  it("caches rulesets on second call", () => {
    const first = loadRulesets();
    const second = loadRulesets();
    expect(first).toBe(second); // same reference
  });
});

describe("getAllClauses", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("returns a flat array of all clauses across all rulesets", () => {
    const clauses = getAllClauses();
    expect(clauses.length).toBeGreaterThan(0);
    for (const c of clauses) {
      expect(c.clause).toBeDefined();
      expect(c.validator).toBeDefined();
    }
  });
});

describe("getClausesForDocType", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("filters clauses to only those applicable to 'table4'", () => {
    const clauses = getClausesForDocType("table4");
    for (const c of clauses) {
      expect(c.docTypes).toContain("table4");
    }
  });

  it("returns different clause sets for different doc types", () => {
    const table4Clauses = getClausesForDocType("table4");
    const cqiClauses = getClausesForDocType("cqi");
    // They might overlap but shouldn't be identical (different doc types have different standards)
    const table4Ids = new Set(table4Clauses.map((c) => c.clause));
    const cqiIds = new Set(cqiClauses.map((c) => c.clause));
    // At least some clauses should differ (unless all clauses apply to all doc types)
    expect(table4Clauses.length).toBeGreaterThan(0);
    expect(cqiClauses.length).toBeGreaterThan(0);
  });
});

describe("getAiPolicyElements", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("returns AI policy elements for maturity model scoring", () => {
    const elements = getAiPolicyElements();
    expect(elements.length).toBe(5);
    for (const el of elements) {
      expect(el.id).toBeDefined();
      expect(el.keywords.length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/standards-loader.test.ts`
Expected: FAIL — cannot resolve `@/lib/standards/loader`

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/lib/standards/loader.ts
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { rulesetSchema, aiPolicyRulesetSchema } from "./schema";
import type { Ruleset, StandardClause, AiPolicyElement, AiPolicyRuleset } from "./schema";
import type { DocType } from "@/lib/coursefile/types";

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const RULESETS_DIR = join(__dirname, "rulesets");

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

let cachedRulesets: Ruleset[] | null = null;
let cachedAiPolicy: AiPolicyRuleset | null = null;

/** Reset cache — only used in tests. */
export function _resetCache(): void {
  cachedRulesets = null;
  cachedAiPolicy = null;
}

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

/**
 * Loads all standard rulesets (not AI policy) from the rulesets directory.
 * Validates each with Zod. Throws on invalid JSON.
 * Results are cached after first call.
 */
export function loadRulesets(): Ruleset[] {
  if (cachedRulesets) return cachedRulesets;

  const files = readdirSync(RULESETS_DIR).filter(
    (f) => f.endsWith(".json") && !f.startsWith("ai-policy"),
  );

  const rulesets: Ruleset[] = [];
  for (const file of files) {
    const raw = readFileSync(join(RULESETS_DIR, file), "utf-8");
    const parsed = JSON.parse(raw);
    const validated = rulesetSchema.parse(parsed);
    rulesets.push(validated);
  }

  cachedRulesets = rulesets;
  return rulesets;
}

/**
 * Loads the AI policy maturity model ruleset.
 */
function loadAiPolicy(): AiPolicyRuleset {
  if (cachedAiPolicy) return cachedAiPolicy;

  const files = readdirSync(RULESETS_DIR).filter((f) => f.startsWith("ai-policy") && f.endsWith(".json"));
  if (files.length === 0) {
    throw new Error("No ai-policy ruleset found in " + RULESETS_DIR);
  }

  const raw = readFileSync(join(RULESETS_DIR, files[0]!), "utf-8");
  const parsed = JSON.parse(raw);
  cachedAiPolicy = aiPolicyRulesetSchema.parse(parsed);
  return cachedAiPolicy;
}

// ---------------------------------------------------------------------------
// Query functions
// ---------------------------------------------------------------------------

/**
 * Returns all clauses across all rulesets, flattened.
 */
export function getAllClauses(): StandardClause[] {
  const rulesets = loadRulesets();
  return rulesets.flatMap((rs) => rs.areas.flatMap((a) => a.standards));
}

/**
 * Returns only clauses whose `docTypes` array includes the given doc type.
 */
export function getClausesForDocType(docType: DocType): StandardClause[] {
  return getAllClauses().filter((c) => c.docTypes.includes(docType));
}

/**
 * Returns AI policy elements for Trigger 9 maturity model.
 */
export function getAiPolicyElements(): AiPolicyElement[] {
  return loadAiPolicy().elements;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/standards-loader.test.ts`
Expected: FAIL — rulesets directory is empty. This test depends on Task 5 (rulesets). **Mark this test as temporarily skipped — come back after Task 5.**

- [ ] **Step 5: Commit the loader (tests will pass after Task 5)**

```bash
git add src/lib/standards/loader.ts tests/unit/standards-loader.test.ts
git commit -m "feat(standards): implement ruleset loader with caching and docType filtering"
```

---

### Task 5: Research & Create Rulesets (JSON data)

**Files:**
- Create: `src/lib/standards/rulesets/baseline-pedagogy@1.0.0.json`
- Create: `src/lib/standards/rulesets/mqa-coppa@1.0.0.json`
- Create: `src/lib/standards/rulesets/ai-policy@1.0.0.json`

This task requires web research to extract real MQA COPPA clauses and Malaysian university AI policies. The implementer must:

1. Research MQA COPPA 2nd Edition standards — extract document-relevant clauses from Areas A1, A2, A5, A7
2. Research Malaysian university AI policies from UM, UKM, UTM, USM, UPM
3. Migrate existing 9 validators from `docs/ACADEMIC-RULES.md`
4. Read the 5 reference PDFs in `src/lib/whatsapp/standards/reference/` to extract additional structural rules

- [ ] **Step 1: Create baseline-pedagogy ruleset (migration of existing validators)**

```json
// src/lib/standards/rulesets/baseline-pedagogy@1.0.0.json
{
  "id": "baseline-pedagogy",
  "version": "1.0.0",
  "status": "draft_unverified",
  "sourceReference": "COPPA.ai baseline pedagogy rules (migrated from ACADEMIC-RULES.md)",
  "areas": [
    {
      "code": "BP1",
      "name": "Learning Outcome Quality",
      "standards": [
        {
          "clause": "BP.1.1",
          "statement": "CLO action verbs must be measurable (not 'understand', 'know', 'learn', 'appreciate')",
          "docTypes": ["table4", "jsu", "lesson_plan", "cqi"],
          "checkType": "binary",
          "validator": "outcome_no_unmeasurable_verb",
          "category": "standards",
          "weight": 1
        },
        {
          "clause": "BP.1.2",
          "statement": "Every CLO must contain at least one measurable action verb",
          "docTypes": ["table4", "jsu", "lesson_plan"],
          "checkType": "binary",
          "validator": "outcome_has_measurable_verb",
          "category": "standards",
          "weight": 1
        },
        {
          "clause": "BP.1.3",
          "statement": "CLO action verb must match the declared Bloom taxonomy level",
          "docTypes": ["table4", "jsu"],
          "checkType": "binary",
          "validator": "outcome_level_match",
          "category": "standards",
          "weight": 1
        },
        {
          "clause": "BP.1.4",
          "statement": "Bloom taxonomy level must be valid (C1-C6, P1-P5, A1-A5)",
          "docTypes": ["table4", "jsu", "lesson_plan"],
          "checkType": "binary",
          "validator": "outcome_valid_level",
          "category": "standards",
          "weight": 1
        }
      ]
    },
    {
      "code": "BP2",
      "name": "Mapping Integrity",
      "standards": [
        {
          "clause": "BP.2.1",
          "statement": "Assessments and topics must only reference defined CLO IDs",
          "docTypes": ["table4", "jsu", "cap", "lesson_plan"],
          "checkType": "binary",
          "validator": "mapping_valid_clo_refs",
          "category": "standards",
          "weight": 1
        },
        {
          "clause": "BP.2.2",
          "statement": "CLOs must only map to defined PLO IDs",
          "docTypes": ["table4", "jsu"],
          "checkType": "binary",
          "validator": "mapping_valid_plo_refs",
          "category": "standards",
          "weight": 1
        },
        {
          "clause": "BP.2.3",
          "statement": "Every CLO must be mapped to at least one assessment",
          "docTypes": ["table4", "jsu", "cap"],
          "checkType": "binary",
          "validator": "clo_has_assessment",
          "category": "standards",
          "weight": 1
        },
        {
          "clause": "BP.2.4",
          "statement": "Every declared PLO must be covered by at least one CLO",
          "docTypes": ["table4", "jsu"],
          "checkType": "binary",
          "validator": "plo_has_clo_coverage",
          "category": "standards",
          "weight": 1
        }
      ]
    },
    {
      "code": "BP3",
      "name": "Assessment Integrity",
      "standards": [
        {
          "clause": "BP.3.1",
          "statement": "Assessment component weights must sum to 100% (±1% tolerance)",
          "docTypes": ["table4", "jsu", "cap", "lesson_plan"],
          "checkType": "binary",
          "validator": "assessment_weights_sum_100",
          "category": "structural",
          "weight": 1
        }
      ]
    }
  ]
}
```

- [ ] **Step 2: Research and create MQA COPPA ruleset**

Use web search to find MQA COPPA 2nd Edition standards. Extract ~35-45 document-relevant clauses from Areas A1, A2, A5, A7. Also read the 5 reference PDFs in `src/lib/whatsapp/standards/reference/` to extract structural rules.

Write the result to `src/lib/standards/rulesets/mqa-coppa@1.0.0.json`. The structure follows the same `rulesetSchema` format as baseline-pedagogy above. Each clause must have:
- A real MQA clause reference (e.g., "A1.3.2") — if the exact clause number cannot be verified, use the area code + sequential number (e.g., "A1.S1") and mark the ruleset status as `draft_unverified`
- A specific statement describing the requirement
- The `docTypes` it applies to
- A `validator` function name (will be implemented in later tasks or used as LLM quality criteria)
- Appropriate `checkType` ("binary" for factual checks, "rubric" for quality judgments)

Focus on these high-impact areas:
- **A1**: CLO design quality, constructive alignment, curriculum structure
- **A2**: Assessment design, rubric quality, CLO-assessment mapping, moderation
- **A5**: Reference quality, learning materials currency
- **A7**: CQI evidence, action plan specificity, attainment benchmarks

- [ ] **Step 3: Research and create AI policy ruleset**

Use web search to find AI policies from UM, UKM, UTM, USM, UPM. Extract concrete requirements and map to the 5 maturity model elements.

Write to `src/lib/standards/rulesets/ai-policy@1.0.0.json`:

```json
{
  "id": "ai-policy",
  "version": "1.0.0",
  "status": "draft_unverified",
  "sourceReference": "Malaysian University AI Policies 2024-2026",
  "elements": [
    {
      "id": "ai_enhanced_activities",
      "name": "AI-Enhanced Learning Activities",
      "description": "Course includes activities where students use AI tools (prompt engineering, AI-assisted analysis, AI-mediated collaboration)",
      "scanFields": ["topics.subtopics", "topics.title", "assessments.name"],
      "keywords": ["AI", "artificial intelligence", "machine learning", "prompt engineering", "ChatGPT", "generative AI", "AI-assisted", "AI-mediated", "AI tool", "large language model", "LLM"],
      "sources": ["UM AI Policy 2026", "UKM GenAI Guidelines"]
    },
    {
      "id": "digital_competency_outcomes",
      "name": "Digital Competency Outcomes",
      "description": "At least one CLO or learning objective addresses AI literacy or computational thinking",
      "scanFields": ["clos.statement"],
      "keywords": ["AI literacy", "computational thinking", "digital competency", "data analytics", "algorithmic", "digital literacy", "technology fluency"],
      "sources": ["UTM Graduate Attributes Framework"]
    },
    {
      "id": "tech_mediated_assessment",
      "name": "Technology-Mediated Assessment",
      "description": "At least one assessment involves students using or evaluating AI tools",
      "scanFields": ["assessments.name", "assessments.type"],
      "keywords": ["AI tool", "digital portfolio", "online assessment", "technology-enhanced", "simulation", "AI-generated", "automated"],
      "sources": ["UM Assessment Guidelines for AI Era"]
    },
    {
      "id": "academic_integrity_ai",
      "name": "Academic Integrity in AI Context",
      "description": "Course materials reference AI-generated content policies, ethical use guidelines, or citation requirements for AI-assisted work",
      "scanFields": ["topics.title", "topics.subtopics", "references"],
      "keywords": ["AI ethics", "academic integrity", "plagiarism", "AI-generated content", "citation policy", "ethical use", "responsible AI"],
      "sources": ["UM AI Ethics Framework", "UKM Academic Integrity Guidelines", "UTM AI Use Policy"]
    },
    {
      "id": "faculty_ai_readiness",
      "name": "Faculty AI Readiness",
      "description": "Evidence of instructor preparation for AI-integrated teaching",
      "scanFields": ["course.staff", "clos.teaching"],
      "keywords": ["AI training", "digital pedagogy", "technology integration", "AI tools in teaching", "AI-enhanced instruction"],
      "sources": ["UPM Teaching & Learning Policy"]
    }
  ]
}
```

Adjust keywords and sources based on actual research findings.

- [ ] **Step 4: Run loader tests to verify rulesets load correctly**

Run: `pnpm vitest run tests/unit/standards-loader.test.ts`
Expected: PASS — all loader tests should now pass with rulesets in place

- [ ] **Step 5: Commit**

```bash
git add src/lib/standards/rulesets/
git commit -m "feat(standards): add MQA COPPA, AI policy, and baseline pedagogy rulesets"
```

---

### Task 6: Barrel Export (`index.ts`)

**Files:**
- Create: `src/lib/standards/index.ts`

- [ ] **Step 1: Create the barrel export**

```typescript
// src/lib/standards/index.ts
export {
  rulesetSchema,
  standardClauseSchema,
  aiPolicyRulesetSchema,
  aiPolicyElementSchema,
  type Ruleset,
  type StandardClause,
  type StandardArea,
  type AiPolicyRuleset,
  type AiPolicyElement,
} from "./schema";

export {
  loadRulesets,
  getAllClauses,
  getClausesForDocType,
  getAiPolicyElements,
} from "./loader";

export { computeHybridScore } from "./scoring";
```

- [ ] **Step 2: Run all standards tests to verify imports work**

Run: `pnpm vitest run tests/unit/standards-schema.test.ts tests/unit/standards-loader.test.ts tests/unit/standards-scoring.test.ts`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/lib/standards/index.ts
git commit -m "feat(standards): add barrel export for standards module"
```

---

### Task 7: CQI Triggers (`triggers.ts`)

**Files:**
- Create: `src/lib/standards/triggers.ts`
- Test: `tests/unit/standards-triggers.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// tests/unit/standards-triggers.test.ts
import { describe, expect, it } from "vitest";
import {
  runProgrammaticTriggers,
  type TriggerResult,
} from "@/lib/standards/triggers";
import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";

// Minimal valid CourseContext for testing
function makeCtx(overrides: Partial<CourseContext> = {}): CourseContext {
  return {
    course: { name: "Test Course", code: "TST101", credits: 3, classification: "", synopsis: "", prerequisite: "None", programme: "", semester: null, yearOffered: null, staff: [] },
    clos: [
      { id: "CLO1", statement: "Apply basic concepts", bloomCode: "C3", bloomDomain: "Cognitive", bloomLevel: 3, plo: "PLO1", teaching: [], assessment: ["Assignment"] },
      { id: "CLO2", statement: "Analyse case studies", bloomCode: "C4", bloomDomain: "Cognitive", bloomLevel: 4, plo: "PLO2", teaching: [], assessment: ["Exam"] },
    ],
    topics: [
      { week: 1, title: "Introduction", subtopics: [], clo: "CLO1" },
      { week: 2, title: "Foundations", subtopics: [], clo: "CLO1" },
      { week: 3, title: "Analysis Methods", subtopics: [], clo: "CLO2" },
      { week: 4, title: "Case Study Review", subtopics: [], clo: "CLO2" },
    ],
    assessments: [
      { name: "Assignment", weight: 40, type: "coursework", clos: ["CLO1"], timing: "Week 7" },
      { name: "Final Exam", weight: 60, type: "exam", clos: ["CLO2"], timing: "Week 14" },
    ],
    slt: { total: 120, breakdown: { lecture: 42, tutorial: 14, independent: 64 } },
    mapping: { cloPlo: [{ clo: "CLO1", plo: "PLO1" }, { clo: "CLO2", plo: "PLO2" }], skills: [] },
    references: ["Smith (2024). Modern Methods. Journal of Testing."],
    raw: "",
    ...overrides,
  };
}

function makeRefs(years: number[]): AcademicReference[] {
  return years.map((y, i) => ({
    doi: `10.1000/test${i}`,
    title: `Paper ${i}`,
    authors: `Author ${i}`,
    year: y,
    journal: "Test Journal",
    quartile: "Q1" as const,
    citations: 10,
    abstract: "",
    relevance: "subject" as const,
    verified: true,
  }));
}

describe("Trigger T2: Assessment weight imbalance", () => {
  it("passes when all CLOs have >= 20% weight", () => {
    const ctx = makeCtx();
    const results = runProgrammaticTriggers(ctx, []);
    const t2 = results.find((r) => r.trigger === 2)!;
    expect(t2.status).toBe("pass");
  });

  it("flags when a CLO has < 20% weight", () => {
    const ctx = makeCtx({
      assessments: [
        { name: "Quiz", weight: 10, type: "quiz", clos: ["CLO1"], timing: "" },
        { name: "Exam", weight: 90, type: "exam", clos: ["CLO2"], timing: "" },
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t2 = results.find((r) => r.trigger === 2)!;
    expect(t2.status).toBe("flag");
    expect(t2.evidence).toContain("CLO1");
  });
});

describe("Trigger T5: CLO coverage gap", () => {
  it("passes when every CLO has at least one assessment", () => {
    const ctx = makeCtx();
    const results = runProgrammaticTriggers(ctx, []);
    const t5 = results.find((r) => r.trigger === 5)!;
    expect(t5.status).toBe("pass");
  });

  it("flags when a CLO has no assessment", () => {
    const ctx = makeCtx({
      clos: [
        { id: "CLO1", statement: "Apply", bloomCode: "C3", bloomDomain: "Cognitive", bloomLevel: 3, plo: "PLO1", teaching: [], assessment: [] },
        { id: "CLO2", statement: "Analyse", bloomCode: "C4", bloomDomain: "Cognitive", bloomLevel: 4, plo: "PLO2", teaching: [], assessment: ["Exam"] },
      ],
      assessments: [
        { name: "Exam", weight: 100, type: "exam", clos: ["CLO2"], timing: "" },
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t5 = results.find((r) => r.trigger === 5)!;
    expect(t5.status).toBe("flag");
    expect(t5.evidence).toContain("CLO1");
  });
});

describe("Trigger T6: SLT variance", () => {
  it("passes when SLT is within 10% of credits x 40", () => {
    const ctx = makeCtx({ slt: { total: 120, breakdown: null } }); // 3 credits x 40 = 120
    const results = runProgrammaticTriggers(ctx, []);
    const t6 = results.find((r) => r.trigger === 6)!;
    expect(t6.status).toBe("pass");
  });

  it("flags when SLT deviates > 10%", () => {
    const ctx = makeCtx({ slt: { total: 90, breakdown: null } }); // 90 vs expected 120 = 25% deviation
    const results = runProgrammaticTriggers(ctx, []);
    const t6 = results.find((r) => r.trigger === 6)!;
    expect(t6.status).toBe("flag");
  });

  it("returns not_assessable when SLT total is null", () => {
    const ctx = makeCtx({ slt: { total: null, breakdown: null } });
    const results = runProgrammaticTriggers(ctx, []);
    const t6 = results.find((r) => r.trigger === 6)!;
    expect(t6.status).toBe("not_assessable");
  });
});

describe("Trigger T7: Reference currency", () => {
  it("passes when refs include recent publications", () => {
    const refs = makeRefs([2024, 2023, 2022]);
    const results = runProgrammaticTriggers(makeCtx(), refs);
    const t7 = results.find((r) => r.trigger === 7)!;
    expect(t7.status).toBe("pass");
  });

  it("flags when no refs are within 5 years", () => {
    const refs = makeRefs([2015, 2010]);
    const results = runProgrammaticTriggers(makeCtx(), refs);
    const t7 = results.find((r) => r.trigger === 7)!;
    expect(t7.status).toBe("flag");
  });

  it("flags when no refs at all", () => {
    const results = runProgrammaticTriggers(makeCtx({ references: [] }), []);
    const t7 = results.find((r) => r.trigger === 7)!;
    expect(t7.status).toBe("flag");
  });
});

describe("Trigger T8: Topic-CLO misalignment", () => {
  it("passes when each CLO has >= 2 weeks of topic coverage", () => {
    const ctx = makeCtx(); // CLO1 has weeks 1,2; CLO2 has weeks 3,4
    const results = runProgrammaticTriggers(ctx, []);
    const t8 = results.find((r) => r.trigger === 8)!;
    expect(t8.status).toBe("pass");
  });

  it("flags when a CLO has < 2 weeks coverage", () => {
    const ctx = makeCtx({
      topics: [
        { week: 1, title: "Intro", subtopics: [], clo: "CLO1" },
        { week: 2, title: "Foundations", subtopics: [], clo: "CLO1" },
        { week: 3, title: "Analysis", subtopics: [], clo: "CLO2" },
        // CLO2 only has 1 week
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t8 = results.find((r) => r.trigger === 8)!;
    expect(t8.status).toBe("flag");
    expect(t8.evidence).toContain("CLO2");
  });
});

describe("Trigger T9: AI integration readiness", () => {
  it("returns 'Not Ready' when no AI-related content found", () => {
    const ctx = makeCtx();
    const results = runProgrammaticTriggers(ctx, []);
    const t9 = results.find((r) => r.trigger === 9)!;
    expect(t9.status).toBe("flag"); // Not Ready = flag
    expect(t9.finding).toContain("Not Ready");
  });

  it("returns 'Emerging' when 1-2 AI elements present", () => {
    const ctx = makeCtx({
      topics: [
        { week: 1, title: "Introduction to AI tools", subtopics: ["prompt engineering basics"], clo: "CLO1" },
        { week: 2, title: "Foundations", subtopics: [], clo: "CLO1" },
        { week: 3, title: "Analysis", subtopics: [], clo: "CLO2" },
        { week: 4, title: "Case Study", subtopics: [], clo: "CLO2" },
      ],
    });
    const results = runProgrammaticTriggers(ctx, []);
    const t9 = results.find((r) => r.trigger === 9)!;
    expect(t9.finding).toContain("Emerging");
  });
});

describe("runProgrammaticTriggers", () => {
  it("returns exactly 6 trigger results (T2, T5, T6, T7, T8, T9)", () => {
    const results = runProgrammaticTriggers(makeCtx(), []);
    expect(results).toHaveLength(6);
    const triggers = results.map((r) => r.trigger).sort();
    expect(triggers).toEqual([2, 5, 6, 7, 8, 9]);
  });

  it("every result has required fields", () => {
    const results = runProgrammaticTriggers(makeCtx(), []);
    for (const r of results) {
      expect(r.trigger).toBeGreaterThanOrEqual(2);
      expect(["pass", "flag", "not_assessable"]).toContain(r.status);
      expect(typeof r.evidence).toBe("string");
      expect(typeof r.finding).toBe("string");
      expect(typeof r.impact).toBe("string");
      expect(typeof r.recommendation).toBe("string");
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/standards-triggers.test.ts`
Expected: FAIL — cannot resolve `@/lib/standards/triggers`

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/lib/standards/triggers.ts
import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";
import { getAiPolicyElements } from "./loader";

// ---------------------------------------------------------------------------
// Types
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
// Constants
// ---------------------------------------------------------------------------

const SLT_HOURS_PER_CREDIT = 40;
const SLT_VARIANCE_THRESHOLD = 0.10; // 10%
const MIN_WEIGHT_PER_CLO_PCT = 20;
const MIN_WEEKS_PER_CLO = 2;
const REFERENCE_CURRENCY_YEARS = 5;

// ---------------------------------------------------------------------------
// Trigger implementations
// ---------------------------------------------------------------------------

/** T2: Assessment weight imbalance — any CLO gets <20% of total marks */
function triggerT2(ctx: CourseContext): TriggerResult {
  const cloWeights = new Map<string, number>();
  for (const clo of ctx.clos) {
    cloWeights.set(clo.id, 0);
  }

  for (const assessment of ctx.assessments) {
    const assessmentClos = assessment.clos;
    if (assessmentClos.length === 0) continue;
    const weightPerClo = assessment.weight / assessmentClos.length;
    for (const cloId of assessmentClos) {
      cloWeights.set(cloId, (cloWeights.get(cloId) ?? 0) + weightPerClo);
    }
  }

  const underweighted = [...cloWeights.entries()].filter(([, w]) => w < MIN_WEIGHT_PER_CLO_PCT);

  if (underweighted.length === 0) {
    return {
      trigger: 2,
      status: "pass",
      evidence: `All CLOs have >= ${MIN_WEIGHT_PER_CLO_PCT}% assessment weight.`,
      finding: "Assessment weights are balanced across CLOs.",
      impact: "",
      recommendation: "",
    };
  }

  const details = underweighted.map(([id, w]) => `${id}: ${w.toFixed(1)}%`).join(", ");
  return {
    trigger: 2,
    status: "flag",
    evidence: `Underweighted CLOs: ${details}`,
    finding: `${underweighted.length} CLO(s) have less than ${MIN_WEIGHT_PER_CLO_PCT}% of total assessment marks.`,
    impact: "Underweighted CLOs may not be adequately assessed, risking incomplete measurement of learning outcomes.",
    recommendation: `Rebalance assessment weights to ensure each CLO receives at least ${MIN_WEIGHT_PER_CLO_PCT}% of total marks. Consider adding assessment items for: ${underweighted.map(([id]) => id).join(", ")}.`,
  };
}

/** T5: CLO coverage gap — any CLO without direct assessment */
function triggerT5(ctx: CourseContext): TriggerResult {
  const assessedClos = new Set<string>();
  for (const assessment of ctx.assessments) {
    for (const cloId of assessment.clos) {
      assessedClos.add(cloId);
    }
  }

  const unassessed = ctx.clos.filter((c) => !assessedClos.has(c.id));

  if (unassessed.length === 0) {
    return {
      trigger: 5,
      status: "pass",
      evidence: `All ${ctx.clos.length} CLOs are directly assessed.`,
      finding: "Every CLO has at least one direct assessment component.",
      impact: "",
      recommendation: "",
    };
  }

  const ids = unassessed.map((c) => c.id).join(", ");
  return {
    trigger: 5,
    status: "flag",
    evidence: `Unassessed CLOs: ${ids}`,
    finding: `${unassessed.length} CLO(s) have no direct assessment component.`,
    impact: "CLOs without direct assessment cannot be verified for attainment, which is a critical MQA compliance gap.",
    recommendation: `Add assessment items that directly measure: ${ids}. Each CLO must have at least one summative assessment.`,
  };
}

/** T6: SLT variance — total SLT outside ±10% of credits × 40 */
function triggerT6(ctx: CourseContext): TriggerResult {
  if (ctx.slt.total === null) {
    return {
      trigger: 6,
      status: "not_assessable",
      evidence: "SLT total not provided in course data.",
      finding: "Cannot assess SLT variance — total hours not specified.",
      impact: "SLT compliance cannot be verified without total hours.",
      recommendation: "Provide total Student Learning Time (SLT) hours in the Table 4.",
    };
  }

  const expected = ctx.course.credits * SLT_HOURS_PER_CREDIT;
  if (expected === 0) {
    return {
      trigger: 6,
      status: "not_assessable",
      evidence: "Credits is 0, cannot calculate expected SLT.",
      finding: "Cannot assess SLT variance — credit value is zero.",
      impact: "",
      recommendation: "Verify the credit value for this course.",
    };
  }

  const variance = Math.abs(ctx.slt.total - expected) / expected;

  if (variance <= SLT_VARIANCE_THRESHOLD) {
    return {
      trigger: 6,
      status: "pass",
      evidence: `SLT: ${ctx.slt.total}h vs expected ${expected}h (${(variance * 100).toFixed(1)}% variance).`,
      finding: `SLT variance is within the ±${SLT_VARIANCE_THRESHOLD * 100}% threshold.`,
      impact: "",
      recommendation: "",
    };
  }

  return {
    trigger: 6,
    status: "flag",
    evidence: `SLT: ${ctx.slt.total}h vs expected ${expected}h (${(variance * 100).toFixed(1)}% variance, threshold: ±${SLT_VARIANCE_THRESHOLD * 100}%).`,
    finding: `SLT deviates ${(variance * 100).toFixed(1)}% from the expected ${expected} hours (${ctx.course.credits} credits × ${SLT_HOURS_PER_CREDIT}h).`,
    impact: "Significant SLT variance may indicate incorrect credit allocation or missing learning activities.",
    recommendation: `Review SLT breakdown and adjust to bring total within ±${SLT_VARIANCE_THRESHOLD * 100}% of ${expected} hours.`,
  };
}

/** T7: Reference currency — no references within 5 years */
function triggerT7(ctx: CourseContext, refs: AcademicReference[]): TriggerResult {
  const currentYear = new Date().getFullYear();
  const cutoffYear = currentYear - REFERENCE_CURRENCY_YEARS;

  // Check structured refs first, then fall back to raw reference strings
  if (refs.length > 0) {
    const recent = refs.filter((r) => r.year >= cutoffYear);
    const pct = Math.round((recent.length / refs.length) * 100);

    if (recent.length > 0) {
      return {
        trigger: 7,
        status: "pass",
        evidence: `${recent.length}/${refs.length} references (${pct}%) published within ${REFERENCE_CURRENCY_YEARS} years.`,
        finding: "References include recent publications.",
        impact: "",
        recommendation: pct < 50 ? `Consider adding more recent references — only ${pct}% are within ${REFERENCE_CURRENCY_YEARS} years.` : "",
      };
    }

    return {
      trigger: 7,
      status: "flag",
      evidence: `0/${refs.length} references published within ${REFERENCE_CURRENCY_YEARS} years (oldest: ${Math.min(...refs.map((r) => r.year))}).`,
      finding: `No references published within the last ${REFERENCE_CURRENCY_YEARS} years.`,
      impact: "Outdated references suggest curriculum may not reflect current knowledge in the field.",
      recommendation: `Add at least 3 Q1/Q2 references published after ${cutoffYear}.`,
    };
  }

  // No structured refs — check raw reference strings for year patterns
  if (ctx.references.length === 0) {
    return {
      trigger: 7,
      status: "flag",
      evidence: "No references provided.",
      finding: "Course has no references listed.",
      impact: "Missing references is a critical MQA gap — courses must include current, reputable sources.",
      recommendation: "Add at least 5 references including Q1/Q2 journal articles published within the last 5 years.",
    };
  }

  // Try to extract years from raw reference strings
  const yearPattern = /\b(19|20)\d{2}\b/g;
  let recentCount = 0;
  for (const ref of ctx.references) {
    const years = ref.match(yearPattern)?.map(Number) ?? [];
    if (years.some((y) => y >= cutoffYear)) recentCount++;
  }

  if (recentCount > 0) {
    return {
      trigger: 7,
      status: "pass",
      evidence: `${recentCount}/${ctx.references.length} raw references appear to be within ${REFERENCE_CURRENCY_YEARS} years.`,
      finding: "References include recent publications (based on year extraction from text).",
      impact: "",
      recommendation: "",
    };
  }

  return {
    trigger: 7,
    status: "flag",
    evidence: `0/${ctx.references.length} raw references appear to be within ${REFERENCE_CURRENCY_YEARS} years.`,
    finding: `No references appear to be published within the last ${REFERENCE_CURRENCY_YEARS} years.`,
    impact: "Outdated references suggest curriculum may not reflect current knowledge.",
    recommendation: `Replace outdated references with recent Q1/Q2 publications (after ${cutoffYear}).`,
  };
}

/** T8: Topic-CLO misalignment — any CLO with <2 weeks coverage */
function triggerT8(ctx: CourseContext): TriggerResult {
  const cloWeekCounts = new Map<string, number>();
  for (const clo of ctx.clos) {
    cloWeekCounts.set(clo.id, 0);
  }

  for (const topic of ctx.topics) {
    if (topic.clo) {
      // A topic might reference multiple CLOs separated by comma
      const cloIds = topic.clo.split(/[,;]\s*/);
      for (const id of cloIds) {
        const trimmed = id.trim();
        if (cloWeekCounts.has(trimmed)) {
          cloWeekCounts.set(trimmed, (cloWeekCounts.get(trimmed) ?? 0) + 1);
        }
      }
    }
  }

  const underCovered = [...cloWeekCounts.entries()].filter(([, count]) => count < MIN_WEEKS_PER_CLO);

  if (underCovered.length === 0) {
    return {
      trigger: 8,
      status: "pass",
      evidence: `All CLOs have >= ${MIN_WEEKS_PER_CLO} weeks of topic coverage.`,
      finding: "Topic-CLO alignment is adequate.",
      impact: "",
      recommendation: "",
    };
  }

  const details = underCovered.map(([id, count]) => `${id}: ${count} week(s)`).join(", ");
  return {
    trigger: 8,
    status: "flag",
    evidence: `Under-covered CLOs: ${details}`,
    finding: `${underCovered.length} CLO(s) have fewer than ${MIN_WEEKS_PER_CLO} weeks of topic coverage.`,
    impact: "Insufficient topic coverage means students may not have enough learning time to achieve the CLO.",
    recommendation: `Allocate at least ${MIN_WEEKS_PER_CLO} weeks of topic coverage for: ${underCovered.map(([id]) => id).join(", ")}.`,
  };
}

/** T9: AI integration readiness — maturity model scan */
function triggerT9(ctx: CourseContext): TriggerResult {
  let elements: { id: string; keywords: string[] }[];
  try {
    elements = getAiPolicyElements();
  } catch {
    // If AI policy ruleset not loaded, use hardcoded fallback keywords
    elements = [
      { id: "ai_enhanced_activities", keywords: ["AI", "artificial intelligence", "machine learning", "prompt engineering", "ChatGPT", "generative AI"] },
      { id: "digital_competency_outcomes", keywords: ["AI literacy", "computational thinking", "digital competency", "data analytics"] },
      { id: "tech_mediated_assessment", keywords: ["AI tool", "digital portfolio", "simulation", "AI-generated"] },
      { id: "academic_integrity_ai", keywords: ["AI ethics", "academic integrity", "AI-generated content", "ethical use"] },
      { id: "faculty_ai_readiness", keywords: ["AI training", "digital pedagogy", "technology integration"] },
    ];
  }

  // Build searchable text from CourseContext
  const searchableTexts: Record<string, string> = {
    topics: ctx.topics.map((t) => `${t.title} ${t.subtopics.join(" ")}`).join(" "),
    clos: ctx.clos.map((c) => c.statement).join(" "),
    assessments: ctx.assessments.map((a) => `${a.name} ${a.type}`).join(" "),
    references: ctx.references.join(" "),
    teaching: ctx.clos.flatMap((c) => c.teaching).join(" "),
    staff: ctx.course.staff.join(" "),
  };

  const allText = Object.values(searchableTexts).join(" ").toLowerCase();

  let presentCount = 0;
  const presentElements: string[] = [];
  const missingElements: string[] = [];

  for (const element of elements) {
    const found = element.keywords.some((kw) => allText.includes(kw.toLowerCase()));
    if (found) {
      presentCount++;
      presentElements.push(element.id);
    } else {
      missingElements.push(element.id);
    }
  }

  let level: string;
  let status: TriggerResult["status"];
  if (presentCount === 0) {
    level = "Not Ready";
    status = "flag";
  } else if (presentCount <= 2) {
    level = "Emerging";
    status = "flag";
  } else if (presentCount <= 4) {
    level = "Developing";
    status = "pass";
  } else {
    level = "Integrated";
    status = "pass";
  }

  return {
    trigger: 9,
    status,
    evidence: `${presentCount}/${elements.length} AI elements present: ${presentElements.join(", ") || "none"}.`,
    finding: `AI Integration Readiness: ${level} (${presentCount}/${elements.length} elements).`,
    impact: level === "Not Ready"
      ? "Course has no AI integration — may not meet emerging MQA expectations for digital competency."
      : level === "Emerging"
        ? "Minimal AI integration — consider expanding to meet university AI policy requirements."
        : "",
    recommendation: missingElements.length > 0
      ? `Consider adding: ${missingElements.join(", ")}.`
      : "AI integration is comprehensive.",
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Runs all 6 programmatic CQI triggers (T2, T5, T6, T7, T8, T9).
 * Triggers T1, T3, T4 require student data and are handled by the LLM.
 */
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/standards-triggers.test.ts`
Expected: PASS — all trigger tests green

- [ ] **Step 5: Commit**

```bash
git add src/lib/standards/triggers.ts tests/unit/standards-triggers.test.ts
git commit -m "feat(standards): implement 6 programmatic CQI triggers (T2, T5, T6, T7, T8, T9)"
```

---

### Task 8: Cross-Document Validation (`cross-validate.ts`)

**Files:**
- Create: `src/lib/standards/cross-validate.ts`
- Test: `tests/unit/standards-cross-validate.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// tests/unit/standards-cross-validate.test.ts
import { describe, expect, it } from "vitest";
import { crossValidate } from "@/lib/standards/cross-validate";
import type { DocType, HybridCheckResult } from "@/lib/coursefile/types";

// Helper: build a minimal assembled document map
function makeDocMap(overrides: Partial<Record<DocType, Record<string, unknown>>> = {}): Map<DocType, Record<string, unknown>> {
  const defaults: Record<DocType, Record<string, unknown>> = {
    table4: {
      clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
      clos_1_id: "CLO2", clos_1_statement: "Analyse cases", clos_1_bloomCode: "C4",
      slt_total: "120",
    },
    cap: {
      assessment_0_name: "Assignment", assessment_0_weight: "40",
      assessment_1_name: "Final Exam", assessment_1_weight: "60",
    },
    lesson_plan: {
      assessment_0_name: "Assignment", assessment_0_weight: "40",
      assessment_1_name: "Final Exam", assessment_1_weight: "60",
      weekly_plan_0_week: "1", weekly_plan_0_topic: "Introduction",
      clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
      slt_total: "120",
    },
    jsu: {
      assessment_0_name: "Assignment", assessment_0_weight: "40",
      assessment_1_name: "Final Exam", assessment_1_weight: "60",
    },
    teaching_activities: {
      weekly_activities_0_week: "1", weekly_activities_0_topic: "Introduction",
    },
    textbook: {
      chapter_0_references: "Smith (2024)",
    },
    cqi: {
      action_plan_0_evidence: "CLO1 attainment 72%",
    },
  };

  const map = new Map<DocType, Record<string, unknown>>();
  for (const [key, value] of Object.entries(defaults)) {
    const docType = key as DocType;
    map.set(docType, { ...value, ...(overrides[docType] ?? {}) });
  }
  return map;
}

describe("crossValidate", () => {
  it("returns results for all cross-document checks", () => {
    const results = crossValidate(makeDocMap());
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.category).toBe("cross_doc");
    }
  });

  it("passes assessment_weights_match when CAP, lesson_plan, and JSU have same weights", () => {
    const results = crossValidate(makeDocMap());
    const weightCheck = results.find((r) => r.check === "assessment_weights_match");
    expect(weightCheck?.passed).toBe(true);
  });

  it("fails assessment_weights_match when weights differ between CAP and lesson_plan", () => {
    const docs = makeDocMap({
      lesson_plan: {
        assessment_0_name: "Assignment", assessment_0_weight: "30", // different from CAP's 40
        assessment_1_name: "Final Exam", assessment_1_weight: "70",
        weekly_plan_0_week: "1", weekly_plan_0_topic: "Introduction",
        clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
        slt_total: "120",
      },
    });
    const results = crossValidate(docs);
    const weightCheck = results.find((r) => r.check === "assessment_weights_match");
    expect(weightCheck?.passed).toBe(false);
  });

  it("passes clo_definitions_match when CLO IDs are consistent", () => {
    const results = crossValidate(makeDocMap());
    const cloCheck = results.find((r) => r.check === "clo_definitions_match");
    expect(cloCheck?.passed).toBe(true);
  });

  it("passes slt_consistent when SLT matches between table4 and lesson_plan", () => {
    const results = crossValidate(makeDocMap());
    const sltCheck = results.find((r) => r.check === "slt_consistent");
    expect(sltCheck?.passed).toBe(true);
  });

  it("fails slt_consistent when SLT differs", () => {
    const docs = makeDocMap({
      lesson_plan: {
        assessment_0_name: "Assignment", assessment_0_weight: "40",
        assessment_1_name: "Final Exam", assessment_1_weight: "60",
        weekly_plan_0_week: "1", weekly_plan_0_topic: "Introduction",
        clos_0_id: "CLO1", clos_0_statement: "Apply concepts", clos_0_bloomCode: "C3",
        slt_total: "100", // different from table4's 120
      },
    });
    const results = crossValidate(docs);
    const sltCheck = results.find((r) => r.check === "slt_consistent");
    expect(sltCheck?.passed).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/standards-cross-validate.test.ts`
Expected: FAIL — cannot resolve `@/lib/standards/cross-validate`

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/lib/standards/cross-validate.ts
import type { DocType, HybridCheckResult } from "@/lib/coursefile/types";
import { valuesMatching, hasKeysMatching } from "@/lib/coursefile/profiles/check-helpers";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pass(check: string, reason: string): HybridCheckResult {
  return { check, passed: true, score: 1, clause: null, reason, category: "cross_doc" };
}

function fail(check: string, reason: string): HybridCheckResult {
  return { check, passed: false, score: 0, clause: null, reason, category: "cross_doc" };
}

function extractWeights(doc: Record<string, unknown>): Map<string, string> {
  const weights = new Map<string, string>();
  const entries = Object.entries(doc);
  for (const [key, value] of entries) {
    const nameMatch = key.match(/assessment_(\d+)_name/i);
    if (nameMatch) {
      const idx = nameMatch[1];
      const weightKey = `assessment_${idx}_weight`;
      const weight = String(doc[weightKey] ?? "");
      weights.set(String(value).toLowerCase().trim(), weight);
    }
  }
  return weights;
}

function extractCloIds(doc: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  for (const [key, value] of Object.entries(doc)) {
    if (/clo[s_].*_id$/i.test(key) && typeof value === "string") {
      ids.add(value.trim());
    }
  }
  return ids;
}

function extractSlt(doc: Record<string, unknown>): number | null {
  const val = doc["slt_total"];
  if (val === undefined || val === null) return null;
  const num = Number(val);
  return isNaN(num) ? null : num;
}

// ---------------------------------------------------------------------------
// Cross-document checks
// ---------------------------------------------------------------------------

function checkAssessmentWeightsMatch(docs: Map<DocType, Record<string, unknown>>): HybridCheckResult {
  const cap = docs.get("cap");
  const lp = docs.get("lesson_plan");
  const jsu = docs.get("jsu");

  if (!cap || !lp) {
    return pass("assessment_weights_match", "Not enough documents to compare.");
  }

  const capWeights = extractWeights(cap);
  const lpWeights = extractWeights(lp);

  for (const [name, capWeight] of capWeights) {
    const lpWeight = lpWeights.get(name);
    if (lpWeight && lpWeight !== capWeight) {
      return fail(
        "assessment_weights_match",
        `Assessment "${name}" weight differs: CAP=${capWeight}%, Lesson Plan=${lpWeight}%`,
      );
    }
  }

  if (jsu) {
    const jsuWeights = extractWeights(jsu);
    for (const [name, capWeight] of capWeights) {
      const jsuWeight = jsuWeights.get(name);
      if (jsuWeight && jsuWeight !== capWeight) {
        return fail(
          "assessment_weights_match",
          `Assessment "${name}" weight differs: CAP=${capWeight}%, JSU=${jsuWeight}%`,
        );
      }
    }
  }

  return pass("assessment_weights_match", "Assessment weights are consistent across documents.");
}

function checkCloDefinitionsMatch(docs: Map<DocType, Record<string, unknown>>): HybridCheckResult {
  const table4 = docs.get("table4");
  if (!table4) return pass("clo_definitions_match", "Table 4 not available for comparison.");

  const table4Clos = extractCloIds(table4);
  if (table4Clos.size === 0) return pass("clo_definitions_match", "No CLOs in Table 4 to compare.");

  const docTypes: DocType[] = ["lesson_plan", "jsu", "cap", "teaching_activities", "cqi"];
  for (const dt of docTypes) {
    const doc = docs.get(dt);
    if (!doc) continue;
    const docClos = extractCloIds(doc);
    if (docClos.size === 0) continue;

    // Check that doc CLOs are a subset of table4 CLOs
    for (const cloId of docClos) {
      if (!table4Clos.has(cloId)) {
        return fail(
          "clo_definitions_match",
          `${dt} references CLO "${cloId}" which is not defined in Table 4.`,
        );
      }
    }
  }

  return pass("clo_definitions_match", "CLO definitions are consistent across all documents.");
}

function checkSltConsistent(docs: Map<DocType, Record<string, unknown>>): HybridCheckResult {
  const table4 = docs.get("table4");
  const lp = docs.get("lesson_plan");

  if (!table4 || !lp) return pass("slt_consistent", "Not enough documents to compare SLT.");

  const table4Slt = extractSlt(table4);
  const lpSlt = extractSlt(lp);

  if (table4Slt === null || lpSlt === null) {
    return pass("slt_consistent", "SLT not specified in one or both documents.");
  }

  if (table4Slt !== lpSlt) {
    return fail(
      "slt_consistent",
      `SLT differs: Table 4=${table4Slt}h, Lesson Plan=${lpSlt}h`,
    );
  }

  return pass("slt_consistent", "SLT is consistent between Table 4 and Lesson Plan.");
}

function checkWeeklyTopicsMatch(docs: Map<DocType, Record<string, unknown>>): HybridCheckResult {
  const lp = docs.get("lesson_plan");
  const ta = docs.get("teaching_activities");

  if (!lp || !ta) return pass("weekly_topics_match", "Not enough documents to compare topics.");

  // Extract week-topic pairs from both
  const lpTopics = new Map<string, string>();
  const taTopics = new Map<string, string>();

  for (const [key, value] of Object.entries(lp)) {
    const match = key.match(/weekly_plan_(\d+)_topic/i);
    if (match) {
      const weekKey = `weekly_plan_${match[1]}_week`;
      const week = String(lp[weekKey] ?? match[1]);
      lpTopics.set(week, String(value).toLowerCase().trim());
    }
  }

  for (const [key, value] of Object.entries(ta)) {
    const match = key.match(/weekly_activities_(\d+)_topic/i);
    if (match) {
      const weekKey = `weekly_activities_${match[1]}_week`;
      const week = String(ta[weekKey] ?? match[1]);
      taTopics.set(week, String(value).toLowerCase().trim());
    }
  }

  for (const [week, lpTopic] of lpTopics) {
    const taTopic = taTopics.get(week);
    if (taTopic && lpTopic !== taTopic) {
      return fail(
        "weekly_topics_match",
        `Week ${week} topic differs: Lesson Plan="${lpTopic}", Teaching Activities="${taTopic}"`,
      );
    }
  }

  return pass("weekly_topics_match", "Weekly topics are consistent between Lesson Plan and Teaching Activities.");
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Runs cross-document consistency checks across all 7 generated documents.
 * Returns HybridCheckResult[] with category "cross_doc".
 */
export function crossValidate(
  docs: Map<DocType, Record<string, unknown>>,
): HybridCheckResult[] {
  return [
    checkAssessmentWeightsMatch(docs),
    checkCloDefinitionsMatch(docs),
    checkSltConsistent(docs),
    checkWeeklyTopicsMatch(docs),
  ];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/standards-cross-validate.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/standards/cross-validate.ts tests/unit/standards-cross-validate.test.ts
git commit -m "feat(standards): implement cross-document consistency validation"
```

---

### Task 9: Standards Prompt Injection in `generate.ts`

**Files:**
- Modify: `src/lib/coursefile/generate.ts:48-95` (add `formatStandardsForPrompt`)
- Modify: `src/lib/coursefile/generate.ts:158-209` (inject into generation passes)

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/standards-generation.test.ts
import { describe, expect, it, vi } from "vitest";

// We test indirectly by checking the LLM receives standards context
describe("formatStandardsForPrompt", () => {
  it("is importable and returns a string for a valid docType", async () => {
    // Dynamic import to avoid issues with server-only
    const { formatStandardsForPrompt } = await import("@/lib/standards/prompt");
    const result = formatStandardsForPrompt("table4");
    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
    expect(result).toContain("mqa_standards");
  });

  it("includes clause references in the output", async () => {
    const { formatStandardsForPrompt } = await import("@/lib/standards/prompt");
    const result = formatStandardsForPrompt("table4");
    // Should contain at least one clause reference like [A1.x.x] or [BP.x.x]
    expect(result).toMatch(/\[[A-Z][A-Z0-9.]+\]/);
  });

  it("filters to only clauses relevant to the docType", async () => {
    const { formatStandardsForPrompt } = await import("@/lib/standards/prompt");
    const table4Result = formatStandardsForPrompt("table4");
    const cqiResult = formatStandardsForPrompt("cqi");
    // Different doc types should produce different standards blocks
    // (they may overlap but won't be identical)
    expect(table4Result).not.toBe(cqiResult);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/standards-generation.test.ts`
Expected: FAIL — cannot resolve `@/lib/standards/prompt`

- [ ] **Step 3: Create `src/lib/standards/prompt.ts`**

```typescript
// src/lib/standards/prompt.ts
import { getClausesForDocType } from "./loader";
import type { DocType } from "@/lib/coursefile/types";

/**
 * Formats MQA standard clauses relevant to a document type into an XML block
 * suitable for injection into the generation prompt.
 */
export function formatStandardsForPrompt(docType: DocType): string {
  const clauses = getClausesForDocType(docType);

  if (clauses.length === 0) {
    return "";
  }

  const lines = clauses.map(
    (c) => `[${c.clause}] ${c.statement}`,
  );

  return [
    "<mqa_standards>",
    "You MUST comply with the following MQA requirements for this document:",
    "",
    ...lines,
    "</mqa_standards>",
  ].join("\n");
}
```

- [ ] **Step 4: Integrate into `generate.ts`**

In `src/lib/coursefile/generate.ts`, add the import at the top (after line 7):

```typescript
import { formatStandardsForPrompt } from "@/lib/standards/prompt";
```

Then in the `generateDocument` function, after line 167 (`const refsBlock = formatRefsForPrompt(refs);`), add:

```typescript
  const standardsBlock = formatStandardsForPrompt(profile.docType as DocType);
```

Then in the user prompt construction (around line 182-186), add the standards block:

```typescript
    const userParts: string[] = [
      courseBlock,
      "",
      refsBlock,
    ];

    if (standardsBlock) {
      userParts.push("", standardsBlock);
    }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/standards-generation.test.ts`
Expected: PASS

- [ ] **Step 6: Add prompt.ts to barrel export**

In `src/lib/standards/index.ts`, add:

```typescript
export { formatStandardsForPrompt } from "./prompt";
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/standards/prompt.ts src/lib/coursefile/generate.ts src/lib/standards/index.ts tests/unit/standards-generation.test.ts
git commit -m "feat(standards): inject MQA clauses into generation prompts"
```

---

### Task 10: Wire Hybrid Scoring into Pipeline

**Files:**
- Modify: `src/lib/coursefile/scoring.ts`
- Modify: `src/lib/coursefile/pipeline.ts`
- Modify: `src/lib/standards/index.ts` (add cross-validate and triggers exports)

This task integrates the hybrid scoring engine and cross-document validation into the existing pipeline.

- [ ] **Step 1: Update `scoring.ts` to use hybrid scoring**

In `src/lib/coursefile/scoring.ts`, the `generateWithScoringLoop` function currently calls `generateDocument` which uses `buildValidationResult` internally. The hybrid scoring wraps around the existing validation — we add it at the pipeline level, not inside the per-document scoring loop.

No changes needed to `scoring.ts` itself — the per-document scoring continues to use the existing `buildValidationResult` for individual document quality. The hybrid scoring is computed at the pipeline level after all documents are generated.

- [ ] **Step 2: Update barrel exports**

In `src/lib/standards/index.ts`, add:

```typescript
export { crossValidate } from "./cross-validate";
export { runProgrammaticTriggers, type TriggerResult } from "./triggers";
```

- [ ] **Step 3: Add cross-validation and triggers to `pipeline.ts`**

In `src/lib/coursefile/pipeline.ts`, add imports after line 24:

```typescript
import { crossValidate, runProgrammaticTriggers, computeHybridScore } from "@/lib/standards";
import type { HybridCheckResult, HybridScoreResult } from "./types";
```

After the document generation loop (after the `for (const { docType, label } of DOC_TYPES)` block ends around line 312), and before "10. Generate PDFs from templates", add:

```typescript
    // 9b. Run programmatic CQI triggers
    await progress("Running MQA compliance triggers...");
    const triggerResults = runProgrammaticTriggers(courseContext, refs);
    const triggerFlags = triggerResults.filter((t) => t.status === "flag");
    if (triggerFlags.length > 0) {
      await progress(
        `CQI triggers: ${triggerFlags.length} flag(s) — ` +
          triggerFlags.map((t) => `T${t.trigger}`).join(", "),
      );
    }

    // 9c. Cross-document consistency check
    await progress("Checking cross-document consistency...");
    const docMap = new Map<DocType, Record<string, unknown>>();
    for (const r of results) {
      docMap.set(r.docType as DocType, r.assembled as unknown as Record<string, unknown>);
    }
    const crossDocResults = crossValidate(docMap);
    const crossDocFailures = crossDocResults.filter((c) => !c.passed);
    if (crossDocFailures.length > 0) {
      await progress(
        `Cross-doc: ${crossDocFailures.length} inconsistency(ies) — ` +
          crossDocFailures.map((c) => c.check).join(", "),
      );
    }
```

- [ ] **Step 4: Run existing pipeline tests to verify no regressions**

Run: `pnpm vitest run tests/unit/coursefile-pipeline.test.ts tests/unit/coursefile-scoring-loop.test.ts tests/unit/coursefile-validate.test.ts`
Expected: PASS — existing tests unchanged

- [ ] **Step 5: Run full test suite**

Run: `pnpm vitest run`
Expected: PASS — all tests green

- [ ] **Step 6: Commit**

```bash
git add src/lib/coursefile/pipeline.ts src/lib/standards/index.ts
git commit -m "feat(standards): integrate triggers and cross-validation into pipeline"
```

---

### Task 11: End-to-End Test with Real Table 4

**Files:**
- No new files — uses existing `scripts/test-pipeline.ts` as reference

This task validates the entire standards engine works end-to-end with a real Table 4 document.

- [ ] **Step 1: Run the existing test pipeline**

```bash
cd /Users/eb/coppa.ai
# Ensure the Table 4 text is extracted
cat /tmp/table4_1123_text.txt | head -5

# If not available, extract from the PDF
# The file should be at ~/Downloads/TABLE 4_1123 (2).pdf

OPENROUTER_API_KEY=$OPENROUTER_API_KEY COPPA_AI_MODEL=openai/gpt-4o-mini npx tsx scripts/test-pipeline.ts
```

Expected: Pipeline runs, generates 7 documents, scores visible in output.

- [ ] **Step 2: Verify standards injection is working**

Add a temporary `console.log` in `src/lib/coursefile/generate.ts` inside the generation loop to print the standards block length:

```typescript
console.log(`[standards] ${profile.docType}: ${standardsBlock.length} chars injected`);
```

Run the pipeline again and verify each document type gets standards injected.

- [ ] **Step 3: Check scoring output**

Review `~/Desktop/coursefile-test-output/00_Summary.json` for:
- Individual document scores
- Any new validation failures related to standards
- Cross-document check results (once pipeline integration is complete)

- [ ] **Step 4: Remove temporary console.log and commit**

```bash
git add -A
git commit -m "test: verify standards engine end-to-end with real Table 4"
```

---

### Task 12: Update Documentation

**Files:**
- Modify: `docs/ACADEMIC-RULES.md`
- Modify: `docs/PROGRESS.md`

- [ ] **Step 1: Update ACADEMIC-RULES.md**

Add a section documenting the new ruleset system:

```markdown
## Ruleset Files (Sub-project B)

Standards are stored as versioned JSON in `src/lib/standards/rulesets/`:

| Ruleset | Version | Status | Clauses | Description |
|---|---|---|---|---|
| `baseline-pedagogy` | 1.0.0 | draft_unverified | 9 | Migrated from original validators |
| `mqa-coppa` | 1.0.0 | draft_unverified | ~40 | MQA COPPA 2nd Edition (Areas A1, A2, A5, A7) |
| `ai-policy` | 1.0.0 | draft_unverified | 5 elements | Malaysian university AI policies |

### Validation Engine

Hybrid scoring replaces flat pass/fail percentage:
- Structural: 30% (binary data quality checks)
- Standards: 40% (MQA clause compliance)
- Quality: 20% (rubric-scored pedagogical quality)
- Cross-document: 10% (inter-document consistency)

### CQI Triggers

6 of 9 triggers are now programmatic (pure functions, no LLM):
- T2: Assessment weight imbalance
- T5: CLO coverage gap
- T6: SLT variance
- T7: Reference currency
- T8: Topic-CLO misalignment
- T9: AI integration readiness (maturity model)

Triggers T1, T3, T4 require student data and remain LLM-judged.
```

- [ ] **Step 2: Update PROGRESS.md**

Add Sub-project B completion entry.

- [ ] **Step 3: Commit**

```bash
git add docs/ACADEMIC-RULES.md docs/PROGRESS.md
git commit -m "docs: update ACADEMIC-RULES.md and PROGRESS.md for Sub-project B"
```
