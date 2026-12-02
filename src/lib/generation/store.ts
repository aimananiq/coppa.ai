/** Persistence contract of the generation engine (Supabase in production, in-memory in tests). */
export interface TextbookRow {
  id: string;
  institution_id: string;
  project_id: string;
  created_by: string;
  title: string;
  status: "planning" | "planned" | "generating" | "paused" | "completed" | "partial" | "failed" | "cancelled";
  control: "run" | "pause" | "cancel";
  model: string;
  settings: unknown;
  blueprint: unknown | null;
  style_guide: string | null;
  glossary: unknown;
  status_detail: string | null;
  tokens_used: number;
  run_lease_until: string | null;
}

export interface ChapterRow {
  id: string;
  textbook_id: string;
  position: number;
  title: string;
  objectives: unknown;
  clos: unknown;
  status: "pending" | "generating" | "completed" | "failed";
  summary: string | null;
  key_terms: unknown;
  word_count: number;
  error: string | null;
}

export interface SectionRow {
  id: string;
  chapter_id: string;
  textbook_id: string;
  position: number;
  heading: string;
  brief: string;
  status: "pending" | "generating" | "completed" | "failed";
  content: string | null;
  word_count: number;
  attempts: number;
  continuations: number;
  finish_reason: string | null;
  error: string | null;
  instruction: string | null;
}

export interface NewChapter {
  title: string;
  objectives: string[];
  clos: string[];
  scope: string;
  needsCaseStudy: boolean;
  sections: Array<{ heading: string; brief: string }>;
}

export interface GenStore {
  getTextbook(id: string): Promise<TextbookRow | null>;
  patchTextbook(id: string, patch: Partial<Omit<TextbookRow, "id">>): Promise<void>;
  /** Atomically take the run lease if it is free or expired. */
  acquireRun(id: string, until: Date, now: Date): Promise<boolean>;
  renewRun(id: string, until: Date): Promise<void>;
  releaseRun(id: string): Promise<void>;
  addTokens(id: string, tokens: number): Promise<void>;
  listChapters(textbookId: string): Promise<ChapterRow[]>;
  listSections(textbookId: string): Promise<SectionRow[]>;
  /** Replace the chapter/section structure of a textbook (used by planning). */
  createStructure(textbook: TextbookRow, chapters: NewChapter[]): Promise<void>;
  patchChapter(id: string, patch: Partial<Omit<ChapterRow, "id" | "textbook_id">>): Promise<void>;
  patchSection(id: string, patch: Partial<Omit<SectionRow, "id" | "textbook_id" | "chapter_id">>): Promise<void>;
  loadProjectContext(projectId: string): Promise<unknown>;
  /** Tokens used by all textbooks of the institution since `since` (institution-level spend cap). */
  institutionTokensSince(institutionId: string, since: Date): Promise<number>;
}
