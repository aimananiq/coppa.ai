"use client";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORY_LABELS, DOCUMENT_CATEGORIES, type DocumentCategory } from "@/lib/projects/classify";
import { PROJECT_ACCEPT } from "@/lib/projects/files-client";
import { cn } from "@/lib/utils";

export const PROJECT_STATE_EVENT = "coppa:project-state";
/** Dispatched by the chat when an agent changed the project (e.g. saved its memory) so the panel reloads. */
export const PROJECT_REFRESH_EVENT = "coppa:project-refresh";
export interface ProjectStateDetail {
  projectId: string;
  hasTable4: boolean;
  hasDocuments: boolean;
}

interface Doc {
  id: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  category: string;
  categorySource: string;
  categoryConfidence: number | null;
  approvalStatus: string;
  version: number;
  status: "queued" | "processing" | "ready" | "limited" | "failed";
  statusDetail: string | null;
  createdAt: string;
}

interface Overview {
  project: { id: string; title: string; contextVersion: number; canonicalTable4Id: string | null; contextSummary: string };
  documents: Doc[];
}

interface Upload {
  key: string;
  name: string;
  progress: number;
  error: string | null;
}

const STATUS_LABEL: Record<Doc["status"], string> = {
  queued: "Queued",
  processing: "Reading…",
  ready: "Ready",
  limited: "Limited",
  failed: "Failed",
};

