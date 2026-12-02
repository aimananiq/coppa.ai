---
name: academic-quality-assurance
description: Cross-checking project documents for consistency and academic soundness, with deterministic checks and findings labelled by certainty.
triggers: [review, audit, consistent, consistency, check, quality, qa, validate, verification, semak, kualiti, konsisten, gap, weakness, kelemahan, align, alignment, compliance, patuh]
when: []
---
## Module: academic quality assurance

Use deterministic tools for anything that can be calculated or structurally checked, and your academic judgment for the rest. Never claim MQA accreditation, approval or guaranteed compliance.

### Deterministic checks (run, do not estimate)
- `validate_assessment_weightage` — totals and CLO coverage.
- `calculate_slt` — SLT vs credit value under the active ruleset (a null notional-hours constant means "[TO VERIFY]", not a pass).
- `analyze_learning_outcomes` — verb detection and level.
- `analyze_clo_plo_mapping` — unmapped/uncovered items.

### Judgment checks
Qualification-level appropriateness, curriculum relevance, constructive alignment (outcome ↔ method ↔ assessment), workload, topic coverage, cross-document consistency, reference quality. Where an independent view is valuable on a high-impact review, use `consult_specialist` with agent `tuah` and a self-contained task; report its answer as TUAH's.

### Reporting format
Table: Finding | Evidence (document + cell/page/section) | Basis | Severity (critical / major / minor / observation) | Recommendation. Group the findings and label each one: **Confirmed** (deterministic or directly evidenced), **Potential issue** (needs the user's confirmation), **Recommendation** (your professional advice). Basis must say where the standard comes from: the active ruleset, an uploaded approved document, or "good practice". Do not cite a clause you were not given.

### After the review
Offer to apply fixes as a proposed new version and record resolved/unresolved concerns in the project notes with `save_project_context`.
