import ExcelJS from "exceljs";
import { expect, test, type Page } from "@playwright/test";
import { signIn, signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const owner = uniqueEmail("p4owner");
let courseUrl = "";

async function filledWorkbook(page: Page, rows: Array<[string, number | string, number | string]>): Promise<Buffer> {
  const template = await page.request.get(courseUrl.replace("/workspace/courses/", "/api/courses/") + "/attainment/template");
  expect(template.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await template.body()) as unknown as ArrayBuffer);
  const sheet = wb.getWorksheet("Scores")!;
  expect(sheet.getRow(1).values).toEqual([undefined, "Student (optional label — not stored)", "CLO1", "CLO2"]);
  for (const r of rows) sheet.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test("attainment: template → import → thresholds from ruleset → CQI report", async ({ page }) => {
  await signUpWithInstitution(page, { email: owner, name: "Quinn QA", institution: `P4 Uni ${Date.now()}` });
  await page.goto("/workspace/programmes");
  const prog = page.getByRole("form", { name: "Add programme" });
  await prog.getByLabel("Code").fill("BSE");
  await prog.getByLabel("Name").fill("Software Engineering");
  await prog.getByRole("button", { name: "Add programme" }).click();
  await expect(prog.getByRole("status")).toBeVisible();
  const course = page.getByRole("form", { name: "Add course" });
  await course.getByLabel("Code").fill("SE300");
  await course.getByLabel("Name").fill("Software Testing");
  await course.getByLabel("Programme").selectOption({ label: "BSE" });
  await course.getByRole("button", { name: "Add course" }).click();
  await expect(course.getByRole("status")).toBeVisible();
  await page.getByRole("link", { name: /Software Engineering/ }).click();
  const plo = page.getByRole("form", { name: "Add PLO" });
  await plo.getByLabel("Code").fill("PLO1");
  await plo.getByLabel("Statement").fill("Apply software engineering practice");
  await plo.getByRole("button", { name: "Add PLO" }).click();
  await expect(plo.getByRole("status")).toBeVisible();
  await page.getByRole("link", { name: /SE300/ }).click();
  await expect(page).toHaveURL(/\/workspace\/courses\/[0-9a-f-]{36}$/);
  courseUrl = page.url();
  for (const [code, st] of [["CLO1", "Design test cases for units"], ["CLO2", "Evaluate test coverage"]]) {
    const f = page.getByRole("form", { name: "Add CLO" });
    await f.getByLabel("Code").fill(code!);
    await f.getByLabel("Statement").fill(st!);
    await f.getByRole("button", { name: "Add CLO" }).click();
    await expect(f.getByRole("status")).toHaveText(`${code} added.`);
  }
  await page.getByLabel("Map CLO1 to PLO1").check();
  await page.getByLabel("Map CLO2 to PLO1").check();
  await page.getByRole("button", { name: "Save mapping" }).click();
  await expect(page.getByRole("form", { name: "CLO–PLO mapping" }).getByRole("status")).toBeVisible();

  // Invalid sheet → itemised errors
  const bad = await filledWorkbook(page, [["Ali", 120, 50]]);
  const imp = page.getByRole("form", { name: "Import attainment" });
  await imp.getByLabel("Session").fill("2026-1");
  await imp.getByLabel("Completed template (.xlsx)").setInputFiles({ name: "bad.xlsx", mimeType: "application/octet-stream", buffer: bad });
  await imp.getByRole("button", { name: "Import" }).click();
  await expect(imp.getByRole("alert")).toContainText("Row 2, CLO1: scores must be numbers from 0 to 100.");

  // Valid: CLO1 scores 80, 70, 40 (2/3 ≥ 50 → 66.7%); CLO2 30, 45, 90 (1/3 → 33.3%)
  const good = await filledWorkbook(page, [["A123 Ali", 80, 30], ["B456 Siti", 70, 45], ["C789 Wong", 40, 90]]);
  await imp.getByLabel("Completed template (.xlsx)").setInputFiles({ name: "se300.xlsx", mimeType: "application/octet-stream", buffer: good });
  await imp.getByRole("button", { name: "Import" }).click();
  await expect(page).toHaveURL(/\/attainment\/[0-9a-f-]{36}$/);
  const offeringUrl = page.url();
  await expect(page.getByRole("heading", { name: "Attainment · 2026-1" })).toBeVisible();
  await expect(page.getByText("3 students")).toBeVisible();
  await expect(page.getByText("Threshold not set").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Ali");

  // Ruleset with threshold 50 / target 60
  await page.goto("/workspace/settings/rulesets");
  const rs = page.getByRole("form", { name: "New draft ruleset" });
  await rs.getByLabel("Key").fill("p4-uni");
  await rs.getByLabel("Version").fill("1.0.0");
  await rs.getByLabel("Source reference").fill("P4 University Assessment Policy 2026, clause 7");
  await rs.getByLabel("CLO attainment threshold (student score %)").fill("50");
  await rs.getByLabel("CLO attainment target (% of students)").fill("60");
  await rs.getByRole("button", { name: "Create draft" }).click();
  const card = page.getByRole("listitem").filter({ hasText: "p4-uni@1.0.0" });
  await card.getByLabel("I have checked every value against the cited source.").check();
  await card.getByRole("button", { name: "Verify" }).click();
  await expect(card.getByText("verified", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Make active" }).click();
  await expect(card.getByText("active", { exact: true })).toBeVisible();

  await page.goto(offeringUrl);
  const clo1 = page.getByRole("row", { name: /^CLO1/ });
  await expect(clo1).toContainText("66.7%");
  await expect(clo1).toContainText("Met");
  const clo2 = page.getByRole("row", { name: /^CLO2/ });
  await expect(clo2).toContainText("33.3%");
  await expect(clo2).toContainText("Not met");
  await expect(page.getByRole("row", { name: /^PLO1/ })).toContainText("50%");
  await expect(page.getByRole("img", { name: /CLO2: 33.3% of students attained, target 60% — Not met/ })).toBeVisible();

  await page.getByRole("button", { name: "Create CQI report" }).click();
  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "CQI report — SE300 2026-1", level: 1 }).first()).toBeVisible();
  const editor = page.getByLabel("Document content");
  await expect(editor).toContainText("Root-cause analysis");
  await expect(editor.locator("table").first()).toContainText("not met");
});

test("language switch: Bahasa Melayu shell and html lang", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Bahasa Melayu/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dokumen kurikulum, digubal dengan teliti.");
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log masuk" })).toBeVisible();
  await expect(page.getByLabel("Kata laluan")).toBeVisible();
  await signInMs(page);
  await expect(page.getByRole("link", { name: "Kurikulum" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ejen anda" })).toBeVisible();
  await page.getByRole("button", { name: /^English/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("link", { name: "Curriculum" })).toBeVisible();
});

async function signInMs(page: Page) {
  await page.getByLabel("E-mel").fill(owner);
  await page.getByLabel("Kata laluan").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Log masuk" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
}

test("theme choice persists across reloads", async ({ page }) => {
  await signIn(page, owner);
  const toggle = page.getByRole("button", { name: /^Theme:/ });
  await expect(toggle).toHaveAccessibleName("Theme: system");
  await toggle.click(); // → light
  await toggle.click(); // → dark
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(page.getByRole("button", { name: "Theme: dark" })).toBeVisible();
});

test("sidebar controls stay reachable on short screens", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await signIn(page, owner);
  const signOut = page.getByRole("button", { name: "Sign out" });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport();
  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
});
