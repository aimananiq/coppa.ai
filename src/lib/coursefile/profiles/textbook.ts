import type { StandardProfile } from "../types";

export const textbookProfile: StandardProfile = {
  docType: "textbook",
  title: "Course Textbook",
  sections: [
    {
      id: "metadata",
      required: true,
      type: "table",
      columns: ["Field", "Value"],
      minFields: ["programme", "creditValue", "totalChapters", "targetAudience"],
      prompt:
        "Extract programme name, credit value, total number of chapters, and target audience into a key-value table.",
    },
    {
      id: "overview",
      required: true,
      type: "prose",
      minFields: ["overviewText"],
      prompt:
        "Write a book overview paragraph describing the purpose of the textbook, its structure, intended learning progression, and how it supports the programme CLOs.",
    },
    {
      id: "chapters",
      required: true,
      type: "list",
      minFields: ["ch1_title", "ch14_title"],
      prompt:
        "Create 14 chapters. For each chapter provide: title, CLO(s) addressed, at least 3 specific learning objectives, key topics covered, a chapter summary paragraph, and recommended references from academic sources. Learning objectives must be specific and measurable. References must be real academic sources — do not fabricate titles, authors, or DOIs.",
    },
  ],
  dataDependencies: {
    required: ["course", "clos"],
    optional: ["topics", "references"],
    askUser: [],
  },
  validation: {
    structural: [
      {
        id: "all_14_chapters",
        check: "All 14 chapters present",
        rule: (d) => Boolean(d["ch1_title"] && d["ch14_title"]),
      },
      {
        id: "chapters_have_objectives",
        check: "Chapters have learning objectives",
        rule: (d) => Boolean(d["ch1_obj1"] || d["ch1_objectives"]),
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
    ],
    quality: [
      {
        id: "three_plus_objectives",
        check: "Each chapter has 3 or more specific learning objectives",
        criteria:
          "Each of the 14 chapters must list at least 3 learning objectives using measurable action verbs. Objectives must be specific to the chapter topic, not generic.",
      },
      {
        id: "real_references",
        check: "References are from real academic sources",
        criteria:
          "Chapter references must be real academic publications. Do not fabricate titles, authors, journal names, or DOIs. If references are unavailable, mark [TO VERIFY] rather than inventing them.",
      },
      {
        id: "programme_name_correct",
        check: "Programme name matches course context",
        criteria:
          "The programme name in the metadata section must match the programme name from the course context. Do not substitute a generic or placeholder name.",
      },
    ],
  },
  generationPasses: [
    {
      pass: 1,
      sections: ["metadata", "overview", "chapters"],
      contextFromPrevious: false,
    },
    {
      pass: 2,
      sections: ["chapters"],
      contextFromPrevious: true,
    },
  ],
};
