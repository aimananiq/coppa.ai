import { expect, test } from "@playwright/test";
import { signIn, signUp, signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const ownerEmail = uniqueEmail("owner");
const viewerEmail = uniqueEmail("viewer");
const institution = `Phase1 University ${Date.now()}`;

test("curriculum: programme → PLO → course → CLO validation → mapping coverage", async ({ page }) => {
  await signUpWithInstitution(page, { email: ownerEmail, name: "Olivia Owner", institution });

  await page.getByRole("link", { name: "Curriculum" }).click();
  const addProgramme = page.getByRole("form", { name: "Add programme" });
  await addProgramme.getByLabel("Code").fill("bit");
  await addProgramme.getByLabel("Name").fill("Bachelor of IT");
  await addProgramme.getByRole("button", { name: "Add programme" }).click();
  await expect(addProgramme.getByRole("status")).toHaveText("Programme BIT created.");

  const addCourse = page.getByRole("form", { name: "Add course" });
  await addCourse.getByLabel("Code").fill("BIT2023");
  await addCourse.getByLabel("Name").fill("Data Structures");
  await addCourse.getByLabel("Credits").fill("3");
  await addCourse.getByLabel("Programme").selectOption({ label: "BIT" });
  await addCourse.getByRole("button", { name: "Add course" }).click();
  await expect(addCourse.getByRole("status")).toHaveText("Course BIT2023 created.");

  await page.getByRole("link", { name: /Bachelor of IT/ }).click();
  const addPlo = page.getByRole("form", { name: "Add PLO" });
  await addPlo.getByLabel("Code").fill("PLO1");
  await addPlo.getByLabel("Statement").fill("Apply computing knowledge to solve problems");
  await addPlo.getByRole("button", { name: "Add PLO" }).click();
  await expect(page.getByText("Covered by 0 CLO(s)")).toBeVisible();
  await expect(page.getByText("PLO1 is not covered by any CLO.")).toBeVisible();

  await page.getByRole("link", { name: /BIT2023/ }).click();
  const addClo = page.getByRole("form", { name: "Add CLO" });
  await addClo.getByLabel("Code").fill("CLO1");
  await addClo.getByLabel("Statement").fill("Understand linked lists and trees");
  await addClo.getByRole("button", { name: "Add CLO" }).click();
  await expect(page.getByText(/CLO1 uses "understand"/)).toBeVisible();
  await expect(page.getByText("CLO1 is not mapped to any PLO.")).toBeVisible();

  const editClo = page.locator("details").filter({ hasText: "Edit CLO1" });
  await editClo.getByText("Edit CLO1").click();
  await editClo.getByLabel("Statement").fill("Analyse the performance of linked lists and trees");
  await editClo.getByLabel("Taxonomy level").selectOption("C4");
  await editClo.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editClo.getByRole("status")).toHaveText("Saved.");
  await expect(page.getByText(/CLO1 uses "understand"/)).toHaveCount(0);

  await page.getByLabel("Map CLO1 to PLO1").check();
  await page.getByRole("button", { name: "Save mapping" }).click();
  await expect(page.getByRole("form", { name: "CLO–PLO mapping" }).getByRole("status")).toHaveText("Saved 1 mapping.");
  await expect(page.getByText("No issues found.")).toBeVisible();

  await page.getByRole("link", { name: "BIT", exact: true }).click();
  await expect(page.getByText("Covered by 1 CLO(s)")).toBeVisible();
});

let inviteLink = "";

