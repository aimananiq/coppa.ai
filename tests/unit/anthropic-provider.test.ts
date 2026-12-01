import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: Array<{ params: Record<string, unknown>; options: unknown }> = [];
let final: Record<string, unknown> = {};
let deltas: string[] = [];

vi.mock("@anthropic-ai/sdk", () => {
  class FakeAnthropic {
    beta = {
      messages: {
        stream: (params: Record<string, unknown>, options: unknown) => {
          calls.push({ params, options });
          return {
            async *[Symbol.asyncIterator]() {
              yield { type: "message_start" };
              for (const text of deltas) yield { type: "content_block_delta", delta: { type: "text_delta", text } };
              yield { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hidden" } };
            },
            finalMessage: async () => final,
          };
        },
      },
    };
  }
  return { default: FakeAnthropic };
});

const { AnthropicProvider } = await import("@/lib/ai/anthropic");

async function collect(iter: AsyncIterable<unknown>) {
  const out: unknown[] = [];
  for await (const e of iter) out.push(e);
  return out;
}

describe("AnthropicProvider", () => {
  beforeEach(() => {
    calls.length = 0;
    deltas = ["Hello", " world"];
    final = { stop_reason: "end_turn", stop_details: null, model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 3 } };
  });

  it("streams text deltas only and finishes with usage", async () => {
    const provider = new AnthropicProvider({ apiKey: "test", model: "claude-opus-5-5", effort: "medium" });
    const events = await collect(provider.streamChat({ system: "SYS", messages: [{ role: "user", content: "hi" }] }));
    expect(events).toEqual([
      { type: "text", text: "Hello" },
      { type: "text", text: " world" },
      { type: "done", stopReason: "end_turn", model: "claude-opus-5-5", inputTokens: 10, outputTokens: 3 },
    ]);
  });

  it("sends model, effort, refusal fallbacks and a cacheable system prompt", async () => {
    const provider = new AnthropicProvider({ apiKey: "test", model: "claude-opus-5-5", effort: "high" });
    await collect(provider.streamChat({ system: "SYS", messages: [{ role: "user", content: "hi" }] }));
    const params = calls[0]!.params;
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.output_config).toEqual({ effort: "high" });
    expect(params.fallbacks).toBe("default");
    expect(params.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(params.system).toEqual([{ type: "text", text: "SYS", cache_control: { type: "ephemeral" } }]);
    expect(params).not.toHaveProperty("thinking");
    expect(params).not.toHaveProperty("temperature");
  });

  it("emits a refusal event when the model declines", async () => {
    deltas = [];
    final = { ...final, stop_reason: "refusal", stop_details: { category: "cyber" } };
    const provider = new AnthropicProvider({ apiKey: "test", model: "claude-opus-5-5", effort: "medium" });
    const events = await collect(provider.streamChat({ system: "S", messages: [{ role: "user", content: "x" }] }));
    expect(events[0]).toEqual({ type: "refusal", category: "cyber" });
  });
});
