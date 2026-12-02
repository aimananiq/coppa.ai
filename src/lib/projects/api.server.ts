import "server-only";
import { z } from "zod";
import { getActiveMembership, getCurrentUser, mfaPending, type ActiveMembership, type SessionUser } from "@/lib/auth/dal";
import { jsonError } from "@/lib/http/errors";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export interface ProjectAuth {
  user: SessionUser;
  membership: ActiveMembership;
  supabase: Awaited<ReturnType<typeof createClient>>;
}

/** Common checks for project routes: signed in, 2FA satisfied, institution member allowed to use agents. */
export async function authenticateProjectRequest(): Promise<ProjectAuth | Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");
  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");
  if (!can(membership.role, "agents.use")) return jsonError(403, "forbidden", "Your role cannot use academic projects.");
  return { user, membership, supabase: await createClient() };
}

export const uuidParam = z.uuid();

/** The caller's own project in the active institution (RLS also enforces ownership). */
export async function loadOwnProject(auth: ProjectAuth, projectId: string) {
  if (!uuidParam.safeParse(projectId).success) return null;
  const { data } = await auth.supabase
    .from("academic_projects")
    .select("id, title, status, context, context_version, canonical_table4_id, updated_at")
    .eq("id", projectId)
    .eq("institution_id", auth.membership.institutionId)
    .maybeSingle();
  return data;
}

export type DocumentListItem = {
  id: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  category: string;
  categorySource: string;
  categoryConfidence: number | null;
  approvalStatus: string;
  version: number;
  status: string;
  statusDetail: string | null;
  stats: unknown;
  createdAt: string;
  processedAt: string | null;
};

export async function listDocuments(auth: ProjectAuth, projectId: string): Promise<DocumentListItem[]> {
  const { data } = await auth.supabase
    .from("project_documents")
    .select("id, file_name, mime_type, size_bytes, category, category_source, category_confidence, approval_status, version, status, status_detail, extract_stats, created_at, processed_at")
    .eq("project_id", projectId)
    .eq("institution_id", auth.membership.institutionId)
    .order("created_at", { ascending: true });
  return (data ?? []).map((d) => ({
    id: d.id,
    fileName: d.file_name,
    mime: d.mime_type,
    sizeBytes: d.size_bytes,
    category: d.category,
    categorySource: d.category_source,
    categoryConfidence: d.category_confidence,
    approvalStatus: d.approval_status,
    version: d.version,
    status: d.status,
    statusDetail: d.status_detail,
    stats: d.extract_stats,
    createdAt: d.created_at,
    processedAt: d.processed_at,
  }));
}
