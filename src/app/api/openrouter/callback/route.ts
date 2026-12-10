import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getActiveMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { exchangeCode } from "@/lib/openrouter/oauth";
import { listModelsWithKey } from "@/lib/ai/config.server";
import { masterKeys, seal, secretAad } from "@/lib/ai/secret-box";
import { lastFour } from "@/lib/ai/models";
import { audit } from "@/lib/audit/log";
import { log } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export const dynamic = "force-dynamic";

const COOKIE_NAME = "or_pkce_verifier";

/** GET /api/openrouter/callback?code=... — exchanges the PKCE code for an OpenRouter API key */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");

  if (!code) {
    redirect("/workspace/settings/ai?openrouter=error&reason=missing_code");
  }

  const cookieStore = await cookies();
  const verifier = cookieStore.get(COOKIE_NAME)?.value ?? null;

  // Clear the PKCE verifier cookie — single use only
  cookieStore.delete(COOKIE_NAME);

  if (!verifier) {
    redirect("/workspace/settings/ai?openrouter=error&reason=missing_verifier");
  }

  const membership = await getActiveMembership();
  if (!membership || !can(membership.role, "institution.manage")) {
    redirect("/workspace/settings/ai?openrouter=error&reason=forbidden");
  }

  let apiKey: string;
  try {
    apiKey = await exchangeCode(code, verifier);
  } catch (err) {
    log.error("openrouter.oauth_exchange_failed", { institutionId: membership.institutionId, err: err instanceof Error ? err.message : String(err) });
    redirect("/workspace/settings/ai?openrouter=error&reason=exchange_failed");
  }

  let masterKey: Buffer;
  try {
    masterKey = masterKeys()[0]!;
  } catch (err) {
    log.error("openrouter.master_key_unavailable", { err: err instanceof Error ? err.message : String(err) });
    redirect("/workspace/settings/ai?openrouter=error&reason=encryption_unavailable");
  }

  let models: Awaited<ReturnType<typeof listModelsWithKey>>;
  try {
    models = await listModelsWithKey(apiKey, "openrouter");
  } catch (err) {
    log.warn("openrouter.model_list_failed", { institutionId: membership.institutionId, err: err instanceof Error ? err.message : String(err) });
    // Proceed with an empty model list rather than failing the whole flow
    models = [];
  }

  const supabase = await createClient();
  const institutionId = membership.institutionId;
  const provider = "openrouter" as const;
  const aad = secretAad(institutionId, provider);

  const { error: secretError } = await supabase.from("institution_ai_secrets").upsert({
    institution_id: institutionId,
    provider,
    encrypted_key: seal(apiKey, aad, masterKey),
    updated_by: (await supabase.auth.getUser()).data.user?.id ?? "",
  });

  if (secretError) {
    log.error("openrouter.secret_upsert_failed", { institutionId, code: secretError.code });
    redirect("/workspace/settings/ai?openrouter=error&reason=save_failed");
  }

  const userId = (await supabase.auth.getUser()).data.user?.id ?? "";

  const { error: providerError } = await supabase.from("institution_ai_providers").upsert({
    institution_id: institutionId,
    provider,
    key_last4: lastFour(apiKey),
    models: models as unknown as NonNullable<Json>,
    models_refreshed_at: new Date().toISOString(),
    updated_by: userId,
  });

  if (providerError) {
    log.warn("openrouter.provider_upsert_failed", { institutionId, code: providerError.code });
    // Key is saved; model list failure is non-fatal — user can refresh later
  }

  await audit({
    institutionId,
    actorId: userId,
    action: "ai.key_set",
    entityType: "institution",
    entityId: institutionId,
    details: { provider, models: models.length, source: "openrouter_oauth" },
  });

  redirect("/workspace/settings/ai?openrouter=connected");
}
