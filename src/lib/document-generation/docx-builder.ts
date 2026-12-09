/**
 * Content-driven DOCX generation using the `docx` library.
 *
 * Instead of filling pre-made templates with placeholders, this module
 * builds documents programmatically from the rich JSON content produced
 * by the generation pipeline. Every MQA clause reference, CQI trigger
 * finding, and standards-based analysis appears in the final document.
 */
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  ShadingType,
  PageBreak,
  Footer,
  Header,
  PageNumber,
  NumberFormat,
} from "docx";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface DocxSection {
  title: string;
  content: Paragraph[];
}

// ---------------------------------------------------------------------------
// Style constants
// ---------------------------------------------------------------------------

const FONT = "Calibri";
const FONT_SIZE = 22; // 11pt in half-points
const HEADING1_SIZE = 32; // 16pt
const HEADING2_SIZE = 26; // 13pt
const HEADING3_SIZE = 24; // 12pt
const TABLE_HEADER_COLOR = "1F4E79";
const TABLE_HEADER_TEXT = "FFFFFF";
const TABLE_ALT_ROW = "F2F7FB";
const MQA_BADGE_COLOR = "E8F5E9";
const FLAG_COLOR = "FFF3E0";
const CRITICAL_COLOR = "FFEBEE";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function heading1(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 120 },
    children: [new TextRun({ text, font: FONT, size: HEADING1_SIZE, bold: true, color: "1F4E79" })],
  });
}

function heading2(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 80 },
    children: [new TextRun({ text, font: FONT, size: HEADING2_SIZE, bold: true, color: "2E75B6" })],
  });
}

function heading3(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 200, after: 60 },
    children: [new TextRun({ text, font: FONT, size: HEADING3_SIZE, bold: true })],
  });
}

function para(text: string, opts?: { bold?: boolean; italic?: boolean; color?: string }): Paragraph {
  return new Paragraph({
    spacing: { after: 120 },
    children: [new TextRun({
      text,
      font: FONT,
      size: FONT_SIZE,
      bold: opts?.bold,
      italics: opts?.italic,
      color: opts?.color,
    })],
  });
}

function richPara(runs: TextRun[]): Paragraph {
  return new Paragraph({ spacing: { after: 120 }, children: runs });
}

function run(text: string, opts?: { bold?: boolean; italic?: boolean; color?: string; size?: number }): TextRun {
  return new TextRun({
    text,
    font: FONT,
    size: opts?.size ?? FONT_SIZE,
    bold: opts?.bold,
    italics: opts?.italic,
    color: opts?.color,
  });
}

function bullet(text: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { after: 60 },
    children: [new TextRun({ text, font: FONT, size: FONT_SIZE })],
  });
}

function mqaBadge(clause: string): TextRun {
  return new TextRun({
    text: ` [${clause}] `,
    font: FONT,
    size: 18,
    bold: true,
    color: "2E7D32",
  });
}

function severityRun(severity: string): TextRun {
  const colorMap: Record<string, string> = {
    Critical: "D32F2F",
    Major: "E65100",
    Minor: "F9A825",
    Observation: "1565C0",
  };
  return new TextRun({
    text: severity.toUpperCase(),
    font: FONT,
    size: 18,
    bold: true,
    color: colorMap[severity] ?? "666666",
  });
}

function emptyLine(): Paragraph {
  return new Paragraph({ spacing: { after: 60 }, children: [] });
}

// ---------------------------------------------------------------------------
// Table builder
// ---------------------------------------------------------------------------

function headerCell(text: string, width?: number): TableCell {
  return new TableCell({
    shading: { type: ShadingType.SOLID, color: TABLE_HEADER_COLOR },
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    children: [new Paragraph({
      alignment: AlignmentType.LEFT,
      children: [new TextRun({ text, font: FONT, size: 20, bold: true, color: TABLE_HEADER_TEXT })],
    })],
  });
}

function cell(text: string, shading?: string): TableCell {
  return new TableCell({
    shading: shading ? { type: ShadingType.SOLID, color: shading } : undefined,
    children: [new Paragraph({
      spacing: { before: 40, after: 40 },
      children: [new TextRun({ text, font: FONT, size: 20 })],
    })],
  });
}

function dataTable(headers: string[], rows: string[][]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ children: headers.map((h) => headerCell(h)) }),
      ...rows.map((row, i) =>
        new TableRow({
          children: row.map((val) => cell(val, i % 2 === 1 ? TABLE_ALT_ROW : undefined)),
        }),
      ),
    ],
  });
}

