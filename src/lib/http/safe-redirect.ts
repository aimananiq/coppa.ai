/**
 * Return `value` only if it is a same-origin relative path; otherwise `fallback`.
 * Rejects protocol-relative ("//x"), backslash ("/\x") and control-character tricks.
 */
export function safeRedirectPath(value: unknown, fallback = "/workspace"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}
