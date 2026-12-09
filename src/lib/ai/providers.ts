/**
 * Supported AI providers. Base URLs are FIXED here (no user-supplied endpoints), so an institution's key is only
 * ever sent to that provider's official API. Everything except Anthropic speaks the OpenAI-compatible API.
 */
export const PROVIDER_IDS = ["anthropic", "openai", "google", "openrouter", "mistral", "groq", "deepseek", "xai", "ariaseta"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface ProviderDefinition {
  id: ProviderId;
  label: string;
  kind: "anthropic" | "openai-compatible";
  baseUrl: string;
  /** Where users create a key. */
  consoleUrl: string;
  keyPlaceholder: string;
  /** Loose sanity check before contacting the provider. */
  keyPattern: RegExp;
  /** How to request JSON for structured drafting on OpenAI-compatible APIs. */
  jsonMode: "json_schema" | "json_object";
}

export const PROVIDERS: Record<ProviderId, ProviderDefinition> = {
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    kind: "anthropic",
    baseUrl: "https://api.anthropic.com",
    consoleUrl: "console.anthropic.com",
    keyPlaceholder: "sk-ant-…",
    keyPattern: /^sk-ant-[A-Za-z0-9_-]{20,200}$/,
    jsonMode: "json_schema",
  },
  openai: {
    id: "openai",
    label: "OpenAI (GPT)",
    kind: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    consoleUrl: "platform.openai.com/api-keys",
    keyPlaceholder: "sk-…",
    keyPattern: /^sk-[A-Za-z0-9_-]{20,300}$/,
    jsonMode: "json_schema",
  },
  google: {
    id: "google",
    label: "Google (Gemini)",
    kind: "openai-compatible",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    consoleUrl: "aistudio.google.com/apikey",
    keyPlaceholder: "AIza…",
    keyPattern: /^[A-Za-z0-9_-]{30,200}$/,
    jsonMode: "json_object",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (many providers)",
    kind: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    consoleUrl: "openrouter.ai/keys",
    keyPlaceholder: "sk-or-…",
    keyPattern: /^sk-or-[A-Za-z0-9_-]{20,200}$/,
    jsonMode: "json_object",
  },
  mistral: {
    id: "mistral",
    label: "Mistral",
    kind: "openai-compatible",
    baseUrl: "https://api.mistral.ai/v1",
    consoleUrl: "console.mistral.ai/api-keys",
    keyPlaceholder: "…",
    keyPattern: /^[A-Za-z0-9_-]{20,200}$/,
    jsonMode: "json_object",
  },
  groq: {
    id: "groq",
    label: "Groq",
    kind: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    consoleUrl: "console.groq.com/keys",
    keyPlaceholder: "gsk_…",
    keyPattern: /^gsk_[A-Za-z0-9_-]{20,200}$/,
    jsonMode: "json_object",
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    kind: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    consoleUrl: "platform.deepseek.com/api_keys",
    keyPlaceholder: "sk-…",
    keyPattern: /^sk-[A-Za-z0-9_-]{20,200}$/,
    jsonMode: "json_object",
  },
  xai: {
    id: "xai",
    label: "xAI (Grok)",
    kind: "openai-compatible",
    baseUrl: "https://api.x.ai/v1",
    consoleUrl: "console.x.ai",
    keyPlaceholder: "xai-…",
    keyPattern: /^xai-[A-Za-z0-9_-]{20,200}$/,
    jsonMode: "json_object",
  },
  ariaseta: {
    id: "ariaseta",
    label: "Ariaseta Router (DeepSeek)",
    kind: "openai-compatible",
    baseUrl: "https://router.ariaseta.com/api/v1",
    consoleUrl: "router.ariaseta.com/keys",
    keyPlaceholder: "sk-…",
    keyPattern: /^sk-[A-Za-z0-9_-]{20,200}$/,
    jsonMode: "json_object",
  },
};

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

/** Ids from model listings that are not chat/text-generation models. */
const NON_CHAT = /(embed|embedding|tts|whisper|transcri|audio|realtime|speech|image|imagen|dall-e|moderation|rerank|guard|aqa|veo|lyria|computer-use|search-preview|ocr)/i;

export function isChatModelId(id: string): boolean {
  return !NON_CHAT.test(id);
}

/**
 * Base URL actually used. Tests may point a provider at a loopback double via COPPA_<PROVIDER>_BASE_URL
 * (ANTHROPIC_BASE_URL for Anthropic); anything else in production is refused so keys never leave for other hosts.
 */
export function providerBaseUrl(provider: ProviderId, env: NodeJS.ProcessEnv = process.env): string {
  const official = PROVIDERS[provider].baseUrl;
  const override = (provider === "anthropic" ? env.ANTHROPIC_BASE_URL : env[`COPPA_${provider.toUpperCase()}_BASE_URL`])?.trim();
  if (!override) return official;
  if (env.NODE_ENV !== "production") return override;
  const host = new URL(override).hostname;
  if (override.replace(/\/+$/, "") === official || ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) return override;
  throw new Error(`${provider} base URL override is not allowed in production`);
}
