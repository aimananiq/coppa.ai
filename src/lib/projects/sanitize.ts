/** Control characters, line/paragraph separators and zero-width/bidi controls: never allowed in names or context strings. */
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}​-‏‪-‮⁦-⁩﻿]+/gu;

/** Collapse any control/line-break characters to a single space (prompt-injection hygiene for data fields). */
export function singleLine(text: string): string {
  return text.replace(CONTROL, " ").replace(/\s+/g, " ").trim();
}

/** File name from the client: no paths, no control characters, bounded. */
export function sanitizeFileName(name: string): string {
  const base = singleLine(name.split(/[\\/]/).pop() ?? "");
  return (base || "document").slice(0, 200);
}

/** Remove NUL characters from every string in a JSON-like value (Postgres jsonb rejects \u0000). */
export function stripNul<T>(value: T): T {
  if (typeof value === "string") return value.replace(/\u0000/g, " ") as T;
  if (Array.isArray(value)) return value.map(stripNul) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripNul(v)])) as T;
  return value;
}
