# V2: Multi-Tenant Foundation — Design Spec

**Date:** 2026-12-08
**Status:** Approved
**Sub-project:** A (foundation — B, C, D build on this)
**Related:** `docs/INFRASTRUCTURE-REQUIREMENTS.md` (Sub-project D blueprint)

## Problem

v1 is a single-tenant system: one WhatsApp number, one LLM pipeline in Next.js, files stored as base64 in DB. To become a SaaS product serving 10-50 institutions, we need per-tenant isolation, per-tenant WhatsApp, per-tenant AI profiles, and a scalable architecture that Sub-project D can automate later.

## Goal

A tenant signs up, pairs their WhatsApp number, connects Google Drive, and generates MQA-quality coursefiles — all isolated from other tenants. The same pipeline works via WhatsApp or web. Architecture is D-ready: every operation goes through an API that autonomous scaling can control later.

## Architecture

```
                 ┌────────────────────────────────────┐
                 │       coursefile.ai (Next.js)        │
                 │                                      │
                 │  PUBLIC: Landing, pricing, signup     │
                 │  WORKSPACE: Dashboard, editor,        │
                 │    upload, settings, CQI data         │
                 │  API: Tenant management, WAHA control,│
                 │    Hermes dispatch, Drive upload       │
                 └──────────────┬─────────────────────┘
                                │
           ┌────────────────────┼────────────────────┐
           ▼                    ▼                    ▼
   ┌──────────────┐    ┌──────────────┐    ┌──────────────┐
   │   Tenant A    │    │   Tenant B    │    │   Tenant C    │
   │               │    │               │    │               │
   │ WAHA session  │    │ WAHA session  │    │ WAHA session  │
   │ (on demand)   │    │ (on demand)   │    │ (on demand)   │
   │               │    │               │    │               │
   │ Hermes profile│    │ Hermes profile│    │ Hermes profile│
   │ + 7 bots      │    │ + 7 bots      │    │ + 7 bots      │
   │               │    │               │    │               │
   │ Google Drive   │    │ Google Drive   │    │ Google Drive   │
   │ (OAuth, PDF)  │    │ (OAuth, PDF)  │    │ (OAuth, PDF)  │
   └──────────────┘    └──────────────┘    └──────────────┘
           │                    │                    │
           └────────────────────┼────────────────────┘
                                ▼
                 ┌────────────────────────────┐
                 │  DeepSeek V4 Flash          │
                 │  via OpenRouter (shared)     │
                 │  ~RM0.02/generation          │
                 └────────────────────────────┘
```

## 1. Tenant Data Model

Designed for metering from day one (D-ready).

### New/modified tables

```sql
-- Tenant = institution (already exists, reuse institutions table)
-- Add tenant-specific config:

create table tenant_config (
  institution_id uuid primary key references institutions(id),
  waha_session_id text,              -- WAHA session name
  waha_phone text,                   -- paired phone number
  waha_status text default 'disconnected',  -- disconnected, pairing, connected, failed
  waha_last_active timestamptz,
  google_drive_token text,           -- encrypted OAuth refresh token
  google_drive_folder_id text,       -- root Coursefile.ai folder
  google_drive_connected boolean default false,
  hermes_profile_id text,            -- profile name in Hermes
  hermes_status text default 'inactive',
  ai_provider text default 'platform', -- 'platform' | 'byok'
  ai_api_key text,                   -- encrypted BYOK key (null = use platform key)
  tier text default 'free',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Generation event log (D-ready: feeds FinOps engine)
create table generation_events (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id),
  user_id uuid not null,
  course_code text not null,
  course_name text not null,
  channel text not null,              -- 'whatsapp' | 'web'
  status text not null,               -- 'started' | 'completed' | 'failed'
  documents_generated integer default 0,
  avg_quality_score integer,
  retries_used integer default 0,
  input_tokens integer default 0,
  output_tokens integer default 0,
  total_tokens integer default 0,
  cost_usd numeric(10,6) default 0,
  cost_myr numeric(10,4) default 0,
  model text,
  duration_ms integer,
  drive_folder_url text,
  started_at timestamptz default now(),
  completed_at timestamptz,
  metadata jsonb
);

-- Reuse existing tables:
-- coursefile_generations (from v1)
-- coursefile_documents (from v1)
-- academic_references (from v1, shared cache)
-- subscriptions (from v1, add tier limits)
```

