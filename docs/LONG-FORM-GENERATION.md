# Long-form generation engine

Design rules implemented in `src/lib/generation/engine.ts`:
1. **Never one giant request.** Plan → chapter → section, each persisted before the next starts.
2. **State lives in the database** (`textbooks`, `textbook_chapters`, `textbook_sections`); the engine holds none, so any worker can resume.
3. **Idempotent and resumable.** A completed section is never regenerated unless the user resets it; a failed/partial section keeps
   its saved text and is continued, not restarted.
4. **One runner per book** (lease), safe against double clicks, retries and re-delivered jobs.
5. **Honest status.** `completed` only when every chapter is completed; otherwise `partial`/`failed`/`paused`/`cancelled` with a
   stored reason. Progress is counted from rows (sections done / total), never estimated.
6. **Provider-neutral.** The engine depends on `LlmProvider` (Anthropic or any OpenAI-compatible provider); structured output when
   supported, else plain JSON text validated by Zod. Section calls use `maxTokens` (Anthropic `max_tokens`; OpenAI
   `max_completion_tokens`; others `max_tokens`).
7. **Testable.** The `GenStore` interface has a Supabase implementation (worker) and an in-memory one (unit tests with a fake provider).

Job states: textbook `planning → planned → generating → completed | partial | paused | cancelled | failed`; chapter/section
`pending → generating → completed | failed`.
