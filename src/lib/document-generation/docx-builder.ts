/**
 * Content-driven DOCX generation — professional academic document layout.
 *
 * Design reference: MQA-standard coursefile documents with:
 * - Cover page (institution, programme, title, metadata table)
 * - KPI dashboard cards for executive summaries
 * - Numbered sections with proper hierarchy
 * - Professional tables (steel-blue header, alternating rows)
 * - Severity callout boxes for compliance findings
 * - Header (course code + doc name) and footer (page numbers)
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
  Footer,
  Header,
  PageNumber,
  TableBorders,
  VerticalAlign,
  PageBreak,
  ImageRun,
} from "docx";
// Chart generation via QuickChart.io API (no native canvas dependency).
const QUICKCHART_BASE = "https://quickchart.io/chart";
const CHART_COLORS = ["#014181", "#19B5E8", "#157A50", "#F59E0B", "#EF4444", "#8B5CF6", "#EC4899", "#6366F1"];

async function tryRenderChart(fn: string, ...args: unknown[]): Promise<Buffer | null> {
  try {
    let config: Record<string, unknown> | null = null;

    if (fn === "renderSltDistributionChart") {
      const [labels, hours] = args as [string[], number[]];
      config = {
        type: "doughnut",
        data: { labels, datasets: [{ data: hours, backgroundColor: CHART_COLORS.slice(0, labels.length) }] },
        options: { title: { display: true, text: "Student Learning Time Distribution", fontSize: 14 }, legend: { position: "right" } },
      };
    } else if (fn === "renderAssessmentAttainmentChart") {
      const [labels, pcts, benchmark] = args as [string[], number[], number];
      config = {
        type: "bar",
        data: { labels, datasets: [{ label: "Attainment (%)", data: pcts, backgroundColor: pcts.map((p) => p >= benchmark ? "#157A50" : "#EF4444") }] },
        options: {
          title: { display: true, text: "CLO Attainment Rate", fontSize: 14 },
          legend: { display: false },
          scales: { yAxes: [{ ticks: { beginAtZero: true, max: 100 } }] },
          plugins: { annotation: { annotations: { line1: { type: "line", mode: "horizontal", scaleID: "y-axis-0", value: benchmark, borderColor: "#FF6384", borderWidth: 2, borderDash: [6, 4], label: { enabled: true, content: `${benchmark}% benchmark` } } } } },
        },
      };
    } else if (fn === "renderCloWeightDistributionChart") {
      const [labels, weights, equalShare] = args as [string[], number[], number];
      config = {
        type: "bar",
        data: { labels, datasets: [{ label: "Weight (%)", data: weights, backgroundColor: "#014181" }] },
        options: {
          title: { display: true, text: "CLO Weight Distribution", fontSize: 14 },
          legend: { display: false },
          scales: { yAxes: [{ ticks: { beginAtZero: true } }] },
          plugins: { annotation: { annotations: { line1: { type: "line", mode: "horizontal", scaleID: "y-axis-0", value: equalShare, borderColor: "#19B5E8", borderWidth: 2, borderDash: [6, 4], label: { enabled: true, content: `${equalShare}% equal` } } } } },
        },
      };
    } else if (fn === "renderAssessmentWeightChart") {
      const [labels, weights] = args as [string[], number[]];
      config = {
        type: "bar",
        data: { labels, datasets: [{ label: "Weight (%)", data: weights, backgroundColor: "#014181" }] },
        options: {
          title: { display: true, text: "Assessment Weight Distribution", fontSize: 14 },
          legend: { display: false },
          scales: { yAxes: [{ ticks: { beginAtZero: true, max: Math.max(...weights, 50) } }] },
        },
      };
    }

    if (!config) return null;

    const url = `${QUICKCHART_BASE}?c=${encodeURIComponent(JSON.stringify(config))}&w=600&h=400&f=png&bkg=white`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null; // Chart generation is non-critical
  }
}

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------

const FONT = "Calibri";
const COLOR = {
  primary: "1F4E79",      // steel blue — headers, titles
  secondary: "2E75B6",    // medium blue — subtitles
  accent: "C4953A",       // gold — horizontal rules
  text: "333333",         // body text
  muted: "666666",        // secondary text
  light: "999999",        // footer, captions
  white: "FFFFFF",
  // Table
  tableHeader: "1F4E79",
  tableHeaderText: "FFFFFF",
  tableAlt: "F2F7FB",
  // Severity
  critical: "D32F2F",
  criticalBg: "FFEBEE",
  criticalBorder: "EF9A9A",
  major: "E65100",
  majorBg: "FFF3E0",
  majorBorder: "FFCC80",
  minor: "F9A825",
  minorBg: "FFFDE7",
  minorBorder: "FFF59D",
  observation: "1565C0",
  observationBg: "E3F2FD",
  observationBorder: "90CAF9",
  // Triggers
  pass: "2E7D32",
  passBg: "E8F5E9",
  flag: "E65100",
  flagBg: "FFF3E0",
  notAssessable: "9E9E9E",
  notAssessableBg: "F5F5F5",
};

const SIZE = {
  title: 48,       // 24pt
  subtitle: 32,    // 16pt
  heading1: 32,    // 16pt
  heading2: 26,    // 13pt
  heading3: 24,    // 12pt
  body: 22,        // 11pt
  small: 20,       // 10pt
  caption: 18,     // 9pt
  kpi: 56,         // 28pt — large dashboard numbers
  kpiLabel: 18,    // 9pt
};

const MARGIN = { top: 1134, bottom: 1134, left: 1418, right: 1134 }; // ~2cm / 2.5cm left

// No-border constant
const NONE_BORDER = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const NO_BORDERS = {
  top: NONE_BORDER, bottom: NONE_BORDER,
  left: NONE_BORDER, right: NONE_BORDER,
};

// ---------------------------------------------------------------------------
// Low-level helpers
// ---------------------------------------------------------------------------

function run(text: string | unknown, opts?: {
  bold?: boolean; italic?: boolean; color?: string; size?: number; font?: string;
}): TextRun {
  const safeText = typeof text === "string" ? text : String(text ?? "");
  return new TextRun({
    text: safeText,
    font: opts?.font ?? FONT,
    size: opts?.size ?? SIZE.body,
    bold: opts?.bold,
    italics: opts?.italic,
    color: opts?.color ?? COLOR.text,
  });
}

function para(text: string, opts?: {
  bold?: boolean; italic?: boolean; color?: string; size?: number;
  align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  spacingAfter?: number; spacingBefore?: number;
}): Paragraph {
  return new Paragraph({
    alignment: opts?.align,
    spacing: { before: opts?.spacingBefore ?? 0, after: opts?.spacingAfter ?? 120 },
    children: [run(text, opts)],
  });
}

function richPara(
  runs: TextRun[],
  opts?: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; spacingAfter?: number; spacingBefore?: number },
): Paragraph {
  return new Paragraph({
    alignment: opts?.align,
    spacing: { before: opts?.spacingBefore ?? 0, after: opts?.spacingAfter ?? 120 },
    children: runs,
  });
}

function emptyPara(height = 200): Paragraph {
  return new Paragraph({ spacing: { after: height }, children: [] });
}

function bulletPara(text: string, num?: number): Paragraph {
  return new Paragraph({
    spacing: { before: 40, after: 60 },
    children: [
      run(num != null ? `${num}. ` : "• ", { bold: true, size: SIZE.small, color: COLOR.secondary }),
      run(text, { size: SIZE.small }),
    ],
  });
}

/**
 * Renders a text value that may contain embedded markdown tables.
 * Splits into alternating prose paragraphs and DOCX tables.
 */
function renderTextWithTables(text: string | unknown, opts?: { size?: number }): Array<Paragraph | Table> {
  const safeText = typeof text === "string" ? text : String(text ?? "");
  const result: Array<Paragraph | Table> = [];
  const lines = safeText.split("\n");
  let proseBuffer: string[] = [];
  let tableLines: string[] = [];
  let inTable = false;

  const flushProse = () => {
    const prose = proseBuffer.join(" ").trim();
    if (prose) {
      result.push(para(prose, { size: opts?.size }));
    }
    proseBuffer = [];
  };

  const flushTable = () => {
    if (tableLines.length > 0) {
      const parsed = parseMarkdownTable(tableLines.join("\n"));
      if (parsed) {
        result.push(emptyPara(60));
        result.push(dataTable(parsed.headers, parsed.rows));
        result.push(emptyPara(60));
      }
    }
    tableLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const isTableLine = trimmed.startsWith("|") && trimmed.endsWith("|");

    if (isTableLine) {
      if (!inTable) {
        flushProse();
        inTable = true;
      }
      tableLines.push(trimmed);
    } else {
      if (inTable) {
        flushTable();
        inTable = false;
      }
      if (trimmed) proseBuffer.push(trimmed);
    }
  }

  // Flush remaining
  if (inTable) flushTable();
  flushProse();

  return result;
}

/**
 * Parse a markdown table string into headers + rows.
 * Returns null if the text does not look like a markdown table.
 */
