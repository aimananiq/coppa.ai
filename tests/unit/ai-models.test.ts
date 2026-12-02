import { describe, expect, it } from "vitest";
import { chooseModel, looksLikeApiKey, requestParamsFor, sortModels, toModelOption, type ModelOption } from "@/lib/ai/models";
import { open, parseMasterKey, seal, SecretBoxError } from "@/lib/ai/secret-box";
import { randomBytes } from "node:crypto";

const full = (id: string, extra: Partial<Parameters<typeof toModelOption>[0]> = {}) =>
  toModelOption({
    id,
    display_name: id.toUpperCase(),
    created_at: "2026-01-01T00:00:00Z",
    lifecycle: "active",
    max_tokens: 128000,
    capabilities: {
      effort: { supported: true, low: { supported: true }, medium: { supported: true }, high: { supported: true }, max: { supported: true } },
      structured_outputs: { supported: true },
    },
    ...extra,
  })!;

describe("model catalogue", () => {
  it("maps Models API entries, drops retired and malformed ids", () => {
    expect(full("claude-opus-5-5")).toMatchObject({ id: "claude-opus-5-5", effortLevels: ["low", "medium", "high", "max"], structuredOutputs: true });
    expect(toModelOption({ id: "claude-old", lifecycle: "retired" })).toBeNull();
    expect(toModelOption({ id: "Bad Id!" })).toBeNull();
    expect(toModelOption({ id: "claude-haiku-4-5", capabilities: null })).toMatchObject({ effortLevels: [], structuredOutputs: false, displayName: "claude-haiku-4-5" });
  });

  it("sorts newest first with deprecated last", () => {
    const a = full("a-model", { created_at: "2026-01-01" });
    const b = full("b-model", { created_at: "2026-06-01" });
    const c = full("c-model", { created_at: "2026-09-01", lifecycle: "deprecated" });
    expect(sortModels([a, c, b]).map((m) => m.id)).toEqual(["b-model", "a-model", "c-model"]);
  });

  it("only sends parameters the model supports", () => {
    const noEffort = toModelOption({ id: "claude-haiku-4-5", max_tokens: 8192 })!;
    expect(requestParamsFor("claude-haiku-4-5", noEffort, "high")).toEqual({ model: "claude-haiku-4-5", maxTokens: 8192, effort: null, serverFallbacks: false });
    expect(requestParamsFor("claude-opus-5-5", full("claude-opus-5-5"), "high")).toEqual({ model: "claude-opus-5-5", maxTokens: 64000, effort: "high", serverFallbacks: true });
    expect(requestParamsFor("claude-opus-5-5", full("claude-opus-5-5"), "xhigh").effort).toBeNull(); // not declared by this model
  });

  it("chooses requested → default → newest", () => {
    const models: ModelOption[] = [full("m-one", { created_at: "2026-01-01" }), full("m-two", { created_at: "2026-05-01" })];
    expect(chooseModel(models, "anthropic:m-one", "anthropic:m-two")).toBe("anthropic:m-one");
    expect(chooseModel(models, "m-one", null)).toBe("anthropic:m-one"); // legacy bare ids are Anthropic models
    expect(chooseModel(models, "openai:not-offered", "anthropic:m-one")).toBe("anthropic:m-one");
    expect(chooseModel(models, null, "anthropic:gone-model")).toBe("anthropic:m-two");
    expect(chooseModel([], null, "anthropic:claude-opus-5-5")).toBeNull(); // AI-L4: nothing usable → no model
  });

  it("validates key shape", () => {
    expect(looksLikeApiKey("sk-ant-api03-" + "a".repeat(40))).toBe(true);
    expect(looksLikeApiKey("hello")).toBe(false);
  });
});

describe("secret box", () => {
  const key = randomBytes(32);
  it("round-trips and binds ciphertext to its institution", () => {
    const sealed = seal("sk-ant-secret", "inst-1", key);
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain("sk-ant");
    expect(open(sealed, "inst-1", key)).toBe("sk-ant-secret");
    expect(() => open(sealed, "inst-2", key)).toThrow(SecretBoxError);
    expect(() => open(sealed, "inst-1", randomBytes(32))).toThrow(SecretBoxError);
  });
  it("produces different ciphertexts for the same input (random IV)", () => {
    expect(seal("x", "i", key)).not.toBe(seal("x", "i", key));
  });
  it("rejects bad master keys", () => {
    expect(() => parseMasterKey(undefined)).toThrow(/not set/);
    expect(() => parseMasterKey(Buffer.alloc(16).toString("base64"))).toThrow(/32 bytes/);
  });
});

