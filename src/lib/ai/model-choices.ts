import type { ModelChoice } from "@/components/ai/model-options";
import type { ModelOption } from "./models";
import { PROVIDERS } from "./providers";

/** Serializable picker entries (no secrets) for client components. */
export function toModelChoices(models: ModelOption[]): ModelChoice[] {
  return models.map((m) => ({
    id: m.key,
    label: `${m.displayName}${m.displayName === m.id ? "" : ` (${m.id})`}${m.lifecycle === "deprecated" ? " — deprecated" : ""}`,
    group: PROVIDERS[m.provider].label,
  }));
}
