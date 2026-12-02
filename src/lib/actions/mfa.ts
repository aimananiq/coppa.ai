"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { getActiveMembership, listMemberships, requireUser, requireUserPendingMfa } from "@/lib/auth/dal";
import { safeRedirectPath } from "@/lib/http/safe-redirect";
import { rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { publicEnv, supabaseServerUrl } from "@/lib/env";
import type { ActionResult } from "./context";
import { sendMail } from "@/lib/mail/send";
import { templates } from "@/lib/mail/templates";

async function securityAlert(email: string | null, event: string, actor?: string) {
  if (!email) return;
  await sendMail(templates.securityEvent(email, { event, when: new Date().toUTCString(), actor, appUrl: publicEnv().NEXT_PUBLIC_APP_URL }));
}

const code = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app.");

export type EnrollResult = ActionResult & { factorId?: string; qr?: string; secret?: string };

/**
 * Start TOTP enrolment (re-authentication required, P5-L3): removes abandoned unverified factors,
 * then returns QR + secret for one-time display.
 */
export async function startEnrollment(_prev: EnrollResult | null, fd: FormData): Promise<EnrollResult> {
  const user = await requireUser();
  const password = fd.get("password");
  if (typeof password !== "string" || password.length < 8 || !user.email) return { ok: false, error: "Enter your current password." };
  const limited = await rateLimit("mfaVerify", user.id);
  if (!limited.ok) return { ok: false, error: "Too many attempts. Try again later." };
  // Verify the password with a throwaway client so the current session (and its cookies) is untouched.
  const env = publicEnv();
  const probe = createSupabaseClient(supabaseServerUrl(), env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: reauthError } = await probe.auth.signInWithPassword({ email: user.email, password });
  if (reauthError) return { ok: false, error: "That password is not correct." };
  await probe.auth.signOut({ scope: "local" });
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16)}` });
  if (error || !data) return { ok: false, error: "Could not start two-factor setup." };
  return { ok: true, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

const verifySchema = z.object({ factorId: z.uuid(), code });

/** Confirm enrolment with a first code (upgrades this session to aal2). */
export async function confirmEnrollment(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = verifySchema.safeParse({ factorId: fd.get("factorId"), code: fd.get("code") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const limited = await rateLimit("mfaVerify", user.id);
  if (!limited.ok) return { ok: false, error: "Too many attempts. Try again later." };
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify(parsed.data);
  if (error) return { ok: false, error: "That code is not valid. Check your device's clock and try again." };
  const membership = await getActiveMembership();
  if (membership) await audit({ institutionId: membership.institutionId, actorId: user.id, action: "mfa.enroll", entityType: "user", entityId: user.id });
  await securityAlert(user.email, "Two-factor authentication was turned on");
  revalidatePath("/workspace", "layout");
  return { ok: true, message: "Two-factor authentication is on." };
}

/** Challenge at sign-in. */
export async function verifyChallenge(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await requireUserPendingMfa();
  const parsed = verifySchema.safeParse({ factorId: fd.get("factorId"), code: fd.get("code") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const limited = await rateLimit("mfaVerify", user.id);
  if (!limited.ok) return { ok: false, error: `Too many attempts. Try again in ${Math.ceil(limited.retryAfterSec / 60)} minute(s).` };
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify(parsed.data);
  if (error) return { ok: false, error: "That code is not valid. Check your device's clock and try again." };
  redirect(safeRedirectPath(fd.get("next")));
}

/** Remove a factor. Requires a two-factor session (Supabase enforces aal2 for unenrolling verified factors). */
export async function removeFactor(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const factorId = z.uuid().safeParse(fd.get("factorId"));
  if (!factorId.success) return { ok: false, error: "Invalid factor." };
  const membership = await getActiveMembership();
  const memberships = await listMemberships();
  if (memberships.some((m) => m.requireMfaAdmins && (m.role === "owner" || m.role === "admin"))) {
    const supabase0 = await createClient();
    const { data: factors } = await supabase0.auth.mfa.listFactors();
    if ((factors?.totp ?? []).filter((f) => f.status === "verified").length <= 1) {
      return { ok: false, error: "Your institution requires two-factor authentication for your role. Add another authenticator first." };
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId: factorId.data });
  if (error) return { ok: false, error: "Could not remove this authenticator (verify with your current code first)." };
  if (membership) await audit({ institutionId: membership.institutionId, actorId: user.id, action: "mfa.remove", entityType: "user", entityId: user.id });
  await securityAlert(user.email, "An authenticator was removed from your account");
  revalidatePath("/account/security");
  return { ok: true, message: "Authenticator removed." };
}

/** Owner-only institution policy (the database also requires an aal2 owner session). */
export async function setMfaPolicy(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const membership = await getActiveMembership();
  if (!membership || membership.role !== "owner") return { ok: false, error: "Only owners can change this policy." };
  const required = fd.get("required") === "on";
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("institutions")
    .update({ require_mfa_admins: required }, { count: "exact" })
    .eq("id", membership.institutionId);
  if (error || count === 0) {
    return { ok: false, error: error?.code === "42501" ? "Turn on two-factor authentication for your own account first." : "Could not update the policy." };
  }
  await audit({ institutionId: membership.institutionId, actorId: user.id, action: "mfa.policy", entityType: "institution", entityId: membership.institutionId, details: { required } });
  await securityAlert(user.email, `Two-factor requirement for owners and admins was turned ${required ? "on" : "off"} for ${membership.institutionName}`);
  revalidatePath("/workspace", "layout");
  return { ok: true, message: required ? "Two-factor authentication is now required for owners and admins." : "Policy turned off." };
}
