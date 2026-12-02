import { can, type Role } from "../rbac/roles";

/**
 * Authorisation re-check for background jobs (the worker uses the service role and runs long after the request):
 * the textbook's owner must still be a member allowed to use agents, still own the project, and the textbook's model
 * must be one their role may use (so a direct database insert cannot force an expensive model — TB-2/TB-4).
 * Returns a user-facing reason, or null when allowed.
 */
export function evaluateAccess(input: { role: Role | null; projectOwned: boolean; modelKey: string; allowedModelKeys: readonly string[] }): string | null {
  if (!input.role) return "The textbook owner is no longer a member of this institution.";
  if (!can(input.role, "agents.use")) return "The textbook owner's role can no longer use AI agents.";
  if (!input.projectOwned) return "The project of this textbook is no longer available to its owner.";
  if (!input.allowedModelKeys.includes(input.modelKey)) return "The model chosen for this textbook is not available to its owner (the institution may have restricted model choice). Create the textbook again with an allowed model.";
  return null;
}

/** Institution-wide generation budget for a rolling 30 days (tokens). Configurable with COPPA_INSTITUTION_MONTHLY_TOKENS. */
export function monthlyInstitutionTokens(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.COPPA_INSTITUTION_MONTHLY_TOKENS);
  return Number.isFinite(n) && n >= 100_000 ? Math.floor(n) : 10_000_000;
}
