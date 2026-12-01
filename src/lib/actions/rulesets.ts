"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rowToRuleset } from "@/lib/academic/active-ruleset";
import { rulesetSchema } from "@/lib/academic/ruleset";
import { audit } from "@/lib/audit/log";
import type { Json } from "@/lib/supabase/database.types";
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

const optionalNumber = z.union([z.literal("").transform(() => null), z.coerce.number().positive().max(1000)]);

const createSchema = z.object({
  baseRulesetId: z.uuid(),
  key: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, "Key: lowercase letters, numbers and hyphens").max(60),
  version: z.string().trim().regex(/^\d+\.\d+\.\d+$/, "Version must look like 1.0.0"),
  sourceReference: z.string().trim().min(5, "Cite the authoritative source document (title, version, section)").max(1000),
  notionalHoursPerCredit: optionalNumber,
  assessmentTotalPercent: z.coerce.number().positive().max(100),
  cloAttainmentThresholdPercent: z.union([z.literal("").transform(() => null), z.coerce.number().min(0).max(100)]),
  cloTargetPercent: z.union([z.literal("").transform(() => null), z.coerce.number().min(0).max(100)]),
  requireFullPloCoverage: z.union([z.literal("on").transform(() => true), z.undefined().transform(() => false)]),
});

/** Create a draft ruleset derived from an existing one (verbs/levels copied, parameters overridden). */
export async function createRuleset(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("rulesets.manage");
    const raw = Object.fromEntries(fd);
    const parsed = createSchema.safeParse({
      ...raw,
      requireFullPloCoverage: raw.requireFullPloCoverage ?? undefined,
      cloAttainmentThresholdPercent: raw.cloAttainmentThresholdPercent ?? "",
      cloTargetPercent: raw.cloTargetPercent ?? "",
    });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };

    const { data: baseRow } = await supabase.from("academic_rulesets").select("*").eq("id", parsed.data.baseRulesetId).single();
    const base = baseRow ? rowToRuleset(baseRow) : null;
    if (!base) return { ok: false, error: "Base ruleset not found or invalid." };

    const candidate = rulesetSchema.safeParse({
      key: parsed.data.key,
      version: parsed.data.version,
      status: "draft_unverified",
      sourceReference: parsed.data.sourceReference,
      rules: {
        ...base.rules,
        notionalHoursPerCredit: parsed.data.notionalHoursPerCredit,
        assessmentTotalPercent: parsed.data.assessmentTotalPercent,
        requireFullPloCoverage: parsed.data.requireFullPloCoverage,
        cloAttainmentThresholdPercent: parsed.data.cloAttainmentThresholdPercent,
        cloTargetPercent: parsed.data.cloTargetPercent,
      },
    });
    if (!candidate.success) return { ok: false, error: candidate.error.issues[0]!.message };

    const { data, error } = await supabase
      .from("academic_rulesets")
      .insert({
        institution_id: membership.institutionId,
        key: candidate.data.key,
        version: candidate.data.version,
        status: "draft_unverified",
        source_reference: candidate.data.sourceReference,
        rules: candidate.data.rules as unknown as NonNullable<Json>,
        created_by: user.id,
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: dbErrorMessage(error, "Could not create ruleset.") };
    await audit({
      institutionId: membership.institutionId,
      actorId: user.id,
      action: "ruleset.create",
      entityType: "ruleset",
      entityId: data.id,
      details: { key: candidate.data.key, version: candidate.data.version, base: parsed.data.baseRulesetId },
    });
    revalidatePath("/workspace/settings/rulesets");
    return { ok: true, message: `Draft ${candidate.data.key}@${candidate.data.version} created.` };
  });
}

const idSchema = z.object({ id: z.uuid() });

export async function verifyRuleset(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("rulesets.manage");
    const parsed = idSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Invalid ruleset." };
    const { error } = await supabase.rpc("verify_ruleset", { p_ruleset: parsed.data.id });
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not verify ruleset.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "ruleset.verify", entityType: "ruleset", entityId: parsed.data.id });
    revalidatePath("/workspace/settings/rulesets");
    return { ok: true, message: "Ruleset verified." };
  });
}

export async function retireRuleset(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("rulesets.manage");
    const parsed = idSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Invalid ruleset." };
    const { data: inst } = await supabase.from("institutions").select("active_ruleset_id").eq("id", membership.institutionId).single();
    if (inst?.active_ruleset_id === parsed.data.id) return { ok: false, error: "Choose a different active ruleset before retiring this one." };
    const { error, count } = await supabase
      .from("academic_rulesets")
      .update({ status: "retired" }, { count: "exact" })
      .eq("id", parsed.data.id)
      .eq("institution_id", membership.institutionId);
    if (error || count === 0) return { ok: false, error: dbErrorMessage(error, "Could not retire ruleset.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "ruleset.retire", entityType: "ruleset", entityId: parsed.data.id });
    revalidatePath("/workspace/settings/rulesets");
    return { ok: true, message: "Ruleset retired." };
  });
}

export async function deleteDraftRuleset(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("rulesets.manage");
    const parsed = idSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Invalid ruleset." };
    const { error, count } = await supabase
      .from("academic_rulesets")
      .delete({ count: "exact" })
      .eq("id", parsed.data.id)
      .eq("institution_id", membership.institutionId)
      .eq("status", "draft_unverified");
    if (error || count === 0) return { ok: false, error: dbErrorMessage(error, "Only draft rulesets can be deleted.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "ruleset.delete", entityType: "ruleset", entityId: parsed.data.id });
    revalidatePath("/workspace/settings/rulesets");
    return { ok: true, message: "Draft deleted." };
  });
}

export async function setActiveRuleset(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("rulesets.manage");
    const parsed = idSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { ok: false, error: "Invalid ruleset." };
    const { error } = await supabase.rpc("set_active_ruleset", { p_institution: membership.institutionId, p_ruleset: parsed.data.id });
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not set the active ruleset.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "ruleset.activate", entityType: "ruleset", entityId: parsed.data.id });
    revalidatePath("/workspace", "layout");
    return { ok: true, message: "Active ruleset updated." };
  });
}
