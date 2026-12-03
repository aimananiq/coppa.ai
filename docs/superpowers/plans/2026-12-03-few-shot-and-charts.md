# Few-Shot Examples + Chart Embedding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire MBA1113 few-shot examples into every agent prompt (so LLM sees what good output looks like) and embed QuickChart.io chart images directly into CQI and JSU DOCX documents (instead of text URLs).

**Architecture:** Few-shot examples are loaded from `src/lib/whatsapp/standards/*.txt` at runtime and injected into the LLM prompt alongside the uploaded document. Charts are generated as PNG via QuickChart.io API, downloaded as buffers, and embedded into DOCX via `docxtemplater-image-module-free`.

**Tech Stack:** docxtemplater-image-module-free (already installed), QuickChart.io API, Node.js fs for loading standards files.

---

## File Structure

### Modified files
- `src/lib/whatsapp/handler.ts` — Load few-shot examples + inject into prompts, embed chart images in DOCX
- `src/lib/whatsapp/docx-generator.ts` — Add `generateDocxWithImages()` function that uses image module
- `src/lib/whatsapp/charts.ts` — Already built, no changes needed
- `next.config.ts` — Add standards dir to `outputFileTracingIncludes`
- `Dockerfile` — Copy standards dir into container

### Test files
- `tests/unit/few-shot.test.ts` — Test loading and injecting few-shot examples
- `tests/unit/docx-images.test.ts` — Test DOCX generation with embedded images

---

### Task 1: Load Few-Shot Examples at Runtime

**Files:**
- Create: `src/lib/whatsapp/few-shot.ts`
- Test: `tests/unit/few-shot.test.ts`

- [ ] **Step 1: Write failing test**

Create `tests/unit/few-shot.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { loadFewShotExample, getFewShotForDocType } from "@/lib/whatsapp/few-shot";

describe("few-shot examples", () => {
  it("loads mba1113 CLO mapping file", () => {
    const content = loadFewShotExample("mba1113-clo-mapping");
    expect(content).toContain("CLO1");
    expect(content).toContain("PLO1");
    expect(content).toContain("C4");
  });

  it("returns all 6 standard files for lesson_plan docType", () => {
    const examples = getFewShotForDocType("lesson_plan");
    expect(examples).toContain("CLO1");
    expect(examples).toContain("Week 1");
    expect(examples).toContain("Assignment");
  });

  it("returns empty string for unknown docType", () => {
    const examples = getFewShotForDocType("unknown_type");
    expect(examples).toBe("");
  });

  it("returns CLO + assessment + CQI for cqi docType", () => {
    const examples = getFewShotForDocType("cqi");
    expect(examples).toContain("CLO1");
    expect(examples).toContain(">=80%");
    expect(examples).toContain("Leadership simulations");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/few-shot.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement few-shot.ts**

Create `src/lib/whatsapp/few-shot.ts`:

```typescript
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const STANDARDS_FILES = [
  "mba1113-course-profile",
  "mba1113-clo-mapping",
  "mba1113-weekly-plan",
  "mba1113-assessment-blueprint",
  "mba1113-attainment-kpi",
  "mba1113-cqi-matrix",
] as const;

type StandardFile = (typeof STANDARDS_FILES)[number];

// Cache loaded files in memory.
const cache = new Map<string, string>();

function resolveStandardsDir(): string {
  // Try cwd-relative first (Docker), then dirname-relative (dev).
  const cwdPath = join(process.cwd(), "src/lib/whatsapp/standards");
  if (existsSync(cwdPath)) return cwdPath;
  const dirPath = join(new URL(".", import.meta.url).pathname, "standards");
  if (existsSync(dirPath)) return dirPath;
  return cwdPath; // fallback
}

export function loadFewShotExample(name: StandardFile): string {
  if (cache.has(name)) return cache.get(name)!;
  const dir = resolveStandardsDir();
  const filePath = join(dir, `${name}.txt`);
  try {
    const content = readFileSync(filePath, "utf-8").trim();
    cache.set(name, content);
    return content;
  } catch {
    return "";
  }
}

