import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { chooseModel } from "@/lib/ai/models";
import { audit } from "@/lib/audit/log";
import { generateFile } from "@/lib/document-generation/service.server";
import type { GeneratedFileCard } from "@/lib/document-generation/schema";
import { log } from "@/lib/log";
import { academicContextSchema } from "@/lib/projects/context";
import { enqueueGeneration } from "@/lib/queue/queues";
import type { Role } from "@/lib/rbac/roles";
import type { Database } from "@/lib/supabase/database.types";
import { blueprintSchema, textbookSettingsSchema, type Blueprint } from "./blueprint";
import { compileBook, verifyCompilation } from "./compile";
import type { ChapterRow, SectionRow } from "./store";

export interface BookAuth {
  supabase: SupabaseClient<Database>;
  institutionId: string;
  institutionName: string;
  userId: string;
  userName: string | null;
  role: Role;
}

export type ActionOutcome<T = object> = ({ ok: true } & T) | { ok: false; status: number; code: string; message: string };
const fail = (status: number, code: string, message: string): { ok: false; status: number; code: string; message: string } => ({ ok: false, status, code, message });

const BOOK_COLUMNS = "id, institution_id, project_id, title, status, control, model, settings, blueprint, style_guide, glossary, status_detail, tokens_used, run_lease_until, created_at, updated_at, completed_at";

/** A run is active only while its lease is valid (a crashed worker's stale "generating" status does not block users). */
function isRunning(book: { status: string; run_lease_until: string | null }): boolean {
  return book.status === "generating" && Boolean(book.run_lease_until) && new Date(book.run_lease_until!) > new Date();
}

const MAX_RUNNING_PER_USER = 2;

async function ownBook(a: BookAuth, id: string) {
  const { data } = await a.supabase.from("textbooks").select(BOOK_COLUMNS).eq("id", id).eq("institution_id", a.institutionId).maybeSingle();
  return data;
}

// -------------------------------------------------------------------------------------------------------------
export async function createTextbook(
  a: BookAuth,
  projectId: string,
  opts: { title?: string; modelKey?: string | null; depth?: "concise" | "standard" | "in-depth"; level?: string; language?: "en" | "ms" },
): Promise<ActionOutcome<{ id: string; title: string; model: string }>> {
  const { data: project } = await a.supabase.from("academic_projects").select("id, title, context").eq("id", projectId).eq("institution_id", a.institutionId).maybeSingle();
  if (!project) return fail(404, "project_not_found", "Academic project not found.");
  const ctx = academicContextSchema.safeParse(project.context);
  const c = ctx.success ? ctx.data : {};
  if (!c.course?.name && !c.topics?.length && !c.clos?.length) {
    return fail(422, "no_context", "The project has no course information yet. Analyze the Table 4 with Hermes Table 4 first so the textbook can be planned from it.");
  }
  const config = await loadAiConfig(a.supabase, a.institutionId);
  const models = modelsForRole(config, a.role);
  const model = chooseModel(models, opts.modelKey, config.defaultModel);
  if (!model) return fail(503, "ai_unavailable", config.problem ?? "AI provider is not configured. An owner or admin can add an API key in Settings → AI.");
  const settings = textbookSettingsSchema.parse({ depth: opts.depth, level: opts.level, language: opts.language, deliveryMode: c.course?.deliveryMode ?? undefined });
  const title = (opts.title?.trim() || `${[c.course?.code, c.course?.name].filter(Boolean).join(" ") || project.title} — Textbook`).slice(0, 200);
  const id = randomUUID();
  const { error } = await a.supabase.from("textbooks").insert({ id, institution_id: a.institutionId, project_id: project.id, created_by: a.userId, title, model, settings: settings as never });
  if (error) return error.code === "54000" ? fail(409, "quota", error.message) : fail(500, "create_failed", "Could not create the textbook.");
  await audit({ institutionId: a.institutionId, actorId: a.userId, action: "textbook.create", entityType: "textbook", entityId: id, details: { model, depth: settings.depth } });
  try {
    await enqueueGeneration({ textbookId: id, institutionId: a.institutionId, action: "plan" });
  } catch (err) {
    log.error("textbook.enqueue_plan_failed", { err });
    return fail(503, "queue_unavailable", "The textbook was created but planning could not start. Check that the worker and Redis are running, then open the Studio and plan again.");
  }
  return { ok: true, id, title, model };
}

