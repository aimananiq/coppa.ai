import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildSearchQuery } from "./query";
import { formatSources, type SourceRef } from "./sources-prompt";
import { log } from "@/lib/log";

/** Retrieve institution passages for a request (RLS-scoped). Never throws: retrieval is best-effort. */
export async function retrieveSources(
  supabase: SupabaseClient<Database>,
  institutionId: string,
  text: string,
  limit = 5,
): Promise<{ block: string | null; refs: SourceRef[] }> {
  const query = buildSearchQuery(text);
  if (!query) return { block: null, refs: [] };
  const { data, error } = await supabase.rpc("search_knowledge", { p_institution: institutionId, p_query: query, p_limit: limit });
  if (error) {
    log.warn("knowledge.search_failed", { code: error.code });
    return { block: null, refs: [] };
  }
  return formatSources(data ?? []);
}
