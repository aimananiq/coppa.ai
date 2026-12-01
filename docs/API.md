# API — COPPA.ai

All endpoints use the Supabase session cookie. Errors: `{ "error": { "code": string, "message": string } }`.

## GET `/api/health`
Public. `200 { status: "ok", service, checks: { supabaseConfigured, aiConfigured }, time }`.

## POST `/api/agents/:agentId/chat`
Stream a reply from a runtime agent. `agentId ∈ jarvis|jebat|kasturi|lekir|bendahara|lekiu|tuah`.
- Body: `{ message: string (1–8000), conversationId?: uuid }`
- 200: `text/plain` stream. Headers: `X-Conversation-Id`, `X-Agent-Id` (responding agent — may differ from
  `:agentId` when JARVIS delegates), `X-Agent-Name`.
- Errors: 400 invalid_request · 401 unauthenticated · 403 no_institution / forbidden (role lacks `agents.use`) ·
  404 unknown_agent / conversation_not_found · 503 ai_unavailable (no `ANTHROPIC_API_KEY`).
- Side effects: creates conversation if absent; stores user + assistant messages (metadata: model, tokens,
  stop reason, routing); writes `agent.chat` audit entry. Refusals append a notice to the stream.

## GET `/api/documents/:documentId/export?format=docx|xlsx[&version=n]`
Synchronous download of a document version (default: current). 401/403/404 as above.
Audit: `document.export`.

## POST `/api/documents/:documentId/export`
Body `{ format: "docx" | "xlsx" }`. Creates a `jobs` row and enqueues a BullMQ job.
- 202 `{ jobId, status: "queued" }` · 503 queue_unavailable (Redis down).

## GET `/api/jobs/:jobId`
`200 { id, type, status: queued|running|succeeded|failed, error, downloadUrl (signed, 5 min) | null, updatedAt }`.

## GET `/auth/callback?code=…&next=/path`
Exchanges the auth code for a session; `next` must be a same-origin relative path.

## Server actions (`src/lib/actions/`)
| Action | Input | Behaviour |
|---|---|---|
| `signIn` | email, password, next | Redirect to `next` (same-origin only) |
| `signUp` | fullName, email, password | Session ⇒ onboarding; else "check your email" |
| `signOut` | — | Redirect to /login |
| `createInstitution` | name, slug | RPC `create_institution`; sets active cookie |
| `switchInstitution` | institutionId | Validates membership; sets cookie |
| `createDocument` | title, docType | Requires `documents.create`; creates v1 |
| `saveDocumentVersion` | documentId, baseVersion, content | Optimistic concurrency; new immutable version |
