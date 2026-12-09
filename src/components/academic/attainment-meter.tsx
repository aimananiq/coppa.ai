import { Icon } from "@/components/m3/icon";
import { cn } from "@/lib/utils";

type Status = "met" | "not_met" | "threshold_not_set" | "target_not_set" | "no_data";

const STATUS: Record<Status, { label: string; icon: string; tone: string }> = {
  met: { label: "Met", icon: "check_circle", tone: "text-primary" },
  not_met: { label: "Not met", icon: "cancel", tone: "text-destructive" },
  threshold_not_set: { label: "Threshold not set", icon: "radio_button_unchecked", tone: "text-muted-foreground" },
  target_not_set: { label: "Target not set", icon: "radio_button_unchecked", tone: "text-muted-foreground" },
  no_data: { label: "No data", icon: "radio_button_unchecked", tone: "text-muted-foreground" },
};

/** Status shown as icon + label (never colour alone). */
export function StatusLabel({ status }: { status: Status }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap", s.tone)}>
      <Icon name={s.icon} size={18} aria-hidden /> {s.label}
    </span>
  );
}

/**
 * Meter: share of students attaining, against the target. Fill carries state (accent = met,
 * danger = not met, neutral otherwise); the track is a lighter step of the same hue; the target is a tick.
 */
export function AttainmentMeter({ rate, target, status, name }: { rate: number | null; target: number | null; status: Status; name: string }) {
  const fill = status === "met" ? "bg-primary" : status === "not_met" ? "bg-destructive" : "bg-muted-foreground/60";
  const track = status === "met" ? "bg-primary/15" : status === "not_met" ? "bg-destructive/15" : "bg-muted";
  const label =
    rate === null
      ? `${name}: attainment not available (${STATUS[status].label.toLowerCase()})`
      : `${name}: ${rate}% of students attained${target !== null ? `, target ${target}%` : ""} — ${STATUS[status].label}`;
  return (
    <div role="img" aria-label={label} title={label} className={cn("relative h-2 w-full min-w-24 rounded-full", track)}>
      {rate !== null && <div className={cn("h-2 rounded-full", fill)} style={{ width: `${Math.max(0, Math.min(100, rate))}%` }} />}
      {target !== null && (
        <div className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground/70" style={{ left: `calc(${target}% - 1px)` }} aria-hidden />
      )}
    </div>
  );
}
