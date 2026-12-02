import { z } from "zod";

/** Format-neutral document model used by all exporters. */
export const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), text: z.string() }),
  z.object({ type: z.literal("paragraph"), text: z.string() }),
  z.object({ type: z.literal("bulletList"), items: z.array(z.string()), ordered: z.boolean().optional() }),
  z.object({
    type: z.literal("table"),
    caption: z.string().optional(),
    header: z.array(z.string()).min(1),
    rows: z.array(z.array(z.string())),
  }),
]);
export type Block = z.infer<typeof blockSchema>;

export const exportDocumentSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  metadata: z.record(z.string(), z.string()).default({}),
  blocks: z.array(blockSchema),
});
export type ExportDocument = z.infer<typeof exportDocumentSchema>;

// ---------------------------------------------------------------------------
// Tiptap / ProseMirror JSON → blocks
// ---------------------------------------------------------------------------

export interface PmNode {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  content?: PmNode[];
}

function textOf(node: PmNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(textOf).join(node.type === "listItem" ? " " : "");
}

export function tiptapToBlocks(doc: PmNode): Block[] {
  const blocks: Block[] = [];
  for (const node of doc.content ?? []) {
    switch (node.type) {
      case "heading": {
        const raw = Number(node.attrs?.level ?? 2);
        const level = (raw <= 1 ? 1 : raw === 2 ? 2 : 3) as 1 | 2 | 3;
        blocks.push({ type: "heading", level, text: textOf(node) });
        break;
      }
      case "paragraph":
        blocks.push({ type: "paragraph", text: textOf(node) });
        break;
      case "bulletList":
      case "orderedList":
        blocks.push({ type: "bulletList", items: (node.content ?? []).map(textOf) });
        break;
      case "table": {
        const rows = (node.content ?? []).map((row) => (row.content ?? []).map(textOf));
        const [header, ...body] = rows;
        if (header && header.length > 0) blocks.push({ type: "table", header, rows: body });
        break;
      }
      case "blockquote":
      case "codeBlock":
        blocks.push({ type: "paragraph", text: textOf(node) });
        break;
      default:
        // Unknown nodes are flattened to text so content is never silently dropped.
        if (textOf(node)) blocks.push({ type: "paragraph", text: textOf(node) });
    }
  }
  return blocks;
}