function parseMarkdownTable(text: string): { headers: string[]; rows: string[][] } | null {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Need at least a header row and a separator
  if (lines.length < 2) return null;

  // First line must start and end with |
  if (!lines[0]!.startsWith("|") || !lines[0]!.endsWith("|")) return null;

  // Second line must be a separator (--- cells)
  if (!/^\|[\s|:-]+\|$/.test(lines[1]!)) return null;

  const splitRow = (line: string): string[] =>
    line
      .slice(1, -1) // remove leading/trailing |
      .split("|")
      .map((c) => c.trim());

  const headers = splitRow(lines[0]!);
  const rows: string[][] = [];

  for (let i = 2; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.startsWith("|") || !line.endsWith("|")) continue;
    rows.push(splitRow(line));
  }

  return { headers, rows };
}

// ---------------------------------------------------------------------------
// Section headings (numbered)
// ---------------------------------------------------------------------------

let sectionCounter = 0;

function resetSections(): void {
  sectionCounter = 0;
}

function sectionHeading(text: string): Paragraph {
  sectionCounter++;
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 400, after: 160 },
    children: [run(`${sectionCounter}. ${text}`, {
      bold: true, size: SIZE.heading1, color: COLOR.primary,
    })],
  });
}

function subHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 100 },
    children: [run(text, { bold: true, size: SIZE.heading2, color: COLOR.secondary })],
  });
}

function subSubHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 200, after: 80 },
    children: [run(text, { bold: true, size: SIZE.heading3, color: COLOR.text })],
  });
}

// ---------------------------------------------------------------------------
// Horizontal rule
// ---------------------------------------------------------------------------

function horizontalRule(): Paragraph {
  return new Paragraph({
    spacing: { before: 100, after: 200 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR.accent } },
    children: [],
  });
}

// ---------------------------------------------------------------------------
// Cover page
// ---------------------------------------------------------------------------

function coverPage(opts: {
  institution?: string;
  programme?: string;
  title: string;
  courseCode: string;
  courseName: string;
  subtitle?: string;
  metadata?: Array<[string, string]>;
}): Array<Paragraph | Table> {
  const children: Array<Paragraph | Table> = [];

  // Top spacing
  children.push(emptyPara(600));

  // Institution
  if (opts.institution) {
    children.push(para(opts.institution.toUpperCase(), {
      align: AlignmentType.CENTER, color: COLOR.primary, size: 24, bold: true, spacingAfter: 40,
    }));
  }

  // Programme
  if (opts.programme) {
    children.push(para(opts.programme.toUpperCase(), {
      align: AlignmentType.CENTER, color: COLOR.primary, size: 22, spacingAfter: 80,
    }));
  }

  // Horizontal rule
  children.push(horizontalRule());
  children.push(emptyPara(200));

  // Document title
  children.push(para(opts.title, {
    align: AlignmentType.LEFT, color: COLOR.text, size: SIZE.title, bold: true, spacingAfter: 120,
  }));

  // Course code + name
  children.push(para(`${opts.courseCode} - ${opts.courseName}`, {
    align: AlignmentType.LEFT, color: COLOR.secondary, size: SIZE.subtitle, spacingAfter: 80,
  }));

  // Subtitle
  if (opts.subtitle) {
    children.push(para(opts.subtitle, {
      color: COLOR.muted, size: SIZE.body, spacingAfter: 200,
    }));
  }

  // Metadata table
  if (opts.metadata && opts.metadata.length > 0) {
    children.push(emptyPara(200));
    children.push(metadataTable(opts.metadata));
  }

  // Footer text
  children.push(emptyPara(400));
  children.push(para(
    "Prepared for course-file quality assurance, assessment moderation and CQI planning.",
    { align: AlignmentType.CENTER, color: COLOR.light, size: SIZE.caption, italic: true },
  ));

  // Page break
  children.push(new Paragraph({ children: [new TextRun({ children: [new PageBreak()] })] }));

  return children;
}

function metadataTable(rows: Array<[string, string]>): Table {
  return new Table({
    width: { size: 70, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
    },
    rows: rows.map(([label, value]) =>
      new TableRow({
        children: [
          new TableCell({
            width: { size: 30, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.SOLID, color: "F5F5F5" },
            children: [new Paragraph({
              spacing: { before: 60, after: 60 },
              children: [run(label, { bold: true, size: SIZE.small, color: COLOR.text })],
            })],
          }),
          new TableCell({
            children: [new Paragraph({
              spacing: { before: 60, after: 60 },
              children: [run(value, { size: SIZE.small })],
            })],
          }),
        ],
      }),
    ),
  });
}

// ---------------------------------------------------------------------------
// KPI dashboard cards
// ---------------------------------------------------------------------------

function kpiCards(cards: Array<{ value: string; label: string }>): Table {
  const width = Math.floor(100 / cards.length);
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: "DDDDDD" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "DDDDDD" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "DDDDDD" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "DDDDDD" },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "DDDDDD" },
      insideHorizontal: NONE_BORDER,
    },
    rows: [
      // Values row
      new TableRow({
        children: cards.map((c) =>
          new TableCell({
            width: { size: width, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 160, after: 40 },
              children: [run(c.value, { size: SIZE.kpi, bold: true, color: COLOR.primary })],
            })],
          }),
        ),
      }),
      // Labels row
      new TableRow({
        children: cards.map((c) =>
          new TableCell({
            width: { size: width, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 20, after: 160 },
              children: [run(c.label, { size: SIZE.kpiLabel, color: COLOR.muted })],
            })],
          }),
        ),
      }),
    ],
  });
}

// ---------------------------------------------------------------------------
// Professional data table
// ---------------------------------------------------------------------------

function dataTable(headers: string[], rows: string[][], columnWidths?: number[]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
    },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h, i) =>
          new TableCell({
            width: columnWidths?.[i] ? { size: columnWidths[i]!, type: WidthType.PERCENTAGE } : undefined,
            shading: { type: ShadingType.SOLID, color: COLOR.tableHeader },
            children: [new Paragraph({
              spacing: { before: 60, after: 60 },
              children: [run(h, { bold: true, size: SIZE.small, color: COLOR.tableHeaderText })],
            })],
          }),
        ),
      }),
      ...rows.map((row, rowIdx) =>
        new TableRow({
          children: row.map((val, i) =>
            new TableCell({
              width: columnWidths?.[i] ? { size: columnWidths[i]!, type: WidthType.PERCENTAGE } : undefined,
              shading: rowIdx % 2 === 1 ? { type: ShadingType.SOLID, color: COLOR.tableAlt } : undefined,
              children: [new Paragraph({
                spacing: { before: 50, after: 50 },
                children: [run(val, { size: SIZE.small })],
              })],
            }),
          ),
        }),
      ),
    ],
  });
}

// ---------------------------------------------------------------------------
// Severity callout boxes
// ---------------------------------------------------------------------------

interface SeverityColors { text: string; bg: string; border: string }

function severityColors(severity: string): SeverityColors {
  const s = severity.toLowerCase();
  if (s === "critical") return { text: COLOR.critical, bg: COLOR.criticalBg, border: COLOR.criticalBorder };
  if (s === "major") return { text: COLOR.major, bg: COLOR.majorBg, border: COLOR.majorBorder };
  if (s === "minor") return { text: COLOR.minor, bg: COLOR.minorBg, border: COLOR.minorBorder };
  return { text: COLOR.observation, bg: COLOR.observationBg, border: COLOR.observationBorder };
}

function triggerColors(status: string): SeverityColors {
  if (status === "pass") return { text: COLOR.pass, bg: COLOR.passBg, border: COLOR.pass };
  if (status === "flag") return { text: COLOR.flag, bg: COLOR.flagBg, border: COLOR.flag };
  return { text: COLOR.notAssessable, bg: COLOR.notAssessableBg, border: COLOR.notAssessable };
}

