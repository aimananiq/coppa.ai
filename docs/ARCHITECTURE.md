# Architecture — coursefile.ai

## 1. System Context

```
                                                    ┌──────────────────────────────────────┐
                                                    │         Supabase (self-hosted)        │
                                                    │  Auth · Postgres+RLS · Storage · pgv  │
                                                    └──────▲───────────▲───────────▲────────┘
                                                           │           │           │
 Browser ──HTTPS──▶ Next.js 16 (App Router) ───────────────┘           │           │
   │                 │   │   │                                         │           │
   │  streamed text  │   │   └──▶ Anthropic / OpenRouter / Ariaseta ───┘           │
   ◀─────────────────┘   │        (multi-provider AI adapter)                      │
                         └──▶ Redis (BullMQ) ──▶ Worker ───────────────────────────┘
                                                   │
 WhatsApp ──webhook──▶ WAHA (self-hosted) ─────────┘
   │                                               │
   └──────────────────────────────◀────────────────┘
                                                   │
                               Google Drive ◀──────┘
                               HitPay      ◀───────── Payment webhooks
                               Resend      ◀───────── Email receipts
```

### Services

| Service | Role | Hosting |
|---------|------|---------|
| **Next.js 16** | Web app, API routes, server actions, proxy | Coolify (Dominion2) |
| **Worker** | BullMQ consumer: exports, knowledge ingestion, generation, mail | Same container |
| **Supabase** | Auth, Postgres (RLS), Storage, pgvector | Self-hosted on Coolify |
| **Redis** | Job queue only (no application data) | Docker on Coolify |
| **WAHA** | WhatsApp Web API (NOWEB engine) | Self-hosted on Coolify |
| **Google Drive** | Generated document storage + sharing | Google Cloud (OAuth) |
| **HitPay** | Payment gateway (FPX + card) | HitPay cloud (MY) |
| **Resend** | Transactional email (payment receipts) | Resend cloud |

---

## 2. Request Flow & Trust Boundaries

1. `src/proxy.ts` refreshes the Supabase session cookie and redirects unauthenticated users away from `/workspace/**`. This is a convenience gate, not the security boundary.
2. Pages/actions/handlers call the **DAL** (`src/lib/auth/dal.ts`): `getCurrentUser()`, `listMemberships()`, `requireMembership()`; permissions checked with `can()`.
3. All data access uses the **user-scoped Supabase client** → Postgres RLS enforces tenant isolation and role checks even if application code is wrong.
4. The **service client** (bypasses RLS) is used by:
   - Worker (job processing)
   - WhatsApp webhook (auto-registration, no authenticated user)
   - Claim page (token validation before login)
   - Payment webhook (HitPay callback, no user session)
   - Admin routes (platform-wide queries)

---

## 3. Multi-Tenancy

- **Tenant** = `institutions` row. **Membership** = `memberships(institution_id, user_id, role)`.
- Every tenant table carries `institution_id`; policies use `is_member()` / `has_role()` (SECURITY DEFINER, `search_path=''`) to avoid recursive RLS.
- Active institution is chosen via an httpOnly cookie (`coppa_institution`), always re-validated against the user's memberships server-side.
- Storage objects live under `<institution_id>/…`; storage policies check the first path segment.
- **Roles**: owner, admin, editor, viewer — defined in `src/lib/rbac/roles.ts`, mirrored in RLS policies.

---

## 4. Multi-Channel Architecture

### Web Channel
```
Browser → Next.js → Supabase (user-scoped client)
                  → AI provider (streaming)
                  → BullMQ → Worker → Storage / Drive
```

### WhatsApp Channel
```
WhatsApp user → WAHA → POST /api/whatsapp/webhook
  → HMAC verification
  → resolveInstitution() — global phone lookup in whatsapp_contacts
    → existing: return institution_id
    → new: auto-create institution + tenant_config + contact + claim token
  → handleWhatsAppMessage()
    → new user: 3-step onboarding (institution name → programme → course)
    → returning user: AI chat / document generation
    → upgrade keywords: payment link flow
  → sendText() via WAHA API
```

