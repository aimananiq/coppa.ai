import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { log } from "@/lib/log";
import { AGENT_IDS, type AgentId } from "../registry";
import { TOOL_NAMES, type ToolName } from "../tools/schemas";

/**
 * Runtime skill loader for Coursefile.ai's academic agents (product agents — unrelated to .claude/ dev agents).
 * Each agent has src/lib/agents/skills/<id>/SKILL.md: YAML front matter (validated) + Markdown instructions that are
 * injected into that agent's system prompt. Files are re-read when they change (mtime), and a broken edit never
 * replaces the last good version (safe reload).
 */
const frontMatterSchema = z.object({
  name: z.enum(AGENT_IDS),
  codename: z.string().min(2).max(20),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  description: z.string().min(10).max(300),
  tools: z.array(z.enum(TOOL_NAMES as [ToolName, ...ToolName[]])).default([]),
  starters: z.array(z.string().min(3).max(200)).max(8).default([]),
});

export interface AgentSkill {
  id: AgentId;
  codename: string;
  version: string;
  description: string;
  tools: ToolName[];
  starters: string[];
  /** Markdown body injected into the system prompt. */
  instructions: string;
}

const MAX_BODY = 40_000;

export function parseSkill(id: AgentId, source: string): AgentSkill {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!m) throw new Error(`${id}/SKILL.md: missing YAML front matter`);
  const fm = frontMatterSchema.safeParse(parseYaml(m[1]!));
  if (!fm.success) throw new Error(`${id}/SKILL.md: ${fm.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  if (fm.data.name !== id) throw new Error(`${id}/SKILL.md: name "${fm.data.name}" does not match folder`);
  const body = m[2]!.trim();
  if (body.length < 200) throw new Error(`${id}/SKILL.md: instructions are too short`);
  if (body.length > MAX_BODY) throw new Error(`${id}/SKILL.md: instructions exceed ${MAX_BODY} characters`);
  return { id, codename: fm.data.codename, version: fm.data.version, description: fm.data.description, tools: fm.data.tools, starters: fm.data.starters, instructions: body };
}

export function skillsDirectory(): string {
  return process.env.COPPA_SKILLS_DIR ?? path.join(process.cwd(), "src", "lib", "agents", "skills");
}

const cache = new Map<AgentId, { mtimeMs: number; skill: AgentSkill }>();

/** Load (or reuse) an agent's skill. Returns null if the agent has no valid skill yet (callers fall back). */
export async function loadSkill(id: AgentId): Promise<AgentSkill | null> {
  const file = path.join(skillsDirectory(), id, "SKILL.md");
  try {
    const { mtimeMs } = await stat(file);
    const cached = cache.get(id);
    if (cached && cached.mtimeMs === mtimeMs) return cached.skill;
    const skill = parseSkill(id, await readFile(file, "utf8"));
    cache.set(id, { mtimeMs, skill });
    if (cached) log.info("skills.reloaded", { agent: id, version: skill.version });
    return skill;
  } catch (err) {
    const cached = cache.get(id);
    log.error("skills.load_failed", { agent: id, err: err instanceof Error ? err : undefined, keptVersion: cached?.skill.version ?? null });
    return cached?.skill ?? null;
  }
}

export async function loadAllSkills(): Promise<Record<AgentId, AgentSkill | null>> {
  const entries = await Promise.all(AGENT_IDS.map(async (id) => [id, await loadSkill(id)] as const));
  return Object.fromEntries(entries) as Record<AgentId, AgentSkill | null>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Skill modules: src/lib/agents/skills/<id>/modules/<name>/SKILL.md — loaded only when the request needs them.
// ---------------------------------------------------------------------------------------------------------------------
export const MODULE_CONDITIONS = ["has_project", "has_documents", "has_table4"] as const;
export type ModuleCondition = (typeof MODULE_CONDITIONS)[number];

const moduleFrontMatter = z.object({
  name: z.string().regex(/^[a-z0-9-]{3,40}$/),
  description: z.string().min(10).max(300),
  /** Lower-case phrases (English and Bahasa Melayu); any match in the recent user messages selects the module. */
  triggers: z.array(z.string().min(2).max(40)).min(1).max(60),
  /** Project conditions that must ALL hold (empty = no condition). */
  when: z.array(z.enum(MODULE_CONDITIONS)).default([]),
});

export interface SkillModule {
  name: string;
  description: string;
  triggers: string[];
  when: ModuleCondition[];
  instructions: string;
}

export function parseModule(source: string, label = "module"): SkillModule {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!m) throw new Error(`${label}: missing YAML front matter`);
  const fm = moduleFrontMatter.safeParse(parseYaml(m[1]!));
  if (!fm.success) throw new Error(`${label}: ${fm.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const body = m[2]!.trim();
  if (body.length < 200 || body.length > 20_000) throw new Error(`${label}: instructions must be 200–20 000 characters`);
  return { ...fm.data, triggers: fm.data.triggers.map((t) => t.toLowerCase()), instructions: body };
}

const moduleCache = new Map<string, { mtimeMs: number; module: SkillModule }>();

/** Load every valid module of an agent (invalid ones are logged and skipped; last good version is kept). */
export async function loadModules(id: AgentId | "shared"): Promise<SkillModule[]> {
  const dir = path.join(skillsDirectory(), id, "modules");
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const out: SkillModule[] = [];
  for (const name of names.sort()) {
    const file = path.join(dir, name, "SKILL.md");
    try {
      const { mtimeMs } = await stat(file);
      const cached = moduleCache.get(file);
      if (cached && cached.mtimeMs === mtimeMs) {
        out.push(cached.module);
        continue;
      }
      const parsed = parseModule(await readFile(file, "utf8"), `${id}/modules/${name}`);
      moduleCache.set(file, { mtimeMs, module: parsed });
      out.push(parsed);
    } catch (err) {
      const cached = moduleCache.get(file);
      if (cached) out.push(cached.module);
      if (!(err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT")) {
        log.error("skills.module_load_failed", { agent: id, module: name, err: err instanceof Error ? err : undefined });
      }
    }
  }
  return out;
}

/** Pick at most `limit` modules whose conditions hold and whose triggers appear in the recent user text. */
export function selectModules(modules: SkillModule[], userText: string, conditions: ReadonlySet<ModuleCondition>, limit = 3): SkillModule[] {
  const text = userText.toLowerCase();
  return modules
    .filter((m) => m.when.every((c) => conditions.has(c)))
    .map((m) => ({ m, hits: m.triggers.filter((t) => text.includes(t)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.m.name.localeCompare(b.m.name))
    .slice(0, limit)
    .map((x) => x.m);
}
