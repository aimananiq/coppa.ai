import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { log } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/rbac/roles";
import {
  fromAnthropic,
  fromCompatible,
  MAX_MODELS_PER_PROVIDER,
  parseStoredModels,
  sortModels,
  type AnthropicModelInfo,
  type CompatModelInfo,
  type EffortLevel,
  type ModelOption,
} from "./models";
import { isProviderId, PROVIDERS, providerBaseUrl, type ProviderId } from "./providers";
import { masterKeys, openAny, secretAad, SecretBoxError } from "./secret-box";

/** Back-compat: Anthropic base URL with the production allowlist (AI-L3). */
export function anthropicBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return providerBaseUrl("anthropic", env);
}

/** The operator's environment key may serve institutions without their own Anthropic key (AI-M2). */
export function envKeyFallbackAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!env.ANTHROPIC_API_KEY) return false;
  return env.NODE_ENV !== "production" || env.COPPA_ALLOW_ENV_AI_KEY === "true";
}

/** Optional operator allowlist for models served with the environment key (comma-separated ids). */
export function envModelAllowlist(env: NodeJS.ProcessEnv = process.env): Set<string> | null {
  const list = env.COPPA_ENV_MODELS?.split(",").map((s) => s.trim()).filter(Boolean);
  return list && list.length ? new Set(list) : null;
}

export interface ProviderConnection {
  provider: ProviderId;
  source: "institution" | "environment";
  /** Decrypted key — server only, never passed to client components. Null when it cannot be decrypted. */
  apiKey: string | null;
  keyLast4: string | null;
  models: ModelOption[];
  refreshedAt: string | null;
  problem: string | null;
}

export interface AiConfig {
  connections: ProviderConnection[];
  /** Every model usable right now, across all connected providers. */
  models: ModelOption[];
  /** "<provider>:<model>" */
  defaultModel: string | null;
  effort: EffortLevel | null;
  /** Members (non owner/admin) may pick any model per chat; otherwise only the default. */
  memberModelChoice: boolean;
  /** Human-readable problem when nothing is usable (e.g. a key that can no longer be decrypted). */
  problem: string | null;
}

/** Models a given role may choose in chats/drafts. */
export function modelsForRole(config: AiConfig, role: Role): ModelOption[] {
  if (config.memberModelChoice || role === "owner" || role === "admin") return config.models;
  return config.models.filter((m) => m.key === config.defaultModel);
}

export class ProviderKeyError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderKeyError";
  }
}

/** Map SDK errors to a user-facing message without key material. */
export function describeKeyError(provider: ProviderId, err: unknown): string {
  const label = PROVIDERS[provider].label;
  if (err instanceof ProviderKeyError) return err.message;
  return describeStatus(label, err instanceof Anthropic.APIError || err instanceof OpenAI.APIError ? err.status : undefined, err);
}

function describeStatus(label: string, status: number | undefined, err?: unknown): string {
  if (err instanceof Anthropic.APIConnectionError || err instanceof OpenAI.APIConnectionError) {
    return `Could not reach ${label}. Check the server's internet connection.`;
  }
  if (status === 401) return `${label} rejected this API key. Check that it is correct and active.`;
  if (status === 403) return `This ${label} key is not allowed to list models.`;
  if (status === 429) return `${label} is rate-limiting this key. Try again shortly.`;
  if (status) return `${label} returned an error (${status}).`;
  return "The key could not be verified.";
}

export function keyErrorStatus(err: unknown): number | undefined {
  if (err instanceof ProviderKeyError) return err.status;
  return err instanceof Anthropic.APIError || err instanceof OpenAI.APIError ? err.status : undefined;
}