function calloutBox(opts: {
  badge: string;
  badgeColor: string;
  bgColor: string;
  borderColor: string;
  title: string;
  body: string;
  recommendation?: string;
}): Table {
  const rows: TableRow[] = [];

  // Badge + Title row
  rows.push(new TableRow({
    children: [new TableCell({
      shading: { type: ShadingType.SOLID, color: opts.bgColor },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 1, color: opts.borderColor },
        left: { style: BorderStyle.THICK, size: 18, color: opts.borderColor },
        right: { style: BorderStyle.SINGLE, size: 1, color: opts.borderColor },
        bottom: NONE_BORDER,
      },
      children: [new Paragraph({
        spacing: { before: 100, after: 60 },
        children: [
          run(opts.badge, { bold: true, size: SIZE.small, color: opts.badgeColor }),
          run("  ", {}),
          run(opts.title, { bold: true, size: SIZE.body, color: COLOR.text }),
        ],
      })],
    })],
  }));

  // Body row
  rows.push(new TableRow({
    children: [new TableCell({
      shading: { type: ShadingType.SOLID, color: opts.bgColor },
      borders: {
        top: NONE_BORDER,
        left: { style: BorderStyle.THICK, size: 18, color: opts.borderColor },
        right: { style: BorderStyle.SINGLE, size: 1, color: opts.borderColor },
        bottom: opts.recommendation ? NONE_BORDER : { style: BorderStyle.SINGLE, size: 1, color: opts.borderColor },
      },
      children: [new Paragraph({
        spacing: { before: 20, after: 80 },
        children: [run(opts.body, { size: SIZE.small, color: COLOR.text })],
      })],
    })],
  }));

  // Recommendation row
  if (opts.recommendation) {
    rows.push(new TableRow({
      children: [new TableCell({
        shading: { type: ShadingType.SOLID, color: opts.bgColor },
        borders: {
          top: NONE_BORDER,
          left: { style: BorderStyle.THICK, size: 18, color: opts.borderColor },
          right: { style: BorderStyle.SINGLE, size: 1, color: opts.borderColor },
          bottom: { style: BorderStyle.SINGLE, size: 1, color: opts.borderColor },
        },
        children: [new Paragraph({
          spacing: { before: 20, after: 100 },
          children: [
            run("► ", { bold: true, color: opts.badgeColor, size: SIZE.small }),
            run(opts.recommendation, { italic: true, size: SIZE.small, color: COLOR.muted }),
          ],
        })],
      })],
    }));
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

// ---------------------------------------------------------------------------
// Data extraction from flat assembled JSON
// ---------------------------------------------------------------------------

function extractArray(
  data: Record<string, string>,
  prefix: string,
): Array<Record<string, string>> {
  const items: Map<string, Record<string, string>> = new Map();
  for (const [key, value] of Object.entries(data)) {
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

function val(data: Record<string, string>, key: string, fallback = ""): string {
  return data[key] ?? fallback;
}

// ---------------------------------------------------------------------------
// Dual-mode data access helpers (structured JSON first, flat fallback)
// ---------------------------------------------------------------------------

/** Get an array from data — tries structured access first, falls back to extractArray on flat data. */
function getSection(data: Record<string, unknown>, sectionId: string): Array<Record<string, unknown>> {
  // Try structured access first
  const value = data[sectionId];
  if (Array.isArray(value)) return value as Array<Record<string, unknown>>;

  // Fall back to extractArray on flat data
  const flat = data as unknown as Record<string, string>;
  return extractArray(flat, sectionId);
}

/** Get a prose string from data — tries structured access, falls back to flat key lookup. */
function getProse(data: Record<string, unknown>, sectionId: string): string {
  const value = data[sectionId];
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) {
    const obj = value as Record<string, unknown>;
    for (const key of ["text", "content", "body", sectionId]) {
      if (typeof obj[key] === "string") return obj[key] as string;
    }
  }
  // Fall back to flat key
  const flat = data as unknown as Record<string, string>;
  return flat[sectionId] ?? "";
}

/** Safe cell accessor that tries multiple key variants and returns a string. */
function cell(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const v = row[key];
    if (v !== undefined && v !== null) return String(v);
  }
  return "";
}

// ---------------------------------------------------------------------------
// Document builders
// ---------------------------------------------------------------------------

async function buildTable4Content(data: Record<string, unknown>): Promise<Array<Paragraph | Table>> {
  const content: Array<Paragraph | Table> = [];

  // Course Info — structured or flat fallback
  content.push(sectionHeading("Course Information"));
  const courseInfoRows = getSection(data, "course_info");
  if (courseInfoRows.length > 0) {
    const infoRows = courseInfoRows.map((r) => [cell(r, "field", "Field"), cell(r, "value", "Value")]);
    content.push(dataTable(["Field", "Value"], infoRows, [35, 65]));
  } else {
    // Legacy fallback
    const flat = data as unknown as Record<string, string>;
    const infoFields = ["Course Name", "Course Code", "Classification", "Credits", "Prerequisite"];
    const infoRows = infoFields.map((f) => [f, flat[`course_info_${f}`] ?? "—"]);
    content.push(dataTable(["Field", "Value"], infoRows, [35, 65]));
  }
  content.push(emptyPara(100));

  // Synopsis
  const synopsis = getProse(data, "synopsis");
  if (synopsis) {
    content.push(sectionHeading("Course Synopsis"));
    content.push(para(synopsis));
    content.push(emptyPara(100));
  }

  // CLOs
  const clos = getSection(data, "clos");
  if (clos.length > 0) {
    content.push(sectionHeading("Course Learning Outcomes and PLO Mapping"));
    const cloRows = clos.map((c) => [
      cell(c, "id", "CLO"),
      cell(c, "statement", "Outcome Statement"),
      cell(c, "plo", "PLO"),
      cell(c, "bloomCode", "Bloom Taxonomy"),
    ]);
    content.push(dataTable(
      ["CLO", "Outcome Statement", "PLO", "Bloom Level"],
      cloRows,
      [10, 50, 10, 30],
    ));
    content.push(emptyPara(100));
  }

  // SLT Distribution — try structured key first, then legacy prefix
  let sltRows = getSection(data, "slt_distribution");
  if (sltRows.length === 0) {
    sltRows = getSection(data, "slt_distribution_table_rows");
  }
  if (sltRows.length > 0) {
    content.push(sectionHeading("Student Learning Time (SLT) Distribution"));
    // Detect format: new schema uses "week"/"topic"/"lecture", old uses "mode"/"hours"
    const isNewSchema = sltRows[0] && ("week" in sltRows[0] || "lecture" in sltRows[0] || "topic" in sltRows[0]);
    const sltData = isNewSchema
      ? sltRows.map((r) => [
          cell(r, "week"),
          cell(r, "topic"),
          cell(r, "lecture", "L"),
          cell(r, "tutorial", "T"),
          cell(r, "practical", "P"),
          cell(r, "other", "O"),
          cell(r, "online", "Online"),
          cell(r, "independent", "Independent"),
          cell(r, "total", "Total"),
        ])
      : sltRows.map((r) => [
          cell(r, "mode", "Mode"),
          cell(r, "hours", "Hours"),
          cell(r, "f2f_physical", "A (F2F Physical)"),
          cell(r, "f2f_online", "B (F2F Online + Independent)"),
          cell(r, "practical", "C (Practical)"),
        ]);
    const sltHeaders = isNewSchema
      ? ["Week", "Topic", "L", "T", "P", "O", "Online", "Independent", "Total"]
      : ["Mode", "Hours", "F2F Physical", "F2F Online + Indep.", "Practical"];
    content.push(dataTable(sltHeaders, sltData));

    // SLT analysis — structured or flat
    const expected = getProse(data, "slt_distribution_expected_total");
    const calculated = getProse(data, "slt_distribution_calculated_total");
    const variance = getProse(data, "slt_distribution_variance");
    content.push(emptyPara(60));
    if (expected) content.push(richPara([run("Expected: ", { bold: true, size: SIZE.small }), run(expected, { size: SIZE.small })]));
    if (calculated) content.push(richPara([run("Calculated: ", { bold: true, size: SIZE.small }), run(calculated, { size: SIZE.small })]));
    if (variance) {
      const isFlag = variance.includes("TO VERIFY");
      content.push(richPara([
        run("Variance: ", { bold: true, size: SIZE.small }),
        run(variance, { size: SIZE.small, color: isFlag ? COLOR.major : COLOR.pass }),
      ]));
    }
    content.push(emptyPara(60));

    // SLT pie chart — labels from rows, sum column values
    try {
      const sltLabels = isNewSchema
        ? sltRows.map((r) => cell(r, "topic", "week")).filter(Boolean)
        : sltRows.map((r) => cell(r, "mode", "Mode")).filter(Boolean);
      const sltHours = sltRows.map((r) => {
        const cellVal = isNewSchema ? cell(r, "total", "Total") : cell(r, "hours", "Hours");
        const match = cellVal.match(/=\s*(\d+)/);
        return match ? Number(match[1]) : Number(cellVal) || 0;
      });
      if (sltLabels.length > 0 && sltHours.some((h) => h > 0)) {
        const chartBuf = await tryRenderChart("renderSltDistributionChart", sltLabels, sltHours);
        if (chartBuf) {
          content.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            children: [new ImageRun({ data: chartBuf, transformation: { width: 550, height: 320 }, type: "png" })],
          }));
        }
      }
    } catch {
      // Chart generation is non-critical; skip gracefully
    }

    content.push(emptyPara(100));
  }

  // Compliance Findings
  const findings = getSection(data, "compliance_findings");
  if (findings.length > 0) {
    content.push(sectionHeading("MQA Compliance Findings"));
    content.push(para(
      `${findings.length} finding(s) identified during automated compliance review.`,
      { color: COLOR.muted, size: SIZE.small, spacingAfter: 200 },
    ));

    for (const f of findings) {
      const severity = cell(f, "severity", "Severity") || "Minor";
      const colors = severityColors(severity);
      content.push(calloutBox({
        badge: severity.toUpperCase(),
        badgeColor: colors.text,
        bgColor: colors.bg,
        borderColor: colors.border,
        title: cell(f, "section", "Section"),
        body: cell(f, "issue", "Issue"),
        recommendation: cell(f, "fix", "Recommended Fix") || undefined,
      }));
      content.push(emptyPara(80));
    }
  }

  return content;
}

