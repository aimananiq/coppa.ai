"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import type { Json } from "@/lib/supabase/database.types";
import { templateDefinitionSchema, type TemplateDefinition } from "@/lib/templates/schema";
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

const createSchema = z.object({
  baseTemplateId: z.uuid(),
  name: z.string().trim().min(2).max(160),
  version: z.string().trim().regex(/^\d+\.\d+\.\d+$/, "Version must look like 1.0.0"),
  sourceReference: z.string().trim().min(5, "Cite your institution's official form (title, version, owner)").max(1000),
});

/**
 * Create an institution draft from an existing template. Headings, guidance and
 * column labels come from the form (fields `s.<i>.heading`, `s.<i>.guidance`,
 * `s.<i>.c.<j>`); structure (sections, column keys, purposes) is copied from the base.
 */
export async function createTemplate(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("templates.manage");
    const parsed = createSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };

    const { data: base } = await supabase
      .from("templates")
      .select("id, doc_type, definition, institution_id, status")
      .eq("id", parsed.data.baseTemplateId)
      .neq("status", "retired")
      .maybeSingle();
    const baseDef = base ? templateDefinitionSchema.safeParse(base.definition) : null;
    if (!base || !baseDef?.success) return { ok: false, error: "Base template not found or invalid." };
    if (base.institution_id && base.institution_id !== membership.institutionId) return { ok: false, error: "Base template not found." };

    const str = (key: string) => {
      const v = fd.get(key);
      return typeof v === "string" ? v.trim() : "";
    };
    const definition: TemplateDefinition = {
      sections: baseDef.data.sections.map((section, i) => ({
        heading: str(`s.${i}.heading`) || section.heading,
        guidance: str(`s.${i}.guidance`) || undefined,
        table: section.table
          ? { ...section.table, columns: section.table.columns.map((c, j) => ({ key: c.key, label: str(`s.${i}.c.${j}`) || c.label })) }
          : undefined,
      })),
    };
    const checked = templateDefinitionSchema.safeParse(definition);
    if (!checked.success) return { ok: false, error: checked.error.issues[0]!.message };

    const { data, error } = await supabase
      .from("templates")
      .insert({
        institution_id: membership.institutionId,
        doc_type: base.doc_type,
        name: parsed.data.name,
        version: parsed.data.version,
        status: "draft_unverified",
        source_reference: parsed.data.sourceReference,
        definition: checked.data as unknown as NonNullable<Json>,
        created_by: user.id,
      })
      .select("id")
      .single();
    if (error || !data) {
      return { ok: false, error: error?.code === "23505" ? "A template of this type with that version already exists." : dbErrorMessage(error, "Could not create template.") };
    }
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "template.create", entityType: "template", entityId: data.id, details: { base: base.id } });
    revalidatePath("/workspace/settings/templates");
    return { ok: true, message: `Draft "${parsed.data.name}" v${parsed.data.version} created.` };
  });
}

const idSchema = z.object({ id: z.uuid() });

async function setStatus(fd: FormData, status: "verified" | "retired", action: string): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("templates.manage");
    const parsed = idSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Invalid template." };
    const { error, count } = await supabase
      .from("templates")
      .update({ status }, { count: "exact" })
      .eq("id", parsed.data.id)
      .eq("institution_id", membership.institutionId)
      .eq("status", status === "verified" ? "draft_unverified" : "verified");
    if (error || count === 0) return { ok: false, error: dbErrorMessage(error, "Template could not be updated.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action, entityType: "template", entityId: parsed.data.id });
    revalidatePath("/workspace/settings/templates");
    return { ok: true, message: status === "verified" ? "Template verified." : "Template retired." };
  });
}

export async function verifyTemplate(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return setStatus(fd, "verified", "template.verify");
}

export async function retireTemplate(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return setStatus(fd, "retired", "template.retire");
}

export async function deleteDraftTemplate(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("templates.manage");
    const parsed = idSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Invalid template." };
    const { error, count } = await supabase
      .from("templates")
      .delete({ count: "exact" })
      .eq("id", parsed.data.id)
      .eq("institution_id", membership.institutionId)
      .eq("status", "draft_unverified");
    if (error || count === 0) return { ok: false, error: dbErrorMessage(error, "Only draft templates can be deleted.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "template.delete", entityType: "template", entityId: parsed.data.id });
    revalidatePath("/workspace/settings/templates");
    return { ok: true, message: "Draft deleted." };
  });
}
