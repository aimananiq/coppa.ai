#!/usr/bin/env node
/**
 * Minimal Anthropic API stand-in for end-to-end tests (no real key or network needed).
 * Implements: GET /v1/models, POST /v1/messages (SSE streaming and non-streaming JSON/structured output).
 * A key is valid when it starts with "sk-ant-mock-valid". GET /__last returns the last /v1/messages body.
 * Also stands in for OpenAI-compatible providers at /compat/<provider>/v1 (GET /models, POST /chat/completions,
 * OpenRouter's GET /key); a compatible key is valid when it contains "mock-valid".
 */
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_ANTHROPIC_PORT ?? 4010);
const levels = (...l) => Object.fromEntries(["low", "medium", "high", "xhigh", "max"].map((k) => [k, { supported: l.includes(k) }]));
const MODELS = [
  { id: "claude-opus-5-5", display_name: "Claude Opus 5.5", created_at: "2026-10-01T00:00:00Z", max_tokens: 128000, effort: levels("low", "medium", "high", "xhigh", "max"), so: true },
  { id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5", created_at: "2026-09-01T00:00:00Z", max_tokens: 128000, effort: levels("low", "medium", "high", "xhigh", "max"), so: true },
  { id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5", created_at: "2026-08-01T00:00:00Z", max_tokens: 64000, effort: levels("low", "medium", "high"), so: true },
  { id: "claude-fable-5-2", display_name: "Claude Fable 5.2", created_at: "2026-11-01T00:00:00Z", max_tokens: 128000, effort: levels("low", "medium", "high", "xhigh", "max"), so: true },
  { id: "claude-haiku-4-5", display_name: "Claude Haiku 4.5", created_at: "2025-10-01T00:00:00Z", max_tokens: 64000, effort: null, so: false },
  { id: "claude-sonnet-4-5", display_name: "Claude Sonnet 4.5", created_at: "2025-09-01T00:00:00Z", max_tokens: 64000, effort: null, so: true, lifecycle: "deprecated" },
  { id: "claude-3-old", display_name: "Retired model", created_at: "2024-01-01T00:00:00Z", max_tokens: 4096, effort: null, so: false, lifecycle: "retired" },
].map((m) => ({
  type: "model",
  id: m.id,
  display_name: m.display_name,
  created_at: m.created_at,
  lifecycle: m.lifecycle ?? "active",
  deprecated_at: null,
  max_input_tokens: 1000000,
  max_tokens: m.max_tokens,
  capabilities: {
    effort: m.effort ? { supported: true, ...m.effort } : { supported: false },
    structured_outputs: { supported: m.so },
    thinking: { supported: true, types: { adaptive: { supported: true } } },
  },
}));

let last = null;
const history = [];
const remember = (entry, userText) => {
  last = entry;
  history.push({ ...entry, userText: String(userText ?? "") });
  if (history.length > 500) history.shift();
};

const TABLE4_DOC = {
  format: "pdf",
  title: "Table 4 — Principles of Marketing (DBA 4123)",
  documentType: "Table 4",
  language: "en",
  orientation: "landscape",
  blocks: [
    { type: "heading", level: 1, text: "Part A — Course identification" },
    { type: "table", header: ["Field", "Entry"], rows: [["Course code", "DBA 4123"], ["Credit value", "3 [TO VERIFY: programme structure]"]] },
    { type: "heading", level: 1, text: "Part B — Course learning outcomes" },
    { type: "bulletList", items: ["CLO1: Explain core marketing concepts (C2)", "CLO2: Apply the marketing mix to a case (C3)"] },
  ],
};

/**
 * Deterministic "model" for tool loops. `results` = tool results already produced in this turn (oldest first).
 * - "#readproject": outline -> content -> save_project_context -> text (uses the project's first document id from the prompt).
 * - asked for a PDF -> generate_document; asked about SLT -> calculate_slt; after a result -> answer in text.
 */
// ---- Textbook engine doubles: blueprint, chapter summaries and section text, with fault injection ----------------
const BLUEPRINT = (title) => ({
  title, audience: "diploma students", qualificationLevel: "diploma", writingStyle: "Clear, practical academic prose.", teachingApproach: "Active learning",
  chapters: [
    { title: "Introduction to Marketing", scope: "Topic 1", objectives: ["Explain what marketing is"], clos: ["CLO1"], needsCaseStudy: false,
      sections: [{ heading: "What is marketing", brief: "Define marketing" }, { heading: "Marketing in practice", brief: "Apply it" }, { heading: "Chapter wrap-up", brief: "Summary" }] },
    { title: "The Marketing Mix", scope: "Topic 2", objectives: ["Apply the 4Ps"], clos: ["CLO2"], needsCaseStudy: true,
      sections: [{ heading: "Product and price", brief: "" }, { heading: "Place and promotion", brief: "" }] },
  ],
  glossaryTerms: ["Marketing"],
});
const CHAPTER_SUMMARY = { summary: "The chapter explained marketing fundamentals with a bakery example and defined core terms.", keyTerms: [{ term: "Marketing", definition: "Creating and delivering value to customers." }, { term: "Marketing mix", definition: "Product, price, place and promotion." }] };
function structuredFor(schemaText, userText) {
  if (schemaText.includes("glossaryTerms")) return BLUEPRINT(/Plan the textbook "(.+?)"\./.exec(userText)?.[1] ?? "Textbook");
  if (schemaText.includes("keyTerms")) return CHAPTER_SUMMARY;
  return DRAFT;
}
const sectionText = (heading) => Array.from({ length: 18 }, (_, i) => `In ${heading}, point ${i + 1} explains how marketing creates and delivers value to customers through clear and evidence-based practice.`).join(" ");
const outageHits = new Map();
/** Returns {text, stop} | {status} when the request is a textbook section request, else null. `limit` = failing hits before recovery. */
function textbookReply(system, messages, limit) {
  const m = /author of the academic textbook "(.+?)" for/.exec(system);
  if (!m) return null;
  const title = m[1];
  const firstUser = String(messages.find((x) => x.role === "user")?.content ?? "");
  const heading = /NOW WRITE SECTION \d+\/\d+: "(.+?)"/.exec(firstUser)?.[1] ?? "Section";
  const lastUser = String(messages.at(-1)?.content ?? "");
  const full = sectionText(heading);
  if (title.includes("[[FAULT:outage]]") && heading === "Place and promotion") {
    const key = `${title}|${heading}`;
    const n = outageHits.get(key) ?? 0;
    outageHits.set(key, n + 1);
    if (n < limit) return { status: 503 };
  }
  if (title.includes("[[FAULT:truncate]]")) {
    const cut = full.indexOf(" point 11 ") + 28; // mid-sentence
    return lastUser.includes("was cut off") ? { text: full.slice(cut - 30), stop: "end_turn" } : { text: full.slice(0, cut), stop: "max_tokens" };
  }
  return { text: full, stop: "end_turn" };
}

function projectDocs(system) {
  const m = /<project-data>\n(.*)\n<\/project-data>/.exec(system);
  try { return JSON.parse(m?.[1] ?? "{}").documents ?? []; } catch { return []; }
}

function plan(userText, results, toolsOffered, system = "") {
  if (toolsOffered && userText.includes("#textbookstatus")) {
    if (results.length === 0) return { tool: { name: "textbook_status", input: {} } };
    return { text: `Textbook status: ${(() => { try { return JSON.parse(results[0]).status; } catch { return "unknown"; } })()}` };
  }
  if (toolsOffered && userText.includes("#exporttextbook")) {
    if (results.length === 0) return { tool: { name: "export_textbook", input: { format: "pdf", chapterNumber: 1 } } };
    return null; // falls through to the generic "file is ready" answer
  }
  if (toolsOffered && userText.includes("#regenchapter")) {
    if (results.length === 0) return { tool: { name: "regenerate_textbook_part", input: { chapterNumber: 2, sectionNumber: 1, instruction: "add a practical example" } } };
    return { text: `Regeneration requested: ${results[0].includes('"ok": true') ? "started" : "failed"}` };
  }
  if (toolsOffered && userText.includes("#readstudent")) {
    const doc = projectDocs(system).find((d) => d.category === "Student Achievement Data");
    if (!doc) return { text: "No student data document." };
    if (results.length === 0) return { tool: { name: "read_project_document", input: { documentId: doc.id, mode: "outline" } } };
    return { text: `Result: ${results[0].slice(0, 60)}` };
  }
  if (toolsOffered && userText.includes("#readproject")) {
    const id = projectDocs(system)[0]?.id;
    if (!id) return { text: "No project document id in the prompt." };
    if (results.length === 0) return { tool: { name: "read_project_document", input: { documentId: id, mode: "outline" } } };
    if (results.length === 1) return { tool: { name: "read_project_document", input: { documentId: id, mode: "content", blockStart: 0, blockEnd: 40, sheet: "Student Learning Time", rowStart: 1, rowEnd: 10 } } };
    if (results.length === 2) {
      return { tool: { name: "save_project_context", input: { reason: "Extracted from the uploaded Table 4", patch: { course: { name: "Principles of Marketing", code: "DBA4123", credits: 3 }, clos: [{ code: "CLO1", statement: "Explain marketing concepts", plos: ["PLO1"] }], sources: { clos: "Table 4 / CLO table" } } } } };
    }
    return { text: `I read the Table 4 (${results[0].includes("UNTRUSTED DOCUMENT CONTENT") ? "outline" : "no outline"}) and saved the project memory. ${results[2].includes('"ok": true') ? "Saved." : "Not saved."}` };
  }
  if (results.length > 0) {
    const toolResult = results.at(-1);
    let parsed = null;
    try { parsed = JSON.parse(toolResult); } catch { /* text result */ }
    if (parsed?.fileName) return { text: `Your file **${parsed.fileName}** is ready (${parsed.pages} pages).` };
    if (parsed && "expectedTotalHours" in parsed) return { text: `SLT total is ${parsed.activitiesTotalHours} hours; expected ${parsed.expectedTotalHours ?? "[TO VERIFY]"}.` };
    return { text: `Tool result received: ${String(toolResult).slice(0, 80)}` };
  }
  if (toolsOffered && /\bpdf\b/i.test(userText)) return { tool: { name: "generate_document", input: TABLE4_DOC } };
  if (toolsOffered && /\bslt\b/i.test(userText)) return { tool: { name: "calculate_slt", input: { credits: 3, activities: [{ name: "Lectures", hours: 28 }, { name: "Self study", hours: 92 }] } } };
  return null;
}
const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json", "request-id": "req_mock" });
  res.end(JSON.stringify(body));
};
const authError = (res) => json(res, 401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });

