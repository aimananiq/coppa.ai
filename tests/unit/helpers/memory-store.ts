import { randomUUID } from "node:crypto";
import type { ChapterRow, GenStore, NewChapter, SectionRow, TextbookRow } from "@/lib/generation/store";

/** In-memory GenStore with the same atomic-lease semantics as the database (for engine tests). */
export class MemoryStore implements GenStore {
  books = new Map<string, TextbookRow>();
  chapters: ChapterRow[] = [];
  sections: SectionRow[] = [];
  context: unknown = {};
  /** Optional hook to simulate a user pressing pause/cancel while the worker is busy. */
  onSectionPatch?: (id: string, patch: Partial<SectionRow>) => void;

  addBook(partial: Partial<TextbookRow> = {}): TextbookRow {
    const book: TextbookRow = {
      id: randomUUID(), institution_id: randomUUID(), project_id: randomUUID(), created_by: randomUUID(), title: "Principles of Marketing", status: "planning", control: "run",
      model: "anthropic:test-model", settings: {}, blueprint: null, style_guide: null, glossary: [], status_detail: null, tokens_used: 0, run_lease_until: null, ...partial,
    };
    this.books.set(book.id, book);
    return book;
  }
  async getTextbook(id: string) { const b = this.books.get(id); return b ? { ...b } : null; }
  async patchTextbook(id: string, patch: Partial<TextbookRow>) { Object.assign(this.books.get(id)!, patch); }
  async acquireRun(id: string, until: Date, now: Date) {
    const b = this.books.get(id)!;
    if (b.run_lease_until && new Date(b.run_lease_until) >= now) return false;
    b.run_lease_until = until.toISOString();
    return true;
  }
  async renewRun(id: string, until: Date) { this.books.get(id)!.run_lease_until = until.toISOString(); }
  async releaseRun(id: string) { this.books.get(id)!.run_lease_until = null; }
  async addTokens(id: string, n: number) { this.books.get(id)!.tokens_used += n; }
  async listChapters(id: string) { return this.chapters.filter((c) => c.textbook_id === id).sort((a, b) => a.position - b.position).map((c) => ({ ...c })); }
  async listSections(id: string) { return this.sections.filter((s) => s.textbook_id === id).sort((a, b) => a.position - b.position).map((s) => ({ ...s })); }
  async createStructure(book: TextbookRow, chapters: NewChapter[]) {
    this.chapters = this.chapters.filter((c) => c.textbook_id !== book.id);
    this.sections = this.sections.filter((s) => s.textbook_id !== book.id);
    chapters.forEach((c, i) => {
      const ch: ChapterRow = { id: randomUUID(), textbook_id: book.id, position: i + 1, title: c.title, objectives: c.objectives, clos: c.clos, status: "pending", summary: null, key_terms: [], word_count: 0, error: null };
      this.chapters.push(ch);
      c.sections.forEach((s, j) => this.sections.push({ id: randomUUID(), chapter_id: ch.id, textbook_id: book.id, position: j + 1, heading: s.heading, brief: s.brief, status: "pending", content: null, word_count: 0, attempts: 0, continuations: 0, finish_reason: null, error: null, instruction: null }));
    });
  }
  async patchChapter(id: string, patch: Partial<ChapterRow>) { Object.assign(this.chapters.find((c) => c.id === id)!, patch); }
  async patchSection(id: string, patch: Partial<SectionRow>) { Object.assign(this.sections.find((s) => s.id === id)!, patch); this.onSectionPatch?.(id, patch); }
  async loadProjectContext() { return this.context; }
  async institutionTokensSince(institutionId: string) {
    return [...this.books.values()].filter((b) => b.institution_id === institutionId).reduce((n, b) => n + b.tokens_used, 0);
  }
}
