import type { TemplateDefinition } from "@/lib/templates/schema";

/** User prompt for structured drafting. Pure and unit-tested. */
export function buildDraftPrompt(input: {
  title: string;
  docTypeLabel: string;
  template: TemplateDefinition | null;
  currentText: string;
  instructions: string | null;
}): string {
  const parts = [
    `Draft the document "${input.title}" (${input.docTypeLabel}).`,
    "Rules for this draft:",
    "- Use ONLY facts from the COURSE CONTEXT, ACTIVE RULESET and the CURRENT DOCUMENT below. Do not invent course data, numbers, dates, policies or references.",
    "- Where information is missing, leave the cell or sentence generic and add a precise item to `toVerify` (what is needed and from which source).",
    "- Do not repeat the document title as a section.",
  ];
  if (input.template) {
    parts.push("- Produce exactly these sections, in this order, with these exact headings:");
    for (const s of input.template.sections) {
      parts.push(
        `  • "${s.heading}"${s.guidance ? ` — guidance: ${s.guidance}` : ""}${
          s.table ? ` — include a table with exactly these column headings in order: ${s.table.columns.map((c) => `"${c.label}"`).join(", ")}` : " — no table"
        }`,
      );
    }
  } else {
    parts.push("- Choose a clear section structure appropriate for this document type.");
  }
  if (input.instructions) parts.push("", "AUTHOR'S INSTRUCTIONS:", input.instructions);
  parts.push("", "CURRENT DOCUMENT (may be empty or partial — improve and complete it, keep correct content):", input.currentText || "(empty)");
  return parts.join("\n");
}
