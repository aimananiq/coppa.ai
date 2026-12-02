# Document generation (PDF / DOCX / XLSX)

## Architecture
`src/lib/document-generation/`
| File | Role |
|---|---|
| `schema.ts` | `documentRequestSchema` (format, title, subtitle, documentType, language en/ms/bilingual, orientation, table of contents, blocks); limits: 600 blocks, 4,000 chars per text, 400 rows × 20 columns per table, 150,000 chars per document |
| `markdown.ts` | Markdown (GFM) → blocks, used to export any chat answer without another model call; keeps `**bold**` |
| `pdf.ts` | pdfmake renderer: A4 portrait/landscape, cover page (institution, title, type, language, agent, requester, date, status), optional contents page, running header, footer “Page x of y”, DRAFT watermark, tables with repeated header rows and content-proportional column widths, `[TO VERIFY …]` highlighted, emoji stripped, long words broken |
| `validate.ts` | Content checks (row/header mismatch, empty lists) and file checks: signature (`%PDF-`, OOXML zip), size, PDF page count and extractable title text (unpdf) |
| `service.server.ts` | Render → validate → upload to private bucket `generated` (`<institution>/<user>/<id>.<ext>`) → `generated_files` row → audit `file.generated` |
| DOCX / XLSX | existing `src/lib/export/docx.ts` / `xlsx.ts` from the same blocks |

pdfmake runs with URL access disabled and local file access limited to its bundled Roboto fonts (Latin incl. Malay).
Chinese/Tamil scripts would need an added font (not yet configured).

## Entry points
- Agent tool `generate_document` (chat): file card appears only after the tool returns success.
- `POST /api/files/export` `{format, content(Markdown ≤ 60k), title?, agentId?, conversationId?, orientation?}` — the
  PDF / Word / Excel buttons under every finished answer (rate limit `fileExport` 30 / 10 min).
- `GET /api/files/{id}` (download) · `?inline=1` (PDF preview) — RLS: creator only, while a member; `no-store`,
  `nosniff`, ASCII-safe `Content-Disposition`.
- Library: `/workspace/files` (preview, download, rename, delete; link back to the conversation).

## Storage & privacy
Rows and objects are private to the creator (RLS on `generated_files` and on the bucket path). Only `title` is
updatable. Account deletion erases the objects (ADR-021). Generated files are always labelled “Draft for academic
review”.

## Verified
Unit: real multi-page PDFs (landscape, Malay labels, 80-row table across pages, contents page), text extraction,
invalid inputs, DOCX zip, worst-case layout < 10 s. E2E: agent generates a Table 4 PDF through the tool loop
(Anthropic and OpenAI-compatible paths), download returns `application/pdf` beginning `%PDF-`, inline preview,
export to PDF/DOCX from an answer, rename, delete, other tenant gets 404. Pages were also rendered to images and
inspected for clipping (cover, tables).
