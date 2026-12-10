import "server-only";
import type { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { bookStatus, compileTextbook, controlTextbook, createTextbook, latestTextbookId, regenerate, startGeneration, type BookAuth } from "@/lib/generation/actions.server";
import type { ToolContext, ToolOutcome } from "./registry.server";
import type { TOOL_INPUTS, ToolName } from "./schemas";

const json = (v: unknown) => JSON.stringify(v, null, 1).slice(0, 20_000);
const NO_PROJECT = "No academic project is selected. Ask the user to create or select a project in the Hermes Table 4 workspace and upload their Table 4 first.";

/** Textbook tools: thin wrappers over the same actions the Studio API uses (user-scoped, RLS enforced). */
export async function textbookTool(name: ToolName, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  if (!ctx.projectId) return { content: NO_PROJECT, isError: true, summary: "No project selected" };
  const a: BookAuth = { supabase: ctx.supabase, institutionId: ctx.institutionId, institutionName: ctx.institutionName, userId: ctx.userId, userName: ctx.userName, role: ctx.role };
  const err = (message: string, summary: string): ToolOutcome => ({ content: message, isError: true, summary });
  // Spend-bearing tools are rate-limited like the UI (an injected instruction in a document cannot drain the allowance).
  if (name === "start_textbook" || name === "generate_textbook" || name === "regenerate_textbook_part") {
    const limited = await rateLimit("bookGenerate", ctx.userId);
    if (!limited.ok) return err("Too many textbook actions in the last hour. Try again later.", "Textbook action rate limit reached");
  }

  if (name === "start_textbook") {
    const i = input as z.infer<(typeof TOOL_INPUTS)["start_textbook"]>;
    const r = await createTextbook(a, ctx.projectId, { ...i, modelKey: ctx.modelKey });
    if (!r.ok) return err(r.message, `Could not start the textbook: ${r.message}`);
    return {
      content: json({ ok: true, textbookId: r.id, title: r.title, model: r.model, note: "Planning runs in the background. Tell the user to open the Textbook Studio (link in the Project panel) and then call generate_textbook once the plan is ready (textbook_status shows status 'planned')." }),
      summary: `Started textbook “${r.title}” (planning in the background)`,
    };
  }
  const id = await latestTextbookId(a, ctx.projectId);
  if (!id) return err("This project has no textbook yet. Use start_textbook first.", "No textbook in this project");

  if (name === "textbook_status") {
    const s = await bookStatus(a, id);
    if (!s) return err("Textbook not found.", "Textbook not found");
    return {
      content: json({ ...s, chapters: s.chapters.map((c) => ({ chapter: c.position, title: c.title, status: c.status, sections: `${c.sections.filter((x) => x.status === "completed").length}/${c.sections.length}`, words: c.wordCount, error: c.error })) }),
      summary: `Textbook “${s.title}”: ${s.status}, ${s.progress.sectionsDone}/${s.progress.sectionsTotal} sections`,
    };
  }
  const chapterIdOf = async (n: number) => {
    const s = await bookStatus(a, id);
    return s?.chapters.find((c) => c.position === n) ?? null;
  };

  if (name === "generate_textbook") {
    const i = input as z.infer<(typeof TOOL_INPUTS)["generate_textbook"]>;
    let chapterId: string | undefined;
    if (i.chapterNumber) {
      const ch = await chapterIdOf(i.chapterNumber);
      if (!ch) return err(`There is no chapter ${i.chapterNumber} in the textbook plan.`, `Chapter ${i.chapterNumber} not found`);
      chapterId = ch.id;
    }
    const r = await startGeneration(a, id, chapterId);
    if (!r.ok) return err(r.message, r.message);
    return { content: json({ ok: true, note: "Generation started in the background. Do not claim it is finished; check textbook_status later." }), summary: i.chapterNumber ? `Started generating chapter ${i.chapterNumber}` : "Started generating the textbook" };
  }
  if (name === "control_textbook") {
    const i = input as z.infer<(typeof TOOL_INPUTS)["control_textbook"]>;
    const r = await controlTextbook(a, id, i.action);
    if (!r.ok) return err(r.message, r.message);
    return { content: json({ ok: true, requested: i.action }), summary: `Requested ${i.action}` };
  }
  if (name === "regenerate_textbook_part") {
    const i = input as z.infer<(typeof TOOL_INPUTS)["regenerate_textbook_part"]>;
    const ch = await chapterIdOf(i.chapterNumber);
    if (!ch) return err(`There is no chapter ${i.chapterNumber}.`, `Chapter ${i.chapterNumber} not found`);
    const section = i.sectionNumber ? ch.sections.find((s) => s.position === i.sectionNumber) : null;
    if (i.sectionNumber && !section) return err(`Chapter ${i.chapterNumber} has no section ${i.sectionNumber}.`, "Section not found");
    const r = await regenerate(a, id, section ? { sectionId: section.id } : { chapterId: ch.id }, i.instruction);
    if (!r.ok) return err(r.message, r.message);
    return { content: json({ ok: true, note: "Regeneration started in the background." }), summary: `Regenerating chapter ${i.chapterNumber}${section ? ` section ${i.sectionNumber}` : ""}` };
  }
  // export_textbook
  const i = input as z.infer<(typeof TOOL_INPUTS)["export_textbook"]>;
  const r = await compileTextbook(a, id, { format: i.format, chapterNumber: i.chapterNumber });
  if (!r.ok) return err(r.message, r.message);
  return {
    content: json({ ok: true, fileName: r.file.fileName, pages: r.file.pageCount, complete: r.complete, includedChapters: r.included, missingChapters: r.missing, note: r.complete ? "Complete edition." : "This is an INCOMPLETE edition or a single chapter; say so to the user." }),
    file: r.file,
    summary: `Compiled ${r.file.fileName}${r.complete ? "" : " (incomplete edition)"}`,
  };
}