function formatSize(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function FileIcon({ mime }: { mime: string }) {
  if (mime.includes("spreadsheet")) return <Icon name="table_chart" size={18} className="shrink-0 text-emerald-600" aria-hidden />;
  if (mime.includes("wordprocessing")) return <Icon name="edit_document" size={18} className="shrink-0 text-sky-600" aria-hidden />;
  return <Icon name="description" size={18} className="shrink-0 text-rose-600" aria-hidden />;
}

/** Academic project workspace: project selection, multi-file upload, document registry and project memory summary. */
export function ProjectPanel({ projects, activeId }: { projects: Array<{ id: string; title: string }>; activeId: string | null }) {
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<{ id: string; text: string } | null>(null);
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchOverview = useCallback(async (): Promise<Overview | null> => {
    if (!activeId) return null;
    const res = await fetch(`/api/projects/${activeId}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as Overview) : null;
  }, [activeId]);

  const apply = useCallback(
    (data: Overview) => {
      setOverview(data);
      const hasTable4 = data.documents.some((d) => d.category === "table4" && (d.status === "ready" || d.status === "limited"));
      window.dispatchEvent(new CustomEvent<ProjectStateDetail>(PROJECT_STATE_EVENT, { detail: { projectId: data.project.id, hasTable4, hasDocuments: data.documents.length > 0 } }));
    },
    [],
  );

  const refresh = useCallback(async () => {
    const data = await fetchOverview();
    if (data) apply(data);
    return data;
  }, [fetchOverview, apply]);

  useEffect(() => {
    let alive = true;
    void fetchOverview().then((data) => {
      if (alive && data) apply(data);
    });
    return () => {
      alive = false;
    };
  }, [fetchOverview, apply]);

  useEffect(() => {
    const onRefresh = () => void refresh();
    window.addEventListener(PROJECT_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(PROJECT_REFRESH_EVENT, onRefresh);
  }, [refresh]);

  // Poll only while something is being processed (progress reflects the real persisted state).
  const busy = overview?.documents.some((d) => d.status === "queued" || d.status === "processing") ?? false;
  useEffect(() => {
    if (!busy) return;
    // 2 s at first, then 10 s, and stop after 10 minutes (a stuck job should not poll forever; Reprocess is offered).
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const elapsed = Date.now() - started;
      if (elapsed > 600_000) return;
      void refresh();
      timer = setTimeout(tick, elapsed < 60_000 ? 2000 : 10_000);
    };
    timer = setTimeout(tick, 2000);
    return () => clearTimeout(timer);
  }, [busy, refresh]);

  function uploadOne(file: File): Promise<void> {
    return new Promise((resolve) => {
      const key = `${file.name}-${Date.now()}-${Math.random()}`;
      setUploads((u) => [...u, { key, name: file.name, progress: 0, error: null }]);
      const done = (error: string | null) => {
        setUploads((u) => (error ? u.map((x) => (x.key === key ? { ...x, error, progress: 100 } : x)) : u.filter((x) => x.key !== key)));
        resolve();
      };
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/projects/${activeId}/documents`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setUploads((u) => u.map((x) => (x.key === key ? { ...x, progress: Math.round((e.loaded / e.total) * 100) } : x)));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) return done(null);
        try {
          done((JSON.parse(xhr.responseText) as { error?: { message?: string } }).error?.message ?? `Upload failed (${xhr.status})`);
        } catch {
          done(`Upload failed (${xhr.status})`);
        }
      };
      xhr.onerror = () => done("Network error during upload.");
      const form = new FormData();
      form.append("file", file);
      xhr.send(form);
    });
  }

  async function uploadFiles(files: FileList | File[]) {
    if (!activeId) return;
    setError(null);
    for (const file of Array.from(files)) await uploadOne(file); // sequential: predictable progress and server load
    await refresh();
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) void uploadFiles(e.dataTransfer.files);
  }

  async function createProject() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: newTitle }) });
      const body = (await res.json()) as { project?: { id: string }; error?: { message?: string } };
      if (!res.ok || !body.project) return setError(body.error?.message ?? "Could not create the project.");
      setNewTitle("");
      router.push(`/workspace/agents/jebat?p=${body.project.id}`);
    } finally {
      setCreating(false);
    }
  }

  async function act(path: string, init: RequestInit, onOk?: () => void) {
    setError(null);
    const res = await fetch(`/api/projects/${activeId}/documents/${path}`, init);
    if (!res.ok) {
      try {
        setError(((await res.json()) as { error?: { message?: string } }).error?.message ?? "Request failed.");
      } catch {
        setError("Request failed.");
      }
      return;
    }
    onOk?.();
    await refresh();
  }

  async function togglePreview(id: string) {
    if (preview?.id === id) return setPreview(null);
    const res = await fetch(`/api/projects/${activeId}/documents/${id}`, { cache: "no-store" });
    if (!res.ok) return setError("Could not load the preview.");
    const d = (await res.json()) as { outline: string | null; preview: string | null; status: string; statusDetail: string | null };
    setPreview({ id, text: d.outline ? `${d.outline}\n\n— first part —\n${d.preview ?? ""}` : (d.statusDetail ?? "No content available (not processed).") });
  }

  return (
    <section aria-label="Academic project" className="grid gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Academic project</h2>
      </div>

      {projects.length > 0 && (
        <div className="grid gap-1">
          <label htmlFor="project-select" className="text-xs text-muted-foreground">
            Project
          </label>
          <select
            id="project-select"
            value={activeId ?? ""}
            onChange={(e) => router.push(e.target.value ? `/workspace/agents/jebat?p=${e.target.value}` : "/workspace/agents/jebat")}
            className="h-8 w-full rounded-lg border bg-background px-2 text-sm"
          >
            <option value="">No project (general questions)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
      )}

      <form
        aria-label="New academic project"
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void createProject();
        }}
      >
        <label htmlFor="project-title" className="sr-only">
          New project title
        </label>
        <Input id="project-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="New project, e.g. DBA4123 Marketing" minLength={3} maxLength={200} required className="h-8 text-xs" />
        <Button type="submit" size="sm" disabled={creating || newTitle.trim().length < 3} aria-label="Create project">
          {creating ? <Icon name="progress_activity" size={18} className="animate-spin" aria-hidden /> : <Icon name="add" size={18} aria-hidden />}
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      {activeId && (
        <>
          <Link href={`/workspace/projects/${activeId}/textbook`} className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-2 text-sm font-medium hover:bg-muted">
            <Icon name="menu_book" size={18} aria-hidden /> Open Textbook Studio
          </Link>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn("rounded-xl border-2 border-dashed p-3 text-center text-xs", dragging ? "border-primary bg-accent" : "border-border")}
          >
            <Icon name="cloud_upload" size={20} className="mx-auto mb-1 text-muted-foreground" aria-hidden />
            <p>Drag and drop your Table 4 and supporting files here</p>
            <button type="button" className="mt-1 text-primary underline" onClick={() => inputRef.current?.click()}>
              or choose files
            </button>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={PROJECT_ACCEPT}
              aria-label="Upload project documents"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) void uploadFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Word, Excel, PDF, TXT, MD · up to 15 MB each. Scanned PDFs need OCR (not available); save .doc/.xls as .docx/.xlsx.</p>
          </div>

          {uploads.length > 0 && (
            <ul className="grid gap-1" aria-label="Uploads in progress">
              {uploads.map((u) => (
                <li key={u.key} className="text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="truncate">{u.name}</span>
                    <span className={u.error ? "text-destructive" : "text-muted-foreground"}>{u.error ? "Failed" : `${u.progress}%`}</span>
                  </div>
                  {u.error ? (
                    <p role="alert" className="text-destructive">
                      {u.error}{" "}
                      <button type="button" className="underline" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>
                        Dismiss
                      </button>
                    </p>
                  ) : (
                    <div className="mt-0.5 h-1 rounded bg-muted">
                      <div className="h-1 rounded bg-primary" style={{ width: `${u.progress}%` }} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <ul className="grid gap-2" aria-label="Project documents">
            {overview?.documents.length === 0 && <li className="text-xs text-muted-foreground">No documents yet.</li>}
            {overview?.documents.map((d) => (
              <li key={d.id} className="grid gap-1.5 rounded-xl border p-2 text-xs" data-testid="project-document">
                <div className="flex items-center gap-1.5">
                  <FileIcon mime={d.mime} />
                  <span className="min-w-0 flex-1 truncate font-medium" title={d.fileName}>
                    {d.fileName}
                  </span>
                  {d.version > 1 && <span className="rounded bg-muted px-1">v{d.version}</span>}
                  {overview.project.canonicalTable4Id === d.id && <span className="rounded bg-primary px-1 text-primary-foreground">Canonical</span>}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                  <span>{formatSize(d.sizeBytes)}</span>
                  <span
                    data-testid="doc-status"
                    className={cn("inline-flex items-center gap-1", d.status === "ready" && "text-emerald-700 dark:text-emerald-400", d.status === "failed" && "text-destructive", d.status === "limited" && "text-amber-700 dark:text-amber-400")}
                  >
                    {d.status === "queued" || d.status === "processing" ? <Icon name="progress_activity" size={18} className="animate-spin" aria-hidden /> : d.status === "ready" ? <Icon name="check_circle" size={18} aria-hidden /> : <Icon name="warning" size={18} aria-hidden />}
                    {STATUS_LABEL[d.status]}
                  </span>
                  <span>{d.approvalStatus === "approved" ? "Approved" : "Unverified"}</span>
                </div>
                {d.statusDetail && <p className="text-[11px] text-muted-foreground">{d.statusDetail}</p>}
                <label className="flex items-center gap-1.5">
                  <span className="sr-only">Category of {d.fileName}</span>
                  <select
                    value={d.category}
                    onChange={(e) => void act(d.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: e.target.value }) })}
                    className="h-7 min-w-0 flex-1 rounded-md border bg-background px-1 text-xs"
                    aria-label={`Category of ${d.fileName}`}
                  >
                    {DOCUMENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c as DocumentCategory]}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-muted-foreground">{d.categorySource === "user" ? "set by you" : d.categoryConfidence ? `auto ${d.categoryConfidence}%` : "auto"}</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="rounded-md border px-1.5 py-0.5 hover:bg-muted" onClick={() => void togglePreview(d.id)} aria-expanded={preview?.id === d.id}>
                    {preview?.id === d.id ? "Hide preview" : "Preview"}
                  </button>
                  {(d.status === "failed" || d.status === "limited" || d.status === "queued") && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 hover:bg-muted disabled:opacity-50"
                      disabled={retrying.has(d.id)}
                      onClick={() => {
                        setRetrying((s) => new Set(s).add(d.id));
                        void act(`${d.id}/reprocess`, { method: "POST" }, () => undefined).finally(() => setRetrying((s) => { const n = new Set(s); n.delete(d.id); return n; }));
                      }}
                    >
                      <Icon name="refresh" size={18} aria-hidden /> Reprocess
                    </button>
                  )}
                  <button type="button" className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-destructive hover:bg-muted" onClick={() => void act(d.id, { method: "DELETE" }, () => setPreview(null))}>
                    <Icon name="delete" size={18} aria-hidden /> Remove
                  </button>
                </div>
                {preview?.id === d.id && <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-[11px] whitespace-pre-wrap">{preview.text}</pre>}
              </li>
            ))}
          </ul>

          {overview?.project.contextSummary ? (
            <div className="rounded-xl border bg-card p-2 text-xs" aria-label="Academic context summary">
              <p className="mb-1 font-medium">Project memory · v{overview.project.contextVersion}</p>
              <pre className="whitespace-pre-wrap text-muted-foreground">{overview.project.contextSummary}</pre>
            </div>
          ) : (
            overview && <p className="text-xs text-muted-foreground">Project memory is empty. It fills when JARVIS Table 4 analyses your documents.</p>
          )}
        </>
      )}
    </section>
  );
}
