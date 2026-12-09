import { cn } from "@/lib/utils";

interface ScoreRingProps {
  score: number;
  size?: 28 | 40 | 48 | 72 | 128;
  className?: string;
}

function scoreColor(score: number): string {
  if (score >= 90) return "var(--md-score-excellent)";
  if (score >= 70) return "var(--md-score-good)";
  return "var(--md-score-attention)";
}

const fontSizes: Record<number, string> = {
  28: "9px", 40: "12px", 48: "14px", 72: "24px", 128: "36px",
};

export function ScoreRing({ score, size = 72, className }: ScoreRingProps) {
  const color = scoreColor(score);
  const showNumber = size >= 40;

  return (
    <div role="img" aria-label={`Quality score: ${score} out of 100`} className={cn("relative shrink-0", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="18" cy="18" r="15.9155" fill="none" stroke="var(--md-sys-color-outline-variant)" strokeWidth={size <= 48 ? 5 : 3} />
        <circle className="ring" cx="18" cy="18" r="15.9155" fill="none" stroke={color} strokeWidth={size <= 48 ? 5 : 3} strokeLinecap="round" pathLength={100} strokeDasharray={`${score} 100`} />
      </svg>
      {showNumber && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ fontSize: fontSizes[size], lineHeight: 1.2, fontWeight: 400 }}>
          {score}
        </div>
      )}
    </div>
  );
}
