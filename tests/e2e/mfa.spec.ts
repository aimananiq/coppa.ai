import { expect, test } from "@playwright/test";
import { PASSWORD, signUp, signUpWithInstitution, totp, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });
const owner = uniqueEmail("mfaowner");
const admin = uniqueEmail("mfaadmin");
let secret = "";

test("owner enrols TOTP, requires 2FA for admins, and must pass the challenge at next sign-in", async ({ page, browser }) => {
  await signUpWithInstitution(page, { email: owner, name: "Mia Factor", institution: `MFA Uni ${Date.now()}` });
  await page.goto("/account/security");

  // Policy cannot be enabled without the owner's own 2FA session.
  await page.getByRole("form", { name: "Two-factor policy" }).getByLabel(/Require two-factor/).check();
  await page.getByRole("button", { name: "Save policy" }).click();
  await expect(page.getByText("Turn on two-factor authentication for your own account first.")).toBeVisible();

  await page.getByLabel("Confirm your password").fill("wrong-password");
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  await expect(page.getByText("That password is not correct.")).toBeVisible();
  await page.getByLabel("Confirm your password").fill(PASSWORD);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  secret = (await page.getByTestId("mfa-secret").textContent())!.trim();
  const confirm = page.getByRole("form", { name: "Confirm authenticator" });
  await confirm.getByLabel("6-digit code").fill("000000");
  await confirm.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText(/That code is not valid/)).toBeVisible();
  await confirm.getByLabel("6-digit code").fill(totp(secret));
  await confirm.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Two-factor authentication is on for your account.")).toBeVisible();
  await expect(page.getByText("verified with 2FA")).toBeVisible();

  await page.getByRole("form", { name: "Two-factor policy" }).getByLabel(/Require two-factor/).check();
  await page.getByRole("button", { name: "Save policy" }).click();
  await expect(page.getByText("Two-factor authentication is now required for owners and admins.")).toBeVisible();

  // Invite an admin, who is forced to the security page.
  await page.goto("/workspace/settings");
  const invite = page.getByRole("form", { name: "Invite member" });
  await invite.getByLabel("Email", { exact: true }).fill(admin);
  await invite.getByLabel("Role").selectOption("admin");
  await invite.getByRole("button", { name: "Create invitation" }).click();
  const link = new URL(await page.getByLabel("Invitation link").inputValue()).pathname;
  const ctx = await browser.newContext();
  const ap = await ctx.newPage();
  await signUp(ap, { email: admin, name: "Adam Admin", next: link });
  await ap.getByRole("button", { name: "Accept invitation" }).click();
  await expect(ap).toHaveURL(/\/account\/security\?required=1$/);
  await expect(ap.getByText("Two-factor authentication required")).toBeVisible();
  await ap.goto("/workspace/programmes");
  await expect(ap).toHaveURL(/\/account\/security\?required=1$/);
  await ctx.close();

  // Owner signs out and back in: password alone is not enough.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/mfa(\?|$)/);
  const api = await page.request.get("/api/jobs/00000000-0000-0000-0000-000000000000");
  expect(api.status()).toBe(401);
  await page.getByLabel("Code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText(/That code is not valid/)).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
});