// ---------------------------------------------------------------------------
// Data extraction from flat assembled JSON
// ---------------------------------------------------------------------------

/** Groups flat keys like `prefix_0_field` into an array of objects. */
function extractArray(
  data: Record<string, string>,
  prefix: string,
): Array<Record<string, string>> {
  const items: Map<string, Record<string, string>> = new Map();

  for (const [key, value] of Object.entries(data)) {
    // Match: prefix_0_field or prefix_0
    const match = key.match(new RegExp(`^${prefix}_(\\d+)(?:_(.+))?$`));
    if (!match) continue;
    const idx = match[1]!;
    const field = match[2] ?? "value";
    if (!items.has(idx)) items.set(idx, {});
    items.get(idx)![field] = value;
  }

  return [...items.entries()]
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, obj]) => obj);
}

/** Extract a simple value or return fallback. */
function val(data: Record<string, string>, key: string, fallback = ""): string {
  return data[key] ?? fallback;
}

// ---------------------------------------------------------------------------
// Document builders per doc type
// ---------------------------------------------------------------------------

function buildTable4(data: Record<string, string>): DocxSection[] {
  const sections: DocxSection[] = [];

  // Course Info
  const infoFields = ["Course Name", "Course Code", "Classification", "Credits", "Prerequisite"];
  const infoRows = infoFields.map((f) => [f, val(data, `course_info_${f}`, "—")]);
  sections.push({
    title: "Course Information",
    content: [dataTable(["Field", "Value"], infoRows)],
  });

  // Synopsis
  const synopsis = val(data, "synopsis");
  if (synopsis) {
    sections.push({ title: "Course Synopsis", content: [para(synopsis)] });
  }

  // CLOs
  const clos = extractArray(data, "clos");
  if (clos.length > 0) {
    const cloRows = clos.map((c) => [
      c["CLO"] ?? c["id"] ?? "",
      c["Outcome Statement"] ?? c["statement"] ?? "",
      c["Bloom Taxonomy"] ?? c["bloomCode"] ?? "",
      c["PLO"] ?? c["plo"] ?? "",
      c["Teaching Methods"] ?? "",
      c["Assessment Methods"] ?? "",
    ]);
    sections.push({
      title: "Course Learning Outcomes (CLOs)",
      content: [dataTable(["CLO", "Outcome Statement", "Bloom Level", "PLO", "Teaching", "Assessment"], cloRows)],
    });
  }

  // CLO-PLO Matrix
  const matrixKeys = Object.keys(data).filter((k) => k.startsWith("clo_plo_matrix_"));
  if (matrixKeys.length > 0) {
    const plos = new Set<string>();
    const cloIds = new Set<string>();
    for (const k of matrixKeys) {
      const parts = k.replace("clo_plo_matrix_", "").split("_");
      if (parts.length === 2) {
        plos.add(parts[0]!);
        cloIds.add(parts[1]!);
      }
    }
    const ploList = [...plos].sort();
    const cloList = [...cloIds].sort();
    const matrixRows = ploList.map((plo) =>
      [plo, ...cloList.map((clo) => val(data, `clo_plo_matrix_${plo}_${clo}`, "—"))],
    );
    sections.push({
      title: "CLO-PLO Mapping Matrix",
      content: [dataTable(["PLO / CLO", ...cloList], matrixRows)],
    });
  }

  // SLT Distribution
  const sltRows = extractArray(data, "slt_distribution_table_rows");
  if (sltRows.length > 0) {
    const sltHeaders = ["Mode", "Hours", "F2F Physical", "F2F Online + Independent", "Practical"];
    const sltData = sltRows.map((r) => [
      r["Mode"] ?? "",
      r["Hours per Session × Sessions = Subtotal"] ?? "",
      r["A (F2F Physical)"] ?? "",
      r["B (F2F Online + Independent)"] ?? "",
      r["C (Practical)"] ?? "",
    ]);
    const content: Paragraph[] = [dataTable(sltHeaders, sltData)];

    // SLT analysis
    const expected = val(data, "slt_distribution_expected_total");
    const calculated = val(data, "slt_distribution_calculated_total");
    const variance = val(data, "slt_distribution_variance");
    if (expected) content.push(para(`Expected: ${expected}`));
    if (calculated) content.push(para(`Calculated: ${calculated}`));
    if (variance) content.push(richPara([
      run("Variance: ", { bold: true }),
      run(variance, { color: variance.includes("TO VERIFY") ? "E65100" : "333333" }),
    ]));

    sections.push({ title: "Student Learning Time (SLT) Distribution", content });
  }

  // Compliance Findings — THE KEY SECTION
  const findings = extractArray(data, "compliance_findings");
  if (findings.length > 0) {
    const content: Paragraph[] = [
      para(`${findings.length} compliance finding(s) identified:`, { bold: true }),
      emptyLine(),
    ];

    for (const f of findings) {
      content.push(richPara([
        severityRun(f["Severity"] ?? "Minor"),
        run(`  ${f["Section"] ?? ""}`, { bold: true }),
      ]));
      content.push(para(`Issue: ${f["Issue"] ?? ""}`));
      content.push(para(`Recommended Fix: ${f["Recommended Fix"] ?? ""}`, { italic: true, color: "1565C0" }));
      content.push(emptyLine());
    }

    sections.push({ title: "MQA Compliance Findings", content });
  }

  return sections;
}

