import { expect, test, type Page } from "@playwright/test";
import { signIn, signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const owner = uniqueEmail("p2owner");
const code = `DS${Date.now() % 100000}`;

async function addCourseWithClos(page: Page) {
  await page.getByRole("link", { name: "Curriculum" }).click();
  const addProgramme = page.getByRole("form", { name: "Add programme" });
  await addProgramme.getByLabel("Code").fill("BCS");
  await addProgramme.getByLabel("Name").fill("Bachelor of Computer Science");
  await addProgramme.getByRole("button", { name: "Add programme" }).click();
  await expect(addProgramme.getByRole("status")).toBeVisible();
  const addCourse = page.getByRole("form", { name: "Add course" });
  await addCourse.getByLabel("Code").fill(code);
  await addCourse.getByLabel("Name").fill("Data Structures");
  await addCourse.getByLabel("Programme").selectOption({ label: "BCS" });
  await addCourse.getByRole("button", { name: "Add course" }).click();
  await expect(addCourse.getByRole("status")).toBeVisible();
  await page.getByRole("link", { name: code }).click();
  for (const [c, statement] of [
    ["CLO1", "Analyse the complexity of sorting algorithms"],
    ["CLO2", "Design tree-based data structures"],
  ]) {
    const form = page.getByRole("form", { name: "Add CLO" });
    await form.getByLabel("Code").fill(c!);
    await form.getByLabel("Statement").fill(statement!);
    await form.getByRole("button", { name: "Add CLO" }).click();
    await expect(form.getByRole("status")).toHaveText(`${c} added.`);
  }
}

async function newDocument(page: Page, title: string, template: RegExp, course = true) {
  await page.goto("/workspace/documents");
  const form = page.getByRole("form", { name: "New document" });
  await form.getByLabel("Title").fill(title);
  const option = form.getByLabel("Template").locator("option", { hasText: template });
  await form.getByLabel("Template").selectOption((await option.first().getAttribute("value"))!);
  if (course) await form.getByLabel("Course (optional)").selectOption({ label: `${code} — Data Structures` });
  await form.getByRole("button", { name: "Create document" }).click();
  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
}

test("templated assessment plan: skeleton, live checks against course CLOs, export", async ({ page }) => {
  await signUpWithInstitution(page, { email: owner, name: "Pat Planner", institution: `P2 Uni ${Date.now()}` });
  await addCourseWithClos(page);

  await newDocument(page, "DS assessment plan", /Assessment plan \(starter\)/);
  await expect(page.getByText(`Course: ${code} — Data Structures`)).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Weight (%)" })).toBeVisible();
  await expect(page.getByText('The "Assessment plan" table has no rows yet.')).toBeVisible();

  // Fill the first (empty) row: Quiz | 40 | CLO1, then save.
  const cells = page.getByLabel("Document content").locator("td");
  await cells.nth(0).click();
  await page.keyboard.type("Quiz");
  await cells.nth(1).click();
  await page.keyboard.type("40");
  await cells.nth(2).click();
  await page.keyboard.type("CLO1, CLO7");
  await page.getByRole("button", { name: "Save version" }).click();
  await expect(page.getByTestId("doc-version")).toHaveText("v2");

  await expect(page.getByText("Assessment weights total 40%, expected 100%.")).toBeVisible();
  await expect(page.getByText("CLO2 is not assessed by any task.")).toBeVisible();
  await expect(page.getByText("CLO7 is referenced but is not a CLO of the linked course.")).toBeVisible();

  const xlsx = await page.request.get(page.url().replace("/workspace/documents/", "/api/documents/") + "/export?format=xlsx");
  expect(xlsx.status()).toBe(200);
});

test("CLO analysis template is pre-filled from the course", async ({ page }) => {
  await signIn(page, owner);
  await newDocument(page, "DS CLO analysis", /CLO analysis \(starter\)/);
  const table = page.getByLabel("Document content").locator("table");
  await expect(table).toContainText("CLO1");
  await expect(table).toContainText("Design tree-based data structures");
});

test("AI drafting and course-context chat report clearly when AI is not configured", async ({ page }) => {
  test.skip(Boolean(process.env.ANTHROPIC_API_KEY), "AI key configured");
  await signIn(page, owner);
  await page.goto("/workspace/documents");
  await page.getByRole("link", { name: "DS assessment plan" }).click();
  await page.getByLabel("Instructions (optional)").fill("Two quizzes and a final exam");
  await page.getByRole("button", { name: "Generate draft" }).click();
  await expect(page.getByText(/AI provider is not configured/)).toBeVisible();

  await page.getByRole("link", { name: "Open chat" }).click();
  await expect(page).toHaveURL(/\/workspace\/agents\/bendahara\?course=/);
  await expect(page.getByText(`Context: ${code}`)).toBeVisible();
  await page.getByLabel("Message BENDAHARA").fill("Suggest weights");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/AI provider is not configured/)).toBeVisible();
});

test("templates: adapt a starter to the institution's form, verify, then use it", async ({ page }) => {
  await signIn(page, owner);
  await page.goto("/workspace/settings/templates");
  const starter = page.getByRole("listitem").filter({ hasText: "Weekly lesson plan (starter) v0.1.0" });
  await expect(starter).toContainText("platform");
  await starter.getByRole("link", { name: "Adapt" }).click();

  const form = page.getByRole("form", { name: "Adapt template" });
  await form.getByLabel("Name").fill("Faculty weekly plan");
  await form.getByLabel("Version").fill("1.0.0");
  await form.getByLabel("Source reference").fill("Faculty of Computing Form FC-LP-02, revision 4 (2026)");
  await form.getByLabel("Column “topic”").fill("Topic / content");
  await form.getByRole("button", { name: "Create draft template" }).click();
  await expect(form.getByRole("status")).toHaveText('Draft "Faculty weekly plan" v1.0.0 created.');

  const mine = page.getByRole("listitem").filter({ hasText: "Faculty weekly plan v1.0.0" });
  await mine.getByLabel("This matches our official form cited above.").check();
  await mine.getByRole("button", { name: "Verify" }).click();
  await expect(mine.getByText("verified", { exact: true })).toBeVisible();

  await newDocument(page, "DS weekly plan", /^Faculty weekly plan v1\.0\.0$/);
  await expect(page.getByRole("columnheader", { name: "Topic / content" })).toBeVisible();
  await expect(page.getByText("Template: Faculty weekly plan v1.0.0")).toBeVisible();
});
