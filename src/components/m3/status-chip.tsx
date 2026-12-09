import { cn } from "@/lib/utils";
import { Icon } from "./icon";

type StatusVariant = "completed" | "processing" | "needs-review" | "failed" | "connected" | "needs-attention" | "not-configured";

interface StatusChipProps {
  variant: StatusVariant;
  className?: string;
}

const STATUS_CONFIG: Record<StatusVariant, { label: string; icon: string; bg: string; text: string }> = {
  completed: { label: "Completed", icon: "check_circle", bg: "var(--md-sys-color-secondary-container)", text: "var(--md-sys-color-on-secondary-container)" },
  processing: { label: "Processing", icon: "progress_activity", bg: "var(--md-sys-color-secondary-container)", text: "var(--md-sys-color-on-secondary-container)" },
  "needs-review": { label: "Needs review", icon: "rate_review", bg: "var(--md-score-good-container)", text: "var(--md-score-good-on)" },
  failed: { label: "Failed", icon: "error", bg: "var(--md-sys-color-error-container)", text: "var(--md-sys-color-on-error-container)" },
  connected: { label: "Connected", icon: "check_circle", bg: "var(--md-score-excellent-container)", text: "var(--md-score-excellent-on)" },
  "needs-attention": { label: "Needs attention", icon: "warning", bg: "var(--md-score-attention-container)", text: "var(--md-score-attention-on)" },
  "not-configured": { label: "Not configured", icon: "settings", bg: "var(--md-sys-color-surface-container-highest)", text: "var(--md-sys-color-on-surface-variant)" },
};

export function StatusChip({ variant, className }: StatusChipProps) {
  const c = STATUS_CONFIG[variant];
  return (
    <span className={cn("inline-flex h-7 items-center gap-1 rounded-[8px] px-[10px] pl-[6px] whitespace-nowrap text-[12px] leading-[16px] font-medium tracking-[0.5px]", className)} style={{ backgroundColor: c.bg, color: c.text }}>
      <Icon name={c.icon} size={18} />
      {c.label}
    </span>
  );
}
