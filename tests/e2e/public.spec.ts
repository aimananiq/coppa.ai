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

test("security headers: nonce-based CSP, fresh nonce per request, no third-party images", async ({ request }) => {
  const a = (await request.get("/")).headers();
  const b = (await request.get("/")).headers();
  const csp = a["content-security-policy"] ?? "";
  expect(csp).toContain("img-src 'self' data: blob:");
  expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{20,}' 'strict-dynamic'/);
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("upgrade-insecure-requests"); // http://localhost must keep working
  const nonceA = /'nonce-([^']+)'/.exec(csp)?.[1];
  const nonceB = /'nonce-([^']+)'/.exec(b["content-security-policy"] ?? "")?.[1];
  expect(nonceA).toBeTruthy();
  expect(nonceA).not.toBe(nonceB);
  expect(a["x-frame-options"]).toBe("DENY");
});

test("deep health check reports database and Redis", async ({ request }) => {
  const token = process.env.HEALTH_CHECK_TOKEN;
  let res;
  if (token) {
    expect((await request.get("/api/health?deep=1", { headers: { authorization: "Bearer wrong" } })).status()).toBe(403);
    res = await request.get("/api/health?deep=1", { headers: { authorization: `Bearer ${token}` } });
  } else {
    // No token: refused in production mode (`next start`), open in development (`next dev`).
    res = await request.get("/api/health?deep=1");
    if (res.status() === 403) return;
  }
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.dependencies.database.ok).toBe(true);
  expect(body.dependencies.redis.ok).toBe(true);
});
