/** Shared formatting utilities used across admin pages and components. */

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
const dateOnlyFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

/** Format an ISO date string as "12 Dec 2026, 10:34" */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try { return dateFmt.format(new Date(iso)); } catch { return "—"; }
}

/** Format an ISO date string as "12 Dec 2026" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try { return dateOnlyFmt.format(new Date(iso)); } catch { return "—"; }
}

/** Format a token count with K/M suffix: 1234567 → "1.2M" */
export function formatTokens(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

/** Format milliseconds as "Xm Ys" */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "—";
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

/** Format MYR cost: 0.1234 → "RM 0.12" */
export function formatMyr(n: number | null | undefined): string {
  if (n == null) return "—";
  return `RM ${n.toFixed(2)}`;
}
