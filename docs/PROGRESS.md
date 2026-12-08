# Progress — Coursefile.ai

## Academic intelligence enhancement (MR-CIIQ) — increment 1 (2026-12-08, branch `academic-intelligence`)

Delivered: page-cited MR-CIIQ records (docs/MR-CIIQ-KNOWLEDGE.md), tool `search_mqa_guidance` for all seven agents,
four shared skill modules, quality principles in the shared charter, a short guidance section in each SKILL.md.
Verification: `pnpm verify` clean with unit 250/250; `E2E_WORKER=1 pnpm test:e2e` 55/55; `pnpm test:db` 232/232.
Not verified with a live AI model.

| Brief phases | Status |
|---|---|
| 1 Audit | Partial: agent, skill, tool and engine paths reviewed |
| 2 Study of MR-CIIQ | Done |
| 3–4 Extraction, versioned repository | Done as code records; PDF not committed |
| 5 Runtime retrieval | Partial: keyword retrieval; no embeddings, no original passages |
| 16 Shared modular skills | Partial: 4 modules |
| 17–23 Per-agent enhancement | Partial: guidance rules only |
| 6–15 Engines (evidence, CQI, monitoring, review, benchmarking, gap, corrective action) | Not built (skill instructions only, no code or data model) |
| 24–26 Closed-loop review, reporting, database, UI | Not built |
| 27–30 Security review, 210-scenario evaluation, acceptance tests A–G | Not done |

## Phase 6 — Launch preparation (provider-neutral) · ✅ Complete locally (2026-12-01, branch `phase-6`)

### Delivered
- Email (SMTP, queued, Mailpit locally): invitations, security alerts (2FA on/off/reset, policy), review requested /
  decided — verified end to end in Mailpit.
