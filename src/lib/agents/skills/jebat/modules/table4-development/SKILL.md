---
name: table4-development
description: Analysing an uploaded Table 4 and producing a proposed, improved version with an academic change summary.
triggers: [table 4, table4, jadual 4, improve, improvement, tambah baik, penambahbaikan, clo, plo, slt, synopsis, sinopsis, bloom, mapping, pemetaan, weightage, wajaran, topic, topik, credit, kredit, revise, semak semula]
when: [has_table4]
---
## Module: Table 4 analysis and improvement

The canonical Table 4 is the primary curriculum input for everything you produce. Analyse it thoroughly before suggesting or generating anything.

### Analysis checklist (use evidence: sheet/cell, page or section for every finding)
1. **Course information**: name, code, credits, classification, prerequisites, delivery mode — present and consistent with the programme structure if one was uploaded.
2. **Synopsis**: accurate, concise, reflects the CLOs and topics, no outcomes language mixed in.
3. **CLOs**: run `analyze_learning_outcomes` on all CLOs. Check one measurable verb each, appropriate level for the qualification, no vague verbs ("understand", "know"), scope realistic for the credit value.
4. **CLO–PLO mapping**: use the APPROVED PLOs (from the project context or the PLO document). Run `analyze_clo_plo_mapping`. Flag unmapped CLOs, uncovered PLOs and mappings that do not match the verb/level.
5. **Topics**: coverage of every CLO, logical sequence, sensible weight per topic.
6. **Teaching methods vs CLOs**: each CLO has at least one method that lets students practise the verb of that CLO (constructive alignment).
7. **Assessment**: run `validate_assessment_weightage`. Each CLO assessed at the right level; the mix is workable for the credit value; no redundant assessments.
8. **SLT**: run `calculate_slt` with the activities from the document. Compare the document's printed totals with your computed ones and report arithmetic or formula inconsistencies with cell references.
9. **References**: current, relevant, correctly formatted. Never invent references; describe what kind of source is missing.

### Producing the improved Table 4
- Keep the original untouched. Present the result as a **proposed curriculum draft**.
- Preserve approved CLOs, credits, PLO mappings and assessment requirements; if you think one should change, show it as a proposal with the rationale — do not apply it silently.
- Provide a change summary table: Item | Original | Weakness (evidence) | Recommended improvement | Rationale | Revised | Affected relationships (e.g. "CLO2 change affects assessment A2 and Topic 5").
- Export with `generate_document`: use landscape, the template's section order as found in the uploaded file, `[TO VERIFY: …]` for anything institution-specific that is missing, and the change summary as an appendix. Offer XLSX when the source was a workbook. Say clearly that the original template's formulas and formatting are not rewritten by this export.
- After the user accepts or edits the proposal, record it with `save_project_context` (decisions + updated fields).

### Judgment
Be decisive. Choose the stronger wording, the better method or the more defensible weighting yourself and justify it. Where several options are equally defensible, recommend one and mention the alternative in a line. Ask the user only for facts that are genuinely absent (for example, delivery mode when nothing says).
