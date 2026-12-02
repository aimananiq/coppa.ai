"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, type ActionResult } from "./context";
import { publicEnv } from "@/lib/env";
import { sendMail } from "@/lib/mail/send";
import { templates } from "@/lib/mail/templates";

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Email reviewers (on submit) or the author/submitter (on decision). Best-effort; never blocks the action. */
async function notify(supabase: Supa, documentId: string, actorId: string, actorName: string, kind: "submitted" | "approved" | "changes_requested", comment?: string) {
  const { data: doc } = await supabase
    .from("documents")
    .select("id, title, institution_id, created_by, submitted_by, institution:institutions(name)")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc) return;
  const url = `${publicEnv().NEXT_PUBLIC_APP_URL}/workspace/documents/${doc.id}`;
  let recipients: string[] = [];
  if (kind === "submitted") {
    const { data: reviewers } = await supabase
      .from("memberships")
      .select("user_id")
      .eq("institution_id", doc.institution_id)
      .in("role", ["owner", "admin", "qa_officer", "programme_leader"]);
    recipients = (reviewers ?? []).map((r) => r.user_id).filter((id) => id !== actorId && id !== doc.created_by);
  } else {
    recipients = [doc.created_by, doc.submitted_by].filter((id): id is string => Boolean(id) && id !== actorId);
  }
  // Only people who are still members of this institution (P6-L4a).
  const { data: current } = await supabase
    .from("memberships")
    .select("user_id")
    .eq("institution_id", doc.institution_id)
    .in("user_id", [...new Set(recipients)]);
  const members = new Set((current ?? []).map((m) => m.user_id));
  recipients = recipients.filter((id) => members.has(id));
  if (recipients.length === 0) return;
  const { data: people } = await supabase.from("profiles").select("id, email").in("id", [...new Set(recipients)]);
  for (const p of people ?? []) {
    if (!p.email) continue;
    await sendMail(
      kind === "submitted"
        ? templates.reviewRequested(p.email, { title: doc.title, author: actorName, institution: doc.institution?.name ?? "your institution", url })
        : templates.reviewDecided(p.email, { title: doc.title, decision: kind, reviewer: actorName, comment, url }),
    );
  }
}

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
  notifyKind?: "submitted" | "approved" | "changes_requested",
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
  if (notifyKind) {
    await notify(supabase, parsed.data.documentId, user.id, user.fullName ?? user.email ?? "A colleague", notifyKind, parsed.data.comment);
  }
  revalidatePath(`/workspace/documents/${parsed.data.documentId}`);
  revalidatePath("/workspace");
  return { ok: true, message: success };
}

export async function submitForReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) => s.rpc("submit_document", { p_doc: i.documentId, p_comment: i.comment ?? undefined }), "document.submit", "Submitted for review.", "submitted");
}

export async function withdrawFromReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) => s.rpc("withdraw_document", { p_doc: i.documentId }), "document.withdraw", "Withdrawn — back to draft.");
}

export async function approveDocument(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) =>
      s.rpc("review_document", { p_doc: i.documentId, p_version: i.version ?? 0, p_decision: "approved", p_comment: i.comment ?? undefined }), "document.approve", "Approved.", "approved");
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
    "changes_requested",
  );
}

export async function addReviewComment(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(fd, (s, i) => s.rpc("comment_document", { p_doc: i.documentId, p_comment: i.comment ?? "" }), "document.comment", "Comment added.");
}
