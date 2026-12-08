import type {
  CourseContext,
  AcademicReference,
  GenerationResult,
  DocType,
} from "./types";
import { generateDocument, type GenerateOptions } from "./generate";
import { getProfile } from "./profiles";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ScoringLoopOptions {
  llmCall: (system: string, user: string) => Promise<string>;
  maxRetries: number;
  qualityTarget: number;
  /** Extra context injected into generation (e.g. CQI trigger results). */
  extraContext?: string;
}

export interface ScoringResult extends GenerationResult {
  retriesUsed: number;
}

// ---------------------------------------------------------------------------
// generateWithScoringLoop
// ---------------------------------------------------------------------------

/**
 * Wraps `generateDocument` with a retry loop that re-generates when the
 * quality score falls below `qualityTarget`. Each retry passes the previous
 * failures to the generation call so the LLM can fix them.
 *
 * Returns the best result seen across all attempts.
 */
export async function generateWithScoringLoop(
  docType: DocType,
  ctx: CourseContext,
  refs: AcademicReference[],
  options: ScoringLoopOptions,
): Promise<ScoringResult> {
  const profile = getProfile(docType);
  const { llmCall, maxRetries, qualityTarget, extraContext } = options;

  let best: GenerationResult | null = null;
  let bestScore = -1;
  let retriesUsed = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const genOptions: GenerateOptions = {
      llmCall,
      // On retries, allow the inner generate to do one targeted fix pass
      maxRetries: attempt === 0 ? 1 : 0,
      extraContext,
    };

    const result = await generateDocument(profile, ctx, refs, genOptions);
    const score = result.validation.score;

    if (score > bestScore) {
      best = result;
      bestScore = score;
    }

    // Met the target -- stop early
    if (score >= qualityTarget) {
      break;
    }

    // Track outer retries (attempt 0 is the first try, not a retry)
    if (attempt > 0) {
      retriesUsed = attempt;
    }
  }

  // best is guaranteed non-null because we always run at least one attempt
  const final = best!;

  return {
    ...final,
    retriesUsed,
  };
}