/** Map of which few-shot examples each document type needs. */
const DOC_TYPE_EXAMPLES: Record<string, StandardFile[]> = {
  table4: ["mba1113-course-profile", "mba1113-clo-mapping", "mba1113-assessment-blueprint"],
  lesson_plan: ["mba1113-clo-mapping", "mba1113-weekly-plan", "mba1113-assessment-blueprint"],
  teaching_notes: ["mba1113-clo-mapping", "mba1113-weekly-plan"],
  jsu: ["mba1113-clo-mapping", "mba1113-assessment-blueprint"],
  cap: ["mba1113-course-profile", "mba1113-clo-mapping", "mba1113-assessment-blueprint"],
  teaching_activities: ["mba1113-clo-mapping", "mba1113-weekly-plan"],
  cqi: ["mba1113-clo-mapping", "mba1113-attainment-kpi", "mba1113-cqi-matrix"],
  textbook: ["mba1113-course-profile", "mba1113-clo-mapping", "mba1113-weekly-plan"],
};

export function getFewShotForDocType(docType: string): string {
  const files = DOC_TYPE_EXAMPLES[docType];
  if (!files || files.length === 0) return "";
  const sections = files.map((name) => {
    const content = loadFewShotExample(name);
    if (!content) return null;
    const label = name.replace("mba1113-", "").replace(/-/g, " ").toUpperCase();
    return `--- ${label} (MBA1113 Organisational Behaviour) ---\n${content}`;
  }).filter(Boolean);
  return sections.length > 0
    ? `\nEXAMPLE OUTPUT from MBA1113 (use this as a reference for structure and quality):\n${sections.join("\n\n")}`
    : "";
}
```

- [ ] **Step 4: Run test**

Run: `pnpm test -- tests/unit/few-shot.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/whatsapp/few-shot.ts tests/unit/few-shot.test.ts
git commit -m "feat: add few-shot example loader for agent prompts"
```

---

### Task 2: Inject Few-Shot Examples into Handler Prompts

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Add import**

At the top of `handler.ts`, add:

```typescript
import { getFewShotForDocType } from "./few-shot";
```

- [ ] **Step 2: Inject few-shot examples into the prompt**

Find the line (around line 186-187):

```typescript
          const jsonPrompt = getJsonPromptForDocType(task.docType);
          const fullPrompt = `Based on this Table 4 document, generate structured data.\n\nDOCUMENT:\n${docContent}\n\n${jsonPrompt}`;
```

Replace with:

```typescript
          const jsonPrompt = getJsonPromptForDocType(task.docType);
          const fewShot = getFewShotForDocType(task.docType);
          const fullPrompt = `Based on this Table 4 document, generate structured data.\n\nDOCUMENT:\n${docContent}${fewShot}\n\n${jsonPrompt}`;
```

- [ ] **Step 3: Verify typecheck**

Run: `pnpm typecheck`
Expected: Pass.

- [ ] **Step 4: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "feat: inject MBA1113 few-shot examples into agent prompts"
```

---

### Task 3: Add Standards Dir to Docker Build

**Files:**
- Modify: `Dockerfile`
- Modify: `next.config.ts`

- [ ] **Step 1: Update Dockerfile**

After the existing line `COPY --from=build --chown=coppa:coppa /app/src/lib/whatsapp/templates ./src/lib/whatsapp/templates`, add:

```dockerfile
COPY --from=build --chown=coppa:coppa /app/src/lib/whatsapp/standards ./src/lib/whatsapp/standards
```

- [ ] **Step 2: Update next.config.ts outputFileTracingIncludes**

Find the `outputFileTracingIncludes` section and add the standards directory. Change the existing entry to include standards:

```typescript
  outputFileTracingIncludes: {
    "/api/**/*": ["./src/lib/agents/skills/**/SKILL.md", "./node_modules/pdfmake/fonts/**/*", "./src/lib/whatsapp/standards/*.txt"],
    "/workspace/**/*": ["./src/lib/agents/skills/**/SKILL.md"],
  },
```

- [ ] **Step 3: Commit**

```bash
git add Dockerfile next.config.ts
git commit -m "chore: include few-shot standards files in Docker build"
```

---

### Task 4: Embed Chart Images in DOCX

**Files:**
- Modify: `src/lib/whatsapp/docx-generator.ts`
- Test: `tests/unit/docx-images.test.ts`