export async function startGeneration(a: BookAuth, textbookId: string, chapterId?: string): Promise<ActionOutcome<{ started: true }>> {
  const book = await ownBook(a, textbookId);
  if (!book) return fail(404, "not_found", "Textbook not found.");
  if (book.status === "planning") return fail(409, "planning", "The textbook is still being planned.");
  if (!book.blueprint) return fail(409, "not_planned", "Planning failed for this textbook. Create it again from the project.");
  if (isRunning(book)) return fail(409, "running", "Generation is already running.");
  const { count: running } = await a.supabase.from("textbooks").select("id", { count: "exact", head: true }).eq("status", "generating").gt("run_lease_until", new Date().toISOString());
  if ((running ?? 0) >= MAX_RUNNING_PER_USER) return fail(429, "too_many_running", `You already have ${MAX_RUNNING_PER_USER} textbooks generating. Wait for one to finish or pause it.`);
  if (chapterId) {
    const { data: ch } = await a.supabase.from("textbook_chapters").select("id").eq("id", chapterId).eq("textbook_id", book.id).maybeSingle();
    if (!ch) return fail(404, "chapter_not_found", "Chapter not found.");
  }
  const { error } = await a.supabase.from("textbooks").update({ control: "run" }).eq("id", book.id);
  if (error) return fail(500, "update_failed", "Could not start generation.");
  try {
    await enqueueGeneration({ textbookId: book.id, institutionId: a.institutionId, action: "generate", chapterId });
  } catch (err) {
    log.error("textbook.enqueue_failed", { err });
    return fail(503, "queue_unavailable", "Generation could not be started. Check that the worker and Redis are running.");
  }
  await audit({ institutionId: a.institutionId, actorId: a.userId, action: "textbook.generate", entityType: "textbook", entityId: book.id, details: { chapterId: chapterId ?? null } });
  return { ok: true, started: true };
}

export async function controlTextbook(a: BookAuth, textbookId: string, action: "pause" | "cancel"): Promise<ActionOutcome<{ requested: string }>> {
  const book = await ownBook(a, textbookId);
  if (!book) return fail(404, "not_found", "Textbook not found.");
  if (!isRunning(book)) return fail(409, "not_running", "Nothing is running right now.");
  const { error } = await a.supabase.from("textbooks").update({ control: action }).eq("id", book.id);
  if (error) return fail(500, "update_failed", "Could not send the request.");
  return { ok: true, requested: action };
}

export async function deleteTextbook(a: BookAuth, textbookId: string): Promise<ActionOutcome> {
  const book = await ownBook(a, textbookId);
  if (!book) return fail(404, "not_found", "Textbook not found.");
  if (isRunning(book)) return fail(409, "running", "Cancel the running generation first.");
  const { error } = await a.supabase.from("textbooks").delete().eq("id", book.id);
  if (error) return error.code === "55006" ? fail(409, "running", "Cancel the running generation first.") : fail(500, "delete_failed", "Could not delete the textbook.");
  await audit({ institutionId: a.institutionId, actorId: a.userId, action: "textbook.delete", entityType: "textbook", entityId: book.id });
  return { ok: true };
}

export async function editSection(a: BookAuth, textbookId: string, sectionId: string, content: string): Promise<ActionOutcome> {
  const book = await ownBook(a, textbookId);
  if (!book) return fail(404, "not_found", "Textbook not found.");
  if (isRunning(book)) return fail(409, "running", "Pause or wait for generation before editing.");
  if (content.trim().length < 20 || content.length > 120_000) return fail(400, "invalid", "The section text must be 20–120,000 characters.");
  const { data, error } = await a.supabase
    .from("textbook_sections")
    .update({ content, word_count: content.trim().split(/\s+/).length })
    .eq("id", sectionId)
    .eq("textbook_id", book.id)
    .in("status", ["completed", "failed"])
    .select("id");
  if (error || !data?.length) return fail(404, "not_found", "Only generated sections can be edited.");
  return { ok: true };
}

