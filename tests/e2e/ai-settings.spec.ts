import { expect, test, type Page } from "@playwright/test";
import { signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });
const owner = uniqueEmail("aiowner");
const ANTHROPIC_KEY = "sk-ant-mock-valid-" + "k".repeat(30) + "WXYZ";
const MOCK = "http://127.0.0.1:4010";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function lastRequest(q: string): Promise<Record<string, any>> {
  return (await fetch(`${MOCK}/__last?q=${encodeURIComponent(q)}`)).json();
}

async function connect(page: Page, label: string, key: string, expected: RegExp | string) {
  const form = page.getByRole("form", { name: `${label} API key` });
  await form.getByLabel(`${label} API key`).fill(key);
  await form.getByRole("button", { name: /Save key & load models|Replace key/ }).click();
  await expect(form.getByRole("status")).toHaveText(expected);
}

test("Settings → AI: several providers, every model in one picker, per-chat model choice", async ({ page }) => {
  await signUpWithInstitution(page, { email: owner, name: "Aida AI", institution: `AI Uni ${Date.now()}` });

  // Without a key: chat explains where to add one.
  await page.goto("/workspace/agents/jarvis");
  await expect(page.getByText("No models available.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add an API key in Settings → AI" })).toBeVisible();

  await page.goto("/workspace/settings/ai");
  await expect(page.getByTestId("ai-connected-count")).toContainText("No provider connected");
  const anthropic = page.getByRole("form", { name: "Anthropic (Claude) API key" });
  await anthropic.getByLabel("Anthropic (Claude) API key").fill("not-a-key");
  await anthropic.getByRole("button", { name: "Save key & load models" }).click();
  await expect(anthropic.getByRole("alert")).toContainText("does not look like an API key for Anthropic (Claude)");
  await anthropic.getByLabel("Anthropic (Claude) API key").fill("sk-ant-mock-invalid-" + "x".repeat(30));
  await anthropic.getByRole("button", { name: "Save key & load models" }).click();
  await expect(anthropic.getByRole("alert")).toContainText("Anthropic (Claude) rejected this API key");
  const openaiForm = page.getByRole("form", { name: "OpenAI (GPT) API key" });
  await openaiForm.getByLabel("OpenAI (GPT) API key").fill("sk-wrong-" + "x".repeat(30));
  await openaiForm.getByRole("button", { name: "Save key & load models" }).click();
  await expect(openaiForm.getByRole("alert")).toContainText("OpenAI (GPT) rejected this API key");

  await connect(page, "Anthropic (Claude)", ANTHROPIC_KEY, "Anthropic (Claude) key saved. 6 models available.");
  await connect(page, "OpenAI (GPT)", "sk-mock-valid-" + "o".repeat(30), "OpenAI (GPT) key saved. 2 models available.");
  await connect(page, "Google (Gemini)", "AIza-mock-valid-" + "g".repeat(30), /Google \(Gemini\) key saved\. 2 models/);
  await connect(page, "OpenRouter (many providers)", "sk-or-mock-valid-" + "r".repeat(30), /OpenRouter.*key saved\. 2 models/);

  await page.reload();
  await expect(page.getByTestId("ai-connected-count")).toHaveText("4 provider(s) connected · 12 models available.");
  await expect(page.getByTestId("ai-status-anthropic")).toContainText("•••• WXYZ");
  await expect(page.getByTestId("ai-status-groq")).toHaveText("Not connected");
  expect(await page.content()).not.toContain(ANTHROPIC_KEY);

  const table = page.getByRole("table");
  for (const id of ["claude-opus-5-5", "claude-sonnet-4-5", "gpt-5.5", "gpt-5.5-mini", "gemini-3-pro", "gemini-3-flash", "meta-llama/llama-4-maverick", "qwen/qwen3-max"]) {
    await expect(table.locator("code").getByText(id, { exact: true })).toBeVisible();
  }
  // Non-chat and retired models are not offered.
  for (const id of ["claude-3-old", "text-embedding-3-large", "whisper-1", "black-forest-labs/flux"]) {
    await expect(table.locator("code").getByText(id, { exact: true })).toHaveCount(0);
  }

  const defaults = page.getByRole("form", { name: "AI defaults" });
  const defaultSelect = defaults.getByLabel("Default model", { exact: true });
  await expect(defaultSelect.locator("option")).toHaveCount(12);
  await defaultSelect.selectOption("openai:gpt-5.5");
  await defaults.getByLabel(/Effort/).selectOption("high");
  await expect(defaults.getByLabel(/Members can choose any model/)).toBeChecked();
  await defaults.getByRole("button", { name: "Save defaults" }).click();
  await expect(defaults.getByRole("status")).toHaveText("Preferences saved.");

  // Chat: one Model menu with every provider's models, grouped; the default is preselected.
  await page.goto("/workspace/agents/jarvis");
  const picker = page.getByLabel("Model", { exact: true });
  await expect(picker).toHaveValue("openai:gpt-5.5");
  await expect(picker.locator("option")).toHaveCount(12);
  await expect(picker.locator("optgroup")).toHaveCount(4);
  const message = page.getByLabel("Message JARVIS");
  const send = page.getByRole("button", { name: "Send message" });

  await message.fill("Hello GPT");
  await send.click();
  await expect(page.getByText(/from openai:gpt-5\.5 — you said: Hello GPT/)).toBeVisible();
  let req = await lastRequest("Hello GPT");
  expect(req).toMatchObject({ provider: "openai", model: "gpt-5.5", stream: true, stream_options: { include_usage: true } });

  await picker.selectOption("google:gemini-3-pro");
  await message.fill("Hello Gemini");
  await send.click();
  await expect(page.getByText(/from google:gemini-3-pro — you said: Hello Gemini/)).toBeVisible();

  await picker.selectOption("openrouter:meta-llama/llama-4-maverick");
  await message.fill("Hello Llama");
  await send.click();
  await expect(page.getByText(/from openrouter:meta-llama\/llama-4-maverick — you said: Hello Llama/)).toBeVisible();

  await picker.selectOption("anthropic:claude-haiku-4-5");
  await message.fill("Hello Haiku");
  await send.click();
  await expect(page.getByText(/from claude-haiku-4-5 — you said: Hello Haiku/)).toBeVisible();
  req = await lastRequest("Hello Haiku");
  expect(req.model).toBe("claude-haiku-4-5");
  expect(req.output_config).toBeNull(); // this model does not support effort

  await picker.selectOption("anthropic:claude-opus-5-5");
  await message.fill("Hello Opus");
  await send.click();
  await expect(page.getByText(/from claude-opus-5-5 — you said: Hello Opus/)).toBeVisible();
  req = await lastRequest("Hello Opus");
  expect(req.output_config?.effort).toBe("high");
  expect(req.fallbacks).toBe("default");
  await expect(page.locator("strong", { hasText: "Mock reply" }).first()).toBeVisible(); // Markdown rendered

  await expect(page).toHaveURL(/\?c=/);
  await page.reload();
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("anthropic:claude-opus-5-5"); // remembered per conversation
  await expect(page.getByText(/you said: Hello GPT/)).toBeVisible(); // whole multi-provider history kept
});