function buildCQI(data: Record<string, string>): DocxSection[] {
  const sections: DocxSection[] = [];

  // Executive Summary
  const execSummary = val(data, "executive_summary");
  if (execSummary) {
    sections.push({ title: "Executive Summary", content: [para(execSummary)] });
  }

  // CLO-PLO Mapping
  const cloPloRows = extractArray(data, "clo_plo_mapping");
  if (cloPloRows.length > 0) {
    sections.push({
      title: "CLO-PLO Mapping",
      content: [dataTable(
        ["CLO", "Description", "PLO", "Coverage", "Interpretation"],
        cloPloRows.map((r) => [
          r["clo"] ?? "", r["description"] ?? "", r["plo"] ?? "",
          r["coverage_percentage"] ?? "", r["interpretation"] ?? "",
        ]),
      )],
    });
  }

  // CLO Attainment
  const attainment = extractArray(data, "clo_attainment_table");
  if (attainment.length > 0) {
    sections.push({
      title: "CLO Attainment Analysis",
      content: [
        richPara([run("Benchmark: ", { bold: true }), run("65% (MQA standard)", { color: "2E7D32" }), mqaBadge("A7.S1")]),
        dataTable(
          ["CLO", "Attainment Rate", "Benchmark", "Status"],
          attainment.map((r) => [
            r["clo"] ?? "", r["attainment_rate"] ?? r["Attainment Rate (%)"] ?? "",
            r["benchmark"] ?? "65%", r["status"] ?? r["Status"] ?? "",
          ]),
        ),
      ],
    });
  }

  // Action Plan — THE MOST IMPORTANT SECTION
  const actionNote = val(data, "action_plan_note");
  const actions = extractArray(data, "action_plan_table");
  if (actions.length > 0) {
    const content: Paragraph[] = [];
    if (actionNote) {
      content.push(richPara([
        mqaBadge("A7.S3"),
        mqaBadge("A7.S4"),
        mqaBadge("A7.S8"),
        run("  " + actionNote, { italic: true, size: 20, color: "555555" }),
      ]));
      content.push(emptyLine());
    }

    for (const a of actions) {
      content.push(heading3(`${a["issue_id"] ?? ""}: ${(a["issue_description"] ?? "").slice(0, 100)}`));
      content.push(richPara([run("Evidence: ", { bold: true }), run(a["evidence_source"] ?? "")]));
      if (a["evidence_detail"]) content.push(para(`Detail: ${a["evidence_detail"]}`, { italic: true }));
      content.push(richPara([run("Action: ", { bold: true, color: "1565C0" }), run(a["planned_action"] ?? "")]));
      content.push(richPara([run("Target: ", { bold: true }), run(a["measurable_target"] ?? "")]));
      content.push(richPara([run("Timeline: ", { bold: true }), run(a["timeline"] ?? "")]));
      if (a["responsible_party"]) content.push(richPara([run("Responsible: ", { bold: true }), run(a["responsible_party"])]));
      content.push(emptyLine());
    }

    sections.push({ title: "CQI Action Plan", content });
  }

  // CQI Statement
  const cqiStatement = val(data, "cqi_statement");
  if (cqiStatement) {
    sections.push({ title: "CQI Statement", content: [para(cqiStatement)] });
  }

  // Measurement Notes
  const measurementNotes = val(data, "measurement_notes");
  if (measurementNotes) {
    sections.push({ title: "Measurement Methodology & Notes", content: [para(measurementNotes)] });
  }

  return sections;
}

