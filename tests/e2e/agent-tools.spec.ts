import { expect, test, type Page } from "@playwright/test";
import { signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });
const owner = uniqueEmail("tools");
const MOCK = "http://127.0.0.1:4010";
let fileUrl = "";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lastRequest = async (q: string): Promise<Record<string, any>> => (await fetch(`${MOCK}/__last?q=${encodeURIComponent(q)}`)).json();

async function connect(page: Page, label: string, key: string) {
  const form = page.getByRole("form", { name: `${label} API key` });
  await form.getByLabel(`${label} API key`).fill(key);
  await form.getByRole("button", { name: /Save key & load models|Replace key/ }).click();
  await expect(form.getByRole("status")).toContainText("key saved");
}

async function ask(page: Page, agent: string, text: string) {
  await page.getByLabel(`Message ${agent}`).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

test("agents use real tools: JEBAT generates a downloadable Table 4 PDF", async ({ page }) => {
  await signUpWithInstitution(page, { email: owner, name: "Tariq Tools", institution: `Tools Uni ${Date.now()}` });
  await page.goto("/workspace/settings/ai");
  await connect(page, "Anthropic (Claude)", "sk-ant-mock-valid-" + "t".repeat(30));
  await connect(page, "OpenRouter (many providers)", "sk-or-mock-valid-" + "r".repeat(30));

  await page.goto("/workspace/agents/jebat");
  // Suggested questions come from JEBAT's SKILL.md.
  await expect(page.getByRole("list", { name: "Suggested questions" }).getByRole("button").first()).toBeVisible();
  await page.getByLabel("Model", { exact: true }).selectOption("anthropic:claude-opus-5-5");
  await ask(page, "JEBAT", "Create a complete Table 4 for Principles of Marketing (DBA 4123) and give me the PDF.");

  const card = page.getByTestId("file-card").first();
  await expect(card).toContainText("Table-4-Principles-of-Marketing-DBA-4123.pdf");
  await expect(card).toContainText(/PDF · [\d.]+ KB · \d+ pages · Table 4/);
  await expect(page.getByText("Your file Table-4-Principles-of-Marketing-DBA-4123.pdf is ready")).toBeVisible();
  await expect(page.getByLabel("Tool activity")).toContainText("Generated Table-4-Principles-of-Marketing-DBA-4123.pdf");

  const req = await lastRequest("Create a complete Table 4 for Principles of Marketing");
  expect(req.tools).toContain("generate_document");
  expect(req.tools).toContain("calculate_slt");
  expect(req.system).toContain("TOOLS AVAILABLE NOW"); // SKILL.md + tool policy in the real request
  expect(req.system).toMatch(/You are JEBAT/);

  // The download is real, authorised and a valid PDF.
  fileUrl = (await card.getByRole("link", { name: "Download" }).getAttribute("href"))!;
  const res = await page.request.get(fileUrl);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect(res.headers()["content-disposition"]).toContain("attachment");
  const body = await res.body();
  expect(body.subarray(0, 5).toString()).toBe("%PDF-");
  expect(body.length).toBeGreaterThan(5000);
  const preview = await page.request.get(`${fileUrl}?inline=1`);
  expect(preview.headers()["content-disposition"]).toContain("inline");

  // History updates without a manual reload.
  await expect(page.getByRole("complementary", { name: "Conversation history" }).getByRole("link", { name: /Create a complete Table 4/ })).toBeVisible();
  // After reload the attachment card is still there (stored in message metadata).
  await page.reload();
  await expect(page.getByTestId("file-card").first()).toContainText(".pdf");
});

test("OpenAI-compatible models use tools too; tool-less models and empty answers are handled", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);

  await page.goto("/workspace/agents/lekiu");
  await page.getByLabel("Model", { exact: true }).selectOption("openrouter:qwen/qwen3-max");
  await ask(page, "LEKIU", "Kira SLT untuk kursus 3 kredit: kuliah 28 jam, belajar sendiri 92 jam");
  await expect(page.getByText(/SLT total is 120 hours/)).toBeVisible();
  await expect(page.getByLabel("Tool activity").last()).toContainText("Calculated SLT (120 h");
  expect(await lastRequest("Kira SLT untuk kursus 3 kredit")).toMatchObject({ provider: "openrouter", model: "qwen/qwen3-max" });

  // A model that rejects tool definitions still answers (retried without tools).
  await ask(page, "LEKIU", "#notools What is active learning?");
  await expect(page.getByText(/you said: #notools What is active learning/)).toBeVisible();
  expect((await lastRequest("#notools What is active learning")).tools).toEqual([]);

  // A reasoning-only model gets a clear notice instead of an endless "Thinking…".
  await ask(page, "LEKIU", "#reasoningonly anything");
  await expect(page.getByText(/The selected model returned no answer/)).toBeVisible();
  await expect(page.getByText("Thinking…")).toHaveCount(0);
});

test("any answer exports to PDF / Word / Excel; library rename + delete; files are private", async ({ page, browser }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);

  await page.goto("/workspace/agents/tuah");
  await page.getByLabel("Model", { exact: true }).selectOption("openrouter:meta-llama/llama-4-maverick");
  await ask(page, "TUAH", "Explain constructive alignment for our programme review in a few sentences please.");
  const answer = page.locator("li", { hasText: "you said: Explain constructive alignment" }).last();
  await expect(answer.getByRole("button", { name: "PDF" })).toBeVisible();
  await answer.getByRole("button", { name: "PDF" }).click();
  await expect(answer.getByTestId("file-card")).toContainText(".pdf");
  await answer.getByRole("button", { name: "Word" }).click();
  await expect(answer.getByTestId("file-card")).toHaveCount(2);
  await expect(answer.getByTestId("file-card").nth(1)).toContainText(".docx");
  const docx = await page.request.get((await answer.getByTestId("file-card").nth(1).getByRole("link", { name: "Download" }).getAttribute("href"))!);
  expect((await docx.body()).subarray(0, 2).toString()).toBe("PK");

  await page.goto("/workspace/files");
  const list = page.getByRole("list", { name: "Generated files" });
  await expect(list.getByTestId("file-card")).toHaveCount(3);
  const item = list.getByRole("listitem").filter({ hasText: "Table-4-Principles" });
  await item.getByText("Rename or delete").click();
  const rename = item.getByRole("form", { name: /^Rename/ });
  await rename.getByLabel("New name").fill("DBA4123 Table 4 v1");
  await rename.getByRole("button", { name: "Rename" }).click();
  await expect(list.getByText("DBA4123-Table-4-v1.pdf")).toBeVisible(); // the item re-renders under its new name

  // Another user (another institution) cannot download it.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signUpWithInstitution(otherPage, { email: uniqueEmail("outsider"), name: "Olly Outsider", institution: `Other ${Date.now()}` });
  expect((await otherPage.request.get(fileUrl)).status()).toBe(404);
  await other.close();

  const del = list.getByRole("listitem").filter({ hasText: "DBA4123-Table-4-v1.pdf" });
  await del.locator("details").evaluate((d) => ((d as HTMLDetailsElement).open = true));
  const delForm = del.getByRole("form", { name: /^Delete/ });
  await delForm.getByRole("checkbox").check();
  await delForm.getByRole("button", { name: "Delete file" }).click();
  await expect(list.getByTestId("file-card")).toHaveCount(2);
  expect((await page.request.get(fileUrl)).status()).toBe(404);
});
