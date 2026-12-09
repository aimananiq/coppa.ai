"use client";

import { useState } from "react";
import { Icon, ListRow, ScoreRing, EmptyState } from "@/components/m3";

interface Course {
  id: string;
  code: string;
  name: string;
  credits: number | null;
}

interface Programme {
  id: string;
  code: string;
  name: string;
  level: string | null;
  courseList: Course[];
  averageScore: number | null;
}

interface ProgrammesListProps {
  programmes: Programme[];
}

export function ProgrammesList({ programmes }: ProgrammesListProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  if (programmes.length === 0) {
    return (
      <EmptyState
        icon="school"
        title="No programmes yet"
        description="Add a programme to structure your courses."
      />
    );
  }

  return (
    <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] overflow-hidden">
      {programmes.map((p) => {
        const isExpanded = expandedIds.has(p.id);
        return (
          <div
            key={p.id}
            className="border-b border-[var(--md-sys-color-outline-variant)] last:border-0"
          >
            <button
              type="button"
              className="flex items-center gap-4 w-full px-4 py-4 hover:bg-[var(--md-sys-color-surface-container-high)] transition-colors text-left"
              onClick={() => toggleExpand(p.id)}
              aria-expanded={isExpanded}
            >
              <Icon
                name={isExpanded ? "expand_less" : "expand_more"}
                size={24}
                className="text-[var(--md-sys-color-on-surface-variant)] shrink-0"
                aria-hidden
              />
              <div className="flex-1 min-w-0">
                <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
                  {p.code}
                </p>
                <p className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)] truncate">
                  {p.name}
                  {p.level ? ` · ${p.level}` : ""}
                </p>
              </div>
              <span className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)] mr-4 shrink-0">
                {p.courseList.length} course{p.courseList.length !== 1 ? "s" : ""}
              </span>
              {p.averageScore !== null ? (
                <ScoreRing size={48} score={p.averageScore} />
              ) : (
                <div className="size-12 rounded-full border-2 border-[var(--md-sys-color-outline-variant)] flex items-center justify-center shrink-0">
                  <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">—</span>
                </div>
              )}
            </button>

            {isExpanded && (
              <ul className="pl-12 pb-2">
                {p.courseList.length === 0 ? (
                  <li className="px-4 py-3 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                    No courses in this programme.
                  </li>
                ) : (
                  p.courseList.map((c) => (
                    <li key={c.id}>
                      <ListRow
                        href={`/workspace/coursefiles?course=${c.id}`}
                        icon="menu_book"
                        primary={`${c.code} — ${c.name}`}
                        secondary={c.credits ? `${c.credits} credits` : undefined}
                      />
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
