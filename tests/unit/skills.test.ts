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
