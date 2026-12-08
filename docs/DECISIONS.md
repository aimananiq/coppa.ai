# Architecture Decision Records — Coursefile.ai

## ADR-001 Next.js 16 App Router + pnpm (2026-12-01) — Accepted
**Context:** Need SSR, server actions, streaming and route handlers in one TypeScript codebase.
**Decision:** Next.js 16.4.6, React 19.3, TypeScript 5 strict, pnpm 12. `src/proxy.ts` (Next 16 rename of
middleware). **Consequences:** Must consult bundled docs in `node_modules/next/dist/docs` for changed APIs.
TypeScript 7 (native) was available but not adopted yet: ecosystem (typescript-eslint, Next type plugin)
compatibility unproven.

## ADR-002 Supabase as system of record and security boundary (2026-12-01) — Accepted
**Decision:** Postgres RLS enforces tenancy and roles; app-level RBAC mirrors it for UX. Membership helpers are
SECURITY DEFINER with empty `search_path`. Institution creation via RPC to solve the first-owner bootstrap.
**Consequences:** Every policy needs pgTAP tests; RBAC and RLS must be changed together.

## ADR-003 Official Anthropic SDK behind a provider adapter instead of Vercel AI SDK (2026-12-01) — Accepted
**Context:** Brief allows "Vercel AI SDK or compatible provider adapters". **Decision:** Use `@anthropic-ai/sdk`
directly behind our own `LlmProvider` interface. **Why:** first-class access to current Claude features
(effort control, server-side refusal fallbacks, prompt caching, structured outputs) without an abstraction lag;
our interface keeps the app vendor-neutral. **Consequences:** Adding another vendor = one adapter file.

## ADR-004 Cache Components disabled for now (2026-12-01) — Accepted
**Context:** `create-next-app` 16.4 enables `cacheComponents` + `partialPrefetching`. Nearly all routes are
session- and tenant-scoped. **Decision:** Disable; revisit for public/marketing pages and shared reference data
in Phase 4. **Consequences:** Simpler auth code (no Suspense-wrapping of every cookie read).

## ADR-005 Default model claude-opus-5-5, configurable (2026-12-01) — Accepted
**Decision:** `COPPA_AI_MODEL` (default `claude-opus-5-5`), `COPPA_AI_EFFORT` (default `medium`). Server-side
fallbacks enabled. **Consequences:** Cost/latency tuning per route is an eval-driven Phase 2 task.

## ADR-006 Deterministic JARVIS router in Phase 0 (2026-12-01) — Accepted
**Decision:** Keyword scoring router (testable, zero latency/cost); ties stay with JARVIS. LLM planner deferred
to Phase 2 with a labelled routing eval set. **Consequences:** Some phrasing will route to JARVIS rather than a
specialist; JARVIS still answers.

## ADR-007 pgvector with 1024-dim embeddings; embedding provider TBD (2026-12-01) — Proposed
**Context:** Anthropic does not offer an embeddings endpoint. **Decision:** Schema uses `vector(1024)` + HNSW
cosine index; the embedding provider (e.g. Voyage AI or a self-hosted model) is chosen in Phase 3 with human
approval because it sends tenant documents to another processor. **Consequences:** Dimension may change via
migration if the chosen model differs.

## ADR-008 Rulesets are data with citations; validators are parameter-driven (2026-12-01) — Accepted
**Decision:** No regulator constant lives in code. Unknown values are `null` → `[TO VERIFY]`. Verified rulesets
are immutable. **Consequences:** Some checks (e.g. SLT totals) are inactive until a QA officer supplies and
verifies the constant — by design.

## ADR-009 Immutable document versions with optimistic concurrency (2026-12-01) — Accepted
**Decision:** Each save inserts `document_versions(version = n+1)`; client sends `baseVersion`; unique
constraint guards races. **Consequences:** Full history and auditability; storage grows with saves (acceptable;
compaction/retention policy later).

