import { describe, expect, it } from "vitest";
import { existsSync } from "fs";
import { join } from "path";
import type { HermesConfig } from "@/lib/hermes/types";
import { TIER_LIMITS } from "@/lib/tenant/types";

describe("Hermes types", () => {
  it("HermesConfig has required fields", () => {
    const config: HermesConfig = {
      apiUrl: "https://openrouter.ai/api/v1",
      apiKey: "test-key",
      model: "deepseek/deepseek-v4.1-flash-1017",
    };
    expect(config.model).toContain("deepseek");
  });

  it("tier limits control retry behavior", () => {
    expect(TIER_LIMITS.free.maxRetries).toBe(0);
    expect(TIER_LIMITS.free.qualityTarget).toBe(85);
    expect(TIER_LIMITS.pro.maxRetries).toBe(5);
    expect(TIER_LIMITS.pro.qualityTarget).toBe(90);
  });
});

describe("Bot templates", () => {
  it("all 8 bot template files exist", () => {
    const templateDir = join(process.cwd(), "src/lib/hermes/templates");
    const templates = [
      "orchestrator.md",
      "table4-bot.md",
      "jsu-bot.md",
      "lesson-bot.md",
      "cap-bot.md",
      "tla-bot.md",
      "textbook-bot.md",
      "cqi-bot.md",
    ];
    for (const t of templates) {
      expect(existsSync(join(templateDir, t)), `Missing: ${t}`).toBe(true);
    }
  });
});
