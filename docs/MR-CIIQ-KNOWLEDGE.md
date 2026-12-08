# MR-CIIQ knowledge foundation

## Source
MQA, *Guidelines to Good Practices: Monitoring, Reviewing and Continually Improving Institutional Quality*, July 2014.
File `MR CIIQ BI.pdf`, 68 PDF pages, SHA-256 `ab8182ae5b47351233cde374f400242d4392a0e140aa26bf3290ef1025fdd5f0`.
Main body: PDF page = printed page + 6. The PDF is **not** committed (third-party publication, 12.5 MB); the owner keeps it.

## How it was studied
All 68 pages were read from extracted text; the eight figure pages (PDF 11, 19, 22, 24, 26, 30, 31, 53) were also
rendered and checked visually. Tables were read from extracted text, not rendered.

## Source mapping
| Document part | Printed pages | Record ids (`mrciiq.`) |
|---|---|---|
| 1.0–1.2 Introduction | 1–4 | `qa.*` |
| 2.1–2.2.1 CQI cycle, Table 1 | 5–14 | `cqi.*`, `inst.table1` |
| 2.2.2 IQA unit and system review | 14–17 | `inst.*` |
| 2.2.3 Benchmarking | 17–18 | `benchmark.*` |
| 2.3 Departmental CQI, Table 3 | 19–23 | `dept.*` |
| 3.1 PMR overview, Table 4 | 24–30 | `pmr.*` |
| 3.2 Module monitoring, Table 5 | 31–34 | `module.*` |
| 3.3 Programme monitoring | 35–37 | `programme.monitoring.*` |
| 3.4 Periodic review, Tables 6–7, Figure 8 | 37–51 | `review.*` |
| Table 8 criteria | 43–46 | `criteria.area1`–`area9` |
| Glossary (22 terms) | 59–62 | `term.*` |

Not turned into records: foreword, abbreviations, conclusion, bibliography, panel list, and the Appendix 2 flow charts
(they restate Table 1).

## Things to know before relying on it
- It is non-prescriptive and cites COPPA 2008 / COPIA 2009, noting COPPA was then under review (p. 4).
- Module monitoring frequency: Table 4 says twice per semester (p. 27); §3.2 says often a one-semester cycle (p. 31).
- Review interval: Table 4 says at least every five years (p. 27); §3.4.1 says three to five for self-accrediting
  providers (p. 39).
- §2.2 points to the CQI flow chart as Appendix 1 (p. 7); it is Appendix 2 (Appendix 1 lists panel members).
- Its "Table 4" is not the course-information Table 4.
- It does not specify Table 4 fields, JSU, SLT calculation, assessment weightage or textbook requirements.

## How agents use it
- Records: `src/lib/academic-intelligence/sources/mr-ciiq-2014.ts` (paraphrases, never quotations).
- Retrieval: `search.ts`, deterministic keyword scoring with some Bahasa Melayu cues; tool `search_mqa_guidance`.
- Shared skills: `src/lib/agents/skills/shared/modules/`, at most two per request, chosen by trigger words.
- Add another guideline by adding a `KnowledgeSource` to `KNOWLEDGE_SOURCES`.

## Limitations
- No embeddings or semantic search (blocker B-3); paraphrased questions without matching words can miss.
- Original passages are not retrievable. The institution knowledge base accepts files up to 10 MB, below this PDF.
- Paraphrases have not been checked by an academic QA expert.
- Models without tool support get the principles and modules but cannot retrieve or cite records.
- No behaviour has been observed with a live AI model.