### WhatsApp-to-Web Transition
```
WhatsApp onboarding completes → sends claim URL: /claim/{token}
  → User clicks → logs in/signs up (preserves ?next= param)
  → Auto-joins as owner → contact linked to auth user
  → Token marked claimed → redirect to /workspace
  → All data visible (same institution_id)
```

---

## 5. AI Subsystem

### Provider Adapter
- `LlmProvider` interface (`src/lib/ai/types.ts`) decouples the app from vendors.
- Providers: Anthropic, OpenAI, Google, OpenRouter, Ariaseta, Mistral, Groq, DeepSeek, xAI.
- Institution can BYOK (bring your own key) or use platform key.
- Model selection: live from provider's Models API, filtered by chat capability.
- Configuration: `src/lib/ai/config.server.ts` loads institution key from encrypted vault or falls back to env key.

### Agent System
- Agents are data (`src/lib/agents/registry.ts`): codename, instructions, routing cues, document types.
- System prompt = **ACADEMIC_CHARTER** (integrity rules) + agent instructions + active ruleset summary + institution context.
- **JARVIS** = Chief Academic AI Orchestrator — routes to specialist agents (JEBAT, KASTURI, LEKIR, etc.).
- Routing: deterministic keyword scorer (`router.ts`) — whole-word, digit-tolerant, tie → stay with JARVIS.
- Chat endpoint streams plain-text chunks; headers carry `X-Conversation-Id`, `X-Agent-Id`.
- JARVIS FAB: floating panel on all pages (desktop), bottom nav link (mobile).

### Coursefile Generation Pipeline
```
Table 4 upload (web or WhatsApp)
  → Extract structure (XLSX/DOCX/PDF parser)
  → Retrieve academic references
  → Generate 7 documents:
      Table 4 Improvement, Textbook Outline, Lesson Plan & Assessment Briefs,
      JSU CLO-PLO Analysis, Course Assessment Plan, Teaching Activities, CQI Report
  → Quality scoring (0-100 per document)
  → Upload to Supabase Storage + Google Drive
  → Track in generation_events + coursefile_documents
```

---

## 6. Data Model (Key Tables)

### Core
| Table | Purpose |
|-------|---------|
| `institutions` | Tenant root |
| `memberships` | User ↔ institution ↔ role |
| `profiles` | User profile (synced from auth.users) |
| `tenant_config` | Per-tenant config: tier, WAHA, Drive, AI provider |

### Academic
| Table | Purpose |
|-------|---------|
| `programmes` | Academic programmes (MBA, Diploma IT, etc.) |
| `courses` | Courses within programmes |
| `clo_plo_mappings` | Course Learning Outcome ↔ Programme Learning Outcome |
| `academic_rulesets` | Versioned quality rules (MQA COPPA, etc.) |
| `documents` / `document_versions` | Versioned academic documents (Tiptap JSON) |
| `templates` | Document templates |

### Generation
| Table | Purpose |
|-------|---------|
| `generation_events` | FinOps log: tokens, cost, duration, channel, quality score |
| `coursefile_generations` | Coursefile package metadata |
| `coursefile_documents` | Individual generated docs with quality scores |
| `generated_files` | Agent-exported files (PDF, DOCX) |

### WhatsApp
| Table | Purpose |
|-------|---------|
| `whatsapp_contacts` | Phone → institution mapping, user linking |
| `whatsapp_conversations` | Conversation threads per contact |
| `whatsapp_messages` | Message history (user + assistant) |
| `whatsapp_claim_tokens` | 30-day tokens for web workspace claiming |

### Billing
| Table | Purpose |
|-------|---------|
| `subscriptions` | Active subscription: tier, period, auto-renew, HitPay recurring ID |
| `payments` | Payment records (idempotent on hitpay_payment_id) |
| `invoices` | Sequential invoice numbers, PDF paths |
| `vouchers` | Redeemable codes: tier, duration, usage limits |
| `voucher_redemptions` | Who redeemed what, when |