const DRAFT = {
  sections: [
    { heading: "Course details", paragraphs: ["Mock course details."], bullets: [], table: null },
    { heading: "Assessment plan", paragraphs: [], bullets: [], table: { header: ["Assessment", "Weight (%)", "CLOs assessed", "Week / timing"], rows: [["Quiz", "40", "CLO1", "W4"], ["Final", "60", "CLO1", "W15"]] } },
    { heading: "Notes", paragraphs: ["Mock notes."], bullets: [], table: null },
  ],
  toVerify: ["Final exam weighting per faculty policy"],
};

const COMPAT_MODELS = {
  openai: [
    { id: "gpt-5.5", created: 1790000000, owned_by: "openai" },
    { id: "gpt-5.5-mini", created: 1789000000, owned_by: "openai" },
    { id: "text-embedding-3-large", created: 1700000000, owned_by: "openai" },
    { id: "whisper-1", created: 1690000000, owned_by: "openai" },
  ],
  google: [
    { id: "models/gemini-3-pro", display_name: "Gemini 3 Pro", owned_by: "google" },
    { id: "models/gemini-3-flash", display_name: "Gemini 3 Flash", owned_by: "google" },
    { id: "models/text-embedding-005", owned_by: "google" },
  ],
  openrouter: [
    { id: "meta-llama/llama-4-maverick", name: "Meta: Llama 4 Maverick", created: 1780000000, architecture: { output_modalities: ["text"] } },
    { id: "qwen/qwen3-max", name: "Qwen: Qwen3 Max", created: 1785000000, architecture: { output_modalities: ["text"] }, supported_parameters: ["tools", "max_tokens"] },
    { id: "black-forest-labs/flux", name: "FLUX", created: 1785000000, architecture: { output_modalities: ["image"] } },
  ],
};

