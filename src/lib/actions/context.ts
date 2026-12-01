import "server-only";
import { assertPermission, ForbiddenError, requireMembership, requireUser, type ActiveMembership, type SessionUser } from "@/lib/auth/dal";
import type { Permission } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export interface ActionContext {
  user: SessionUser;
  membership: ActiveMembership;
  supabase: Awaited<ReturnType<typeof createClient>>;
}

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

/** Resolve user, active membership and a user-scoped client; enforce a permission. */
export async function actionContext(permission: Permission): Promise<ActionContext> {
  const user = await requireUser();
  const membership = await requireMembership();
  assertPermission(membership, permission);
  return { user, membership, supabase: await createClient() };
}

/** Map common Postgres errors to user-facing messages without leaking internals. */
export function dbErrorMessage(error: { code?: string; message?: string } | null, fallback: string): string {
  if (!error) return fallback;
  switch (error.code) {
    case "23505":
      return "That code or identifier already exists.";
    case "23503":
      return "This item is still referenced by other records.";
    case "42501":
      return "You do not have permission to do that.";
    case "P0001":
    case "P0002":
      return error.message ?? fallback;
    default:
      return fallback;
  }
}

export function forbidden(err: unknown): ActionResult | null {
  return err instanceof ForbiddenError ? { ok: false, error: "Your role does not allow this action." } : null;
}
