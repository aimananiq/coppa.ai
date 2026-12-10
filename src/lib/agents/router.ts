import { AGENTS, SPECIALIST_IDS, type AgentId, type SpecialistId } from "./registry";

export interface RoutingDecision {
  agentId: AgentId;
  /** Score per specialist, for transparency/debugging. */
  scores: Record<SpecialistId, number>;
  matched: string[];
  reason: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whole-word match, allowing trailing digits ("clo" → "CLO2") or a plural ("clos", "improvements").
 * A trailing "*" on a keyword means prefix match (e.g. "activit*").
 */
function countMatches(text: string, keyword: string): number {
  const isPrefix = keyword.endsWith("*");
  const body = escapeRegExp(isPrefix ? keyword.slice(0, -1) : keyword);
  const pattern = new RegExp(`\\b${body}${isPrefix ? "" : "(?:\\d*|e?s)\\b"}`, "g");
  return text.match(pattern)?.length ?? 0;
}

/**
 * Deterministic HERMES router: scores each specialist by keyword cues.
 * Returns HERMES itself when nothing matches or the top score is tied, so
 * ambiguous or multi-part requests stay with the orchestrator.
 * (An LLM-based planner is planned for Phase 2 — see docs/ROADMAP.md.)
 */
export function routeRequest(message: string): RoutingDecision {
  const text = message.toLowerCase();
  const scores = {} as Record<SpecialistId, number>;
  const matched: string[] = [];

  for (const id of SPECIALIST_IDS) {
    let score = 0;
    for (const keyword of AGENTS[id].routingKeywords) {
      const hits = countMatches(text, keyword);
      if (hits > 0) {
        // Multi-word cues are more specific than single words.
        score += hits * (keyword.includes(" ") ? 2 : 1);
        matched.push(`${id}:${keyword}`);
      }
    }
    scores[id] = score;
  }

  const ranked = [...SPECIALIST_IDS].sort((a, b) => scores[b] - scores[a]);
  const top = ranked[0]!;
  const second = ranked[1]!;

  if (scores[top] === 0) {
    return { agentId: "jarvis", scores, matched, reason: "No specialist cue found; HERMES handles the request." };
  }
  if (scores[top] === scores[second]) {
    return {
      agentId: "jarvis",
      scores,
      matched,
      reason: `Request spans ${AGENTS[top].codename} and ${AGENTS[second].codename}; HERMES will coordinate.`,
    };
  }
  return { agentId: top, scores, matched, reason: `Routed to ${AGENTS[top].codename} (${AGENTS[top].title}).` };
}
