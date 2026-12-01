import { z } from "zod";
import { cookies } from "next/headers";
import { ACTIVE_INSTITUTION_COOKIE, getCurrentUser, listMemberships } from "@/lib/auth/dal";
import { audit } from "@/lib/audit/log";
import { EXPORT_CONTENT_TYPES, renderExport, toExportDocument } from "@/lib/export/build";
import { fromZod, jsonError } from "@/lib/http/errors";
import { createClient } from "@/lib/supabase/server";
import { enqueueExport } from "@/lib/queue/queues";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  format: z.enum(["docx", "xlsx"]),
  version: z.coerce.number().int().positive().optional(),
});

/** Synchronous export download. Reads through RLS as the signed-in user. */
export async function GET(request: Request, ctx: RouteContext<"/api/documents/[documentId]/export">) {
  const { documentId } = await ctx.params;
  if (!z.uuid().safeParse(documentId).success) return jsonError(404, "not_found", "Document not found.");
  const url = new URL(request.url);
  const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return fromZod(parsed.error);

  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const memberships = await listMemberships();
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  const membership = memberships.find((m) => m.institutionId === preferred) ?? memberships[0];
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");

  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, title, doc_type, current_version, institution_id")
    .eq("id", documentId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!doc) return jsonError(404, "not_found", "Document not found.");

  const versionNumber = parsed.data.version ?? doc.current_version;
  const { data: version } = await supabase
    .from("document_versions")
    .select("content, version")
    .eq("document_id", doc.id)
    .eq("version", versionNumber)
    .single();
  if (!version) return jsonError(404, "version_not_found", "Version not found.");

  const buffer = await renderExport(
    toExportDocument({ title: doc.title, docType: doc.doc_type, version: version.version, content: version.content }),
    parsed.data.format,
  );
  await audit({
    institutionId: doc.institution_id,
    actorId: user.id,
    action: "document.export",
    entityType: "document",
    entityId: doc.id,
    details: { format: parsed.data.format, version: version.version },
  });

  const safeName = doc.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 80) || "document";
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": EXPORT_CONTENT_TYPES[parsed.data.format],
      "Content-Disposition": `attachment; filename="${safeName}_v${version.version}.${parsed.data.format}"`,
      "Cache-Control": "no-store",
    },
  });
}

const postSchema = z.object({ format: z.enum(["docx", "xlsx"]) });

/**
 * Background export: renders the current version in the worker and stores it in
 * Supabase Storage under <institution>/exports/. Returns 202 with the job id.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/documents/[documentId]/export">) {
  const { documentId } = await ctx.params;
  if (!z.uuid().safeParse(documentId).success) return jsonError(404, "not_found", "Document not found.");
  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);

  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const memberships = await listMemberships();
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  const membership = memberships.find((m) => m.institutionId === preferred) ?? memberships[0];
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");

  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, current_version, institution_id")
    .eq("id", documentId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!doc) return jsonError(404, "not_found", "Document not found.");

  const { data: job, error } = await supabase
    .from("jobs")
    .insert({
      institution_id: doc.institution_id,
      type: "document.export",
      payload: { documentId: doc.id, version: doc.current_version, format: parsed.data.format },
      created_by: user.id,
    })
    .select("id")
    .single();
  if (error || !job) return jsonError(500, "job_create_failed", "Could not create export job.");

  try {
    await enqueueExport({
      jobRowId: job.id,
      institutionId: doc.institution_id,
      documentId: doc.id,
      version: doc.current_version,
      format: parsed.data.format,
    });
  } catch (err) {
    console.error("[export] enqueue failed:", err instanceof Error ? err.message : err);
    return jsonError(503, "queue_unavailable", "Background processing is unavailable. Use direct download instead.");
  }
  return Response.json({ jobId: job.id, status: "queued" }, { status: 202 });
}
