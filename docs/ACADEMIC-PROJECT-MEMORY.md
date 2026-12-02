# Academic project memory

`academic_projects.context` (JSON, validated by `academicContextSchema` in `src/lib/projects/context.ts`, ≤ 400 KB) is the
source of truth for agents: institution/faculty/department, programme (name, code, MQF level), course (name, code,
credits, semester, delivery mode), synopsis, objectives, CLOs (code, statement, Bloom, PLO mapping), PLOs, topics,
teaching methods, assessments (weight, CLOs), SLT activities, references, preferences, decisions, notes and `sources`
(where each field came from).

- **Writes:** `save_project_context` (merge: objects one level deep, arrays replace, `decisions` append) with optimistic
  concurrency (`context_version`), an append-only row in `academic_project_context_versions`, and an audit entry.
- **Reads:** `get_project_overview`; a compact summary and the document list are injected into JEBAT's prompt each turn
  (`state.server.ts`) and shown in the Project panel (“Project memory · vN”).
- **Isolation:** private to the creator (RLS); a conversation stays bound to the project it started in.
- **Originals:** uploaded documents are never modified; improvements are separate proposed versions.
Not yet: browsing/restoring old context versions in the UI, downstream-document staleness tracking.
