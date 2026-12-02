# Production readiness — honest status (2026-12-01)

**Not production-ready.** It runs end to end on localhost with tests passing, but going live still needs the owner
decisions in LAUNCH.md (hosting, region, SMTP, AI billing/providers, legal, SME sign-off) and the items below.

| Item | Status |
|---|---|
| Build, unit, DB and e2e suites | ✅ passing (AGENT-TEST-REPORT.md) |
| Security reviews (phases 1–6, BYO keys, multi-provider, agent tools/files) | ✅ findings fixed or explicitly accepted (SECURITY.md) |
| Live validation with real AI providers | ⬜ needs keys; run the Stage B evaluation |
| Verified rulesets + official reference documents per institution | ⬜ owner/SME task (rule 7) |
| Load test incl. PDF generation | ⬜ |
| Rendering isolation (worker) | ⬜ bounded in-process today |
| Monitoring/alerting | ⬜ decision D7 |
| Backups/PITR, data retention policy for generated files | ⬜ decide retention (files currently kept until deleted) |
| Deployment | ⬜ requires explicit human approval (CLAUDE.md rule 13) |
