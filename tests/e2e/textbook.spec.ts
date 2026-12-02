import { expect, test, type Page } from "@playwright/test";
import { getDocumentProxy, extractText } from "unpdf";
import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import { signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });
test.skip(!process.env.E2E_WORKER, "Needs the background worker: run with E2E_WORKER=1 alongside `pnpm worker`");

const owner = uniqueEmail("book");
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
let projectId = "";

async function table4Docx(): Promise<Buffer> {
  const cell = (t: string) => new TableCell({ children: [new Paragraph({ children: [new TextRun(t)] })] });
  return Packer.toBuffer(
    new Document({ sections: [{ children: [
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Table 4: Course Information")] }),
      new Paragraph("Principles of Marketing (DBA 4123), 3 credits."),
      new Table({ rows: [new TableRow({ children: [cell("CLO"), cell("Statement")] }), new TableRow({ children: [cell("CLO1"), cell("Explain marketing concepts")] })] }),
    ] }] }),
  );
}

async function pdfText(page: Page, href: string): Promise<{ text: string; pages: number }> {
  const res = await page.request.get(href);
  expect(res.status()).toBe(200);
  const body = new Uint8Array(await res.body());
  expect(Buffer.from(body.subarray(0, 5)).toString()).toBe("%PDF-");
  const pdf = await getDocumentProxy(body);
  const { text } = await extractText(pdf, { mergePages: true });
  return { text: Array.isArray(text) ? text.join(" ") : text, pages: pdf.numPages };
}

async function connect(page: Page, label: string, key: string) {
  const form = page.getByRole("form", { name: `${label} API key` });
  await form.getByLabel(`${label} API key`).fill(key);
  await form.getByRole("button", { name: /Save key & load models/ }).click();
  await expect(form.getByRole("status")).toContainText("key saved");
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
}

async function createAndPlan(page: Page, title: string, model: string) {
  await page.goto(`/workspace/projects/${projectId}/textbook`);
  const newBook = page.getByRole("button", { name: "New textbook" });
  const form = page.getByRole("form", { name: "Create textbook" });
  await expect(newBook.or(form)).toBeVisible();
  if (await newBook.isVisible()) await newBook.click(); // the project already has a textbook
  await form.getByLabel("Title (optional)").fill(title);
  await form.getByLabel("Depth").selectOption("concise");
  await form.getByLabel("Model").selectOption(model);
  await form.getByRole("button", { name: "Plan textbook" }).click();
  await expect(page.getByTestId("book-status")).toContainText("Planned — ready to generate", { timeout: 45_000 });
  await expect(page.getByTestId("chapter-row")).toHaveCount(2);
}

test("setup: project with analysed Table 4 (project memory has the course information)", async ({ page }) => {
  await signUpWithInstitution(page, { email: owner, name: "Bella Book", institution: `Book Uni ${Date.now()}` });
  await page.goto("/workspace/settings/ai");
  await connect(page, "Anthropic (Claude)", "sk-ant-mock-valid-" + "b".repeat(30));
  await connect(page, "OpenRouter (many providers)", "sk-or-mock-valid-" + "o".repeat(30));
  await page.goto("/workspace/agents/jebat");
  await page.getByLabel("New project title").fill("DBA4123 Textbook project");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\?p=[0-9a-f-]{36}/);
  projectId = new URL(page.url()).searchParams.get("p")!;

  // Without course information the Studio explains what to do first (no fake planning).
  await page.goto(`/workspace/projects/${projectId}/textbook`);
  await expect(page.getByText("The project has no course information yet")).toBeVisible();

  await page.goto(`/workspace/agents/jebat?p=${projectId}`);
  await page.getByLabel("Upload project documents").setInputFiles({ name: "DBA4123_Table_4.docx", mimeType: DOCX, buffer: await table4Docx() });
  await expect(page.getByTestId("doc-status")).toHaveText("Ready", { timeout: 45_000 });
  await page.getByLabel("Model", { exact: true }).selectOption("anthropic:claude-opus-5-5");
  await page.getByLabel("Message JEBAT").fill("#readproject Please analyze my Table 4.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByLabel("Tool activity")).toContainText("Saved project context v1");
});