## ADR-010 BullMQ worker for heavy/async work (2026-12-01) — Accepted
**Decision:** Exports (and later ingestion/embeddings) run in a separate worker process via Redis. Direct
synchronous export remains for small documents. **Consequences:** Worker must be deployed on a long-running host.

## ADR-011 Local Supabase ports shifted to 553xx (2026-12-01) — Accepted
**Context:** Default 543xx ports were already in use on the development machine. **Decision:** Use 553xx.

## ADR-012 Knowledge base on Postgres full-text search; embeddings deferred (2026-12-01) — Accepted
**Context:** Phase 3 needs retrieval over institution documents. Anthropic has no embeddings endpoint; any
embedding provider becomes a new processor of tenant documents, which ADR-007 reserves for human approval, and
no provider was chosen. **Decision:** Ship retrieval on Postgres FTS (`tsvector` with the `simple` configuration
so English and Malay are both indexed without stemming), an OR query of distinctive terms
(`buildSearchQuery`), `ts_rank_cd` ranking, top-5 passages. Text never leaves Supabase except the passages
relevant to a request, sent to the already-approved AI provider. `knowledge_chunks.embedding` stays nullable
so hybrid (FTS + vector) retrieval can be added when a provider is approved. **Consequences:** No semantic
matching (synonyms/paraphrases/cross-language queries miss); no stemming. Retrieval quality must be measured
with a labelled retrieval set before and after adding embeddings.

## ADR-013 Review workflow enforced in the database (2026-12-01) — Accepted
**Decision:** Document status and approval columns can only change inside SECURITY DEFINER workflow functions
(guarded by a trigger and a transaction-local `coppa.workflow` setting). Separation of duties: the author and
the submitter cannot approve. Documents under review are locked; editing an approved document returns it to
draft while keeping `approved_version` and the review history. **Consequences:** Any new status transition must
be added as a workflow function with pgTAP tests.

## ADR-014 Rate limiting: Redis fixed window with in-memory fallback (2026-12-01) — Accepted
**Decision:** `src/lib/rate-limit.ts` — atomic INCR+EXPIRE Lua script on a dedicated fail-fast Redis client; if Redis
is unreachable, a per-process memory window applies (protection degrades, requests never hang). Buckets: chat,
draft, uploads, imports, invitations (per user); sign-in (per address+email); sign-up (per address).
**Consequences:** Behind a proxy, `X-Forwarded-For` must be trustworthy. E2E global setup clears `rl:*` keys.

## ADR-015 Nonce-based CSP via proxy; no runtime-injected styles (2026-12-01) — Accepted
**Decision:** Per-request nonce + `strict-dynamic` for scripts; nonced `<style>` in production; `style-src-attr
'unsafe-inline'` for React/editor style attributes. Libraries must not inject `<style>` at runtime (nonces change on
client navigation) — Tiptap's base CSS is shipped in `globals.css` with `injectCSS: false`.
**Consequences:** All pages render dynamically (already the case). New UI libraries must be checked by `csp.spec.ts`.

## ADR-016 Two-factor authentication with database enforcement (2026-12-01) — Accepted
**Decision:** Supabase TOTP. Any enrolled user must reach aal2 (proxy + sign-in action + DAL). Institutions may
require 2FA for owners/admins; `has_role()` withholds owner/admin rights from aal1 sessions under that policy, and
only an aal2 owner can change it. The setup page lives at `/account/security`, outside the workspace gate.
**Consequences:** Server-action redirects render inside the POST (no proxy pass), so checks must live in the DAL —
found by e2e. Recovery codes are not implemented (Supabase TOTP has none); owners should enrol two authenticators.

## ADR-017 Email over standard SMTP via the job queue (2026-12-01) — Accepted
**Decision:** nodemailer SMTP (provider-neutral; Mailpit locally), queued on BullMQ with retries and an inline
fallback; notifications never block or fail the user's action. Templates are plain text + escaped HTML; links use
`NEXT_PUBLIC_APP_URL`. **Consequences:** Choosing a provider is configuration only (LAUNCH.md D4).

