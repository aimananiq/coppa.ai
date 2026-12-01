"use client";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { SendHorizontal, Square } from "lucide-react";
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

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  agentId?: AgentId;
  sources?: UiSource[];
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

export function ChatPanel({
  agentId,
  conversationId: initialConversationId,
  courseId,
  initialMessages,
}: {
  agentId: AgentId;
  conversationId: string | null;
  courseId?: string | null;
  initialMessages: UiMessage[];
}) {
  const agent = getAgent(agentId);
  const [messages, setMessages] = useState<UiMessage[]>(initialMessages);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hydrated = useHydrated();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const text = input.trim();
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
        body: JSON.stringify({ message: text, conversationId: conversationId ?? undefined, courseId: conversationId ? undefined : (courseId ?? undefined) }),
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
      }
      const responder = res.headers.get("X-Agent-Id");
      const replyAgent = isAgentId(responder) ? responder : agentId;
      const sources = decodeSources(res.headers.get("X-Sources"));
      setMessages((prev) => [...prev, { id: replyId, role: "assistant", content: "", agentId: replyAgent, sources }]);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((prev) => prev.map((m) => (m.id === replyId ? { ...m, content: m.content + chunk } : m)));
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError("Connection lost. Please try again.");
      }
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
                    {!m.content ? (
                      <span className="animate-pulse text-muted-foreground">Thinking…</span>
                    ) : m.role === "assistant" ? (
                      <Markdown>{m.content}</Markdown>
                    ) : (
                      m.content
                    )}
                    {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                      <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
                        Sources: {m.sources.map((s) => `[${s.label}] ${s.title}`).join(" · ")}
                      </p>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ul>
        )}
        <div ref={endRef} />
      </div>

      <form method="post" onSubmit={send} className="border-t bg-background p-4 sm:px-6">
        <div className="mx-auto grid max-w-3xl gap-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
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
