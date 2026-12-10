"use client";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/m3/icon";
import { ModelOptions, type ModelChoice } from "@/components/ai/model-options";
import { Markdown } from "@/components/chat/markdown";
import { FileCard, type FileCardData } from "@/components/files/file-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface Section {
  id: string;
  position: number;
  heading: string;
  status: string;
  wordCount: number;
  attempts: number;
  continuations: number;
  error: string | null;
}
interface Chapter {
  id: string;
  position: number;
  title: string;
  status: string;
  summary: string | null;
  wordCount: number;
  error: string | null;
  sections: Section[];
}
interface Status {
  id: string;
  title: string;
  status: string;
  control: string;
  model: string;
  statusDetail: string | null;
  tokensUsed: number;
  blueprint: { audience: string; qualificationLevel: string; writingStyle: string } | null;
  chapters: Chapter[];
  progress: { sectionsDone: number; sectionsTotal: number; chaptersDone: number; chaptersTotal: number; words: number };
}
interface ChapterContent {
  chapter: { id: string; position: number; title: string; status: string };
  sections: Array<{ id: string; position: number; heading: string; status: string; content: string | null; wordCount?: number }>;
}

const STATUS_LABEL: Record<string, string> = {
  planning: "Planning the textbook…",
  planned: "Planned — ready to generate",
  generating: "Generating",
  paused: "Paused",
  completed: "Completed",
  partial: "Partially completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

async function api<T>(url: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
    return res.ok ? { ok: true, data: body } : { ok: false, message: body.error?.message ?? `Request failed (${res.status})` };
  } catch {
    return { ok: false, message: "Network error. Please try again." };
  }
}