async function buildCQIContent(data: Record<string, unknown>, triggers?: TriggerData[]): Promise<Array<Paragraph | Table>> {
  const content: Array<Paragraph | Table> = [];

  // Executive Summary with KPI cards
  content.push(sectionHeading("Executive Summary"));
  const execSummary = getProse(data, "executive_summary");
  if (execSummary && !execSummary.includes("DATA REQUIRED")) {
    content.push(para(execSummary));
  } else {
    content.push(para(execSummary || "[DATA REQUIRED] Student assessment marks needed.", { color: COLOR.muted, italic: true }));
  }
  content.push(emptyPara(100));

  // CLO-PLO Mapping
  const cloPloRows = getSection(data, "clo_plo_mapping");
  if (cloPloRows.length > 0) {
    content.push(sectionHeading("Course Learning Outcomes and PLO Mapping"));
    content.push(dataTable(
      ["CLO", "Outcome Statement", "PLO", "Coverage", "Interpretation"],
      cloPloRows.map((r) => [
        cell(r, "clo", "CLO"), cell(r, "statement", "description", "Outcome Statement"), cell(r, "plo", "PLO"),
        cell(r, "coverage", "coverage_percentage", "Coverage (%)"), cell(r, "interpretation", "Interpretation"),
      ]),
      [8, 42, 8, 12, 30],
    ));
    content.push(emptyPara(100));
  }

  // CQI Triggers (programmatic analysis)
  if (triggers && triggers.length > 0) {
    content.push(sectionHeading("MQA Compliance Triggers (Automated Analysis)"));
    content.push(para(
      "Computed deterministically from course data — not LLM-generated.",
      { color: COLOR.muted, size: SIZE.small, italic: true, spacingAfter: 200 },
    ));

    for (const t of triggers) {
      const colors = triggerColors(t.status);
      const statusLabel = t.status === "pass" ? "PASS" : t.status === "flag" ? "FLAG" : "N/A";
      content.push(calloutBox({
        badge: `T${t.trigger} ${statusLabel}`,
        badgeColor: colors.text,
        bgColor: colors.bg,
        borderColor: colors.border,
        title: t.finding,
        body: t.evidence,
        recommendation: t.status === "flag" ? t.recommendation : undefined,
      }));
      content.push(emptyPara(80));
    }
  }

  // CLO Attainment — try structured key first, then legacy
  let attainment = getSection(data, "clo_attainment");
  if (attainment.length === 0) {
    attainment = getSection(data, "clo_attainment_table");
  }
  if (attainment.length > 0) {
    content.push(sectionHeading("CLO Attainment Results"));
    content.push(richPara([
      run("Benchmark: ", { bold: true, size: SIZE.small }),
      run("65% CLO attainment threshold ", { size: SIZE.small }),
      run("[A7.S1]", { bold: true, size: SIZE.caption, color: COLOR.pass }),
    ], { spacingAfter: 120 }));
    content.push(dataTable(
      ["CLO", "Description", "Attainment Rate", "PLO", "Status"],
      attainment.map((r) => [
        cell(r, "clo", "CLO"),
        cell(r, "statement", "description", "Outcome Statement").slice(0, 100),
        cell(r, "attainmentRate", "attainment_rate", "Attainment Rate (%)") || "[DATA REQUIRED]",
        cell(r, "benchmark", "Benchmark (%)"),
        cell(r, "status", "Status") || "[DATA REQUIRED]",
      ]),
      [8, 42, 15, 10, 25],
    ));

    // Attainment chart — only if we have real numeric data
    try {
      const chartLabels = attainment.map((r) => cell(r, "clo", "CLO"));
      const chartPcts = attainment.map((r) => {
        const v = cell(r, "attainmentRate", "attainment_rate", "Attainment Rate (%)");
        const n = parseFloat(v.replace(/[^0-9.]/g, ""));
        return isNaN(n) ? -1 : n;
      });
      const hasData = chartPcts.some((p) => p >= 0);
      if (hasData && chartLabels.length > 0) {
        const safeLabels = chartLabels.filter((_, i) => chartPcts[i]! >= 0);
        const safePcts = chartPcts.filter((p) => p >= 0);
        const chartBuf = await tryRenderChart("renderAssessmentAttainmentChart", safeLabels, safePcts, 65);
        if (chartBuf) {
          content.push(emptyPara(60));
          content.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            children: [new ImageRun({ data: chartBuf, transformation: { width: 550, height: 320 }, type: "png" })],
          }));
        }
      }
    } catch {
      // Chart generation is non-critical; skip gracefully
    }

    content.push(emptyPara(100));
  }

  // Student Performance
  const studentPerf = getSection(data, "student_performance");
  if (studentPerf.length > 0) {
    content.push(sectionHeading("Student Performance"));
    content.push(dataTable(
      ["Student ID", "A1", "A2", "A3", "A4", "Total", "Grade"],
      studentPerf.map((r) => [
        cell(r, "studentId", "Student ID"),
        cell(r, "a1", "Assessment 1"),
        cell(r, "a2", "Assessment 2"),
        cell(r, "a3", "Assessment 3"),
        cell(r, "a4", "Assessment 4"),
        cell(r, "total", "Total"),
        cell(r, "grade", "Grade"),
      ]),
    ));
    content.push(emptyPara(100));
  }

  // Rubric Findings
  const rubricFindings = getSection(data, "rubric_findings");
  if (rubricFindings.length > 0) {
    content.push(sectionHeading("Rubric-Level Findings"));
    content.push(dataTable(
      ["Assessment", "Criterion", "Mean Score", "Attainment Rate", "Interpretation"],
      rubricFindings.map((r) => [
        cell(r, "assessment", "Assessment"),
        cell(r, "criterion", "Criterion"),
        cell(r, "meanScore", "Mean Score"),
        cell(r, "attainmentRate", "Attainment Rate (%)"),
        cell(r, "interpretation", "CQI Interpretation"),
      ]),
      [15, 20, 15, 15, 35],
    ));
    content.push(emptyPara(100));
  }

  // Action Plan — try structured key first, then legacy
  let actions = getSection(data, "action_plan");
  if (actions.length === 0) {
    actions = getSection(data, "action_plan_table");
  }
  if (actions.length > 0) {
    content.push(sectionHeading("CQI Action Plan"));

    const actionNote = getProse(data, "action_plan_note");
    if (actionNote) {
      content.push(para(actionNote, { size: SIZE.small, italic: true, color: COLOR.muted, spacingAfter: 200 }));
    }

    content.push(dataTable(
      ["Issue", "Evidence", "Planned Action", "Target", "Timeline"],
      actions.map((a) => [
        cell(a, "issue", "issue_id", "issue_description").slice(0, 120),
        cell(a, "evidence", "Evidence").slice(0, 120),
        cell(a, "action", "planned_action", "Planned Action").slice(0, 150),
        cell(a, "target", "measurable_target", "Target").slice(0, 100),
        cell(a, "timeline", "Timeline"),
      ]),
      [20, 20, 25, 20, 15],
    ));
    content.push(emptyPara(100));
  }

  // CQI Statement
  const cqiStatement = getProse(data, "cqi_statement");
  if (cqiStatement) {
    content.push(sectionHeading("CQI Statement"));
    content.push(para(cqiStatement));
    content.push(emptyPara(100));
  }

  // Measurement Notes
  const measurementNotes = getProse(data, "measurement_notes");
  if (measurementNotes) {
    content.push(sectionHeading("Measurement Methodology & Notes"));
    content.push(para(measurementNotes, { size: SIZE.small }));
  }

  return content;
}

// ---------------------------------------------------------------------------
// Lesson Plan builder
// ---------------------------------------------------------------------------

