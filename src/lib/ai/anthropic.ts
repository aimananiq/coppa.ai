import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { ChatRequest, ChatStreamEvent, LlmProvider, StructuredRequest, StructuredResult } from "./types";

export interface AnthropicProviderOptions {
  apiKey: string;
  model: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
}

/**
 * Anthropic Claude adapter (official SDK). Streams text deltas.
 * - Adaptive thinking is the model default; depth is controlled with effort.
 * - Server-side refusal fallbacks are enabled ("default" routing).
 */
export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  private readonly client: Anthropic;

  constructor(private readonly options: AnthropicProviderOptions) {
    this.client = new Anthropic({ apiKey: options.apiKey });
  }

  async *streamChat(request: ChatRequest): AsyncIterable<ChatStreamEvent> {
    const stream = this.client.beta.messages.stream(
      {
        model: this.options.model,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: this.options.effort },
        // Stable system prompt first so it is cacheable across turns.
        system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
        messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
      },
      { signal: request.signal },
    );

    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        yield { type: "text", text: event.delta.text };
      }
    }

    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      yield { type: "refusal", category: final.stop_details?.category ?? null };
    }
    yield {
      type: "done",
      stopReason: final.stop_reason,
      model: final.model,
      inputTokens: final.usage.input_tokens,
      outputTokens: final.usage.output_tokens,
    };
  }

  /** Structured output (JSON schema from Zod), validated again on our side. */
  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const message = await this.client.beta.messages.parse(
      {
        model: this.options.model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: this.options.effort, format: betaZodOutputFormat(request.schema as never) },
        system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: request.prompt }],
      },
      { signal: request.signal },
    );
    if (message.stop_reason === "refusal") return { ok: false, reason: "refusal", detail: message.stop_details?.category ?? undefined };
    if (message.stop_reason === "max_tokens") return { ok: false, reason: "truncated" };
    const parsed = request.schema.safeParse(message.parsed_output);
    if (!parsed.success) return { ok: false, reason: "invalid_output", detail: parsed.error.issues[0]?.message };
    return {
      ok: true,
      data: parsed.data,
      model: message.model,
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
    };
  }
}
