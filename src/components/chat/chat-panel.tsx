"use client";
import { ModelOptions, type ModelChoice } from "@/components/ai/model-options";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Check, Copy, FileSpreadsheet, FileText, FileType2, Loader2, Paperclip, SendHorizontal, Square, Wrench } from "lucide-react";
import { createProjectRequest, projectTitleFromFile, uploadProjectDocument } from "@/lib/projects/client-upload";
import { PROJECT_ACCEPT } from "@/lib/projects/files-client";
import { FileCard, type FileCardData } from "@/components/files/file-card";
import { CONVERSATION_CREATED, type ConversationCreatedDetail } from "./conversation-history";
import { PROJECT_REFRESH_EVENT, PROJECT_STATE_EVENT, type ProjectStateDetail } from "@/components/projects/project-panel";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getAgent, isAgentId, type AgentId } from "@/lib/agents/registry";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";
import { useHydrated } from "@/lib/use-hydrated";

export interface UiSource {
  label: string;
  title: string;
}

export interface UiActivity {
  id: string;
  label: string;
  status: "running" | "done" | "error";
}

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  agentId?: AgentId;
  sources?: UiSource[];
  files?: FileCardData[];
  activities?: UiActivity[];
  /** Stream finished (export buttons only appear on complete answers). */
  complete?: boolean;
}

type StreamEvent =
  | { t: "text"; v: string }
  | { t: "notice"; v: string }
  | { t: "activity"; id: string; tool?: string; status: UiActivity["status"]; label: string }
  | { t: "file"; file: FileCardData }
  | { t: "done" };

