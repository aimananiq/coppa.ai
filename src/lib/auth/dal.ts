import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, isRole, type Permission, type Role } from "@/lib/rbac/roles";

export const ACTIVE_INSTITUTION_COOKIE = "coppa_institution";

export interface SessionUser {
  id: string;
  email: string | null;
  fullName: string | null;
}

export interface ActiveMembership {
  institutionId: string;
  institutionName: string;
  institutionSlug: string;
  role: Role;
}

/** Verified current user (getUser() validates the JWT with Supabase Auth). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const meta = data.user.user_metadata as { full_name?: unknown } | undefined;
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    fullName: typeof meta?.full_name === "string" ? meta.full_name : null,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export const listMemberships = cache(async (): Promise<ActiveMembership[]> => {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select("role, institution:institutions(id, name, slug)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load memberships: ${error.message}`);
  return (data ?? []).flatMap((row) => {
    const inst = row.institution;
    if (!inst || !isRole(row.role)) return [];
    return [{ institutionId: inst.id, institutionName: inst.name, institutionSlug: inst.slug, role: row.role }];
  });
});

/** Active membership without redirects (for route handlers). Null if signed out or no membership. */
export async function getActiveMembership(): Promise<ActiveMembership | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const memberships = await listMemberships();
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  return memberships.find((m) => m.institutionId === preferred) ?? memberships[0] ?? null;
}

/** The membership the user is currently working in. Redirects to onboarding if none. */
export async function requireMembership(): Promise<ActiveMembership> {
  await requireUser();
  const memberships = await listMemberships();
  if (memberships.length === 0) redirect("/workspace/onboarding");
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  return memberships.find((m) => m.institutionId === preferred) ?? memberships[0]!;
}

export class ForbiddenError extends Error {
  constructor(permission: Permission) {
    super(`Missing permission: ${permission}`);
    this.name = "ForbiddenError";
  }
}

export function assertPermission(membership: ActiveMembership, permission: Permission): void {
  if (!can(membership.role, permission)) throw new ForbiddenError(permission);
}
