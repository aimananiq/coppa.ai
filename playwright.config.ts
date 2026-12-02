import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /public\.spec\.ts/ },
  ],
  webServer: [
    {
      // Anthropic API stand-in so AI flows are testable without a real key (tests/e2e/mock-anthropic.mjs).
      command: "node tests/e2e/mock-anthropic.mjs",
      url: "http://127.0.0.1:4010/health",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `pnpm build && pnpm start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      // Point auth email redirects at the test server; route the Anthropic SDK to the mock.
      env: {
        NEXT_PUBLIC_APP_URL: `http://localhost:${PORT}`,
        HEALTH_CHECK_TOKEN: process.env.HEALTH_CHECK_TOKEN ?? "",
        ANTHROPIC_BASE_URL: "http://127.0.0.1:4010",
        // Separate build output: never touch the `.next` cache of a running `pnpm dev`.
        NEXT_DIST_DIR: ".next-e2e",
        ...Object.fromEntries(
          ["openai", "google", "openrouter", "mistral", "groq", "deepseek", "xai"].map((p) => [
            `COPPA_${p.toUpperCase()}_BASE_URL`,
            `http://127.0.0.1:4010/compat/${p}/v1`,
          ]),
        ),
      },
    },
  ],
});
