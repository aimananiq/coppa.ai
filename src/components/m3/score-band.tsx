import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface ScoreBandProps {
  score: number;
  className?: string;
}

export function ScoreBand({ score, className }: ScoreBandProps) {
  let label: string, icon: string, bg: string, text: string;
  if (score >= 90) { label = "Excellent"; icon = "check_circle"; bg = "var(--md-score-excellent-container)"; text = "var(--md-score-excellent-on)"; }
  else if (score >= 70) { label = "Good, can improve"; icon = "info"; bg = "var(--md-score-good-container)"; text = "var(--md-score-good-on)"; }
  else { label = "Needs attention"; icon = "warning"; bg = "var(--md-score-attention-container)"; text = "var(--md-score-attention-on)"; }

  return (
    <span className={cn("inline-flex h-7 items-center gap-1 rounded-[8px] px-[10px] pl-[6px] whitespace-nowrap text-[12px] leading-[16px] font-medium tracking-[0.5px]", className)} style={{ backgroundColor: bg, color: text }}>
      <Icon name={icon} size={18} />
      {label}
    </span>
  );
}
