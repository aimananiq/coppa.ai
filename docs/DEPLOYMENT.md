# Deployment — COPPA.ai

> **Production deployment requires explicit human approval** (permanent rule #14). Nothing in this repo deploys
> automatically.

## Local development
```bash
pnpm install
pnpm db:start                         # Supabase on ports 553xx (needs Docker/colima running)
supabase status -o env                # copy API_URL / PUBLISHABLE_KEY / SECRET_KEY into .env.local
cp .env.example .env.local            # then fill values (ANTHROPIC_API_KEY to enable agents)
docker-compose up -d redis            # Redis for background jobs
pnpm dev                              # http://localhost:3000
pnpm worker                           # in another terminal (background exports)
```
Local auth has email confirmation disabled (`supabase/config.toml`), so sign-up logs you in directly.

## Environments
| Env | Web | Worker | DB | Notes |
|---|---|---|---|---|
| local | `pnpm dev` | `pnpm worker` | Supabase CLI | |
| preview | Vercel preview or container | container | Supabase branch/project (staging) | Planned |
| production | Vercel or container platform | container (long-running) | Supabase project (region per Q4) | Requires approval |

The worker is a long-running process, so it must run on a container host (Fly.io, Railway, ECS, Cloud Run
with min instances, or Coolify), not on serverless functions.

## Containers
```bash
docker build --target web \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=... --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... \
  --build-arg NEXT_PUBLIC_APP_URL=https://app.example -t coppa-web .
docker build --target worker -t coppa-worker .
docker-compose --profile app up -d     # local full stack (web + worker + redis), reads .env.local
```
`NEXT_PUBLIC_*` values are inlined at build time; server secrets are runtime env only.

## Production runbook (draft)
1. Create Supabase project in the approved region; enable email confirmations; configure SMTP; set Site URL
   and redirect URLs (`https://<host>/auth/callback`).
2. `supabase link --project-ref <ref>` → `supabase db push` (**human approval**).
3. Set secrets on the host: `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `REDIS_URL` (managed Redis with TLS).
4. Deploy web; verify `GET /api/health` → `supabaseConfigured: true, aiConfigured: true`.
5. Deploy worker; verify a background export completes.
6. Smoke test: sign up, onboard, create & export a document, chat with JARVIS.
7. Enable backups/PITR, log drains, uptime monitoring on `/api/health`.

## CI
`.github/workflows/ci.yml`: lint → typecheck → unit; then Supabase start → pgTAP → Playwright (with worker).
