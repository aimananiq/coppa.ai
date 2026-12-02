"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { GENERATED_BUCKET } from "@/lib/document-generation/service.server";
import { audit } from "@/lib/audit/log";
import { actionContext, dbErrorMessage, forbidden, type ActionResult } from "./context";

async function guarded(run: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await run();
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

const renameSchema = z.object({ fileId: z.uuid(), title: z.string().trim().min(3).max(200) });

export async function renameGeneratedFile(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership } = await actionContext("agents.use");
    const parsed = renameSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Enter a name of 3–200 characters." };
    const { data, error } = await supabase
      .from("generated_files")
      .update({ title: parsed.data.title })
      .eq("id", parsed.data.fileId)
      .eq("institution_id", membership.institutionId)
      .select("id");
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not rename the file.") };
    if (!data?.length) return { ok: false, error: "File not found." };
    revalidatePath("/workspace/files");
    return { ok: true, message: "Renamed." };
  });
}

export async function deleteGeneratedFile(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("agents.use");
    const fileId = z.uuid().safeParse(fd.get("fileId"));
    if (!fileId.success) return { ok: false, error: "File not found." };
    const { data: file } = await supabase
      .from("generated_files")
      .select("id, storage_path, format")
      .eq("id", fileId.data)
      .eq("institution_id", membership.institutionId)
      .maybeSingle();
    if (!file) return { ok: false, error: "File not found." };
    const { error: storageError } = await supabase.storage.from(GENERATED_BUCKET).remove([file.storage_path]);
    if (storageError) return { ok: false, error: "Could not delete the stored file." };
    const { error } = await supabase.from("generated_files").delete().eq("id", file.id);
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not delete the file record.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "file.deleted", entityType: "generated_file", entityId: file.id, details: { format: file.format } });
    revalidatePath("/workspace/files");
    return { ok: true, message: "Deleted." };
  });
}
