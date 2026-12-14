import { z } from "zod";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { buildAttainmentTemplate } from "@/lib/attainment/xlsx";
import { jsonError } from "@/lib/http/errors";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Download the course-specific attainment template (.xlsx). */
export async function GET(_request: Request, ctx: RouteContext<"/api/courses/[courseId]/attainment/template">) {
  const { courseId } = await ctx.params;
  if (!z.uuid().safeParse(courseId).success) return jsonError(404, "not_found", "Course not found.");
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");
  const supabase = await createClient();
  const { data: course } = await supabase
    .from("courses")
    .select("id, code, name, course_outcomes(code, statement)")
    .eq("id", courseId)
    .eq("institution_id", membership.institutionId)
    .maybeSingle();
  if (!course) return jsonError(404, "not_found", "Course not found.");
  const clos = [...course.course_outcomes].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  if (clos.length === 0) return jsonError(409, "no_clos", "Add CLOs to this course first.");
  const buffer = await buildAttainmentTemplate(course, clos);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${course.code.replace(/[^\w-]/g, "_")}_attainment_template.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
