import { describe, expect, it } from "vitest";
import { citation, formatHits, KNOWLEDGE_SOURCES, searchKnowledge } from "@/lib/academic-intelligence/search";
import { KNOWLEDGE_CATEGORIES } from "@/lib/academic-intelligence/types";
import { agentSystemPrompt, toolsFor } from "@/lib/agents/engine.server";
import { AGENT_IDS } from "@/lib/agents/registry";
import { loadModules, selectModules } from "@/lib/agents/skills/loader.server";
import { runTool, type ToolContext } from "@/lib/agents/tools/registry.server";

const source = KNOWLEDGE_SOURCES[0]!;
const ids = (query: string) => searchKnowledge(query).map((h) => h.record.id);

describe("MR-CIIQ knowledge records", () => {
  it("have unique ids, known categories and pages inside the document", () => {
    expect(new Set(source.records.map((r) => r.id)).size).toBe(source.records.length);
    for (const r of source.records) {
      expect(KNOWLEDGE_CATEGORIES).toContain(r.category);
      expect(r.pages[0]).toBeGreaterThanOrEqual(1);
      expect(r.pages[1]).toBeGreaterThanOrEqual(r.pages[0]);
      expect(r.pages[1] + source.pdfPageOffset).toBeLessThanOrEqual(source.pdfPages);
    }
  });
  it("cover every category, all 22 glossary terms and the nine historical areas", () => {
    for (const c of KNOWLEDGE_CATEGORIES) expect(source.records.some((r) => r.category === c)).toBe(true);
    expect(source.records.filter((r) => r.category === "terminology")).toHaveLength(22);
    const areas = source.records.filter((r) => r.category === "review-criteria");
    expect(areas).toHaveLength(9);
    for (const a of areas) expect(a.limitation).toMatch(/COPPA 2008/);
  });
});

describe("guidance retrieval", () => {
  it.each([
    ["What is the difference between programme monitoring and programme review?", "mrciiq.pmr.relationship"],
    ["Apakah perbezaan pemantauan program dengan semakan program?", "mrciiq.pmr.relationship"],
    ["stages of the CQI cycle PDCA", "mrciiq.cqi.cycle"],
    ["how often should module monitoring happen", "mrciiq.pmr.overview"],
    ["define moderation", "mrciiq.term.moderation"],
    ["benchmarking stages", "mrciiq.benchmark.stages"],
    ["steps in periodic programme review self-review external panel", "mrciiq.review.stages"],
  ])("finds the right record for %s", (query, id) => {
    expect(ids(query).slice(0, 4)).toContain(id);
  });
  it("returns nothing, and says so, for an unrelated query", () => {
    expect(ids("photosynthesis chlorophyll")).toEqual([]);
    expect(formatHits([])).toMatch(/Do not cite/);
  });
  it("cites printed and PDF pages and flags the guidance as historical", () => {
    const hit = searchKnowledge("define moderation")[0]!;
    expect(citation(hit.source, hit.record)).toBe("[MR-CIIQ 2014, §Glossary, p. 60 (PDF 66)]");
    expect(formatHits([hit])).toMatch(/^STATUS: .*not verified as current requirements/);
  });
  it("filters by category", () => {
    for (const h of searchKnowledge("curriculum", { category: "review-criteria" })) expect(h.record.category).toBe("review-criteria");
  });
});

describe("agent integration", () => {
  it.each(AGENT_IDS)("%s is offered the guidance tool", async (id) => {
    expect(await toolsFor(id, true)).toContain("search_mqa_guidance");
  });
  it("runs the tool and rejects bad input", async () => {
    const ok = await runTool("search_mqa_guidance", { query: "CQI cycle" }, {} as ToolContext);
    expect(ok.isError).toBeFalsy();
    expect(ok.content).toContain("[MR-CIIQ 2014, §2.1");
    expect((await runTool("search_mqa_guidance", { query: "x" }, {} as ToolContext)).isError).toBe(true);
  });
  it("loads shared modules only when the request calls for them", async () => {
    const modules = await loadModules("shared");
    expect(modules.map((m) => m.name).sort()).toEqual(["academic-benchmarking", "continual-quality-improvement", "evidence-based-evaluation", "monitoring-and-programme-review"]);
    const names = (text: string) => selectModules(modules, text, new Set(), 2).map((m) => m.name);
    expect(names("Write a synopsis for a marketing course")).toEqual([]);
    expect(names("Macam mana nak buat CQI kalau saya belum ada result student?")).toContain("continual-quality-improvement");
    expect(names("Prepare a programme monitoring report")).toContain("monitoring-and-programme-review");
    expect(names("Benchmark our curriculum")).toContain("academic-benchmarking");
  });
  it.each(AGENT_IDS)("%s receives the quality principles and a matching shared module in its prompt", async (id) => {
    const prompt = await agentSystemPrompt(id, { rulesetSummary: null, institutionContext: null }, [], { userText: "Draft a CQI action plan", conditions: [] });
    expect(prompt).toContain("Quality principles");
    expect(prompt).toContain("### Module: continual-quality-improvement");
    expect(prompt).toContain("## Quality assurance guidance (MR-CIIQ)");
  });
});