function Chip({ status }: { status: string }) {
  const tone = status === "completed" ? "text-emerald-700 dark:text-emerald-400" : status === "failed" ? "text-destructive" : status === "generating" || status === "planning" ? "text-primary" : "text-muted-foreground";
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", tone)} data-testid="status-chip">
      {status === "generating" || status === "planning" ? <Icon name="progress_activity" size={18} className="animate-spin" aria-hidden /> : status === "completed" ? <Icon name="check_circle" size={18} aria-hidden /> : status === "failed" ? <Icon name="warning" size={18} aria-hidden /> : null}
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function TextbookStudio({
  projectId,
  books: initialBooks = [],
  initialTextbookId,
  canGenerate,
  hasContext,
  contextSummary,
  models,
  defaultModel,
}: {
  projectId: string;
  /** The project's textbooks, newest first. */
  books?: Array<{ id: string; title: string; status: string }>;
  initialTextbookId: string | null;
  canGenerate: boolean;
  hasContext: boolean;
  contextSummary: string;
  models: ModelChoice[];
  defaultModel: string | null;
}) {
  const [textbookId, setTextbookId] = useState(initialTextbookId);
  const [books, setBooks] = useState(initialBooks);
  const [creatingNew, setCreatingNew] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [files, setFiles] = useState<FileCardData[]>([]);
  const [open, setOpen] = useState<ChapterContent | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [instruction, setInstruction] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ title: "", depth: "standard", level: "degree", language: "en", model: defaultModel ?? "" });

  const fetchStatus = useCallback(async () => {
    if (!textbookId) return null;
    const r = await api<Status>(`/api/textbooks/${textbookId}`);
    return r.ok ? r.data : null;
  }, [textbookId]);

  const refresh = useCallback(async () => {
    const s = await fetchStatus();
    if (s) setStatus(s);
    return s;
  }, [fetchStatus]);

  useEffect(() => {
    let alive = true;
    void fetchStatus().then((s) => {
      if (alive && s) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, [fetchStatus]);

  // Poll while the engine is working, and for a short while after any action: the worker needs a moment to pick up
  // the job, during which the persisted status is still the old one. The numbers shown are always the persisted state.
  const [watch, setWatch] = useState(false);
  const working = status?.status === "planning" || status?.status === "generating";
  useEffect(() => {
    if (!watch) return;
    const t = setTimeout(() => setWatch(false), 30_000);
    return () => clearTimeout(t);
  }, [watch]);
  useEffect(() => {
    if (!working && !watch) return;
    const t = setInterval(() => void refresh(), 2000);
    return () => clearInterval(t);
  }, [working, watch, refresh]);

  async function create() {
    setBusy("create");
    setError(null);
    const r = await api<{ id: string }>(`/api/projects/${projectId}/textbooks`, {
      method: "POST",
      body: JSON.stringify({ title: form.title.trim() || undefined, depth: form.depth, level: form.level, language: form.language, model: form.model || undefined }),
    });
    setBusy(null);
    if (!r.ok) return setError(r.message);
    setBooks((b) => [{ id: r.data.id, title: form.title.trim() || "New textbook", status: "planning" }, ...b]);
    setStatus(null);
    setOpen(null);
    setFiles([]);
    setCreatingNew(false);
    setTextbookId(r.data.id);
  }

  async function remove() {
    setBusy("delete");
    const r = await api<object>(`/api/textbooks/${textbookId}`, { method: "DELETE" });
    setBusy(null);
    setConfirmDelete(false);
    if (!r.ok) return setError(r.message);
    const rest = books.filter((b) => b.id !== textbookId);
    setBooks(rest);
    setStatus(null);
    setOpen(null);
    setFiles([]);
    setTextbookId(rest[0]?.id ?? null);
  }

  function selectBook(id: string) {
    setStatus(null);
    setOpen(null);
    setFiles([]);
    setError(null);
    setCreatingNew(false);
    setTextbookId(id);
  }

  async function act(key: string, url: string, body?: unknown) {
    setBusy(key);
    setError(null);
    const r = await api<object>(url, { method: "POST", body: JSON.stringify(body ?? {}) });
    setBusy(null);
    if (!r.ok) setError(r.message);
    else setWatch(true);
    await refresh();
    return r.ok;
  }

  async function download(format: "pdf" | "docx", chapterId?: string) {
    setBusy(`dl-${format}-${chapterId ?? "all"}`);
    setError(null);
    const r = await api<{ file: FileCardData; complete: boolean }>(`/api/textbooks/${textbookId}/compile`, { method: "POST", body: JSON.stringify({ format, chapterId }) });
    setBusy(null);
    if (!r.ok) return setError(r.message);
    setFiles((f) => [...f, r.data.file]);
  }

  async function preview(chapterId: string) {
    if (open?.chapter.id === chapterId) return setOpen(null);
    const r = await api<ChapterContent>(`/api/textbooks/${textbookId}/chapters/${chapterId}`);
    if (!r.ok) return setError(r.message);
    setOpen(r.data);
    setEditing(null);
  }

  async function saveEdit() {
    if (!editing || !open) return;
    setBusy("edit");
    const r = await api<object>(`/api/textbooks/${textbookId}/sections/${editing.id}`, { method: "PATCH", body: JSON.stringify({ content: editing.text }) });
    setBusy(null);
    if (!r.ok) return setError(r.message);
    setEditing(null);
    const reloaded = await api<ChapterContent>(`/api/textbooks/${textbookId}/chapters/${open.chapter.id}`);
    if (reloaded.ok) setOpen(reloaded.data);
    await refresh();
  }

  const picker = books.length > 0 && (
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor="tb-select" className="text-sm">
        Textbook
      </Label>
      <select id="tb-select" value={creatingNew ? "" : (textbookId ?? "")} onChange={(e) => (e.target.value ? selectBook(e.target.value) : undefined)} className="h-8 min-w-48 rounded-lg border bg-background px-2 text-sm">
        {creatingNew && <option value="">New textbook…</option>}
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title}
          </option>
        ))}
      </select>
      <Button size="sm" variant="outline" onClick={() => setCreatingNew(true)} disabled={creatingNew || !canGenerate}>
        New textbook
      </Button>
    </div>
  );

  if (!textbookId || creatingNew) {
    return (
      <div className="grid gap-4">
      {picker}
      <section className="grid gap-4 rounded-2xl border bg-card p-5" aria-label="Create textbook">
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon name="menu_book" size={18} aria-hidden /> Create a textbook from this project
        </h2>
        {!hasContext ? (
          <p className="text-sm text-muted-foreground">
            The project has no course information yet. Open Hermes Table 4, upload your Table 4 and ask it to analyze it; the textbook is planned from the saved
            course information (topics and CLOs).
          </p>
        ) : (
          <>
            <pre className="whitespace-pre-wrap rounded-xl bg-muted p-3 text-xs text-muted-foreground">{contextSummary}</pre>
            <form
              aria-label="Create textbook"
              className="grid gap-3 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="tb-title">Title (optional)</Label>
                <Input id="tb-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} placeholder="Defaults to the course name" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="tb-depth">Depth</Label>
                <select id="tb-depth" value={form.depth} onChange={(e) => setForm({ ...form, depth: e.target.value })} className="h-8 rounded-lg border bg-background px-2 text-sm">
                  <option value="concise">Concise (≈350 words per section)</option>
                  <option value="standard">Standard (≈700)</option>
                  <option value="in-depth">In-depth (≈1,100)</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="tb-level">Qualification level</Label>
                <select id="tb-level" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} className="h-8 rounded-lg border bg-background px-2 text-sm">
                  {["certificate", "diploma", "degree", "postgraduate"].map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="tb-language">Language</Label>
                <select id="tb-language" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} className="h-8 rounded-lg border bg-background px-2 text-sm">
                  <option value="en">English</option>
                  <option value="ms">Bahasa Melayu</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="tb-model">Model</Label>
                <select id="tb-model" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} className="h-8 rounded-lg border bg-background px-2 text-sm">
                  <ModelOptions models={models} />
                </select>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={!canGenerate || busy === "create" || models.length === 0}>
                  {busy === "create" ? <Icon name="progress_activity" size={18} className="animate-spin" aria-hidden /> : null} Plan textbook
                </Button>
                {models.length === 0 && <p className="mt-2 text-xs text-destructive">No AI model is available. Add a key in Settings → AI.</p>}
              </div>
            </form>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </section>
      </div>
    );
  }

  if (!status) return <p className="text-sm text-muted-foreground">Loading the textbook…</p>;

  const p = status.progress;
  const pct = p.sectionsTotal ? Math.round((p.sectionsDone / p.sectionsTotal) * 100) : 0;
  const planned = status.chapters.length > 0;
  const canStart = canGenerate && planned && ["planned", "partial", "paused", "failed", "cancelled", "completed"].includes(status.status) && p.sectionsDone < p.sectionsTotal;
  const anyDone = p.chaptersDone > 0;
  const allDone = planned && p.chaptersDone === p.chaptersTotal;

  return (
    <div className="grid gap-5">
      {picker}
      <section className="grid gap-3 rounded-2xl border bg-card p-5" aria-label="Textbook status">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold" data-testid="book-title">
              {status.title}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              <span data-testid="book-status">
                <Chip status={status.status} />
              </span>
              <span>Model {status.model}</span>
              <span>{status.tokensUsed.toLocaleString("en-GB")} tokens used</span>
            </p>
            {status.statusDetail && (
              <p className="mt-2 text-sm" role="status" data-testid="book-detail">
                {status.statusDetail}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {canStart && (
              <Button onClick={() => void act("generate", `/api/textbooks/${textbookId}/generate`)} disabled={busy !== null}>
                <Icon name="play_arrow" size={18} aria-hidden /> {status.status === "planned" ? "Generate all chapters" : "Resume generation"}
              </Button>
            )}
            {canGenerate && status.status !== "generating" && status.status !== "planning" && (
              confirmDelete ? (
                <>
                  <Button variant="destructive" onClick={() => void remove()} disabled={busy !== null}>
                    Confirm delete
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Keep
                  </Button>
                </>
              ) : (
                <Button variant="ghost" onClick={() => setConfirmDelete(true)} disabled={busy !== null}>
                  Delete textbook
                </Button>
              )
            )}
            {status.status === "generating" && (
              <>
                <Button variant="outline" onClick={() => void act("pause", `/api/textbooks/${textbookId}/control`, { action: "pause" })} disabled={busy !== null || status.control !== "run"}>
                  <Icon name="pause" size={18} aria-hidden /> Pause
                </Button>
                <Button variant="outline" onClick={() => void act("cancel", `/api/textbooks/${textbookId}/control`, { action: "cancel" })} disabled={busy !== null || status.control !== "run"}>
                  <Icon name="stop" size={18} aria-hidden /> Cancel
                </Button>
              </>
            )}
          </div>
        </div>

        {planned && (
          <div>
            <div className="mb-1 flex justify-between text-xs text-muted-foreground">
              <span data-testid="book-progress-text">
                {p.sectionsDone} of {p.sectionsTotal} sections · {p.chaptersDone} of {p.chaptersTotal} chapters · {p.words.toLocaleString("en-GB")} words
              </span>
              <span>{pct}%</span>
            </div>
            <div className="h-2 rounded bg-muted" role="progressbar" aria-label="Textbook generation progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-2 rounded bg-primary transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {status.blueprint && (
          <p className="text-xs text-muted-foreground">
            Audience: {status.blueprint.audience} · Level: {status.blueprint.qualificationLevel}
          </p>
        )}

        {anyDone && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <span className="text-sm font-medium">{allDone ? "Download the complete textbook" : "Download (incomplete edition)"}</span>
            {(["pdf", "docx"] as const).map((f) => (
              <Button key={f} size="sm" variant="outline" disabled={busy !== null || status.status === "generating"} onClick={() => void download(f)} aria-label={`Download ${allDone ? "complete" : "incomplete"} textbook as ${f.toUpperCase()}`}>
                {busy === `dl-${f}-all` ? <Icon name="progress_activity" size={18} className="animate-spin" aria-hidden /> : <Icon name="download" size={18} aria-hidden />} {f.toUpperCase()}
              </Button>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <div className="grid gap-2" aria-label="Compiled files">
            {files.map((f) => (
              <FileCard key={f.id} file={f} />
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </section>

      <section aria-label="Table of contents" className="grid gap-2">
        <h2 className="font-semibold">Table of contents</h2>
        {!planned && status.status === "planning" && <p className="text-sm text-muted-foreground">The blueprint is being created from your course information…</p>}
        {!planned && status.status === "failed" && <p className="text-sm text-destructive">Planning failed. {status.statusDetail}</p>}
        <ol className="grid gap-2">
          {status.chapters.map((c) => {
            const done = c.sections.filter((s) => s.status === "completed").length;
            return (
              <li key={c.id} className="rounded-xl border bg-card p-3" data-testid="chapter-row" aria-label={`Chapter ${c.position}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {c.position}. {c.title}
                  </span>
                  <Chip status={c.status} />
                  <span className="text-xs text-muted-foreground">
                    {done}/{c.sections.length} sections · {c.wordCount.toLocaleString("en-GB")} words
                  </span>
                  <div className="ml-auto flex flex-wrap gap-1.5">
                    {canGenerate && c.status !== "completed" && status.status !== "generating" && planned && (
                      <Button size="xs" variant="outline" onClick={() => void act(`gen-${c.id}`, `/api/textbooks/${textbookId}/generate`, { chapterId: c.id })} disabled={busy !== null} aria-label={`Generate chapter ${c.position}`}>
                        Generate
                      </Button>
                    )}
                    {c.status === "completed" && (
                      <>
                        <Button size="xs" variant="outline" onClick={() => void preview(c.id)} aria-label={`Preview chapter ${c.position}`}>
                          {open?.chapter.id === c.id ? "Hide" : "Preview"}
                        </Button>
                        <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => void download("pdf", c.id)} aria-label={`Chapter ${c.position} as PDF`}>
                          PDF
                        </Button>
                        <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => void download("docx", c.id)} aria-label={`Chapter ${c.position} as Word`}>
                          Word
                        </Button>
                        {canGenerate && status.status !== "generating" && (
                          <Button size="xs" variant="ghost" disabled={busy !== null} onClick={() => void act(`regen-${c.id}`, `/api/textbooks/${textbookId}/chapters/${c.id}/regenerate`, {})} aria-label={`Regenerate chapter ${c.position}`}>
                            <Icon name="refresh" size={18} aria-hidden /> Regenerate
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                {c.error && (
                  <p className="mt-1 text-xs text-destructive" data-testid="chapter-error">
                    {c.error}
                  </p>
                )}
                <ul className="mt-2 grid gap-0.5 text-xs text-muted-foreground" aria-label={`Sections of chapter ${c.position}`}>
                  {c.sections.map((s) => (
                    <li key={s.id} className="flex flex-wrap gap-x-2">
                      <span>
                        {c.position}.{s.position} {s.heading}
                      </span>
                      <span className={cn(s.status === "completed" && "text-emerald-700 dark:text-emerald-400", s.status === "failed" && "text-destructive")}>{s.status}</span>
                      {s.wordCount > 0 && <span>{s.wordCount} words</span>}
                      {s.continuations > 0 && <span title="The model's output was cut off; the engine continued from the checkpoint">recovered from truncation ×{s.continuations}</span>}
                      {s.attempts > 1 && <span>{s.attempts} attempts</span>}
                      {s.error && <span className="text-destructive">{s.error}</span>}
                    </li>
                  ))}
                </ul>
                {open?.chapter.id === c.id && (
                  <div className="mt-3 grid gap-4 border-t pt-3" aria-label={`Preview of chapter ${c.position}`}>
                    {open.sections.map((s) => (
                      <div key={s.id} className="grid gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-semibold">{s.heading}</h3>
                          {canGenerate && status.status !== "generating" && (
                            <Button size="xs" variant="outline" onClick={() => setEditing(editing?.id === s.id ? null : { id: s.id, text: s.content ?? "" })}>
                              {editing?.id === s.id ? "Close editor" : "Edit"}
                            </Button>
                          )}
                        </div>
                        {editing?.id === s.id ? (
                          <div className="grid gap-2">
                            <Label htmlFor={`edit-${s.id}`} className="sr-only">
                              Edit {s.heading}
                            </Label>
                            <Textarea id={`edit-${s.id}`} value={editing.text} onChange={(e) => setEditing({ id: s.id, text: e.target.value })} className="min-h-48 font-mono text-xs" />
                            <div className="flex flex-wrap items-center gap-2">
                              <Button size="sm" onClick={() => void saveEdit()} disabled={busy === "edit"}>
                                Save changes
                              </Button>
                              <Input
                                aria-label={`Instruction to regenerate ${s.heading}`}
                                placeholder="…or regenerate with an instruction, e.g. add a practical example"
                                value={instruction[s.id] ?? ""}
                                onChange={(e) => setInstruction({ ...instruction, [s.id]: e.target.value })}
                                className="h-8 min-w-64 flex-1 text-xs"
                              />
                              <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act(`rs-${s.id}`, `/api/textbooks/${textbookId}/sections/${s.id}/regenerate`, { instruction: instruction[s.id] })}>
                                Regenerate section
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="text-sm">
                            <Markdown>{s.content ?? ""}</Markdown>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