## ADR-018 Account deletion keeps institutional records (2026-12-01) — Accepted
**Decision:** Deleting a user removes login, profile, memberships and private conversations; references in
institutional records become NULL ("Former member"). Guards allow only nulling references to deleted users.
The sole owner cannot be deleted (DB trigger, with row lock). **Consequences:** Records remain auditable for
accreditation while personal identity is erased; export (`/api/account/export`) serves access requests.

## ADR-019 Bring-your-own AI key per institution; live model catalogue (2026-12-01) — Accepted
**Context:** Institutions should use and pay for their own Anthropic account, and pick any model.
**Decision:** Owners/admins save a key in Settings → AI; it is verified via the Models API, encrypted with
AES-256-GCM (server-only `COPPA_ENCRYPTION_KEY`, AAD = institution id, rotation via `…_PREVIOUS` + `pnpm ai:reseal`)
and readable only by the server (service role, after membership checks). The model list is the key's live Models
API result (retired excluded); each request sends only parameters the model declares (effort levels, max tokens,
structured outputs; server fallbacks only where supported). Members choose a model per chat unless an owner turns
that off. The operator's `ANTHROPIC_API_KEY` serves institutions without a key only in development or with
`COPPA_ALLOW_ENV_AI_KEY=true` (+ optional `COPPA_ENV_MODELS` allowlist). In production keys may only be sent to
`https://api.anthropic.com` (or loopback for tests). **Consequences:** No hard-coded model list to maintain;
losing `COPPA_ENCRYPTION_KEY` means owners re-enter keys.

## ADR-020 Multiple AI providers; one model picker (2026-12-01) — Accepted
**Context:** Institutions want to choose models from several vendors, not only Anthropic.
**Decision:** Eight providers: Anthropic (official Anthropic SDK) and OpenAI, Google Gemini, OpenRouter, Mistral,
Groq, DeepSeek, xAI through their OpenAI-compatible APIs with the official `openai` SDK (one adapter,
`src/lib/ai/openai-compatible.ts`). Base URLs are fixed in `src/lib/ai/providers.ts` — no user-supplied endpoints —
and may be overridden only to loopback in production (test doubles). One encrypted key per (institution, provider)
(AAD binds institution and provider). Models are referenced as `<provider>:<model id>`; each provider's live model
list (non-chat models filtered out) feeds one grouped Model menu in every chat and in Draft with AI. Non-Anthropic
structured drafting uses JSON mode plus the schema in the prompt, then Zod validation. **Consequences:** Adding an
OpenAI-compatible provider is a registry entry; Anthropic-only features (effort, server fallbacks) apply only to
Claude models; data leaves to whichever provider the user picks (PDPA/DPA: owner decision D5).

## ADR-021 Erase a user's generated files with the service role on account deletion (2026-12-01) — Accepted
**Context:** Generated files are private to their creator, but RLS (and Postgres applying SELECT policies to
DELETE … WHERE) hides files in institutions the user has left, so a user-scoped delete cannot erase them (GF-M2).
**Decision:** After re-authentication and the sole-owner check, account deletion lists `generated_files` rows with
`created_by = caller` using the service client and removes only paths under `<institution>/<caller>/` from the
`generated` bucket, before deleting the auth user. **Consequences:** One more reviewed service-client use (CLAUDE.md
rule 4); covered by the phase6 e2e test that checks the object is gone.

