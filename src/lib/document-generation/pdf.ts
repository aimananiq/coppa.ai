import "server-only";
import { createRequire } from "node:module";
import * as pdfmakeNs from "pdfmake";
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import type { Block } from "@/lib/export/model";
import { inlineRuns } from "./markdown";
import type { DocumentRequest, DocumentStamp } from "./schema";

// pdfmake is CommonJS (`module.exports = new pdfmake()`); normalise the interop shape.
const pdfmake = ((pdfmakeNs as unknown as { default?: typeof pdfmakeNs }).default ?? pdfmakeNs) as typeof pdfmakeNs & {
  setUrlAccessPolicy?: (cb: (url: string) => boolean) => void;
  setLocalAccessPolicy?: (cb: (path: string) => boolean) => void;
};

let fontsReady = false;
function ensureFonts() {
  if (fontsReady) return;
  const require = createRequire(import.meta.url);
  const roboto = require("pdfmake/fonts/Roboto") as { Roboto: Record<string, string> };
  pdfmake.setFonts({ Roboto: roboto.Roboto as never });
  const allowed = new Set(Object.values(roboto.Roboto));
  // Documents contain only text we supply: never fetch URLs or read other local files.
  pdfmake.setUrlAccessPolicy?.(() => false);
  pdfmake.setLocalAccessPolicy?.((p) => allowed.has(p));
  fontsReady = true;
}

const LABELS = {
  en: { type: "Document type", lang: "Language", agent: "Prepared with", author: "Requested by", generated: "Generated", status: "Status", contents: "Contents", page: "Page", of: "of", notice: "This document was drafted with AI assistance in Coursefile.ai. It is not an official or approved record. Items marked [TO VERIFY] must be checked against the cited institutional or regulatory source before use." },
  ms: { type: "Jenis dokumen", lang: "Bahasa", agent: "Disediakan dengan", author: "Dipohon oleh", generated: "Dijana", status: "Status", contents: "Kandungan", page: "Halaman", of: "daripada", notice: "Dokumen ini dirangka dengan bantuan AI dalam Coursefile.ai. Ia bukan rekod rasmi atau yang diluluskan. Item bertanda [TO VERIFY] mesti disemak dengan sumber institusi atau pengawal selia yang dirujuk sebelum digunakan." },
} as const;

const PRIMARY = "#1e2a78";
const MUTED = "#5b6170";
const VERIFY = "#b42318";

/** Characters the embedded font cannot draw (emoji, pictographs) are removed rather than rendered as boxes. */
export function pdfSafe(text: string): string {
  return (
    text
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
      .replace(/\t/g, "    ")
      // Very long unbroken "words" make line breaking slow and overflow cells: allow a break every 40 characters.
      .replace(/\S{60,}/gu, (w) => (w.match(/.{1,40}/gu) ?? [w]).join("\u200B"))
  );
}

/** Inline runs with **bold** and highlighted [TO VERIFY …] markers. */
function runs(text: string, baseBold = false): Content {
  const out: Content[] = [];
  for (const run of inlineRuns(pdfSafe(text))) {
    for (const part of run.text.split(/(\[TO VERIFY[^\]]*\])/g)) {
      if (!part) continue;
      const verify = part.startsWith("[TO VERIFY");
      out.push({ text: part, bold: baseBold || run.bold || verify, color: verify ? VERIFY : undefined });
    }
  }
  return { text: out };
}

/** Column widths (points) proportional to typical cell length (clamped), so short code columns stay narrow. */
export function columnWidths(b: Extract<Block, { type: "table" }>, landscape: boolean): number[] {
  const available = (landscape ? 841.89 : 595.28) - 96 - b.header.length * 8.6 - 1;
  const weights = b.header.map((h, i) => {
    const lengths = [h, ...b.rows.map((r) => r[i] ?? "")].map((t) => Math.min(t.length, 400));
    const avg = lengths.reduce((a, c) => a + c, 0) / lengths.length;
    const longestWord = Math.max(...[h, ...b.rows.map((r) => r[i] ?? "")].flatMap((t) => t.split(/\s+/)).map((w) => w.length));
    return Math.max(4, Math.min(60, Math.max(avg, longestWord * 1.2)));
  });
  const total = weights.reduce((a, c) => a + c, 0);
  return weights.map((w) => Math.floor((w / total) * available * 100) / 100);
}

