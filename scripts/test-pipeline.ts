/**
 * Local pipeline test: runs the full standard-driven generation pipeline
 * against a real Table 4 PDF.
 *
 * Supports:
 *   OPENROUTER_API_KEY + COPPA_AI_MODEL=openai/gpt-4o-mini  (OpenRouter)
 *   DEEPSEEK_API_KEY   + COPPA_AI_MODEL=deepseek-chat        (DeepSeek native)
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";

// --- Resolve provider ---
const ARIASETA_KEY = process.env.ARIASETA_API_KEY ?? "";
const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY ?? "";
const API_KEY = ARIASETA_KEY || OPENROUTER_KEY;
if (!API_KEY) { console.error("Set ARIASETA_API_KEY or OPENROUTER_API_KEY env var"); process.exit(1); }

const ARIASETA_URL = process.env.ARIASETA_ROUTER_URL ?? "https://router.ariaseta.com/api/v1";
const API_URL = ARIASETA_KEY
  ? `${ARIASETA_URL}/chat/completions`
  : "https://openrouter.ai/api/v1/chat/completions";
const PROVIDER = ARIASETA_KEY ? "Ariaseta" : "OpenRouter";
const MODEL = process.env.COPPA_AI_MODEL ?? (ARIASETA_KEY ? "deepseek-flash" : "openai/gpt-4o-mini");
const OUTPUT_DIR = join(process.env.HOME!, "Desktop/coursefile-test-output");

// --- LLM call wrapper ---
let callCount = 0;
let totalInputTokens = 0;
let totalOutputTokens = 0;

async function llmCall(system: string, user: string): Promise<string> {
  callCount++;
  const callNum = callCount;
  const start = Date.now();
  console.log(`  [LLM #${callNum}] calling ${MODEL} via ${PROVIDER}... (${system.length + user.length} chars input)`);

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: 65536,
      temperature: 0.3,
    }),
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await res.json() as any;
  if (data.error) throw new Error(`LLM error: ${JSON.stringify(data.error)}`);

  const content = data.choices?.[0]?.message?.content ?? "";
  const usage = data.usage ?? {};
  totalInputTokens += usage.prompt_tokens ?? 0;
  totalOutputTokens += usage.completion_tokens ?? 0;

  console.log(`  [LLM #${callNum}] done in ${Date.now() - start}ms (${usage.prompt_tokens ?? "?"}→${usage.completion_tokens ?? "?"} tokens, ${content.length} chars)`);
  return content;
}

// --- Main pipeline ---
async function main() {
  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("  COURSEFILE.AI — Local Pipeline Test");
  console.log("  Model: " + MODEL);
  console.log("  Input: TABLE 4_1123 (MBA1123 - Accounting and Finance)");
  console.log("═══════════════════════════════════════════════════════════\n");

  mkdirSync(OUTPUT_DIR, { recursive: true });

  // 1. Load extracted text
  const rawText = readFileSync("/tmp/table4_1123_text.txt", "utf-8");
  console.log(`[1] Document loaded: ${rawText.length} chars\n`);

  // 2. Extract CourseContext
  console.log("[2] EXTRACTING CourseContext...");
  const { extractCourseContext, validateInputCompleteness } = await import("../src/lib/coursefile/extract.js");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let ctx: any;
  try {
    ctx = await extractCourseContext(rawText, { llmCall });
    console.log(`  ✓ Course: ${ctx.course.code} — ${ctx.course.name} (${ctx.course.credits} credits)`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    console.log(`  ✓ CLOs: ${ctx.clos.length} (${ctx.clos.map((c: any) => `${c.id}: ${c.bloomCode}/${c.plo}`).join(", ")})`);
    console.log(`  ✓ Topics: ${ctx.topics.length} weeks`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    console.log(`  ✓ Assessments: ${ctx.assessments.length} (${ctx.assessments.map((a: any) => `${a.name} ${a.weight}%`).join(", ")})`);
    console.log(`  ✓ SLT total: ${ctx.slt.total ?? "not specified"}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    console.error(`  ✗ Extraction failed: ${err.message}`);
    writeFileSync(join(OUTPUT_DIR, "extraction-error.txt"), err.message);
    return;
  }

  // Save extracted context
  writeFileSync(join(OUTPUT_DIR, "00_CourseContext.json"), JSON.stringify(ctx, null, 2));
  console.log(`  → Saved to 00_CourseContext.json\n`);

  // 3. Validate input
  console.log("[3] VALIDATING input completeness...");
  const issues = validateInputCompleteness(ctx);
  if (issues.length === 0) {
    console.log("  ✓ No issues found\n");
  } else {
    for (const issue of issues) {
      console.log(`  ${issue.severity === "ask" ? "⚠" : "△"} [${issue.severity.toUpperCase()}] ${issue.field}: ${issue.message}`);
    }
    console.log("");
  }
  writeFileSync(join(OUTPUT_DIR, "00_InputValidation.json"), JSON.stringify(issues, null, 2));

  // 4. Search academic references
  console.log("[4] SEARCHING OpenAlex for Q1 references...");
  const { searchAcademicReferences } = await import("../src/lib/coursefile/references.js");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let refs: any[] = [];
  try {
    refs = await searchAcademicReferences({
      courseName: ctx.course.name,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      cloKeywords: ctx.clos.map((c: any) => c.statement.slice(0, 50)),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q1 = refs.filter((r: any) => r.quartile === "Q1").length;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q2 = refs.filter((r: any) => r.quartile === "Q2").length;
    console.log(`  ✓ Found ${refs.length} papers (${q1} Q1, ${q2} Q2)`);
    for (const ref of refs.slice(0, 5)) {
      console.log(`    - ${ref.authors.slice(0, 40)} (${ref.year}) "${ref.title.slice(0, 60)}..." [${ref.quartile}, ${ref.citations} cit]`);
    }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    console.log(`  △ Search failed: ${err.message} — continuing without refs`);
  }
  writeFileSync(join(OUTPUT_DIR, "00_AcademicRefs.json"), JSON.stringify(refs, null, 2));
  console.log("");

  // 5. Generate documents
  console.log("[5] GENERATING documents with standard profiles...\n");
  const { generateDocument } = await import("../src/lib/coursefile/generate.js");
  const { getProfile, hasProfile } = await import("../src/lib/coursefile/profiles/index.js");

  const docTypes = [
    { docType: "table4", label: "1. Table 4 Improvement" },
    { docType: "textbook", label: "2. Textbook Outline" },
    { docType: "lesson_plan", label: "3. Lesson Plan & Assessment Briefs" },
    { docType: "jsu", label: "4. JSU CLO-PLO Analysis" },
    { docType: "cap", label: "5. Course Assessment Plan" },
    { docType: "teaching_activities", label: "6. Teaching Activities" },
    { docType: "cqi", label: "7. CQI Report" },
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const results: any[] = [];

  for (const task of docTypes) {
    console.log(`  ── ${task.label} ──`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (!hasProfile(task.docType as any)) {
      console.log(`  ⊘ No profile — skipping\n`);
      continue;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const profile = getProfile(task.docType as any);
    try {
      const result = await generateDocument(profile, ctx, refs, { llmCall, maxRetries: 1 });

      // Save assembled JSON
      const filename = `${task.docType}_assembled.json`;
      writeFileSync(join(OUTPUT_DIR, filename), JSON.stringify(result.assembled, null, 2));

      // Log validation results
      const v = result.validation;
      console.log(`  Score: ${v.score}/100 ${v.passed ? "✓ PASS" : "✗ FAIL"}`);
      if (!v.passed) {
        for (const f of v.failures.slice(0, 3)) {
          console.log(`    ✗ ${f}`);
        }
      }
      for (const r of [...v.structural, ...v.quality]) {
        if (r.passed) continue;
        console.log(`    ✗ ${r.check}: ${r.reason.slice(0, 100)}`);
      }

      results.push({ docType: task.docType, label: task.label, score: v.score, passed: v.passed, failures: v.failures });
      console.log("");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      console.log(`  ✗ Generation failed: ${err.message}\n`);
      results.push({ docType: task.docType, label: task.label, score: 0, passed: false, failures: [err.message] });
    }
  }

  // 6. Generate DOCX and PDF from templates
  console.log("[6] GENERATING DOCX & PDF documents...\n");
  const { generateDocxFromTemplate, convertDocxToPdf } = await import("../src/lib/whatsapp/docx-generator.js");
  const { join: joinPath } = await import("node:path");

  const templateDir = joinPath(process.cwd(), "src", "lib", "whatsapp", "templates");
  const templateMap: Record<string, string> = {
    table4: "table4-review-template.docx",
    textbook: "textbook-template.docx",
    lesson_plan: "lesson-plan-template.docx",
    jsu: "jsu-cloplo-template.docx",
    cap: "cap-template.docx",
    teaching_activities: "teaching-activities-template.docx",
    cqi: "cqi-template.docx",
  };

  for (const r of results) {
    if (r.score === 0) {
      console.log(`  ⊘ ${r.label}: skipping (score 0)`);
      continue;
    }

    const templateFile = templateMap[r.docType];
    if (!templateFile) continue;

    try {
      // Load assembled JSON
      const assembledPath = join(OUTPUT_DIR, `${r.docType}_assembled.json`);
      const assembled = JSON.parse(readFileSync(assembledPath, "utf-8"));

      // Generate DOCX
      const templatePath = joinPath(templateDir, templateFile);
      const docxBuffer = await generateDocxFromTemplate(templatePath, assembled);
      const docxFilename = `${r.docType}.docx`;
      writeFileSync(join(OUTPUT_DIR, docxFilename), docxBuffer);
      console.log(`  ✓ ${r.label}: ${docxFilename} (${(docxBuffer.length / 1024).toFixed(0)} KB)`);

      // Convert to PDF
      const pdfBuffer = await convertDocxToPdf(docxBuffer);
      if (pdfBuffer) {
        const pdfFilename = `${r.docType}.pdf`;
        writeFileSync(join(OUTPUT_DIR, pdfFilename), pdfBuffer);
        console.log(`    → ${pdfFilename} (${(pdfBuffer.length / 1024).toFixed(0)} KB)`);
      } else {
        console.log(`    △ PDF conversion not available (needs LibreOffice)`);
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      console.log(`  ✗ ${r.label}: DOCX failed — ${err.message}`);
    }
  }
  console.log("");

  // 7. Summary
  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("  RESULTS SUMMARY");
  console.log("═══════════════════════════════════════════════════════════\n");

  for (const r of results) {
    console.log(`  ${r.passed ? "✓" : "✗"} ${r.label.padEnd(40)} ${r.score}/100`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const avg = results.length > 0 ? Math.round(results.reduce((s: number, r: any) => s + r.score, 0) / results.length) : 0;
  console.log(`\n  Average: ${avg}/100`);
  console.log(`  LLM calls: ${callCount}`);
  console.log(`  Tokens: ${totalInputTokens} input + ${totalOutputTokens} output = ${totalInputTokens + totalOutputTokens} total`);

  // Estimate cost (GPT-4o-mini via OpenRouter)
  const costInput = (totalInputTokens / 1_000_000) * 0.15;
  const costOutput = (totalOutputTokens / 1_000_000) * 0.60;
  console.log(`  Cost: $${(costInput + costOutput).toFixed(4)} (RM${((costInput + costOutput) * 4.4).toFixed(2)})`);

  writeFileSync(join(OUTPUT_DIR, "00_Summary.json"), JSON.stringify({
    model: MODEL,
    results,
    averageScore: avg,
    llmCalls: callCount,
    tokens: { input: totalInputTokens, output: totalOutputTokens, total: totalInputTokens + totalOutputTokens },
    costUSD: costInput + costOutput,
    costMYR: (costInput + costOutput) * 4.4,
    issues,
    refsFound: refs.length,
  }, null, 2));

  console.log(`\n  All output saved to: ~/Desktop/coursefile-test-output/`);
  console.log("═══════════════════════════════════════════════════════════\n");
}

main().catch(e => console.error("FATAL:", e));