## ADR-022 Tool-using academic agents, runtime skills and an in-process document engine (2026-12-01) — Accepted
**Context:** Agents must calculate, validate, look up records and produce real files instead of describing them.
**Decision:** (1) Runtime skills: `src/lib/agents/skills/<id>/SKILL.md` (YAML front matter validated with Zod; body
injected into the system prompt; cached by mtime, a broken edit keeps the last good version). (2) A provider-neutral
tool loop (`engine.server.ts`) over Anthropic tool use and OpenAI-compatible function calling, with Zod-validated
inputs, the agent's SKILL.md tool allowlist, budgets (8 rounds, 6 calls per round, 3 files and 2 consultations per
reply) and a tool-less retry for models that reject tools. (3) `consult_specialist` makes a real, tool-less,
one-level call to another agent. (4) Documents: pdfmake (pure JS, no Chromium in production images) for PDF, the
existing docx/ExcelJS exporters for DOCX/XLSX; every file is validated (signature, pages, extractable text) before it
is stored in the private `generated` bucket and shown. **Consequences:** Rendering runs in-process, bounded by size
caps (150k characters, long-word breaking); moving it to the worker is a follow-up if load requires it.

## ADR-023 Academic projects, structure-preserving document intelligence and dynamic skill modules (2026-12-02) — Accepted
**Context:** JEBAT must work from the user's existing Table 4 and supporting documents across sessions, without
flattening Excel grids or Word tables, and without loading every instruction into every request.
**Decision:** (1) `academic_projects` + `project_documents` + append-only `academic_project_context_versions`, private
to the creator (RLS), with a private `project-docs` bucket. The validated structured context (Zod) is the source of
truth; agents read/write it through tools (optimistic version check, audited). (2) Uploads are checked by content
(magic bytes, zip central-directory size guard), stored under id-only paths and processed by a BullMQ worker in a
heap-capped, time-limited thread into JSON (docx blocks incl. tables; xlsx sheets with cell grids, formulas, merged
ranges, hidden/protected flags; pdf pages; text). Status shown in the UI is the persisted status. Scanned PDFs and
legacy .doc/.xls are reported as unsupported/limited (no OCR/conversion infrastructure). (3) Classification is a
deterministic keyword scorer; uploads default to `unverified` and are never treated as official standards. (4) Skill
modules (`modules/<name>/SKILL.md`, triggers + project-state conditions) are selected per request from the last two
user messages (max 3). (5) The project state (document list, canonical Table 4, context summary) is injected into the
prompt each turn. **Consequences:** document text reaches the configured AI provider through `read_project_document`
(data-protection decision D5); extracted content is untrusted and framed as such.

## ADR-024 Database-backed generation engine for long documents (2026-12-02) — Accepted
**Context:** A textbook cannot be produced in one request; browsers close, workers restart, providers truncate or fail.
**Decision:** Plan → chapter → section as rows (`textbooks`, `textbook_chapters`, `textbook_sections`); a BullMQ job (single attempt)
drives a run under a database lease and checkpoints after every verified step; the engine (`src/lib/generation`) depends only on a
`GenStore` and an `LlmProvider`, so it is unit-tested with fakes. Users have narrow column grants (create, request pause/cancel/run, edit
text, reset a section to pending); status/blueprint/counters are worker-written. The worker uses the service role and decrypts
institution AI keys through the existing `loadAiConfig` (CLAUDE.md rule 4 exception, extended to the worker), after re-checking the
textbook's institution. The worker runs with `--conditions=react-server` to reuse server-only modules. Compilation runs in the web
process from persisted chapters with raised size limits. **Consequences:** reliable resume and honest progress; one more
service-role path to keep reviewed; compile time/size are bounded by caps; sections are generated sequentially for continuity.

## ADR-025 Built-in academic guidance as curated, versioned code records (2026-12-08) — Accepted
**Context:** Every agent needs MQA good-practice guidance with exact page citations, without loading the whole
document and without an embedding provider (B-3). **Decision:** Hand-written paraphrased records per source in
`src/lib/academic-intelligence/`, reviewed like code, searched by deterministic keyword scoring, returned only through
a tool that attaches the source's historical-status caveat. The PDF is not committed. **Consequences:** citations are
testable and cannot be mixed with tenant data; adding a source is manual; recall is limited to wording and keywords.
