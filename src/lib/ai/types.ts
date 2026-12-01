/** Provider-neutral chat types. Adapters translate to vendor SDKs. */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  system: string;
  messages: ChatTurn[];
  signal?: AbortSignal;
}

export type ChatStreamEvent =
  | { type: "text"; text: string }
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
  streamChat(request: ChatRequest): AsyncIterable<ChatStreamEvent>;
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

export class ProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}
