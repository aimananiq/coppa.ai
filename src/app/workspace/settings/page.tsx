import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { InviteForm } from "@/components/settings/invite-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { changeMemberRole, removeMember, resetMemberMfa, revokeInvitation } from "@/lib/actions/members";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { can, canAssignRole, ROLE_LABELS, ROLES } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { mailEnabled } from "@/lib/mail/transport";

export const metadata: Metadata = { title: "Members" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export default async function MembersPage() {
  const user = await requireUser();
  const membership = await requireMembership();
  const manage = can(membership.role, "members.manage");
  const supabase = await createClient();

  const [{ data: members }, { data: invitations }] = await Promise.all([
    supabase.from("memberships").select("id, role, user_id, created_at").eq("institution_id", membership.institutionId).order("created_at"),
    manage
      ? supabase
          .from("invitations")
          .select("id, email, role, expires_at")
          .eq("institution_id", membership.institutionId)
          .is("accepted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: string; expires_at: string }[] }),
  ]);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", (members ?? []).map((m) => m.user_id));
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const assignable = ROLES.filter((r) => canAssignRole(membership.role, r));

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>{membership.institutionName}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {(members ?? []).map((m) => {
              const profile = profileById.get(m.user_id);
              const editable = manage && m.user_id !== user.id && (m.role !== "owner" || membership.role === "owner");
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">
                      {profile?.full_name ?? profile?.email ?? "Member"}
                      {m.user_id === user.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {profile?.email} · joined {dateFmt.format(new Date(m.created_at))}
                    </p>
                  </div>
                  {editable ? (
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionForm action={changeMemberRole} submitLabel="Update role" size="sm" variant="outline" resetOnSuccess={false} className="flex items-start">
                        <input type="hidden" name="membershipId" value={m.id} />
                        <label className="sr-only" htmlFor={`role-${m.id}`}>Role for {profile?.email}</label>
                        <select id={`role-${m.id}`} name="role" defaultValue={m.role} className="h-7 rounded-lg border bg-background px-2 text-sm">
                          {assignable.map((r) => (
                            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                          ))}
                        </select>
                      </ActionForm>
                      <ActionForm action={removeMember} submitLabel="Remove" size="sm" variant="ghost" pendingLabel="Removing…">
                        <input type="hidden" name="membershipId" value={m.id} />
                      </ActionForm>
                      <details className="text-sm">
                        <summary className="cursor-pointer text-muted-foreground">Reset 2FA</summary>
                        <ActionForm
                          action={resetMemberMfa}
                          submitLabel="Reset two-factor"
                          size="sm"
                          variant="outline"
                          confirmMessage="I have verified this person's identity outside Coursefile.ai."
                          className="mt-2"
                        >
                          <input type="hidden" name="membershipId" value={m.id} />
                        </ActionForm>
                      </details>
                    </div>
                  ) : (
                    <Badge variant="secondary">{ROLE_LABELS[m.role]}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {manage && (
        <Card>
          <CardHeader>
            <CardTitle>Invite a colleague</CardTitle>
            <CardDescription>
              Creates a secure, single-use link for that email address. Send it through your usual channel; the person signs in or
              signs up with the same email to join.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <InviteForm assignableRoles={assignable} mailEnabled={mailEnabled()} />
            {invitations && invitations.length > 0 && (
              <div className="grid gap-2">
                <h3 className="text-sm font-semibold">Pending invitations</h3>
                <ul className="divide-y rounded-xl border">
                  {invitations.map((inv) => (
                    <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span>
                        {inv.email} · {ROLE_LABELS[inv.role as keyof typeof ROLE_LABELS] ?? inv.role} · expires {dateFmt.format(new Date(inv.expires_at))}
                      </span>
                      <ActionForm action={revokeInvitation} submitLabel="Revoke" size="xs" variant="ghost" pendingLabel="Revoking…">
                        <input type="hidden" name="id" value={inv.id} />
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
