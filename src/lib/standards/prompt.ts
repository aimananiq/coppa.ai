import { getClausesForDocType } from "./loader";
import type { DocType } from "@/lib/coursefile/types";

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
