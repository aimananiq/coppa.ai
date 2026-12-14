import { z } from "zod";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { parseAttainmentRows } from "@/lib/attainment/sheet";
import { readFirstSheetBounded, XlsxReadError } from "@/lib/attainment/xlsx-reader";
import { jsonError } from "@/lib/http/errors";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;
const sessionSchema = z.string().trim().regex(/^[A-Za-z0-9 /._-]{2,40}$/, "Session: 2–40 letters, numbers, spaces or / . _ -");

/**
 * Import attainment scores (multipart: file=.xlsx, session). Student-level data is aggregated
 * in memory; only per-CLO counts, sums and histograms are stored.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/courses/[courseId]/attainment">) {
  const { courseId } = await ctx.params;
  if (!z.uuid().safeParse(courseId).success) return jsonError(404, "not_found", "Course not found.");
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");
  if (!can(membership.role, "documents.create")) return jsonError(403, "forbidden", "Your role cannot import results.");
  const limited = await rateLimit("attainmentImport", user.id);
  if (!limited.ok) return tooManyRequests(limited);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const session = sessionSchema.safeParse(form?.get("session"));
  if (!session.success) return jsonError(400, "invalid_session", session.error.issues[0]!.message);
  if (!(file instanceof File) || file.size === 0) return jsonError(400, "invalid_request", "Choose the completed template (.xlsx).");
  if (file.size > MAX_BYTES) return jsonError(413, "too_large", "The spreadsheet must be 2 MB or smaller.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!file.name.toLowerCase().endsWith(".xlsx") || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return jsonError(415, "unsupported_type", "Upload the .xlsx template.");
  }

  const supabase = await createClient();
  const { data: course } = await supabase
    .from("courses")
    .select("id, code, course_outcomes(id, code)")
    .eq("id", courseId)
    .eq("institution_id", membership.institutionId)
    .maybeSingle();
  if (!course) return jsonError(404, "not_found", "Course not found.");

  // Bounded reader: capped decompression, linear parse, hard row/column limits (P4-F1).
  let rows: unknown[][];
  try {
    rows = readFirstSheetBounded(bytes);
  } catch (err) {
    return jsonError(422, "unreadable", err instanceof XlsxReadError ? err.message : "The spreadsheet could not be read.");
  }
  const parsed = parseAttainmentRows(rows, course.course_outcomes.map((c) => c.code));
  if (parsed.errors.length > 0) return Response.json({ error: { code: "invalid_sheet", message: "The sheet has problems.", details: parsed.errors } }, { status: 422 });

  const idByCode = new Map(course.course_outcomes.map((c) => [c.code, c.id]));
  const { data: offeringId, error } = await supabase.rpc("import_attainment", {
    p_course: course.id,
    p_session: session.data,
    p_students: parsed.students,
    p_source_file: "",
    p_results: parsed.aggregates.map((a) => ({ clo_id: idByCode.get(a.code), assessed: a.assessed, score_sum: a.scoreSum, histogram: a.histogram })),
  });
  if (error?.code === "42501") return jsonError(403, "replace_forbidden", error.message);
  if (error || !offeringId) return jsonError(500, "import_failed", "The results could not be saved.");
  // The database function writes the audit entry (also covers direct RPC calls).
  return Response.json({ offeringId, students: parsed.students, warnings: parsed.warnings }, { status: 201 });
}
