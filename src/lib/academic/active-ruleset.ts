import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { BASELINE_RULESET, rulesetSchema, type Ruleset } from "./ruleset";

export interface ActiveRuleset {
  ruleset: Ruleset;
  /** DB id, or null when falling back to the built-in baseline. */
  id: string | null;
  source: "institution" | "global" | "builtin";
}

type Row = Database["public"]["Tables"]["academic_rulesets"]["Row"];

export function rowToRuleset(row: Pick<Row, "key" | "version" | "status" | "source_reference" | "rules">): Ruleset | null {
  const parsed = rulesetSchema.safeParse({
    key: row.key,
    version: row.version,
    status: row.status,
    sourceReference: row.source_reference,
    rules: row.rules,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Resolve the ruleset an institution works under:
 * institution's chosen active ruleset → global baseline row → built-in baseline.
 * Invalid stored rules never crash the app; they fall through to the next source.
 */
export async function loadActiveRuleset(supabase: SupabaseClient<Database>, institutionId: string): Promise<ActiveRuleset> {
  const { data: inst } = await supabase.from("institutions").select("active_ruleset_id").eq("id", institutionId).single();
  if (inst?.active_ruleset_id) {
    const { data: row } = await supabase.from("academic_rulesets").select("*").eq("id", inst.active_ruleset_id).single();
    const ruleset = row ? rowToRuleset(row) : null;
    if (row && ruleset) return { ruleset, id: row.id, source: row.institution_id ? "institution" : "global" };
  }
  const { data: global } = await supabase
    .from("academic_rulesets")
    .select("*")
    .is("institution_id", null)
    .eq("key", BASELINE_RULESET.key)
    .eq("version", BASELINE_RULESET.version)
    .maybeSingle();
  const globalRuleset = global ? rowToRuleset(global) : null;
  if (global && globalRuleset) return { ruleset: globalRuleset, id: global.id, source: "global" };
  return { ruleset: BASELINE_RULESET, id: null, source: "builtin" };
}
