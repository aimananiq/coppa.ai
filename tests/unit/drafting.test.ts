import { describe, expect, it } from "vitest";
import { formatCourseContext } from "@/lib/agents/course-context";
import { draftSchema, draftToTiptap } from "@/lib/drafting/schema";
import { buildDraftPrompt } from "@/lib/drafting/prompt";
import { tiptapToBlocks } from "@/lib/export/model";
import { checkDocument } from "@/lib/templates/checks";
import { STARTER_TEMPLATES } from "@/lib/templates/schema";
import { BASELINE_RULESET } from "@/lib/academic/ruleset";

const assessment = STARTER_TEMPLATES.find((t) => t.docType === "assessment_plan")!.definition;

describe("formatCourseContext", () => {
  it("lists only stored facts, marking unmapped CLOs", () => {
    const text = formatCourseContext({
      code: "BIT2023",
      name: "Data Structures",
      credits: null,
      programme: { code: "BIT", name: "Bachelor of IT" },
      clos: [
        { code: "CLO1", statement: "Analyse trees", level: "C4", plos: ["PLO1"] },
        { code: "CLO2", statement: "Design graphs", level: null, plos: [] },
      ],
      plos: [{ code: "PLO1", statement: "Apply computing knowledge" }],
    });
    expect(text).toContain("Credits: not recorded");
    expect(text).toContain("- CLO1 (C4): Analyse trees → maps to PLO1");
    expect(text).toContain("- CLO2: Design graphs → not mapped");
    expect(text).toContain("- PLO1: Apply computing knowledge");
    expect(text).toContain("Attainment results: none imported.");
    expect(formatCourseContext({ code: "X", name: "Y", credits: 3, programme: null, clos: [], plos: [], attainmentSummary: "CLO1 70%" })).toContain(
      "Latest attainment results:\nCLO1 70%",
    );
  });
});

describe("buildDraftPrompt", () => {
  it("pins template headings and exact column labels, and forbids invention", () => {
    const prompt = buildDraftPrompt({ title: "Plan", docTypeLabel: "Course Assessment Plan", template: assessment, currentText: "", instructions: "Two quizzes" });
    expect(prompt).toContain('"Assessment plan"');
    expect(prompt).toContain('"Assessment", "Weight (%)", "CLOs assessed", "Week / timing"');
    expect(prompt).toContain("Do not invent");
    expect(prompt).toContain("AUTHOR'S INSTRUCTIONS:\nTwo quizzes");
    expect(prompt).toContain("(empty)");
  });
});

describe("draftToTiptap", () => {
  const draft = draftSchema.parse({
    sections: [
      { heading: "Course details", paragraphs: ["BIT2023 Data Structures"], bullets: [], table: null },
      {
        heading: "Assessment plan",
        paragraphs: [],
        bullets: ["Weights follow the active ruleset"],
        table: {
          header: ["Assessment", "Weight (%)", "CLOs assessed", "Week / timing"],
          rows: [["Quiz", "40", "CLO1"], ["Final", "60", "CLO1, CLO2", "W15", "extra"]],
        },
      },
      { heading: "Notes", paragraphs: [], bullets: [], table: null },
    ],
    toVerify: ["Final exam minimum weight per faculty policy"],
  });

  it("produces headings, lists, width-normalised tables and a To verify section", () => {
    const blocks = tiptapToBlocks(draftToTiptap("Plan", draft));
    expect(blocks[0]).toEqual({ type: "heading", level: 1, text: "Plan" });
    const table = blocks.find((b) => b.type === "table");
    expect(table).toEqual({
      type: "table",
      header: ["Assessment", "Weight (%)", "CLOs assessed", "Week / timing"],
      rows: [["Quiz", "40", "CLO1", ""], ["Final", "60", "CLO1, CLO2", "W15"]],
    });
    expect(blocks.at(-1)).toEqual({ type: "bulletList", items: ["[TO VERIFY] Final exam minimum weight per faculty policy"] });
  });

  it("a template-shaped draft passes the template's own document checks", () => {
    const findings = checkDocument(assessment, draftToTiptap("Plan", draft), { rules: BASELINE_RULESET.rules, courseClos: ["CLO1", "CLO2"] });
    expect(findings).toEqual([]);
  });
});
