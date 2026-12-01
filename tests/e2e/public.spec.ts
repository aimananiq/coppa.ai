import { expect, test } from "@playwright/test";

test("landing page presents the product and all seven agents", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Curriculum documents");
  for (const name of ["JARVIS", "JEBAT", "KASTURI", "LEKIR", "BENDAHARA", "LEKIU", "TUAH"]) {
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("unauthenticated users are redirected from the workspace to login", async ({ page }) => {
  await page.goto("/workspace/documents");
  await expect(page).toHaveURL(/\/login\?next=%2Fworkspace%2Fdocuments/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("health endpoint reports configuration", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  const body = await res.json();
  expect(body.status).toBe("ok");
  expect(body.checks.supabaseConfigured).toBe(true);
});

test("login rejects invalid credentials", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Invalid email or password.")).toBeVisible();
});

test("security headers restrict third-party image loads", async ({ request }) => {
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("img-src 'self' data: blob:");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
});
