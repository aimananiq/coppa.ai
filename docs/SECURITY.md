# Security — COPPA.ai

## Threat model (summary)
| Threat | Mitigation | Evidence |
|---|---|---|
| Cross-tenant data access (IDOR) | RLS on every tenant table; queries also filter by active `institution_id`; ids validated as UUIDs | pgTAP: cross-tenant read/insert denied |
| Privilege escalation via membership | Membership writes limited to owner/admin; admins cannot grant `owner`; institution creation only via definer RPC | pgTAP: self-join denied |
| Service-role key misuse | `createServiceClient()` only in worker; worker re-validates payload & tenant | Code review rule (CLAUDE.md) |
| Session theft / fixation | Supabase httpOnly cookies, refreshed in proxy; `getUser()` verifies JWT server-side | — |
| Open redirect | `next` params accepted only as same-origin relative paths | `safeNext()` in auth actions, callback |
| CSRF | Server actions have built-in origin checks; route handlers use JSON bodies + SameSite=Lax cookies | Hardening item H-3 |
| Prompt injection / data exfiltration via AI | Agents have no tools in Phase 0; context limited to user's own conversation + institution name; charter forbids fabrication | Re-assess when tools/RAG land (Phase 2–3) |
| Fabricated academic requirements | Rulesets with citations + status; `[TO VERIFY]` policy | Unit tests on ruleset/validators |
| Secret leakage | Env via Zod; `.env*` git-ignored except `.env.example`; no keys in code | `git grep` check in review |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` | next.config.ts |
| Tampering with history | `document_versions` & `audit_logs` have no update/delete policies | pgTAP (audit hidden from viewers) |

## Roles & permissions
See `src/lib/rbac/roles.ts` (application) and DATABASE.md § RLS (database). They must stay in sync.

## Data protection
- Conversations are private per user (not visible to admins in-app). Audit logs record metadata, not message
  content.
- AI provider receives: system prompt (charter, agent role, ruleset summary, institution name, user role) and the
  conversation's last 30 turns. Document content is not sent in Phase 0.
- Data residency, DPA with AI provider, and retention policy: **open item** (PRODUCT-REQUIREMENTS Q4).

## Hardening backlog
- H-1 Rate limiting for chat and auth endpoints (Redis token bucket).
- H-2 Content-Security-Policy with nonces.
- H-3 Explicit Origin check on state-changing route handlers.
- H-4 Storage policy: guard non-UUID first path segments (currently a cast error rather than a clean deny).
- H-5 Dependency scanning in CI (`pnpm audit --prod`), Dependabot.
- H-6 MFA (Supabase TOTP) for owner/admin roles.
- H-7 Upgrade Supabase CLI (v2.122 installed; v3.4 available).

## Review log
| Date | Scope | Findings | Status |
|---|---|---|---|
| 2026-12-01 | Phase 0 foundation (self-review) | H-1…H-7 above | Open, scheduled |
