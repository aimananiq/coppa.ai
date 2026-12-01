import "server-only";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { log } from "@/lib/log";

export interface AuditEntry {
  institutionId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, Json>;
}

/** Append an audit record as the current user (RLS enforces actor = auth.uid()). Never throws. */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("audit_logs").insert({
      institution_id: entry.institutionId,
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      details: entry.details ?? {},
    });
    if (error) log.error("audit.insert_failed", { code: error.code, action: entry.action });
  } catch (err) {
    log.error("audit.unexpected_failure", { err });
  }
}