### Security & Audit
| Table | Purpose |
|-------|---------|
| `audit_logs` | All significant actions (subscription changes, upgrades, etc.) |
| `invitations` | Email invitations with single-use tokens |

---

## 7. Subscription & Billing

### Tiers
| Tier | Price | Generations | Retries | References |
|------|-------|-------------|---------|------------|
| Free | RM0 | 2/month | 0 | 5 |
| Basic | RM9.90/mo | 10/month | 3 | 10 |
| Pro | RM29.90/mo | Unlimited | 5 | 15 |

### Payment Flow (HitPay)
```
Web: Upgrade button → POST /api/subscription/upgrade → HitPay checkout → webhook → activate
WhatsApp: "upgrade" keyword → plan selection → payment link → webhook → activate + WhatsApp confirmation
```

### Voucher System
```
Admin creates voucher (code, tier, duration, max uses)
  → User redeems on subscription page or during onboarding
  → Validates: active, not expired, usage limit, not already redeemed
  → Activates subscription directly (no payment)
```

### Tier Expiry
- Lazy evaluation on workspace layout load
- Non-renewing subscriptions expire at `current_period_end`
- Auto-renewing: HitPay charges card monthly, extends period via webhook

---

## 8. UI Architecture

### Design System
- **Material Design 3** tokens and components (`src/components/m3/`)
- OKLCH color space for accessible, theme-aware colors (light + dark mode)
- Geist Sans / Geist Mono fonts
- Responsive: drawer (≥1200px) → rail (≥600px) → bottom bar (mobile)

### Navigation (AppShell)
```
Desktop (≥1200px): NavDrawer (280px sidebar) + main content + JARVIS FAB
Tablet (≥600px):   NavRail (80px icon sidebar) + main content + JARVIS FAB
Mobile (<600px):   Bottom NavBar (5 items) + floating New Coursefile FAB
```

### Key Pages
| Route | Purpose |
|-------|---------|
| `/workspace` | Dashboard: active coursefiles, usage, activity |
| `/workspace/programmes` | Programmes & courses management |
| `/workspace/coursefiles` | Coursefile list with quality scores |
| `/workspace/coursefiles/[id]` | Coursefile detail: 7 document cards |
| `/workspace/documents` | Versioned academic documents |
| `/workspace/agents/jarvis` | Full-page AI chat |
| `/workspace/settings/*` | Members, AI, Rulesets, Templates, Knowledge, Audit, WhatsApp, Drive, Subscription |
| `/workspace/admin/*` | Platform admin: tenants, users, generations, finance, vouchers, health |
| `/claim/[token]` | WhatsApp workspace claiming |

---

## 9. Documents & Exports

- `documents` (head row, `current_version`) + `document_versions` (append-only Tiptap JSON).
- Save = optimistic concurrency on `baseVersion` + unique `(document_id, version)` constraint.
- Export pipeline: Tiptap JSON → format-neutral `ExportDocument` (Zod-validated) → `docx` / `ExcelJS`.
  - GET `/api/documents/:id/export` — synchronous download.
  - POST `/api/documents/:id/export` — `jobs` row + BullMQ job → worker → Storage → signed URL.

---

## 10. Academic Rules Engine

- `Ruleset` (Zod) = key, semver, status, **sourceReference**, parameters.
- Validators are pure functions that read parameters (never hardcode regulator values).
- Unverified/unknown values yield `[TO VERIFY]` findings.
- Standards pipeline: MQA COPPA clauses, cross-document consistency, hybrid scoring, CQI triggers.
- Rulesets persisted in `academic_rulesets` (versioned, institution-scoped or global).

---

## 11. External Integrations

### Google Drive
- OAuth2 flow: `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`
- Token stored in `tenant_config.google_drive_token` (encrypted)
- Generated coursefiles uploaded to institution's Drive folder
- "View in Drive" links on coursefile detail page

### WAHA (WhatsApp)
- Self-hosted WhatsApp Web API (NOWEB engine, CORE tier)
- Session: `coursefile`, persistent volume at `/app/.sessions`
- Webhook → `/api/whatsapp/webhook` with HMAC verification
- 3-second rate limiting between messages

