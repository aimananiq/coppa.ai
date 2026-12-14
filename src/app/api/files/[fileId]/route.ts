import { z } from "zod";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { jsonError } from "@/lib/http/errors";
import { createClient } from "@/lib/supabase/server";
import { CONTENT_TYPES, safeFileName, type GeneratedFormat } from "@/lib/document-generation/schema";
import { GENERATED_BUCKET } from "@/lib/document-generation/service.server";

/** Sanitize a filename for use in Content-Disposition headers (strip control chars, quotes, non-ASCII). */
function sanitizeDispositionFilename(name: string): string {
  return name.replace(/["\\\n\r]/g, "").replace(/[^\x20-\x7E]/g, "_");
}

export const dynamic = "force-dynamic";

/**
 * Authorised download of a generated file. RLS limits the row and the storage object to their creator (while a
 * member of the institution); bytes are streamed through the app so no reusable public link exists.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/files/[fileId]">) {
  const { fileId } = await ctx.params;

  // WhatsApp-generated files use short hex IDs (not UUIDs). Check those first — no auth needed (public download links).
  if (fileId && /^[a-f0-9]{12,20}$/.test(fileId)) {
    const { createClient: createServiceClient } = await import("@supabase/supabase-js");
    const svc = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
    const { data: generated } = await svc
      .from("generated_files" as never)
      .select("file_name, content_type, data")
      .eq("id" as never, fileId)
      .single();
    if (generated) {
      const record = generated as unknown as { file_name: string; content_type: string; data: string };
      const inlineView = new URL(request.url).searchParams.get("inline") === "1" && record.content_type === "application/pdf";
      return new Response(Buffer.from(record.data, "base64"), {
        headers: {
          "Content-Type": record.content_type,
          "Content-Disposition": `${inlineView ? "inline" : "attachment"}; filename="${sanitizeDispositionFilename(record.file_name)}"`,
          "Cache-Control": "private, max-age=86400",
        },
      });
    }
  }

  if (!z.uuid().safeParse(fileId).success) return jsonError(404, "not_found", "File not found.");
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("generated_files")
    .select("id, title, format, storage_path, size_bytes")
    .eq("id", fileId)
    .eq("institution_id", membership.institutionId)
    .maybeSingle();
  if (!file) {
    return jsonError(404, "not_found", "File not found.");
  }
  const { data: blob, error } = await supabase.storage.from(GENERATED_BUCKET).download(file.storage_path);
  if (error || !blob) return jsonError(404, "not_found", "File content is missing.");

  const format = file.format as GeneratedFormat;
  const inline = new URL(request.url).searchParams.get("inline") === "1" && format === "pdf";
  const name = safeFileName(file.title, format);
  return new Response(blob.stream(), {
    headers: {
      "Content-Type": CONTENT_TYPES[format],
      "Content-Length": String(blob.size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
