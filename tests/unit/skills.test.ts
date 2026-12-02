import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { AGENT_IDS } from "@/lib/agents/registry";
import { parseSkill } from "@/lib/agents/skills/loader.server";

describe("runtime agent skills (SKILL.md)", () => {
  it.each(AGENT_IDS)("%s/SKILL.md is valid and substantive", (id) => {
    const skill = parseSkill(id, readFileSync(`src/lib/agents/skills/${id}/SKILL.md`, "utf8"));
    expect(skill.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(skill.tools).toContain("generate_document");
    expect(skill.starters.length).toBeGreaterThanOrEqual(4);
    expect(skill.instructions.split(/\s+/).length).toBeGreaterThan(1500);
    // Integrity rule 7: skills never hard-code regulator values; they defer to tools or [TO VERIFY].
    expect(skill.instructions).toContain("[TO VERIFY");
    expect(skill.instructions).toMatch(/get_active_ruleset|search_academic_knowledge/);
  });
  it("rejects malformed skills", () => {
    expect(() => parseSkill("jebat", "no front matter")).toThrow(/front matter/);
    expect(() => parseSkill("jebat", "---\nname: tuah\ncodename: XX\nversion: 1.0.0\ndescription: a long enough text\n---\n" + "x ".repeat(200))).toThrow(/does not match/);
    expect(() => parseSkill("jebat", "---\nname: jebat\ncodename: XX\nversion: 1\ndescription: a long enough text\n---\n" + "x ".repeat(200))).toThrow(/version/);
    expect(() => parseSkill("jebat", "---\nname: jebat\ncodename: XX\nversion: 1.0.0\ndescription: a long enough text\ntools: [delete_everything]\n---\n" + "x ".repeat(200))).toThrow(/tools/);
  });
});

describe("dynamic skill modules", async () => {
  const { loadModules, parseModule, selectModules } = await import("@/lib/agents/skills/loader.server");
  it("loads valid JEBAT modules from disk", async () => {
    const modules = await loadModules("jebat");
    expect(modules.map((m) => m.name).sort()).toEqual(["academic-quality-assurance", "document-intelligence", "table4-development", "textbook-generation"]);
    for (const m of modules) expect(m.instructions.length).toBeGreaterThan(400);
    expect(await loadModules("tuah")).toEqual([]); // agents without modules load none
  });
  it("selects only relevant modules, gated by project state (token budget)", async () => {
    const modules = await loadModules("jebat");
    const names = (text: string, c: Array<"has_documents" | "has_table4">) => selectModules(modules, text, new Set(c)).map((m) => m.name);
    expect(names("What is a good synopsis for marketing?", [])).toEqual([]); // general question: no modules
    expect(names("Analyze my Table 4", [])).toEqual([]); // no table 4 → onboarding, not analysis
    expect(names("Analyze my Table 4", ["has_documents", "has_table4"]).sort()).toEqual(["document-intelligence", "table4-development"]);
    expect(names("Tolong semak konsistensi dokumen saya", ["has_documents"]).sort()).toEqual(["academic-quality-assurance", "document-intelligence"]);
    expect(names("review everything", ["has_documents", "has_table4"])).toEqual(["academic-quality-assurance"]);
  });
  it("validates module front matter", () => {
    expect(() => parseModule("---\nname: x\n---\nbody")).toThrow();
    expect(() => parseModule("---\nname: bad-module\ndescription: ten chars+ ok\ntriggers: []\n---\n" + "y ".repeat(200))).toThrow(/triggers/);
    expect(() => parseModule("---\nname: bad-module\ndescription: ten chars+ ok\ntriggers: [a-trigger]\nwhen: [nope]\n---\n" + "y ".repeat(200))).toThrow(/when/);
  });
});
