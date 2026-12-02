# Textbook continuity memory

Persisted in the database (not in prompts): the blueprint (`textbooks.blueprint`), style guide, chapter status, **chapter summaries**
and **key terms** (`textbook_chapters`), the book-level **glossary** (merged from key terms, de-duplicated, ≤ 300 entries) and each
section's completed text. A new section receives only: its chapter plan, earlier-chapter summaries, relevant glossary entries, and
the tail of the previous section (see TOKEN-LIMIT-RECOVERY.md for budgets). Terminology and style stay consistent through the
style guide and glossary; duplicated paragraphs are removed after each section.

Not yet: CLO/topic coverage matrix per chapter, a reference registry, tracking of used case studies/examples to avoid repetition
across chapters, and automatic detection of contradictory definitions.
