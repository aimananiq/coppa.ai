# Document intelligence (project documents)

## Pipeline
1. **Upload** `POST /api/projects/{id}/documents` (multipart, one file per request; rate limit `projectUpload`): size ≤ 15 MB;
   type from content (magic bytes + extension; browser MIME ignored); OOXML zip uncompressed-size guard (≤ 100 MB, no
   ZIP64); duplicate hash rejected; stored at `project-docs/<institution>/<user>/<id>.<ext>` (ids only); row registered
   `queued`; job enqueued (BullMQ `coppa-project-docs`).
2. **Process** (`src/worker/project-documents.ts`): service-role worker re-checks institution and path, downloads, extracts
   in a worker thread (768 MB heap cap, 120 s timeout) via `src/lib/projects/extract.ts`, classifies, stores the JSON
   (≤ 5.5 MB; larger → failed with a clear message), sets `ready` / `limited` / `failed`.
3. **Read**: agents call `read_project_document` (outline → slices); content is returned labelled
   “UNTRUSTED DOCUMENT CONTENT”.

## Stored structure (`project_documents.extracted`)
- docx: `blocks[]` of heading (level) / paragraph / list item (level, ordered) / table (rows × cells).
- xlsx: `sheets[]` with `rows[][]` (row *i* = spreadsheet row *i+1*, columns A…), `formulas[]` (ref, formula, cached result),
  `merges[]`, `hidden`, `protected`, dimensions, `truncated`.
- pdf: `pages[]` text, `scanned` flag. text: string.
Limits are in `LIMITS` (extract.ts) and always surfaced as `limited` + detail, never silently.

## Honest limitations
No OCR (scanned PDFs → limited), no PDF table reconstruction, no legacy .doc/.xls conversion, no embedded-image reading,
no malware scanning; unsupported cases are reported to the user and the agent is told not to claim it read them.

## Classification
`src/lib/projects/classify.ts`: keyword scores (filename ×5, content ×1, capped), 20 categories incl. Table 4, JSU,
CQI. Confidence shown; users can change the category (stored as `category_source = user`). Uploads are `unverified`.
