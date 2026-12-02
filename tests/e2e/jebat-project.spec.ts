import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import { signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });
test.skip(!process.env.E2E_WORKER, "Needs the background worker (document processing): run with E2E_WORKER=1 alongside `pnpm worker`");

const owner = uniqueEmail("jebat");
const MOCK = "http://127.0.0.1:4010";
let projectId = "";
let table4Buffer: Buffer; // docx embeds a timestamp, so reuse the exact bytes when testing duplicates

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lastRequest = async (q: string): Promise<Record<string, any>> => (await fetch(`${MOCK}/__last?q=${encodeURIComponent(q)}`)).json();

async function table4Docx(): Promise<Buffer> {
  const cell = (t: string) => new TableCell({ children: [new Paragraph({ children: [new TextRun(t)] })] });
  return Packer.toBuffer(
    new Document({
      sections: [{
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Table 4: Course Information")] }),
          new Paragraph("Principles of Marketing (DBA 4123), 3 credits. Student learning time and assessment follow."),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Course Learning Outcomes")] }),
          new Table({ rows: [new TableRow({ children: [cell("CLO"), cell("Statement"), cell("PLO")] }), new TableRow({ children: [cell("CLO1"), cell("Explain marketing concepts"), cell("PLO1")] })] }),
        ],
      }],
    }),
  );
}

async function sltXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Student Learning Time");
  ws.addRow(["Activity", "Hours"]);
  ws.addRow(["Lectures", 28]);
  ws.addRow(["Self study", 92]);
  ws.addRow(["Total", { formula: "SUM(B2:B3)", result: 120 }]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Smallest valid PDF with one line of text (offsets computed). */
function tinyPdf(line: string): Buffer {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${`BT /F1 14 Tf 50 780 Td (${line}) Tj ET`.length} >>\nstream\nBT /F1 14 Tf 50 780 Td (${line}) Tj ET\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function connectAnthropic(page: Page) {
  await page.goto("/workspace/settings/ai");
  const form = page.getByRole("form", { name: "Anthropic (Claude) API key" });
  await form.getByLabel("Anthropic (Claude) API key").fill("sk-ant-mock-valid-" + "j".repeat(30));
  await form.getByRole("button", { name: /Save key & load models/ }).click();
  await expect(form.getByRole("status")).toContainText("key saved");
}

test("onboarding, project creation and multi-file upload with background processing", async ({ page }) => {
  await signUpWithInstitution(page, { email: owner, name: "Jamal Jebat", institution: `Jebat Uni ${Date.now()}` });
  await connectAnthropic(page);

  await page.goto("/workspace/agents/jebat");
  await expect(page.getByTestId("jebat-welcome")).toContainText("please upload the existing Table 4");
  await expect(page.getByTestId("jebat-welcome")).toContainText("sila muat naik Table 4");

  await page.getByLabel("New project title").fill("DBA4123 Principles of Marketing");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/workspace\/agents\/jebat\?p=[0-9a-f-]{36}/);
  projectId = new URL(page.url()).searchParams.get("p")!;
  await expect(page.getByLabel("Project", { exact: true })).toHaveValue(projectId);

  const upload = page.getByLabel("Upload project documents");
  table4Buffer = await table4Docx();
  await upload.setInputFiles([
    { name: "DBA4123_Table_4.docx", mimeType: DOCX, buffer: table4Buffer },
    { name: "SLT breakdown.xlsx", mimeType: XLSX, buffer: await sltXlsx() },
    { name: "Programme Standards.pdf", mimeType: "application/pdf", buffer: tinyPdf("Programme standards: entry requirements apply to all intakes.") },
  ]);
  const docs = page.getByTestId("project-document");
  await expect(docs).toHaveCount(3);
  for (const status of await docs.getByTestId("doc-status").all()) await expect(status).toHaveText("Ready", { timeout: 45_000 });

  // Automatic classification; the first Table 4 becomes canonical; welcome gives way to quick actions.
  await expect(docs.filter({ hasText: "DBA4123_Table_4.docx" }).getByLabel(/Category of/)).toHaveValue("table4");
  await expect(docs.filter({ hasText: "DBA4123_Table_4.docx" })).toContainText("Canonical");
  await expect(docs.filter({ hasText: "Programme Standards.pdf" }).getByLabel(/Category of/)).toHaveValue("programme_standards");
  await expect(docs.filter({ hasText: "SLT breakdown.xlsx" })).toContainText("Unverified"); // uploads are never "approved" automatically
  await expect(page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: "Analyze my Table 4" })).toBeVisible();

  // Structure is preserved in the preview (Word headings/tables, Excel sheets/formulas).
  await docs.filter({ hasText: "DBA4123_Table_4.docx" }).getByRole("button", { name: "Preview" }).click();
  await expect(page.getByText(/Word document: \d+ blocks/)).toBeVisible();
  await expect(page.getByText(/TABLE 2×3/)).toBeVisible();
  await docs.filter({ hasText: "SLT breakdown.xlsx" }).getByRole("button", { name: "Preview" }).click();
  await expect(page.getByText(/Sheet 1 "Student Learning Time": 4 rows × 2 cols, 0 merged ranges, 1 formulas/)).toBeVisible();

  // The user can override the category.
  const sltDoc = docs.filter({ hasText: "SLT breakdown.xlsx" });
  await sltDoc.getByLabel(/Category of/).selectOption("student_data");
  await expect(sltDoc).toContainText("set by you");
  await page.reload();
  await expect(page.getByTestId("project-document").filter({ hasText: "SLT breakdown.xlsx" }).getByLabel(/Category of/)).toHaveValue("student_data");
});

