# Agent skill registry — Coursefile.ai runtime academic agents

These are **product** agents that users chat with. They are unrelated to the Claude Code development subagents in
`.claude/agents/`.

## Where things live
| Piece | Path | Notes |
|---|---|---|
| Agent identities (codename, title, routing cues) | `src/lib/agents/registry.ts` | `buildSystemPrompt()` = shared academic charter + SKILL.md body + tool policy + ruleset + institution/course context |
| Runtime skills | `src/lib/agents/skills/<id>/SKILL.md` | YAML front matter + Markdown instructions (one file per agent) |
| Skill loader | `src/lib/agents/skills/loader.server.ts` | Zod-validated front matter; cached by file mtime; a broken edit keeps the last good version (safe reload); `COPPA_SKILLS_DIR` overrides the folder |
| Tool registry | `src/lib/agents/tools/schemas.ts`, `registry.server.ts` | Typed Zod inputs → JSON Schema for the model; each call validated, permission-checked, user-scoped (RLS) |
| Tool loop | `src/lib/agents/engine.server.ts` | Budgets, allowlist per agent, tool-less retry, real consultations, empty-answer notice |

The brief proposed one folder per agent with identity/system-prompt/rules/knowledge/tools/memory/schemas/validators/
workflow files. Coursefile.ai keeps that content in one validated SKILL.md per agent (identity, role, workflow, rules,
tools, collaboration, language, QA, acceptance scenarios) plus **shared** typed tools and validators, because the
validators (SLT, weightage, outcomes, mapping) and document engine are the same for every agent. Memory is the
conversation history (last 30 turns) plus stored course records; there is no separate long-term memory store yet.

## SKILL.md contract
```yaml
---
name: jebat            # must equal the folder (agent id)
codename: JEBAT
version: 1.0.0         # semver — bump on every content change
description: ≤ 300 chars
tools: [ … ]           # subset of the tool names below (validated)
starters: [ … ]        # ≤ 8 suggested prompts (EN/BM) shown in an empty chat
---
<Markdown instructions, 200–40 000 characters>
```
Integrity (CLAUDE.md rule 7): skills never state regulator values; they instruct the agent to read them with
`get_active_ruleset` / `search_academic_knowledge` or mark `[TO VERIFY]`. `tests/unit/skills.test.ts` enforces the
contract, length, presence of `[TO VERIFY` and of the lookup tools.

## Current skills
| Agent | Version | Body | Tools |
|---|---|---|---|
| JARVIS — orchestrator | 1.0.0 | ~1,840 words | all 10 |
| JEBAT — Table 4 & curriculum | 1.0.0 | ~2,660 words | all 10 |
| KASTURI — lesson plans & outlines | 1.0.0 | ~1,880 words | all except analyze_clo_plo_mapping |
| LEKIR — OBE, CLO/PLO/GSU | 1.0.0 | ~2,190 words | no calculate_slt / validate_assessment_weightage |
| BENDAHARA — assessment | 1.0.0 | ~1,860 words | no calculate_slt / analyze_clo_plo_mapping |
| LEKIU — teaching & learning | 1.0.0 | ~1,830 words | no weightage / mapping validators |
| TUAH — QA & CQI | 1.0.0 | ~2,050 words | all 10 |

## Tools (all execute real backend logic)
| Tool | What it does |
|---|---|
| `search_academic_knowledge` | Full-text search of the institution's approved knowledge base; excerpts are marked untrusted data |
| `get_active_ruleset` | Active ruleset values, status (draft_unverified/verified) and source reference |
| `find_courses` / `get_course_information` | Recorded courses; CLOs, approved programme PLOs, mapping, latest attainment |
| `calculate_slt` | Deterministic SLT total vs credits × notional hours (ruleset); null constant → `[TO VERIFY]` |
| `validate_assessment_weightage` | Total vs required total; CLO coverage |
| `analyze_learning_outcomes` | Verb detection, taxonomy level vs declared, discouraged/multiple verbs |
| `analyze_clo_plo_mapping` | Unmapped CLOs, uncovered PLOs, unknown codes |
| `generate_document` | Real PDF/DOCX/XLSX in the user's private library (see PDF-GENERATION.md) |
| `consult_specialist` | Real call to another agent (tool-less, one level, ≤ 2 per reply, 12k chars) |

Budgets per reply: 8 tool rounds (the last round offers no tools), 6 calls per round, 3 files, 2 consultations.
Models that reject tool definitions are retried without tools; the prompt then tells the agent to point users to the
PDF / Word / Excel export buttons instead of claiming files.

## Changing a skill
Edit the SKILL.md, bump `version`, run `pnpm test` (contract test). The running server picks it up on the next
request (mtime cache); invalid edits are logged (`skills.load_failed`) and the previous version stays active.
