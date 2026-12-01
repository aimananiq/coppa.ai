"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { assertPermission, requireMembership, requireUser } from "@/lib/auth/dal";
import { DOCUMENT_TYPES, emptyDocumentContent } from "@/lib/documents/types";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "./auth";

const createSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(300),
  docType: z.enum(DOCUMENT_TYPES.map((d) => d.id) as [string, ...string[]]),
});

export async function createDocument(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const membership = await requireMembership();
  try {
    assertPermission(membership, "documents.create");
  } catch {
    return { error: "Your role cannot create documents." };
  }
  const parsed = createSchema.safeParse({ title: formData.get("title"), docType: formData.get("docType") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { data: doc, error } = await supabase
    .from("documents")
    .insert({
      institution_id: membership.institutionId,
      doc_type: parsed.data.docType,
      title: parsed.data.title,
      created_by: user.id,
      current_version: 1,
    })
    .select("id")
    .single();
  if (error || !doc) return { error: "Could not create the document." };

  const { error: versionError } = await supabase.from("document_versions").insert({
    document_id: doc.id,
    institution_id: membership.institutionId,
    version: 1,
    content: emptyDocumentContent(parsed.data.title) as unknown as NonNullable<Json>,
    created_by: user.id,
  });
  if (versionError) return { error: "Document created but its first version failed to save." };

  await audit({ institutionId: membership.institutionId, actorId: user.id, action: "document.create", entityType: "document", entityId: doc.id });
  redirect(`/workspace/documents/${doc.id}`);
}

const saveSchema = z.object({
  documentId: z.uuid(),
  baseVersion: z.number().int().positive(),
  content: z.object({ type: z.literal("doc"), content: z.array(z.unknown()).optional() }).passthrough(),
});

export type SaveResult = { ok: true; version: number } | { ok: false; error: string };

/** Save editor content as a new immutable version (optimistic concurrency on baseVersion). */
export async function saveDocumentVersion(input: z.input<typeof saveSchema>): Promise<SaveResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid document content." };
  const user = await requireUser();
  const membership = await requireMembership();
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, institution_id, current_version")
    .eq("id", parsed.data.documentId)
    .eq("institution_id", membership.institutionId)
    .single();
  if (!doc) return { ok: false, error: "Document not found." };
  if (doc.current_version !== parsed.data.baseVersion) {
    return { ok: false, error: `This document was updated elsewhere (now v${doc.current_version}). Reload before saving.` };
  }

  const next = doc.current_version + 1;
  const { error: insertError } = await supabase.from("document_versions").insert({
    document_id: doc.id,
    institution_id: doc.institution_id,
    version: next,
    content: parsed.data.content as unknown as NonNullable<Json>,
    created_by: user.id,
  });
  if (insertError) {
    return { ok: false, error: insertError.code === "23505" ? "A newer version was saved concurrently. Reload." : "Save failed." };
  }
  const { error: updateError } = await supabase.from("documents").update({ current_version: next }).eq("id", doc.id);
  if (updateError) return { ok: false, error: "Version saved but document pointer was not updated (permission?)." };

  await audit({ institutionId: doc.institution_id, actorId: user.id, action: "document.save", entityType: "document", entityId: doc.id, details: { version: next } });
  revalidatePath(`/workspace/documents/${doc.id}`);
  return { ok: true, version: next };
}
