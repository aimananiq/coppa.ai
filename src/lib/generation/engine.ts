import type { z } from "zod";
import type { ChatRequest, LlmProvider } from "../ai/types";
import { academicContextSchema, summariseContext } from "../projects/context";
import { singleLine } from "../projects/sanitize";
import { cleanBlueprint, blueprintPrompt, blueprintSchema, blueprintSystem, TARGET_WORDS, textbookSettingsSchema, type Blueprint, type TextbookSettings } from "./blueprint";
import { assessSection, dedupeParagraphs, isAuthFailure, isRetryable, isTruncatedFinish, mergeContinuation, wordCount } from "./completeness";
import { buildContinuity, chapterSummarySystem, continuationPrompt, sectionPrompt, sectionSystem } from "./prompts";
import type { ChapterRow, GenStore, SectionRow, TextbookRow } from "./store";

/**
 * Persistent, resumable long-form generation. Never one giant request: plan → chapter → section, each persisted
 * as a checkpoint. Truncated output is continued from the saved text with a smaller request; a failed section keeps
 * its progress and the book can be resumed. All state lives in the store (database); this module holds none.
 */
export interface GenDeps {
  store: GenStore;
  /** Build a provider for the textbook's model (throws GenError when no key/model is available). */
  provider(book: TextbookRow): Promise<LlmProvider>;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** Institution-wide token cap for a rolling 30 days (checked before every section). */
  institutionTokenCap?: number;
  log?: { info(msg: string, ctx?: object): void; warn(msg: string, ctx?: object): void; error(msg: string, ctx?: object): void };
}

export class GenError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "GenError";
  }
}

const LEASE_MS = 10 * 60_000;
const nowOf = (d: GenDeps) => (d.now ?? (() => new Date()))();
const sleepOf = (d: GenDeps) => d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

function settingsOf(book: TextbookRow): TextbookSettings {
  return textbookSettingsSchema.parse(book.settings ?? {});
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Map provider failures to a user-facing, key-free message. */
export function describeProviderError(err: unknown): GenError {
  if (err instanceof GenError) return err;
  if (isAuthFailure(err)) return new GenError("The AI provider rejected the API key or the model is not allowed. An owner or admin must check Settings → AI.", false);
  const status = (err as { status?: number })?.status;
  if (status === 429) return new GenError("The AI provider is rate-limiting requests.", true);
  if (status !== undefined && status >= 500) return new GenError(`The AI provider had a server error (${status}).`, true);
  if (isRetryable(err)) return new GenError("The AI provider could not be reached or timed out.", true);
  return new GenError(`The AI request failed${status ? ` (${status})` : ""}.`, false);
}

interface Collected {
  text: string;
  stopReason: string | null;
  tokens: number;
}

async function collect(provider: LlmProvider, req: ChatRequest): Promise<Collected> {
  let text = "";
  let stopReason: string | null = null;
  let tokens = 0;
  let refused = false;
  for await (const ev of provider.streamChat(req)) {
    if (ev.type === "text") text += ev.text;
    else if (ev.type === "done") {
      stopReason = ev.stopReason;
      tokens = ev.inputTokens + ev.outputTokens;
    } else if (ev.type === "refusal") refused = true;
  }
  if (refused && !text.trim()) throw new GenError("The AI declined to write this section. Rephrase the brief or choose another model.", false);
  return { text, stopReason, tokens };
}

function extractJson(text: string): unknown {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start < 0 || end <= start) throw new GenError("The model did not return JSON.", true);
  try {
    return JSON.parse(stripped.slice(start, end + 1));
  } catch {
    throw new GenError("The model returned invalid JSON.", true);
  }
}

