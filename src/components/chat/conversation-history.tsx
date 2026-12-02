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

  if (items.length === 0) return <p className="text-sm text-muted-foreground">No conversations yet.</p>;
  return (
    <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
      {items.map((c) => (
        <li key={c.id} className="min-w-0">
          <Link
            href={`/workspace/agents/${agentId}?c=${c.id}`}
            className={cn("block truncate rounded-md px-2 py-1.5 text-sm hover:bg-muted", c.id === current && "bg-muted font-medium")}
          >
            {c.title}
            {c.courseCode && <span className="block text-xs text-muted-foreground">{c.courseCode}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