function buildLessonPlanContent(data: Record<string, unknown>): Array<Paragraph | Table> {
  const content: Array<Paragraph | Table> = [];

  // Course Info — structured or flat fallback
  content.push(sectionHeading("Course Information"));
  const courseInfoRows = getSection(data, "course_info");
  if (courseInfoRows.length > 0) {
    const infoRows = courseInfoRows.map((r) => [cell(r, "field", "Field"), cell(r, "value", "Value")]);
    content.push(dataTable(["Field", "Value"], infoRows, [30, 70]));
  } else {
    const flat = data as unknown as Record<string, string>;
    const infoRows = ["Course Name", "Course Code", "Classification", "Credits", "Prerequisite"]
      .map((f) => [f, flat[`course_info_${f}`] ?? flat[`course_info_${f.toLowerCase()}`] ?? "—"]);
    content.push(dataTable(["Field", "Value"], infoRows, [30, 70]));
  }
  content.push(emptyPara(100));

  // Synopsis
  const synopsis = getProse(data, "synopsis");
  if (synopsis) {
    content.push(sectionHeading("Course Synopsis"));
    content.push(para(synopsis));
    content.push(emptyPara(100));
  }

  // CLO Mapping
  const cloMapping = getSection(data, "clo_mapping");
  if (cloMapping.length > 0) {
    content.push(sectionHeading("CLO-Assessment Mapping"));
    const headers = Object.keys(cloMapping[0]!).map((h) => h.replace(/_/g, " "));
    content.push(dataTable(headers, cloMapping.map((r) => Object.values(r).map(String))));
    content.push(emptyPara(100));
  }

  // Weekly Plan — the main table
  const weeks = getSection(data, "weekly_plan");
  if (weeks.length > 0) {
    content.push(sectionHeading("14-Week Teaching Plan"));
    content.push(dataTable(
      ["Week", "Topic", "CLO", "Teaching Activity", "Student Preparation", "Milestone"],
      weeks.map((w) => [
        cell(w, "week", "Week"),
        cell(w, "topic", "Topic"),
        cell(w, "clo", "CLO"),
        cell(w, "teaching_activity", "Teaching Activity").slice(0, 200),
        cell(w, "student_preparation", "Student Preparation").slice(0, 150),
        cell(w, "assessment_milestone", "Assessment Milestone"),
      ]),
      [5, 18, 7, 30, 25, 15],
    ));
    content.push(emptyPara(100));
  }

  // Assessment Summary
  const assessments = getSection(data, "assessment_summary");
  if (assessments.length > 0) {
    content.push(sectionHeading("Assessment Summary"));
    const aHeaders = Object.keys(assessments[0]!).map((h) => h.replace(/_/g, " "));
    content.push(dataTable(aHeaders, assessments.map((a) => Object.values(a).map(String))));
    content.push(emptyPara(100));
  }

  // Assessment Briefs — try structured access first
  const briefs = getSection(data, "assessment_briefs");
  if (briefs.length > 0) {
    content.push(sectionHeading("Assessment Briefs"));

    for (const brief of briefs) {
      const title = cell(brief, "title", "assessment_name", "name");
      const briefId = cell(brief, "assessment_id");
      content.push(subHeading(briefId ? `${briefId}: ${title}` : title || "Assessment"));

      // Brief metadata table
      const metaRows: Array<[string, string]> = [];
      const weight = cell(brief, "weight");
      if (weight) metaRows.push(["Weight", weight]);
      const type = cell(brief, "type");
      if (type) metaRows.push(["Type", type]);
      const timing = cell(brief, "timing");
      if (timing) metaRows.push(["Timing", timing]);
      const closAssessed = cell(brief, "clos_assessed", "clos");
      if (closAssessed) metaRows.push(["CLOs Assessed", closAssessed]);
      const plosAssessed = cell(brief, "plos_assessed");
      if (plosAssessed) metaRows.push(["PLOs Assessed", plosAssessed]);

      if (metaRows.length > 0) {
        content.push(metadataTable(metaRows) as unknown as Paragraph);
        content.push(emptyPara(60));
      }

      const purpose = cell(brief, "purpose");
      if (purpose) {
        content.push(richPara([run("Purpose: ", { bold: true, size: SIZE.small })], { spacingAfter: 40 }));
        content.push(para(purpose, { size: SIZE.small }));
      }

      // Submission requirements
      const subReq = cell(brief, "submission_requirements");
      if (subReq) {
        content.push(emptyPara(60));
        content.push(subSubHeading("Submission Requirements"));
        content.push(para(subReq, { size: SIZE.small }));
        content.push(emptyPara(60));
      }

      // Required evidence
      const evidence = brief["required_evidence"];
      if (Array.isArray(evidence) && evidence.length > 0) {
        content.push(subSubHeading("Required Evidence"));
        (evidence as string[]).forEach((e, i) => {
          content.push(bulletPara(String(e), i + 1));
        });
        content.push(emptyPara(60));
      }

      // Rubric
      const rubric = brief["rubric"];
      if (Array.isArray(rubric) && rubric.length > 0) {
        content.push(subSubHeading("Marking Rubric"));
        const rubricRows = (rubric as Array<Record<string, unknown>>).map((r) => [
          cell(r, "criterion"),
          cell(r, "excellent"),
          cell(r, "good"),
          cell(r, "satisfactory"),
          cell(r, "weak"),
        ]);
        content.push(dataTable(
          ["Criterion", "Excellent", "Good", "Satisfactory", "Weak"],
          rubricRows,
          [18, 22, 20, 20, 20],
        ) as unknown as Paragraph);
      }

      content.push(emptyPara(120));
    }
  } else {
    // Legacy flat data fallback for assessment briefs
    const flat = data as unknown as Record<string, string>;
    const briefIndices = new Set<string>();
    for (const key of Object.keys(flat)) {
      const m = key.match(/^assessment_briefs_(\d+)_/);
      if (m) briefIndices.add(m[1]!);
    }
    const sortedBriefIndices = [...briefIndices].sort((a, b) => Number(a) - Number(b));

    if (sortedBriefIndices.length > 0) {
      content.push(sectionHeading("Assessment Briefs"));

      for (const idx of sortedBriefIndices) {
        const prefix = `assessment_briefs_${idx}`;
        const title = val(flat, `${prefix}_title`, val(flat, `${prefix}_assessment_name`, `Assessment ${Number(idx) + 1}`));
        const briefId = val(flat, `${prefix}_assessment_id`);
        const weight = val(flat, `${prefix}_weight`);
        const type = val(flat, `${prefix}_type`);
        const timing = val(flat, `${prefix}_timing`);
        const purpose = val(flat, `${prefix}_purpose`);

        content.push(subHeading(briefId ? `${briefId}: ${title}` : title));

        const metaRows: Array<[string, string]> = [];
        if (weight) metaRows.push(["Weight", weight]);
        if (type) metaRows.push(["Type", type]);
        if (timing) metaRows.push(["Timing", timing]);

        const closAssessed = Object.keys(flat)
          .filter((k) => k.startsWith(`${prefix}_clos_assessed_`))
          .sort()
          .map((k) => flat[k]!)
          .join(", ");
        if (closAssessed) metaRows.push(["CLOs Assessed", closAssessed]);

        const plosAssessed = Object.keys(flat)
          .filter((k) => k.startsWith(`${prefix}_plos_assessed_`))
          .sort()
          .map((k) => flat[k]!)
          .join(", ");
        if (plosAssessed) metaRows.push(["PLOs Assessed", plosAssessed]);

        if (metaRows.length > 0) {
          content.push(metadataTable(metaRows) as unknown as Paragraph);
          content.push(emptyPara(60));
        }

        if (purpose) {
          content.push(richPara([run("Purpose: ", { bold: true, size: SIZE.small })], { spacingAfter: 40 }));
          content.push(para(purpose, { size: SIZE.small }));
        }

        const subReqKeys = Object.keys(flat).filter((k) => k.startsWith(`${prefix}_submission_requirements_`));
        if (subReqKeys.length > 0) {
          content.push(emptyPara(60));
          content.push(subSubHeading("Submission Requirements"));
          const subRows = subReqKeys
            .sort()
            .map((k) => {
              const field = k.replace(`${prefix}_submission_requirements_`, "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
              return [field, flat[k]!] as [string, string];
            });
          content.push(dataTable(["Requirement", "Detail"], subRows, [30, 70]) as unknown as Paragraph);
          content.push(emptyPara(60));
        }

        const evidenceKeys = Object.keys(flat)
          .filter((k) => k.startsWith(`${prefix}_required_evidence_`))
          .sort((a, b) => {
            const ia = Number(a.replace(`${prefix}_required_evidence_`, ""));
            const ib = Number(b.replace(`${prefix}_required_evidence_`, ""));
            return ia - ib;
          });
        if (evidenceKeys.length > 0) {
          content.push(subSubHeading("Required Evidence"));
          evidenceKeys.forEach((k, i) => {
            content.push(bulletPara(flat[k]!, i + 1));
          });
          content.push(emptyPara(60));
        }

        const rubricIndices = new Set<string>();
        for (const key of Object.keys(flat)) {
          const rm = key.match(new RegExp(`^${prefix}_rubric_(\\d+)_`));
          if (rm) rubricIndices.add(rm[1]!);
        }
        const sortedRubricIndices = [...rubricIndices].sort((a, b) => Number(a) - Number(b));

        if (sortedRubricIndices.length > 0) {
          content.push(subSubHeading("Marking Rubric"));
          const rubricRows = sortedRubricIndices.map((ri) => {
            const rp = `${prefix}_rubric_${ri}`;
            return [
              val(flat, `${rp}_criterion`),
              val(flat, `${rp}_levels_Excellent`),
              val(flat, `${rp}_levels_Good`),
              val(flat, `${rp}_levels_Satisfactory`),
              val(flat, `${rp}_levels_Weak`),
            ];
          });
          content.push(dataTable(
            ["Criterion", "Excellent", "Good", "Satisfactory", "Weak"],
            rubricRows,
            [18, 22, 20, 20, 20],
          ) as unknown as Paragraph);
        }

        content.push(emptyPara(120));
      }
    }
  }

  return content;
}

// ---------------------------------------------------------------------------
// CAP (Course Assessment Plan) builder
// ---------------------------------------------------------------------------

function buildCAPContent(data: Record<string, unknown>): Array<Paragraph | Table> {
  const content: Array<Paragraph | Table> = [];

  // Assessment Strategy
  const strategy = getProse(data, "assessment_strategy");
  if (strategy) {
    content.push(sectionHeading("Assessment Strategy"));
    content.push(para(strategy));
    content.push(emptyPara(100));
  }

  // CLO-Assessment Mapping
  const cloMapping = getSection(data, "clo_assessment_mapping");
  if (cloMapping.length > 0) {
    content.push(sectionHeading("CLO-Assessment Mapping"));
    const headers = Object.keys(cloMapping[0]!).map((h) => h.replace(/_/g, " "));
    content.push(dataTable(headers, cloMapping.map((r) => Object.values(r).map(String))));
    content.push(emptyPara(100));
  }

  // Assessment Details — try structured access first
  const details = getSection(data, "assessment_details");
  if (details.length > 0) {
    content.push(sectionHeading("Assessment Rubrics"));

    // Group by assessment name
    const assessMap = new Map<string, Array<Record<string, unknown>>>();
    for (const d of details) {
      const assess = cell(d, "assessment");
      if (!assessMap.has(assess)) assessMap.set(assess, []);
      assessMap.get(assess)!.push(d);
    }
    for (const [assess, criteria] of assessMap) {
      content.push(subHeading(assess));
      content.push(dataTable(
        ["Criterion", "Excellent (4)", "Good (3)", "Satisfactory (2)", "Weak (1)", "Weight"],
        criteria.map((c) => [
          cell(c, "criterion"),
          cell(c, "excellent").slice(0, 150),
          cell(c, "good").slice(0, 150),
          cell(c, "satisfactory").slice(0, 150),
          cell(c, "weak", "unsatisfactory").slice(0, 150),
          cell(c, "weight"),
        ]),
        [15, 20, 20, 20, 20, 5],
      ));
      content.push(emptyPara(100));
    }
  } else {
    // Legacy flat data fallback for assessment details
    const flat = data as unknown as Record<string, string>;
    const detailKeys = Object.keys(flat).filter((k) => k.startsWith("assessment_details_"));
    if (detailKeys.length > 0) {
      content.push(sectionHeading("Assessment Rubrics"));

      const assessmentGroups = new Map<string, Array<Record<string, string>>>();
      for (const key of detailKeys) {
        const match = key.match(/^assessment_details_(.+?)_criteria_(\d+)_(.+)$/);
        if (!match) continue;
        const [, assessName, idx, field] = match;
        const groupKey = assessName!;
        if (!assessmentGroups.has(groupKey)) assessmentGroups.set(groupKey, []);
        const items = assessmentGroups.get(groupKey)!;
        const i = Number(idx);
        while (items.length <= i) items.push({});
        items[i]![field!] = flat[key]!;
      }

      for (const [assessName, criteria] of assessmentGroups) {
        content.push(subHeading(assessName.replace(/_/g, " ")));
        if (criteria.length > 0 && criteria[0]!["excellent"]) {
          content.push(dataTable(
            ["Criterion", "Excellent (4)", "Good (3)", "Satisfactory (2)", "Unsatisfactory (1)"],
            criteria.map((c) => [
              c["criterion"] ?? "",
              (c["excellent"] ?? "").slice(0, 150),
              (c["good"] ?? "").slice(0, 150),
              (c["satisfactory"] ?? "").slice(0, 150),
              (c["weak"] ?? c["unsatisfactory"] ?? "").slice(0, 150),
            ]),
            [15, 22, 22, 22, 19],
          ));
        }
        content.push(emptyPara(100));
      }
    }
  }

  // Moderation Notes
  const moderation = getProse(data, "moderation_notes");
  if (moderation) {
    content.push(sectionHeading("Moderation & Feedback"));
    content.push(para(moderation));
  }

  return content;
}

// ---------------------------------------------------------------------------
// Teaching Activities builder
// ---------------------------------------------------------------------------

function buildTeachingActivitiesContent(data: Record<string, unknown>): Array<Paragraph | Table> {
  const content: Array<Paragraph | Table> = [];

  // Proposal Overview
  const overview = getProse(data, "proposal_overview");
  if (overview) {
    content.push(sectionHeading("Proposal Overview"));
    content.push(...renderTextWithTables(overview));
    content.push(emptyPara(100));
  }

  // Rationale (often contains embedded markdown tables)
  const rationale = getProse(data, "rationale");
  if (rationale) {
    content.push(sectionHeading("Rationale"));
    content.push(...renderTextWithTables(rationale));
    content.push(emptyPara(100));
  }

  // Activity Framework
  const framework = getProse(data, "activity_framework");
  if (framework) {
    content.push(sectionHeading("Activity Framework"));
    content.push(...renderTextWithTables(framework));
    content.push(emptyPara(100));
  }

  // Weekly Activities Table — the main section
  const activities = getSection(data, "weekly_activities");
  if (activities.length > 0) {
    content.push(sectionHeading("Weekly Teaching Activities"));
    content.push(dataTable(
      ["Week / Topic / CLO", "Activity & Method", "Expected Evidence", "Tool"],
      activities.map((a) => [
        cell(a, "week_topic_clo"),
        cell(a, "activity_and_method").slice(0, 250),
        cell(a, "expected_evidence").slice(0, 150),
        cell(a, "suggested_tool"),
      ]),
      [22, 38, 25, 15],
    ));
    content.push(emptyPara(100));
  }

  // Assessment Alignment (often a markdown table or prose + table mix)
  const alignment = getProse(data, "assessment_alignment");
  if (alignment) {
    content.push(sectionHeading("Assessment Alignment"));
    content.push(...renderTextWithTables(alignment));
    content.push(emptyPara(100));
  }

  // Implementation Plan
  const implementation = getProse(data, "implementation_plan");
  if (implementation) {
    content.push(sectionHeading("Implementation Plan"));
    content.push(para(implementation));
  }

  return content;
}

// ---------------------------------------------------------------------------
// JSU (CLO-PLO Analysis) builder
// ---------------------------------------------------------------------------

async function buildJSUContent(data: Record<string, unknown>): Promise<Array<Paragraph | Table>> {
  const content: Array<Paragraph | Table> = [];

  // Executive Summary
  const execSummary = getProse(data, "executive_summary");
  if (execSummary) {
    content.push(sectionHeading("Executive Summary"));
    content.push(para(execSummary));
    content.push(emptyPara(100));
  }

  // CLO-PLO Mapping
  const cloPlo = getSection(data, "clo_plo_mapping");
  if (cloPlo.length > 0) {
    content.push(sectionHeading("CLO-PLO Mapping"));
    content.push(dataTable(
      ["CLO", "Outcome Statement", "Bloom", "MQF Domain", "PLO", "Lesson Plan Weeks"],
      cloPlo.map((c) => [
        cell(c, "clo_id", "clo", "CLO"),
        cell(c, "clo_statement", "outcome_statement", "statement"),
        cell(c, "bloom_code", "bloom"),
        cell(c, "mqf_domain"),
        cell(c, "mapped_plo", "plo", "PLO"),
        cell(c, "lesson_plan_weeks"),
      ]),
      [8, 36, 8, 12, 10, 26],
    ));
    content.push(emptyPara(100));
  }

  // Assessment Framework
  const framework = getSection(data, "assessment_framework");
  if (framework.length > 0) {
    content.push(sectionHeading("Assessment Framework"));
    const fHeaders = Object.keys(framework[0]!).map((h) => h.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
    content.push(dataTable(fHeaders, framework.map((f) => Object.values(f).map(String))));
    content.push(emptyPara(100));

    // Assessment weight distribution chart
    try {
      const fwLabels = framework.map((f) => cell(f, "component", "Component", "name"));
      const fwWeights = framework.map((f) => Number(cell(f, "weight", "Course Weight (%)", "Course Weight")) || 0);
      if (fwLabels.length > 0 && fwWeights.some((w) => w > 0)) {
        const chartBuf = await tryRenderChart("renderAssessmentWeightChart", fwLabels, fwWeights);
        if (chartBuf) {
          content.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            children: [new ImageRun({ data: chartBuf, transformation: { width: 550, height: 320 }, type: "png" })],
          }));
        }
      }
    } catch {
      // Chart generation is non-critical
    }
  }

  // Weighted Mark Matrix — try structured key first, then legacy prefix
  let wmComponents = getSection(data, "weighted_mark_matrix");
  if (wmComponents.length === 0) {
    wmComponents = getSection(data, "weighted_mark_matrix_components");
  }
  if (wmComponents.length > 0) {
    content.push(sectionHeading("Weighted Mark Matrix"));

    // Build CLO columns dynamically
    const cloColumns = new Set<string>();
    for (const comp of wmComponents) {
      for (const key of Object.keys(comp)) {
        if (key.startsWith("weighted_marks_") || key.startsWith("clo_marks_")) {
          cloColumns.add(key.replace(/^(weighted_marks_|clo_marks_)/, ""));
        }
      }
    }
    const clos = [...cloColumns].sort();
    content.push(dataTable(
      ["Component", "Weight (%)", "Raw Basis", ...clos.map((c) => `${c} Marks`), "Total"],
      wmComponents.map((c) => [
        `${cell(c, "code")} ${cell(c, "name")}`,
        cell(c, "weight"),
        cell(c, "raw_basis"),
        ...clos.map((clo) => cell(c, `weighted_marks_${clo}`, `clo_marks_${clo}`)),
        cell(c, "total_weighted"),
      ]),
    ));

    // Column totals — try structured access via column_totals object, then flat keys
    const columnTotals = data["weighted_mark_matrix_column_totals"];
    const totals: Record<string, string> = {};
    if (typeof columnTotals === "object" && columnTotals !== null) {
      const ct = columnTotals as Record<string, unknown>;
      for (const clo of clos) {
        const cloData = ct[clo];
        if (typeof cloData === "object" && cloData !== null) {
          const cd = cloData as Record<string, unknown>;
          totals[clo] = String(cd["weighted_marks"] ?? cd["percentage"] ?? "");
        } else if (typeof cloData === "string" || typeof cloData === "number") {
          totals[clo] = String(cloData);
        }
      }
    } else {
      const flat = data as unknown as Record<string, string>;
      for (const clo of clos) {
        totals[clo] = val(flat, `weighted_mark_matrix_column_totals_${clo}_weighted_marks`,
          val(flat, `weighted_mark_matrix_column_totals_${clo}_percentage`, ""));
      }
    }
    content.push(emptyPara(40));
    content.push(richPara([
      run("Column totals: ", { bold: true, size: SIZE.small }),
      run(clos.map((c) => `${c}: ${totals[c] ?? "—"}%`).join("  |  "), { size: SIZE.small }),
    ]));

    // CLO weight distribution chart
    try {
      const chartLabels = clos.filter((c) => totals[c]);
      const chartWeights = chartLabels.map((c) => Number(totals[c]) || 0);
      if (chartLabels.length > 0 && chartWeights.some((w) => w > 0)) {
        const totalWeight = chartWeights.reduce((s, w) => s + w, 0);
        const equalShare = totalWeight > 0 ? Math.round(totalWeight / chartLabels.length) : 100 / chartLabels.length;
        const chartBuf = await tryRenderChart("renderCloWeightDistributionChart", chartLabels, chartWeights, equalShare);
        if (chartBuf) {
          content.push(emptyPara(60));
          content.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            children: [new ImageRun({ data: chartBuf, transformation: { width: 550, height: 320 }, type: "png" })],
          }));
        }
      }
    } catch {
      // Chart generation is non-critical; skip gracefully
    }

    content.push(emptyPara(100));
  }

  // Coverage Analysis
  const coverage = getProse(data, "coverage_analysis");
  if (coverage) {
    content.push(sectionHeading("Coverage Analysis"));
    content.push(para(coverage));
    content.push(emptyPara(100));
  }

  // Item-Level Mapping
  const items = getSection(data, "item_level_mapping");
  if (items.length > 0) {
    content.push(sectionHeading("Item-Level Mapping"));
    content.push(para(
      `${items.length} assessment items mapped to CLOs and PLOs.`,
      { size: SIZE.small, color: COLOR.muted, spacingAfter: 120 },
    ));
    content.push(dataTable(
      ["Item Code", "Description", "Topic", "CLO", "PLO", "Raw Marks", "Weighted"],
      items.map((item) => [
        cell(item, "item_code"),
        cell(item, "description").slice(0, 120),
        cell(item, "topic_coverage").slice(0, 80),
        cell(item, "primary_clo"),
        cell(item, "plo"),
        cell(item, "raw_marks"),
        cell(item, "weighted_marks"),
      ]),
      [9, 25, 20, 8, 8, 10, 10],
    ));
    content.push(emptyPara(100));
  }

  // Conclusion
  const conclusion = getProse(data, "conclusion");
  if (conclusion) {
    content.push(sectionHeading("Conclusion"));
    content.push(para(conclusion));
  }

  return content;
}

