# Roadmap — COPPA.ai

Each phase ends with: `pnpm verify` + `pnpm test:db` + `pnpm test:e2e` green, docs updated, commit.

## Phase 0 — Foundation ✅ (2026-12-01)
Scaffold, governance docs, dev subagents, schema + RLS, auth, institutions, 7 agents with streaming chat and
JARVIS routing, documents with versions, Tiptap editor, DOCX/XLSX export (sync + queued), worker, CI, Docker.

## Phase 1 — Academic structure & team (next)
- Programmes, PLOs, courses, CLOs, CLO–PLO mapping CRUD (database-engineer, backend, frontend).
- Live validation panel using `src/lib/academic/validators.ts` (academic-system-engineer).
- Member invitations (email) & role management UI; owner transfer (backend, security review).
- Ruleset/template management with QA verification workflow; DB-backed active ruleset per institution
  replacing the shipped baseline in agent prompts.
- Audit log viewer (owner/admin/QA).
- Exit criteria: pgTAP tests for every new policy; e2e for invite → role-restricted editing.

## Phase 2 — Structured templates & agent drafting
- Versioned templates for each document type (needs SME inputs listed in ACADEMIC-RULES.md).
- Agents produce structured drafts via structured outputs/tool use and insert them into documents
  (with diff/accept UI).
- LLM-based JARVIS planner for multi-step requests; routing & integrity eval sets (AI-AGENTS.md).
- Markdown rendering in chat; document context attachment to conversations.

## Phase 3 — Knowledge base, RAG & approvals
- Upload institution documents to Storage; text extraction; chunking; embeddings (provider per ADR-007);
  pgvector retrieval with citations in agent answers.
- Review/approval workflow (draft → in_review → approved) with comments.
- Prompt-injection hardening for retrieved content.

## Phase 4 — CQI analytics & polish
- Attainment data import (XLSX), CLO/PLO attainment dashboards, CQI report generation (TUAH).
- Bahasa Melayu locale, dark-mode toggle, reduced-motion, axe accessibility CI.

## Phase 5 — Production hardening & launch
- Rate limiting, CSP, MFA for admins, observability (tracing, error reporting), backups/PITR, load tests,
  billing/plans, DPA & data-residency confirmation, security review sign-off. Production deploy with approval.
