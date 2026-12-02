import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../supabase/database.types";
import type { ChapterRow, GenStore, NewChapter, SectionRow, TextbookRow } from "./store";

type Db = SupabaseClient<Database>;

function fail(op: string, error: { message: string } | null): never {
  throw new Error(`${op}: ${error?.message ?? "unknown error"}`);
}

/** Service-role store used by the background worker (callers have verified institution and ownership). */
export function supabaseStore(db: Db): GenStore {
  return {
    async getTextbook(id) {
      const { data } = await db.from("textbooks").select("*").eq("id", id).maybeSingle();
      return (data as unknown as TextbookRow | null) ?? null;
    },
    async patchTextbook(id, patch) {
      const { error } = await db.from("textbooks").update(patch as never).eq("id", id);
      if (error) fail("patchTextbook", error);
    },
    async acquireRun(id, until, now) {
      const { data, error } = await db
        .from("textbooks")
        .update({ run_lease_until: until.toISOString() })
        .eq("id", id)
        .or(`run_lease_until.is.null,run_lease_until.lt.${now.toISOString()}`)
        .select("id");
      if (error) fail("acquireRun", error);
      return (data?.length ?? 0) > 0;
    },
    async renewRun(id, until) {
      await db.from("textbooks").update({ run_lease_until: until.toISOString() }).eq("id", id);
    },
    async releaseRun(id) {
      await db.from("textbooks").update({ run_lease_until: null }).eq("id", id);
    },
    async addTokens(id, tokens) {
      if (tokens <= 0) return;
      const { data } = await db.from("textbooks").select("tokens_used").eq("id", id).maybeSingle();
      await db.from("textbooks").update({ tokens_used: Number(data?.tokens_used ?? 0) + tokens }).eq("id", id);
    },
    async listChapters(textbookId) {
      const { data, error } = await db.from("textbook_chapters").select("*").eq("textbook_id", textbookId).order("position");
      if (error) fail("listChapters", error);
      return (data ?? []) as unknown as ChapterRow[];
    },
    async listSections(textbookId) {
      const { data, error } = await db.from("textbook_sections").select("*").eq("textbook_id", textbookId).order("position");
      if (error) fail("listSections", error);
      return (data ?? []) as unknown as SectionRow[];
    },
    async createStructure(book: TextbookRow, chapters: NewChapter[]) {
      // Replace any previous plan (planning happens only while nothing has been generated).
      await db.from("textbook_chapters").delete().eq("textbook_id", book.id);
      for (const [i, c] of chapters.entries()) {
        const { data: ch, error } = await db
          .from("textbook_chapters")
          .insert({ textbook_id: book.id, institution_id: book.institution_id, position: i + 1, title: c.title, objectives: c.objectives as unknown as NonNullable<Json>, clos: c.clos as unknown as NonNullable<Json> })
          .select("id")
          .single();
        if (error || !ch) fail("createChapter", error);
        const { error: secErr } = await db.from("textbook_sections").insert(
          c.sections.map((s, j) => ({ chapter_id: ch.id, textbook_id: book.id, institution_id: book.institution_id, position: j + 1, heading: s.heading, brief: s.brief })),
        );
        if (secErr) fail("createSections", secErr);
      }
    },
    async patchChapter(id, patch) {
      const { error } = await db.from("textbook_chapters").update(patch as never).eq("id", id);
      if (error) fail("patchChapter", error);
    },
    async patchSection(id, patch) {
      const { error } = await db.from("textbook_sections").update(patch as never).eq("id", id);
      if (error) fail("patchSection", error);
    },
    async institutionTokensSince(institutionId, since) {
      const { data } = await db.from("textbooks").select("tokens_used").eq("institution_id", institutionId).gte("updated_at", since.toISOString());
      return (data ?? []).reduce((n, r) => n + Number(r.tokens_used ?? 0), 0);
    },
    async loadProjectContext(projectId) {
      const { data } = await db.from("academic_projects").select("context").eq("id", projectId).maybeSingle();
      return data?.context ?? null;
    },
  };
}