/** Export a finished answer to a real file in the user's library (no model call). */
function ExportButtons({ message, agentId, conversationId }: { message: UiMessage; agentId: AgentId; conversationId: string | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [files, setFiles] = useState<FileCardData[]>([]);
  const [error, setError] = useState<string | null>(null);
  const hasTable = /^\s*\|.+\|\s*$/m.test(message.content);

  async function exportAs(format: "pdf" | "docx" | "xlsx") {
    setBusy(format);
    setError(null);
    try {
      const res = await fetch("/api/files/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, content: message.content, agentId, conversationId: conversationId ?? undefined }),
      });
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      const { file } = (await res.json()) as { file: FileCardData };
      setFiles((prev) => [...prev, file]);
    } catch {
      setError("Export failed. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const btn = "inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50";
  return (
    <div className="mt-2 grid gap-2 border-t pt-2">
      <div className="flex flex-wrap gap-1.5" aria-label="Answer actions">
        <button
          type="button"
          className={btn}
          onClick={() => {
            void navigator.clipboard.writeText(message.content).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />} {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" className={btn} disabled={busy !== null} onClick={() => exportAs("pdf")}>
          {busy === "pdf" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <FileText className="size-3" aria-hidden />} PDF
        </button>
        <button type="button" className={btn} disabled={busy !== null} onClick={() => exportAs("docx")}>
          {busy === "docx" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <FileType2 className="size-3" aria-hidden />} Word
        </button>
        {hasTable && (
          <button type="button" className={btn} disabled={busy !== null} onClick={() => exportAs("xlsx")}>
            {busy === "xlsx" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-3" aria-hidden />} Excel
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {files.map((f) => (
        <FileCard key={f.id} file={f} />
      ))}
    </div>
  );
}

function decodeSources(header: string | null): UiSource[] {
  if (!header) return [];
  try {
    const json = new TextDecoder().decode(Uint8Array.from(atob(header.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed)
      ? parsed.flatMap((s) => (s && typeof s.label === "string" && typeof s.title === "string" ? [{ label: s.label, title: s.title }] : []))
      : [];
  } catch {
    return [];
  }
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

/** Actions that are wired to working capabilities (more appear as their engines are built). */
const QUICK_ACTIONS = [
  { label: "Analyze my Table 4", prompt: "Analyze my Table 4 in the project thoroughly: read it, extract the academic information, evaluate the CLOs, PLO mapping, SLT, assessment and topics, tell me the weaknesses with evidence and save the facts to the project memory." },
  { label: "Improve Table 4", prompt: "Improve my Table 4: prepare a proposed improved version with an academic change summary (original, weakness, improvement, rationale, revised), keeping the original unchanged, and export it as a PDF." },
  { label: "Check consistency", prompt: "Check my project documents for consistency with each other and with the Table 4 (CLOs, PLO mapping, SLT, assessment weights, topics) and list the findings by severity." },
] as const;

export function ChatPanel({
  agentId,
  conversationId: initialConversationId,
  courseId,
  initialMessages,
  models = [],
  initialModel = null,
  canConfigureAi = false,
  starters = [],
  projectId = null,
  welcome = null,
  projectHasTable4 = false,
  canUploadDocuments = false,
}: {
  agentId: AgentId;
  conversationId: string | null;
  courseId?: string | null;
  /** All models available to the institution (from Settings → AI). */
  models?: ModelChoice[];
  initialModel?: string | null;
  canConfigureAi?: boolean;
  /** Suggested prompts from the agent's SKILL.md. */
  starters?: string[];
  /** JEBAT academic project this conversation belongs to. */
  projectId?: string | null;
  /** Deterministic onboarding text shown in an empty chat while the project has no Table 4. */
  welcome?: { en: string; ms: string } | null;
  projectHasTable4?: boolean;
  /** Show the attach (paperclip) button: upload Word/Excel/PDF/text into the academic project (JEBAT). */
  canUploadDocuments?: boolean;
  initialMessages: UiMessage[];
}) {
  const agent = getAgent(agentId);
  const [messages, setMessages] = useState<UiMessage[]>(initialMessages.map((m) => ({ ...m, complete: true })));
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [input, setInput] = useState("");
  const [model, setModel] = useState<string | null>(initialModel ?? models[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [hasTable4, setHasTable4] = useState(projectHasTable4);
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<Array<{ key: string; name: string; progress: number; error: string | null }>>([]);

  /** Upload documents from the chat. With no project selected, one is created from the first file name. */
  async function attach(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0 || !canUploadDocuments) return;
    setError(null);
    let pid = projectId;
    if (!pid) {
      const created = await createProjectRequest(projectTitleFromFile(list[0]!.name));
      if ("error" in created) return setError(created.error);
      pid = created.id;
    }
    for (const file of list) {
      const key = `${file.name}-${Date.now()}-${Math.random()}`;
      setAttachments((a) => [...a, { key, name: file.name, progress: 0, error: null }]);
      const err = await uploadProjectDocument(pid, file, (progress) => setAttachments((a) => a.map((x) => (x.key === key ? { ...x, progress } : x))));
      setAttachments((a) => (err ? a.map((x) => (x.key === key ? { ...x, error: err, progress: 100 } : x)) : a.filter((x) => x.key !== key)));
    }
    if (!projectId) router.push(`/workspace/agents/jebat?p=${pid}`);
    else window.dispatchEvent(new Event(PROJECT_REFRESH_EVENT));
  }
  useEffect(() => {
    const onState = (e: Event) => {
      const d = (e as CustomEvent<ProjectStateDetail>).detail;
      if (d.projectId === projectId) setHasTable4(d.hasTable4);
    };
    window.addEventListener(PROJECT_STATE_EVENT, onState);
    return () => window.removeEventListener(PROJECT_STATE_EVENT, onState);
  }, [projectId]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hydrated = useHydrated();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(event?: FormEvent, override?: string) {
    event?.preventDefault();
    const text = (override ?? input).trim();
    if (!text || busy) return;
    setError(null);
    setBusy(true);
    setInput("");
    const userMsg: UiMessage = { id: crypto.randomUUID(), role: "user", content: text };
    const replyId = crypto.randomUUID();
    setMessages((prev) => [...prev, userMsg]);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(`/api/agents/${agentId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          conversationId: conversationId ?? undefined,
          courseId: conversationId ? undefined : (courseId ?? undefined),
          projectId: conversationId ? undefined : (projectId ?? undefined),
          model: model ?? undefined,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        setError(await readError(res));
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setInput(text);
        return;
      }
      const newId = res.headers.get("X-Conversation-Id");
      if (newId && newId !== conversationId) {
        setConversationId(newId);
        window.history.replaceState(null, "", `/workspace/agents/${agentId}?c=${newId}`);
        window.dispatchEvent(
          new CustomEvent<ConversationCreatedDetail>(CONVERSATION_CREATED, { detail: { id: newId, title: text.slice(0, 80), courseCode: null, agentId } }),
        );
      }
      const responder = res.headers.get("X-Agent-Id");
      const replyAgent = isAgentId(responder) ? responder : agentId;
      const sources = decodeSources(res.headers.get("X-Sources"));
      setMessages((prev) => [...prev, { id: replyId, role: "assistant", content: "", agentId: replyAgent, sources }]);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const update = (fn: (m: UiMessage) => UiMessage) => setMessages((prev) => prev.map((m) => (m.id === replyId ? fn(m) : m)));
      const apply = (ev: StreamEvent) => {
        if (ev.t === "text") update((m) => ({ ...m, content: m.content + ev.v }));
        else if (ev.t === "notice") update((m) => ({ ...m, content: `${m.content}${m.content ? "\n\n" : ""}_${ev.v}_` }));
        else if (ev.t === "file") update((m) => ({ ...m, files: [...(m.files ?? []), ev.file] }));
        else if (ev.t === "activity") {
          if (ev.tool === "save_project_context" && ev.status === "done") window.dispatchEvent(new Event(PROJECT_REFRESH_EVENT));
          update((m) => {
            const list = m.activities ?? [];
            const next = list.some((a) => a.id === ev.id)
              ? list.map((a) => (a.id === ev.id ? { id: ev.id, label: ev.label, status: ev.status } : a))
              : [...list, { id: ev.id, label: ev.label, status: ev.status }];
            return { ...m, activities: next };
          });
        }
      };
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          try {
            apply(JSON.parse(line) as StreamEvent);
          } catch {
            // ignore malformed line
          }
        }
      }
      update((m) => ({ ...m, complete: true }));
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError("Connection lost. Please try again.");
      }
      setMessages((prev) => prev.map((m) => (m.id === replyId ? { ...m, complete: true, content: m.content || "_No answer received._" } : m)));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mx-auto mt-16 max-w-md text-center">
            <div className="mb-4 flex justify-center">
              <AgentAvatar agent={agent} size="lg" />
            </div>
            <h2 className="text-lg font-semibold">Ask {agent.codename}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{agent.summary}</p>
            {welcome && !hasTable4 && (
              <div className="mt-6 rounded-2xl border bg-card p-4 text-left text-sm" data-testid="jebat-welcome">
                <p>{welcome.en}</p>
                <p className="mt-3 text-muted-foreground">{welcome.ms}</p>
                <p className="mt-3 text-xs text-muted-foreground">
                  Attach your Table 4 with the paperclip button below, or drag it into the Academic project panel — a project is created for you. Word, Excel and PDF are supported.
                </p>
              </div>
            )}
            {starters.length > 0 && models.length > 0 && !(welcome && !hasTable4 && projectId) && (
              <ul className="mt-6 grid gap-2 text-left" aria-label="Suggested questions">
                {starters.map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      disabled={!hydrated || busy}
                      onClick={() => void send(undefined, q)}
                      className="w-full rounded-xl border bg-card px-3 py-2 text-left text-sm hover:bg-muted"
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <ul className="mx-auto grid max-w-3xl gap-5">
            {messages.map((m) => {
              const speaker = m.agentId ? getAgent(m.agentId) : agent;
              return (
                <motion.li
                  key={m.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className={cn("flex gap-3", m.role === "user" && "justify-end")}
                >
                  {m.role === "assistant" && <AgentAvatar agent={speaker} size="sm" />}
                  <div
                    className={cn(
                      "max-w-[85%] min-w-0 rounded-2xl px-4 py-3 text-sm leading-relaxed",
                      m.role === "user" ? "bg-primary whitespace-pre-wrap text-primary-foreground" : "border bg-card",
                    )}
                  >
                    {m.role === "assistant" && (
                      <p className="mb-1 text-xs font-semibold text-muted-foreground">{speaker.codename}</p>
                    )}
                    {m.role === "assistant" && m.activities && m.activities.length > 0 && (
                      <ul className="mb-2 grid gap-1" aria-label="Tool activity">
                        {m.activities.map((a) => (
                          <li key={a.id} className={cn("flex items-center gap-1.5 text-xs", a.status === "error" ? "text-destructive" : "text-muted-foreground")}>
                            {a.status === "running" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Wrench className="size-3" aria-hidden />}
                            {a.label}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!m.content && !m.files?.length ? (
                      <span className="animate-pulse text-muted-foreground">{m.activities?.some((a) => a.status === "running") ? "Working…" : "Thinking…"}</span>
                    ) : m.role === "assistant" ? (
                      <Markdown>{m.content}</Markdown>
                    ) : (
                      m.content
                    )}
                    {m.role === "assistant" && m.files && m.files.length > 0 && (
                      <div className="mt-3 grid gap-2">
                        {m.files.map((f) => (
                          <FileCard key={f.id} file={f} />
                        ))}
                      </div>
                    )}
                    {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                      <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
                        Sources: {m.sources.map((s) => `[${s.label}] ${s.title}`).join(" · ")}
                      </p>
                    )}
                    {m.role === "assistant" && m.complete && m.content.trim().length > 40 && (
                      <ExportButtons message={m} agentId={m.agentId ?? agentId} conversationId={conversationId} />
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ul>
        )}
        <div ref={endRef} />
      </div>

      <form
        method="post"
        onSubmit={send}
        className="border-t bg-background p-4 sm:px-6"
        onDragOver={(e) => canUploadDocuments && e.preventDefault()}
        onDrop={(e) => {
          if (!canUploadDocuments || !e.dataTransfer.files.length) return;
          e.preventDefault();
          void attach(e.dataTransfer.files);
        }}
      >
        <div className="mx-auto grid min-w-0 max-w-3xl grid-cols-[minmax(0,1fr)] gap-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {attachments.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Documents being uploaded">
              {attachments.map((a) => (
                <li key={a.key} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", a.error && "border-destructive text-destructive")}>
                  {a.error ? null : <Loader2 className="size-3 animate-spin" aria-hidden />}
                  <span className="max-w-48 truncate">{a.name}</span>
                  <span>{a.error ? a.error : `${a.progress}%`}</span>
                  {a.error && (
                    <button type="button" className="underline" onClick={() => setAttachments((x) => x.filter((y) => y.key !== a.key))}>
                      Dismiss
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {projectId && hasTable4 && models.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick actions">
              {QUICK_ACTIONS.map((q) => (
                <button key={q.label} type="button" disabled={busy || !hydrated} onClick={() => void send(undefined, q.prompt)} className="rounded-full border bg-card px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-50">
                  {q.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="chat-model" className="text-muted-foreground">Model</label>
            {models.length > 0 ? (
              <select
                id="chat-model"
                value={model ?? ""}
                onChange={(e) => setModel(e.target.value)}
                disabled={busy}
                className="h-7 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-xs sm:w-auto"
              >
                <ModelOptions models={models} />
              </select>
            ) : (
              <span className="text-muted-foreground">
                No models available.{" "}
                {canConfigureAi ? (
                  <a href="/workspace/settings/ai" className="text-primary underline">Add an API key in Settings → AI</a>
                ) : (
                  "Ask an owner or admin to add an API key in Settings → AI."
                )}
              </span>
            )}
          </div>
          <div className="flex items-end gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Message {agent.codename}
            </label>
            <Textarea
              id="chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={`Message ${agent.codename}…`}
              rows={2}
              maxLength={8000}
              className="max-h-48 min-h-12 resize-none"
            />
            {canUploadDocuments && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  accept={PROJECT_ACCEPT}
                  className="sr-only"
                  aria-label="Attach documents (Word, Excel, PDF)"
                  onChange={(e) => {
                    if (e.target.files?.length) void attach(e.target.files);
                    e.target.value = "";
                  }}
                />
                <Button type="button" variant="outline" size="icon-lg" onClick={() => fileInput.current?.click()} aria-label="Attach documents" title="Attach Word, Excel or PDF files">
                  <Paperclip aria-hidden />
                </Button>
              </>
            )}
            {busy ? (
              <Button type="button" variant="outline" size="icon-lg" onClick={() => abortRef.current?.abort()} aria-label="Stop generating">
                <Square aria-hidden />
              </Button>
            ) : (
              <Button type="submit" size="icon-lg" disabled={!hydrated || !input.trim()} aria-label="Send message">
                <SendHorizontal aria-hidden />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">AI drafts can be wrong. Verify requirements against your official sources.</p>
        </div>
      </form>
    </div>
  );
}