/** List every chat model the key can use (verifies the key). Throws on a bad key. */
export async function listModelsWithKey(apiKey: string, provider: ProviderId = "anthropic"): Promise<ModelOption[]> {
  const baseURL = providerBaseUrl(provider);
  const out: ModelOption[] = [];
  if (PROVIDERS[provider].kind === "anthropic") {
    const client = new Anthropic({ apiKey, baseURL, maxRetries: 1, timeout: 15_000 });
    for await (const info of client.models.list({ limit: 100 })) {
      const option = fromAnthropic(info as unknown as AnthropicModelInfo);
      if (option) out.push(option);
      if (out.length >= MAX_MODELS_PER_PROVIDER) break;
    }
    return sortModels(out);
  }
  if (provider === "openrouter") {
    // OpenRouter's model list is public, so verify the key explicitly.
    const res = await fetch(`${baseURL.replace(/\/+$/, "")}/key`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new ProviderKeyError(describeStatus(PROVIDERS[provider].label, res.status), res.status);
  }
  const client = new OpenAI({ apiKey, baseURL, maxRetries: 1, timeout: 15_000 });
  const seen = new Set<string>();
  for await (const info of client.models.list()) {
    const option = fromCompatible(provider, info as unknown as CompatModelInfo);
    if (option && !seen.has(option.key)) {
      seen.add(option.key);
      out.push(option);
      if (out.length >= MAX_MODELS_PER_PROVIDER) break;
    }
  }
  return sortModels(out);
}

/**
 * Detect which provider the platform (env) key belongs to.
 * Set PLATFORM_AI_PROVIDER env var to override (e.g. "ariaseta", "openrouter").
 * Falls back to "anthropic" unless the key format clearly matches another provider.
 */
function detectPlatformProvider(): ProviderId {
  const explicit = process.env.PLATFORM_AI_PROVIDER?.trim();
  if (explicit && isProviderId(explicit)) return explicit;
  // Auto-detect from key format
  const key = process.env.ANTHROPIC_API_KEY ?? "";
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("xai-")) return "xai";
  // Generic sk-* keys could be Ariaseta, DeepSeek, OpenAI, etc.
  // If AI_API_URL points to Ariaseta, use that provider.
  const apiUrl = process.env.AI_API_URL ?? "";
  if (apiUrl.includes("ariaseta")) return "ariaseta";
  if (apiUrl.includes("deepseek")) return "deepseek";
  if (apiUrl.includes("openrouter")) return "openrouter";
  // Default to anthropic (the original behaviour)
  return "anthropic";
}

let envCache: { at: number; models: ModelOption[]; provider: ProviderId } | null = null;
async function environmentModels(apiKey: string): Promise<{ models: ModelOption[]; provider: ProviderId }> {
  const provider = detectPlatformProvider();
  if (envCache && envCache.provider === provider && Date.now() - envCache.at < 10 * 60_000) {
    return { models: envCache.models, provider: envCache.provider };
  }
  try {
    const models = await listModelsWithKey(apiKey, provider);
    envCache = { at: Date.now(), models, provider };
    return { models, provider };
  } catch (err) {
    log.warn("ai.env_models_failed", { provider, status: keyErrorStatus(err) });
    return { models: envCache?.models ?? [], provider };
  }
}

const UNDECRYPTABLE = "The saved API key cannot be decrypted (the server encryption key changed). An owner or admin must enter it again.";

/** In-memory cache for resolved AI configurations (60s TTL). */
const aiConfigCache = new Map<string, { config: AiConfig; expiresAt: number }>();
const AI_CONFIG_TTL_MS = 60_000;

/**
 * Resolve the AI configuration for an institution: every connected provider (institution keys decrypted
 * server-side) plus, where allowed, the operator's Anthropic environment key. Callers must have verified the
 * caller's membership of `institutionId`.
 */
