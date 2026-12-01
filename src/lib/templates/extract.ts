import type { PmNode } from "@/lib/export/model";
import type { TemplateDefinition, TablePurpose } from "./schema";

export interface ExtractedTable {
  /** Text of the nearest preceding heading, if any. */
  heading: string | null;
  header: string[];
  rows: string[][];
}

function textOf(node: PmNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(textOf).join(node.type === "tableCell" || node.type === "tableHeader" ? "\n" : "").trim();
}

/** All tables in document order, with the heading they sit under. */
export function extractTables(doc: PmNode): ExtractedTable[] {
  const tables: ExtractedTable[] = [];
  let heading: string | null = null;
  for (const node of doc.content ?? []) {
    if (node.type === "heading") heading = textOf(node);
    if (node.type === "table") {
      const rows = (node.content ?? []).map((row) => (row.content ?? []).map(textOf));
      const [header = [], ...body] = rows;
      tables.push({ heading, header, rows: body.filter((r) => r.some((v) => v.trim() !== "")) });
    }
  }
  return tables;
}

export function extractHeadings(doc: PmNode): string[] {
  return (doc.content ?? []).filter((n) => n.type === "heading").map(textOf);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export interface PurposeTable {
  purpose: TablePurpose;
  sectionHeading: string;
  /** Rows keyed by template column key. Null when the table was not found. */
  records: Array<Record<string, string>> | null;
}

/**
 * Locate each purpose table of the template in the document by matching its
 * column labels (order-insensitive, case-insensitive). Prefers a table under the
 * section's heading when several match.
 */
export function findPurposeTables(definition: TemplateDefinition, doc: PmNode): PurposeTable[] {
  const tables = extractTables(doc);
  const result: PurposeTable[] = [];
  for (const section of definition.sections) {
    const t = section.table;
    if (!t?.purpose) continue;
    const labels = t.columns.map((c) => norm(c.label));
    const candidates = tables.filter((tbl) => labels.every((l) => tbl.header.map(norm).includes(l)));
    const chosen = candidates.find((c) => c.heading && norm(c.heading) === norm(section.heading)) ?? candidates[0];
    if (!chosen) {
      result.push({ purpose: t.purpose, sectionHeading: section.heading, records: null });
      continue;
    }
    const index = new Map(chosen.header.map((h, i) => [norm(h), i]));
    result.push({
      purpose: t.purpose,
      sectionHeading: section.heading,
      records: chosen.rows.map((row) =>
        Object.fromEntries(t.columns.map((c) => [c.key, row[index.get(norm(c.label)) ?? -1] ?? ""])),
      ),
    });
  }
  return result;
}
