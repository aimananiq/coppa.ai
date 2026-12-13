import type { DocType } from "@/lib/coursefile/types";

export interface HermesConfig {
  apiUrl: string;
  apiKey: string;
  model: string;
}

export interface BotResult {
  docType: DocType;
  /** Structured JSON sections from the LLM (arrays, nested objects). */
  sections?: Record<string, unknown>;
  /** Flattened key-value pairs (legacy format). */
  assembled: Record<string, string>;
  score: number;
  passed: boolean;
  retriesUsed: number;
  inputTokens: number;
  outputTokens: number;
  failures: string[];
}

export interface DispatchResult {
  results: BotResult[];
  totalInputTokens: number;
  totalOutputTokens: number;
  durationMs: number;
}
