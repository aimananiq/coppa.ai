import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { SURVEY_SCHEMAS } from "@/lib/survey/schemas";
import { jsonError } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

const RespondBody = z.object({
  slug: z.string().min(1).max(100),
  data: z.record(z.string(), z.unknown()),
  respondentMeta: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  let body: z.infer<typeof RespondBody>;
  try {
    const raw = await request.json();
    const parsed = RespondBody.safeParse(raw);
    if (!parsed.success) return jsonError(400, "invalid_body", "Invalid survey response.");
    body = parsed.data;
  } catch {
    return jsonError(400, "invalid_json", "Invalid JSON body.");
  }

  // Validate survey exists
  if (!SURVEY_SCHEMAS[body.slug]) {
    return jsonError(404, "survey_not_found", "Survey not found.");
  }

  const supabase = createServiceClient();

  // Look up survey ID by slug
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: survey } = await (supabase as any)
    .from("surveys")
    .select("id, status")
    .eq("slug", body.slug)
    .maybeSingle();

  if (!survey) {
    // Auto-create survey record if it doesn't exist in DB yet (first response seeds it)
    const schema = SURVEY_SCHEMAS[body.slug]!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: created, error: createErr } = await (supabase as any)
      .from("surveys")
      .insert({
        slug: body.slug,
        title: schema.title,
        description: schema.description,
        schema: schema.schema,
        status: "active",
      })
      .select("id")
      .single();

    if (createErr) return jsonError(500, "create_failed", "Failed to initialize survey.");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: insertErr } = await (supabase as any)
      .from("survey_responses")
      .insert({
        survey_id: (created as { id: string }).id,
        data: body.data,
        respondent_meta: body.respondentMeta ?? {},
      });

    if (insertErr) return jsonError(500, "save_failed", "Failed to save response.");
    return NextResponse.json({ ok: true });
  }

  if ((survey as { status: string }).status !== "active") {
    return jsonError(400, "survey_closed", "This survey is no longer accepting responses.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: insertErr } = await (supabase as any)
    .from("survey_responses")
    .insert({
      survey_id: (survey as { id: string }).id,
      data: body.data,
      respondent_meta: body.respondentMeta ?? {},
    });

  if (insertErr) return jsonError(500, "save_failed", "Failed to save response.");
  return NextResponse.json({ ok: true });
}