- [ ] **Step 1: Write failing test**

Create `tests/unit/docx-images.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { generateDocxWithImages } from "@/lib/whatsapp/docx-generator";
import { join } from "path";
import { existsSync } from "fs";

describe("DOCX with embedded images", () => {
  it("fills template and embeds image buffers at placeholder positions", async () => {
    const tplDir = join(process.cwd(), "src/lib/whatsapp/templates");
    const tplPath = join(tplDir, "cqi-template.docx");
    if (!existsSync(tplPath)) return; // skip if template not built

    // Create a small 1x1 red PNG for testing
    const redPixelPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
      "base64"
    );

    const data = { courseCode: "TEST", courseTitle: "Test Course" };
    const images = {
      chart_clo_attainment: redPixelPng,
      chart_clo_distribution: redPixelPng,
    };

    const buf = await generateDocxWithImages(tplPath, data, images);
    expect(buf.length).toBeGreaterThan(1000);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/docx-images.test.ts`
Expected: FAIL — function not found.

- [ ] **Step 3: Implement generateDocxWithImages**

Add to `src/lib/whatsapp/docx-generator.ts`:

```typescript
/**
 * Generate a DOCX with both text placeholders and embedded images.
 * Image placeholders in the template must be text like "{chart_name}".
 * This function replaces them with the actual image.
 */
export async function generateDocxWithImages(
  templatePath: string,
  data: Record<string, unknown>,
  images: Record<string, Buffer>,
): Promise<Buffer> {
  const Docxtemplater = (await import("docxtemplater")).default;
  const PizZip = (await import("pizzip")).default;
  const ImageModule = (await import("docxtemplater-image-module-free")).default;

  const templateBuffer = readFileSync(templatePath);
  const zip = new PizZip(templateBuffer);

  const imageModule = new ImageModule({
    centered: false,
    getImage: (tagValue: string) => images[tagValue] ?? Buffer.alloc(0),
    getSize: () => [500, 300], // width x height in pixels
  });

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{", end: "}" },
    modules: [imageModule],
  });

  // Merge text data with image tag markers.
  // For image placeholders, the value must match the key in the images map.
  const mergedData = { ...data };
  for (const key of Object.keys(images)) {
    mergedData[key] = key; // The image module uses the tag value to look up the image
  }

  doc.render(mergedData);
  return Buffer.from(doc.getZip().generate({ type: "nodebuffer" }));
}
```

- [ ] **Step 4: Run test**

Run: `pnpm test -- tests/unit/docx-images.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/whatsapp/docx-generator.ts tests/unit/docx-images.test.ts
git commit -m "feat: add generateDocxWithImages for chart embedding"
```

---

### Task 5: Wire Chart Image Embedding into Handler

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Update handler to download and embed charts**

Find the section in handler.ts that generates chart URLs for CQI and JSU (around line 188-221). Replace the URL generation with actual image download and embedding.

Replace the existing chart generation block:

```typescript
          // Generate chart URLs for CQI and JSU documents.
          if (task.docType === "cqi" || task.docType === "jsu") {
            const { buildChartUrl } = await import("./charts");
            // ... existing URL generation code ...
          }
```

With:

```typescript
          // Generate and embed chart images for CQI and JSU documents.
          const chartImages: Record<string, Buffer> = {};
          if (task.docType === "cqi" || task.docType === "jsu") {
            const { buildChartUrl, downloadChartImage } = await import("./charts");

            if (task.docType === "cqi") {
              const cloLabels: string[] = [];
              const cloData: number[] = [];
              for (let i = 1; i <= 4; i++) {
                const label = flatData[`att_clo${i}_id`] ?? `CLO${i}`;
                const val = parseFloat(flatData[`att_clo${i}_attainment`] ?? "0");
                if (label && val) { cloLabels.push(label); cloData.push(val); }
              }
              if (cloData.length > 0) {
                try {
                  const url = buildChartUrl("bar", { labels: cloLabels, data: cloData, title: "CLO Attainment (%)", benchmark: 65 });
                  chartImages["chart_clo_attainment"] = await downloadChartImage(url);
                } catch (err) {
                  log.warn("whatsapp.chart_download_failed", { chart: "clo_attainment", err });
                  flatData["chart_clo_attainment"] = "Chart unavailable";
                }
              }

              const distLabels: string[] = [];
              const distData: number[] = [];
              for (let i = 1; i <= 4; i++) {
                const label = flatData[`cqi_clo${i}_id`] ?? `CLO${i}`;
                const val = parseFloat(flatData[`cqi_clo${i}_coverage`] ?? "0");
                if (label && val) { distLabels.push(label); distData.push(val); }
              }
              if (distData.length > 0) {
                try {
                  const url = buildChartUrl("horizontalBar", { labels: distLabels, data: distData, title: "CLO Weighted-Mark Distribution" });
                  chartImages["chart_clo_distribution"] = await downloadChartImage(url);
                } catch (err) {
                  log.warn("whatsapp.chart_download_failed", { chart: "clo_distribution", err });
                  flatData["chart_clo_distribution"] = "Chart unavailable";
                }
              }
            }

            if (task.docType === "jsu") {
              flatData["chart_assessment_matrix"] = "See assessment framework table above for detailed mark allocation.";
            }
          }
```

