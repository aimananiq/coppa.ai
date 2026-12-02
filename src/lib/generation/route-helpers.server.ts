import "server-only";
import { z } from "zod";
import { jsonError } from "@/lib/http/errors";
import { authenticateProjectRequest } from "@/lib/projects/api.server";
import type { ActionOutcome, BookAuth } from "./actions.server";

/** Auth for textbook routes (same rules as projects: signed in, 2FA, agents.use). */
export async function authenticateBookRequest(): Promise<BookAuth | Response> {
  const auth = await authenticateProjectRequest();
  if (auth instanceof Response) return auth;
  return {
    supabase: auth.supabase,
    institutionId: auth.membership.institutionId,
    institutionName: auth.membership.institutionName,
    userId: auth.user.id,
    userName: auth.user.fullName ?? auth.user.email,
    role: auth.membership.role,
  };
}

export const uuid = z.uuid();

export function outcomeResponse<T extends object>(r: ActionOutcome<T>, okStatus = 200): Response {
  if (!r.ok) return jsonError(r.status, r.code, r.message);
  const { ok: _ok, ...rest } = r;
  void _ok;
  return Response.json(rest, { status: okStatus });
}