### D-ready design decisions

| Decision | Why D needs it |
|----------|---------------|
| `generation_events` logs tokens, cost, duration | FinOps cost attribution engine reads this |
| `waha_status` + `waha_last_active` | Auto-scaling engine uses this to start/stop idle sessions |
| `hermes_status` | Capacity management engine tracks active profiles |
| `tier` on tenant_config | Workload scheduling engine applies tier-based limits |
| All operations via API functions (not direct DB) | Hermes ops agent can call these same APIs |

## 2. WAHA Multi-Session Management

### Session lifecycle

```
Tenant onboards → pairs phone → WAHA session created (status: connected)
  → Tenant sends WhatsApp → session active
  → 24h no activity → session stopped (status: disconnected)
  → Tenant sends again → session restarted (~5s)
  → Tenant disconnects → session deleted
```

### WAHA management API (internal)

```typescript
// src/lib/waha/manager.ts

interface WahaManager {
  createSession(tenantId: string, phone: string): Promise<{ sessionId: string; pairingCode: string }>;
  startSession(tenantId: string): Promise<void>;
  stopSession(tenantId: string): Promise<void>;
  getSessionStatus(tenantId: string): Promise<"connected" | "disconnected" | "pairing" | "failed">;
  deleteSession(tenantId: string): Promise<void>;
  listActiveSessions(): Promise<Array<{ tenantId: string; phone: string; lastActive: Date }>>;
}
```

All WAHA operations go through this manager — never direct API calls. D's auto-scaling engine will call the same interface.

### Idle session cleanup (cron, D-ready)

```
Every hour:
  for each session where waha_last_active < now() - 24h:
    stopSession(tenantId)
    update tenant_config set waha_status = 'disconnected'
    log event: "session_stopped_idle"
```

This is a simple cron for now. D replaces it with the capacity management engine.

## 3. Hermes Profile Provisioning

### Profile lifecycle

```
Tenant onboards → Hermes profile created with 7 bot templates
  → Tenant generates → orchestrator dispatched
  → Bots spawned on demand → results collected → bots idle
  → Tenant churns → profile archived/deleted
```

### Profile management API (internal)

```typescript
// src/lib/hermes/manager.ts

interface HermesManager {
  createProfile(tenantId: string, config: TenantConfig): Promise<string>;
  deleteProfile(tenantId: string): Promise<void>;
  dispatchGeneration(tenantId: string, courseContext: CourseContext, refs: AcademicReference[]): Promise<GenerationResult[]>;
  getProfileStatus(tenantId: string): Promise<"active" | "idle" | "generating">;
}
```

### Bot templates (shared, not per-tenant)

```
~/.hermes/templates/
  coursefile-orchestrator/
    SOUL.md              -- orchestrator instructions (shared)
  coursefile-table4/
    SOUL.md              -- Table 4 bot instructions
  coursefile-jsu/
    SOUL.md              -- JSU bot instructions
  coursefile-lesson/
    SOUL.md              -- Lesson plan bot instructions
  coursefile-cap/
    SOUL.md              -- CAP bot instructions
  coursefile-tla/
    SOUL.md              -- Teaching activities bot instructions
  coursefile-textbook/
    SOUL.md              -- Textbook bot instructions
  coursefile-cqi/
    SOUL.md              -- CQI bot instructions (MQA triggers + AI trigger)

~/.hermes/profiles/
  tenant-{id}/           -- per-tenant profile (created from template)
    config.yaml          -- model, API key, tools
    memory/              -- tenant-specific: institution, standards, history
```

### Bot SOUL.md content

Each bot's SOUL.md contains:
- The standard profile section specs and prompts (from v1 profiles)
- Validation rules (structural checks)
- Retry instructions ("if score < 90, regenerate failed sections, max 5 attempts")
- Reference to shared academic knowledge and MQA standards
- Output format specification (JSON matching template placeholders)

The CQI bot additionally contains:
- All MQA COPPA Area 7 CQI triggers
- AI-based trigger (from Malaysian university AI policies)
- [DATA REQUIRED] guidance with AL3/AL4/AL5 descriptors
- Instruction to never fabricate student data

## 4. Generation Pipeline

### Flow

