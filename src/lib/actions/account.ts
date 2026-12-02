"use server";
import { redirect } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { audit } from "@/lib/audit/log";
import { listMemberships, requireUser } from "@/lib/auth/dal";
import { publicEnv, supabaseServerUrl } from "@/lib/env";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import type { ActionResult } from "./context";

import { DELETE_CONFIRMATION } from "@/lib/account-constants";

/**
 * Delete the signed-in user's account (PDPA erasure). Institutional records stay with the
 * institution with the author shown as "Former member". Blocked while the user is the sole owner.
 */
export async function deleteMyAccount(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  if (fd.get("confirmation") !== DELETE_CONFIRMATION) return { ok: false, error: `Type ${DELETE_CONFIRMATION} to confirm.` };
  const password = fd.get("password");
  if (typeof password !== "string" || !user.email) return { ok: false, error: "Enter your password." };
  const limited = await rateLimit("accountDelete", user.id);
  if (!limited.ok) return { ok: false, error: "Too many attempts. Try again later." };

  const env = publicEnv();
  const probe = createSupabaseClient(supabaseServerUrl(), env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: reauthError } = await probe.auth.signInWithPassword({ email: user.email, password });
  if (reauthError) return { ok: false, error: "That password is not correct." };
  await probe.auth.signOut({ scope: "local" });

  const supabase = await createClient();
  const memberships = await listMemberships();
  const soleOwnerOf: string[] = [];
  for (const m of memberships.filter((x) => x.role === "owner")) {
    const { count } = await supabase
      .from("memberships")
      .select("id", { count: "exact", head: true })
      .eq("institution_id", m.institutionId)
      .eq("role", "owner");
    if ((count ?? 0) <= 1) soleOwnerOf.push(m.institutionName);
  }
  if (soleOwnerOf.length > 0) {
    return { ok: false, error: `You are the only owner of ${soleOwnerOf.join(", ")}. Make another member an owner first.` };
  }

  for (const m of memberships) {
    await audit({ institutionId: m.institutionId, actorId: user.id, action: "account.delete", entityType: "user", entityId: user.id });
  }
  // Generated files (ADR-021): erase every object under '<institution>/<this user>/' — including institutions the
  // user has left, which RLS no longer lets them see. Service role, scoped to the verified caller's own paths only.
  const erased = await eraseGeneratedFiles(user.id);
  if (!erased) return { ok: false, error: "Your generated files could not be removed. Please try again." };

  const { error } = await createServiceClient().auth.admin.deleteUser(user.id);
  if (error) {
    log.error("account.delete_failed", { code: error.code });
    return { ok: false, error: "Your account could not be deleted. Please contact your administrator." };
  }
  await supabase.auth.signOut();
  redirect("/login?deleted=1");
}

/** Remove the caller's generated files and uploaded project documents from storage (rows cascade with the user). */
async function eraseGeneratedFiles(userId: string): Promise<boolean> {
  const service = createServiceClient();
  const [generated, projectDocs] = await Promise.all([
    service.from("generated_files").select("storage_path").eq("created_by", userId),
    service.from("project_documents").select("storage_path").eq("uploaded_by", userId),
  ]);
  if (generated.error || projectDocs.error) {
    log.error("account.delete_files_list_failed", { code: (generated.error ?? projectDocs.error)?.code });
    return false;
  }
  const own = (rows: Array<{ storage_path: string }> | null) => (rows ?? []).map((r) => r.storage_path).filter((p) => p.split("/")[1] === userId);
  for (const [bucket, paths] of [["generated", own(generated.data)], ["project-docs", own(projectDocs.data)]] as const) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error: rmError } = await service.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (rmError) {
        log.error("account.delete_files_failed", { bucket, message: rmError.message });
        return false;
      }
    }
  }
  return true;
}
