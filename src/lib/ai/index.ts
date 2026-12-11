import "server-only";
import { serverEnv } from "@/lib/env";
import { AnthropicProvider } from "./anthropic";
import { OpenAICompatibleProvider } from "./openai-compatible";
import { ProviderUnavailableError, type LlmProvider } from "./types";
import type { AiConfig } from "./config.server";
import { parseModelKey, requestParamsFor } from "./models";
import { PROVIDERS, providerBaseUrl, type ProviderId } from "./providers";

const NOT_CONFIGURED = "AI provider is not configured. An owner or admin can add an API key in Settings → AI.";

/** Build a provider for a resolved AI configuration and a model key ("<provider>:<model>"). */
export function providerFor(config: AiConfig, modelKeyValue: string): LlmProvider {
  const ref = parseModelKey(modelKeyValue);
  const connection = ref ? config.connections.find((c) => c.provider === ref.provider && c.apiKey) : undefined;
  if (!ref || !connection?.apiKey) throw new ProviderUnavailableError(config.problem ?? NOT_CONFIGURED);
  // The model must be in THIS connection's list (AI-M3): never route a model through another provider's key,
  // and never serve a model with the operator's key that its allowlist excluded.
  const option = connection.models.find((m) => m.id === ref.id) ?? null;
  if (!option) throw new ProviderUnavailableError("That model is not available with the connected keys.");
  const definition = PROVIDERS[ref.provider];
  if (definition.kind === "anthropic") {
    const params = requestParamsFor(ref.id, option, config.effort);
    return new AnthropicProvider({
      apiKey: connection.apiKey,
      model: params.model,
      effort: params.effort,
      maxTokens: params.maxTokens,
      serverFallbacks: params.serverFallbacks,
      baseURL: providerBaseUrl("anthropic"),
    });
  }
  return new OpenAICompatibleProvider({
    definition,
    apiKey: connection.apiKey,
    baseURL: providerBaseUrl(ref.provider),
    model: ref.id,
    supportsTools: option.toolUse !== false,
  });
}

/** Resolve the configured LLM provider from the environment only. Throws ProviderUnavailableError when not configured. */
export function getLlmProvider(): LlmProvider {
  const env = serverEnv();
  if (!env.ANTHROPIC_API_KEY) {
    throw new ProviderUnavailableError("AI provider is not configured. Set ANTHROPIC_API_KEY in the server environment.");
  }
  // OpenRouter keys start with "sk-or-" — route through OpenAI-compatible provider.
  // Ariaseta/custom keys: use AI_API_URL env var or detect non-Anthropic keys.
  const isOpenRouter = env.ANTHROPIC_API_KEY.startsWith("sk-or-");
  const isAnthropic = env.ANTHROPIC_API_KEY.startsWith("sk-ant-");
  const customApiUrl = process.env.AI_API_URL;

  if (isOpenRouter || (!isAnthropic && customApiUrl)) {
    const provider = isOpenRouter ? "openrouter" : "ariaseta";
    const baseURL = customApiUrl ?? providerBaseUrl(provider as ProviderId);
    return new OpenAICompatibleProvider({
      definition: PROVIDERS[provider as keyof typeof PROVIDERS] ?? PROVIDERS.openrouter,
      apiKey: env.ANTHROPIC_API_KEY,
      baseURL,
      model: env.COPPA_AI_MODEL,
      supportsTools: true,
    });
  }
  return new AnthropicProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.COPPA_AI_MODEL, effort: env.COPPA_AI_EFFORT });
}

export * from "./types";