```
Input (WhatsApp or Web)
  │
  ▼
coursefile.ai identifies tenant
  │
  ▼
Check subscription: generations remaining?
  │ no → "Upgrade your plan"
  │ yes ↓
  ▼
Start generation_event log
  │
  ▼
Extract CourseContext (DeepSeek call + Zod)
  │
  ▼
Validate input (CLO consistency, weights, refs)
  │ issues with severity "ask" → ask tenant via WhatsApp/web
  │ clean ↓
  ▼
Search OpenAlex Q1 references (check cache)
  │
  ▼
Dispatch to tenant's Hermes orchestrator
  │
  ▼
Orchestrator dispatches 7 bots (parallel)
  │
  ▼
Each bot: multi-pass generation + validation
  ┌─────────────────────────────────────┐
  │  attempt = 1                        │
  │  while attempt <= tier.maxRetries:  │
  │    generate sections                │
  │    assemble + consistency check     │
  │    validate (structural + quality)  │
  │    if score >= 90: break            │
  │    retry failed sections            │
  │    attempt++                        │
  └─────────────────────────────────────┘
  │
  ▼
Orchestrator collects 7 results
  │
  ▼
Generate PDFs (DOCX template → PDF)
  │
  ▼
Upload to Google Drive (if connected)
  ├── Coursefile.ai/{course_code}_{date}/
  │     ├── 1_Table_4_Improvement.pdf
  │     ├── ... (7 PDFs)
  │     └── 00_Quality_Report.json
  │
  ▼
Complete generation_event log
  (tokens, cost, duration, scores)
  │
  ▼
Notify tenant:
  WhatsApp → links + scores
  Web → dashboard update
```

### Tier-based limits

| | Free | Basic | Pro |
|--|------|-------|-----|
| Generations/month | 2 | 10 | Unlimited |
| Max retries per doc | 0 (no retry) | 3 | 5 |
| Quality target | 85 | 90 | 90 |
| Max concurrent gens | 1 | 1 | 2 |
| OpenAlex refs | 5 | 10 | 15 |

## 5. Google Drive Integration

### OAuth flow

```
Onboarding or Settings → "Connect Google Drive"
  → Redirect to Google OAuth (scope: drive.file)
  → User authorises
  → Store encrypted refresh token in tenant_config
  → Create "Coursefile.ai" folder in user's Drive
  → Store folder ID in tenant_config
```

### File delivery

- PDFs only to Google Drive (read-only final output)
- Editable content stays in web workspace (Tiptap editor)
- "Export PDF" in workspace → updated PDF replaces in Drive
- If Drive not connected: download from web / WhatsApp links

### Token management

```typescript
// src/lib/google/drive.ts

interface DriveManager {
  connect(tenantId: string, authCode: string): Promise<void>;
  disconnect(tenantId: string): Promise<void>;
  isConnected(tenantId: string): Promise<boolean>;
  uploadPdf(tenantId: string, courseCode: string, fileName: string, pdfBuffer: Buffer): Promise<string>; // returns Drive file URL
  createCourseFolder(tenantId: string, courseCode: string, date: string): Promise<string>; // returns folder URL
}
```

## 6. Onboarding

### WhatsApp channel (official number)

```
1. User: "Hi"
2. Bot: Welcome! Institution name?
3. User: "{name}"
4. Bot: Your role? (Programme Leader / Lecturer / QA Officer / Admin)
5. User: "{role}"
6. Bot: Programme?
7. User: "{programme}"
8. Bot: ✓ Workspace created!
   
   Step 1 — Connect WhatsApp
   Send phone number for file generation
9. User: "+60123456789"
10. Bot: Pair code: XXXX-XXXX
    (WhatsApp → Linked Devices → Link with phone number)
11. [User pairs]
12. Bot: ✓ WhatsApp connected!
    
    Step 2 — Connect Google Drive
    Click: https://coursefile.ai/connect/drive?t={token}
13. [User authorises OAuth]
14. Bot: ✓ Drive connected! Folder "Coursefile.ai" created.
    
    Step 3 — Choose plan
    Free (2/mo) | Basic RM9.90 (10/mo) | Pro RM29.90 (unlimited)
15. User: "Free"
16. Bot: ✓ Ready! Send Table 4 to +60123456789
    Workspace: https://coursefile.ai/workspace
```

### Web channel (coursefile.ai/signup)

Same flow as web form. WhatsApp + Google Drive optional (can add later in Settings).

## 7. Web Workspace

### Routes

