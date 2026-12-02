import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { ModuleCondition } from "@/lib/agents/skills/loader.server";
import { academicContextSchema, summariseContext } from "./context";
import { renderProjectBlock } from "./prompt";

export interface ProjectState {
  id: string;
  title: string;
  conditions: ModuleCondition[];
  /** Text injected into the system prompt for every turn of a project conversation. */
  block: string;
}

const NO_PROJECT_BLOCK = `ACADEMIC PROJECT: none selected.
- For general academic questions, answer directly.
- If the user wants to develop course materials (improve a Table 4, textbook, lesson plan, outline, assessment, JSU, CLO–PLO analysis, teaching activities, CQI) give the Table 4 welcome message from your skill, and point them to the Project panel to create a project and upload their Table 4.`;

export function noProjectState(): { block: string; conditions: ModuleCondition[] } {
  return { block: NO_PROJECT_BLOCK, conditions: [] };
}

/** Load a project (through the caller's RLS) and describe its state for the model. */
export async function loadProjectState(supabase: SupabaseClient<Database>, institutionId: string, projectId: string): Promise<ProjectState | null> {
  const { data: project } = await supabase
    .from("academic_projects")
    .select("id, title, context, context_version, canonical_table4_id")
    .eq("id", projectId)
    .eq("institution_id", institutionId)
    .maybeSingle();
  if (!project) return null;
  const { data: docs } = await supabase
    .from("project_documents")
    .select("id, file_name, category, approval_status, version, status, status_detail, extract_stats")
    .eq("project_id", project.id)
    .order("created_at");
  const list = docs ?? [];
  const table4 = list.find((d) => d.id === project.canonical_table4_id) ?? list.find((d) => d.category === "table4" && (d.status === "ready" || d.status === "limited"));
    const conditions: ModuleCondition[] = [];
  if (list.length > 0) conditions.push("has_documents");
  if (table4 && (table4.status === "ready" || table4.status === "limited")) conditions.push("has_table4");
  const ctx = academicContextSchema.safeParse(project.context);
  const summary = ctx.success ? summariseContext(ctx.data) : "";
  const toPrompt = (d: (typeof list)[number]) => ({ id: d.id, fileName: d.file_name, category: d.category, approvalStatus: d.approval_status, version: d.version, status: d.status });
  const block = renderProjectBlock({
    title: project.title,
    contextVersion: project.context_version,
    table4: table4 ? toPrompt(table4) : null,
    docs: list.map(toPrompt),
    contextSummary: summary,
    processing: list.some((d) => d.status === "queued" || d.status === "processing"),
  });
  return { id: project.id, title: project.title, conditions, block };
}
