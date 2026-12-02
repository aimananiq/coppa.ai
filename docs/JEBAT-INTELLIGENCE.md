# JEBAT — Lead Academic Intelligence Agent

Status of the JEBAT enhancement brief (2026-12-02). ✅ built and tested · 🟡 partial · ⬜ not built. Nothing is
claimed without test evidence (JEBAT-TEST-REPORT.md). JEBAT is instructed (SKILL.md §0) to be equally honest.

## Identity and behaviour ✅
Lead Academic Intelligence Agent; critical, decisive, labels statements (verified / approved institutional /
recommendation / assumption / unresolved), does not claim to be an MQA auditor, does not claim accreditation or
compliance. Welcome flow (EN + BM) is shown deterministically in the UI and instructed in the skill; once a Table 4 is
processed JEBAT must not ask for it again (the project state block says so every turn).

## Built (Stage 1)
| Capability | Status | Notes |
|---|---|---|
| Academic projects (private, per user) with project selector and creation | ✅ | `/workspace/agents/jebat?p=<id>` |
| Upload in the JEBAT workspace: .docx .xlsx .pdf .txt .md, drag-and-drop, multiple files, per-file progress, ≤ 15 MB, ≤ 40 per project | ✅ | duplicates rejected by hash; content-based type check |
| Background processing (BullMQ worker, isolated thread), real status queued → reading → ready/limited/failed, polling only while busy | ✅ | reprocess for failed/limited/stuck files |
| Word: headings, paragraphs, lists, tables | ✅ | |
| Excel: worksheets, cell grid with references, formulas + cached results, merged ranges, hidden/protected flags | ✅ | caps: 40 sheets, 1,500 rows × 60 cols (flagged as truncated) |
| PDF: text per page; scanned PDFs flagged “limited” (no OCR) | 🟡 | tables inside PDFs are not reconstructed |
| Legacy .doc/.xls | ⬜ | rejected with instructions to save as .docx/.xlsx |
| Document classification (20 categories, deterministic) with manual override; approval status defaults to “unverified” | ✅ | first recognised Table 4 becomes canonical |
| Document preview (outline + first part), remove, replace-as-new-version (API), reprocess | ✅ | replacement UI button not yet in the panel |
| Project memory: structured context (course, programme, CLOs, PLOs, topics, assessments, SLT, references, decisions, notes, sources), versioned history, summary in UI | ✅ | agents write through `save_project_context` |
| Tools: get_project_overview, list_project_documents, read_project_document (outline then slices), save_project_context | ✅ | |
| Multi-document reading and conflict handling | 🟡 | instructed in the skill module; quality depends on the model — needs the evaluation run |
| Dynamic skill modules (document-intelligence, table4-development, academic-quality-assurance) selected per request | ✅ | only relevant modules enter the prompt |
| Table 4 analysis (CLOs, PLO mapping, SLT, assessment, topics) with deterministic tools; proposed improved Table 4 + change summary exported via `generate_document` | 🟡 | semantic quality unverified without a real model; original file never modified |
| Quick actions after a Table 4 is processed: Analyze, Improve, Check consistency | ✅ | the other seven buttons are intentionally absent until built |

## Built (Stage 2 — generation engine and Textbook Studio, 2026-12-02)
| Capability | Status | Notes |
|---|---|---|
| Persistent generation engine (textbook → chapter → section rows, checkpoints, run lease, retries, pause/resume/cancel, token budget, crash recovery) | ✅ | docs/LONG-FORM-GENERATION.md; unit-tested with a fake provider, e2e with fault injection |
| Truncation / failure recovery: continue from the saved text, de-duplicate overlap, bounded retries, no restart of finished work | ✅ | docs/TOKEN-LIMIT-RECOVERY.md |
| Textbook blueprint from the project memory; section-level generation with controlled context (summaries, glossary, previous tail) | ✅ | docs/TEXTBOOK-GENERATION.md, TEXTBOOK-CONTINUITY-MEMORY.md |
| Textbook Studio UI (TOC, real progress, controls, preview, edit, regenerate chapter/section, per-chapter and whole-book PDF/DOCX) | ✅ | partial books labelled INCOMPLETE EDITION; compile verifies chapter order |
| Natural-language control from chat (start, status, generate chapter N, pause, regenerate part, export) | ✅ | JEBAT tools + `textbook-generation` skill module |
| Worker can use institution AI keys and shared AI/document modules | ✅ | `--conditions=react-server`; e2e worker with isolated queue prefix |

## Not built yet (Stage 3+)
| Capability | Status |
|---|---|
| Template-preserving Table 4 writer (XLSX formulas/formatting/merged cells rewritten in the original workbook) | ⬜ |
| Textbook extras: ZIP package of chapters, institution logo, glossary/reference registry grounded in verified sources, coverage matrix, per-model context-window discovery | ⬜ |
| Dedicated generators with schemas/validators/versioning: lesson plan, course outline, teaching notes, JSU, CLO–PLO analysis, assessment plan, teaching activities, CQI (modes A/B) | ⬜ (JEBAT can still draft them as replies/exports, without dedicated workflows) |
| Coursefile workflow engine (dependency-aware, parallel/sequential stages), generation job states and budgets | ⬜ |
| Document version comparison/restore, dependency tracking (“Table 4 changed → mark JSU stale”) | ⬜ |
| OCR / vision pipeline for scans; legacy format conversion; malware scanning | ⬜ (infrastructure needed) |
| Evaluation dataset against real models | ⬜ |

## Design notes (implemented for textbooks in Stage 2; reuse for the other generators)
Persistent `generation_jobs` + `generation_tasks` tables (document → chapter → section), BullMQ tasks that are idempotent
by task id, checkpoints stored per section, a completeness validator (finish reason + required headings), a
continuation prompt that regenerates only the unfinished section with a smaller budget, chapter summaries and a term
registry as the only cross-chapter context, and a compiler that refuses to label a partial book “complete”. The AI
gateway must first expose finish reasons and context/output limits per model (currently `stopReason` is captured but not
yet enforced as a completeness gate).