/** Structured output when supported, otherwise plain text parsed as JSON; both validated with the schema. */
async function generateJson<S extends z.ZodType>(
  provider: LlmProvider,
  opts: { system: string; prompt: string; schema: S; maxTokens: number },
): Promise<{ data: z.infer<S>; tokens: number }> {
  try {
    const r = await provider.generateStructured({ system: opts.system, prompt: opts.prompt, schema: opts.schema as z.ZodType<z.infer<S>> });
    if (r.ok) return { data: r.data, tokens: r.inputTokens + r.outputTokens };
  } catch (err) {
    if (isAuthFailure(err)) throw describeProviderError(err);
    // fall through to the plain-text path (model without structured output support, transient error…)
  }
  const out = await collect(provider, {
    system: `${opts.system}\n\nReturn ONLY a single JSON object (no prose, no code fences).`,
    messages: [{ role: "user", content: opts.prompt }],
    maxTokens: opts.maxTokens,
  });
  if (isTruncatedFinish(out.stopReason)) throw new GenError("The model's JSON answer was cut off.", true);
  const parsed = opts.schema.safeParse(extractJson(out.text));
  if (!parsed.success) throw new GenError(`The model's JSON did not match the expected structure (${parsed.error.issues[0]?.path.join(".") || "root"}).`, true);
  return { data: parsed.data, tokens: out.tokens };
}

async function withRetries<T>(deps: GenDeps, attempts: number, run: () => Promise<T>): Promise<T> {
  let lastError: GenError | null = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await run();
    } catch (err) {
      lastError = describeProviderError(err);
      deps.log?.warn("generation.attempt_failed", { attempt: i, message: lastError.message });
      if (!lastError.retryable || i === attempts) break;
      await sleepOf(deps)(Math.min(1000 * 2 ** i, 8000));
    }
  }
  throw lastError ?? new GenError("Generation failed.");
}

