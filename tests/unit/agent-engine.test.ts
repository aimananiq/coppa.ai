import { describe, expect, it, vi } from "vitest";
import type { ChatRequest, ChatStreamEvent, LlmProvider } from "@/lib/ai/types";
import { ToolsUnsupportedError } from "@/lib/ai/types";

const ran: Array<{ name: string; input: unknown }> = [];
vi.mock("@/lib/agents/tools/registry.server", () => ({
  toolSpecs: (names: string[]) => names.map((name) => ({ name, description: name, inputSchema: { type: "object" } })),
  runTool: async (name: string, input: unknown, ctx: { consult?: (a: string, t: string) => Promise<string> }) => {
    ran.push({ name, input });
    if (name === "consult_specialist") return { content: await ctx.consult!("lekir", "check mapping"), summary: "Consulted JARVIS CLO-PLO" };
    if (name === "generate_document") return { content: '{"ok":true}', summary: "Generated x.pdf", file: { id: "f1", title: "x", fileName: "x.pdf", format: "pdf", sizeBytes: 10, pageCount: 2, documentType: null } };
    return { content: '{"ok":true}', summary: `ran ${name}` };
  },
}));

const { runAgentTurn } = await import("@/lib/agents/engine.server");

function fakeProvider(script: (req: ChatRequest, call: number) => ChatStreamEvent[] | Error, supportsTools = true): LlmProvider & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  return {
    name: "fake",
    supportsTools,
    requests,
    async *streamChat(req) {
      requests.push(req);
      const out = script(req, requests.length);
      if (out instanceof Error) throw out;
      for (const e of out) yield e;
    },
    generateStructured: async () => ({ ok: false, reason: "invalid_output" }),
  };
}
const done: ChatStreamEvent = { type: "done", stopReason: "end_turn", model: "m", inputTokens: 1, outputTokens: 1 };
const toolCall = (name: string, id = name): ChatStreamEvent => ({ type: "tool_calls", calls: [{ id, name, input: {} }], assistant: { role: "assistant", content: "", toolCalls: [{ id, name, input: {} }] } });
const ctx = { supabase: {} as never, institutionId: "i", institutionName: "Inst", userId: "u", userName: "U", role: "lecturer" as const, conversationId: "c" };

async function collect(provider: LlmProvider, agentId: "jebat" | "tuah" = "jebat", extra: Record<string, unknown> = {}) {
  const events = [];
  for await (const e of runAgentTurn({ provider, agentId, history: [{ role: "user", content: "hi" }], context: { rulesetSummary: null, institutionContext: null }, toolContext: ctx, ...extra })) events.push(e);
  return events;
}

describe("agent engine (tool loop)", () => {
  it("runs requested tools, feeds results back, streams the final answer and the file card", async () => {
    ran.length = 0;
    const p = fakeProvider((req, n) => (n === 1 ? [toolCall("generate_document"), done] : [{ type: "text", text: "Done." }, done]));
    const events = await collect(p);
    expect(ran.map((r) => r.name)).toEqual(["generate_document"]);
    expect(events.filter((e) => e.t === "file")).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ t: "done", meta: { toolRounds: 1, toolsUsed: ["generate_document"] } });
    // Second request carries the assistant tool call and the tool result.
    expect(p.requests[1]!.messages.map((m) => m.role)).toEqual(["user", "assistant", "tool"]);
    expect(p.requests[0]!.tools?.map((t) => t.name)).toContain("generate_document");
    expect(p.requests[0]!.system).toContain("You are JARVIS Table 4"); // SKILL.md loaded into the real prompt
  });

  it("stops offering tools after the round budget (no infinite loops)", async () => {
    const p = fakeProvider((req) => (req.tools?.length ? [toolCall("calculate_slt", `c${Math.random()}`), done] : [{ type: "text", text: "final" }, done]));
    const events = await collect(p, "jebat", { maxToolRounds: 3 });
    expect(p.requests).toHaveLength(4);
    expect(p.requests[3]!.tools).toBeUndefined();
    expect(events.some((e) => e.t === "text" && e.v === "final")).toBe(true);
  });

  it("refuses tools outside the agent's SKILL.md list", async () => {
    ran.length = 0;
    const p = fakeProvider((_req, n) => (n === 1 ? [toolCall("drop_database"), done] : [{ type: "text", text: "ok" }, done]));
    const events = await collect(p);
    expect(ran).toHaveLength(0);
    expect(events).toContainEqual(expect.objectContaining({ t: "activity", status: "error", label: "Tool drop_database not available" }));
  });

  it("retries without tools when the model rejects them", async () => {
    const p = fakeProvider((req) => (req.tools?.length ? new ToolsUnsupportedError() : [{ type: "text", text: "plain answer" }, done]));
    const events = await collect(p);
    expect(p.requests[1]!.tools).toBeUndefined();
    expect(p.requests[1]!.system).toContain("NO TOOLS ARE AVAILABLE");
    expect(events.at(-1)).toMatchObject({ meta: { toolsDisabled: true } });
  });

  it("explains an empty answer instead of leaving the user waiting", async () => {
    const events = await collect(fakeProvider(() => [done]));
    expect(events).toContainEqual(expect.objectContaining({ t: "notice", v: expect.stringContaining("returned no answer") }));
  });

  it("consultations are real calls, tool-less and budgeted", async () => {
    const p = fakeProvider((req) => {
      if (req.system.includes("You are being consulted by")) return [{ type: "text", text: "JARVIS CLO-PLO says mapping is fine." }, done];
      return req.messages.some((m) => m.role === "tool") ? [{ type: "text", text: "ok" }, done] : [toolCall("consult_specialist"), done];
    });
    const events = await collect(p, "tuah", { maxConsultations: 1 });
    const consultReq = p.requests.find((r) => r.system.includes("You are being consulted by JARVIS QA"))!;
    expect(consultReq.tools).toBeUndefined();
    expect(events.at(-1)).toMatchObject({ meta: { consulted: ["lekir"] } });
  });
});

describe("engine caps (GF-M1)", () => {
  it("limits files per reply and tool calls per step", async () => {
    ran.length = 0;
    const many = (name: string, n: number): ChatStreamEvent => {
      const calls = Array.from({ length: n }, (_, i) => ({ id: `${name}${i}`, name, input: {} }));
      return { type: "tool_calls", calls, assistant: { role: "assistant", content: "", toolCalls: calls } };
    };
    const p = fakeProvider((_req, n) => (n === 1 ? [many("generate_document", 5), done] : n === 2 ? [many("calculate_slt", 9), done] : [{ type: "text", text: "ok" }, done]));
    const events = await collect(p);
    expect(ran.filter((r) => r.name === "generate_document")).toHaveLength(3);
    expect(ran.filter((r) => r.name === "calculate_slt")).toHaveLength(6);
    expect(events.filter((e) => e.t === "file")).toHaveLength(3);
  });
});
