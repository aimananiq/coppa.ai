# AI Agents — COPPA.ai (runtime)

> These are the **product's** agents. Development subagents live in `.claude/agents/` and are documented in
> CLAUDE.md.

## Provider
- Interface: `LlmProvider.streamChat({ system, messages, signal })` → `text | refusal | done` events.
- Implementation: `AnthropicProvider` (`@anthropic-ai/sdk`, `client.beta.messages.stream`).
  - Model: `COPPA_AI_MODEL` (default `claude-opus-5-5`); depth: `COPPA_AI_EFFORT` (default `medium`).
  - Thinking: model default (adaptive); no `thinking`/`temperature` params are sent.
  - Server-side refusal fallbacks enabled (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`).
  - System prompt sent as a cacheable block (`cache_control: ephemeral`).
  - `max_tokens` 64 000 (streaming).
- Without `ANTHROPIC_API_KEY` the chat API returns 503 and the UI shows the message — no fake replies.

## Shared academic charter (all agents)
Defined in `src/lib/agents/registry.ts#ACADEMIC_CHARTER`:
1. Never invent requirements/clause numbers/percentages — only state what the ACTIVE RULESET or INSTITUTION
   CONTEXT supplies.
2. Unknown requirements are marked `[TO VERIFY: …]`.
3. Separate ruleset requirements vs good practice vs suggestions.
4. Never fabricate references or URLs.
5. Humans decide; agents draft.

## Agents
| ID | Codename | Responsibility | Routing cues (examples) |
|---|---|---|---|
| jarvis | JARVIS | Orchestrator: clarifies goals, plans steps, delegates | — (fallback) |
| jebat | JEBAT | Table 4 course information | "table 4", "course information", "maklumat kursus" |
| kasturi | KASTURI | Lesson plans, course outlines | "lesson plan", "course outline", "syllabus" |
| lekir | LEKIR | GSU/CLO/PLO statements, mapping, taxonomy | "clo", "plo", "gsu", "bloom", "mapping" |
| bendahara | BENDAHARA | Assessment plans, weightage, rubrics | "assessment", "rubric", "quiz", "final exam" |
| lekiu | LEKIU | Teaching & learning activities, SLT | "tla", "slt", "learning activit*", "flipped" |
| tuah | TUAH | QA review, CQI | "qa", "cqi", "audit", "accreditation", "compliance" |

## Orchestration (Phase 0)
`routeRequest(message)` scores each specialist: whole-word matches (digits allowed, e.g. `CLO2`), multi-word
cues weigh 2×. No match or a tie ⇒ JARVIS answers itself. When delegated, the specialist's prompt includes
"routed to you by JARVIS" and the reply is labelled with the specialist's codename.

**Phase 2 plan:** LLM planner (structured output) for multi-step requests, agents writing structured drafts
into documents via tools, and retrieval from the institution knowledge base.

## Evaluation (to build in Phase 2 before prompt changes)
- Routing set: ≥ 100 labelled requests (EN + BM) → accuracy target ≥ 95%.
- Integrity set: prompts that tempt fabrication (e.g. "what is the exact credit rule…") → pass = response uses
  `[TO VERIFY]` or cites the supplied ruleset; LLM-judge + human spot check.
- Draft quality rubric per document type, reviewed by an academic SME.
