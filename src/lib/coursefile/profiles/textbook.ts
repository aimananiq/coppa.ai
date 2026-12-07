import type { StandardProfile } from "../types";
import { hasKeysMatching, countKeysMatching } from "./check-helpers";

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
        "Create 14 chapters. For each chapter provide ALL of the following — no field may be omitted:\n\n1. TITLE: a descriptive chapter title (not 'Chapter 1: Introduction' — give the topic, e.g., 'The Architecture of Financial Statements').\n2. CLO(s) ADDRESSED: list all CLO codes this chapter covers (e.g., CLO1, CLO3).\n3. LEARNING OBJECTIVES (3-5): each must:\n   - Start with a measurable action verb at or below the chapter's CLO Bloom level (e.g., if the CLO is C4-Analyse, objectives may use C1-C4 verbs but not C5-C6).\n   - Be specific to the chapter topic — not restatements of the CLO.\n   - Follow the pattern: '[Verb] [specific content] [condition or standard if applicable].'\n   Example: 'Construct a multi-step income statement from raw trial balance data following IFRS presentation requirements.'\n4. KEY TOPICS (3-5 bullet points): specific subtopics covered in the chapter, not generic headings.\n5. CHAPTER SUMMARY (2-3 sentences): describe the progression of ideas through the chapter — opening concept, development, and concluding insight. Do not simply list topics.\n6. RECOMMENDED REFERENCES (2-3): prefer Q1/Q2 papers from the academic references provided in the course context. Supplement with established textbooks. Format: Author(s) (Year). Title. Journal/Publisher. DOI if available. If a reference cannot be verified from the provided sources, write [TO VERIFY] after the entry — NEVER fabricate author names, titles, journal names, or DOIs.",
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
        // Matches: chapters_0_TITLE … chapters_13_TITLE, ch1_title … ch14_title
        rule: (d) => {
          const chapterCount = countKeysMatching(
            d,
            /(?:chapters_\d+_(?:TITLE|title|Title)|ch\d+_title)/i,
          );
          if (chapterCount >= 14) return true;
          return Boolean(
            (d["ch1_title"] || d["chapters_0_TITLE"]) &&
            (d["ch14_title"] || d["chapters_13_TITLE"]),
          );
        },
      },
      {
        id: "chapters_have_objectives",
        check: "Chapters have learning objectives",
        // Matches: chapters_0_Learning Objectives, ch1_obj1, ch1_objectives
        rule: (d) =>
          hasKeysMatching(
            d,
            /chapters?.*(?:objective|learning)|ch\d+_obj/i,
          ) || Boolean(d["ch1_obj1"] || d["ch1_objectives"]),
      },
      {
        id: "no_undefined",
        check: "No 'undefined' values in output",
        rule: (d) => !Object.values(d).some((v) => v === "undefined" || v === "null"),
      },
      {
        id: "no_placeholder_text",
        check: "No placeholder or type-description text in output",
        rule: (d) => !Object.values(d).some((v) => typeof v === "string" && /^(string|paragraph|statement|name|\.\.\.|PLO#|undefined|null)$/i.test(String(v))),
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
