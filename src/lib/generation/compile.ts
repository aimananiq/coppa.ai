import { markdownToBlocks } from "../document-generation/markdown";
import type { Block } from "../export/model";
import type { Blueprint } from "./blueprint";
import type { ChapterRow, SectionRow } from "./store";

export interface CompileInput {
  title: string;
  blueprint: Blueprint;
  chapters: ChapterRow[];
  sections: SectionRow[];
  glossary: Array<{ term: string; definition?: string }>;
  /** Course learning outcomes from the project memory (shown as an overview when present). */
  clos?: Array<{ code: string; statement: string }>;
  /** Compile only this chapter. */
  chapterId?: string;
}

export interface Compiled {
  blocks: Block[];
  includedChapters: number[];
  missingChapters: Array<{ position: number; title: string; reason: string }>;
  /** True only when every planned chapter is complete and included. */
  complete: boolean;
  subtitle: string;
  status: string;
}

const MAX_PARAGRAPH = 3800;

/** Split an over-long paragraph at sentence boundaries (documents limit each text block). */
function splitLong(text: string): string[] {
  if (text.length <= MAX_PARAGRAPH) return [text];
  const out: string[] = [];
  let cur = "";
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if ((cur + " " + sentence).length > MAX_PARAGRAPH && cur) {
      out.push(cur);
      cur = sentence.slice(0, MAX_PARAGRAPH);
    } else cur = cur ? `${cur} ${sentence}` : sentence.slice(0, MAX_PARAGRAPH);
  }
  if (cur) out.push(cur);
  return out;
}

/** Section Markdown → blocks, with headings demoted below the chapter/section levels. */
export function sectionBlocks(markdown: string): Block[] {
  const out: Block[] = [];
  for (const b of markdownToBlocks(markdown)) {
    if (b.type === "heading") out.push({ type: "heading", level: 3, text: b.text });
    else if (b.type === "paragraph") for (const part of splitLong(b.text)) out.push({ type: "paragraph", text: part });
    else out.push(b);
  }
  return out;
}

/** Build the book from persisted chapters. Only completed chapters are included; anything else is reported. */
export function compileBook(input: CompileInput): Compiled {
  const chapters = [...input.chapters].sort((a, b) => a.position - b.position);
  const wanted = input.chapterId ? chapters.filter((c) => c.id === input.chapterId) : chapters;
  const included: ChapterRow[] = [];
  const missing: Compiled["missingChapters"] = [];
  for (const c of wanted) {
    const secs = input.sections.filter((s) => s.chapter_id === c.id).sort((a, b) => a.position - b.position);
    if (c.status === "completed" && secs.length > 0 && secs.every((s) => s.status === "completed" && (s.content ?? "").trim())) included.push(c);
    else missing.push({ position: c.position, title: c.title, reason: c.status === "failed" ? "generation failed" : secs.some((s) => s.status === "completed") ? "partly generated" : "not generated yet" });
  }

  const blocks: Block[] = [];
  const bp = input.blueprint;
  if (!input.chapterId) {
    blocks.push(
      { type: "heading", level: 1, text: "About this textbook" },
      { type: "paragraph", text: `Audience: ${bp.audience}. Qualification level: ${bp.qualificationLevel}.${bp.teachingApproach ? ` Teaching approach: ${bp.teachingApproach}` : ""}` },
    );
    if (input.clos?.length) blocks.push({ type: "heading", level: 2, text: "Course learning outcomes" }, { type: "table", header: ["CLO", "Statement"], rows: input.clos.map((c) => [c.code, c.statement]) });
  }
  for (const c of included) {
    blocks.push({ type: "heading", level: 1, text: `Chapter ${c.position} — ${c.title}` });
    for (const s of input.sections.filter((x) => x.chapter_id === c.id).sort((a, b) => a.position - b.position)) {
      blocks.push({ type: "heading", level: 2, text: s.heading }, ...sectionBlocks(s.content ?? ""));
    }
  }
  const terms = input.glossary.filter((g) => g.definition).sort((a, b) => a.term.localeCompare(b.term));
  if (!input.chapterId && terms.length > 0) {
    blocks.push({ type: "heading", level: 1, text: "Glossary" }, { type: "table", header: ["Term", "Definition"], rows: terms.map((g) => [g.term, g.definition ?? ""]) });
  }
  if (!input.chapterId) {
    blocks.push(
      { type: "heading", level: 1, text: "Sources and further reading" },
      { type: "paragraph", text: "This draft does not list specific references: the authoring process never invents citations. Each chapter ends with the types of sources to consult. The lecturer must add verified references (books, journals, institutional documents) before use. [TO VERIFY: complete reference list]" },
    );
  }
  if (missing.length > 0) {
    blocks.push(
      { type: "heading", level: 1, text: "Chapters not included in this edition" },
      { type: "table", header: ["Chapter", "Title", "Status"], rows: missing.map((m) => [String(m.position), m.title, m.reason]) },
    );
  }

  const planned = chapters.length;
  const complete = !input.chapterId && missing.length === 0 && included.length === planned && planned > 0;
  const subtitle = input.chapterId
    ? `Single chapter${included[0] ? `: Chapter ${included[0].position}` : ""} — draft for academic review`
    : complete
      ? `${planned} chapters — draft for academic review`
      : `INCOMPLETE EDITION: ${included.length} of ${planned} chapters`;
  const status = complete ? "Draft for academic review" : input.chapterId ? "Draft — single chapter" : "Draft — INCOMPLETE edition";
  return { blocks, includedChapters: included.map((c) => c.position), missingChapters: missing, complete, subtitle, status };
}

/** Every included chapter heading must appear exactly once, in order (guards against dropped/duplicated chapters). */
export function verifyCompilation(blocks: Block[], includedChapters: Array<{ position: number; title: string }>): string[] {
  const problems: string[] = [];
  const headings = blocks.filter((b): b is Extract<Block, { type: "heading" }> => b.type === "heading" && b.level === 1).map((b) => b.text);
  let cursor = -1;
  for (const c of includedChapters) {
    const label = `Chapter ${c.position} — ${c.title}`;
    const idx = headings.indexOf(label);
    if (idx < 0) problems.push(`${label} is missing from the compiled book.`);
    else {
      if (headings.indexOf(label, idx + 1) >= 0) problems.push(`${label} appears more than once.`);
      if (idx < cursor) problems.push(`${label} is out of order.`);
      cursor = idx;
    }
  }
  return problems;
}
