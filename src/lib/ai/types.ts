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

export interface LlmProvider {
  readonly name: string;
  streamChat(request: ChatRequest): AsyncIterable<ChatStreamEvent>;
}

export class ProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}
