import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ChatRequest, ChatStreamEvent, LlmProvider } from "./types";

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
}
