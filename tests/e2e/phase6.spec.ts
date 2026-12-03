import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { PASSWORD, signIn, signUp, signUpWithInstitution, totp, uniqueEmail, waitForMail } from "./helpers";

/** Service client for verifying server-side erasure (local stack only; skipped when no key is available). */
function serviceClient() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // CI provides env directly
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

test.describe.configure({ mode: "serial" });
test.skip(!process.env.E2E_WORKER, "Needs the worker (mail queue) and local Mailpit: run with E2E_WORKER=1 alongside `pnpm worker`");

const owner = uniqueEmail("p6owner");
const lecturer = uniqueEmail("p6lect");
let ownerSecret = "";

async function enrol(page: Page): Promise<string> {
  await page.goto("/account/security");
  await page.getByLabel("Confirm your password").fill(PASSWORD);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page.getByTestId("mfa-secret").textContent())!.trim();
  const confirm = page.getByRole("form", { name: "Confirm authenticator" });
  await confirm.getByLabel("6-digit code").fill(totp(secret));
  await confirm.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Two-factor authentication is on for your account.")).toBeVisible();
  return secret;
}

async function joinViaEmail(browser: Browser, email: string, name: string): Promise<Page> {
  const text = await waitForMail(email, "You're invited to");
  const url = /Accept invitation: (\S+)/.exec(text)![1]!;
  const path = new URL(url).pathname;
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await signUp(p, { email, name, next: path });
  await p.getByRole("button", { name: "Accept invitation" }).click();
  await expect(p).toHaveURL(/\/workspace$/);
  return p;
}

test("invitation and review notifications are emailed", async ({ page, browser }) => {
  await signUpWithInstitution(page, { email: owner, name: "Olu Owner", institution: `P6 Uni ${Date.now()}` });
  await page.goto("/workspace/settings");
  const invite = page.getByRole("form", { name: "Invite member" });
  await invite.getByLabel("Email", { exact: true }).fill(lecturer);
  await invite.getByLabel("Role").selectOption("lecturer");
  await expect(invite.getByLabel("Also send the invitation by email")).toBeChecked();
  await invite.getByRole("button", { name: "Create invitation" }).click();
  await expect(page.getByText(/and emailed/)).toBeVisible();

  const lp = await joinViaEmail(browser, lecturer, "Lee Lecturer");
  await lp.goto("/workspace/documents");
  await lp.getByRole("form", { name: "New document" }).getByLabel("Title").fill("Emailed review");
  await lp.getByRole("button", { name: "Create document" }).click();
  await expect(lp).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
  await lp.getByRole("form", { name: "Submit for review" }).getByRole("button", { name: "Submit for review" }).click();
  await expect(lp.getByText(/under review — editing is locked/)).toBeVisible();
  expect(await waitForMail(owner, "Review requested: Emailed review")).toContain("Lee Lecturer submitted");

  await page.goto(lp.url());
  const changes = page.getByRole("form", { name: "Request changes" });
  await changes.getByLabel("What needs to change?").fill("Please add a synopsis.");
  await changes.getByRole("button", { name: "Request changes" }).click();
  await expect(page.getByText("“Please add a synopsis.”")).toBeVisible();
  expect(await waitForMail(lecturer, "Changes requested: Emailed review")).toContain("Comment: Please add a synopsis.");
  await lp.context().close();
});

test("admin-assisted 2FA reset (lost device): only by a 2FA-verified admin, audited and emailed", async ({ page, browser }) => {
  await signIn(page, owner);
  // Lecturer turns on 2FA, then "loses the device".
  const ctx = await browser.newContext();
  const lp = await ctx.newPage();
  await signIn(lp, lecturer);
  await enrol(lp);
  expect(await waitForMail(lecturer, "Security alert: Two-factor authentication was turned on")).toContain("account");
  await ctx.close();

  // Owner without 2FA cannot reset.
  await page.goto("/workspace/settings");
  const row = page.getByRole("listitem").filter({ hasText: "Lee Lecturer" });
  await row.getByText("Reset 2FA").click();
  await row.getByLabel("I have verified this person's identity outside Coursefile.ai.").check();
  await row.getByRole("button", { name: "Reset two-factor" }).click();
  await expect(row.getByText(/Turn on two-factor authentication for your own account/)).toBeVisible();

  ownerSecret = await enrol(page);
  await page.goto("/workspace/settings");
  const row2 = page.getByRole("listitem").filter({ hasText: "Lee Lecturer" });
  await row2.getByText("Reset 2FA").click();
  await row2.getByLabel("I have verified this person's identity outside Coursefile.ai.").check();
  await row2.getByRole("button", { name: "Reset two-factor" }).click();
  await expect(row2.getByText(/Two-factor authentication reset/)).toBeVisible();
  expect(await waitForMail(lecturer, "Security alert: Your two-factor authentication was reset")).toContain("by Olu Owner");

  // Lecturer can now sign in with password only.
  const ctx2 = await browser.newContext();
  const lp2 = await ctx2.newPage();
  await signIn(lp2, lecturer);
  await ctx2.close();

  await page.goto("/workspace/settings/audit");
  await expect(page.getByText("mfa.reset_by_admin", { exact: true })).toBeVisible();
});