// ---------------------------------------------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------------------------------------------
export async function planTextbook(deps: GenDeps, textbookId: string): Promise<void> {
  const { store } = deps;
  const book = await store.getTextbook(textbookId);
  if (!book || book.status !== "planning") return;
  try {
    const rawContext = await store.loadProjectContext(book.project_id);
    const ctx = academicContextSchema.safeParse(rawContext ?? {});
    const data = ctx.success ? ctx.data : {};
    if (!data.course?.name && !data.topics?.length && !data.clos?.length) {
      throw new GenError("The project has no course information yet. Ask Hermes Table 4 to analyze the Table 4 first so the textbook can be planned from it.", false);
    }
    const settings = settingsOf(book);
    const provider = await deps.provider(book);
    const contextJson = JSON.stringify({ summary: summariseContext(data), course: data.course, programme: data.programme, synopsis: data.synopsis, objectives: data.objectives, clos: data.clos, plos: data.plos, topics: data.topics, teachingMethods: data.teachingMethods })
      .replace(/</g, "\\u003c")
      .slice(0, 24_000);
    const { data: raw, tokens } = await withRetries(deps, 3, () =>
      generateJson(provider, { system: blueprintSystem(settings), prompt: blueprintPrompt({ title: book.title, contextJson, settings }), schema: blueprintSchema, maxTokens: 8000 }),
    );
    const blueprint = cleanBlueprint(raw);
    await store.createStructure(book, blueprint.chapters.map((c) => ({ title: c.title, objectives: c.objectives, clos: c.clos, scope: c.scope, needsCaseStudy: c.needsCaseStudy, sections: c.sections })));
    await store.addTokens(book.id, tokens);
    await store.patchTextbook(book.id, {
      status: "planned",
      blueprint,
      style_guide: `${blueprint.writingStyle} Audience: ${blueprint.audience}.${blueprint.teachingApproach ? ` Approach: ${blueprint.teachingApproach}` : ""}`.slice(0, 3900),
      glossary: blueprint.glossaryTerms.map((term) => ({ term })),
      status_detail: null,
    });
    deps.log?.info("generation.planned", { textbookId, chapters: blueprint.chapters.length });
  } catch (err) {
    const e = describeProviderError(err);
    await store.patchTextbook(book.id, { status: "failed", status_detail: e.message.slice(0, 500) });
    deps.log?.error("generation.plan_failed", { textbookId, message: e.message });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Section generation
// ---------------------------------------------------------------------------------------------------------------
interface RunCtx {
  deps: GenDeps;
  book: TextbookRow;
  blueprint: Blueprint;
  settings: TextbookSettings;
  provider: LlmProvider;
  chapters: ChapterRow[];
  sections: SectionRow[];
}

function minWordsFor(settings: TextbookSettings): number {
  return Math.round(TARGET_WORDS[settings.depth] * 0.4);
}

async function generateSection(rc: RunCtx, chapter: ChapterRow, section: SectionRow): Promise<void> {
  const { deps, book, settings } = rc;
  const { store } = deps;
  const chapterSections = rc.sections.filter((s) => s.chapter_id === chapter.id).sort((a, b) => a.position - b.position);
  const previous = chapterSections.filter((s) => s.position < section.position && s.status === "completed").at(-1);
  const summaries = rc.chapters.filter((c) => c.position < chapter.position && c.status === "completed" && c.summary).map((c) => ({ position: c.position, title: c.title, summary: c.summary! }));
  const glossary = (Array.isArray(book.glossary) ? book.glossary : []).filter((g): g is { term: string; definition?: string } => typeof g?.term === "string");
  const { priorSummaries, glossary: glossaryText } = buildContinuity({ summaries, glossary });
  const bpChapter = rc.blueprint.chapters[chapter.position - 1];
  const system = sectionSystem({ title: book.title, styleGuide: book.style_guide ?? rc.blueprint.writingStyle, audience: rc.blueprint.audience, level: rc.blueprint.qualificationLevel }, settings);
  const prompt = sectionPrompt({
    blueprint: rc.blueprint,
    chapter: { position: chapter.position, title: chapter.title, objectives: strings(chapter.objectives), clos: strings(chapter.clos), needsCaseStudy: Boolean(bpChapter?.needsCaseStudy), scope: bpChapter?.scope ?? "Course content" },
    section: { position: section.position, heading: section.heading, brief: section.brief, instruction: section.instruction },
    totalSections: chapterSections.length,
    sectionHeadings: chapterSections.map((s) => s.heading),
    priorSummaries,
    glossary: glossaryText,
    previousTail: previous?.content ? previous.content.slice(-1200) : "",
    settings,
  });

  let text = section.content ?? "";
  let continuations = section.continuations;
  let finishReason = section.finish_reason;
  let lastProblems: string[] = [];

  for (let attempt = 1; attempt <= settings.maxAttempts; attempt++) {
    await store.patchSection(section.id, { status: "generating", attempts: section.attempts + attempt, error: null });
    await store.renewRun(book.id, new Date(nowOf(deps).getTime() + LEASE_MS));
    try {
      // First request (or retry from scratch when nothing usable was saved yet).
      if (!text.trim()) {
        const first = await collect(rc.provider, { system, messages: [{ role: "user", content: prompt }], maxTokens: settings.sectionMaxTokens });
        await store.addTokens(book.id, first.tokens); // persisted per call: a crash mid-section cannot hide spend
        text = first.text;
        finishReason = first.stopReason;
        if (text.trim()) await store.patchSection(section.id, { content: text, finish_reason: finishReason });
      }
      // Continue from the last verified checkpoint while the text is cut off / unfinished.
      let assessment = assessSection({ text, finishReason, minWords: minWordsFor(settings) });
      let rounds = 0;
      while (!assessment.complete && assessment.needsContinuation && rounds < settings.maxContinuations) {
        rounds += 1;
        const more = await collect(rc.provider, {
          system,
          messages: [
            { role: "user", content: prompt },
            { role: "assistant", content: text.slice(-3000) },
            { role: "user", content: continuationPrompt({ heading: section.heading, tail: text.slice(-1500) }) },
          ],
          maxTokens: settings.continuationMaxTokens,
        });
        await store.addTokens(book.id, more.tokens);
        if (!more.text.trim()) throw new GenError("The model returned nothing when asked to continue.", true);
        text = mergeContinuation(text, more.text);
        finishReason = more.stopReason;
        continuations += 1;
        // Checkpoint after every verified step so a crash resumes from here.
        await store.patchSection(section.id, { content: text, continuations, finish_reason: finishReason });
        assessment = assessSection({ text, finishReason, minWords: minWordsFor(settings) });
      }
      lastProblems = assessment.problems;
      if (assessment.complete) {
        const final = dedupeParagraphs(text);
        await store.patchSection(section.id, { status: "completed", content: final, word_count: wordCount(final), finish_reason: finishReason, continuations, error: null, instruction: null });
        return;
      }
      // Incomplete (too short / still unfinished): keep what we have; if it is simply too short, regenerate from scratch.
      if (!assessment.needsContinuation) text = "";
      throw new GenError(`The section is incomplete: ${assessment.problems.join(" ")}`, true);
    } catch (err) {
      const e = describeProviderError(err);
      deps.log?.warn("generation.section_attempt_failed", { sectionId: section.id, attempt, message: e.message });
      if (!e.retryable || attempt === settings.maxAttempts) {
        await store.patchSection(section.id, { status: "failed", error: e.message.slice(0, 500), continuations, finish_reason: finishReason });
        throw e;
      }
      await sleepOf(deps)(Math.min(1000 * 2 ** attempt, 8000));
    }
  }
  throw new GenError(`The section could not be completed: ${lastProblems.join(" ")}`, false);
}

async function finalizeChapter(rc: RunCtx, chapter: ChapterRow): Promise<void> {
  const { deps } = rc;
  const sections = rc.sections.filter((s) => s.chapter_id === chapter.id).sort((a, b) => a.position - b.position);
  const body = sections.map((s) => `## ${s.heading}\n${s.content ?? ""}`).join("\n\n");
  const words = sections.reduce((n, s) => n + wordCount(s.content ?? ""), 0);
  let summary = "";
  let keyTerms: Array<{ term: string; definition?: string }> = [];
  try {
    const { z } = await import("zod");
    const schema = z.object({ summary: z.string().min(10).max(1200), keyTerms: z.array(z.object({ term: z.string().min(1).max(80), definition: z.string().max(300).optional() })).max(12).default([]) });
    const { data, tokens } = await withRetries(deps, 2, () => generateJson(rc.provider, { system: chapterSummarySystem, prompt: `Chapter ${chapter.position}: ${chapter.title}\n\n${body.slice(0, 14_000)}`, schema, maxTokens: 1200 }));
    summary = singleLine(data.summary);
    keyTerms = data.keyTerms.map((k) => ({ term: singleLine(k.term).slice(0, 80), definition: k.definition ? singleLine(k.definition).slice(0, 300) : undefined })).filter((k) => k.term);
    await deps.store.addTokens(rc.book.id, tokens);
  } catch (err) {
    // Continuity must never block the book: fall back to a deterministic summary.
    deps.log?.warn("generation.summary_fallback", { chapterId: chapter.id, message: describeProviderError(err).message });
    summary = singleLine(sections[0]?.content ?? "").slice(0, 600);
  }
  await deps.store.patchChapter(chapter.id, { status: "completed", summary, key_terms: keyTerms, word_count: words, error: null });
  chapter.status = "completed";
  chapter.summary = summary;
  // Merge key terms into the book-level glossary (deduplicated, bounded).
  const existing = (Array.isArray(rc.book.glossary) ? rc.book.glossary : []) as Array<{ term: string; definition?: string }>;
  const merged = new Map(existing.map((g) => [g.term.toLowerCase(), g]));
  for (const k of keyTerms) {
    const prev = merged.get(k.term.toLowerCase());
    if (!prev || (!prev.definition && k.definition)) merged.set(k.term.toLowerCase(), k);
  }
  rc.book.glossary = [...merged.values()].slice(0, 300);
  await deps.store.patchTextbook(rc.book.id, { glossary: rc.book.glossary });
}

// ---------------------------------------------------------------------------------------------------------------
// Run loop
// ---------------------------------------------------------------------------------------------------------------
export interface AdvanceResult {
  outcome: "completed" | "partial" | "paused" | "cancelled" | "failed" | "skipped" | "idle";
  detail?: string;
}

export async function advanceTextbook(deps: GenDeps, textbookId: string, scope: { chapterId?: string } = {}): Promise<AdvanceResult> {
  const { store } = deps;
  const now = nowOf(deps);
  if (!(await store.acquireRun(textbookId, new Date(now.getTime() + LEASE_MS), now))) return { outcome: "skipped", detail: "Another worker is already running this textbook." };
  try {
    const book = await store.getTextbook(textbookId);
    if (!book || !book.blueprint) return { outcome: "failed", detail: "The textbook has not been planned." };
    if (book.control === "cancel") {
      await store.patchTextbook(book.id, { status: "cancelled" });
      return { outcome: "cancelled" };
    }
    const settings = settingsOf(book);
    const provider = await deps.provider(book);
    const rc: RunCtx = { deps, book, blueprint: book.blueprint as Blueprint, settings, provider, chapters: await store.listChapters(book.id), sections: await store.listSections(book.id) };
    await store.patchTextbook(book.id, { status: "generating", control: "run", status_detail: null });

    const chapters = rc.chapters.filter((c) => !scope.chapterId || c.id === scope.chapterId).sort((a, b) => a.position - b.position);
    for (const chapter of chapters) {
      const sections = rc.sections.filter((s) => s.chapter_id === chapter.id).sort((a, b) => a.position - b.position);
      const pending = sections.filter((s) => s.status !== "completed");
      if (pending.length === 0 && chapter.status === "completed") continue;
      await store.patchChapter(chapter.id, { status: "generating", error: null });
      for (const section of pending) {
        // Controls and budget are checked between sections (never mid-request).
        const fresh = await store.getTextbook(book.id);
        if (fresh?.control === "cancel") {
          await store.patchTextbook(book.id, { status: "cancelled", status_detail: "Cancelled by the user." });
          return { outcome: "cancelled" };
        }
        if (fresh?.control === "pause") {
          await store.patchTextbook(book.id, { status: "paused", status_detail: "Paused by the user. Completed sections are saved." });
          return { outcome: "paused" };
        }
        const cap = deps.institutionTokenCap;
        if (cap && (await store.institutionTokensSince(book.institution_id, new Date(nowOf(deps).getTime() - 30 * 86_400_000))) >= cap) {
          await store.patchTextbook(book.id, { status: "partial", status_detail: "Your institution's AI generation allowance for the last 30 days has been used. Completed sections are saved; ask an owner to raise the allowance, then resume." });
          return { outcome: "partial", detail: "institution_budget" };
        }
        if ((fresh?.tokens_used ?? 0) >= settings.budgetTokens) {
          await store.patchTextbook(book.id, { status: "partial", status_detail: "The generation budget was reached. Completed sections are saved; raise the budget and resume." });
          return { outcome: "partial", detail: "budget" };
        }
        try {
          await generateSection(rc, chapter, section);
          const updated = (await store.listSections(book.id)).find((s) => s.id === section.id);
          if (updated) Object.assign(section, updated);
          rc.sections = await store.listSections(book.id);
        } catch (err) {
          const e = describeProviderError(err);
          await store.patchChapter(chapter.id, { status: "failed", error: `Section “${section.heading}”: ${e.message}`.slice(0, 500) });
          const anyDone = rc.sections.some((s) => s.status === "completed");
          await store.patchTextbook(book.id, { status: anyDone ? "partial" : "failed", status_detail: `Stopped at chapter ${chapter.position}, section “${section.heading}”: ${e.message}`.slice(0, 500) });
          return { outcome: anyDone ? "partial" : "failed", detail: e.message };
        }
      }
      await finalizeChapter(rc, chapter);
      rc.chapters = await store.listChapters(book.id);
    }
    const allChapters = await store.listChapters(book.id);
    const allDone = allChapters.every((c) => c.status === "completed");
    await store.patchTextbook(book.id, allDone ? { status: "completed", status_detail: null } : { status: "partial", status_detail: "Some chapters are not generated yet." });
    return { outcome: allDone ? "completed" : "partial" };
  } finally {
    await store.releaseRun(textbookId);
  }
}