```
/                                 -- Landing page (rebrand to coursefile.ai)
/pricing                          -- Tier comparison
/signup                           -- Onboarding form
/login                            -- Sign in

/workspace                        -- Dashboard (generations, scores, usage)
/workspace/coursefiles             -- All generations list
/workspace/coursefiles/[id]        -- Single generation (7 docs, scores, actions)
/workspace/coursefiles/[id]/edit/[docType]  -- Tiptap editor for one document
/workspace/upload                 -- Upload Table 4 (web generation)
/workspace/settings               -- General settings
/workspace/settings/whatsapp      -- Pair/manage WhatsApp number
/workspace/settings/drive         -- Connect/disconnect Google Drive
/workspace/settings/api           -- BYOK key management
/workspace/settings/subscription  -- Tier, usage, billing
```

### Key features

| Feature | Free | Basic | Pro |
|---------|------|-------|-----|
| Upload Table 4 (web) | ✓ | ✓ | ✓ |
| View generated files | ✓ | ✓ | ✓ |
| Download PDF/DOCX | ✓ | ✓ | ✓ |
| Edit in Tiptap | View only | ✓ | ✓ |
| Re-generate single doc | ✗ | ✓ | ✓ |
| Edit CourseContext | ✗ | ✓ | ✓ |
| CQI data upload | ✗ | ✓ | ✓ |
| Quality report detail | Summary | Full | Full |
| Generation history | Last 5 | Last 50 | Unlimited |
| Export PDF to Drive | ✗ | ✓ | ✓ |

## 8. AI Provider Model

Three options per tenant:

| Option | How it works | Tenant cost | Our cost |
|--------|-------------|-------------|----------|
| **Platform** (default) | We use our DeepSeek key, charge per generation | RM1-2/gen (token pricing) | ~RM0.02-0.16/gen |
| **SaaS Top-up** | Tenant tops up RM balance, we pass through at cost | Actual token cost (~RM0.02-0.16) | RM0 (profit from subscription) |
| **BYOK** | Tenant enters their own OpenRouter/DeepSeek key | $0 from us | RM0 |

Default model: `deepseek/deepseek-v4.1-flash-1017` via OpenRouter ($0.02/M input, $0.20/M output). Fallback: `deepseek/deepseek-v4-flash` ($0.09/M input, $0.18/M output).

Stored in `tenant_config.ai_provider` + `tenant_config.ai_api_key`.

## 9. D-Readiness Checklist

Every component in Sub-project A is designed so Sub-project D can automate it:

| A builds | D automates |
|----------|------------|
| `generation_events` table with tokens/cost/duration | FinOps engine reads for cost attribution |
| `WahaManager.startSession/stopSession` | Auto-scaling engine manages session lifecycle |
| `HermesManager.createProfile/dispatchGeneration` | Capacity engine manages profile concurrency |
| `tenant_config.tier` with generation limits | Workload scheduler enforces limits |
| Hourly idle session cleanup cron | Capacity engine replaces with intelligent scale-down |
| `generation_events.cost_myr` per tenant | Cost attribution at tenant/workspace/profile level |
| All operations via typed manager interfaces | Hermes ops agent calls same interfaces |
| Webhook-based WAHA + API-based Hermes | Monitoring engine hooks into both |

## 10. Scope

### In scope (Sub-project A)

- Tenant data model (tenant_config + generation_events + RLS)
- WAHA multi-session manager (create/start/stop/status/delete)
- Hermes profile provisioning (create from template, dispatch, collect)
- 7 bot SOUL.md templates with standard profiles, MQA triggers, retry logic
- Google Drive OAuth + PDF upload
- Onboarding flow (WhatsApp + web)
- Web workspace pages (dashboard, detail, editor, upload, settings)
- Landing page rebrand (COPPA.ai → coursefile.ai)
- Generation pipeline via Hermes (parallel bots, scoring loop, 90+ target)
- DeepSeek V4 Flash as default model
- Tier enforcement (Free/Basic/Pro limits)
- generation_events logging for D-readiness

### Out of scope (later sub-projects)

| Sub-project | What |
|-------------|------|
| B | MQA COPPA standards scraping, CQI trigger engine, AI-based trigger research |
| C | ToyyibPay billing, SaaS API top-up, automated subscription management |
| D | Auto-scaling, FinOps engine, Hermes ops agent, monitoring, reporting |
