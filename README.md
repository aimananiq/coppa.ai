# COPPA.ai — AI Academic Compliance System

Multi-agent AI workspace for lecturers, programme leaders and quality assurance teams: Table 4, lesson plans,
CLO/PLO analysis, assessment plans, teaching & learning activities and CQI — with tenant isolation, versioned
documents, cited academic rulesets and Word/Excel export.

## Quick start
```bash
pnpm install
pnpm db:start                    # local Supabase (Docker required) on ports 553xx
cp .env.example .env.local       # fill from `supabase status -o env`; add ANTHROPIC_API_KEY for agents
docker-compose up -d redis
pnpm dev                         # http://localhost:3000
pnpm worker                      # background exports
```

## Verify
```bash
pnpm verify        # lint + typecheck + unit tests
pnpm test:db       # RLS / tenant-isolation tests (pgTAP)
pnpm test:e2e      # Playwright end-to-end (E2E_WORKER=1 with the worker running for queue tests)
```

## Documentation
Start with [docs/BLUEPRINT.md](docs/BLUEPRINT.md). Project rules for contributors and AI agents:
[CLAUDE.md](CLAUDE.md). Status and blockers: [docs/PROGRESS.md](docs/PROGRESS.md).
