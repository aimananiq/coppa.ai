import Link from "next/link";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";
import { ScoreRing } from "./score-ring";
import { ScoreBand } from "./score-band";

interface CoursefileCardProps {
  id: string;
  code: string;
  name: string;
  score: number;
  docsAt90: number;
  totalDocs: number;
  updatedAt: string | Date;
  className?: string;
}

function formatDate(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
}

export function CoursefileCard({
  id,
  code,
  name,
  score,
  docsAt90,
  totalDocs,
  updatedAt,
  className,
}: CoursefileCardProps) {
  const isGenerating = score < 0;
  const displayScore = isGenerating ? 0 : score;
  const progressPct = totalDocs > 0 ? Math.round((docsAt90 / totalDocs) * 100) : 0;
  const lowScore = !isGenerating && displayScore < 70;

  return (
    <Link
      href={`/workspace/coursefiles/${id}`}
      className={cn(
        "group flex flex-col gap-4 rounded-[12px] p-4",
        "bg-[var(--md-sys-color-surface-container)]",
        "hover:bg-[var(--md-sys-color-surface-container-high)]",
        "transition-colors duration-150",
        "hover-lift",
        isGenerating
          ? "ring-1 ring-[var(--md-sys-color-primary)]"
          : lowScore
            ? "ring-1 ring-[var(--md-sys-color-error)]"
            : "",
        className,
      )}
    >
      {/* Top row: code + name + ring */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[16px] leading-[24px] font-bold text-[var(--md-sys-color-on-surface)] truncate">
            {code}
          </span>
          <span className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)] line-clamp-2">
            {name}
          </span>
        </div>
        {isGenerating ? (
          <div className="size-[72px] shrink-0 flex items-center justify-center">
            <Icon name="progress_activity" size={40} className="text-[var(--md-sys-color-primary)] animate-spin" />
          </div>
        ) : (
          <ScoreRing score={displayScore} size={72} className="shrink-0" />
        )}
      </div>

      {/* Score band */}
      <div className="flex flex-col gap-1">
        <span className="text-[11px] leading-[16px] font-medium tracking-[0.5px] uppercase text-[var(--md-sys-color-on-surface-variant)]">
          {isGenerating ? "Status" : "MQA compliance"}
        </span>
        {isGenerating ? (
          <div className="rounded-[8px] bg-[var(--md-sys-color-primary-container)] px-3 py-1">
            <span className="text-[13px] leading-[18px] font-medium text-[var(--md-sys-color-on-primary-container)]">
              Generating…
            </span>
          </div>
        ) : (
          <ScoreBand score={displayScore} />
        )}
      </div>

      {/* Progress bar — hidden when no document data yet */}
      {totalDocs > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
            <span>Docs at 90%+</span>
            <span>
              {docsAt90}/{totalDocs}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--md-sys-color-outline-variant)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--md-sys-color-primary)] transition-[width] duration-300"
              style={{ width: `${progressPct}%` }}
              aria-label={`${progressPct}% of documents at 90 or above`}
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            />
          </div>
        </div>
      )}

      {/* Footer: date */}
      <div className="flex items-center gap-1.5 text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
        <Icon name="calendar_today" size={18} />
        <span>Updated {formatDate(updatedAt)}</span>
      </div>
    </Link>
  );
}
