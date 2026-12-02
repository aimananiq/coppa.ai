import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type {
  BetaContentBlockParam,
  BetaMessageParam,
  BetaTool,
  BetaToolResultBlockParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ChatRequest, ChatStreamEvent, ChatTurn, LlmProvider, StructuredRequest, StructuredResult, ToolCall } from "./types";

export interface AnthropicProviderOptions {
  apiKey: string;
  model: string;
  /** Null = use the model's default (sent only when the model supports the level). */
  effort: "low" | "medium" | "high" | "xhigh" | "max" | null;
  /** Upper bound for streamed replies (capped by the model's own limit). Default 64 000. */
  maxTokens?: number;
  /** Server-side refusal fallbacks; only for models that support them. Default: inferred from the model id. */
  serverFallbacks?: boolean;
  /** API base URL (validated by the caller); defaults to the SDK's. */
  baseURL?: string;
}

const FALLBACK_CAPABLE = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

/** Map neutral turns to Anthropic messages. Consecutive tool results become one user turn of tool_result blocks. */
export function toAnthropicMessages(turns: ChatTurn[]): BetaMessageParam[] {
  const out: BetaMessageParam[] = [];
  for (const t of turns) {
    if (t.role === "user") {
      out.push({ role: "user", content: t.content });
    } else if (t.role === "assistant") {
      // Raw blocks (thinking + tool_use) must be returned verbatim during a tool loop.
      const content: BetaContentBlockParam[] = Array.isArray(t.providerData)
        ? (t.providerData as BetaContentBlockParam[])
        : [
            ...(t.content ? [{ type: "text" as const, text: t.content }] : []),
            ...(t.toolCalls ?? []).map((c) => ({ type: "tool_use" as const, id: c.id, name: c.name, input: c.input })),
          ];
      if (content.length > 0) out.push({ role: "assistant", content });
    } else {
      const block: BetaToolResultBlockParam = { type: "tool_result", tool_use_id: t.toolCallId, content: t.content, ...(t.isError ? { is_error: true } : {}) };
      const last = out.at(-1);
      if (last && last.role === "user" && Array.isArray(last.content) && last.content.every((b) => b.type === "tool_result")) {
        (last.content as BetaContentBlockParam[]).push(block);
      } else {
        out.push({ role: "user", content: [block] });
      }
    }
  }
  return out;
}

/**
 * Anthropic Claude adapter (official SDK). Streams text deltas and supports client tools.
 * - Adaptive thinking is the model default; depth is controlled with effort.
 * - Server-side refusal fallbacks are enabled ("default" routing) where the model supports them.
 */
export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  readonly supportsTools = true;
  private readonly client: Anthropic;

  constructor(private readonly options: AnthropicProviderOptions) {
    this.client = new Anthropic({ apiKey: options.apiKey, baseURL: options.baseURL });
  }

  /** Parameters that depend on the chosen model's capabilities. */
  private modelParams(maxTokens: number) {
    const fallbacks = this.options.serverFallbacks ?? FALLBACK_CAPABLE.has(this.options.model);
    return {
      model: this.options.model,
      max_tokens: Math.min(maxTokens, this.options.maxTokens ?? maxTokens),
      ...(fallbacks ? { betas: ["server-side-fallback-2026-07-01"] as string[], fallbacks: "default" as const } : {}),
      ...(this.options.effort ? { output_config: { effort: this.options.effort } } : {}),
    };
  }

  async *streamChat(request: ChatRequest): AsyncIterable<ChatStreamEvent> {
    const tools: BetaTool[] | undefined = request.tools?.length
      ? request.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as BetaTool["input_schema"] }))
      : undefined;
    const stream = this.client.beta.messages.stream(
      {
        ...this.modelParams(request.maxTokens ?? 64000),
        // Stable system prompt (and the tools before it) first so the prefix is cacheable across turns.
        system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
        messages: toAnthropicMessages(request.messages),
        ...(tools ? { tools } : {}),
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
    const calls: ToolCall[] = (final.content ?? []).flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, input: b.input }] : []));
    if (final.stop_reason === "tool_use" && calls.length > 0) {
      const text = (final.content ?? []).flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      yield { type: "tool_calls", calls, assistant: { role: "assistant", content: text, toolCalls: calls, providerData: final.content } };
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
        ...this.modelParams(16000),
        output_config: {
          ...(this.options.effort ? { effort: this.options.effort } : {}),
          format: betaZodOutputFormat(request.schema as never),
        },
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
