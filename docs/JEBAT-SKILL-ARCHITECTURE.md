# JEBAT skill architecture

- Core skill: `src/lib/agents/skills/jebat/SKILL.md` (v1.1.0): identity, onboarding, autonomy rules, capability limits,
  tool policy, workflows, acceptance scenarios.
- Modules: `src/lib/agents/skills/jebat/modules/<name>/SKILL.md` with front matter `name, description, triggers[]
  (EN + BM phrases), when[] (has_documents | has_table4)`.
  Built: `document-intelligence`, `table4-development`, `academic-quality-assurance`.
  Modules for textbook, lesson plan, course outline, teaching notes, JSU, CLO–PLO analysis, assessment plan, teaching
  activities and CQI are intentionally **not** written until their engines exist (a skill that describes a capability
  that does not exist would make the agent promise it).
- Selection (`selectModules`): modules whose conditions hold and whose triggers appear in the last two user messages,
  best match first, at most 3. Loaded and cached by mtime (`loadModules`); invalid modules are logged and skipped.
- The runtime prompt = shared charter + core skill + selected modules + tool policy + active ruleset + institution
  context + project state. Verified in `tests/e2e/jebat-project.spec.ts` (modules present/absent in the real request).