test("invitations: owner invites a viewer; wrong account is refused; invitee joins read-only", async ({ page, browser }) => {
  await signIn(page, ownerEmail);
  await page.getByRole("link", { name: "Settings" }).click();

  const invite = page.getByRole("form", { name: "Invite member" });
  await invite.getByLabel("Email", { exact: true }).fill(viewerEmail.toUpperCase());
  await invite.getByLabel("Role").selectOption("viewer");
  await invite.getByRole("button", { name: "Create invitation" }).click();
  inviteLink = await page.getByLabel("Invitation link").inputValue();
  expect(inviteLink).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByText(`${viewerEmail} · Viewer`)).toBeVisible();

  const invitePath = new URL(inviteLink).pathname;

  // A different account cannot use the link.
  const intruder = await browser.newContext();
  const intruderPage = await intruder.newPage();
  await signUp(intruderPage, { email: uniqueEmail("intruder"), name: "Ivan Intruder", next: invitePath });
  await expect(intruderPage).toHaveURL(invitePath);
  await intruderPage.getByRole("button", { name: "Accept invitation" }).click();
  await expect(intruderPage.getByText(/sent to a different email/)).toBeVisible();
  await intruder.close();

  // The invited person signs up through the link and joins.
  const invitee = await browser.newContext();
  const p = await invitee.newPage();
  await p.goto(invitePath);
  await p.getByRole("link", { name: "Create account" }).click();
  await signUp(p, { email: viewerEmail, name: "Victor Viewer", next: invitePath });
  await expect(p).toHaveURL(invitePath);
  await p.getByRole("button", { name: "Accept invitation" }).click();
  await expect(p).toHaveURL(/\/workspace$/);
  await expect(p.getByText("Viewer", { exact: true })).toBeVisible();

  // Read-only UI
  await p.getByRole("link", { name: "Curriculum" }).click();
  await expect(p.getByRole("link", { name: /Bachelor of IT/ })).toBeVisible();
  await expect(p.getByRole("form", { name: "Add programme" })).toHaveCount(0);
  await p.getByRole("link", { name: /BIT2023/ }).click();
  await expect(p.getByLabel("Map CLO1 to PLO1")).toBeDisabled();
  await expect(p.getByRole("button", { name: "Save mapping" })).toBeHidden();
  await expect(p.getByText("Delete course")).toHaveCount(0);
  await p.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(p.getByRole("button", { name: "Create document" })).toHaveCount(0);
  await p.goto("/workspace/settings/audit");
  await expect(p.getByText(/Only owners, administrators and QA officers/)).toBeVisible();

  // Link is single-use.
  await p.goto(invitePath);
  await p.getByRole("button", { name: "Accept invitation" }).click();
  await expect(p.getByText(/invalid or has expired/)).toBeVisible();
  await invitee.close();

  // Owner sees the new member and can change their role.
  await page.reload();
  await expect(page.getByText("Victor Viewer")).toBeVisible();
  await page.getByLabel(`Role for ${viewerEmail}`).selectOption("lecturer");
  await page.getByRole("button", { name: "Update role" }).click();
  await expect(page.getByText("Role updated.")).toBeVisible();
});

test("rulesets: create a cited draft, verify it, make it active; validators use it", async ({ page }) => {
  await signIn(page, ownerEmail);
  await page.goto("/workspace/settings/rulesets");

  await expect(page.getByRole("listitem").filter({ hasText: "baseline-pedagogy@0.1.0" })).toContainText("platform");
  const form = page.getByRole("form", { name: "New draft ruleset" });
  await form.getByLabel("Key").fill("phase1-uni");
  await form.getByLabel("Version").fill("1.0.0");
  await form.getByLabel("Source reference").fill("Phase1 University Academic Regulations, 2026 edition, section 4");
  await form.getByLabel("Notional hours per credit").fill("40");
  await form.getByRole("button", { name: "Create draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Draft phase1-uni@1.0.0 created.");

  const card = page.getByRole("listitem").filter({ hasText: "phase1-uni@1.0.0" });
  await card.getByLabel("I have checked every value against the cited source.").check();
  await card.getByRole("button", { name: "Verify" }).click();
  await expect(card.getByText("verified", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Make active" }).click();
  await expect(card.getByText("active", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Delete draft" })).toHaveCount(0);

  await page.goto("/workspace/programmes");
  await page.getByRole("link", { name: "BIT2023" }).click();
  await expect(page.getByText(/Checked against phase1-uni@1\.0\.0 \(verified\)/)).toBeVisible();

  await page.goto("/workspace/settings/audit");
  for (const action of ["ruleset.activate", "ruleset.verify", "invitation.create", "mapping.save", "programme.create"]) {
    await expect(page.getByText(action, { exact: true }).first()).toBeVisible();
  }
});