// ---------------------------------------------------------------------------
// Textbook builder
// ---------------------------------------------------------------------------

function buildTextbookContent(data: Record<string, unknown>): Array<Paragraph | Table> {
  const content: Array<Paragraph | Table> = [];

  // Overview
  const overview = getProse(data, "overview");
  if (overview) {
    content.push(sectionHeading("Textbook Overview"));
    content.push(para(overview));
    content.push(emptyPara(100));
  }

  // Chapters — try structured access first
  const chapters = getSection(data, "chapters");
  if (chapters.length > 0) {
    content.push(sectionHeading("Chapter Outline"));

    chapters.forEach((ch, i) => {
      const title = cell(ch, "title") || `Chapter ${i + 1}`;
      content.push(subHeading(`Chapter ${i + 1}: ${title}`));

      // CLOs addressed
      const closVal = ch["clos_addressed"];
      if (Array.isArray(closVal) && closVal.length > 0) {
        content.push(richPara([run("CLOs Addressed: ", { bold: true, size: SIZE.small }), run(closVal.map(String).join(", "), { size: SIZE.small, color: COLOR.secondary })]));
      } else if (typeof closVal === "string" && closVal) {
        content.push(richPara([run("CLOs Addressed: ", { bold: true, size: SIZE.small }), run(closVal, { size: SIZE.small, color: COLOR.secondary })]));
      }

      // Learning Objectives
      const objectives = ch["learning_objectives"];
      if (Array.isArray(objectives) && objectives.length > 0) {
        content.push(richPara([run("Learning Objectives:", { bold: true, size: SIZE.small })], { spacingAfter: 40 }));
        content.push(dataTable(
          ["#", "Objective"],
          objectives.map((o, j) => [`LO${j + 1}`, String(o)]),
          [8, 92],
        ));
      }

      // Key Topics
      const topics = ch["key_topics"];
      if (Array.isArray(topics) && topics.length > 0) {
        content.push(emptyPara(40));
        content.push(richPara([
          run("Key Topics: ", { bold: true, size: SIZE.small }),
          run(topics.map(String).join("  \u2022  "), { size: SIZE.small }),
        ]));
      }

      // Chapter Summary
      const summary = cell(ch, "chapter_summary", "summary");
      if (summary) {
        content.push(emptyPara(40));
        content.push(richPara([run("Summary: ", { bold: true, size: SIZE.small })], { spacingAfter: 40 }));
        content.push(para(summary, { size: SIZE.small }));
      }

      // References
      const refs = ch["recommended_references"];
      if (Array.isArray(refs) && refs.length > 0) {
        content.push(emptyPara(40));
        content.push(richPara([run("Recommended References:", { bold: true, size: SIZE.small, color: COLOR.secondary })], { spacingAfter: 40 }));
        for (const r of refs) {
          content.push(para(`\u2022 ${String(r)}`, { size: SIZE.caption, color: COLOR.muted }));
        }
      }

      content.push(emptyPara(120));
    });
  } else {
    // Legacy flat data fallback for chapters
    const flat = data as unknown as Record<string, string>;
    const chapterPrefixes = new Set<string>();
    for (const key of Object.keys(flat)) {
      const match = key.match(/^chapters_(\d+)_/);
      if (match) chapterPrefixes.add(match[1]!);
    }
    const sortedChapters = [...chapterPrefixes].sort((a, b) => Number(a) - Number(b));

    if (sortedChapters.length > 0) {
      content.push(sectionHeading("Chapter Outline"));

      for (const idx of sortedChapters) {
        const prefix = `chapters_${idx}`;
        const title = val(flat, `${prefix}_title`, `Chapter ${Number(idx) + 1}`);
        const summary = val(flat, `${prefix}_chapter_summary`);

        content.push(subHeading(`Chapter ${Number(idx) + 1}: ${title}`));

        const cloKeys = Object.keys(flat).filter((k) => k.startsWith(`${prefix}_clos_addressed_`));
        if (cloKeys.length > 0) {
          const clos = cloKeys.map((k) => flat[k]!).join(", ");
          content.push(richPara([run("CLOs Addressed: ", { bold: true, size: SIZE.small }), run(clos, { size: SIZE.small, color: COLOR.secondary })]));
        }

        const objKeys = Object.keys(flat).filter((k) => k.startsWith(`${prefix}_learning_objectives_`)).sort();
        if (objKeys.length > 0) {
          content.push(richPara([run("Learning Objectives:", { bold: true, size: SIZE.small })], { spacingAfter: 40 }));
          content.push(dataTable(
            ["#", "Objective"],
            objKeys.map((k, i) => [`LO${i + 1}`, flat[k]!]),
            [8, 92],
          ));
        }

        const topicKeys = Object.keys(flat).filter((k) => k.startsWith(`${prefix}_key_topics_`)).sort();
        if (topicKeys.length > 0) {
          content.push(emptyPara(40));
          content.push(richPara([
            run("Key Topics: ", { bold: true, size: SIZE.small }),
            run(topicKeys.map((k) => flat[k]).join("  \u2022  "), { size: SIZE.small }),
          ]));
        }

        if (summary) {
          content.push(emptyPara(40));
          content.push(richPara([run("Summary: ", { bold: true, size: SIZE.small })], { spacingAfter: 40 }));
          content.push(para(summary, { size: SIZE.small }));
        }

        const refKeys = Object.keys(flat).filter((k) => k.startsWith(`${prefix}_recommended_references_`)).sort();
        if (refKeys.length > 0) {
          content.push(emptyPara(40));
          content.push(richPara([run("Recommended References:", { bold: true, size: SIZE.small, color: COLOR.secondary })], { spacingAfter: 40 }));
          for (const k of refKeys) {
            content.push(para(`\u2022 ${flat[k]}`, { size: SIZE.caption, color: COLOR.muted }));
          }
        }

        content.push(emptyPara(120));
      }
    }
  }

  return content;
}

