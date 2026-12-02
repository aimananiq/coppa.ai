# JEBAT test report — 2026-12-02 (branch phase-6)

## Stage 2 (generation engine + Textbook Studio) — uncommitted
| Command | Result |
|---|---|
| `pnpm verify` | lint 0 · typecheck 0 · **222/222** unit (22 files) |
| `pnpm test:db` (pgTAP) | **232/232** |
| `E2E_WORKER=1 pnpm test:e2e` | **54/54**, two consecutive runs |
| `pnpm audit --prod` | no known vulnerabilities |

New coverage: engine unit tests with a fake provider (19: truncation → continuation without duplicates, outage → partial → resume only
the unfinished part, partial-section checkpoint resumed by continuation, pause/cancel/restart, lease + crash recovery, token budget,
auth failures not retried, empty/reasoning-only answers, single-chapter runs, too-short regeneration, planning fallbacks); completeness and
merge helpers; pgTAP for the new tables (13); e2e `textbook.spec.ts` (project memory → plan → generate with injected truncation on every
section → preview/edit/regenerate → real PDFs with all chapters in order and extracted text checked → provider outage stops at the failed
section, incomplete PDF labelled INCOMPLETE EDITION, resume completes → chat tools → other users get 404). Bugs found by the tests and fixed:
UI stopped polling right after “Generate” (stale “Planned”); no way to create a second textbook; worker used real provider URLs in e2e
(now an isolated e2e worker); brief-less sections rejected by the blueprint schema.

Security review of Stage 2 (TB-1…TB-10): fixed or documented in docs/SECURITY.md; one design flaw found by the e2e suite while fixing it
(a time-bucketed queue job id could silently drop a legitimate Resume) was corrected.

## Stage 1 (projects and document intelligence) — committed 8c03d42

| Command | Result |
|---|---|
| `pnpm verify` | lint 0 · typecheck 0 · **198/198** unit (21 files) |
| `pnpm test:db` (pgTAP) | **212/212** |
| `E2E_WORKER=1 pnpm test:e2e` | **50/50**, two consecutive runs (desktop + mobile) |
| `pnpm audit --prod` | no known vulnerabilities |

## New coverage
- Unit: structure-preserving extraction from real generated files (docx tables/headings, xlsx formulas/merged ranges/hidden
  sheets, PDF pages), content-based upload validation (fake pdf, broken/legacy/executable files, path safety),
  classification, project-memory validation/merge/summary, skill-module loading and selection (gated by project state).
- pgTAP: projects/documents/context-version privacy, path-to-owner constraint, document type check, column privileges (users
  cannot forge processing results), append-only history, viewer role, private storage objects.
- E2E (`jebat-project.spec.ts`, needs the worker): welcome (EN+BM), create project, upload .docx/.xlsx/.pdf together,
  background processing to Ready, auto-classification and canonical Table 4, preview with preserved structure, category
  override persisted; rejection of duplicate/legacy/fake/broken/executable files; JEBAT (mock model) reads documents
  through tools, saves project memory (panel updates), prompt contains the project block and only the relevant modules;
  cross-user access to a project returns 404; student-data documents are refused by the AI tools; removal; account-deletion erasure covers `project-docs`.

## Security review (2026-12-02)
Independent review found 1 high, 4 medium, 3 low issues (AP-H1…L3); all fixed or explicitly accepted, with regression
tests — see docs/SECURITY.md. Hostile-file testing by the reviewer: zip bombs and entity bombs did not exhaust the worker;
worker sizing note: peak ≈ 1.2 GB per extraction, concurrency 2 → provision ≈ 3 GB.

## Not tested
Real AI providers; semantic quality of analysis; scanned PDFs (no OCR); very large real-world workbooks; load.
