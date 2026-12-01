"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { knowledgeJobId } from "@/lib/queue/jobs";
import { enqueueKnowledge } from "@/lib/queue/queues";
import { actionContext, dbErrorMessage, forbidden, type ActionResult } from "./context";
import { log } from "@/lib/log";

export async function deleteKnowledgeSource(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("knowledge.manage");
    const id = z.uuid().safeParse(fd.get("id"));
    if (!id.success) return { ok: false, error: "Invalid source." };
    const { data: source } = await supabase
      .from("knowledge_sources")
      .select("id, storage_path")
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .maybeSingle();
    if (!source) return { ok: false, error: "Source not found." };
    const { error } = await supabase.from("knowledge_sources").delete().eq("id", source.id);
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not delete the source.") };
    const { error: storageError } = await supabase.storage.from("documents").remove([source.storage_path]);
    if (storageError) log.warn("knowledge.storage_cleanup_failed", { sourceId: source.id });
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "knowledge.delete", entityType: "knowledge_source", entityId: source.id });
    revalidatePath("/workspace/settings/knowledge");
    return { ok: true, message: "Source deleted." };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

/** Re-queue a source that is stuck in "queued" or "failed". */
export async function retryKnowledgeSource(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("knowledge.manage");
    const id = z.uuid().safeParse(fd.get("id"));
    if (!id.success) return { ok: false, error: "Invalid source." };
    const { data: source } = await supabase
      .from("knowledge_sources")
      .select("id, status, updated_at")
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .maybeSingle();
    if (!source) return { ok: false, error: "Source not found." };
    if (source.status !== "queued" && source.status !== "failed") return { ok: false, error: "This source is already processing or ready." };
    try {
      await enqueueKnowledge({ sourceId: source.id, institutionId: membership.institutionId }, knowledgeJobId(source.id, source.updated_at));
    } catch {
      return { ok: false, error: "Background processing is unavailable. Please try again later or contact your administrator." };
    }
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "knowledge.retry", entityType: "knowledge_source", entityId: source.id });
    revalidatePath("/workspace/settings/knowledge");
    return { ok: true, message: "Processing restarted." };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}