// ---------------------------------------------------------------------------
// Fallback generic builder (for any unrecognized doc type)
// ---------------------------------------------------------------------------

function buildGenericContent(data: Record<string, unknown>): Array<Paragraph | Table> {
  const content: Array<Paragraph | Table> = [];
  const flat = data as unknown as Record<string, string>;
  const groups = new Map<string, Array<[string, string]>>();
  for (const [key, value] of Object.entries(flat)) {
    if (typeof value !== "string") continue;
    const parts = key.split("_");
    let prefix = parts[0]!;
    if (parts.length > 1 && !/^\d+$/.test(parts[1]!)) prefix = `${parts[0]}_${parts[1]}`;
    if (!groups.has(prefix)) groups.set(prefix, []);
    groups.get(prefix)!.push([key, value]);
  }

  for (const [prefix, entries] of groups) {
    const title = prefix.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    content.push(sectionHeading(title));
    const arrayItems = getSection(data, prefix);
    if (arrayItems.length > 2) {
      const headers = [...new Set(arrayItems.flatMap((item) => Object.keys(item)))].slice(0, 8);
      content.push(dataTable(headers.map((h) => h.replace(/_/g, " ")), arrayItems.map((item) => headers.map((h) => String(item[h] ?? "").slice(0, 150)))));
    } else {
      for (const [key, value] of entries) {
        const label = key.replace(`${prefix}_`, "").replace(/_/g, " ");
        content.push(richPara([run(`${label}: `, { bold: true, size: SIZE.small }), run(value.slice(0, 300), { size: SIZE.small })]));
      }
    }
    content.push(emptyPara(100));
  }
  return content;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TriggerData {
  trigger: number;
  status: string;
  evidence: string;
  finding: string;
  impact: string;
  recommendation: string;
}

interface CrossDocData {
  check: string;
  passed: boolean;
  reason: string;
}

interface ScoreData {
  docType: string;
  label: string;
  score: number;
  passed: boolean;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface BuildDocxOptions {
  courseCode: string;
  courseName: string;
  institution?: string;
  programme?: string;
  docType: string;
  docTitle: string;
  data: Record<string, unknown>;
  triggers?: TriggerData[];
  crossDocResults?: CrossDocData[];
  scores?: ScoreData[];
  avgScore?: number;
}

const DOC_SUBTITLES: Record<string, string> = {
  table4: "Course Information Review, CLO Analysis and Compliance Findings",
  textbook: "Chapter Outline with CLO Alignment and References",
  lesson_plan: "14-Week Delivery Plan, Assessment Briefs and Rubrics",
  jsu: "Item-Level Assessment Mapping and Weighted Mark Analysis",
  cap: "Assessment Strategy, CLO Mapping and Analytic Rubrics",
  teaching_activities: "Activity Design, Pedagogical Methods and Evidence of Learning",
  cqi: "Student Performance, CLO Attainment, Rubric Analysis and CQI Action Plan",
};

export async function buildDocx(options: BuildDocxOptions): Promise<Buffer> {
  const {
    courseCode, courseName, institution, programme,
    docType, docTitle, data, triggers,
  } = options;

  resetSections();

  // Build cover page
  const cover = coverPage({
    institution: institution ?? "INNOVATIVE UNIVERSITY COLLEGE",
    programme: programme ?? "MASTER OF BUSINESS ADMINISTRATION (MBA)",
    title: docTitle,
    courseCode,
    courseName,
    subtitle: DOC_SUBTITLES[docType],
    metadata: [
      ["Course Code", courseCode],
      ["Course Name", courseName],
      ["Report Date", new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })],
      ["Generated By", "coursefile.ai MQA Standards Engine"],
    ],
  });

  // Build content based on doc type
  resetSections();
  let docContent: Array<Paragraph | Table>;
  switch (docType) {
    case "table4":
      docContent = await buildTable4Content(data);
      break;
    case "cqi":
      docContent = await buildCQIContent(data, triggers);
      break;
    case "lesson_plan":
      docContent = buildLessonPlanContent(data);
      break;
    case "cap":
      docContent = buildCAPContent(data);
      break;
    case "teaching_activities":
      docContent = buildTeachingActivitiesContent(data);
      break;
    case "jsu":
      docContent = await buildJSUContent(data);
      break;
    case "textbook":
      docContent = buildTextbookContent(data);
      break;
    default:
      docContent = buildGenericContent(data);
      break;
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: SIZE.body, color: COLOR.text },
          paragraph: { spacing: { line: 276 } },
        },
      },
    },
    sections: [
      // Cover page section (no header/footer)
      {
        properties: { page: { margin: MARGIN } },
        children: cover,
      },
      // Content section (with header/footer)
      {
        properties: { page: { margin: MARGIN } },
        headers: {
          default: new Header({
            children: [
              richPara(
                [run(`${courseCode} - ${courseName}`, { size: SIZE.caption, color: COLOR.light })],
                { align: AlignmentType.LEFT, spacingAfter: 0 },
              ),
              new Paragraph({
                border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: "DDDDDD" } },
                spacing: { after: 200 },
                children: [],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                run("Page ", { size: SIZE.caption, color: COLOR.light }),
                new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: SIZE.caption, color: COLOR.light }),
              ],
            })],
          }),
        },
        children: docContent,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

