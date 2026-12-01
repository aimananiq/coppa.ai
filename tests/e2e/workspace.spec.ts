import { expect, test } from "@playwright/test";

const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const email = `e2e-${unique}@example.test`;
const password = "correct-horse-battery";

test.describe.configure({ mode: "serial" });

test("sign up → onboard → create, edit, version and export a document", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Full name").fill("E2E Lecturer");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/workspace\/onboarding/);
  await page.getByLabel("Institution name").fill(`E2E University ${unique}`);
  await expect(page.getByLabel("Workspace identifier")).toHaveValue(`e2e-university-${unique}`);
  await page.getByRole("button", { name: "Create institution" }).click();

  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByRole("heading", { name: "Welcome, E2E Lecturer" })).toBeVisible();

  await page.getByRole("link", { name: "Documents" }).first().click();
  await page.getByLabel("Title").fill("BIT2023 Table 4");
  await page.getByLabel("Document type").selectOption("table4");
  await page.getByRole("button", { name: "Create document" }).click();

  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "BIT2023 Table 4", level: 1 }).first()).toBeVisible();
  await expect(page.getByTestId("doc-version")).toHaveText("v1");

  const editor = page.getByLabel("Document content");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Synopsis: an introduction to data structures.");
  await page.getByRole("button", { name: "Save version" }).click();
  await expect(page.getByRole("status")).toContainText("Saved as v2");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Word" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("BIT2023_Table_4_v2.docx");

  const xlsx = await page.request.get(page.url().replace("/workspace/documents/", "/api/documents/") + "/export?format=xlsx");
  expect(xlsx.status()).toBe(200);
  expect(xlsx.headers()["content-type"]).toContain("spreadsheetml");
});

test("agent chat reports a clear error when the AI provider is not configured", async ({ page }) => {
  test.skip(Boolean(process.env.ANTHROPIC_API_KEY), "AI key configured; live-chat test covers this path");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);

  await page.goto("/workspace/agents/jarvis");
  await expect(page.getByRole("heading", { name: "JARVIS", level: 1 })).toBeVisible();
  await page.getByLabel("Message JARVIS").fill("Draft a Table 4 for Data Structures");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/AI provider is not configured/)).toBeVisible();
  // The message is restored so the user does not lose it.
  await expect(page.getByLabel("Message JARVIS")).toHaveValue("Draft a Table 4 for Data Structures");
});

test("API rejects unauthenticated chat and export requests", async ({ request }) => {
  const chat = await request.post("/api/agents/jarvis/chat", { data: { message: "hi" } });
  expect(chat.status()).toBe(401);
  const unknown = await request.post("/api/agents/hackerman/chat", { data: { message: "hi" } });
  expect(unknown.status()).toBe(404);
  const exp = await request.get("/api/documents/00000000-0000-0000-0000-000000000000/export?format=docx");
  expect(exp.status()).toBe(401);
});

test("background export: queue → worker → storage → signed download", async ({ page }) => {
  test.skip(!process.env.E2E_WORKER, "Set E2E_WORKER=1 with Redis and `pnpm worker` running");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.goto("/workspace/documents");
  await page.getByRole("link", { name: "BIT2023 Table 4" }).click();
  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
  const apiBase = page.url().replace("/workspace/documents/", "/api/documents/");

  const queued = await page.request.post(`${apiBase}/export`, { data: { format: "xlsx" } });
  expect(queued.status()).toBe(202);
  const { jobId } = (await queued.json()) as { jobId: string };

  let status = "queued";
  let downloadUrl: string | null = null;
  for (let i = 0; i < 40 && status !== "succeeded" && status !== "failed"; i += 1) {
    await page.waitForTimeout(250);
    const res = await page.request.get(`/api/jobs/${jobId}`);
    const body = (await res.json()) as { status: string; downloadUrl: string | null };
    status = body.status;
    downloadUrl = body.downloadUrl;
  }
  expect(status).toBe("succeeded");
  expect(downloadUrl).toBeTruthy();
  const file = await page.request.get(downloadUrl!);
  expect(file.status()).toBe(200);
  expect((await file.body()).subarray(0, 2).toString()).toBe("PK");
});

test("API rate limiting: chat requests beyond 20 per minute get 429 with Retry-After", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  // Limit is 20/min per user; an earlier test in this file may already have used one request.
  const statuses: number[] = [];
  for (let i = 0; i < 25 && !statuses.includes(429); i += 1) {
    // Invalid body: passes auth + rate limit, then fails validation (400) without calling any AI provider.
    const res = await page.request.post("/api/agents/jarvis/chat", { data: { message: "" } });
    statuses.push(res.status());
    if (res.status() === 429) expect(Number(res.headers()["retry-after"])).toBeGreaterThan(0);
  }
  const firstBlocked = statuses.indexOf(429);
  expect(firstBlocked).toBeGreaterThanOrEqual(19);
  expect(firstBlocked).toBeLessThanOrEqual(20);
  expect(statuses.slice(0, firstBlocked).every((s) => s === 400)).toBe(true);
});
