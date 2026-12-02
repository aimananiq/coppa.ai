"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { describeKeyError, keyErrorStatus, listModelsWithKey, loadAiConfig } from "@/lib/ai/config.server";
import { chooseModel, EFFORT_LEVELS, lastFour, looksLikeApiKey, parseModelKey, type ModelOption } from "@/lib/ai/models";
import { PROVIDER_IDS, PROVIDERS, type ProviderId } from "@/lib/ai/providers";
import { masterKeys, seal, secretAad, SecretBoxError } from "@/lib/ai/secret-box";
import { audit } from "@/lib/audit/log";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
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

const providerSchema = z.enum(PROVIDER_IDS);
function providerFrom(fd: FormData | undefined): ProviderId | null {
  const parsed = providerSchema.safeParse(fd?.get("provider"));
  return parsed.success ? parsed.data : null;
}

/** Save (or replace) an institution API key for one provider after verifying it and loading all its models. */
export async function saveAiKey(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("institution.manage");
    const provider = providerFrom(fd) ?? "anthropic";
    const def = PROVIDERS[provider];
    const raw = fd.get("apiKey");
    const apiKey = typeof raw === "string" ? raw.trim() : "";
    if (!looksLikeApiKey(apiKey, provider)) {
      return { ok: false, error: `That does not look like an API key for ${def.label}${def.keyPlaceholder !== "…" ? ` (it starts with ${def.keyPlaceholder.replace("…", "")})` : ""}.` };
    }
    const limited = await rateLimit("aiKey", user.id);
    if (!limited.ok) return { ok: false, error: "Too many attempts. Try again later." };

    let masterKey: Buffer;
    try {
      masterKey = masterKeys()[0]!;
    } catch (err) {
      return { ok: false, error: err instanceof SecretBoxError ? `Server not ready to store keys: ${err.message}. Run pnpm setup:local.` : "Server error." };
    }

    let models: ModelOption[];
    try {
      models = await listModelsWithKey(apiKey, provider);
    } catch (err) {
      log.warn("ai.key_verify_failed", { institutionId: membership.institutionId, provider, status: keyErrorStatus(err) });
      return { ok: false, error: describeKeyError(provider, err) };
    }
    if (models.length === 0) return { ok: false, error: "The key works, but it has access to no chat models." };

    const { error: secretError } = await supabase.from("institution_ai_secrets").upsert({
      institution_id: membership.institutionId,
      provider,
      encrypted_key: seal(apiKey, secretAad(membership.institutionId, provider), masterKey),
      updated_by: user.id,
    });
    if (secretError) return { ok: false, error: dbErrorMessage(secretError, "Could not save the key.") };
    const { error } = await supabase.from("institution_ai_providers").upsert({
      institution_id: membership.institutionId,
      provider,
      key_last4: lastFour(apiKey),
      models: models as unknown as NonNullable<Json>,
      models_refreshed_at: new Date().toISOString(),
      updated_by: user.id,
    });
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not save the model list.") };
    await ensureDefaultModel(supabase, membership.institutionId, user.id);
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "ai.key_set", entityType: "institution", entityId: membership.institutionId, details: { provider, models: models.length } });
    revalidatePath("/workspace", "layout");
    return { ok: true, message: `${def.label} key saved. ${models.length} models available.` };
  });
}

/** Keep the institution default pointing at an available model (first model once any key exists). */
async function ensureDefaultModel(supabase: SupabaseClient<Database>, institutionId: string, userId: string) {
  const config = await loadAiConfig(supabase, institutionId);
  const next = config.models.length ? chooseModel(config.models, config.defaultModel, "anthropic:claude-opus-5-5") : null;
  if (next === config.defaultModel) return;
  await supabase.from("institution_ai_settings").upsert({ institution_id: institutionId, default_model: next, updated_by: userId });
}

/** Re-load one provider's model list (new models appear automatically). */
export async function refreshAiModels(_prev: ActionResult | null, fd?: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("institution.manage");
    const provider = providerFrom(fd) ?? "anthropic";
    const limited = await rateLimit("aiKey", user.id);
    if (!limited.ok) return { ok: false, error: "Too many attempts. Try again later." };
    const config = await loadAiConfig(supabase, membership.institutionId);
    const connection = config.connections.find((c) => c.provider === provider && c.source === "institution");
    if (!connection?.apiKey) return { ok: false, error: connection?.problem ?? "Save a key for this provider first." };
    let models: ModelOption[];
    try {
      models = await listModelsWithKey(connection.apiKey, provider);
    } catch (err) {
      return { ok: false, error: describeKeyError(provider, err) };
    }
    if (models.length === 0) return { ok: false, error: "The key works, but it has access to no chat models (list not changed)." };
    const { error } = await supabase
      .from("institution_ai_providers")
      .update({ models: models as unknown as NonNullable<Json>, models_refreshed_at: new Date().toISOString(), updated_by: user.id })
      .eq("institution_id", membership.institutionId)
      .eq("provider", provider);
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not update the model list.") };
    await ensureDefaultModel(supabase, membership.institutionId, user.id);
    revalidatePath("/workspace", "layout");
    return { ok: true, message: `${models.length} models available.` };
  });
}

const prefsSchema = z.object({
  defaultModel: z.string().max(170).refine((v) => parseModelKey(v) !== null),
  effort: z.enum(EFFORT_LEVELS),
  memberModelChoice: z.boolean(),
});

export async function saveAiPreferences(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("institution.manage");
    const parsed = prefsSchema.safeParse({ ...Object.fromEntries(fd), memberModelChoice: fd.get("memberModelChoice") === "on" });
    if (!parsed.success) return { ok: false, error: "Choose a model and an effort level." };
    const config = await loadAiConfig(supabase, membership.institutionId);
    if (!config.models.some((m) => m.key === parsed.data.defaultModel)) {
      return { ok: false, error: "That model is not available with the connected keys." };
    }
    const { error } = await supabase.from("institution_ai_settings").upsert({
      institution_id: membership.institutionId,
      default_model: parsed.data.defaultModel,
      effort: parsed.data.effort,
      member_model_choice: parsed.data.memberModelChoice,
      updated_by: user.id,
    });
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not save preferences.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "ai.preferences", entityType: "institution", entityId: membership.institutionId, details: parsed.data });
    revalidatePath("/workspace", "layout");
    return { ok: true, message: "Preferences saved." };
  });
}

export async function removeAiKey(_prev: ActionResult | null, fd?: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("institution.manage");
    const provider = providerFrom(fd) ?? "anthropic";
    const { error } = await supabase.from("institution_ai_secrets").delete().eq("institution_id", membership.institutionId).eq("provider", provider);
    if (error) return { ok: false, error: dbErrorMessage(error, "Could not remove the key.") };
    await supabase.from("institution_ai_providers").delete().eq("institution_id", membership.institutionId).eq("provider", provider);
    await ensureDefaultModel(supabase, membership.institutionId, user.id);
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "ai.key_removed", entityType: "institution", entityId: membership.institutionId, details: { provider } });
    revalidatePath("/workspace", "layout");
    return { ok: true, message: `${PROVIDERS[provider].label} key removed.` };
  });
}
