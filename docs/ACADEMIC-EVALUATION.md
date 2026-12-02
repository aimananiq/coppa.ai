# Academic evaluation plan

## What automated tests prove today
Plumbing, not academic quality: that agents receive their skill, call the right tool for a request, that tools
compute deterministically, that files are real and private, and that failures are reported. These run against a mock
model (`tests/e2e/mock-anthropic.mjs`), so they cost nothing and are deterministic.

## What they cannot prove
Whether an answer is academically correct, well written in Bahasa Melayu, or compliant with an institution's
template. That needs (1) runs against real models and (2) qualified academic reviewers.

## Planned dataset (Stage B, not yet created)
30 scenarios × 7 agents = 210, stored as versioned JSON (`tests/eval/scenarios/<agent>.json`), each with: id, language
(en/ms/mixed), category (general, complex, follow-up, document, PDF, revision, missing info, invalid input, calculation,
retrieval, collaboration, provider failure, permission), prompt(s), required tool calls (objective), forbidden
behaviours (e.g. stating a regulator value not in the ruleset, claiming a file without a `file` event), and a rubric
for human scoring (accuracy, alignment, completeness, language, integrity — 1–4).

Runner: `pnpm eval:agents --agent jebat --model <key>` executes scenarios through the same engine, records events,
checks objective constraints automatically and writes a CSV for reviewers. **It spends API credits**, so it must be
started by an owner with an explicit budget.

The existing deterministic routing eval (`src/lib/agents/eval.ts`) stays as the cheap regression check for JARVIS
routing.
