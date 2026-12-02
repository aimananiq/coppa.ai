import { z } from "zod";
import { getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { jsonError } from "@/lib/http/errors";
import { createClient } from "@/lib/supabase/server";
import { toPublicSupabaseUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Job status (RLS: members of the job's institution only). Includes a short-lived download URL when done. */
export async function GET(_request: Request, ctx: RouteContext<"/api/jobs/[jobId]">) {
  const { jobId } = await ctx.params;
  if (!z.uuid().safeParse(jobId).success) return jsonError(404, "not_found", "Job not found.");
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");

  const supabase = await createClient();
  const { data: job } = await supabase.from("jobs").select("id, type, status, result, error, updated_at").eq("id", jobId).single();
  if (!job) return jsonError(404, "not_found", "Job not found.");

  let downloadUrl: string | null = null;
  const path = (job.result as { path?: unknown } | null)?.path;
  if (job.status === "succeeded" && typeof path === "string") {
    const { data } = await supabase.storage.from("documents").createSignedUrl(path, 300);
    downloadUrl = data?.signedUrl ? toPublicSupabaseUrl(data.signedUrl) : null;
  }
  return Response.json({ id: job.id, type: job.type, status: job.status, error: job.error, downloadUrl, updatedAt: job.updated_at });
}