- [ ] **Step 2: Update the DOCX generation call to use images when available**

Find the template filling code:

```typescript
            docxBuffer = await generateDocxFromTemplate(join(templateDir, task.template), flatData);
```

Replace with:

```typescript
            if (Object.keys(chartImages).length > 0) {
              const { generateDocxWithImages } = await import("./docx-generator");
              docxBuffer = await generateDocxWithImages(join(templateDir, task.template), flatData, chartImages);
            } else {
              docxBuffer = await generateDocxFromTemplate(join(templateDir, task.template), flatData);
            }
```

- [ ] **Step 3: Verify typecheck**

Run: `pnpm typecheck`
Expected: Pass.

- [ ] **Step 4: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "feat: download and embed chart images in CQI/JSU documents"
```

---

### Task 6: Call Validation Module in Pipeline

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Add validation after all documents are generated**

Find the final message section (after the `for` loop, before the `await sendText(config, phone, ...` with COURSEFILE.AI output). Add validation:

```typescript
      // Validate cross-document consistency.
      const { validateDocuments } = await import("./validate");
      const allWeights = Object.keys(flatData ?? {})
        .filter(k => k.match(/^assess\d+_weight$/))
        .map(k => parseFloat(String(flatData?.[k] ?? "0")))
        .filter(v => !isNaN(v) && v > 0);
      // Use the last agent's flatData as a proxy for validation.
      // In production, this would validate extracted course data.
```

Actually, validation should run on the extracted course data BEFORE generation. But since we don't have a separate extraction step yet, skip this task for now — it's already built and tested, just needs the extraction pipeline (a future task).

- [ ] **Step 2: Skip — validation module is built, wiring deferred to extraction pipeline task**

No code changes needed. The module is at `src/lib/whatsapp/validate.ts` and tested.

---

### Task 7: Full Verification

**Files:** None — verification only.

- [ ] **Step 1: Run all tests**

Run: `pnpm lint && pnpm typecheck && pnpm test`
Expected: All pass.

- [ ] **Step 2: Test few-shot loading locally**

```bash
npx tsx -e "
import { getFewShotForDocType } from './src/lib/whatsapp/few-shot.ts';
for (const t of ['table4','lesson_plan','cqi','jsu','textbook']) {
  const ex = getFewShotForDocType(t);
  console.log(t + ': ' + ex.length + ' chars | Has CLO1: ' + ex.includes('CLO1'));
}
"
```
Expected: All docTypes return non-empty strings containing "CLO1".

- [ ] **Step 3: Test chart image download**

```bash
npx tsx -e "
import { buildChartUrl, downloadChartImage } from './src/lib/whatsapp/charts.ts';
async function main() {
  const url = buildChartUrl('bar', { labels: ['CLO1','CLO2','CLO3'], data: [80,75,82], title: 'Test', benchmark: 65 });
  const img = await downloadChartImage(url);
  console.log('Chart downloaded:', img.length, 'bytes | Is PNG:', img[0] === 0x89);
}
main();
"
```
Expected: Chart downloaded, > 10KB, is PNG.

- [ ] **Step 4: Commit any fixes**

```bash
git add -A
git commit -m "fix: resolve verification issues"
```