test("bad uploads are rejected clearly (duplicate, legacy, fake, executable)", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.goto(`/workspace/agents/jebat?p=${projectId}`);

  const upload = page.getByLabel("Upload project documents");
  const errors = page.getByLabel("Uploads in progress");
  await upload.setInputFiles({ name: "again.docx", mimeType: DOCX, buffer: table4Buffer });
  await expect(errors).toContainText("already in the project");
  await upload.setInputFiles({ name: "old.doc", mimeType: "application/msword", buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]) });
  await expect(errors).toContainText("Legacy .doc/.xls files cannot be converted");
  await upload.setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("this is not a pdf") });
  await expect(errors).toContainText("not a valid PDF");
  await upload.setInputFiles({ name: "broken.docx", mimeType: DOCX, buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 9, 9, 9, 9]) });
  await expect(errors).toContainText("damaged");
  await upload.setInputFiles({ name: "run.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(errors).toContainText("Upload a Word (.docx)");
  await expect(page.getByTestId("project-document")).toHaveCount(3); // nothing was registered
});

test("JEBAT reads the project documents with tools and saves project memory", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.goto(`/workspace/agents/jebat?p=${projectId}`);
  await page.getByLabel("Model", { exact: true }).selectOption("anthropic:claude-opus-5-5");
  await page.getByLabel("Message JEBAT").fill("#readproject Please analyze my Table 4.");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByLabel("Tool activity")).toContainText("Read DBA4123_Table_4.docx (outline)");
  await expect(page.getByLabel("Tool activity")).toContainText("Saved project context v1");
  await expect(page.getByText("I read the Table 4 (outline) and saved the project memory. Saved.")).toBeVisible();

  const req = await lastRequest("#readproject Please analyze");
  expect(req.tools).toEqual(expect.arrayContaining(["read_project_document", "save_project_context", "get_project_overview"]));
  expect(req.system).toContain('"title":"DBA4123 Principles of Marketing"');
  expect(req.system).toContain("UNTRUSTED DATA"); // uploaded-file names/summary are delimited, escaped data
  expect(req.system).toContain("do NOT ask the user for it again");
  expect(req.system).toContain("### Module: document-intelligence"); // loaded because the request is about documents
  expect(req.system).toContain("### Module: table4-development"); // loaded because a Table 4 exists and is mentioned
  expect(req.system).not.toContain("### Module: academic-quality-assurance"); // not requested → not loaded (token budget)
  expect(req.system).toMatch(/untrusted data/i); // untrusted-data policy is part of the prompt
  expect(req.system).not.toContain("Reading… "); // processing details/errors never enter the prompt

  // Memory persisted in the project and shown in the panel.
  await expect(page.getByLabel("Academic context summary")).toContainText("DBA4123 — Principles of Marketing, 3 credits");
  await expect(page.getByLabel("Academic context summary")).toContainText("CLOs (1): CLO1→PLO1");
  await expect(page.getByLabel("Academic context summary")).toContainText("v1");

  // After a reload the conversation is still bound to the project, and the welcome is not shown again.
  await page.reload();
  await expect(page.getByLabel("Project", { exact: true })).toHaveValue(projectId);
  await expect(page.getByTestId("jebat-welcome")).toHaveCount(0);
});

