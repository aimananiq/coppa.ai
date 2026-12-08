import { getClausesForDocType } from "./loader";
import type { DocType } from "@/lib/coursefile/types";
import type { TriggerResult } from "./triggers";

/**
 * Formats MQA standard clauses relevant to a document type into an XML block
 * suitable for injection into the generation prompt.
 */
export function formatStandardsForPrompt(docType: DocType): string {
  const clauses = getClausesForDocType(docType);

  if (clauses.length === 0) {
    return "";
  }

  const lines = clauses.map(
    (c) => `[${c.clause}] ${c.statement}`,
  );

  return [
    "<mqa_standards>",
    "You MUST comply with the following MQA requirements for this document:",
    "",
    ...lines,
    "</mqa_standards>",
  ].join("\n");
}

/**
 * Formats programmatic CQI trigger results as structured context
 * for the CQI document generation prompt.
 *
 * The LLM should format these findings into prose — the analysis
 * is already done deterministically, so it must NOT fabricate
 * different findings or ignore the provided data.
 */
export function formatTriggersForPrompt(triggers: TriggerResult[]): string {
  if (triggers.length === 0) return "";

  const lines: string[] = [
    "<cqi_trigger_findings>",
    "The following CQI findings were computed programmatically from the course data.",
    "Use these EXACT findings in the CQI report. Do NOT fabricate different findings.",
    "Do NOT ignore any flagged trigger. Each flagged trigger MUST appear in the action plan.",
    "",
  ];

  for (const t of triggers) {
    lines.push(`TRIGGER ${t.trigger}: ${t.status.toUpperCase()}`);
    lines.push(`  Evidence: ${t.evidence}`);
    lines.push(`  Finding: ${t.finding}`);
    if (t.impact) lines.push(`  Impact: ${t.impact}`);
    if (t.recommendation) lines.push(`  Recommendation: ${t.recommendation}`);
    lines.push("");
  }

  lines.push("</cqi_trigger_findings>");
  return lines.join("\n");
}
