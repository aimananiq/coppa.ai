"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { ACTIVE_INSTITUTION_COOKIE, getAssurance, requireUser } from "@/lib/auth/dal";
import { publicEnv } from "@/lib/env";
import { canAssignRole, ROLE_LABELS, ROLES } from "@/lib/rbac/roles";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { generateInviteToken, hashInviteToken } from "@/lib/invitations/token";
import { rateLimit } from "@/lib/rate-limit";
import { sendMail } from "@/lib/mail/send";
import { mailEnabled } from "@/lib/mail/transport";
import { templates } from "@/lib/mail/templates";
import { actionContext, dbErrorMessage, forbidden, type ActionResult } from "./context";

export type InviteResult = ActionResult & { link?: string };

const inviteSchema = z.object({
  email: z.email("Enter a valid email address").transform((v) => v.trim().toLowerCase()),
  role: z.enum(ROLES),
});

export async function createInvitation(_prev: InviteResult | null, fd: FormData): Promise<InviteResult> {
  try {
    const { supabase, membership, user } = await actionContext("members.manage");
    const parsed = inviteSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
    if (!canAssignRole(membership.role, parsed.data.role)) return { ok: false, error: "You cannot invite someone with that role." };
    const limited = await rateLimit("invitation", user.id);
    if (!limited.ok) return { ok: false, error: "Too many invitations created recently. Try again later." };

    const token = generateInviteToken();
    const { data, error } = await supabase
      .from("invitations")
      .insert({
        institution_id: membership.institutionId,
        email: parsed.data.email,
        role: parsed.data.role,
        token_hash: hashInviteToken(token),
        invited_by: user.id,
      })
      .select("id")
      .single();
    if (error || !data) {
      return { ok: false, error: error?.code === "23505" ? "There is already a pending invitation for that email." : dbErrorMessage(error, "Could not create invitation.") };
    }
    await audit({
      institutionId: membership.institutionId,
      actorId: user.id,
      action: "invitation.create",
      entityType: "invitation",
      entityId: data.id,
      details: { role: parsed.data.role },
    });
    revalidatePath("/workspace/settings");
    // The token is shown once; only its hash is stored.
    const link = `${publicEnv().NEXT_PUBLIC_APP_URL}/invite/${token}`;
    const emailed = fd.get("sendEmail") === "on" && mailEnabled();
    if (emailed) {
      await sendMail(
        templates.invitation(parsed.data.email, {
          institution: membership.institutionName,
          inviter: user.fullName ?? user.email ?? "A colleague",
          role: ROLE_LABELS[parsed.data.role],
          url: link,
        }),
      );
    }
    return { ok: true, message: `Invitation created for ${parsed.data.email}${emailed ? " and emailed" : ""}.`, link };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

export async function revokeInvitation(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("members.manage");
    const id = z.uuid().safeParse(fd.get("id"));
    if (!id.success) return { ok: false, error: "Invalid invitation." };
    const { error, count } = await supabase
      .from("invitations")
      .delete({ count: "exact" })
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId);
    if (error || count === 0) return { ok: false, error: dbErrorMessage(error, "Could not revoke invitation.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "invitation.revoke", entityType: "invitation", entityId: id.data });
    revalidatePath("/workspace/settings");
    return { ok: true, message: "Invitation revoked." };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

const roleChangeSchema = z.object({ membershipId: z.uuid(), role: z.enum(ROLES) });

export async function changeMemberRole(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("members.manage");
    const parsed = roleChangeSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Invalid role change." };
    if (!canAssignRole(membership.role, parsed.data.role)) return { ok: false, error: "You cannot assign that role." };

    const { data: target } = await supabase
      .from("memberships")
      .select("id, role, user_id")
      .eq("id", parsed.data.membershipId)
      .eq("institution_id", membership.institutionId)
      .single();
    if (!target) return { ok: false, error: "Member not found." };
    if (target.role === "owner" && membership.role !== "owner") return { ok: false, error: "Only owners can change an owner's role." };

    const { error, count } = await supabase
      .from("memberships")
      .update({ role: parsed.data.role }, { count: "exact" })
      .eq("id", target.id);
    if (error || count === 0) return { ok: false, error: dbErrorMessage(error, "Could not change role.") };
    await audit({
      institutionId: membership.institutionId,
      actorId: user.id,
      action: "member.role_change",
      entityType: "membership",
      entityId: target.id,
      details: { from: target.role, to: parsed.data.role },
    });
    revalidatePath("/workspace/settings");
    return { ok: true, message: "Role updated." };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

export async function removeMember(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("members.manage");
    const id = z.uuid().safeParse(fd.get("membershipId"));
    if (!id.success) return { ok: false, error: "Invalid member." };
    const { data: target } = await supabase
      .from("memberships")
      .select("id, role, user_id")
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .single();
    if (!target) return { ok: false, error: "Member not found." };
    if (target.role === "owner" && membership.role !== "owner") return { ok: false, error: "Only owners can remove an owner." };
    if (target.user_id === user.id) return { ok: false, error: "Use another owner/admin account to remove yourself." };

    const { error, count } = await supabase.from("memberships").delete({ count: "exact" }).eq("id", target.id);
    if (error || count === 0) return { ok: false, error: dbErrorMessage(error, "Could not remove member.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "member.remove", entityType: "membership", entityId: target.id });
    revalidatePath("/workspace/settings");
    return { ok: true, message: "Member removed." };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

export async function acceptInvitation(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const token = z.string().min(20).max(200).safeParse(fd.get("token"));
  if (!token.success) return { ok: false, error: "This invitation link is invalid." };
  const supabase = await createClient();
  const { data: institutionId, error } = await supabase.rpc("accept_invitation", { p_token: token.data });
  if (error || !institutionId) {
    return { ok: false, error: error?.code === "42501" ? "This invitation was sent to a different email address. Sign in with that account." : "This invitation is invalid or has expired." };
  }
  await audit({ institutionId, actorId: user.id, action: "invitation.accept", entityType: "membership" });
  (await cookies()).set(ACTIVE_INSTITUTION_COOKIE, institutionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  });
  redirect("/workspace");
}

/**
 * Reset another member's two-factor authentication (lost device). Authorisation is checked with the
 * caller's own RLS-scoped client first; only then is the service client used for the admin MFA API.
 */
export async function resetMemberMfa(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("members.manage");
    const id = z.uuid().safeParse(fd.get("membershipId"));
    if (!id.success) return { ok: false, error: "Invalid member." };
    if ((await getAssurance()).current !== "aal2") {
      return { ok: false, error: "Turn on two-factor authentication for your own account before resetting someone else's." };
    }
    const { data: target } = await supabase
      .from("memberships")
      .select("id, role, user_id")
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .maybeSingle();
    if (!target) return { ok: false, error: "Member not found." };
    if (target.user_id === user.id) return { ok: false, error: "You cannot reset your own two-factor authentication here." };
    if (target.role === "owner" && membership.role !== "owner") return { ok: false, error: "Only owners can reset an owner's two-factor authentication." };
    const limited = await rateLimit("mfaReset", user.id);
    if (!limited.ok) return { ok: false, error: "Too many resets recently. Try again later." };
    // Factors protect the whole account: require authority over EVERY institution the person belongs to (P6-M1).
    const { data: allowed, error: checkError } = await supabase.rpc("can_reset_mfa", { p_target: target.user_id });
    if (checkError || !allowed) {
      return {
        ok: false,
        error: "This person also belongs to an institution you don't manage, so their two-factor authentication can only be reset by someone who manages all of them.",
      };
    }

    const admin = createServiceClient();
    const { data: factors, error: listError } = await admin.auth.admin.mfa.listFactors({ userId: target.user_id });
    if (listError) return { ok: false, error: "Could not read the member's authenticators." };
    if ((factors?.factors ?? []).length === 0) return { ok: false, error: "This member has no authenticator to reset." };
    for (const f of factors.factors) {
      const { error } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: target.user_id });
      if (error) return { ok: false, error: "Could not remove an authenticator." };
    }
    await audit({
      institutionId: membership.institutionId,
      actorId: user.id,
      action: "mfa.reset_by_admin",
      entityType: "membership",
      entityId: target.id,
      details: { factors: factors.factors.length },
    });
    const { data: profile } = await supabase.from("profiles").select("email").eq("id", target.user_id).maybeSingle();
    if (profile?.email) {
      await sendMail(
        templates.securityEvent(profile.email, {
          event: "Your two-factor authentication was reset",
          when: new Date().toUTCString(),
          actor: user.fullName ?? user.email ?? "an administrator",
          appUrl: publicEnv().NEXT_PUBLIC_APP_URL,
        }),
      );
    }
    return { ok: true, message: "Two-factor authentication reset. The member must set it up again at next sign-in." };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}
