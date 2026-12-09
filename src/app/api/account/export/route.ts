import { getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { jsonError } from "@/lib/http/errors";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Personal data export (PDPA access request): what the signed-in user provided or is recorded as doing.
 * Reads through the user's own RLS client, except the user's OWN audit entries (audit is admin-readable).
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");
  const limited = await rateLimit("accountExport", user.id);
  if (!limited.ok) return tooManyRequests(limited);

  const supabase = await createClient();
  const [profile, memberships, conversations, documents, versions, reviews] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, created_at, updated_at").eq("id", user.id).maybeSingle(),
    supabase.from("memberships").select("role, created_at, institution:institutions(name, slug)").eq("user_id", user.id),
    supabase.from("conversations").select("id, agent_id, title, created_at, messages(role, agent_id, content, created_at)").eq("user_id", user.id),
    supabase.from("documents").select("id, title, doc_type, status, created_at, updated_at, institution:institutions(name)").eq("created_by", user.id),
    supabase.from("document_versions").select("document_id, version, content, created_at").eq("created_by", user.id),
    supabase.from("document_reviews").select("document_id, version, decision, comment, created_at").eq("actor_id", user.id),
  ]);
  const { data: auditEntries } = await createServiceClient()
    .from("audit_logs")
    .select("action, entity_type, entity_id, details, created_at")
    .eq("actor_id", user.id)
    .order("created_at", { ascending: false })
    .limit(5000);

  const body = {
    exportedAt: new Date().toISOString(),
    notice:
      "Personal data held by coursefile.ai about this account. Institutional records you contributed to remain with your institution; this export includes your own contributions.",
    profile: profile.data,
    memberships: memberships.data ?? [],
    conversations: conversations.data ?? [],
    documentsAuthored: documents.data ?? [],
    documentVersionsAuthored: versions.data ?? [],
    reviewActions: reviews.data ?? [],
    auditEntries: auditEntries ?? [],
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="coppa-ai-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