test("generates a textbook section by section, recovering from truncated output, then compiles real PDFs", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await createAndPlan(page, "Marketing Textbook [[FAULT:truncate]]", "anthropic:claude-opus-5-5");
  await expect(page.getByTestId("chapter-row").nth(0)).toContainText("Introduction to Marketing");
  await expect(page.getByTestId("book-progress-text")).toHaveText(/^0 of 5 sections · 0 of 2 chapters · 0 words$/);

  await page.getByRole("button", { name: "Generate all chapters" }).click();
  await expect(page.getByTestId("book-status")).toContainText("Completed", { timeout: 90_000 });
  await expect(page.getByTestId("book-progress-text")).toContainText("5 of 5 sections · 2 of 2 chapters");
  // Every section hit the output limit and was continued from its checkpoint.
  await expect(page.getByText(/recovered from truncation ×1/)).toHaveCount(5);

  // Chapter preview: complete, ordered, no duplicated overlap from the continuation.
  await page.getByRole("button", { name: "Preview chapter 1" }).click();
  const preview = page.getByLabel("Preview of chapter 1");
  await expect(preview.getByRole("heading", { name: "What is marketing" })).toBeVisible();
  const text = (await preview.innerText()).replace(/\s+/g, " ");
  expect(text).toContain("point 18 explains how marketing creates");
  expect(text.match(/point 11 explains how/g)).toHaveLength(3); // once per section (3 sections), never twice
  expect(text).not.toMatch(/point 11 explains how marketing creates and delivers value to customers through clear and evidence-based practice\. In What is marketing, point 11/);

  // User edit is saved on that section only.
  await preview.getByRole("button", { name: "Edit" }).first().click();
  await preview.getByLabel("Edit What is marketing").fill("Edited by the lecturer: marketing is the management process that identifies, anticipates and satisfies customer needs profitably.");
  await preview.getByRole("button", { name: "Save changes" }).click();
  await expect(preview.getByText("Edited by the lecturer: marketing is the management process")).toBeVisible();
  await expect(preview.getByText("point 18 explains how").first()).toBeVisible(); // other sections untouched

  // Complete book → a real PDF with every chapter, in order, labelled as a draft (not incomplete).
  await page.getByRole("button", { name: "Download complete textbook as PDF" }).click();
  const card = page.getByLabel("Compiled files").getByTestId("file-card").first();
  await expect(card).toContainText("Marketing-Textbook");
  const book = await pdfText(page, (await card.getByRole("link", { name: "Download" }).getAttribute("href"))!);
  expect(book.pages).toBeGreaterThanOrEqual(5);
  expect(book.text).toContain("Chapter 1 — Introduction to Marketing");
  expect(book.text).toContain("Chapter 2 — The Marketing Mix");
  expect(book.text.indexOf("Chapter 1 — Introduction")).toBeLessThan(book.text.indexOf("Chapter 2 — The Marketing Mix"));
  expect(book.text).toContain("Edited by the lecturer");
  expect(book.text).toContain("Glossary");
  expect(book.text).toContain("Sources and further reading");
  expect(book.text).not.toContain("INCOMPLETE");

  // Single-chapter PDF and Word exports.
  await page.getByRole("button", { name: "Chapter 2 as PDF" }).click();
  const chapterCard = page.getByLabel("Compiled files").getByTestId("file-card").nth(1);
  const ch2 = await pdfText(page, (await chapterCard.getByRole("link", { name: "Download" }).getAttribute("href"))!);
  expect(ch2.text).toContain("Chapter 2 — The Marketing Mix");
  expect(ch2.text).not.toContain("Chapter 1 — Introduction");
  await page.getByRole("button", { name: "Chapter 1 as Word" }).click();
  const docxCard = page.getByLabel("Compiled files").getByTestId("file-card").nth(2);
  const docx = await page.request.get((await docxCard.getByRole("link", { name: "Download" }).getAttribute("href"))!);
  expect((await docx.body()).subarray(0, 2).toString()).toBe("PK");

  // Regenerating one chapter leaves the other untouched.
  await page.getByRole("button", { name: "Regenerate chapter 2" }).click();
  await expect(page.getByTestId("book-status")).toContainText("Completed", { timeout: 60_000 });
  // (Chapter 1's preview is still open from above.) Its edited text survived the regeneration of chapter 2.
  await expect(page.getByLabel("Preview of chapter 1").getByText("Edited by the lecturer")).toBeVisible();
});