test("your data: export JSON and delete account (records stay as Former member)", async ({ browser }) => {
  const ctx = await browser.newContext();
  const lp = await ctx.newPage();
  await signIn(lp, lecturer);
  const res = await lp.request.get("/api/account/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="coppa-ai-my-data-/);
  const data = await res.json();
  expect(data.profile.email).toBe(lecturer);
  expect(data.documentsAuthored.map((d: { title: string }) => d.title)).toContain("Emailed review");
  expect(data.reviewActions.length).toBeGreaterThan(0);

  // A generated file must be erased from storage with the account (PDPA; ADR-021).
  const made = await lp.request.post("/api/files/export", { data: { format: "pdf", content: "# Erasure check\n\nThis PDF must disappear with the account." } });
  expect(made.status()).toBe(201);
  const fileId = ((await made.json()) as { file: { id: string } }).file.id;
  const svc = serviceClient();
  const pathOf = async () => (await svc?.from("generated_files").select("storage_path").eq("id", fileId).maybeSingle())?.data?.storage_path ?? null;
  const storedPath = await pathOf();
  if (svc) expect(storedPath).toBeTruthy();

  // …and so must uploaded academic-project documents.
  const proj = await lp.request.post("/api/projects", { data: { title: "Erasure project" } });
  expect(proj.status()).toBe(201);
  const pid = ((await proj.json()) as { project: { id: string } }).project.id;
  const up = await lp.request.post(`/api/projects/${pid}/documents`, { multipart: { file: { name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("Erasure test document") } } });
  expect(up.status()).toBe(202);
  const docId = ((await up.json()) as { id: string }).id;
  const docPath = (await svc?.from("project_documents").select("storage_path").eq("id", docId).maybeSingle())?.data?.storage_path ?? null;
  if (svc) expect(docPath).toBeTruthy();

  await lp.goto("/account/privacy");
  const del = lp.getByRole("form", { name: "Delete account" });
  await del.getByLabel("Password").fill(PASSWORD);
  await del.getByLabel(/Type/).fill("delete my account");
  await del.getByRole("button", { name: "Delete my account" }).click();
  await expect(del.getByText(/Type DELETE MY ACCOUNT to confirm/)).toBeVisible();
  await del.getByLabel(/Type/).fill("DELETE MY ACCOUNT");
  await del.getByLabel("Password").fill(PASSWORD);
  await del.getByRole("button", { name: "Delete my account" }).click();
  await expect(lp).toHaveURL(/\/login\?deleted=1$/);
  await expect(lp.getByText("Your account has been deleted.")).toBeVisible();
  if (svc && storedPath) {
    const folder = storedPath.split("/").slice(0, 2).join("/");
    const { data: left } = await svc.storage.from("generated").list(folder);
    expect(left ?? []).toEqual([]); // object erased
    expect(await pathOf()).toBeNull(); // row gone with the user
    const projFolder = (docPath as string).split("/").slice(0, 2).join("/");
    const { data: projLeft } = await svc.storage.from("project-docs").list(projFolder);
    expect(projLeft ?? []).toEqual([]); // project documents erased too
  }
  await lp.getByLabel("Email").fill(lecturer);
  await lp.getByLabel("Password").fill(PASSWORD);
  await lp.getByRole("button", { name: "Sign in" }).click();
  await expect(lp.getByText("Invalid email or password.")).toBeVisible();
  await ctx.close();
});

test("sole owner cannot delete their account", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByLabel("Code", { exact: true }).fill(totp(ownerSecret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.goto("/workspace/documents");
  await page.getByRole("link", { name: "Emailed review" }).click();
  await expect(page.getByText("Former member requested changes").or(page.getByText("Olu Owner requested changes"))).toBeVisible();
  await expect(page.getByText(/Former member (submitted|withdrew)/).first()).toBeVisible();

  await page.goto("/account/privacy");
  const del = page.getByRole("form", { name: "Delete account" });
  await del.getByLabel("Password").fill(PASSWORD);
  await del.getByLabel(/Type/).fill("DELETE MY ACCOUNT");
  await del.getByRole("button", { name: "Delete my account" }).click();
  await expect(del.getByText(/You are the only owner of P6 Uni/)).toBeVisible();
});
