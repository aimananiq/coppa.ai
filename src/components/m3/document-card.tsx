import { cn } from "@/lib/utils";
import { Icon } from "./icon";
import { ScoreBand } from "./score-band";
import { Button } from "./button";
import { IconButton } from "./icon-button";

interface DocumentCardProps {
  title: string;
  pages?: number;
  score: number;
  typeIcon: string;
  onOpen?: () => void;
  onDownloadDocx?: () => void;
  onDownloadPdf?: () => void;
  onRegenerate?: () => void;
  className?: string;
}

function accentColor(score: number): string {
  if (score >= 90) return "var(--md-score-excellent)";
  if (score >= 70) return "var(--md-score-good)";
  return "var(--md-score-attention)";
}

export function DocumentCard({
  title,
  pages,
  score,
  typeIcon,
  onOpen,
  onDownloadDocx,
  onDownloadPdf,
  onRegenerate,
  className,
}: DocumentCardProps) {
  const lowScore = score < 70;
  const accent = accentColor(score);

  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-[12px] bg-[var(--md-sys-color-surface-container)] p-4",
        "border-l-4 transition-colors duration-150",
        lowScore ? "ring-1 ring-[var(--md-sys-color-error)]" : "",
        className,
      )}
      style={{ borderLeftColor: accent }}
    >
      {/* Top row: type icon + title + score band */}
      <div className="flex items-start gap-3">
        {/* Type icon in circle */}
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
          style={{
            backgroundColor: "var(--md-sys-color-primary-container)",
            color: "var(--md-sys-color-on-primary-container)",
          }}
        >
          <Icon name={typeIcon} size={20} />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)] truncate">
            {title}
          </p>
          {pages != null && (
            <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              {pages} {pages === 1 ? "page" : "pages"}
            </p>
          )}
        </div>

        <ScoreBand score={score} className="shrink-0" />
      </div>

      {/* Score progress bar */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
          <span>Quality score</span>
          <span className="font-medium" style={{ color: accent }}>
            {score}
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-[var(--md-sys-color-outline-variant)] overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${score}%`, backgroundColor: accent }}
            role="progressbar"
            aria-valuenow={score}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Quality score: ${score} out of 100`}
          />
        </div>
      </div>

      {/* Action row */}
      <div className="flex items-center gap-1 flex-wrap">
        {onOpen && (
          <Button variant="tonal" size="small" onClick={onOpen} icon="open_in_new">
            Open
          </Button>
        )}
        {onDownloadDocx && (
          <Button variant="text" size="small" onClick={onDownloadDocx} icon="download">
            DOCX
          </Button>
        )}
        {onDownloadPdf && (
          <Button variant="text" size="small" onClick={onDownloadPdf} icon="picture_as_pdf">
            PDF
          </Button>
        )}
        {onRegenerate && (
          <div className="ml-auto">
            <IconButton
              icon="refresh"
              label="Regenerate document"
              onClick={onRegenerate}
            />
          </div>
        )}
      </div>
    </div>
  );
}