/**
 * Build a summary report covering all 7 documents + triggers + cross-doc.
 */
export async function buildSummaryReport(options: {
  courseCode: string;
  courseName: string;
  institution?: string;
  programme?: string;
  triggers: TriggerData[];
  crossDocResults: CrossDocData[];
  scores: ScoreData[];
  avgScore: number;
}): Promise<Buffer> {
  const { courseCode, courseName, institution, programme, triggers, crossDocResults, scores, avgScore } = options;

  resetSections();
  const cover = coverPage({
    institution: institution ?? "INNOVATIVE UNIVERSITY COLLEGE",
    programme: programme ?? "MASTER OF BUSINESS ADMINISTRATION (MBA)",
    title: "MQA Standards Compliance Report",
    courseCode,
    courseName,
    subtitle: "Quality Score Summary, Compliance Triggers and Cross-Document Consistency",
    metadata: [
      ["Course Code", courseCode],
      ["Documents Assessed", `${scores.length}`],
      ["Average Score", `${avgScore}/100`],
      ["Report Date", new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })],
    ],
  });

  resetSections();
  const content: Array<Paragraph | Table> = [];

  // Score summary with KPI cards
  content.push(sectionHeading("Quality Score Summary"));
  content.push(para(
    "Scores computed using hybrid MQA-weighted validation: structural 30%, standards 40%, quality 20%, cross-document 10%.",
    { size: SIZE.small, color: COLOR.muted, spacingAfter: 200 },
  ));

  content.push(kpiCards([
    { value: `${avgScore}`, label: "Average Score" },
    { value: `${scores.filter((s) => s.passed).length}/${scores.length}`, label: "Documents Passed" },
    { value: `${triggers.filter((t) => t.status === "flag").length}`, label: "Trigger Flags" },
    { value: `${crossDocResults.filter((c) => !c.passed).length}`, label: "Consistency Issues" },
  ]));
  content.push(emptyPara(200));

  content.push(dataTable(
    ["Document", "Score", "Status"],
    scores.map((s) => [s.label, `${s.score}/100`, s.passed ? "PASS" : "FAIL"]),
    [60, 20, 20],
  ));
  content.push(emptyPara(200));

  // Triggers
  if (triggers.length > 0) {
    content.push(sectionHeading("MQA Compliance Triggers"));
    content.push(para(
      "Automated compliance analysis computed from course data.",
      { size: SIZE.small, color: COLOR.muted, italic: true, spacingAfter: 200 },
    ));

    for (const t of triggers) {
      const colors = triggerColors(t.status);
      const statusLabel = t.status === "pass" ? "PASS" : t.status === "flag" ? "FLAG" : "N/A";
      content.push(calloutBox({
        badge: `T${t.trigger} ${statusLabel}`,
        badgeColor: colors.text,
        bgColor: colors.bg,
        borderColor: colors.border,
        title: t.finding,
        body: t.evidence,
        recommendation: t.status === "flag" ? t.recommendation : undefined,
      }));
      content.push(emptyPara(80));
    }
  }

  // Cross-doc
  if (crossDocResults.length > 0) {
    content.push(sectionHeading("Cross-Document Consistency"));
    for (const r of crossDocResults) {
      const colors = r.passed
        ? { text: COLOR.pass, bg: COLOR.passBg, border: COLOR.pass }
        : { text: COLOR.critical, bg: COLOR.criticalBg, border: COLOR.criticalBorder };
      content.push(calloutBox({
        badge: r.passed ? "PASS" : "FAIL",
        badgeColor: colors.text,
        bgColor: colors.bg,
        borderColor: colors.border,
        title: r.check.replace(/_/g, " "),
        body: r.reason,
      }));
      content.push(emptyPara(60));
    }
  }

  const doc = new Document({
    sections: [
      { properties: { page: { margin: MARGIN } }, children: cover },
      {
        properties: { page: { margin: MARGIN } },
        headers: {
          default: new Header({
            children: [
              richPara([run(`${courseCode} - MQA Compliance Report`, { size: SIZE.caption, color: COLOR.light })]),
              new Paragraph({
                border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: "DDDDDD" } },
                spacing: { after: 200 },
                children: [],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                run("Page ", { size: SIZE.caption, color: COLOR.light }),
                new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: SIZE.caption, color: COLOR.light }),
              ],
            })],
          }),
        },
        children: content,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
