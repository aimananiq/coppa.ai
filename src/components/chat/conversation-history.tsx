"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface HistoryItem {
  id: string;
  title: string;
  courseCode: string | null;
}

export const CONVERSATION_CREATED = "coppa:conversation-created";
export type ConversationCreatedDetail = HistoryItem & { agentId: string };

/** Conversation list; new conversations appear immediately (event from the chat panel), no page reload. */
export function ConversationHistory({ agentId, initial, activeId }: { agentId: string; initial: HistoryItem[]; activeId: string | null }) {
  const [items, setItems] = useState(initial);
  const [current, setCurrent] = useState(activeId);
  useEffect(() => {
    const onCreated = (e: Event) => {
      const detail = (e as CustomEvent<ConversationCreatedDetail>).detail;
      if (detail.agentId !== agentId) return;
      setItems((prev) => [{ id: detail.id, title: detail.title, courseCode: detail.courseCode }, ...prev.filter((p) => p.id !== detail.id)]);
      setCurrent(detail.id);
    };
    window.addEventListener(CONVERSATION_CREATED, onCreated);
    return () => window.removeEventListener(CONVERSATION_CREATED, onCreated);
  }, [agentId]);

  if (items.length === 0) {
    return (
      <p className="px-4 py-3 type-body-small text-[var(--md-sys-color-on-surface-variant)]">
        No conversations yet.
      </p>
    );
  }

  return (
    <ul className="grid gap-0.5 px-2 py-1">
      {items.map((c) => (
        <li key={c.id}>
          <Link
            href={`/workspace/agents/${agentId}?c=${c.id}`}
            className={cn(
              "flex flex-col gap-0.5 px-3 py-2.5 rounded-xl transition-colors",
              c.id === current
                ? "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
                : "hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]"
            )}
          >
            <span className="type-title-small truncate">{c.title ?? "New conversation"}</span>
            {c.courseCode && (
              <span
                className={cn(
                  "type-label-medium mt-0.5",
                  c.id === current ? "text-[var(--md-sys-color-on-secondary-container)]" : "text-[var(--md-sys-color-secondary)]"
                )}
              >
                {c.courseCode}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