async function _loadAiConfigUncached(supabase: SupabaseClient<Database>, institutionId: string): Promise<AiConfig> {
  // Non-secret settings and model lists through the caller's RLS (members may read them).
  const [{ data: settings }, { data: providerRows }] = await Promise.all([
    supabase.from("institution_ai_settings").select("*").eq("institution_id", institutionId).maybeSingle(),
    supabase.from("institution_ai_providers").select("*").eq("institution_id", institutionId),
  ]);
  // Ciphertext is not readable by members (AI-M1): service role, scoped to the verified institution.
  const { data: secrets } = await createServiceClient()
    .from("institution_ai_secrets")
    .select("provider, encrypted_key")
    .eq("institution_id", institutionId);

  let keys: Buffer[] | null = null;
  try {
    keys = masterKeys();
  } catch {
    keys = null;
  }

  const connections: ProviderConnection[] = [];
  for (const secret of secrets ?? []) {
    if (!isProviderId(secret.provider)) continue;
    const row = providerRows?.find((r) => r.provider === secret.provider);
    let apiKey: string | null = null;
    let problem: string | null = null;
    try {
      if (!keys) throw new SecretBoxError("COURSEFILE_ENCRYPTION_KEY is not set");
      const opened = openAny(secret.encrypted_key, secretAad(institutionId, secret.provider), keys);
      apiKey = opened.plaintext;
      if (opened.usedPrevious) log.warn("ai.key_needs_reseal", { institutionId, provider: secret.provider });
    } catch (err) {
      log.error("ai.key_decrypt_failed", { institutionId, provider: secret.provider, err: err instanceof SecretBoxError ? err : undefined });
      problem = UNDECRYPTABLE;
    }
    connections.push({
      provider: secret.provider,
      source: "institution",
      apiKey,
      keyLast4: row?.key_last4 ?? null,
      models: apiKey ? parseStoredModels(secret.provider, row?.models) : [],
      refreshedAt: row?.models_refreshed_at ?? null,
      problem,
    });
  }

  if (envKeyFallbackAllowed()) {
    const envProvider = detectPlatformProvider();
    // Only add the env fallback if no institution key exists for this provider
    if (!connections.some((c) => c.provider === envProvider)) {
      const allow = envModelAllowlist();
      const { models: envModels, provider: resolvedProvider } = await environmentModels(process.env.ANTHROPIC_API_KEY!);
      const filteredModels = envModels.filter((m) => !allow || allow.has(m.id));
      connections.push({ provider: resolvedProvider, source: "environment", apiKey: process.env.ANTHROPIC_API_KEY!, keyLast4: null, models: filteredModels, refreshedAt: null, problem: null });
    }
  }

  const order = Object.keys(PROVIDERS);
  connections.sort((a, b) => order.indexOf(a.provider) - order.indexOf(b.provider));
  const models = sortModels(connections.filter((c) => c.apiKey).flatMap((c) => c.models));
  const envProvider = detectPlatformProvider();
  const envDefault = process.env.COPPA_AI_MODEL ? `${envProvider}:${process.env.COPPA_AI_MODEL}` : null;
  return {
    connections,
    models,
    defaultModel: settings?.default_model ?? envDefault,
    effort: (settings?.effort as EffortLevel | null) ?? ((process.env.COPPA_AI_EFFORT as EffortLevel | undefined) ?? null),
    memberModelChoice: settings?.member_model_choice ?? true,
    problem: models.length === 0 ? (connections.find((c) => c.problem)?.problem ?? null) : null,
  };
}

export async function loadAiConfig(supabase: SupabaseClient<Database>, institutionId: string): Promise<AiConfig> {
  const cached = aiConfigCache.get(institutionId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.config;
  }
  const config = await _loadAiConfigUncached(supabase, institutionId);
  aiConfigCache.set(institutionId, { config, expiresAt: Date.now() + AI_CONFIG_TTL_MS });
  // Prune stale entries periodically (keep map bounded)
  if (aiConfigCache.size > 100) {
    const now = Date.now();
    for (const [key, entry] of aiConfigCache) {
      if (now >= entry.expiresAt) aiConfigCache.delete(key);
    }
  }
  return config;
}