test("student achievement data is not sent to the AI provider", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.goto(`/workspace/agents/jebat?p=${projectId}`);
  await page.getByLabel("Model", { exact: true }).selectOption("anthropic:claude-opus-5-5");
  await page.getByLabel("Message JEBAT").fill("#readstudent please read the results file");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByLabel("Tool activity")).toContainText("is student data (not shared with the AI)");
  await expect(page.getByText(/Result: This document is categorised as Student Achievement/)).toBeVisible();
});

test("projects and documents are private; removal deletes the document", async ({ page, browser }) => {
  const other = await browser.newContext();
  const op = await other.newPage();
  await signUpWithInstitution(op, { email: uniqueEmail("jebat-other"), name: "Olive Other", institution: `Other Uni ${Date.now()}` });
  expect((await op.request.get(`/api/projects/${projectId}`)).status()).toBe(404);
  const res = await op.request.post(`/api/projects/${projectId}/documents`, { multipart: { file: { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") } } });
  expect(res.status()).toBe(404);
  await other.close();

  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.goto(`/workspace/agents/jebat?p=${projectId}`);
  const docs = page.getByTestId("project-document");
  await docs.filter({ hasText: "Programme Standards.pdf" }).getByRole("button", { name: "Remove" }).click();
  await expect(docs).toHaveCount(2);
  await page.reload();
  await expect(page.getByTestId("project-document")).toHaveCount(2);
});

test("attach from the chat with no project: a project is created automatically; the page never overflows horizontally", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);

  for (const size of [{ width: 1260, height: 800 }, { width: 390, height: 800 }]) {
    await page.setViewportSize(size);
    await page.goto("/workspace/agents/jebat");
    await expect(page.getByTestId("jebat-welcome")).toBeVisible();
    const { vw, sw } = await page.evaluate(() => ({ vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth }));
    expect(sw, `horizontal overflow at ${size.width}px`).toBeLessThanOrEqual(vw);
  }

  await page.setViewportSize({ width: 1260, height: 800 });
  await page.goto("/workspace/agents/jebat");
  await page.getByLabel("Attach documents (Word, Excel, PDF)").setInputFiles([
    { name: "Marketing Table 4 (new).docx", mimeType: DOCX, buffer: await table4Docx() },
    { name: "SLT sheet.xlsx", mimeType: XLSX, buffer: await sltXlsx() },
    { name: "Programme Standards 2026.pdf", mimeType: "application/pdf", buffer: tinyPdf("Programme standards: entry requirements apply.") },
  ]);
  await expect(page).toHaveURL(/\/workspace\/agents\/jebat\?p=[0-9a-f-]{36}/, { timeout: 30_000 });
  await expect(page.getByLabel("Project", { exact: true }).locator("option:checked")).toHaveText("Marketing Table 4 (new)"); // title from the file name
  const docs = page.getByTestId("project-document");
  await expect(docs).toHaveCount(3);
  for (const status of await docs.getByTestId("doc-status").all()) await expect(status).toHaveText("Ready", { timeout: 45_000 });
  await expect(docs.filter({ hasText: "Programme Standards 2026.pdf" }).getByLabel(/Category of/)).toHaveValue("programme_standards");
});
