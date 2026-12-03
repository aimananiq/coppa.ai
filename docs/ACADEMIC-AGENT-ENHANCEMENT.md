# Academic agent enhancement — status (2026-12-01)

Status of the “Master Academic AI Agent Intelligence Enhancement” brief. ✅ done and tested · 🟡 partial · ⬜ not started.
Nothing below is claimed without the test evidence in AGENT-TEST-REPORT.md.

## Stage A — delivered
| Area | Status | Where / notes |
|---|---|---|
| Runtime SKILL.md for all 7 agents + loader (validation, versioning, mtime cache, safe reload) | ✅ | `src/lib/agents/skills/`, AGENT-SKILL-REGISTRY.md |
| Skills used in real AI requests | ✅ | verified: request system prompt contains the agent's skill (e2e + unit) |
| Tool registry (10 typed tools, Zod validation, RBAC, user-scoped RLS) | ✅ | `src/lib/agents/tools/` |
| Tool loop for Anthropic and all OpenAI-compatible providers, budgets, tool-less fallback | ✅ | `src/lib/agents/engine.server.ts` |
| Deterministic calculations: SLT, weightage, outcome verbs/levels, CLO–PLO mapping | ✅ | existing validators exposed as tools |
| Real PDF / DOCX / XLSX generation, validation, private storage, authorised download, preview | ✅ | PDF-GENERATION.md |
| “Convert this answer to PDF/Word/Excel” | ✅ | buttons under every answer + `generate_document` tool |
| Generated files library (preview, download, rename, delete) | ✅ | `/workspace/files` |
| Cross-agent collaboration (real calls) | ✅ (one level, tool-less) | `consult_specialist` |
| Chat UI: tool activity, file cards, copy, export, stop, suggested questions, history updates live | ✅ | `src/components/chat/` |
| English / Bahasa Melayu replies | ✅ instructed in charter + skills | semantic quality needs human/eval review |
| Knowledge retrieval (institution KB) as a tool | ✅ | full-text search; untrusted-data framing |
| Empty / reasoning-only model answers explained, no endless “Thinking…” | ✅ | fixes the duplicated-message report |
| Security review of all of the above | ✅ | SECURITY.md review log (GF-M1/M2, L1–L3 fixed or accepted) |

## Stage B — not yet done (next)
| Area | Status |
|---|---|
| File upload *in chat* for analysis (e.g. upload a Table 4 for JEBAT) | ⬜ — today: upload to Knowledge (Settings → Knowledge) and ask the agent to search it |
| Feedback (rate, correct, approve/reject answers) and its use in evaluation | ⬜ |
| Regenerate / edit-and-resend message | ⬜ |
| 210-scenario evaluation dataset and runner (ACADEMIC-EVALUATION.md) | ⬜ — plan written; must be run with a real key (costs money) |
| Per-agent knowledge assignment, knowledge versioning/effective dates | ⬜ (knowledge is institution-wide today) |
| Agent-specific model assignment, fallback models | 🟡 per-chat model choice + institution default exist |
| Charts in PDFs | ⬜ (tables only) |
| Institution logo on covers | ⬜ (no logo upload yet) |
| Rendering in the worker (isolation) | ⬜ bounded in-process today (ADR-022) |
| Maths/equation rendering in chat | ⬜ |

## Academic content limits (not fixable in code)
Regulator values (credit hours, notional hours per credit, weightage rules, MQF descriptors, clause numbers) are not in
Coursefile.ai until an authorised person loads a verified ruleset and uploads the official documents to Knowledge. Until
then agents mark such values `[TO VERIFY]` by design (CLAUDE.md rule 7). The demo ruleset is `draft_unverified`.
