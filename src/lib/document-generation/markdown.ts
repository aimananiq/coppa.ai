import type { Root, RootContent, PhrasingContent, Table, List } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import type { Block } from "@/lib/export/model";

/**
 * Convert an assistant's Markdown answer into document blocks (headings, paragraphs, lists, tables), so any
 * chat answer can be exported to PDF/DOCX/XLSX without asking the model again. Inline **bold** is kept as
 * `**…**` markers, which the renderers turn into bold runs.
 */
export function markdownToBlocks(markdown: string): Block[] {
  const tree = fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }) as Root;
  const blocks: Block[] = [];
  for (const node of tree.children) visit(node, blocks);
  return blocks.filter((b) => (b.type === "paragraph" ? b.text.trim() !== "" : true));
}

function inline(nodes: PhrasingContent[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case "text":
          return n.value;
        case "strong":
          return `**${inline(n.children)}**`;
        case "emphasis":
        case "delete":
          return inline(n.children);
        case "inlineCode":
          return n.value;
        case "link":
          return inline(n.children);
        case "break":
          return "\n";
        default:
          return "value" in n && typeof n.value === "string" ? n.value : "";
      }
    })
    .join("");
}

function plainOf(node: RootContent): string {
  if ("children" in node) {
    return (node.children as RootContent[])
      .map((c) => (c.type === "paragraph" || c.type === "heading" ? inline(c.children) : plainOf(c)))
      .join(" ");
  }
  return "value" in node && typeof node.value === "string" ? node.value : "";
}

function listItems(list: List): string[] {
  const items: string[] = [];
  for (const item of list.children) {
    const own: string[] = [];
    for (const child of item.children) {
      if (child.type === "list") {
        for (const nested of listItems(child)) own.push(`– ${nested}`);
      } else {
        own.push(child.type === "paragraph" ? inline(child.children) : plainOf(child));
      }
    }
    items.push(own.join("\n"));
  }
  return items;
}

function table(node: Table): Block | null {
  const rows = node.children.map((row) => row.children.map((cell) => inline(cell.children).trim()));
  const [header, ...body] = rows;
  if (!header || header.length === 0) return null;
  return { type: "table", header, rows: body.map((r) => header.map((_, i) => r[i] ?? "")) };
}

function visit(node: RootContent, blocks: Block[]) {
  switch (node.type) {
    case "heading": {
      const level = (node.depth <= 1 ? 1 : node.depth === 2 ? 2 : 3) as 1 | 2 | 3;
      blocks.push({ type: "heading", level, text: inline(node.children).replace(/\*\*/g, "") });
      return;
    }
    case "paragraph":
      blocks.push({ type: "paragraph", text: inline(node.children) });
      return;
    case "list":
      blocks.push({ type: "bulletList", ordered: node.ordered === true, items: listItems(node) });
      return;
    case "table": {
      const t = table(node);
      if (t) blocks.push(t);
      return;
    }
    case "blockquote":
      for (const child of node.children) visit(child, blocks);
      return;
    case "code":
      blocks.push({ type: "paragraph", text: node.value });
      return;
    case "thematicBreak":
    case "html":
    case "definition":
      return;
    default: {
      const text = plainOf(node);
      if (text.trim()) blocks.push({ type: "paragraph", text });
    }
  }
}

/** Split `**bold**` markers into runs. */
export function inlineRuns(text: string): Array<{ text: string; bold: boolean }> {
  const runs: Array<{ text: string; bold: boolean }> = [];
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    const m = /^\*\*([^*]+)\*\*$/.exec(part);
    runs.push(m ? { text: m[1]!, bold: true } : { text: part, bold: false });
  }
  return runs;
}

export function stripInline(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, "$1");
}
