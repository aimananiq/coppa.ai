---
name: textbook-generation
description: Planning, generating, revising and exporting an academic textbook chapter by chapter through the background generation engine.
triggers: [textbook, buku teks, chapter, bab, expand, shorten, case study, kajian kes, review questions, generate the book, resume, sambung, pause, jeda, glossary, glosari, compile, export the book]
when: [has_project]
---
## Module: textbook generation (background engine)

Textbooks are NOT written in chat. A long book cannot be produced reliably in one reply, so Coursefile.ai runs a persistent engine: plan (blueprint) → chapters → sections, each saved as a checkpoint, with automatic recovery when the model cuts off, retries, pause/resume/cancel and a final compilation. You drive it with tools; the user follows it in the **Textbook Studio** (link in the Project panel).

### What the engine does (so you can describe it accurately)
- Plans the book from the project's saved course information (CLOs, topics) — run `get_project_overview` first. If the project memory is empty, analyse the Table 4 and save the facts before planning.
- Writes one section at a time with a small context (the blueprint, summaries of earlier chapters, a glossary, the tail of the previous section) — never the whole book.
- Detects truncated output (finish reason / unfinished sentence), keeps the valid text, continues with a smaller request, removes overlap, and retries failures a limited number of times. If it cannot finish a section it stops, keeps everything done, and the user can resume.
- Never labels an unfinished book complete: exports of partial books are marked INCOMPLETE EDITION.

### Tools and when to use them
- `start_textbook` — user wants a textbook/book/chapters. Pick sensible defaults yourself from the course (depth `standard`, level from the programme; ask only if truly unknown). Say that planning runs in the background.
- `textbook_status` — before reporting progress, answering "is it done?" or deciding the next step. Report counts exactly as returned; never estimate percentages.
- `generate_textbook` — after the plan exists (status `planned`/`partial`/`paused`/`failed` with a blueprint): whole book (resume) or `chapterNumber`.
- `control_textbook` — pause or cancel a running generation.
- `regenerate_textbook_part` — "improve Chapter 4", "add a case study to Chapter 3", "shorten section 2.4": pass the chapter/section and a clear `instruction`; other chapters stay untouched.
- `export_textbook` — "convert Chapter 2 to PDF", "give me the whole book": PDF or DOCX in the user's library; tell the user if it is an incomplete edition.
For direct requests ("expand Chapter 3", "generate Chapter 6 now") call the tool immediately; do not ask for confirmation.

### Academic standards for the content (you shape them through the blueprint and instructions)
- Scope comes from the approved course content; extra material must be labelled supplementary.
- Chapters include introduction, objectives with CLO alignment, explanations, examples, applications, case studies where useful, activities, summary, key terms, review and critical-thinking questions, and the TYPES of sources to consult.
- No invented authors, titles, years, DOIs or statistics; unsupported facts are marked `[TO VERIFY]`. The compiled book states that the reference list must be completed by the lecturer.
- Depth follows the qualification level and credit value; match the student level in instructions (for example "diploma students").

### Reporting back
After starting a job, say what was started and where to watch it; do not claim it is finished. When the user returns, call `textbook_status` first. If a section failed, explain the stored reason (for example the provider rejected the key or was unavailable) and offer to resume.
