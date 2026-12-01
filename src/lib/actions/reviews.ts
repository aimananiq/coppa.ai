"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, type ActionResult } from "./context";

const base = z.object({
  documentId: z.uuid(),
  comment: z.string().trim().max(4000).optional(),
  /** The version the reviewer looked at; approval applies to exactly this version. */
  version: z.coerce.number().int().positive().optional(),
});

async function run(
  fd: FormData,
  call: (supabase: Awaited<ReturnType<typeof createClient>>, input: z.infer<typeof base>) => PromiseLike<{ error: { code?: string; message?: string } | null }>,
  action: string,
  success: string,
): Promise<ActionResult> {
  const user = await requireUser();
  await requireMembership();
  const parsed = base.safeParse({
    documentId: fd.get("documentId"),
    comment: fd.get("comment") ?? undefined,
    version: fd.get("version") ?? undefined,
  });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  // Authorisation, state transitions and separation of duties are enforced in the database functions.
  const { error } = await call(supabase, parsed.data);
  if (error) {
    if (error.code === "40001") return { ok: false, error: "The document changed since you opened it. Reload and review the current version." };
    return { ok: false, error: dbErrorMessage(error, "The review action failed.") };
  }
  // Audit under the document's own institution (P3-F5), read through RLS.
  const { data: doc } = await supabase.from("documents").select("institution_id").eq("id", parsed.data.documentId).maybeSingle();
  if (doc) {
    await audit({
      institutionId: doc.institution_id,
      actorId: user.id,
      action,
      entityType: "document",
      entityId: parsed.data.documentId,
      details: parsed.data.version ? { version: parsed.data.version } : undefined,
    });
  }
  revalidatePath(`/workspace/documents/${parsed.data.documentId}`);
  revalidatePath("/workspace");
  return { ok: true, message: success };
}

export async function submitForReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) => s.rpc("submit_document", { p_doc: i.documentId, p_comment: i.comment ?? undefined }), "document.submit", "Submitted for review.");
}

export async function withdrawFromReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) => s.rpc("withdraw_document", { p_doc: i.documentId }), "document.withdraw", "Withdrawn — back to draft.");
}

export async function approveDocument(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) =>
      s.rpc("review_document", { p_doc: i.documentId, p_version: i.version ?? 0, p_decision: "approved", p_comment: i.comment ?? undefined }), "document.approve", "Approved.");
}

export async function requestChanges(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(
    fd,
    (s, i) =>
      s.rpc("review_document", {
        p_doc: i.documentId,
        p_version: i.version ?? 0,
        p_decision: "changes_requested",
        p_comment: i.comment ?? undefined,
      }),
    "document.request_changes",
    "Changes requested — returned to the author.",
  );
}

export async function addReviewComment(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) => s.rpc("comment_document", { p_doc: i.documentId, p_comment: i.comment ?? "" }), "document.comment", "Comment added.");
}
