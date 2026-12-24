import "server-only";
import { requireUser } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";

const PLATFORM_ADMINS = new Set(["emanbukhori@gmail.com", "em4nbukhori@gmail.com"]);

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Admin access required.");
  }

  const { id } = await params;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  const { data: survey } = await db
    .from("surveys")
    .select("slug, title")
    .eq("id", id)
    .maybeSingle();

  if (!survey) return jsonError(404, "not_found", "Survey not found.");

  const { data: responses } = await db
    .from("survey_responses")
    .select("data, respondent_meta, submitted_at")
    .eq("survey_id", id)
    .order("submitted_at", { ascending: true });

  const rows = (responses ?? []) as Array<{
    data: Record<string, unknown>;
    respondent_meta: Record<string, unknown>;
    submitted_at: string;
  }>;

  if (rows.length === 0) {
    return new Response("No responses", { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  // Collect all data keys
  const allKeys = new Set<string>();
  for (const r of rows) {
    for (const key of Object.keys(r.data)) {
      allKeys.add(key);
    }
  }
  const dataKeys = [...allKeys].sort();

  // Build CSV
  const headers = ["submitted_at", ...dataKeys, "time_spent_seconds"];
  const csvRows = [headers.join(",")];

  for (const r of rows) {
    const values = [
      r.submitted_at,
      ...dataKeys.map((k) => {
        const val = r.data[k];
        if (val === null || val === undefined) return "";
        const str = typeof val === "object" ? JSON.stringify(val) : String(val);
        // Escape CSV: wrap in quotes if contains comma, newline or quote
        if (str.includes(",") || str.includes("\n") || str.includes('"')) {
          return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
      }),
      String((r.respondent_meta as Record<string, unknown>)?.timeSpentSeconds ?? ""),
    ];
    csvRows.push(values.join(","));
  }

  const csv = csvRows.join("\n");
  const slug = (survey as { slug: string }).slug;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="survey-${slug}-responses.csv"`,
    },
  });
}
