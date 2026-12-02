import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const calls: Array<{ params: Record<string, unknown>; options: unknown }> = [];
let final: Record<string, unknown> = {};
let deltas: string[] = [];
let parseResult: Record<string, unknown> = {};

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
        parse: async (params: Record<string, unknown>, options: unknown) => {
          calls.push({ params, options });
          return parseResult;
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

describe("AnthropicProvider.generateStructured", () => {
  const schema = z.object({ items: z.array(z.string()) });
  const usage = { input_tokens: 5, output_tokens: 7 };

  beforeEach(() => {
    calls.length = 0;
  });

  it("sends a JSON-schema output format built from the Zod schema and returns validated data", async () => {
    parseResult = { stop_reason: "end_turn", model: "claude-opus-5-5", usage, parsed_output: { items: ["a"] } };
    const provider = new AnthropicProvider({ apiKey: "k", model: "claude-opus-5-5", effort: "medium" });
    const result = await provider.generateStructured({ system: "S", prompt: "P", schema });
    expect(result).toEqual({ ok: true, data: { items: ["a"] }, model: "claude-opus-5-5", inputTokens: 5, outputTokens: 7 });
    const params = calls[0]!.params as { output_config: { format: { type: string; schema: unknown } }; fallbacks: string; messages: unknown };
    expect(params.output_config.format.type).toBe("json_schema");
    expect(JSON.stringify(params.output_config.format.schema)).toContain('"items"');
    expect(params.fallbacks).toBe("default");
    expect(params.messages).toEqual([{ role: "user", content: "P" }]);
  });

  it("maps refusal, truncation and invalid output to typed failures", async () => {
    const provider = new AnthropicProvider({ apiKey: "k", model: "claude-opus-5-5", effort: "medium" });
    parseResult = { stop_reason: "refusal", stop_details: { category: "cyber" }, model: "m", usage, parsed_output: null };
    expect(await provider.generateStructured({ system: "S", prompt: "P", schema })).toEqual({ ok: false, reason: "refusal", detail: "cyber" });
    parseResult = { stop_reason: "max_tokens", model: "m", usage, parsed_output: null };
    expect((await provider.generateStructured({ system: "S", prompt: "P", schema })).ok).toBe(false);
    parseResult = { stop_reason: "end_turn", model: "m", usage, parsed_output: { items: [1] } };
    expect(await provider.generateStructured({ system: "S", prompt: "P", schema })).toMatchObject({ ok: false, reason: "invalid_output" });
  });
});

describe("AnthropicProvider tool loop", () => {
  beforeEach(() => {
    calls.length = 0;
    deltas = ["Let me calculate."];
  });

  it("returns tool calls with the raw blocks (thinking signature kept) and sends tools", async () => {
    const raw = [
      { type: "thinking", thinking: "plan", signature: "sig-123" },
      { type: "text", text: "Let me calculate." },
      { type: "tool_use", id: "tu_1", name: "calculate_slt", input: { credits: 3 } },
    ];
    final = { stop_reason: "tool_use", model: "claude-opus-5-5", content: raw, usage: { input_tokens: 5, output_tokens: 7 } };
    const provider = new AnthropicProvider({ apiKey: "test", model: "claude-opus-5-5", effort: null });
    const events = (await collect(
      provider.streamChat({ system: "SYS", messages: [{ role: "user", content: "SLT?" }], tools: [{ name: "calculate_slt", description: "d", inputSchema: { type: "object" } }] }),
    )) as Array<Record<string, unknown>>;
    expect(calls[0]!.params.tools).toEqual([{ name: "calculate_slt", description: "d", input_schema: { type: "object" } }]);
    const tc = events.find((e) => e.type === "tool_calls") as { calls: unknown[]; assistant: { providerData: unknown } };
    expect(tc.calls).toEqual([{ id: "tu_1", name: "calculate_slt", input: { credits: 3 } }]);
    expect(tc.assistant.providerData).toBe(raw);
  });

  it("maps the loop back to Anthropic messages: raw assistant blocks, merged tool_result turn", async () => {
    const { toAnthropicMessages } = await import("@/lib/ai/anthropic");
    const raw = [{ type: "thinking", thinking: "p", signature: "s" }, { type: "tool_use", id: "a", name: "x", input: {} }, { type: "tool_use", id: "b", name: "y", input: {} }];
    const msgs = toAnthropicMessages([
      { role: "user", content: "q" },
      { role: "assistant", content: "", toolCalls: [], providerData: raw },
      { role: "tool", toolCallId: "a", name: "x", content: "1" },
      { role: "tool", toolCallId: "b", name: "y", content: "boom", isError: true },
    ]);
    expect(msgs).toEqual([
      { role: "user", content: "q" },
      { role: "assistant", content: raw },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: "1" }, { type: "tool_result", tool_use_id: "b", content: "boom", is_error: true }] },
    ]);
  });
});
