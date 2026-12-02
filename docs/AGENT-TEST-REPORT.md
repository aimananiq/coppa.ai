# Agent test report — 2026-12-01 (branch phase-6, uncommitted)

## Commands and results (actual output)
| Command | Result |
|---|---|
| `pnpm verify` (lint, typecheck, unit) | lint 0 problems · typecheck 0 errors · **186/186** unit tests, 20 files |
| `pnpm test:db` (pgTAP) | **192/192** — PASS on 4 consecutive runs; one earlier run printed `Result: FAIL` with no failing assertion shown and could not be reproduced (recorded in PROGRESS.md) |
| `E2E_WORKER=1 pnpm test:e2e` | **45/45**, two consecutive runs (desktop + mobile projects) |
| `pnpm audit --prod` | No known vulnerabilities |

## New coverage
- Unit: document engine (markdown → blocks, real multi-page PDFs with Malay labels, text extraction, invalid content,
  DOCX, worst-case layout time, size cap); skills contract for all 7 SKILL.md files; agent engine (tool loop, round
  budget, allowlist, tool-less retry, empty answer, real consultation, per-reply caps); Anthropic tool loop mapping
  (thinking blocks passed back verbatim, merged tool_result turns).
- pgTAP: `generated_files` RLS — creator-only, path bound to owner, impersonation blocked, format check, title-only
  updates (column privilege), viewers cannot create, storage objects private.
- E2E (`agent-tools.spec.ts`): JEBAT generates a Table 4 PDF via the tool loop (Anthropic); the download is a real
  `%PDF-`; preview inline; history updates without reload; card survives reload. LEKIU computes SLT via the tool on an
  OpenRouter model (BM prompt); tool-rejecting model still answers; reasoning-only model shows a clear notice.
  Export answer to PDF and DOCX; library rename/delete; another tenant gets 404. `phase6.spec.ts` verifies the stored
  file is erased with the account.

## Not tested (and why)
- Real provider APIs (no keys in this environment) — mock reproduces their published wire formats.
- Semantic academic quality — needs the Stage B evaluation and human reviewers.
