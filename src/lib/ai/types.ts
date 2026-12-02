/** Provider-neutral chat types. Adapters translate to vendor SDKs. */

export interface ToolCall {
  id: string;
  name: string;
  /** Parsed JSON arguments (validated by the tool registry, never trusted). */
  input: unknown;
}

export type ChatTurn =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      toolCalls?: ToolCall[];
      /**
       * Provider-specific payload that must be sent back verbatim in a tool loop (e.g. Anthropic content blocks
       * including thinking signatures, or reasoning fields some OpenAI-compatible providers require).
       */
      providerData?: unknown;
    }
  | { role: "tool"; toolCallId: string; name: string; content: string; isError?: boolean };

/** Tool advertised to the model (JSON Schema parameters). */
export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ChatRequest {
  system: string;
  messages: ChatTurn[];
  tools?: ToolSpec[];
  signal?: AbortSignal;
  /** Optional per-request cap (consultations use a smaller one). */
  maxTokens?: number;
}

export type ChatStreamEvent =
  | { type: "text"; text: string }
  /** The model asked for tools; the caller runs them and continues the loop. */
  | { type: "tool_calls"; calls: ToolCall[]; assistant: Extract<ChatTurn, { role: "assistant" }> }
  | { type: "done"; stopReason: string | null; model: string; inputTokens: number; outputTokens: number }
  | { type: "refusal"; category: string | null };

export interface StructuredRequest<T> {
  system: string;
  prompt: string;
  /** Zod schema the output must satisfy. */
  schema: import("zod").ZodType<T>;
  signal?: AbortSignal;
}

export type StructuredResult<T> =
  | { ok: true; data: T; model: string; inputTokens: number; outputTokens: number }
  | { ok: false; reason: "refusal" | "invalid_output" | "truncated"; detail?: string };

export interface LlmProvider {
  readonly name: string;
  /** Whether this provider/model accepts tool definitions. */
  readonly supportsTools: boolean;
  streamChat(request: ChatRequest): AsyncIterable<ChatStreamEvent>;
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

export class ProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}

/** The provider rejected the tool definitions (model without tool support): retry without tools. */
export class ToolsUnsupportedError extends Error {
  constructor(message = "This model does not support tools") {
    super(message);
    this.name = "ToolsUnsupportedError";
  }
}
