# Token-limit and truncation recovery

What the engine does when a response is cut off or a call fails (all covered by unit tests with a fake provider and by e2e fault
injection against the mock API):

| Situation | Detection | Action |
|---|---|---|
| Output limit hit | finish reason `max_tokens` (Anthropic) / `length` (OpenAI-compatible) | save the valid text, send a smaller continuation request (last ~1,500 characters as anchor, `continuationMaxTokens`), remove overlap/restated sentence, checkpoint, validate again; up to `maxContinuations` |
| Unfinished text without a finish reason | ends mid-sentence, open code fence, trailing heading | same continuation path |
| Too short | fewer words than 40% of the target | regenerate from scratch (attempt counted) |
| Empty / reasoning-only answer | no text | retry, then fail with “The model returned no text” |
| Rate limit / timeout / 5xx / connection | status 429/408/409/425/5xx, connection errors | exponential backoff (max 8 s), bounded attempts |
| Authentication / permission | 401/403 | fail immediately (retrying cannot help), message points to Settings → AI, no key material |
| Provider refusal | refusal event | fail with a clear message |
| Invalid structured output | schema validation | fall back to plain JSON text, validate; bounded retries |
| Budget reached | `tokens_used ≥ budgetTokens` | stop as *partial*, keep everything |
| Worker crash | run lease expires | next run resumes from the saved checkpoint |

Context management: the engine never sends the whole book. A section request contains the blueprint chapter, the chapter's
section list, summaries of earlier chapters (≤ 3,500 characters; newest in full, older shortened), the glossary (≤ 2,500
characters) and the tail of the previous section (≤ 1,200 characters). A chapter summary + key terms call runs after each chapter
(deterministic fallback if it fails, so continuity never blocks the book).

Not done yet: per-model context-window/maximum-output discovery (the engine uses configured budgets, not provider limits), and
automatic shrinking of the request when a provider reports a context overflow.
