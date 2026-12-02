/** Pure helpers for long-form generation: completeness checks and duplicate-free continuation merging. */

export const wordCount = (text: string): number => (text.trim() ? text.trim().split(/\s+/).length : 0);

/** Provider finish reasons that mean "the output limit was hit" (Anthropic: max_tokens; OpenAI-compatible: length). */
export function isTruncatedFinish(reason: string | null | undefined): boolean {
  return ["max_tokens", "length", "max_output_tokens", "model_context_window_exceeded"].includes((reason ?? "").toLowerCase());
}

export interface Assessment {
  complete: boolean;
  /** Why the text cannot be accepted yet. */
  problems: string[];
  /** True when the model was cut off and a continuation (not a retry from scratch) is the right fix. */
  needsContinuation: boolean;
}

/** Heuristic completeness check used before a section is marked completed. */
export function assessSection(input: { text: string; finishReason: string | null; minWords: number }): Assessment {
  const text = input.text.trim();
  const problems: string[] = [];
  let needsContinuation = false;
  if (!text) return { complete: false, problems: ["The model returned no text."], needsContinuation: false };
  if (isTruncatedFinish(input.finishReason)) {
    problems.push("The output limit was reached (response truncated).");
    needsContinuation = true;
  }
  const lines = text.split("\n");
  const last = lines[lines.length - 1]!.trim();
  const inTable = last.startsWith("|");
  const fences = (text.match(/^```/gm) ?? []).length;
  if (fences % 2 === 1) {
    problems.push("A code block is left open.");
    needsContinuation = true;
  }
  if (!inTable && !/[.!?:;)\]"”’*_`>…]$/.test(last) && !/^(#{1,6}\s|[-*]\s|\d+[.)]\s)/.test(last)) {
    problems.push("The text ends in the middle of a sentence.");
    needsContinuation = true;
  }
  if (/^(#{1,6}\s.*)$/.test(last)) {
    problems.push("The text ends with a heading and no content.");
    needsContinuation = true;
  }
  if (wordCount(text) < input.minWords) problems.push(`Too short (${wordCount(text)} words; at least ${input.minWords} expected).`);
  return { complete: problems.length === 0, problems, needsContinuation };
}

/**
 * Append a continuation to existing text without repeating what the model restated: removes the longest
 * suffix/prefix overlap (≥ 25 characters), and a restated last sentence.
 */
export function mergeContinuation(existing: string, addition: string): string {
  const base = existing.replace(/\s+$/, "");
  let add = addition.replace(/^\s+/, "");
  if (!add) return base;
  const maxK = Math.min(base.length, add.length, 800);
  for (let k = maxK; k >= 25; k--) {
    if (base.endsWith(add.slice(0, k))) {
      add = add.slice(k);
      break;
    }
  }
  // The model restated the final (cut) sentence: drop it from the addition if it starts with the same words.
  const lastSentence = base.split(/(?<=[.!?])\s+/).pop() ?? "";
  if (lastSentence.length >= 40 && add.startsWith(lastSentence.slice(0, Math.min(lastSentence.length, 60)))) add = add.slice(lastSentence.length).replace(/^\s+/, "");
  if (!add) return base;
  const glue = /[\s(\[\-–—]$/.test(base) || /^[\s.,;:!?)\]]/.test(add) || add.startsWith("\n") ? "" : /[.!?:]$/.test(base) ? "\n\n" : " ";
  return `${base}${glue}${add}`;
}

/** Remove exact duplicate long paragraphs (keeps the first occurrence). */
export function dedupeParagraphs(text: string): string {
  const seen = new Set<string>();
  return text
    .split(/\n{2,}/)
    .filter((p) => {
      const key = p.trim().toLowerCase().replace(/\s+/g, " ");
      if (key.length < 80) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join("\n\n");
}

/** Provider errors worth retrying (rate limits, timeouts, 5xx, connection problems). */
export function isRetryable(err: unknown): boolean {
  const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : undefined;
  if (status !== undefined) return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
  const name = (err as { name?: string })?.name ?? "";
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return /connection|timeout|timed out|econnreset|network|fetch failed|overloaded/.test(`${name} ${msg}`.toLowerCase());
}

/** Authentication/permission problems: retrying cannot help and the user must act. */
export function isAuthFailure(err: unknown): boolean {
  const status = (err as { status?: unknown })?.status;
  return status === 401 || status === 403;
}