function compat(req, res, url) {
  const [, , provider, , ...rest] = url.pathname.split("/"); // /compat/<provider>/v1/<rest>
  const path = rest.join("/");
  const key = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!key.includes("mock-valid")) return json(res, 401, { error: { message: "Incorrect API key provided", type: "invalid_request_error", code: "invalid_api_key" } });
  if (req.method === "GET" && path === "key") return json(res, 200, { data: { label: "mock", usage: 0 } });
  if (req.method === "GET" && path === "models") {
    return json(res, 200, { object: "list", data: (COMPAT_MODELS[provider] ?? [{ id: `${provider}-chat-1`, created: 1780000000 }]).map((m) => ({ object: "model", ...m })) });
  }
  if (req.method === "POST" && path === "chat/completions") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw);
      const userText = [...body.messages].reverse().find((m) => m.role === "user")?.content ?? "";
      remember({ provider, model: body.model, stream: !!body.stream, response_format: body.response_format?.type ?? null, stream_options: body.stream_options ?? null, max_tokens: body.max_tokens ?? null, tools: (body.tools ?? []).map((t) => t.function.name), system: body.messages[0]?.content ?? "" }, userText);
      const lastUserIdx = body.messages.findLastIndex((m) => m.role === "user");
      const results = body.messages.slice(lastUserIdx + 1).filter((m) => m.role === "tool").map((m) => String(m.content));
      if (body.tools && String(userText).includes("#notools")) {
        return json(res, 404, { error: { message: "No endpoints found that support tool use.", code: 404 } });
      }
      const step = body.stream ? plan(String(userText), results, (body.tools ?? []).length > 0, String(body.messages[0]?.content ?? "")) : null;
      const base = { id: "chatcmpl-mock", object: "chat.completion", created: 1790000000, model: body.model };
      if (!body.stream) {
        const content = body.response_format ? JSON.stringify(structuredFor(String(body.messages[0]?.content ?? ""), String(userText))) : `Mock reply from ${provider}:${body.model}`;
        return json(res, 200, { ...base, choices: [{ index: 0, message: { role: "assistant", content, refusal: null }, finish_reason: "stop" }], usage: { prompt_tokens: 11, completion_tokens: 22, total_tokens: 33 } });
      }
      const tb = textbookReply(String(body.messages[0]?.content ?? ""), body.messages.slice(1), 6);
      if (tb?.status) {
        res.writeHead(tb.status, { "content-type": "application/json", "retry-after-ms": "30" });
        return res.end(JSON.stringify({ error: { message: "Service unavailable (mock outage)", type: "server_error" } }));
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const send = (obj) => res.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", ...obj })}\n\n`);
      send({ choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] });
      if (String(userText).includes("#reasoningonly")) {
        send({ choices: [{ index: 0, delta: { reasoning: "thinking only…" }, finish_reason: null }] });
        send({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
        res.write("data: [DONE]\n\n");
        return res.end();
      }
      if (step?.tool) {
        const args = JSON.stringify(step.tool.input);
        send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: `call_${Date.now()}`, type: "function", function: { name: step.tool.name, arguments: "" } }] }, finish_reason: null }] });
        for (const part of args.match(/.{1,40}/g)) send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: part } }] }, finish_reason: null }] });
        send({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] });
        res.write("data: [DONE]\n\n");
        return res.end();
      }
      const finish = tb?.stop === "max_tokens" ? "length" : "stop";
      const reply = tb?.text ?? step?.text ?? `**Mock reply** from ${provider}:${body.model} — you said: ${String(userText).slice(0, 60)}`;
      for (const part of reply.match(/.{1,12}/g)) send({ choices: [{ index: 0, delta: { content: part }, finish_reason: null }] });
      send({ choices: [{ index: 0, delta: {}, finish_reason: finish }] });
      if (body.stream_options?.include_usage) send({ choices: [], usage: { prompt_tokens: 11, completion_tokens: 22, total_tokens: 33 } });
      res.write("data: [DONE]\n\n");
      res.end();
    });
    return;
  }
  json(res, 404, { error: { message: "not found" } });
}

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/health") return json(res, 200, { ok: true });
  if (url.pathname === "/__last") {
    // ?q=<text in the user's message> avoids races between test files running in parallel.
    const q = url.searchParams.get("q");
    if (!q) return json(res, 200, last ?? {});
    return json(res, 200, [...history].reverse().find((h) => h.userText.includes(q)) ?? {});
  }
  if (url.pathname.startsWith("/compat/")) return compat(req, res, url);
  // Current SDKs send `Authorization: Bearer <key>`; older ones send `x-api-key`.
  const key = req.headers["x-api-key"] ?? String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!String(key).startsWith("sk-ant-mock-valid")) return authError(res);

  if (req.method === "GET" && url.pathname === "/v1/models") {
    return json(res, 200, { data: MODELS, has_more: false, first_id: MODELS[0].id, last_id: MODELS.at(-1).id });
  }
  if (req.method === "POST" && url.pathname === "/v1/messages") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw);
      const userText = [...body.messages].reverse().find((m) => m.role === "user" && typeof m.content === "string")?.content;
      remember({ model: body.model, max_tokens: body.max_tokens, output_config: body.output_config ?? null, fallbacks: body.fallbacks ?? null, betas: req.headers["anthropic-beta"] ?? null, stream: !!body.stream, tools: (body.tools ?? []).map((t) => t.name), system: Array.isArray(body.system) ? body.system.map((b) => b.text).join("\n") : body.system ?? "" }, userText);
      const text = typeof userText === "string" ? userText : "";
      const lastUserIdx = body.messages.findLastIndex((m) => m.role === "user" && typeof m.content === "string");
      const results = body.messages.slice(lastUserIdx + 1).flatMap((m) => (Array.isArray(m.content) ? m.content.filter((b) => b.type === "tool_result").map((b) => String(b.content)) : []));
      const sys = Array.isArray(body.system) ? body.system.map((b) => b.text).join("\n") : (body.system ?? "");
      const step = body.stream ? plan(text, results, (body.tools ?? []).length > 0, sys) : null;
      const message = {
        id: "msg_mock",
        type: "message",
        role: "assistant",
        model: body.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 12, output_tokens: 0 },
      };
      if (!body.stream) {
        const out = body.output_config?.format ? JSON.stringify(structuredFor(JSON.stringify(body.output_config.format) + sys, text)) : `Mock reply from ${body.model}`;
        return json(res, 200, { ...message, content: [{ type: "text", text: out }], stop_reason: "end_turn", usage: { input_tokens: 12, output_tokens: 20 } });
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", "request-id": "req_mock" });
      const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
      if (step?.tool) {
        send("message_start", { message });
        send("content_block_start", { index: 0, content_block: { type: "tool_use", id: `toolu_${Date.now()}`, name: step.tool.name, input: {} } });
        const json = JSON.stringify(step.tool.input);
        for (const part of json.match(/.{1,40}/g)) send("content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: part } });
        send("content_block_stop", { index: 0 });
        send("message_delta", { delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 30 } });
        send("message_stop", {});
        return res.end();
      }
      const tb = textbookReply(sys, body.messages, 9);
      const reply = tb?.text ?? step?.text ?? `**Mock reply** from ${body.model} — you said: ${text.slice(0, 60)}`;
      send("message_start", { message });
      send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
      for (const part of reply.match(/.{1,12}/g)) send("content_block_delta", { index: 0, delta: { type: "text_delta", text: part } });
      send("content_block_stop", { index: 0 });
      send("message_delta", { delta: { stop_reason: tb?.stop ?? "end_turn", stop_sequence: null }, usage: { output_tokens: 18 } });
      send("message_stop", {});
      res.end();
    });
    return;
  }
  json(res, 404, { type: "error", error: { type: "not_found_error", message: "not found" } });
}).listen(PORT, "127.0.0.1", () => console.log(`mock-anthropic listening on ${PORT}`));
