# Textbook generation (Textbook Studio)

Status 2026-12-02: built and tested against a mock AI (fault injection); not yet validated with real providers.

## What exists
- **Studio** `/workspace/projects/{id}/textbook` (link in the JEBAT Project panel): create a textbook (title, depth, level, language,
  model), see the blueprint's table of contents, per-chapter and per-section status, real progress (counts from persisted rows),
  Generate all / Resume / Pause / Cancel, generate or regenerate one chapter, preview, edit a section, regenerate a section with
  an instruction, download a chapter or the whole book as PDF/DOCX. Switch between several textbooks of a project.
- **Chat** (JEBAT tools): `start_textbook`, `textbook_status`, `generate_textbook`, `control_textbook`,
  `regenerate_textbook_part`, `export_textbook` — so “generate Chapter 6 now”, “improve Chapter 4”, “convert Chapter 2 to PDF” work
  in natural language. The chat never writes chapters itself.
- **Pipeline** (src/lib/generation): plan → chapter → section; every step is a persisted checkpoint.

## Planning
The blueprint (title, audience, level, style, chapters with objectives/CLOs/scope/sections, glossary seeds) is generated from the
project's saved academic context (course, CLOs, PLOs, topics) — never from chat history. It requires course information; otherwise
planning fails with “analyze the Table 4 first”. The structure is validated (Zod), cleaned (control characters flattened) and
stored as rows. Scope comes from approved course content; extras must be labelled “Supplementary”.

## Section generation
One section per request (target ≈350/700/1,100 words for concise/standard/in-depth). Required components depend on position:
opening section → introduction + chapter objectives + CLO alignment; body → explanations, examples, activity, (case study when the
blueprint asks); closing → summary, key terms, review and critical-thinking questions, types of sources to consult.
Integrity rules in the system prompt: original explanations, no invented authors/titles/years/DOIs/statistics, `[TO VERIFY]` for
unsupported facts, no copying of copyrighted text. The compiled book states that the reference list must be completed by the
lecturer (the engine never fabricates citations).

## Control, budgets, concurrency
`control` (run/pause/cancel) is requested by the user and checked **between sections**. Budgets: attempts per section (default 3),
continuations per section (3), per-book token budget (default 600k; reaching it stops as *partial*). One run per textbook via a
database lease (10 min, renewed per section); a crashed worker's lease expires and the next run resumes. A BullMQ job makes a single
attempt (the engine owns retries); an unexpected job crash marks the book *partial* so it is never stuck “generating”.

## Compilation
`compileBook` includes only chapters whose sections are all completed, adds About / CLO overview / Glossary (terms with
definitions) / Sources note, lists chapters not included, and `verifyCompilation` checks every included chapter appears exactly once
and in order. Partial books are labelled **INCOMPLETE EDITION: n of m chapters** (cover subtitle, footer status) and a single chapter
is labelled “single chapter”. Only a book with every planned chapter complete is described as complete.

## Limits / not built
Per-chapter parallelism (sequential by design, for continuity); knowledge-base/source grounding inside sections (no verified
reference registry yet); images/diagrams; ZIP package; institution logo; editing chapter summaries after a section edit (summaries
are regenerated when the chapter is regenerated); real-provider validation; institution-level spend caps.