function tableContent(b: Extract<Block, { type: "table" }>, landscape: boolean): Content {
  const cols = b.header.length;
  const fontSize = cols > 7 ? 7.5 : cols > 5 ? 8.5 : 9.5;
  const body = [
    b.header.map((h) => ({ ...(runs(h, true) as object), fillColor: "#e8ebf7", color: "#111827" })),
    ...b.rows.map((r) => b.header.map((_, i) => runs(r[i] ?? ""))),
  ];
  const content: Content[] = [];
  if (b.caption) content.push({ text: pdfSafe(b.caption), style: "caption" });
  content.push({
    table: { headerRows: 1, dontBreakRows: cols <= 8, widths: columnWidths(b, landscape), body: body as never },
    layout: {
      hLineColor: () => "#c7cbd6",
      vLineColor: () => "#c7cbd6",
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
    fontSize,
    margin: [0, 2, 0, 10],
  });
  return { stack: content };
}

function blockContent(b: Block, landscape: boolean, toc: boolean): Content {
  switch (b.type) {
    case "heading":
      return { text: pdfSafe(b.text), style: `h${b.level}`, tocItem: toc && b.level <= 2, tocMargin: b.level === 2 ? [12, 0, 0, 0] : undefined } as Content;
    case "paragraph":
      return { ...(runs(b.text) as object), style: "body" } as Content;
    case "bulletList":
      return b.ordered
        ? { ol: b.items.map((t) => runs(t)), style: "body", margin: [0, 0, 0, 8] }
        : { ul: b.items.map((t) => runs(t)), style: "body", margin: [0, 0, 0, 8] };
    case "table":
      return tableContent(b, landscape);
  }
}

export function buildPdfDefinition(req: DocumentRequest, stamp: DocumentStamp): TDocumentDefinitions {
  const L = req.language === "ms" ? LABELS.ms : LABELS.en;
  const landscape = req.orientation === "landscape";
  const generated = stamp.generatedAt.toLocaleString(req.language === "ms" ? "ms-MY" : "en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" });
  const info: Array<[string, string]> = [
    [L.type, req.documentType ?? "—"],
    [L.lang, req.language === "ms" ? "Bahasa Melayu" : req.language === "bilingual" ? "English / Bahasa Melayu" : "English"],
    [L.agent, stamp.agentName ? `${stamp.agentName} (Coursefile.ai)` : "Coursefile.ai"],
    [L.author, stamp.authorName ?? "—"],
    [L.generated, generated],
    [L.status, stamp.status],
  ];
  const cover: Content[] = [
    { text: pdfSafe(stamp.institutionName), style: "institution", margin: [0, landscape ? 40 : 120, 0, 24] },
    { text: pdfSafe(req.title), style: "title" },
    ...(req.subtitle ? [{ text: pdfSafe(req.subtitle), style: "subtitle" } as Content] : []),
    {
      table: { widths: [130, "*"], body: info.map(([k, v]) => [{ text: k, bold: true, color: MUTED }, { text: pdfSafe(v) }]) },
      layout: "lightHorizontalLines",
      margin: [0, 28, 0, 20],
      fontSize: 10,
    },
    { text: L.notice, style: "notice" },
  ];
  const body: Content[] = [];
  if (req.includeTableOfContents) {
    body.push({ toc: { title: { text: L.contents, style: "h1" } } } as Content, { text: "", pageBreak: "after" });
  }
  for (const b of req.blocks) body.push(blockContent(b, landscape, req.includeTableOfContents));

  return {
    pageSize: "A4",
    pageOrientation: req.orientation,
    pageMargins: [48, 58, 48, 52],
    info: { title: pdfSafe(req.title), author: stamp.authorName ?? undefined, creator: "Coursefile.ai", producer: "Coursefile.ai", subject: req.documentType ?? undefined },
    watermark: { text: "DRAFT", color: "#1e2a78", opacity: 0.05, bold: true },
    header: (page: number) =>
      page === 1
        ? null
        : ({
            columns: [
              { text: pdfSafe(stamp.institutionName), color: MUTED, fontSize: 8 },
              { text: pdfSafe(req.title), color: MUTED, fontSize: 8, alignment: "right" },
            ],
            margin: [48, 24, 48, 0],
          } as Content),
    footer: (page: number, pages: number) =>
      ({
        columns: [
          { text: `Coursefile.ai · ${stamp.status}`, color: MUTED, fontSize: 8 },
          { text: `${L.page} ${page} ${L.of} ${pages}`, color: MUTED, fontSize: 8, alignment: "right" },
        ],
        margin: [48, 16, 48, 0],
      }) as Content,
    content: [...cover, { text: "", pageBreak: "after" }, ...body],
    defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.25, color: "#1f2937" },
    styles: {
      institution: { fontSize: 12, color: MUTED, bold: true },
      title: { fontSize: 24, bold: true, color: PRIMARY, margin: [0, 0, 0, 8] },
      subtitle: { fontSize: 13, color: MUTED },
      notice: { fontSize: 8.5, italics: true, color: MUTED },
      h1: { fontSize: 16, bold: true, color: PRIMARY, margin: [0, 10, 0, 6] },
      h2: { fontSize: 13, bold: true, color: PRIMARY, margin: [0, 8, 0, 4] },
      h3: { fontSize: 11, bold: true, margin: [0, 6, 0, 3] },
      body: { margin: [0, 0, 0, 6] },
      caption: { fontSize: 9, italics: true, color: MUTED, margin: [0, 4, 0, 2] },
    },
  };
}

export async function renderPdf(req: DocumentRequest, stamp: DocumentStamp): Promise<Buffer> {
  ensureFonts();
  const doc = pdfmake.createPdf(buildPdfDefinition(req, stamp));
  const buffer = (await (doc as unknown as { getBuffer(): Promise<Buffer | Uint8Array> }).getBuffer()) as Buffer | Uint8Array;
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
}
