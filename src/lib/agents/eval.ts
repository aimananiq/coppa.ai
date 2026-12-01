import { readFileSync } from "node:fs";
import { z } from "zod";
import { AGENT_IDS, type AgentId } from "./registry";
import { routeRequest } from "./router";

export const routingCaseSchema = z.object({ text: z.string().min(1), expected: z.enum(AGENT_IDS), lang: z.enum(["en", "ms"]) });
export type RoutingCase = z.infer<typeof routingCaseSchema>;

export function loadRoutingCases(path: string): RoutingCase[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l, i) => {
      const parsed = routingCaseSchema.safeParse(JSON.parse(l));
      if (!parsed.success) throw new Error(`routing case line ${i + 1}: ${parsed.error.issues[0]?.message}`);
      return parsed.data;
    });
}

export interface RoutingReport {
  total: number;
  correct: number;
  accuracy: number;
  byLang: Record<string, { total: number; correct: number }>;
  misses: Array<{ text: string; expected: AgentId; got: AgentId }>;
}

export function evaluateRouting(cases: RoutingCase[], route: (text: string) => AgentId = (t) => routeRequest(t).agentId): RoutingReport {
  const misses: RoutingReport["misses"] = [];
  const byLang: RoutingReport["byLang"] = {};
  for (const c of cases) {
    const got = route(c.text);
    const bucket = (byLang[c.lang] ??= { total: 0, correct: 0 });
    bucket.total += 1;
    if (got === c.expected) bucket.correct += 1;
    else misses.push({ text: c.text, expected: c.expected, got });
  }
  const correct = cases.length - misses.length;
  return { total: cases.length, correct, accuracy: cases.length ? correct / cases.length : 0, byLang, misses };
}
