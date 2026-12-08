import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { rulesetSchema, aiPolicyRulesetSchema } from "./schema";
import type { Ruleset, StandardClause, AiPolicyElement, AiPolicyRuleset } from "./schema";
import type { DocType } from "@/lib/coursefile/types";

const RULESETS_DIR = join(process.cwd(), "src", "lib", "standards", "rulesets");

let cachedRulesets: Ruleset[] | null = null;
let cachedAiPolicy: AiPolicyRuleset | null = null;

export function _resetCache(): void {
  cachedRulesets = null;
  cachedAiPolicy = null;
}

export function loadRulesets(): Ruleset[] {
  if (cachedRulesets) return cachedRulesets;

  const files = readdirSync(RULESETS_DIR).filter(
    (f) => f.endsWith(".json") && !f.startsWith("ai-policy"),
  );

  const rulesets: Ruleset[] = [];
  for (const file of files) {
    const raw = readFileSync(join(RULESETS_DIR, file), "utf-8");
    const parsed = JSON.parse(raw) as unknown;
    const validated = rulesetSchema.parse(parsed);
    rulesets.push(validated);
  }

  cachedRulesets = rulesets;
  return rulesets;
}

function loadAiPolicy(): AiPolicyRuleset {
  if (cachedAiPolicy) return cachedAiPolicy;

  const files = readdirSync(RULESETS_DIR).filter(
    (f) => f.startsWith("ai-policy") && f.endsWith(".json"),
  );
  if (files.length === 0) {
    throw new Error("No ai-policy ruleset found in " + RULESETS_DIR);
  }

  const raw = readFileSync(join(RULESETS_DIR, files[0]!), "utf-8");
  const parsed = JSON.parse(raw) as unknown;
  cachedAiPolicy = aiPolicyRulesetSchema.parse(parsed);
  return cachedAiPolicy;
}

export function getAllClauses(): StandardClause[] {
  const rulesets = loadRulesets();
  return rulesets.flatMap((rs) => rs.areas.flatMap((a) => a.standards));
}

export function getClausesForDocType(docType: DocType): StandardClause[] {
  return getAllClauses().filter((c) => c.docTypes.includes(docType));
}

export function getAiPolicyElements(): AiPolicyElement[] {
  return loadAiPolicy().elements;
}
