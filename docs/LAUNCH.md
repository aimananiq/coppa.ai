# Launch checklist — Coursefile.ai

Coursefile.ai runs end to end on localhost, including the production container images. Going live needs the
decisions below. **Nothing is deployed until a human approves** (CLAUDE.md rule 13).

## 1. Decisions only the owner can make
| # | Decision | Why it matters | What is ready |
|---|---|---|---|
| D1 | **Hosting provider for web + worker** (e.g. Vercel + a container host, Fly.io, Railway, AWS/GCP, Coolify) | The worker is long-running, so it needs a container host | Dockerfile targets `web`/`worker`, health checks, standalone output, `SUPABASE_INTERNAL_URL` for private networking |
| D2 | **Region / data residency** for Supabase, Redis and AI (PRD Q4; PDPA) | Student/staff data and institutional records | All services are configurable by env; region is chosen when the projects are created |
| D3 | **Supabase plan and project** (PITR backups, compute size) | Backups, connection limits | Migrations (13 files) apply cleanly; `pnpm db:backup` for local dumps |
| D4 | **SMTP provider** (e.g. AWS SES, Postmark, Resend SMTP, Mailgun) and sending domain (SPF/DKIM/DMARC) | Invitations, security alerts, review notices; Supabase Auth emails | Mailer uses standard SMTP (`SMTP_*`, `MAIL_FROM`); tested end to end with Mailpit |
| D5 | **AI billing and providers**: institutions bring their own keys (Anthropic, OpenAI, Gemini, OpenRouter, Mistral, Groq, DeepSeek, xAI) or you provide an Anthropic key (`COPPA_ALLOW_ENV_AI_KEY`, `COPPA_ENV_MODELS`); which providers are acceptable under PDPA/DPAs; spend limits | Who pays and where course data goes | Encrypted per-provider keys, live model catalogues, one grouped model picker, owner restriction, rate limits, token usage per message |
| D6 | **Embedding provider** (optional, ADR-007/012) | Semantic search over the knowledge base | FTS retrieval works today; `vector(1024)` column ready |
| D7 | **Monitoring / error tracking** (e.g. Sentry, Grafana, Datadog, Better Stack) | Alerting, tracing | JSON logs on stdout, deep health check `/api/health?deep=1` with `HEALTH_CHECK_TOKEN` |
| D8 | **Billing model** (per institution / per seat / free pilot) and payment provider | Commercial launch | Not started (intentionally — depends on the model) |
| D9 | **Legal**: privacy notice, terms, PDPA consent wording, data-processing agreements with institutions | Required before onboarding real users | Data export + account deletion implemented; audit log |
| D10 | **SME sign-off**: GSU definition, Table 4 field list, regulator parameters, Malay copy review | Academic correctness (rule 7) | Rulesets/templates workflow with citations and QA verification |

## 2. Technical go-live steps (after D1–D5)
1. Create the Supabase project in the chosen region. Enable email confirmations and TOTP MFA; configure custom SMTP
   for Auth emails; set Site URL and redirect `https://<host>/auth/callback`; set Auth rate limits (H-11).
2. `supabase link` → `supabase db push` (**human approval**). Do not run `pnpm db:seed` in production (it refuses anyway).
3. Provision managed Redis (TLS) and set: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `NEXT_PUBLIC_APP_URL` (https), `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `REDIS_URL`, `SMTP_*`, `MAIL_FROM`,
   `HEALTH_CHECK_TOKEN`, `TRUSTED_PROXY_HOPS` (per proxy topology), `LOG_LEVEL`, and a NEW random
   `COPPA_ENCRYPTION_KEY` (store it in the secret manager; back it up — losing it means re-entering AI keys).
4. Build and deploy `web` and `worker` images; probe `GET /api/health?deep=1` with the token.
5. Smoke test on the real domain: sign up → onboard → invite (email arrives) → document → review emails → export →
   2FA enrol + challenge → knowledge upload processed → attainment import.
6. Run the full test suite in CI against a staging project; run an authenticated load test.
7. Owners enable "Require 2FA for owners and admins"; each owner enrols two authenticators.

## 3. Known gaps to accept or close before launch
- No live AI validation yet (needs D5) — run the routing eval and an integrity eval with real model output.
- Authenticated-page load test not done.
- 2FA has no self-service recovery codes (admin-assisted reset exists).
- Malay UI covers the app shell only; Table 4 template blocked on SME input.
- Malware scanning of uploads not implemented (SECURITY H-9); extraction runs in a memory-limited thread (H-8).
