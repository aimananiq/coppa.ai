import type { HermesConfig, BotResult, DispatchResult } from "./types";
import type { CourseContext, AcademicReference, DocType } from "@/lib/coursefile/types";
import { DOC_TYPES } from "@/lib/coursefile/types";
import { generateWithScoringLoop } from "@/lib/coursefile/scoring";
import { TIER_LIMITS, type Tier } from "@/lib/tenant/types";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Default config
// ---------------------------------------------------------------------------

const DEFAULT_API_URL = process.env.AI_API_URL ?? "https://router.ariaseta.com/api/v1";
const DEFAULT_MODEL = "deepseek-v4.1-flash-1017";

// ---------------------------------------------------------------------------
// HermesManager
// ---------------------------------------------------------------------------

/**
 * Wraps the v1 generation pipeline behind a stable interface.
 * Currently simulates Hermes by calling DeepSeek via OpenRouter.
 * When the real Hermes Agent is deployed, only the internals change --
 * the public interface stays the same.
 */
export class HermesManager {
  private readonly config: HermesConfig;

  constructor(config: HermesConfig) {
    this.config = config;
  }

  // -------------------------------------------------------------------------
  // Public
  // -------------------------------------------------------------------------

  /**
   * Dispatches generation for all 7 doc types, respecting tier limits.
   * Returns aggregated results with token counts and timing.
   */
  async dispatchGeneration(
    ctx: CourseContext,
    refs: AcademicReference[],
    tier: Tier,
  ): Promise<DispatchResult> {
    const start = Date.now();
    const limits = TIER_LIMITS[tier];
    const llmCall = this.makeLlmCall();

    const results: BotResult[] = [];
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    for (const docType of DOC_TYPES) {
      log.info("hermes.dispatch", { docType, tier });

      try {
        const scoringResult = await generateWithScoringLoop(docType, ctx, refs, {
          llmCall,
          maxRetries: limits.maxRetries,
          qualityTarget: limits.qualityTarget,
        });

        const botResult: BotResult = {
          docType,
          assembled: scoringResult.assembled,
          score: scoringResult.validation.score,
          passed: scoringResult.validation.passed,
          retriesUsed: scoringResult.retriesUsed,
          inputTokens: 0, // Token tracking added when real Hermes is deployed
          outputTokens: 0,
          failures: scoringResult.validation.failures,
        };

        results.push(botResult);
      } catch (err) {
        log.error("hermes.dispatch.error", {
          docType,
          err: err instanceof Error ? err : new Error(String(err)),
        });

        results.push({
          docType,
          assembled: {},
          score: 0,
          passed: false,
          retriesUsed: 0,
          inputTokens: 0,
          outputTokens: 0,
          failures: [err instanceof Error ? err.message : String(err)],
        });
      }
    }

    const durationMs = Date.now() - start;

    for (const r of results) {
      totalInputTokens += r.inputTokens;
      totalOutputTokens += r.outputTokens;
    }

    log.info("hermes.dispatch.complete", {
      tier,
      count: results.length,
      durationMs,
      passedCount: results.filter((r) => r.passed).length,
    });

    return {
      results,
      totalInputTokens,
      totalOutputTokens,
      durationMs,
    };
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  /**
   * Returns an `(system, user) => Promise<string>` function that calls
   * the configured LLM endpoint (OpenRouter by default).
   */
  private makeLlmCall(): (system: string, user: string, mode?: "extract" | "generate") => Promise<string> {
    const { apiUrl, apiKey, model } = this.config;
    const isDeepSeek = model.includes("deepseek");

    return async (system: string, user: string, mode: "extract" | "generate" = "extract"): Promise<string> => {
      const isExtract = mode === "extract";
      const response = await fetch(`${apiUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          temperature: 0.3,
          max_tokens: 65536,
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(
          `LLM call failed: ${response.status} ${response.statusText} — ${text.slice(0, 200)}`,
        );
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = json.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("LLM returned empty content");
      }
      return content;
    };
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Creates a HermesManager from environment variables.
 * Returns `null` if no API key is configured.
 */
export function createHermesManager(
  overrides?: Partial<HermesConfig>,
): HermesManager | null {
  const apiKey = overrides?.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    log.warn("hermes.create: no API key configured, returning null");
    return null;
  }

  const config: HermesConfig = {
    apiUrl: overrides?.apiUrl ?? DEFAULT_API_URL,
    apiKey,
    model: overrides?.model ?? process.env.COPPA_AI_MODEL ?? DEFAULT_MODEL,
  };

  return new HermesManager(config);
}