### HitPay (Payments)
- REST API: `POST /v1/payment-requests` (one-time), `POST /v1/recurring-billing` (auto-renew)
- Webhook: `POST /api/subscription/webhook` — HMAC-SHA256 verified
- Reference format: `{institutionId}:{tier}:{channel}:{timestamp}`

### Resend (Email)
- Payment receipts with invoice PDF attachment
- Soft-fail: works without `RESEND_API_KEY` configured

---

## 12. Queue System (BullMQ)

| Queue | Purpose | Attempts |
|-------|---------|----------|
| `coppa-exports` | Document exports (DOCX/XLSX) | 3 |
| `coppa-knowledge` | Knowledge source ingestion | 2 |
| `coppa-mail` | Email sending | 5 |
| `coppa-project-docs` | Project document processing | 2 |
| `coppa-generation` | Textbook generation | 1 |
| `coppa-whatsapp` | WhatsApp message processing | 3 |

---

## 13. Configuration

`src/lib/env.ts` validates env with Zod. Public vars are `NEXT_PUBLIC_*`; secrets are server-only.

| Category | Variables |
|----------|----------|
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` |
| AI | `ANTHROPIC_API_KEY`, `COPPA_AI_MODEL`, `PLATFORM_AI_PROVIDER`, per-provider base URLs |
| WhatsApp | `WAHA_API_URL`, `WAHA_API_KEY`, `WAHA_SESSION`, `WHATSAPP_WEBHOOK_SECRET` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` |
| Payment | `HITPAY_API_KEY`, `HITPAY_SALT`, `HITPAY_SANDBOX` |
| Email | `RESEND_API_KEY` |
| Redis | `REDIS_URL` |
| Security | `COURSEFILE_ENCRYPTION_KEY` |

---

## 14. Security

| Aspect | Mechanism |
|--------|-----------|
| Authentication | Supabase Auth (email/password + Google OAuth + MFA) |
| Authorization | RLS policies + DAL + RBAC (`src/lib/rbac/roles.ts`) |
| Tenant isolation | Every table has `institution_id` + RLS enforced at DB level |
| Input validation | Zod on all external inputs (forms, JSON bodies, query strings, job payloads) |
| API keys | Encrypted at rest via `COURSEFILE_ENCRYPTION_KEY`, institution-scoped |
| Webhooks | HMAC-SHA256 verification (WhatsApp + HitPay) |
| Payment | No card data touches our servers — HitPay handles tokenisation |
| Invoices | Private Storage bucket, access via signed URLs (60-min expiry) |
| Admin | Hardcoded platform admin emails in `src/app/workspace/admin/layout.tsx` |
| Headers | CSP, HSTS, X-Frame-Options via Next.js config |
| Audit | Structured `audit_logs` table for all significant actions |

---

## 15. Deployment

| Component | Platform | URL |
|-----------|----------|-----|
| coursefile.ai app | Coolify (Dominion2) | https://coursefile.ai |
| Supabase | Coolify (Dominion2) | Internal Kong proxy |
| WAHA | Coolify (Dominion2) | https://waha.coursefile.ai |
| Redis | Docker on Dominion2 | Internal |
| DNS | Cloudflare | coursefile.ai |

**Deploy flow:** Push to `feature/v2-improvements` → Coolify auto-rebuilds → Docker container restart.

---

## 16. Quality Attributes

| Attribute | Mechanism |
|-----------|-----------|
| Security | RLS + DAL + Zod + audit log + security headers + encrypted keys |
| Testability | Pure domain modules; pgTAP for RLS; Vitest unit tests; Playwright E2E |
| Evolvability | Multi-provider AI adapter; versioned rulesets/templates; forward-only migrations |
| Observability | Structured logging (`src/lib/log`); audit trail; admin dashboard with generation analytics |
| Resilience | BullMQ retries; soft-fail email; lazy tier expiry; WhatsApp dedup; idempotent payment processing |
