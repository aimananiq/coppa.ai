import "server-only";
import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import { z } from "zod";
import type { ChatRequest, ChatStreamEvent, ChatTurn, LlmProvider, StructuredRequest, StructuredResult, ToolCall } from "./types";
import { ToolsUnsupportedError } from "./types";
import type { ProviderDefinition } from "./providers";

export interface CompatProviderOptions {
  definition: ProviderDefinition;
  apiKey: string;
  baseURL: string;
  model: string;
  /** False when the provider's model listing says the model cannot use tools. */
  supportsTools?: boolean;
}

/** Providers known to accept `stream_options.include_usage` (Mistral reports usage without it and rejects unknown fields). */
const STREAM_USAGE = new Set(["openai", "google", "openrouter", "groq", "deepseek", "xai", "ariaseta"]);

/** Reasoning text some providers require back during tool loops (DeepSeek: reasoning_content; OpenRouter: reasoning). */
interface CompatReasoning {
  reasoning_content?: string;
  reasoning?: string;
}

export function toCompatMessages(system: string, turns: ChatTurn[], provider: string): ChatCompletionMessageParam[] {
  const out: ChatCompletionMessageParam[] = [{ role: "system", content: system }];
  for (const t of turns) {
    if (t.role === "user") out.push({ role: "user", content: t.content });
    else if (t.role === "tool") out.push({ role: "tool", tool_call_id: t.toolCallId, content: t.content });
    else {
      const reasoning = (t.providerData ?? {}) as CompatReasoning;
      out.push({
        role: "assistant",
        content: t.content || null,
        ...(t.toolCalls?.length
          ? { tool_calls: t.toolCalls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } })) }
          : {}),
        ...(provider === "deepseek" && reasoning.reasoning_content ? { reasoning_content: reasoning.reasoning_content } : {}),
        ...(provider === "openrouter" && reasoning.reasoning ? { reasoning: reasoning.reasoning } : {}),
      } as ChatCompletionMessageParam);
    }
  }
  return out;
}

function isToolRejection(err: unknown): boolean {
  return err instanceof OpenAI.APIError && (err.status === 400 || err.status === 404 || err.status === 422) && /tool|function/i.test(err.message);
}

/**
 * Adapter for OpenAI-compatible chat completions APIs (OpenAI, Gemini, OpenRouter, Mistral, Groq, DeepSeek, xAI),
 * via the official `openai` SDK. Only universally supported parameters are sent so any listed model works.
 */
export class OpenAICompatibleProvider implements LlmProvider {
  readonly name: string;
  readonly supportsTools: boolean;
  private readonly client: OpenAI;

  constructor(private readonly options: CompatProviderOptions) {
    this.name = options.definition.id;
    this.supportsTools = options.supportsTools !== false;
    this.client = new OpenAI({ apiKey: options.apiKey, baseURL: options.baseURL, maxRetries: 1, timeout: 300_000 });
  }

  async *streamChat(request: ChatRequest): AsyncIterable<ChatStreamEvent> {
    const provider = this.options.definition.id;
    const tools: ChatCompletionTool[] | undefined =
      this.supportsTools && request.tools?.length
        ? request.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } }))
        : undefined;
    let stream;
    try {
      stream = await this.client.chat.completions.create(
        {
          model: this.options.model,
          stream: true,
          ...(STREAM_USAGE.has(provider) ? { stream_options: { include_usage: true } } : {}),
          ...(tools ? { tools } : {}),
          // Bounded output for long-form generation; OpenAI's newer models take max_completion_tokens.
          ...(request.maxTokens ? (provider === "openai" ? { max_completion_tokens: request.maxTokens } : { max_tokens: request.maxTokens }) : {}),
          messages: toCompatMessages(request.system, request.messages, provider),
        },
        { signal: request.signal },
      );
    } catch (err) {
      if (tools && isToolRejection(err)) throw new ToolsUnsupportedError();
      throw err;
    }
    let finish: string | null = null;
    let model = this.options.model;
    let inputTokens = 0;
    let outputTokens = 0;
    let refused = false;
    let text = "";
    const reasoning: CompatReasoning = {};
    const partial = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of stream) {
      if (chunk.model) model = chunk.model;
      if (chunk.usage) {
        inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
        outputTokens = chunk.usage.completion_tokens ?? outputTokens;
      }
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta as typeof choice.delta & CompatReasoning;
      if (delta?.content) {
        text += delta.content;
        yield { type: "text", text: delta.content };
      }
      if (delta?.reasoning_content) reasoning.reasoning_content = (reasoning.reasoning_content ?? "") + delta.reasoning_content;
      if (delta?.reasoning) reasoning.reasoning = (reasoning.reasoning ?? "") + delta.reasoning;
      if (delta?.refusal) refused = true;
      for (const tc of delta?.tool_calls ?? []) {
        const cur = partial.get(tc.index) ?? { id: "", name: "", args: "" };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.args += tc.function.arguments;
        partial.set(tc.index, cur);
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
    if (refused || finish === "content_filter") yield { type: "refusal", category: finish };
    const calls: ToolCall[] = [...partial.entries()]
      .sort(([a], [b]) => a - b)
      .filter(([, c]) => c.name)
      .map(([i, c]) => {
        let input: unknown;
        try {
          input = c.args.trim() ? JSON.parse(c.args) : {};
        } catch {
          input = { __invalidJson: c.args.slice(0, 2000) };
        }
        return { id: c.id || `call_${i}_${Date.now()}`, name: c.name, input };
      });
    if (calls.length > 0) {
      yield { type: "tool_calls", calls, assistant: { role: "assistant", content: text, toolCalls: calls, providerData: reasoning } };
    }
    yield { type: "done", stopReason: finish, model, inputTokens, outputTokens };
  }

  /** JSON output (schema-constrained where the provider supports it), validated with the Zod schema. */
  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const jsonSchema = z.toJSONSchema(request.schema as z.ZodType, { target: "draft-7" }) as Record<string, unknown>;
    const responseFormat =
      this.options.definition.jsonMode === "json_schema"
        ? { type: "json_schema" as const, json_schema: { name: "output", schema: jsonSchema, strict: false } }
        : { type: "json_object" as const };
    const completion = await this.client.chat.completions.create(
      {
        model: this.options.model,
        response_format: responseFormat,
        messages: [
          {
            role: "system",
            content: `${request.system}\n\nRespond with a single JSON object only (no prose, no code fences) that conforms to this JSON Schema:\n${JSON.stringify(jsonSchema)}`,
          },
          { role: "user", content: request.prompt },
        ],
      },
      { signal: request.signal },
    );
    const choice = completion.choices[0];
    if (!choice) return { ok: false, reason: "invalid_output", detail: "empty response" };
    if (choice.message.refusal || choice.finish_reason === "content_filter") return { ok: false, reason: "refusal", detail: choice.message.refusal ?? undefined };
    if (choice.finish_reason === "length") return { ok: false, reason: "truncated" };
    const text = (choice.message.content ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { ok: false, reason: "invalid_output", detail: "The model did not return valid JSON." };
    }
    const parsed = request.schema.safeParse(value);
    if (!parsed.success) return { ok: false, reason: "invalid_output", detail: parsed.error.issues[0]?.message };
    return {
      ok: true,
      data: parsed.data,
      model: completion.model ?? this.options.model,
      inputTokens: completion.usage?.prompt_tokens ?? 0,
      outputTokens: completion.usage?.completion_tokens ?? 0,
    };
  }
}