describe("secret box hardening (AI-L1, AI-L2)", async () => {
  const { masterKeys, openAny, seal: sealIt, SecretBoxError: SBE } = await import("@/lib/ai/secret-box");
  const k1 = randomBytes(32);
  const k2 = randomBytes(32);
  it("rejects truncated tags and wrong-size IVs", () => {
    const sealed = sealIt("sk-ant-x", "inst", k1);
    const [v, iv, ct, tag] = sealed.split(".");
    const shortTag = [v, iv, ct, Buffer.from(tag!, "base64url").subarray(0, 4).toString("base64url")].join(".");
    expect(() => openAny(shortTag, "inst", [k1])).toThrow(SBE);
    const shortIv = [v, Buffer.alloc(8).toString("base64url"), ct, tag].join(".");
    expect(() => openAny(shortIv, "inst", [k1])).toThrow(/Malformed/);
  });
  it("decrypts with the previous key during rotation and flags a re-seal", () => {
    const old = sealIt("sk-ant-rotate", "inst", k2);
    expect(openAny(old, "inst", [k1, k2])).toEqual({ plaintext: "sk-ant-rotate", usedPrevious: true });
    expect(openAny(sealIt("x", "inst", k1), "inst", [k1, k2]).usedPrevious).toBe(false);
    expect(() => openAny(old, "inst", [k1])).toThrow(/could not be decrypted/);
  });
  it("masterKeys validates both keys", () => {
    expect(masterKeys({ current: k1.toString("base64"), previous: k2.toString("base64") })).toHaveLength(2);
    expect(() => masterKeys({ current: k1.toString("base64"), previous: "short" })).toThrow(/32 bytes/);
  });
});

describe("AI configuration guards (AI-M2, AI-L3)", async () => {
  const { anthropicBaseUrl, envKeyFallbackAllowed, envModelAllowlist, modelsForRole } = await import("@/lib/ai/config.server");
  const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
  it("only sends keys to Anthropic (or loopback) in production", () => {
    expect(anthropicBaseUrl(env({ NODE_ENV: "production" }))).toBe("https://api.anthropic.com");
    expect(anthropicBaseUrl(env({ NODE_ENV: "production", ANTHROPIC_BASE_URL: "https://api.anthropic.com/" }))).toBe("https://api.anthropic.com/");
    expect(anthropicBaseUrl(env({ NODE_ENV: "production", ANTHROPIC_BASE_URL: "http://127.0.0.1:4010" }))).toBe("http://127.0.0.1:4010");
    expect(() => anthropicBaseUrl(env({ NODE_ENV: "production", ANTHROPIC_BASE_URL: "https://evil.example" }))).toThrow(/not allowed in production/);
    expect(anthropicBaseUrl(env({ NODE_ENV: "development", ANTHROPIC_BASE_URL: "http://proxy.local" }))).toBe("http://proxy.local");
  });
  it("environment-key fallback is opt-in in production", () => {
    expect(envKeyFallbackAllowed(env({ NODE_ENV: "development", ANTHROPIC_API_KEY: "k" }))).toBe(true);
    expect(envKeyFallbackAllowed(env({ NODE_ENV: "production", ANTHROPIC_API_KEY: "k" }))).toBe(false);
    expect(envKeyFallbackAllowed(env({ NODE_ENV: "production", ANTHROPIC_API_KEY: "k", COPPA_ALLOW_ENV_AI_KEY: "true" }))).toBe(true);
    expect(envKeyFallbackAllowed(env({ NODE_ENV: "development" }))).toBe(false);
    expect(envModelAllowlist(env({ COPPA_ENV_MODELS: "a-model, b-model" }))).toEqual(new Set(["a-model", "b-model"]));
    expect(envModelAllowlist(env({}))).toBeNull();
  });
  it("limits members to the default model when choice is off", () => {
    const models = [full("m-one"), full("m-two")];
    const base = { connections: [], defaultModel: "anthropic:m-two", effort: null, models, problem: null };
    expect(modelsForRole({ ...base, memberModelChoice: true }, "lecturer").map((m) => m.id)).toEqual(["m-one", "m-two"]);
    expect(modelsForRole({ ...base, memberModelChoice: false }, "lecturer").map((m) => m.id)).toEqual(["m-two"]);
    expect(modelsForRole({ ...base, memberModelChoice: false }, "admin")).toHaveLength(2);
  });
});

