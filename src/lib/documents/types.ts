import type { AgentId } from "@/lib/agents/registry";

export interface DocumentTypeDefinition {
  id: string;
  label: string;
  agent: AgentId;
}

/** Document types the platform supports. Field-level templates are versioned in the `templates` table. */
export const DOCUMENT_TYPES: readonly DocumentTypeDefinition[] = [
  { id: "table4", label: "Table 4 — Course Information", agent: "jebat" },
  { id: "lesson_plan", label: "Lesson Plan", agent: "kasturi" },
  { id: "course_outline", label: "Course Outline", agent: "kasturi" },
  { id: "outcome_analysis", label: "CLO / PLO Analysis", agent: "lekir" },
  { id: "assessment_plan", label: "Course Assessment Plan", agent: "bendahara" },
  { id: "tla_plan", label: "Teaching & Learning Activities", agent: "lekiu" },
  { id: "qa_review", label: "QA Review / CQI Report", agent: "tuah" },
];

export function documentTypeLabel(id: string): string {
  return DOCUMENT_TYPES.find((d) => d.id === id)?.label ?? id;
}

export function emptyDocumentContent(title: string) {
  return {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: title }] },
      { type: "paragraph" },
    ],
  };
}