/** Reset sections to pending and start a chapter run. `instruction` is applied to the regenerated section(s). */
export async function regenerate(a: BookAuth, textbookId: string, target: { sectionId?: string; chapterId?: string }, instruction?: string): Promise<ActionOutcome<{ started: true }>> {
  const book = await ownBook(a, textbookId);
  if (!book) return fail(404, "not_found", "Textbook not found.");
  if (isRunning(book)) return fail(409, "running", "Pause or wait for generation before regenerating.");
  let chapterId = target.chapterId;
  let query = a.supabase.from("textbook_sections").update({ status: "pending", content: null, word_count: 0, attempts: 0, continuations: 0, finish_reason: null, error: null, instruction: instruction?.trim().slice(0, 1000) || null }).eq("textbook_id", book.id);
  if (target.sectionId) {
    const { data: s } = await a.supabase.from("textbook_sections").select("chapter_id").eq("id", target.sectionId).eq("textbook_id", book.id).maybeSingle();
    if (!s) return fail(404, "not_found", "Section not found.");
    chapterId = s.chapter_id;
    query = query.eq("id", target.sectionId);
  } else if (chapterId) query = query.eq("chapter_id", chapterId);
  else return fail(400, "invalid", "Choose a chapter or a section.");
  const { error } = await query;
  if (error) return fail(500, "update_failed", "Could not reset the section for regeneration.");
  return startGeneration(a, textbookId, chapterId);
}

// -------------------------------------------------------------------------------------------------------------
export interface BookStatus {
  id: string;
  projectId: string;
  title: string;
  status: string;
  control: string;
  model: string;
  statusDetail: string | null;
  tokensUsed: number;
  blueprint: { audience: string; qualificationLevel: string; writingStyle: string } | null;
  chapters: Array<{
    id: string;
    position: number;
    title: string;
    status: string;
    summary: string | null;
    wordCount: number;
    error: string | null;
    sections: Array<{ id: string; position: number; heading: string; status: string; wordCount: number; attempts: number; continuations: number; error: string | null }>;
  }>;
  progress: { sectionsDone: number; sectionsTotal: number; chaptersDone: number; chaptersTotal: number; words: number };
}

export async function bookStatus(a: BookAuth, textbookId: string): Promise<BookStatus | null> {
  const book = await ownBook(a, textbookId);
  if (!book) return null;
  const [{ data: chapters }, { data: sections }] = await Promise.all([
    a.supabase.from("textbook_chapters").select("id, position, title, status, summary, word_count, error").eq("textbook_id", book.id).order("position"),
    a.supabase.from("textbook_sections").select("id, chapter_id, position, heading, status, word_count, attempts, continuations, error").eq("textbook_id", book.id).order("position"),
  ]);
  const secs = sections ?? [];
  const bp = blueprintSchema.safeParse(book.blueprint);
  return {
    id: book.id,
    projectId: book.project_id,
    title: book.title,
    status: book.status,
    control: book.control,
    model: book.model,
    statusDetail: book.status_detail,
    tokensUsed: Number(book.tokens_used),
    blueprint: bp.success ? { audience: bp.data.audience, qualificationLevel: bp.data.qualificationLevel, writingStyle: bp.data.writingStyle } : null,
    chapters: (chapters ?? []).map((c) => ({
      id: c.id,
      position: c.position,
      title: c.title,
      status: c.status,
      summary: c.summary,
      wordCount: c.word_count,
      error: c.error,
      sections: secs.filter((s) => s.chapter_id === c.id).map((s) => ({ id: s.id, position: s.position, heading: s.heading, status: s.status, wordCount: s.word_count, attempts: s.attempts, continuations: s.continuations, error: s.error })),
    })),
    progress: {
      sectionsDone: secs.filter((s) => s.status === "completed").length,
      sectionsTotal: secs.length,
      chaptersDone: (chapters ?? []).filter((c) => c.status === "completed").length,
      chaptersTotal: (chapters ?? []).length,
      words: secs.reduce((n, s) => n + s.word_count, 0),
    },
  };
}

