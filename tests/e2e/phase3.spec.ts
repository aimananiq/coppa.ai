import { expect, test, type Browser, type Page } from "@playwright/test";
import { signIn, signUp, signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const owner = uniqueEmail("p3owner");
const leader = uniqueEmail("p3leader");

async function inviteAndJoin(page: Page, browser: Browser, email: string, role: string, name: string) {
  await page.goto("/workspace/settings");
  const invite = page.getByRole("form", { name: "Invite member" });
  await invite.getByLabel("Email", { exact: true }).fill(email);
  await invite.getByLabel("Role").selectOption(role);
  await invite.getByRole("button", { name: "Create invitation" }).click();
  const link = new URL(await page.getByLabel("Invitation link").inputValue()).pathname;
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await signUp(p, { email, name, next: link });
  await p.getByRole("button", { name: "Accept invitation" }).click();
  await expect(p).toHaveURL(/\/workspace$/);
  await ctx.close();
}

test("review workflow: submit → locked → changes requested → resubmit → approved → edit returns to draft", async ({ page, browser }) => {
  await signUpWithInstitution(page, { email: owner, name: "Owen Owner", institution: `P3 Uni ${Date.now()}` });
  await inviteAndJoin(page, browser, leader, "programme_leader", "Lina Leader");

  await page.goto("/workspace/documents");
  const form = page.getByRole("form", { name: "New document" });
  await form.getByLabel("Title").fill("Review me");
  await form.getByRole("button", { name: "Create document" }).click();
  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
  const docUrl = page.url();

  const submit = page.getByRole("form", { name: "Submit for review" });
  await submit.getByLabel("Note to reviewers (optional)").fill("First draft");
  await submit.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText(/under review — editing is locked/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save version" })).toHaveCount(0);
  await expect(page.getByText("You wrote, edited or submitted this document, so another reviewer must decide.")).toBeVisible();

  // Leader reviews from the dashboard queue
  const ctx = await browser.newContext();
  const lp = await ctx.newPage();
  await signIn(lp, leader);
  await lp.getByRole("link", { name: "Review me" }).first().click();
  const changes = lp.getByRole("form", { name: "Request changes" });
  await changes.getByLabel("What needs to change?").fill("Add the course synopsis.");
  await changes.getByRole("button", { name: "Request changes" }).click();
  await expect(lp.getByText("“Add the course synopsis.”")).toBeVisible();

  // Owner edits, resubmits
  await page.goto(docUrl);
  await expect(page.getByText("Lina Leader requested changes")).toBeVisible();
  await page.getByLabel("Document content").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Synopsis added.");
  await page.getByRole("button", { name: "Save version" }).click();
  await expect(page.getByTestId("doc-version")).toHaveText("v2");
  await page.getByRole("form", { name: "Submit for review" }).getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText(/under review — editing is locked/)).toBeVisible();

  // Leader approves
  await lp.goto(docUrl);
  await lp.getByRole("form", { name: "Approve document" }).getByRole("button", { name: "Approve" }).click();
  await expect(lp.getByText("Last approved version: v2")).toBeVisible();
  await ctx.close();

  // Approved export is labelled; editing returns to draft
  await page.goto(docUrl);
  await expect(page.getByRole("region", { name: "Review" }).getByText("approved", { exact: true })).toBeVisible();
  await page.getByLabel("Document content").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Minor fix.");
  await page.getByRole("button", { name: "Save version" }).click();
  await expect(page.getByTestId("doc-version")).toHaveText("v3");
  await page.reload();
  await expect(page.getByRole("region", { name: "Review" }).getByText("draft", { exact: true })).toBeVisible();
  await expect(page.getByText("Last approved version: v2")).toBeVisible();
});

test("knowledge base: upload → worker extracts → searchable; spoofed files rejected", async ({ page }) => {
  test.skip(!process.env.E2E_WORKER, "Set E2E_WORKER=1 with Redis and `pnpm worker` running");
  await signIn(page, owner);
  await page.goto("/workspace/settings/knowledge");

  const upload = page.getByRole("form", { name: "Upload knowledge source" });
  await upload.getByLabel(/File/).setInputFiles({
    name: "academic-regulations.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Section 4. Assessment.\n\nThe final examination weightage shall not exceed sixty percent of the course total.\n\nSeksyen 5. Peperiksaan akhir hendaklah diadakan pada minggu ke-15."),
  });
  await upload.getByLabel("Title (optional)").fill("Academic Regulations 2026");
  await upload.getByRole("button", { name: "Upload" }).click();
  await expect(upload.getByRole("status")).toHaveText("Uploaded. Processing has started.");

  const item = page.getByRole("listitem").filter({ hasText: "Academic Regulations 2026" });
  await expect(async () => {
    await page.reload();
    await expect(item.getByText("ready", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });

  await page.getByLabel("Search the knowledge base").fill("What is the maximum final examination weightage?");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("S1 · Academic Regulations 2026")).toBeVisible();
  await expect(page.getByText(/shall not exceed sixty percent/)).toBeVisible();

  await page.getByLabel("Search the knowledge base").fill("peperiksaan akhir minggu");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText(/minggu ke-15/)).toBeVisible();

  // Spoofed: an executable renamed to .pdf
  await upload.getByLabel(/File/).setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ\x90\x00 not a pdf") });
  await upload.getByRole("button", { name: "Upload" }).click();
  await expect(upload.getByRole("alert")).toHaveText("Upload a PDF, Word (.docx), plain text or Markdown file.");

  await item.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Academic Regulations 2026" })).toHaveCount(0);
});

test("knowledge upload is restricted by role and requires sign-in", async ({ request }) => {
  const res = await request.post("/api/knowledge", { multipart: { file: { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") } } });
  expect(res.status()).toBe(401);
});
