/**
 * Role-based access control. This mirrors the RLS policies in
 * supabase/migrations — RLS is the enforcement boundary; these checks drive
 * UI affordances and fail fast in server code. Keep both in sync.
 */
export const ROLES = ["owner", "admin", "qa_officer", "programme_leader", "lecturer", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "institution.manage",
  "members.manage",
  "academic_structure.write",
  "rulesets.manage",
  "templates.manage",
  "documents.create",
  "documents.edit_any",
  "documents.delete",
  "documents.approve",
  "knowledge.manage",
  "audit.read",
  "agents.use",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const GRANTS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: [
    "institution.manage",
    "members.manage",
    "academic_structure.write",
    "rulesets.manage",
    "templates.manage",
    "documents.create",
    "documents.edit_any",
    "documents.delete",
    "documents.approve",
    "knowledge.manage",
    "audit.read",
    "agents.use",
  ],
  qa_officer: [
    "rulesets.manage",
    "templates.manage",
    "documents.create",
    "documents.edit_any",
    "documents.approve",
    "knowledge.manage",
    "audit.read",
    "agents.use",
  ],
  programme_leader: ["academic_structure.write", "documents.create", "documents.edit_any", "documents.approve", "agents.use"],
  lecturer: ["documents.create", "agents.use"],
  viewer: [],
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function can(role: Role, permission: Permission): boolean {
  return GRANTS[role].includes(permission);
}

export function permissionsFor(role: Role): readonly Permission[] {
  return GRANTS[role];
}

/** Whether `actor` may assign `target` role. Only owners may create other owners. */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (!can(actor, "members.manage")) return false;
  if (target === "owner") return actor === "owner";
  return true;
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Administrator",
  qa_officer: "QA Officer",
  programme_leader: "Programme Leader",
  lecturer: "Lecturer",
  viewer: "Viewer",
};