export async function latestTextbookId(a: BookAuth, projectId: string): Promise<string | null> {
  const { data } = await a.supabase.from("textbooks").select("id").eq("project_id", projectId).eq("institution_id", a.institutionId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data?.id ?? null;
}

// -------------------------------------------------------------------------------------------------------------
export async function compileTextbook(
  a: BookAuth,
  textbookId: string,
  opts: { format: "pdf" | "docx"; chapterId?: string; chapterNumber?: number },
): Promise<ActionOutcome<{ file: GeneratedFileCard; complete: boolean; included: number[]; missing: Array<{ position: number; title: string; reason: string }> }>> {
  const book = await ownBook(a, textbookId);
  if (!book) return fail(404, "not_found", "Textbook not found.");
  const bp = blueprintSchema.safeParse(book.blueprint);
  if (!bp.success) return fail(409, "not_planned", "The textbook has not been planned.");
  // Bound the work before loading any text: the compile runs in the web process (TB-3).
  const { data: sizes } = await a.supabase.from("textbook_sections").select("word_count").eq("textbook_id", book.id);
  if ((sizes ?? []).reduce((n, s) => n + s.word_count, 0) > 450_000) return fail(413, "too_large", "This textbook is too large to compile in one file. Export chapters individually.");
  const [{ data: chapters }, { data: sections }, { data: project }] = await Promise.all([
    a.supabase.from("textbook_chapters").select("*").eq("textbook_id", book.id).order("position"),
    a.supabase.from("textbook_sections").select("*").eq("textbook_id", book.id).order("position"),
    a.supabase.from("academic_projects").select("context").eq("id", book.project_id).maybeSingle(),
  ]);
  const chapterRows = (chapters ?? []) as unknown as ChapterRow[];
  let chapterId = opts.chapterId;
  if (!chapterId && opts.chapterNumber) chapterId = chapterRows.find((c) => c.position === opts.chapterNumber)?.id;
  if ((opts.chapterId || opts.chapterNumber) && !chapterId) return fail(404, "chapter_not_found", "Chapter not found.");
  const ctx = academicContextSchema.safeParse(project?.context ?? {});
  const compiled = compileBook({
    title: book.title,
    blueprint: bp.data as Blueprint,
    chapters: chapterRows,
    sections: (sections ?? []) as unknown as SectionRow[],
    glossary: (Array.isArray(book.glossary) ? book.glossary : []) as Array<{ term: string; definition?: string }>,
    clos: ctx.success ? ctx.data.clos?.map((c) => ({ code: c.code, statement: c.statement })) : undefined,
    chapterId,
  });
  if (compiled.includedChapters.length === 0) return fail(409, "nothing_to_compile", "No completed chapter is available yet. Generate at least one chapter first.");
  const included = chapterRows.filter((c) => compiled.includedChapters.includes(c.position)).map((c) => ({ position: c.position, title: c.title }));
  const problems = verifyCompilation(compiled.blocks, included);
  if (problems.length > 0) return fail(500, "compile_verification_failed", `The compiled book failed verification: ${problems.join(" ")}`);

  const chapterTitle = chapterId ? chapterRows.find((c) => c.id === chapterId) : null;
  const result = await generateFile(
    {
      format: opts.format,
      title: chapterTitle ? `${book.title} — Chapter ${chapterTitle.position}` : book.title,
      subtitle: compiled.subtitle,
      documentType: "Textbook",
      language: textbookSettingsSchema.parse(book.settings ?? {}).language,
      orientation: "portrait",
      includeTableOfContents: !chapterId,
      blocks: compiled.blocks,
    },
    { supabase: a.supabase, institutionId: a.institutionId, institutionName: a.institutionName, userId: a.userId, userName: a.userName, conversationId: null, agentId: "jebat", source: "agent", status: compiled.status, large: true },
  );
  if (!result.ok) return fail(422, "generation_failed", [result.error, ...(result.problems ?? [])].join(" "));
  return { ok: true, file: result.file, complete: compiled.complete, included: compiled.includedChapters, missing: compiled.missingChapters };
}