function buildGeneric(data: Record<string, string>, docType: string): DocxSection[] {
  // Generic builder: group flat keys by prefix and render intelligently
  const sections: DocxSection[] = [];
  const grouped = new Map<string, Array<[string, string]>>();

  for (const [key, value] of Object.entries(data)) {
    const prefix = key.split("_").slice(0, 2).join("_");
    if (!grouped.has(prefix)) grouped.set(prefix, []);
    grouped.get(prefix)!.push([key, value]);
  }

  for (const [prefix, entries] of grouped) {
    const title = prefix.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

    // Check if this is an array-like structure
    const hasIndices = entries.some(([k]) => /\d+/.test(k));

    if (hasIndices && entries.length > 4) {
      // Try to render as a table
      const items = extractArray(data, prefix);
      if (items.length > 0) {
        const headers = [...new Set(items.flatMap((item) => Object.keys(item)))];
        const rows = items.map((item) => headers.map((h) => (item[h] ?? "").slice(0, 200)));
        sections.push({ title, content: [dataTable(headers, rows)] });
        continue;
      }
    }

    // Render as paragraphs
    const content: Paragraph[] = [];
    for (const [key, value] of entries) {
      const label = key.replace(prefix + "_", "").replace(/_/g, " ");
      if (value.length > 200) {
        content.push(richPara([run(label + ": ", { bold: true })]));
        content.push(para(value));
      } else {
        content.push(richPara([run(label + ": ", { bold: true }), run(value)]));
      }
    }
    if (content.length > 0) sections.push({ title, content });
  }

  return sections;
}

// ---------------------------------------------------------------------------
// Trigger results section
// ---------------------------------------------------------------------------

interface TriggerData {
  trigger: number;
  status: string;
  evidence: string;
  finding: string;
  impact: string;
  recommendation: string;
}

function buildTriggerSection(triggers: TriggerData[]): DocxSection {
  const content: Paragraph[] = [
    para("Programmatic MQA compliance analysis — computed deterministically from course data.", { italic: true, color: "555555" }),
    emptyLine(),
  ];

  for (const t of triggers) {
    const statusColor = t.status === "pass" ? "2E7D32" : t.status === "flag" ? "E65100" : "9E9E9E";
    const statusIcon = t.status === "pass" ? "PASS" : t.status === "flag" ? "FLAG" : "N/A";

    content.push(richPara([
      run(`T${t.trigger}: `, { bold: true, size: 24 }),
      run(statusIcon, { bold: true, color: statusColor, size: 24 }),
    ]));
    content.push(para(`Finding: ${t.finding}`));
    if (t.evidence) content.push(para(`Evidence: ${t.evidence}`, { color: "555555" }));
    if (t.impact) content.push(para(`Impact: ${t.impact}`, { color: "D32F2F" }));
    if (t.recommendation) content.push(para(`Recommendation: ${t.recommendation}`, { italic: true, color: "1565C0" }));
    content.push(emptyLine());
  }

  return { title: "MQA Compliance Triggers (Automated Analysis)", content };
}

// ---------------------------------------------------------------------------
// Cross-doc results section
// ---------------------------------------------------------------------------

interface CrossDocData {
  check: string;
  passed: boolean;
  reason: string;
}

function buildCrossDocSection(results: CrossDocData[]): DocxSection {
  const content: Paragraph[] = [
    para("Cross-document consistency checks verify alignment between all 7 coursefiles.", { italic: true, color: "555555" }),
    emptyLine(),
  ];

  for (const r of results) {
    content.push(richPara([
      run(r.passed ? "PASS " : "FAIL ", { bold: true, color: r.passed ? "2E7D32" : "D32F2F" }),
      run(r.check.replace(/_/g, " "), { bold: true }),
    ]));
    content.push(para(r.reason, { color: "555555" }));
  }

  return { title: "Cross-Document Consistency Report", content };
}

// ---------------------------------------------------------------------------
// Score summary section
// ---------------------------------------------------------------------------

interface ScoreData {
  docType: string;
  label: string;
  score: number;
  passed: boolean;
}

