import type { PmNode } from "@/lib/export/model";
import type { RulesetParameters } from "@/lib/academic/ruleset";
import { validateAssessmentPlan, validateOutcome, type Finding } from "@/lib/academic/validators";
import { extractHeadings, findPurposeTables } from "./extract";
import type { TemplateDefinition } from "./schema";

/** "CLO1, clo 2; CLO3" → ["CLO1","CLO2","CLO3"] */
export function parseCloList(value: string): string[] {
  const matches = value.toUpperCase().match(/CLO\s*\d{1,3}/g) ?? [];
  return [...new Set(matches.map((m) => m.replace(/\s+/g, "")))];
}

/** "20", "20%", "20.5 %" → number; anything else → null */
export function parseWeight(value: string): number | null {
  const m = value.trim().match(/^(\d+(?:\.\d+)?)\s*%?$/);
  return m ? Number(m[1]) : null;
}

export interface DocumentCheckContext {
  rules: RulesetParameters;
  /** CLO codes of the linked course; null when the document has no course. */
  courseClos: string[] | null;
}

/** Run template-driven validators against a document's own content. */
export function checkDocument(definition: TemplateDefinition, doc: PmNode, ctx: DocumentCheckContext): Finding[] {
  const findings: Finding[] = [];
  const headings = new Set(extractHeadings(doc).map((h) => h.trim().toLowerCase()));
  for (const section of definition.sections) {
    if (!headings.has(section.heading.trim().toLowerCase())) {
      findings.push({ code: "TEMPLATE_SECTION_MISSING", severity: "warning", message: `Section "${section.heading}" is missing.`, path: section.heading });
    }
  }

  for (const table of findPurposeTables(definition, doc)) {
    if (!table.records) {
      findings.push({
        code: "TEMPLATE_TABLE_MISSING",
        severity: "warning",
        message: `The "${table.sectionHeading}" table was not found (column headings must match the template).`,
        path: table.sectionHeading,
      });
      continue;
    }
    if (table.records.length === 0) {
      findings.push({ code: "TEMPLATE_TABLE_EMPTY", severity: "info", message: `The "${table.sectionHeading}" table has no rows yet.` });
      continue;
    }

    if (table.purpose === "assessment_plan") {
      const items = [];
      for (const r of table.records) {
        const weight = parseWeight(r.weight ?? "");
        if (weight === null) {
          findings.push({ code: "ASSESSMENT_WEIGHT_INVALID", severity: "error", message: `"${r.assessment || "Unnamed task"}" has no numeric weight.` });
        }
        items.push({ name: r.assessment || "Unnamed task", weightPercent: weight ?? 0, clos: parseCloList(r.clos ?? "") });
      }
      findings.push(...validateAssessmentPlan(items, ctx.courseClos ?? [], ctx.rules).filter((f) => ctx.courseClos || f.code !== "CLO_UNASSESSED"));
      if (ctx.courseClos) findings.push(...unknownClos(items.flatMap((i) => i.clos), ctx.courseClos));
    }

    if (table.purpose === "clo_list") {
      for (const r of table.records) {
        const code = (r.code ?? "").trim().toUpperCase();
        if (!/^CLO\d+$/.test(code)) {
          findings.push({ code: "CLO_CODE_INVALID", severity: "error", message: `Row "${r.code}" is not a CLO code like CLO1.` });
          continue;
        }
        findings.push(...validateOutcome({ code, statement: r.statement ?? "", taxonomyLevel: r.level?.trim() || undefined }, ctx.rules));
      }
    }

    if (table.purpose === "weekly_plan") {
      const referenced = table.records.flatMap((r) => parseCloList(r.clos ?? ""));
      if (ctx.courseClos) {
        for (const clo of ctx.courseClos) {
          if (!referenced.includes(clo)) {
            findings.push({ code: "CLO_NOT_SCHEDULED", severity: "warning", message: `${clo} is not addressed in any week.`, path: clo });
          }
        }
        findings.push(...unknownClos(referenced, ctx.courseClos));
      }
    }
  }
  if (!ctx.courseClos) {
    findings.push({ code: "DOCUMENT_NO_COURSE", severity: "info", message: "Link this document to a course to check CLO coverage." });
  }
  return findings;
}

function unknownClos(referenced: string[], courseClos: string[]): Finding[] {
  return [...new Set(referenced)]
    .filter((c) => !courseClos.includes(c))
    .map((c) => ({ code: "CLO_UNKNOWN", severity: "error" as const, message: `${c} is referenced but is not a CLO of the linked course.`, path: c }));
}