test("Draft with AI works with a non-Anthropic model; removing a provider removes its models", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.goto("/workspace/documents");
  const form = page.getByRole("form", { name: "New document" });
  await form.getByLabel("Title").fill("AI drafted plan");
  const option = form.getByLabel("Template").locator("option", { hasText: /Assessment plan \(starter\)/ });
  await form.getByLabel("Template").selectOption((await option.first().getAttribute("value"))!);
  await form.getByRole("button", { name: "Create document" }).click();
  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);

  const draftModel = page.getByLabel("Model", { exact: true });
  await expect(draftModel.locator("option")).toHaveCount(11); // Claude Haiku 4.5 lacks structured output
  await draftModel.selectOption("openrouter:qwen/qwen3-max");
  await page.getByRole("button", { name: "Generate draft" }).click();
  await expect(page.getByText("1 item(s) marked [TO VERIFY].")).toBeVisible();
  expect(await lastRequest("AI drafted plan")).toMatchObject({ provider: "openrouter", model: "qwen/qwen3-max", stream: false, response_format: "json_object" });
  await page.getByRole("button", { name: "Apply as new version" }).click();
  await expect(page.getByTestId("doc-version")).toHaveText(/^v2/);
  await expect(page.getByLabel("Document content")).toContainText("Mock course details.");

  await page.goto("/workspace/settings/ai");
  const remove = page.getByRole("form", { name: "Remove OpenRouter (many providers) key" });
  await remove.getByRole("checkbox").check();
  await remove.getByRole("button", { name: "Remove key" }).click();
  await expect(page.getByTestId("ai-status-openrouter")).toHaveText("Not connected");
  await expect(page.getByTestId("ai-connected-count")).toHaveText("3 provider(s) connected · 10 models available.");
  await page.goto("/workspace/agents/kasturi");
  await expect(page.getByLabel("Model", { exact: true }).locator("option")).toHaveCount(10);
});
