import { describe, expect, it } from "vitest";
import { BASELINE_RULESET } from "@/lib/academic/ruleset";
import type { PmNode } from "@/lib/export/model";
import { checkDocument, parseCloList, parseWeight } from "@/lib/templates/checks";
import { extractTables, findPurposeTables } from "@/lib/templates/extract";
import { STARTER_TEMPLATES, templateDefinitionSchema, type TemplateDefinition } from "@/lib/templates/schema";
import { buildSkeleton } from "@/lib/templates/skeleton";

const rules = BASELINE_RULESET.rules;
const starter = (docType: string): TemplateDefinition => STARTER_TEMPLATES.find((t) => t.docType === docType)!.definition;

/** Replace the first table's body rows. */
function withRows(doc: PmNode, rows: string[][]): PmNode {
  const content = (doc.content ?? []).map((n) =>
    n.type === "table"
      ? {
          ...n,
          content: [
            n.content![0]!,
            ...rows.map((r) => ({ type: "tableRow", content: r.map((v) => ({ type: "tableCell", content: [{ type: "paragraph", content: v ? [{ type: "text", text: v }] : [] }] })) })),
          ],
        }
      : n,
  );
  return { ...doc, content };
}

describe("template schema", () => {
  it("all starters are valid and none is a Table 4 template", () => {
    for (const t of STARTER_TEMPLATES) expect(templateDefinitionSchema.safeParse(t.definition).success).toBe(true);
    expect(STARTER_TEMPLATES.some((t) => t.docType === "table4")).toBe(false);
  });

  it("requires purpose columns and unique keys", () => {
    const bad = { sections: [{ heading: "A", table: { purpose: "assessment_plan", columns: [{ key: "assessment", label: "A" }, { key: "assessment", label: "B" }] } }] };
    const issues = templateDefinitionSchema.safeParse(bad).error!.issues.map((i) => i.message);
    expect(issues).toContain("column keys must be unique");
    expect(issues).toContain('a assessment_plan table needs a "weight" column');
  });
});

describe("skeleton", () => {
  it("creates headings, guidance and a header row per table", () => {
    const doc = buildSkeleton("My plan", starter("assessment_plan"));
    expect(doc.content![0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
    const tables = extractTables(doc);
    expect(tables).toHaveLength(1);
    expect(tables[0]!.header).toEqual(["Assessment", "Weight (%)", "CLOs assessed", "Week / timing"]);
    expect(tables[0]!.heading).toBe("Assessment plan");
    expect(tables[0]!.rows).toEqual([]); // empty starter row is ignored
  });

  it("pre-fills CLO tables from the course", () => {
    const doc = buildSkeleton("CLOs", starter("outcome_analysis"), {
      clos: [{ code: "CLO1", statement: "Analyse trees", level: "C4" }],
    });
    expect(extractTables(doc)[0]!.rows).toEqual([["CLO1", "Analyse trees", "C4"]]);
  });
});

describe("parsers", () => {
  it("parseWeight", () => {
    expect(parseWeight("20")).toBe(20);
    expect(parseWeight(" 12.5 % ")).toBe(12.5);
    expect(parseWeight("twenty")).toBeNull();
    expect(parseWeight("")).toBeNull();
  });
  it("parseCloList", () => {
    expect(parseCloList("CLO1, clo 2; CLO1 and CLO10")).toEqual(["CLO1", "CLO2", "CLO10"]);
    expect(parseCloList("none")).toEqual([]);
  });
});

describe("findPurposeTables", () => {
  it("matches tables by column labels regardless of order and case", () => {
    const def = starter("assessment_plan");
    const doc: PmNode = {
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "Assessment plan" }] },
        {
          type: "table",
          content: [
            { type: "tableRow", content: ["week / timing", "WEIGHT (%)", "Assessment", "CLOs assessed"].map((h) => ({ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: h }] }] })) },
            { type: "tableRow", content: ["W5", "40", "Quiz", "CLO1"].map((h) => ({ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: h }] }] })) },
          ],
        },
      ],
    };
    expect(findPurposeTables(def, doc)[0]!.records).toEqual([{ assessment: "Quiz", weight: "40", clos: "CLO1", timing: "W5" }]);
  });
});

describe("checkDocument", () => {
  const def = starter("assessment_plan");
  const base = buildSkeleton("Plan", def);

  it("passes a complete, consistent assessment plan", () => {
    const doc = withRows(base, [
      ["Quiz", "20%", "CLO1", "W4"],
      ["Project", "30", "CLO2", "W10"],
      ["Final exam", "50", "CLO1, CLO2", "W15"],
    ]);
    expect(checkDocument(def, doc, { rules, courseClos: ["CLO1", "CLO2"] })).toEqual([]);
  });

  it("reports totals, invalid weights, unassessed and unknown CLOs", () => {
    const doc = withRows(base, [
      ["Quiz", "20", "CLO1, CLO9", ""],
      ["Project", "lots", "", ""],
    ]);
    const codes = checkDocument(def, doc, { rules, courseClos: ["CLO1", "CLO2"] }).map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["ASSESSMENT_WEIGHT_INVALID", "ASSESSMENT_TOTAL", "ASSESSMENT_NO_CLO", "CLO_UNASSESSED", "CLO_UNKNOWN"]));
  });

  it("reports missing sections and tables", () => {
    const doc: PmNode = { type: "doc", content: [{ type: "heading", content: [{ type: "text", text: "Course details" }] }] };
    const codes = checkDocument(def, doc, { rules, courseClos: null }).map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["TEMPLATE_SECTION_MISSING", "TEMPLATE_TABLE_MISSING", "DOCUMENT_NO_COURSE"]));
  });

  it("validates CLO tables and weekly coverage", () => {
    const cloDef = starter("outcome_analysis");
    const cloDoc = buildSkeleton("CLOs", cloDef, { clos: [{ code: "CLO1", statement: "Understand recursion", level: null }] });
    expect(checkDocument(cloDef, cloDoc, { rules, courseClos: ["CLO1"] }).map((f) => f.code)).toContain("OUTCOME_UNMEASURABLE_VERB");

    const weekDef = starter("lesson_plan");
    const weekDoc = withRows(buildSkeleton("Weeks", weekDef), [["1", "Intro", "CLO1", "Lecture", ""]]);
    const codes = checkDocument(weekDef, weekDoc, { rules, courseClos: ["CLO1", "CLO2"] }).map((f) => f.code);
    expect(codes).toEqual(["CLO_NOT_SCHEDULED"]);
  });
});