describe("multiple providers", async () => {
  const { fromCompatible, parseModelKey, modelKey } = await import("@/lib/ai/models");
  const { providerBaseUrl, isChatModelId, PROVIDERS } = await import("@/lib/ai/providers");
  const { secretAad } = await import("@/lib/ai/secret-box");
  it("parses provider-qualified model keys (ids may contain / and :)", () => {
    expect(parseModelKey("openrouter:meta-llama/llama-4-maverick:free")).toEqual({ provider: "openrouter", id: "meta-llama/llama-4-maverick:free" });
    expect(parseModelKey("google:gemini-3-pro")).toEqual({ provider: "google", id: "gemini-3-pro" });
    expect(parseModelKey("claude-opus-5-5")).toEqual({ provider: "anthropic", id: "claude-opus-5-5" });
    expect(parseModelKey("openai:bad id")).toBeNull();
    expect(parseModelKey("")).toBeNull();
    expect(modelKey("xai", "grok-5")).toBe("xai:grok-5");
  });
  it("maps OpenAI-compatible listings and drops non-chat models", () => {
    expect(fromCompatible("openai", { id: "gpt-5.5", created: 1767225600 })).toMatchObject({ key: "openai:gpt-5.5", structuredOutputs: true, effortLevels: [] });
    expect(fromCompatible("google", { id: "models/gemini-3-pro", display_name: "Gemini 3 Pro" })).toMatchObject({ id: "gemini-3-pro", displayName: "Gemini 3 Pro" });
    expect(fromCompatible("openai", { id: "text-embedding-3-large" })).toBeNull();
    expect(fromCompatible("openai", { id: "whisper-1" })).toBeNull();
    expect(fromCompatible("openrouter", { id: "x/img", architecture: { output_modalities: ["image"] } })).toBeNull();
    expect(fromCompatible("mistral", { id: "mistral-ocr-latest" })).toBeNull();
    expect(fromCompatible("mistral", { id: "mistral-large-latest", capabilities: { completion_chat: true } })).not.toBeNull();
    expect(isChatModelId("gpt-5.5-mini")).toBe(true);
  });
  it("sorts by provider, then newest", () => {
    const a = fromCompatible("openai", { id: "gpt-old", created: 1 })!;
    const b = fromCompatible("openai", { id: "gpt-new", created: 2 })!;
    expect(sortModels([a, full("claude-x"), b]).map((m) => m.key)).toEqual(["anthropic:claude-x", "openai:gpt-new", "openai:gpt-old"]);
  });
  it("checks key shapes per provider", () => {
    expect(looksLikeApiKey("sk-or-v1-" + "a".repeat(40), "openrouter")).toBe(true);
    expect(looksLikeApiKey("gsk_" + "a".repeat(40), "groq")).toBe(true);
    expect(looksLikeApiKey("sk-ant-" + "a".repeat(40), "groq")).toBe(false);
    expect(looksLikeApiKey("AIza" + "a".repeat(35), "google")).toBe(true);
  });
  it("uses fixed official endpoints; overrides only to loopback in production", () => {
    const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
    expect(providerBaseUrl("openai", env({ NODE_ENV: "production" }))).toBe(PROVIDERS.openai.baseUrl);
    expect(providerBaseUrl("groq", env({ NODE_ENV: "production", COPPA_GROQ_BASE_URL: "http://127.0.0.1:4010/compat/v1" }))).toBe("http://127.0.0.1:4010/compat/v1");
    expect(() => providerBaseUrl("openai", env({ NODE_ENV: "production", COPPA_OPENAI_BASE_URL: "https://evil.example/v1" }))).toThrow();
  });
  it("binds ciphertexts to institution and provider", () => {
    const k = randomBytes(32);
    const sealed = seal("sk-x", secretAad("inst", "openai"), k);
    expect(() => open(sealed, secretAad("inst", "groq"), k)).toThrow(SecretBoxError);
    expect(secretAad("inst", "anthropic")).toBe("inst"); // existing Anthropic rows stay readable
  });
});

describe("stored model lists cannot route through another provider's key (AI-M3)", async () => {
  const { parseStoredModels, fromCompatible } = await import("@/lib/ai/models");
  it("keeps only well-formed entries of the row's own provider", () => {
    const gpt = fromCompatible("openai", { id: "gpt-5.5" })!;
    const smuggled = { ...full("claude-opus-5-5") }; // provider anthropic, stored on the openai row
    const forgedKey = { ...gpt, key: "anthropic:claude-opus-5-5" };
    const embedding = { ...gpt, id: "text-embedding-3-large", key: "openai:text-embedding-3-large" };
    const headerInjection = { ...gpt, id: "gpt\r\nx", key: "openai:gpt\r\nx" };
    expect(parseStoredModels("openai", [gpt, smuggled, forgedKey, embedding, headerInjection, { junk: true }, null]).map((m) => m.key)).toEqual(["openai:gpt-5.5"]);
    expect(parseStoredModels("openai", "not an array")).toEqual([]);
    expect(parseStoredModels("openai", Array.from({ length: 1500 }, () => gpt))).toHaveLength(1000);
  });
});