- Admin-assisted 2FA reset for lost devices (aal2 admin, authority over all of the target's institutions, audited, emailed).
- Privacy: personal data export (JSON) and self-service account deletion that keeps institutional records.
- Containers verified: production `web` + `worker` images run against local Supabase (`SUPABASE_INTERNAL_URL`);
  found and fixed signed download URLs pointing at the internal address.
- `docs/LAUNCH.md`: owner decisions (hosting, region, SMTP, AI DPA, monitoring, billing, legal, SME) and go-live steps.
- Security review: 1 medium, 4 low — fixed with regression tests.

### Verification evidence (final run)
| Check | Result |
|---|---|
| Lint / types | 0 errors |
| Unit | **142/142** |
| Database (pgTAP) | **160/160** (10 files) |
| E2E (`E2E_WORKER=1`, `HEALTH_CHECK_TOKEN`) | **40/40**, two consecutive runs |
| E2E against production containers (:3300) | public, workspace, CSP, review/knowledge flows passed |
| `pnpm audit --prod` | no known vulnerabilities |

### Added on request: bring-your-own AI key + all models
Settings → AI (encrypted key, live model catalogue, defaults, members' model choice), model picker in every chat
and in Draft with AI. First end-to-end coverage of successful AI replies and drafts via a mock Anthropic API.
Security review: 2 medium, 3 low — fixed. Totals now: unit 156, pgTAP 171, e2e 42 (two consecutive runs).

### Added on request: multiple AI providers
Anthropic, OpenAI, Google Gemini, OpenRouter, Mistral, Groq, DeepSeek and xAI keys in Settings → AI; every model
from every connected provider in one grouped Model menu (chat and Draft with AI). E2E covers four providers via the
mock API (chat replies, JSON drafting, key rejection, removal). Not yet exercised against the real provider APIs —
needs real keys (each provider's model listing and chat endpoint follow their published OpenAI-compatible APIs).

### Academic agent enhancement — Stage A (2026-12-01)
Runtime SKILL.md + loader for all 7 agents; typed tool registry and tool loop (Anthropic + OpenAI-compatible);
deterministic academic tools; real PDF/DOCX/XLSX engine with validation, private storage, library and authorised
downloads; export any answer; real cross-agent consultation; chat UI (activity, file cards, starters, live history).
Fixed: duplicated message / endless "Thinking…" with reasoning-only models; History not updating. Security review
GF-M1/M2/L1/L2 fixed, L3 accepted. Tests: unit 186, pgTAP 192, e2e 45 (×2). Details: ACADEMIC-AGENT-ENHANCEMENT.md.
Open: Stage B list in that document. One pgTAP run printed FAIL without a failing assertion; not reproducible in 4
reruns — watch in CI.

### JEBAT enhancement — Stage 1 (2026-12-02)
Academic projects, upload/processing/classification of Word/Excel/PDF/text files with structure preserved, versioned
project memory, project tools, dynamic skill modules, JEBAT identity + onboarding, Project panel UI. Security review AP-H1…L3 fixed. Tests: unit 198,
pgTAP 212, e2e 50 (×2). NOT built yet (Stage 2+): template-preserving Table 4 writer, Textbook Studio and generation
job engine, dedicated generators for the other nine deliverables, coursefile workflow, version comparison/dependency
tracking, OCR. Status table: docs/JEBAT-INTELLIGENCE.md.

### JEBAT enhancement — Stage 2 (2026-12-02)
Persistent generation engine and Textbook Studio: textbooks/chapters/sections with checkpoints, truncation recovery and resume,
pause/cancel/budget, continuity memory, PDF/DOCX compilation (incomplete editions labelled), chat tools and Studio UI. Worker now runs
with `--conditions=react-server`; e2e uses its own worker/queue prefix. Security review TB-1…TB-10 fixed. Tests: unit 222, pgTAP 232, e2e 54 (×2). Not validated with real AI
providers. Still open: other dedicated generators (JSU, CQI, lesson plan…), coursefile workflow, template-preserving Table 4 writer, OCR,
version comparison/dependency tracking (docs/JEBAT-INTELLIGENCE.md).

### Blocked on owner decisions
See docs/LAUNCH.md §1 (D1–D10). No deployment has been performed.

## Phase 5 — Localhost readiness & hardening · ✅ Complete for local use (2026-12-01, branch `phase-5`)

### Delivered
- Localhost: `pnpm setup:local` (Docker check, Supabase, Redis, `.env.local` with 0600), `pnpm db:seed [--reset]`
  (demo institution, 4 role logins, curriculum, attainment, document; refuses non-local URLs), `pnpm dev:all`
  (web + worker), `pnpm db:backup`, deep health check, `pnpm load:test`, troubleshooting guide (DEPLOYMENT.md).
- Hardening: rate limiting (ADR-014), nonce-based CSP with zero violations across key pages (ADR-015), TOTP 2FA with
  institution policy and **database enforcement of personal 2FA** (ADR-016), structured JSON logs, CI dependency audit.
- Security review: 1 high, 2 medium, 5 low — fixed (two production follow-ups recorded: H-10, H-11).
- Bugs found by tests while building: invite→accept blank page (redirect loop in server-action render), 2FA bypass
  via server-action redirect render, Tiptap runtime styles vs CSP after client navigation, flaky timing tests.

### Verification evidence (final run)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **136/136** |
| Database (pgTAP) | **144/144** (8 files) |
| E2E (`E2E_WORKER=1`, `HEALTH_CHECK_TOKEN` set, desktop + mobile) | **36/36**, two consecutive runs |
| E2E against `pnpm dev:all` (public, CSP, 2FA) | passed |
| Load (local prod build, 20 concurrent, 15 s) | 1,323 req/s, p95 ≤ 25 ms, 0 errors (`/`, `/login`, `/api/health`) |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- Authenticated-page load testing; production-like infrastructure; live AI (no API key).
- 2FA recovery (no recovery codes) and security emails (no SMTP) — H-10.

## Phase 4 — CQI analytics, Bahasa Melayu, theming & accessibility · ✅ Complete (2026-12-01, branch `phase-4`)

### Delivered
- Attainment: per-course XLSX template; import aggregates in memory (no student data or file names stored);
  CLO/PLO attainment computed from score histograms with ruleset-configured threshold/target (null → shown as
  [TO VERIFY], never assumed); meter-list visualisation; CQI report document pre-filled with facts; agents receive
  the latest attainment summary as course context; delete/replace governed by roles.
- Bahasa Melayu for the app shell (type-checked dictionary), `<html lang>` follows locale; theme toggle
  (system/light/dark, no flash); reduced-motion support; sidebar scrolls on short screens (bug found by e2e).
- axe-core accessibility gate (WCAG 2.x A/AA serious+critical) on 14 pages × 2 themes — fixed avatar contrast and
  colour-only inline links.
- Security review: 1 high, 2 medium, 1 low — all fixed with regression tests; progressive-enhancement hardening.

### Verification evidence (final run, two consecutive e2e runs)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **125/125** |
| Database (pgTAP) | **131/131** (7 files) |
| E2E incl. accessibility (`E2E_WORKER=1`) | **31/31**, twice |
| Routing eval | 44/46 |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- Malay translations unreviewed by a native speaker; feature pages still English (see UI-UX.md coverage).
- Accessibility gate excludes moderate/minor issues; no screen-reader manual test yet.
- Programme-level PLO attainment across multiple courses is not aggregated yet (course-level only) — method needs SME input.
- Institution-specific results layouts not supported (Coursefile.ai template only).
- Live AI (TUAH drafting CQI analysis) still unverified without an API key.

## Phase 3 — Review workflow & knowledge base · ✅ Complete (2026-12-01, branch `phase-3`)

### Delivered
- Review workflow enforced in the database: draft → in review (locked) → approved / changes requested; comments;
  reviewers approve the exact version they read; authors, submitters and editors cannot approve; editing an
  approved document returns it to draft (approval history and `approved_version` kept); dashboard queue
  "Awaiting your review"; exports labelled Approved only for the approved version.
- Knowledge base: PDF/DOCX/TXT/MD upload (≤10 MB, content-sniffed), worker extraction in an isolated
  memory-limited thread, chunking, Postgres full-text search (ADR-012), retry/delete, test search UI.
- Agents and drafting retrieve the top-5 institution passages, framed as untrusted data, cited as [S1]…;
  sources shown under replies.
- Security review: 2 high, 2 medium, 3 low — all fixed with regression tests.

### Verification evidence (final run)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **108/108** |
| Database (pgTAP) | **113/113** (6 files) |
| E2E (`E2E_WORKER=1`, desktop + mobile) | **24/24** (incl. real worker ingestion) |
| Routing eval | 44/46 (unchanged) |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- Agent answers with citations have **not** been observed with a live model (no API key).
- Retrieval quality is unmeasured: no labelled retrieval set yet; FTS has no semantic/cross-language matching.
- No OCR for scanned PDFs; no malware scanning of uploads (SECURITY H-9).
- Extraction isolation is a worker thread, not a separate process (H-8).

## Phase 2 — Templates, document checks & AI drafting · ✅ Complete (2026-12-01, branch `phase-2`)

### Delivered
- Versioned structural templates with the ruleset-style workflow (cited draft → QA verify → immutable → retire);
  "Adapt" UI to rename sections/columns to an institution's official form; 3 platform starters (no Table 4).
- Documents from templates, linked to courses; CLO tables pre-filled from course data; editor table support.
- Document checks driven by table purposes (assessment plan, CLO list, weekly plan) against the active ruleset
  and the linked course's CLOs.
- Course-aware agents (chat context chip; context stored on the conversation); "Draft with <agent>" structured
  drafting with preview → apply as new version; editor adopts newer server versions without losing unsaved edits.
- Markdown chat rendering (no raw HTML, no image loading); CSP image restrictions.
- Routing eval set (46 cases EN/BM) + `pnpm eval:routing`; router 42/46 → 44/46 via plural matching.
- Security review: 3 findings (2 medium, 1 low) fixed with regression tests.

### Verification evidence (final run)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **87/87** |
| Database (pgTAP) | **81/81** (5 files) |
| E2E (`E2E_WORKER=1`, desktop + mobile) | **21/21** |
| Routing eval | 44/46 (95.7%) — author-written set, optimistic |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- **No live LLM call has ever been made** (no API key): drafting quality, structured-output acceptance of
  `draftSchema` by the API, refusal behaviour and latency are untested. Adapter covered by mocked-SDK tests that
  run the SDK's real Zod→JSON-schema conversion.
- Markdown rendering is unit-tested but has not been seen with real model output.
- JARVIS LLM planner deferred (see AI-AGENTS.md); routing set needs real user requests (target ≥ 100).
- Table 4 template still blocked on SME field list (B-2).

## Phase 1 — Academic structure & team · ✅ Complete (2026-12-01, branch `phase-1`)

### Delivered
- Curriculum: programmes, PLOs (add/edit/delete), courses (with credits and programme), CLOs (add/edit/delete,
  taxonomy level from active ruleset), CLO–PLO matrix saved atomically (`replace_course_mappings`).
- Live validation panels on course and programme pages (outcome verbs, levels, unmapped CLOs, uncovered PLOs),
  labelled with the ruleset used and its verification status.
- Team: one-time invitation links (token hashed at rest, email-bound, 14-day expiry, single use), revoke,
  role changes, member removal, last-owner protection in the database; sign-up/sign-in return to the invite.
- Rulesets: platform baseline seeded in DB; cited draft rulesets; QA verification with DB-recorded verifier;
  immutability after verification; retire; per-institution active ruleset used by validators **and agents**.
- Audit log viewer (owner/admin/QA) with new events (programme/course/mapping/invitation/member/ruleset).
- Fixes: storage policy now denies malformed paths cleanly (was I-1); centralised open-redirect guard
  (rejects `//`, `/\`, control characters); outcome-verb detector no longer reads nouns as verbs
  ("linked **lists**" → C1 false positive found by e2e).

- Security review (independent subagent): 5 findings (1 high, 2 medium, 2 low) — all fixed with regression
  tests; see SECURITY.md § Review log.

### Verification evidence (final run)
| Check | Command | Result |
|---|---|---|
| Lint / types | `pnpm lint`, `pnpm typecheck` | 0 errors, 0 warnings |
| Unit | `pnpm test` | **64/64** |
| Database | `pnpm test:db` | **65/65** (rls, phase1, mappings, security) |
| E2E | `E2E_WORKER=1 pnpm test:e2e` | **15/15** (desktop + mobile; incl. Phase 0 regression suite) |
| Audit | `pnpm audit --prod` | no known vulnerabilities |

### Phase 1 gaps (carried forward)
- Invitations are delivered as copyable links — no email sending yet (needs SMTP/provider decision).
- Owner transfer is possible (owner promotes another member to owner, then leaves) but has no dedicated flow.
- Template management (structured document templates) moved to Phase 2, where it depends on SME inputs (B-2).
- Role-restricted UI is e2e-tested for the viewer role only.

## Phase 0 — Foundation · ✅ Complete (2026-12-01)

### Delivered (working, tested)
- Next.js 16.4.6 / React 19.3 / TS strict scaffold with shadcn/ui, Tailwind 4, "Scholar" design tokens.
- Supabase schema (17 tables, 5 enums, 5 functions), RLS on every table, private Storage bucket, generated types.
- Auth: sign-up, sign-in, sign-out, email callback; proxy-based session refresh and route gating.
- Institutions: create (creator = owner), switch active institution.
- 7 runtime agents, shared integrity charter, JARVIS keyword router with delegation, streaming chat API,
  persisted private conversations, history UI, stop/abort, clear 503 when AI is not configured.
- Documents: create, Tiptap editor, immutable versions with optimistic concurrency, version history.
- Exports: DOCX + XLSX (sync download; async via BullMQ worker → Storage → signed URL).
- Academic rules engine: cited, versioned rulesets; outcome/mapping/assessment/SLT validators.
- Audit log for create/save/export/chat. Security headers. Env validation.
- Governance: CLAUDE.md, 14 docs, 10 development subagents, CI workflow, Dockerfile (web + worker), compose.

### Verification evidence (2026-12-01, local macOS, Node 26.8.1)
| Check | Command | Result |
|---|---|---|
| Lint | `pnpm lint` | 0 errors, 0 warnings |
| Types | `pnpm typecheck` | 0 errors |
| Unit | `pnpm test` | 6 files, **48/48 passed** |
| RLS (pgTAP) | `pnpm test:db` | **16/16 passed** |
| E2E | `E2E_WORKER=1 pnpm test:e2e` | **12/12 passed** (desktop + mobile) |
| Prod build | `pnpm build` | success (also without env present) |
| Dependency audit | `pnpm audit --prod` | no known vulnerabilities (after `uuid` override) |
| Docker | `docker build --target web/worker` | both build; web container `/api/health` 200, runs as non-root |

Bugs found and fixed by tests during Phase 0: router failed to match numbered codes (`CLO2`); workspace pages
attempted static prerender when public env was absent at build time; corepack signature failure in the
Node 22.12 image (moved to Node 24 + pinned pnpm).

### Not verified / known gaps
- **Live LLM output not exercised** — no `ANTHROPIC_API_KEY` in this environment. Adapter is covered by
  mocked-SDK unit tests; the chat path is e2e-tested up to the provider boundary (503 path).
- CI workflow written but **not yet run on GitHub** (no remote configured).
- Containers not tested against Supabase from inside Docker (host networking); compose `app` profile untested.
- Role-restricted UI paths (viewer/lecturer in shared institution) are covered at the DB layer only; UI e2e
  needs the invite flow (Phase 1).

## Blockers & open issues
| # | Item | Owner | Blocks |
|---|---|---|---|
| B-1 | Need `ANTHROPIC_API_KEY` (and spend approval) to validate live agent behaviour & build eval sets | Human | Phase 2 quality work |
| B-2 | SME definitions: GSU, Table 4 field list, regulator parameters (ACADEMIC-RULES.md § SME items) | Human/SME | Phase 2 templates |
| B-3 | Embedding provider choice & DPA (ADR-007) | Human | Phase 3 RAG |
| B-4 | Data residency / hosting region decision (PRD Q4) | Human | Production |
| B-5 | GitHub remote for CI | Human | CI evidence |
| I-2 | Chat renders plain text (no Markdown) | frontend-developer | Phase 2 |
| I-4 | Supabase CLI 2.122 installed locally; 3.4 available | devops-engineer | — |

## Next: Phase 1 — Academic structure & team (see ROADMAP.md)
