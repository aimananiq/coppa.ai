import { z } from "zod";
import type { PmNode } from "@/lib/export/model";

/** Structured draft returned by an agent (kept simple for structured-output compatibility). */
export const draftSchema = z.object({
  sections: z.array(
    z.object({
      heading: z.string(),
      paragraphs: z.array(z.string()),
      bullets: z.array(z.string()),
      table: z
        .object({
          header: z.array(z.string()),
          rows: z.array(z.array(z.string())),
        })
        .nullable(),
    }),
  ),
  toVerify: z.array(z.string()).describe("Items the human must verify against official sources; never omitted when unsure."),
});
export type Draft = z.infer<typeof draftSchema>;

const text = (value: string): PmNode[] => (value ? [{ type: "text", text: value }] : []);
const paragraph = (value = ""): PmNode => ({ type: "paragraph", content: text(value) });

/** Convert a structured draft to Tiptap JSON. Ragged table rows are padded/truncated to the header width. */
export function draftToTiptap(title: string, draft: Draft): PmNode {
  const content: PmNode[] = [{ type: "heading", attrs: { level: 1 }, content: text(title) }];
  for (const section of draft.sections) {
    content.push({ type: "heading", attrs: { level: 2 }, content: text(section.heading) });
    for (const p of section.paragraphs) content.push(paragraph(p));
    if (section.bullets.length > 0) {
      content.push({ type: "bulletList", content: section.bullets.map((b) => ({ type: "listItem", content: [paragraph(b)] })) });
    }
    if (section.table && section.table.header.length > 0) {
      const width = section.table.header.length;
      const cell = (type: string, v: string): PmNode => ({ type, content: [paragraph(v)] });
      content.push({
        type: "table",
        content: [
          { type: "tableRow", content: section.table.header.map((h) => cell("tableHeader", h)) },
          ...section.table.rows.map((row) => ({
            type: "tableRow",
            content: Array.from({ length: width }, (_, i) => cell("tableCell", row[i] ?? "")),
          })),
        ],
      });
    }
  }
  if (draft.toVerify.length > 0) {
    content.push({ type: "heading", attrs: { level: 2 }, content: text("To verify") });
    content.push({ type: "bulletList", content: draft.toVerify.map((t) => ({ type: "listItem", content: [paragraph(`[TO VERIFY] ${t}`)] })) });
  }
  return { type: "doc", content };
}
