import type { PmNode } from "@/lib/export/model";
import type { TemplateDefinition } from "./schema";

const text = (value: string): PmNode[] => (value ? [{ type: "text", text: value }] : []);
const paragraph = (value = ""): PmNode => ({ type: "paragraph", content: text(value) });
const cell = (type: "tableHeader" | "tableCell", value = ""): PmNode => ({ type, content: [paragraph(value)] });

export interface SkeletonContext {
  /** Course CLOs used to pre-fill `clo_list` tables. */
  clos?: Array<{ code: string; statement: string; level: string | null }>;
}

/** Build initial Tiptap content for a document created from a template. */
export function buildSkeleton(title: string, definition: TemplateDefinition, ctx: SkeletonContext = {}): PmNode {
  const content: PmNode[] = [{ type: "heading", attrs: { level: 1 }, content: text(title) }];
  for (const section of definition.sections) {
    content.push({ type: "heading", attrs: { level: 2 }, content: text(section.heading) });
    if (section.guidance) {
      content.push({ type: "blockquote", content: [paragraph(section.guidance)] });
    }
    if (section.table) {
      const { columns, purpose } = section.table;
      let rows: string[][] = [columns.map(() => "")];
      if (purpose === "clo_list" && ctx.clos && ctx.clos.length > 0) {
        rows = ctx.clos.map((clo) =>
          columns.map((c) => (c.key === "code" ? clo.code : c.key === "statement" ? clo.statement : c.key === "level" ? (clo.level ?? "") : "")),
        );
      }
      content.push({
        type: "table",
        content: [
          { type: "tableRow", content: columns.map((c) => cell("tableHeader", c.label)) },
          ...rows.map((row) => ({ type: "tableRow", content: row.map((v) => cell("tableCell", v)) })),
        ],
      });
    }
    content.push(paragraph());
  }
  return { type: "doc", content };
}