function buildScoreSummary(scores: ScoreData[], avgScore: number): DocxSection {
  const rows = scores.map((s) => [
    s.label,
    `${s.score}/100`,
    s.passed ? "PASS" : "FAIL",
  ]);
  rows.push(["Average", `${avgScore}/100`, avgScore >= 90 ? "PASS" : "FAIL"]);

  return {
    title: "Quality Score Summary",
    content: [
      para("Scores computed using hybrid MQA-weighted validation (structural 30%, standards 40%, quality 20%, cross-document 10%).", { italic: true, color: "555555" }),
      dataTable(["Document", "Score", "Status"], rows),
    ],
  };
}

// ---------------------------------------------------------------------------
// Main: assemble full document
// ---------------------------------------------------------------------------

export interface BuildDocxOptions {
  courseCode: string;
  courseName: string;
  docType: string;
  docTitle: string;
  data: Record<string, string>;
  triggers?: TriggerData[];
  crossDocResults?: CrossDocData[];
  scores?: ScoreData[];
  avgScore?: number;
}

export async function buildDocx(options: BuildDocxOptions): Promise<Buffer> {
  const { courseCode, courseName, docType, docTitle, data, triggers, crossDocResults, scores, avgScore } = options;

  // Build sections based on doc type
  let docSections: DocxSection[];
  switch (docType) {
    case "table4":
      docSections = buildTable4(data);
      break;
    case "cqi":
      docSections = buildCQI(data);
      break;
    default:
      docSections = buildGeneric(data, docType);
      break;
  }

  // Add trigger section for CQI documents
  if (docType === "cqi" && triggers && triggers.length > 0) {
    docSections.splice(1, 0, buildTriggerSection(triggers));
  }

  // Convert sections to docx paragraphs
  const children: Paragraph[] = [];

  // Title page content
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 600, after: 200 },
    children: [new TextRun({ text: docTitle, font: FONT, size: 40, bold: true, color: "1F4E79" })],
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 100 },
    children: [new TextRun({ text: `${courseCode} — ${courseName}`, font: FONT, size: 28, color: "555555" })],
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 100 },
    children: [new TextRun({ text: `Generated by COPPA.ai Standards Engine`, font: FONT, size: 20, italic: true, color: "999999" })],
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 400 },
    children: [new TextRun({ text: new Date().toLocaleDateString("en-GB", { dateStyle: "long" }), font: FONT, size: 20, color: "999999" })],
  }));

  // Document sections
  for (const section of docSections) {
    children.push(heading2(section.title));
    children.push(...section.content);
  }

  // Build document
  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: FONT_SIZE },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 }, // ~2cm
        },
      },
      headers: {
        default: new Header({
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [new TextRun({ text: `${courseCode} — ${docTitle}`, font: FONT, size: 16, color: "999999" })],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: "COPPA.ai — MQA Standards Engine | Page ", font: FONT, size: 16, color: "999999" }),
              new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: "999999" }),
            ],
          })],
        }),
      },
      children,
    }],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

/**
 * Build a summary report covering all 7 documents + triggers + cross-doc.
 */
export async function buildSummaryReport(options: {
  courseCode: string;
  courseName: string;
  triggers: TriggerData[];
  crossDocResults: CrossDocData[];
  scores: ScoreData[];
  avgScore: number;
}): Promise<Buffer> {
  const { courseCode, courseName, triggers, crossDocResults, scores, avgScore } = options;

  const children: Paragraph[] = [];

  // Title
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 600, after: 200 },
    children: [new TextRun({ text: "MQA Standards Compliance Report", font: FONT, size: 40, bold: true, color: "1F4E79" })],
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 400 },
    children: [new TextRun({ text: `${courseCode} — ${courseName}`, font: FONT, size: 28, color: "555555" })],
  }));

  // Score summary
  const scoreSec = buildScoreSummary(scores, avgScore);
  children.push(heading2(scoreSec.title));
  children.push(...scoreSec.content);

  // Triggers
  if (triggers.length > 0) {
    const trigSec = buildTriggerSection(triggers);
    children.push(heading2(trigSec.title));
    children.push(...trigSec.content);
  }

  // Cross-doc
  if (crossDocResults.length > 0) {
    const crossSec = buildCrossDocSection(crossDocResults);
    children.push(heading2(crossSec.title));
    children.push(...crossSec.content);
  }

  const doc = new Document({
    sections: [{
      properties: {
        page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } },
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: "COPPA.ai — MQA Standards Engine | Page ", font: FONT, size: 16, color: "999999" }),
              new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: "999999" }),
            ],
          })],
        }),
      },
      children,
    }],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