test("a provider outage stops at the failed section, keeps finished work, labels exports incomplete, and resume finishes it", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  await createAndPlan(page, "Outage Textbook [[FAULT:outage]]", "openrouter:meta-llama/llama-4-maverick");
  await page.getByRole("button", { name: "Generate all chapters" }).click();

  await expect(page.getByTestId("book-status")).toContainText("Partially completed", { timeout: 120_000 });
  await expect(page.getByTestId("book-detail")).toContainText("Stopped at chapter 2, section “Place and promotion”");
  await expect(page.getByTestId("book-progress-text")).toContainText("4 of 5 sections · 1 of 2 chapters");
  await expect(page.getByTestId("chapter-error")).toContainText("Place and promotion");
  await expect(page.getByTestId("chapter-row").nth(0)).toContainText("Completed");

  // The partial edition is exportable and clearly labelled.
  await page.getByRole("button", { name: "Download incomplete textbook as PDF" }).click();
  const card = page.getByLabel("Compiled files").getByTestId("file-card").first();
  const partial = await pdfText(page, (await card.getByRole("link", { name: "Download" }).getAttribute("href"))!);
  expect(partial.text).toContain("INCOMPLETE EDITION: 1 of 2 chapters");
  expect(partial.text).toContain("Chapters not included in this edition");
  expect(partial.text).toContain("Chapter 1 — Introduction to Marketing");
  expect(partial.text).not.toContain("Chapter 2 — The Marketing Mix\n");

  // Resume continues only the unfinished part and completes the book.
  await page.getByRole("button", { name: "Resume generation" }).click();
  await expect(page.getByTestId("book-status")).toContainText("Completed", { timeout: 90_000 });
  await expect(page.getByTestId("book-progress-text")).toContainText("5 of 5 sections · 2 of 2 chapters");
  await expect(page.getByTestId("chapter-error")).toHaveCount(0);

  // A finished textbook can be deleted (two-step confirm); the other one stays.
  await page.getByRole("button", { name: "Delete textbook" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(page.getByLabel("Textbook", { exact: true }).locator("option")).toHaveCount(1);
  await expect(page.getByLabel("Textbook", { exact: true })).not.toContainText("Outage Textbook");
});

test("JEBAT drives the textbook engine from chat; other users cannot touch the textbook", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto(`/workspace/agents/jebat?p=${projectId}`);
  await page.getByLabel("Model", { exact: true }).selectOption("anthropic:claude-opus-5-5");
  await page.getByLabel("Message JEBAT").fill("#textbookstatus how is my textbook doing?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Textbook status: completed")).toBeVisible();
  await expect(page.getByLabel("Tool activity")).toContainText("sections");

  await page.getByLabel("Message JEBAT").fill("#exporttextbook convert chapter 1 to PDF");
  await page.getByRole("button", { name: "Send message" }).click();
  const card = page.getByTestId("file-card").first();
  await expect(card).toContainText("Chapter-1.pdf");
  expect((await pdfText(page, (await card.getByRole("link", { name: "Download" }).getAttribute("href"))!)).text).toContain("Chapter 1 — Introduction to Marketing");

  // The prompt carries the textbook state and the textbook module only when relevant.
  const req = await (await fetch(`http://127.0.0.1:4010/__last?q=${encodeURIComponent("#textbookstatus")}`)).json();
  expect(req.tools).toEqual(expect.arrayContaining(["start_textbook", "textbook_status", "generate_textbook", "export_textbook"]));
  expect(req.system).toContain("### Module: textbook-generation");
  expect(req.system).toContain('"textbook":{"title":"Marketing Textbook'); // the outage book was deleted above

  // Privacy: another user (other institution) gets 404 for every textbook endpoint.
  const idResponse = page.waitForResponse((r) => /\/api\/textbooks\/[0-9a-f-]{36}$/.test(r.url()) && r.request().method() === "GET");
  await page.goto(`/workspace/projects/${projectId}/textbook`);
  const textbookId = /\/api\/textbooks\/([0-9a-f-]{36})$/.exec((await idResponse).url())![1]!;
  const other = await browser.newContext();
  const op = await other.newPage();
  await signUpWithInstitution(op, { email: uniqueEmail("book-other"), name: "Omar Other", institution: `Other Book Uni ${Date.now()}` });
  expect((await op.request.get(`/api/textbooks/${textbookId}`)).status()).toBe(404);
  expect((await op.request.post(`/api/textbooks/${textbookId}/generate`, { data: {} })).status()).toBe(404);
  expect((await op.request.post(`/api/textbooks/${textbookId}/compile`, { data: { format: "pdf" } })).status()).toBe(404);
  expect((await op.request.post(`/api/textbooks/${textbookId}/control`, { data: { action: "cancel" } })).status()).toBe(404);
  expect((await op.request.post(`/api/projects/${projectId}/textbooks`, { data: {} })).status()).toBe(404);
  expect((await op.request.get(`/workspace/projects/${projectId}/textbook`)).status()).toBe(404);
  await other.close();
});
