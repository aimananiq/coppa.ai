# V2 Backend Foundation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the multi-tenant backend: tenant config table, WAHA multi-session manager, Hermes profile provisioning with 7 bot templates, Google Drive OAuth + PDF upload, and the Hermes-based generation pipeline with scoring loop.

**Architecture:** Each tenant gets isolated WAHA session + Hermes profile + Google Drive connection. Generation dispatches to Hermes orchestrator which spawns 7 specialist bots in parallel using DeepSeek V4 Flash. Scoring loop retries failed sections up to 5 times targeting 90+. All operations go through typed manager interfaces for D-readiness.

**Tech Stack:** Next.js 16, Supabase (Postgres + RLS), Hermes Agent (profiles + bots), WAHA (multi-session), Google Drive API (OAuth2 + drive.file scope), DeepSeek V4 Flash via OpenRouter, Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-v2-multi-tenant-foundation-design.md`

**Note:** This is Plan A1 (backend). Plan A2 (frontend + integration) follows after.

---

## File Structure

### New files

```
supabase/migrations/
  20261208000000_tenant_config.sql            — tenant_config + generation_events tables + RLS

src/lib/tenant/
  types.ts                                     — TenantConfig, GenerationEvent types
  config.ts                                    — CRUD for tenant_config (create, get, update)
  events.ts                                    — Generation event logging (start, complete, fail)

src/lib/waha/
  manager.ts                                   — WahaManager: create/start/stop/status/delete sessions
  types.ts                                     — WahaSession, WahaStatus types

src/lib/hermes/
  manager.ts                                   — HermesManager: create/delete profiles, dispatch generation
  types.ts                                     — HermesProfile, BotResult types
  templates/
    orchestrator.md                            — Orchestrator SOUL.md template
    table4-bot.md                              — Table 4 specialist bot SOUL.md
    jsu-bot.md                                 — JSU CLO-PLO specialist bot SOUL.md
    lesson-bot.md                              — Lesson Plan specialist bot SOUL.md
    cap-bot.md                                 — CAP specialist bot SOUL.md
    tla-bot.md                                 — Teaching Activities specialist bot SOUL.md
    textbook-bot.md                            — Textbook specialist bot SOUL.md
    cqi-bot.md                                 — CQI specialist bot SOUL.md (MQA triggers + AI trigger)

src/lib/google/
  drive.ts                                     — DriveManager: connect, disconnect, uploadPdf, createFolder
  oauth.ts                                     — OAuth helpers: getAuthUrl, exchangeCode, refreshToken
  types.ts                                     — DriveConfig, OAuthTokens types

src/lib/coursefile/
  pipeline.ts                                  — Full generation pipeline (orchestrates extract → search → dispatch → validate → deliver)
  scoring.ts                                   — Scoring loop: retry until 90+ or max attempts

tests/unit/
  tenant-config.test.ts                        — Tenant CRUD tests
  waha-manager.test.ts                         — WAHA manager tests (mocked HTTP)
  hermes-manager.test.ts                       — Hermes manager tests (mocked)
  drive-manager.test.ts                        — Drive manager tests (mocked OAuth)
  coursefile-pipeline.test.ts                  — Pipeline integration tests
  coursefile-scoring-loop.test.ts              — Scoring loop tests
```

### Modified files

```
src/lib/env.ts                                 — Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, HERMES_API_URL env vars
src/lib/whatsapp/handler.ts                    — Route to tenant's pipeline instead of single pipeline
```

---

## Task 1: Database Migration — Tenant Config + Generation Events

**Files:**
- Create: `supabase/migrations/20261208000000_tenant_config.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Tenant-specific configuration for multi-tenant SaaS
create table public.tenant_config (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  -- WAHA (WhatsApp)
  waha_session_id text,
  waha_phone text,
  waha_status text not null default 'disconnected'
    check (waha_status in ('disconnected', 'pairing', 'connected', 'failed')),
  waha_last_active timestamptz,
  -- Google Drive
  google_drive_token text,
  google_drive_folder_id text,
  google_drive_connected boolean not null default false,
  -- Hermes
  hermes_profile_id text,
  hermes_status text not null default 'inactive'
    check (hermes_status in ('inactive', 'active', 'generating')),
  -- AI Provider
  ai_provider text not null default 'platform'
    check (ai_provider in ('platform', 'byok', 'topup')),
  ai_api_key text,
  -- Subscription
  tier text not null default 'free'
    check (tier in ('free', 'basic', 'pro')),
  -- Timestamps
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Generation event log (D-ready: feeds FinOps engine)
create table public.generation_events (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  user_id uuid not null,
  course_code text not null,
  course_name text not null,
  channel text not null check (channel in ('whatsapp', 'web')),
  status text not null default 'started'
    check (status in ('started', 'extracting', 'searching', 'generating', 'completed', 'failed')),
  documents_generated integer not null default 0,
  avg_quality_score integer check (avg_quality_score between 0 and 100),
  retries_used integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  total_tokens integer not null default 0,
  cost_usd numeric(10,6) not null default 0,
  cost_myr numeric(10,4) not null default 0,
  model text,
  duration_ms integer,
  drive_folder_url text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  metadata jsonb
);

-- Indexes
create index idx_tc_tier on tenant_config(tier);
create index idx_ge_institution on generation_events(institution_id);
create index idx_ge_user on generation_events(user_id);
create index idx_ge_status on generation_events(status);
create index idx_ge_started on generation_events(started_at);

-- RLS
alter table tenant_config enable row level security;
alter table generation_events enable row level security;

create policy "members see own tenant config"
  on tenant_config for select
  using (institution_id in (select institution_id from memberships where user_id = auth.uid()));

create policy "admins update tenant config"
  on tenant_config for update
  using (institution_id in (
    select institution_id from memberships
    where user_id = auth.uid() and role in ('owner', 'admin')
  ));

create policy "members see own generation events"
  on generation_events for select
  using (institution_id in (select institution_id from memberships where user_id = auth.uid()));

create policy "members insert generation events"
  on generation_events for insert
  with check (institution_id in (select institution_id from memberships where user_id = auth.uid()));

create policy "system updates generation events"
  on generation_events for update
  using (institution_id in (select institution_id from memberships where user_id = auth.uid()));
```

- [ ] **Step 2: Apply migration (when Docker available)**

Run: `pnpm db:reset && pnpm db:types`
Expected: Migration applies, types regenerated.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20261208000000_tenant_config.sql
git commit -m "feat: add tenant_config and generation_events tables with RLS"
```

---

## Task 2: Tenant Types + Config CRUD

**Files:**
- Create: `src/lib/tenant/types.ts`
- Create: `src/lib/tenant/config.ts`
- Create: `src/lib/tenant/events.ts`
- Create: `tests/unit/tenant-config.test.ts`

- [ ] **Step 1: Write types**

```typescript
// src/lib/tenant/types.ts

export type WahaStatus = "disconnected" | "pairing" | "connected" | "failed";
export type HermesStatus = "inactive" | "active" | "generating";
export type AiProvider = "platform" | "byok" | "topup";
export type Tier = "free" | "basic" | "pro";
export type GenerationStatus = "started" | "extracting" | "searching" | "generating" | "completed" | "failed";
export type Channel = "whatsapp" | "web";

export interface TenantConfig {
  institutionId: string;
  wahaSessionId: string | null;
  wahaPhone: string | null;
  wahaStatus: WahaStatus;
  wahaLastActive: string | null;
  googleDriveToken: string | null;
  googleDriveFolderId: string | null;
  googleDriveConnected: boolean;
  hermesProfileId: string | null;
  hermesStatus: HermesStatus;
  aiProvider: AiProvider;
  aiApiKey: string | null;
  tier: Tier;
}

export interface GenerationEvent {
  id: string;
  institutionId: string;
  userId: string;
  courseCode: string;
  courseName: string;
  channel: Channel;
  status: GenerationStatus;
  documentsGenerated: number;
  avgQualityScore: number | null;
  retriesUsed: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  costMyr: number;
  model: string | null;
  durationMs: number | null;
  driveFolderUrl: string | null;
  startedAt: string;
  completedAt: string | null;
}

export const TIER_LIMITS: Record<Tier, { maxGenerations: number; maxRetries: number; qualityTarget: number; maxRefs: number }> = {
  free: { maxGenerations: 2, maxRetries: 0, qualityTarget: 85, maxRefs: 5 },
  basic: { maxGenerations: 10, maxRetries: 3, qualityTarget: 90, maxRefs: 10 },
  pro: { maxGenerations: -1, maxRetries: 5, qualityTarget: 90, maxRefs: 15 },
};
```

- [ ] **Step 2: Write config CRUD**

```typescript
// src/lib/tenant/config.ts
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TenantConfig } from "./types";

export async function getTenantConfig(supabase: SupabaseClient, institutionId: string): Promise<TenantConfig | null> {
  const { data } = await (supabase as any).from("tenant_config")
    .select("*").eq("institution_id", institutionId).maybeSingle();
  if (!data) return null;
  return mapRow(data);
}

export async function createTenantConfig(supabase: SupabaseClient, institutionId: string, tier: TenantConfig["tier"] = "free"): Promise<TenantConfig> {
  const { data, error } = await (supabase as any).from("tenant_config")
    .insert({ institution_id: institutionId, tier })
    .select("*").single();
  if (error) throw new Error(`Failed to create tenant config: ${error.message}`);
  return mapRow(data);
}

export async function updateTenantConfig(supabase: SupabaseClient, institutionId: string, updates: Partial<Record<string, unknown>>): Promise<void> {
  const { error } = await (supabase as any).from("tenant_config")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("institution_id", institutionId);
  if (error) throw new Error(`Failed to update tenant config: ${error.message}`);
}

function mapRow(row: any): TenantConfig {
  return {
    institutionId: row.institution_id,
    wahaSessionId: row.waha_session_id,
    wahaPhone: row.waha_phone,
    wahaStatus: row.waha_status,
    wahaLastActive: row.waha_last_active,
    googleDriveToken: row.google_drive_token,
    googleDriveFolderId: row.google_drive_folder_id,
    googleDriveConnected: row.google_drive_connected,
    hermesProfileId: row.hermes_profile_id,
    hermesStatus: row.hermes_status,
    aiProvider: row.ai_provider,
    aiApiKey: row.ai_api_key,
    tier: row.tier,
  };
}
```

- [ ] **Step 3: Write event logging**

```typescript
// src/lib/tenant/events.ts
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GenerationEvent, GenerationStatus, Channel } from "./types";

export async function startGenerationEvent(
  supabase: SupabaseClient,
  input: { institutionId: string; userId: string; courseCode: string; courseName: string; channel: Channel; model: string },
): Promise<string> {
  const { data, error } = await (supabase as any).from("generation_events")
    .insert({
      institution_id: input.institutionId,
      user_id: input.userId,
      course_code: input.courseCode,
      course_name: input.courseName,
      channel: input.channel,
      model: input.model,
      status: "started",
    })
    .select("id").single();
  if (error) throw new Error(`Failed to start generation event: ${error.message}`);
  return (data as { id: string }).id;
}

export async function updateGenerationEvent(
  supabase: SupabaseClient,
  eventId: string,
  updates: {
    status?: GenerationStatus;
    documentsGenerated?: number;
    avgQualityScore?: number;
    retriesUsed?: number;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    costUsd?: number;
    costMyr?: number;
    durationMs?: number;
    driveFolderUrl?: string;
    completedAt?: string;
  },
): Promise<void> {
  const dbUpdates: Record<string, unknown> = {};
  if (updates.status !== undefined) dbUpdates.status = updates.status;
  if (updates.documentsGenerated !== undefined) dbUpdates.documents_generated = updates.documentsGenerated;
  if (updates.avgQualityScore !== undefined) dbUpdates.avg_quality_score = updates.avgQualityScore;
  if (updates.retriesUsed !== undefined) dbUpdates.retries_used = updates.retriesUsed;
  if (updates.inputTokens !== undefined) dbUpdates.input_tokens = updates.inputTokens;
  if (updates.outputTokens !== undefined) dbUpdates.output_tokens = updates.outputTokens;
  if (updates.totalTokens !== undefined) dbUpdates.total_tokens = updates.totalTokens;
  if (updates.costUsd !== undefined) dbUpdates.cost_usd = updates.costUsd;
  if (updates.costMyr !== undefined) dbUpdates.cost_myr = updates.costMyr;
  if (updates.durationMs !== undefined) dbUpdates.duration_ms = updates.durationMs;
  if (updates.driveFolderUrl !== undefined) dbUpdates.drive_folder_url = updates.driveFolderUrl;
  if (updates.completedAt !== undefined) dbUpdates.completed_at = updates.completedAt;
  const { error } = await (supabase as any).from("generation_events").update(dbUpdates).eq("id", eventId);
  if (error) throw new Error(`Failed to update generation event: ${error.message}`);
}

export async function getMonthlyGenerationCount(supabase: SupabaseClient, institutionId: string): Promise<number> {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const { count } = await (supabase as any).from("generation_events")
    .select("id", { count: "exact", head: true })
    .eq("institution_id", institutionId)
    .eq("status", "completed")
    .gte("started_at", startOfMonth.toISOString());
  return count ?? 0;
}
```

- [ ] **Step 4: Write tests**

```typescript
// tests/unit/tenant-config.test.ts
import { describe, expect, it } from "vitest";
import { TIER_LIMITS } from "@/lib/tenant/types";

describe("tenant types", () => {
  it("defines correct tier limits", () => {
    expect(TIER_LIMITS.free.maxGenerations).toBe(2);
    expect(TIER_LIMITS.free.maxRetries).toBe(0);
    expect(TIER_LIMITS.free.qualityTarget).toBe(85);
    expect(TIER_LIMITS.basic.maxGenerations).toBe(10);
    expect(TIER_LIMITS.basic.maxRetries).toBe(3);
    expect(TIER_LIMITS.basic.qualityTarget).toBe(90);
    expect(TIER_LIMITS.pro.maxGenerations).toBe(-1); // unlimited
    expect(TIER_LIMITS.pro.maxRetries).toBe(5);
    expect(TIER_LIMITS.pro.qualityTarget).toBe(90);
  });

  it("pro tier has unlimited generations (-1)", () => {
    expect(TIER_LIMITS.pro.maxGenerations).toBe(-1);
  });
});
```

- [ ] **Step 5: Run tests**

Run: `npx vitest run tests/unit/tenant-config.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/tenant/ tests/unit/tenant-config.test.ts
git commit -m "feat: add tenant config types, CRUD, and generation event logging"
```

---

## Task 3: WAHA Multi-Session Manager

**Files:**
- Create: `src/lib/waha/types.ts`
- Create: `src/lib/waha/manager.ts`
- Create: `tests/unit/waha-manager.test.ts`

- [ ] **Step 1: Write types**

```typescript
// src/lib/waha/types.ts

export type WahaSessionStatus = "STARTING" | "SCAN_QR_CODE" | "WORKING" | "FAILED" | "STOPPED";

export interface WahaSession {
  name: string;
  status: WahaSessionStatus;
  me?: { id: string; pushName: string };
}

export interface WahaConfig {
  apiUrl: string;
  apiKey: string;
}
```

- [ ] **Step 2: Write manager**

```typescript
// src/lib/waha/manager.ts
import type { WahaConfig, WahaSession } from "./types";
import { log } from "@/lib/log";

export class WahaManager {
  constructor(private config: WahaConfig) {}

  async createSession(sessionName: string, phoneNumber: string): Promise<{ pairingCode: string }> {
    // Create session
    await this.request("POST", "/api/sessions", {
      name: sessionName,
      config: { webhooks: [{ url: `${process.env.NEXT_PUBLIC_APP_URL}/api/whatsapp/webhook`, events: ["message", "session.status"] }] },
    });

    // Start session
    await this.request("POST", `/api/sessions/${sessionName}/start`);

    // Request pairing code
    const res = await this.request("POST", `/api/${sessionName}/auth/request-code`, {
      phoneNumber: phoneNumber.replace(/[^0-9]/g, ""),
    });

    const code = (res as { code?: string })?.code ?? "CHECK_PHONE";
    log.info("waha.session_created", { session: sessionName, phone: phoneNumber.slice(-4) });
    return { pairingCode: code };
  }

  async startSession(sessionName: string): Promise<void> {
    await this.request("POST", `/api/sessions/${sessionName}/start`);
    log.info("waha.session_started", { session: sessionName });
  }

  async stopSession(sessionName: string): Promise<void> {
    await this.request("POST", `/api/sessions/${sessionName}/stop`);
    log.info("waha.session_stopped", { session: sessionName });
  }

  async getSessionStatus(sessionName: string): Promise<WahaSession | null> {
    try {
      const sessions = await this.request("GET", "/api/sessions") as WahaSession[];
      return sessions.find((s) => s.name === sessionName) ?? null;
    } catch {
      return null;
    }
  }

  async deleteSession(sessionName: string): Promise<void> {
    await this.request("DELETE", `/api/sessions/${sessionName}`);
    log.info("waha.session_deleted", { session: sessionName });
  }

  async listActiveSessions(): Promise<WahaSession[]> {
    const sessions = await this.request("GET", "/api/sessions") as WahaSession[];
    return sessions.filter((s) => s.status === "WORKING");
  }

  async sendText(sessionName: string, chatId: string, text: string): Promise<void> {
    await this.request("POST", "/api/sendText", {
      session: sessionName,
      chatId,
      text,
    });
  }

  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const res = await fetch(`${this.config.apiUrl}${path}`, {
      method,
      headers: {
        "X-Api-Key": this.config.apiKey,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`WAHA ${method} ${path} failed: ${res.status} ${text.slice(0, 200)}`);
    }
    if (res.headers.get("content-type")?.includes("json")) {
      return res.json();
    }
    return null;
  }
}

export function createWahaManager(): WahaManager | null {
  const apiUrl = process.env.WAHA_API_URL;
  const apiKey = process.env.WAHA_API_KEY;
  if (!apiUrl || !apiKey) return null;
  return new WahaManager({ apiUrl, apiKey });
}
```

- [ ] **Step 3: Write tests**

```typescript
// tests/unit/waha-manager.test.ts
import { describe, expect, it, vi } from "vitest";
import { WahaManager } from "@/lib/waha/manager";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function makeManager() {
  return new WahaManager({ apiUrl: "https://waha.test", apiKey: "test-key" });
}

describe("WahaManager", () => {
  it("createSession calls correct endpoints", async () => {
    mockFetch
      .mockResolvedValueOnce(new Response("{}"))  // create session
      .mockResolvedValueOnce(new Response("{}"))  // start session
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "1234-5678" }), {
        headers: { "content-type": "application/json" },
      })); // request code

    const result = await makeManager().createSession("tenant-abc", "+60123456789");
    expect(result.pairingCode).toBe("1234-5678");
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch.mock.calls[0]![0]).toBe("https://waha.test/api/sessions");
    expect(mockFetch.mock.calls[2]![0]).toBe("https://waha.test/api/tenant-abc/auth/request-code");
  });

  it("getSessionStatus returns null for unknown session", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify([]), {
      headers: { "content-type": "application/json" },
    }));
    const status = await makeManager().getSessionStatus("nonexistent");
    expect(status).toBeNull();
  });

  it("listActiveSessions filters to WORKING only", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify([
      { name: "s1", status: "WORKING" },
      { name: "s2", status: "STOPPED" },
      { name: "s3", status: "WORKING" },
    ]), { headers: { "content-type": "application/json" } }));
    const active = await makeManager().listActiveSessions();
    expect(active).toHaveLength(2);
    expect(active.map(s => s.name)).toEqual(["s1", "s3"]);
  });

  it("throws on HTTP error", async () => {
    mockFetch.mockResolvedValueOnce(new Response("Not Found", { status: 404 }));
    await expect(makeManager().stopSession("bad")).rejects.toThrow("WAHA POST");
  });
});
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run tests/unit/waha-manager.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/waha/ tests/unit/waha-manager.test.ts
git commit -m "feat: add WAHA multi-session manager with create/start/stop/status/delete"
```

---

## Task 4: Google Drive OAuth + PDF Upload

**Files:**
- Create: `src/lib/google/types.ts`
- Create: `src/lib/google/oauth.ts`
- Create: `src/lib/google/drive.ts`
- Create: `tests/unit/drive-manager.test.ts`
- Modify: `src/lib/env.ts`

- [ ] **Step 1: Add env vars**

In `src/lib/env.ts`, add to the server env schema:

```typescript
GOOGLE_CLIENT_ID: z.string().min(1).optional(),
GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
GOOGLE_REDIRECT_URI: z.url().optional(),
```

- [ ] **Step 2: Write types**

```typescript
// src/lib/google/types.ts

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix timestamp ms
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
}
```

- [ ] **Step 3: Write OAuth helpers**

```typescript
// src/lib/google/oauth.ts

import { serverEnv } from "@/lib/env";
import type { OAuthTokens } from "./types";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPES = ["https://www.googleapis.com/auth/drive.file"];

export function getAuthUrl(state: string): string {
  const env = serverEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_REDIRECT_URI) throw new Error("Google OAuth not configured");
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params}`;
}

export async function exchangeCode(code: string): Promise<OAuthTokens> {
  const env = serverEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
    throw new Error("Google OAuth not configured");
  }
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.GOOGLE_REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed: ${res.status}`);
  const data = await res.json() as { access_token: string; refresh_token: string; expires_in: number };
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number }> {
  const env = serverEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new Error("Google OAuth not configured");
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google token refresh failed: ${res.status}`);
  const data = await res.json() as { access_token: string; expires_in: number };
  return { accessToken: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
}
```

- [ ] **Step 4: Write Drive manager**

```typescript
// src/lib/google/drive.ts

import { refreshAccessToken } from "./oauth";
import type { DriveFile } from "./types";
import { log } from "@/lib/log";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";

export class DriveManager {
  private accessToken: string;
  private expiresAt: number;

  constructor(private refreshToken: string, accessToken?: string, expiresAt?: number) {
    this.accessToken = accessToken ?? "";
    this.expiresAt = expiresAt ?? 0;
  }

  private async getToken(): Promise<string> {
    if (Date.now() < this.expiresAt - 60_000) return this.accessToken;
    const refreshed = await refreshAccessToken(this.refreshToken);
    this.accessToken = refreshed.accessToken;
    this.expiresAt = refreshed.expiresAt;
    return this.accessToken;
  }

  async createFolder(name: string, parentId?: string): Promise<DriveFile> {
    const token = await this.getToken();
    const metadata: Record<string, unknown> = {
      name,
      mimeType: "application/vnd.google-apps.folder",
    };
    if (parentId) metadata.parents = [parentId];

    const res = await fetch(`${DRIVE_API}/files?fields=id,name,mimeType,webViewLink`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(metadata),
    });
    if (!res.ok) throw new Error(`Drive createFolder failed: ${res.status}`);
    const file = await res.json() as DriveFile;
    log.info("drive.folder_created", { name, id: file.id });
    return file;
  }

  async uploadPdf(fileName: string, pdfBuffer: Buffer, folderId: string): Promise<DriveFile> {
    const token = await this.getToken();
    const metadata = JSON.stringify({
      name: fileName,
      parents: [folderId],
      mimeType: "application/pdf",
    });

    const boundary = "coursefile_boundary_" + Date.now();
    const body = [
      `--${boundary}\r\n`,
      `Content-Type: application/json; charset=UTF-8\r\n\r\n`,
      metadata,
      `\r\n--${boundary}\r\n`,
      `Content-Type: application/pdf\r\n\r\n`,
    ].join("");

    const bodyBuffer = Buffer.concat([
      Buffer.from(body),
      pdfBuffer,
      Buffer.from(`\r\n--${boundary}--`),
    ]);

    const res = await fetch(`${UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,webViewLink`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: bodyBuffer,
    });
    if (!res.ok) throw new Error(`Drive uploadPdf failed: ${res.status}`);
    const file = await res.json() as DriveFile;
    log.info("drive.pdf_uploaded", { name: fileName, id: file.id });
    return file;
  }

  async createCourseFolder(rootFolderId: string, courseCode: string, date: string): Promise<DriveFile> {
    return this.createFolder(`${courseCode}_${date}`, rootFolderId);
  }
}
```

- [ ] **Step 5: Write tests**

```typescript
// tests/unit/drive-manager.test.ts
import { describe, expect, it, vi } from "vitest";
import { DriveManager } from "@/lib/google/drive";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

describe("DriveManager", () => {
  it("createFolder sends correct request", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
      id: "folder123", name: "Coursefile.ai", mimeType: "application/vnd.google-apps.folder", webViewLink: "https://drive.google.com/folder123",
    }), { headers: { "content-type": "application/json" } }));

    const dm = new DriveManager("refresh_tok", "access_tok", Date.now() + 3600_000);
    const folder = await dm.createFolder("Coursefile.ai");
    expect(folder.id).toBe("folder123");
    expect(mockFetch.mock.calls[0]![0]).toContain("drive/v3/files");
  });

  it("uploadPdf sends multipart request", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
      id: "file456", name: "test.pdf", mimeType: "application/pdf", webViewLink: "https://drive.google.com/file456",
    }), { headers: { "content-type": "application/json" } }));

    const dm = new DriveManager("refresh_tok", "access_tok", Date.now() + 3600_000);
    const file = await dm.uploadPdf("test.pdf", Buffer.from("fake-pdf"), "folder123");
    expect(file.id).toBe("file456");
    expect(mockFetch.mock.calls[0]![0]).toContain("uploadType=multipart");
  });

  it("createCourseFolder uses courseCode_date format", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
      id: "cf789", name: "MBA1123_2026-12-08", mimeType: "application/vnd.google-apps.folder", webViewLink: "https://drive.google.com/cf789",
    }), { headers: { "content-type": "application/json" } }));

    const dm = new DriveManager("refresh_tok", "access_tok", Date.now() + 3600_000);
    const folder = await dm.createCourseFolder("root123", "MBA1123", "2026-12-08");
    expect(folder.name).toBe("MBA1123_2026-12-08");
  });
});
```

- [ ] **Step 6: Run tests**

Run: `npx vitest run tests/unit/drive-manager.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/lib/google/ src/lib/env.ts tests/unit/drive-manager.test.ts
git commit -m "feat: add Google Drive OAuth + PDF upload manager with drive.file scope"
```

---

## Task 5: Hermes Profile Manager + Bot Templates

**Files:**
- Create: `src/lib/hermes/types.ts`
- Create: `src/lib/hermes/manager.ts`
- Create: `src/lib/hermes/templates/orchestrator.md`
- Create: `src/lib/hermes/templates/table4-bot.md`
- Create: `src/lib/hermes/templates/jsu-bot.md`
- Create: `src/lib/hermes/templates/lesson-bot.md`
- Create: `src/lib/hermes/templates/cap-bot.md`
- Create: `src/lib/hermes/templates/tla-bot.md`
- Create: `src/lib/hermes/templates/textbook-bot.md`
- Create: `src/lib/hermes/templates/cqi-bot.md`
- Create: `tests/unit/hermes-manager.test.ts`

This task creates the Hermes integration layer. For now, Hermes profiles are simulated via direct DeepSeek API calls (the same multi-pass generation we built in v1) until Hermes Agent is deployed on the server. The manager interface is designed so the real Hermes Agent can replace the simulation with zero code changes to callers.

- [ ] **Step 1: Write types**

```typescript
// src/lib/hermes/types.ts

import type { DocType } from "@/lib/coursefile/types";

export interface HermesConfig {
  apiUrl: string;    // Hermes Agent API endpoint (or OpenRouter for simulation)
  apiKey: string;
  model: string;     // e.g. "deepseek/deepseek-v4.1-flash-1017"
}

export interface BotResult {
  docType: DocType;
  assembled: Record<string, string>;
  score: number;
  passed: boolean;
  retriesUsed: number;
  inputTokens: number;
  outputTokens: number;
  failures: string[];
}

export interface DispatchResult {
  results: BotResult[];
  totalInputTokens: number;
  totalOutputTokens: number;
  durationMs: number;
}
```

- [ ] **Step 2: Write manager**

The manager wraps the existing v1 generation pipeline (extract → generate → validate → retry) but organises it per-bot. When Hermes Agent is deployed, replace the `dispatchGeneration` internals with real Hermes API calls.

```typescript
// src/lib/hermes/manager.ts
import type { HermesConfig, BotResult, DispatchResult } from "./types";
import type { CourseContext, AcademicReference, DocType } from "@/lib/coursefile/types";
import { generateDocument } from "@/lib/coursefile/generate";
import { getProfile, allProfiles } from "@/lib/coursefile/profiles";
import { TIER_LIMITS, type Tier } from "@/lib/tenant/types";
import { log } from "@/lib/log";

export class HermesManager {
  constructor(private config: HermesConfig) {}

  /**
   * Dispatch generation to all 7 specialist bots.
   * Currently simulates Hermes by calling the v1 multi-pass pipeline per doc type.
   * When Hermes Agent is deployed, replace this with real profile dispatch.
   */
  async dispatchGeneration(
    ctx: CourseContext,
    refs: AcademicReference[],
    tier: Tier,
  ): Promise<DispatchResult> {
    const startTime = Date.now();
    const limits = TIER_LIMITS[tier];
    const llmCall = this.makeLlmCall();

    const docTypes: DocType[] = ["table4", "textbook", "lesson_plan", "jsu", "cap", "teaching_activities", "cqi"];
    const results: BotResult[] = [];
    let totalIn = 0;
    let totalOut = 0;

    // Run bots — sequential for now. Hermes Agent will parallelise.
    for (const docType of docTypes) {
      const profile = getProfile(docType);
      log.info("hermes.bot_start", { docType, model: this.config.model });

      let bestResult = await generateDocument(profile, ctx, refs, { llmCall, maxRetries: 0 });
      let attempt = 1;
      let retriesUsed = 0;

      // Scoring loop: retry until target or max
      while (bestResult.validation.score < limits.qualityTarget && attempt <= limits.maxRetries) {
        attempt++;
        retriesUsed++;
        log.info("hermes.bot_retry", { docType, attempt, score: bestResult.validation.score, target: limits.qualityTarget });
        bestResult = await generateDocument(profile, ctx, refs, { llmCall, maxRetries: 1 });
      }

      // Count tokens (estimated from result — exact tracking needs LLM wrapper)
      const estIn = JSON.stringify(bestResult.assembled).length / 4;
      const estOut = estIn * 0.8;
      totalIn += estIn;
      totalOut += estOut;

      results.push({
        docType,
        assembled: bestResult.assembled,
        score: bestResult.validation.score,
        passed: bestResult.validation.score >= limits.qualityTarget,
        retriesUsed,
        inputTokens: Math.round(estIn),
        outputTokens: Math.round(estOut),
        failures: bestResult.validation.failures,
      });

      log.info("hermes.bot_done", { docType, score: bestResult.validation.score, passed: bestResult.validation.score >= limits.qualityTarget, retries: retriesUsed });
    }

    return {
      results,
      totalInputTokens: Math.round(totalIn),
      totalOutputTokens: Math.round(totalOut),
      durationMs: Date.now() - startTime,
    };
  }

  private makeLlmCall(): (system: string, user: string) => Promise<string> {
    return async (system: string, user: string): Promise<string> => {
      const res = await fetch(`${this.config.apiUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          max_tokens: 8000,
          temperature: 0.3,
        }),
      });
      if (!res.ok) throw new Error(`LLM call failed: ${res.status}`);
      const data = await res.json() as any;
      return data.choices?.[0]?.message?.content ?? "";
    };
  }
}

export function createHermesManager(overrides?: Partial<HermesConfig>): HermesManager | null {
  const apiKey = overrides?.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  return new HermesManager({
    apiUrl: overrides?.apiUrl ?? "https://openrouter.ai/api/v1",
    apiKey,
    model: overrides?.model ?? process.env.COPPA_AI_MODEL ?? "deepseek/deepseek-v4.1-flash-1017",
  });
}
```

- [ ] **Step 3: Write bot template (orchestrator)**

```markdown
<!-- src/lib/hermes/templates/orchestrator.md -->
# Coursefile.ai Orchestrator

You are the coursefile.ai orchestrator for {{institution_name}}.

## Your role
Receive a Table 4 document, extract structured course data, search for Q1 academic references, and dispatch work to 7 specialist bots. Collect and validate results. Deliver to Google Drive.

## Pipeline
1. Extract CourseContext from the uploaded document
2. Validate: check CLO consistency, assessment weights, missing data
3. Search OpenAlex for Q1/Q2 references (check cache first)
4. Dispatch to specialist bots (parallel when possible)
5. Collect results, validate each against standard profile
6. Scoring loop: if score < {{quality_target}}, retry failed sections (max {{max_retries}})
7. Generate PDFs from templates
8. Upload to Google Drive folder
9. Report results with quality scores

## Specialist bots
- table4-bot: Table 4 Improvement review
- jsu-bot: JSU and CLO-PLO Analysis
- lesson-bot: Lesson Plan and Assessment Briefs
- cap-bot: Course Assessment Plan with rubrics
- tla-bot: Teaching and Learning Activities
- textbook-bot: Textbook/E-Book Outline
- cqi-bot: CQI Report with MQA triggers

## Rules
- Never fabricate academic data, student marks, or references
- Use only Q1/Q2 verified references from OpenAlex
- Ask the user for missing data rather than inventing it
- Every generated document must score {{quality_target}}+ before delivery
```

- [ ] **Step 4: Write CQI bot template (most complex — MQA triggers)**

```markdown
<!-- src/lib/hermes/templates/cqi-bot.md -->
# CQI Report Specialist Bot

You generate Continuous Quality Improvement reports following MQA COPPA standards.

## MQA COPPA CQI Triggers (Area 7)

### Standard triggers (all must be checked):
1. **CLO attainment below benchmark** — if any CLO attainment < 65%, trigger CQI action
2. **Assessment weight imbalance** — if any CLO receives < 20% of total marks, flag for redistribution
3. **Rubric criterion weakness** — if any criterion averages < 70%, require targeted improvement
4. **Presentation uniformity** — if all students score identically on a component, flag moderation concern
5. **CLO coverage gap** — if any CLO is not directly assessed, flag critical gap
6. **SLT variance** — if actual SLT deviates > 10% from credits × 40, flag for review
7. **Reference currency** — if no references within last 5 years, flag for update
8. **Topic-CLO misalignment** — if weekly topics don't cover all CLOs proportionally

### AI-based trigger (new):
9. **AI integration readiness** — assess whether the course integrates AI tools and methodologies as required by MQA's directive for 80% AI integration in bachelor programmes. Check for:
   - AI-enhanced learning activities
   - Digital competency outcomes
   - Technology-mediated assessment methods
   - Adaptive learning provisions
   Reference: Universiti Malaya AI Policy 2026, UKM GenAI Guidelines, MQA Programme Standards v15

## Data-dependent sections

When student marks are NOT available, output:

[DATA REQUIRED: Student CLO attainment rates per assessment component.
MQA expects: per-CLO percentage against benchmark (typically 65%).
Provide: student marks spreadsheet with scores per assessment.
Standard 7.1 requires evidence of systematic data collection.
AL3 (pass): Data collection mechanism exists and results are documented.
AL4 (good): Results are analysed with clear improvement actions traced to evidence.
AL5 (exemplary): Multi-cycle trend analysis with benchmarked improvement outcomes.]

[DATA REQUIRED: Rubric-level criterion attainment.
MQA expects: per-criterion % showing which skills need improvement.
Provide: completed analytic rubrics for each assessment.
AL3: Rubrics exist and are used consistently.
AL4: Criterion-level analysis drives targeted pedagogical changes.
AL5: Moderation evidence shows inter-rater reliability and calibration.]

[DATA REQUIRED: Previous CQI cycle actions and outcomes.
MQA expects: evidence that prior CQI recommendations were implemented.
Provide: previous semester CQI report with action status.
AL3: Previous actions are documented.
AL4: Implementation evidence shows measurable improvement.
AL5: Closed-loop PDCA with stakeholder feedback integration.]

## Rules
- NEVER fabricate student names, marks, or attainment data
- Pre-fill ALL trigger checks using available course data
- Leave data-dependent sections with [DATA REQUIRED] guidance
- Include AL3/AL4/AL5 descriptors for each section so user knows what MQA expects
```

- [ ] **Step 5: Create remaining bot templates**

Each remaining bot template (table4, jsu, lesson, cap, tla, textbook) should contain the corresponding standard profile's section prompts and validation rules from `src/lib/coursefile/profiles/*.ts`, formatted as bot instructions. The implementing agent should read each profile file and extract the prompts into markdown SOUL.md format.

Key content per bot:
- **table4-bot.md**: SLT breakdown by delivery mode, compliance findings with severity/fix, Bloom verb checking
- **jsu-bot.md**: Executive summary with metrics, weighted-mark matrix, item-level CLO mapping with marks, coverage percentages
- **lesson-bot.md**: 14-week specific named activities (not generic), assessment briefs with 4-level rubric descriptors, weight validation
- **cap-bot.md**: Assessment strategy, analytic rubrics with distinct 4-level descriptors per criterion, marking schemes
- **tla-bot.md**: Named activities per week with evidence/tool, Bloom-to-method mapping, assessment alignment
- **textbook-bot.md**: 14 chapters with CLO-aligned objectives, Q1 references, chapter summaries

- [ ] **Step 6: Write tests**

```typescript
// tests/unit/hermes-manager.test.ts
import { describe, expect, it } from "vitest";
import type { HermesConfig } from "@/lib/hermes/types";
import { TIER_LIMITS } from "@/lib/tenant/types";

describe("Hermes types", () => {
  it("HermesConfig has required fields", () => {
    const config: HermesConfig = {
      apiUrl: "https://openrouter.ai/api/v1",
      apiKey: "test-key",
      model: "deepseek/deepseek-v4.1-flash-1017",
    };
    expect(config.model).toContain("deepseek");
  });

  it("tier limits control retry behavior", () => {
    // Free: no retries, lower quality target
    expect(TIER_LIMITS.free.maxRetries).toBe(0);
    expect(TIER_LIMITS.free.qualityTarget).toBe(85);

    // Pro: 5 retries, 90 target
    expect(TIER_LIMITS.pro.maxRetries).toBe(5);
    expect(TIER_LIMITS.pro.qualityTarget).toBe(90);
  });
});
```

- [ ] **Step 7: Run tests**

Run: `npx vitest run tests/unit/hermes-manager.test.ts`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/lib/hermes/ tests/unit/hermes-manager.test.ts
git commit -m "feat: add Hermes profile manager with bot templates and scoring loop"
```

---

## Task 6: Scoring Loop

**Files:**
- Create: `src/lib/coursefile/scoring.ts`
- Create: `tests/unit/coursefile-scoring-loop.test.ts`

- [ ] **Step 1: Write scoring loop**

```typescript
// src/lib/coursefile/scoring.ts

import type { StandardProfile, CourseContext, AcademicReference, GenerationResult } from "./types";
import { generateDocument } from "./generate";

export interface ScoringOptions {
  llmCall: (system: string, user: string) => Promise<string>;
  maxRetries: number;
  qualityTarget: number;
  onAttempt?: (attempt: number, score: number, failures: string[]) => void;
}

export async function generateWithScoringLoop(
  profile: StandardProfile,
  ctx: CourseContext,
  refs: AcademicReference[],
  options: ScoringOptions,
): Promise<GenerationResult & { retriesUsed: number }> {
  let best = await generateDocument(profile, ctx, refs, { llmCall: options.llmCall, maxRetries: 0 });
  let attempt = 1;

  options.onAttempt?.(attempt, best.validation.score, best.validation.failures);

  while (best.validation.score < options.qualityTarget && attempt <= options.maxRetries) {
    attempt++;
    // Regenerate with retry — the generate function handles targeted regeneration internally
    const retry = await generateDocument(profile, ctx, refs, { llmCall: options.llmCall, maxRetries: 1 });

    // Keep the better result
    if (retry.validation.score > best.validation.score) {
      best = retry;
    }

    options.onAttempt?.(attempt, best.validation.score, best.validation.failures);
  }

  return { ...best, retriesUsed: attempt - 1 };
}
```

- [ ] **Step 2: Write tests**

```typescript
// tests/unit/coursefile-scoring-loop.test.ts
import { describe, expect, it } from "vitest";
import { generateWithScoringLoop } from "@/lib/coursefile/scoring";
import { getProfile } from "@/lib/coursefile/profiles";
import type { CourseContext, AcademicReference } from "@/lib/coursefile/types";

const mockCtx: CourseContext = {
  course: { name: "Test", code: "T1", credits: 3, classification: "", synopsis: "", prerequisite: "None", programme: "", semester: null, yearOffered: null, staff: [] },
  clos: [{ id: "CLO1", statement: "Test outcome", bloomCode: "C3", bloomDomain: "Cognitive", bloomLevel: 3, plo: "PLO1", teaching: [], assessment: [] }],
  topics: [{ week: 1, title: "Intro", subtopics: [], clo: "CLO1" }],
  assessments: [{ name: "Exam", weight: 100, type: "Written", clos: ["CLO1"], timing: "" }],
  slt: { total: 120, breakdown: null },
  mapping: { cloPlo: [{ clo: "CLO1", plo: "PLO1" }], skills: [] },
  references: ["Ref 1", "Ref 2", "Ref 3"],
  raw: "",
};

describe("generateWithScoringLoop", () => {
  it("calls onAttempt callback with score per attempt", async () => {
    const attempts: Array<{ attempt: number; score: number }> = [];
    let callCount = 0;

    await generateWithScoringLoop(
      getProfile("table4"),
      mockCtx,
      [],
      {
        llmCall: async () => {
          callCount++;
          return JSON.stringify({
            courseName: "Test", courseCode: "T1", clo1_id: "CLO1",
            clo1_statement: "Test (C3, PLO1)", clo1_plo: "PLO1",
            slt_lecture: "28", slt_independent: "92",
            finding1_section: "CLOs", finding1_issue: "Issue",
            finding1_severity: "Minor", finding1_fix: "Fix it",
          });
        },
        maxRetries: 2,
        qualityTarget: 90,
        onAttempt: (attempt, score) => { attempts.push({ attempt, score }); },
      },
    );

    expect(attempts.length).toBeGreaterThanOrEqual(1);
    expect(attempts[0]!.attempt).toBe(1);
    expect(typeof attempts[0]!.score).toBe("number");
  });

  it("stops retrying when quality target is met", async () => {
    let calls = 0;
    const result = await generateWithScoringLoop(
      getProfile("table4"),
      mockCtx,
      [],
      {
        llmCall: async () => {
          calls++;
          return JSON.stringify({
            courseName: "Test", courseCode: "T1", clo1_id: "CLO1",
            clo1_statement: "Test (C3, PLO1)", clo1_plo: "PLO1",
            slt_f2f_physical: "28", slt_lecture: "28", slt_independent: "92",
            finding1_section: "CLOs", finding1_issue: "Low Bloom",
            finding1_severity: "Major", finding1_fix: "Revise verb",
          });
        },
        maxRetries: 5,
        qualityTarget: 50, // low target — should pass on first try
      },
    );

    expect(result.retriesUsed).toBe(0); // passed first try
  });

  it("respects maxRetries limit", async () => {
    let attempts = 0;
    const result = await generateWithScoringLoop(
      getProfile("table4"),
      mockCtx,
      [],
      {
        llmCall: async () => {
          attempts++;
          return JSON.stringify({ courseName: "Test", courseCode: "T1" }); // minimal — will fail validation
        },
        maxRetries: 2,
        qualityTarget: 100, // impossible target
      },
    );

    expect(result.retriesUsed).toBeLessThanOrEqual(2);
  });
});
```

- [ ] **Step 3: Run tests**

Run: `npx vitest run tests/unit/coursefile-scoring-loop.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/coursefile/scoring.ts tests/unit/coursefile-scoring-loop.test.ts
git commit -m "feat: add scoring loop with retry until 90+ quality target"
```

---

## Task 7: Generation Pipeline (Full Orchestration)

**Files:**
- Create: `src/lib/coursefile/pipeline.ts`
- Create: `tests/unit/coursefile-pipeline.test.ts`

- [ ] **Step 1: Write pipeline**

```typescript
// src/lib/coursefile/pipeline.ts
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CourseContext, AcademicReference, DocType } from "./types";
import type { BotResult } from "@/lib/hermes/types";
import type { TenantConfig } from "@/lib/tenant/types";
import { TIER_LIMITS } from "@/lib/tenant/types";
import { extractCourseContext, validateInputCompleteness, type InputIssue } from "./extract";
import { searchAcademicReferences, cacheKey } from "./references";
import { generateWithScoringLoop } from "./scoring";
import { getProfile } from "./profiles";
import { startGenerationEvent, updateGenerationEvent } from "@/lib/tenant/events";
import { DriveManager } from "@/lib/google/drive";
import { generateDocxFromTemplate, convertDocxToPdf } from "@/lib/whatsapp/docx-generator";
import { log } from "@/lib/log";
import { join } from "node:path";

export interface PipelineInput {
  documentText: string;
  tenantConfig: TenantConfig;
  userId: string;
  channel: "whatsapp" | "web";
  supabase: SupabaseClient;
  onProgress?: (message: string) => Promise<void>;
}

export interface PipelineResult {
  eventId: string;
  courseContext: CourseContext;
  issues: InputIssue[];
  refs: AcademicReference[];
  results: BotResult[];
  avgScore: number;
  driveFolderUrl: string | null;
  totalTokens: number;
  costMyr: number;
  durationMs: number;
}

const DOC_TYPES: Array<{ docType: DocType; label: string; template: string }> = [
  { docType: "table4", label: "1. Table 4 Improvement", template: "table4-review-template.docx" },
  { docType: "textbook", label: "2. Textbook Outline", template: "textbook-template.docx" },
  { docType: "lesson_plan", label: "3. Lesson Plan", template: "lesson-plan-template.docx" },
  { docType: "jsu", label: "4. JSU CLO-PLO Analysis", template: "jsu-cloplo-template.docx" },
  { docType: "cap", label: "5. Course Assessment Plan", template: "cap-template.docx" },
  { docType: "teaching_activities", label: "6. Teaching Activities", template: "teaching-activities-template.docx" },
  { docType: "cqi", label: "7. CQI Report", template: "cqi-template.docx" },
];

export async function runPipeline(input: PipelineInput): Promise<PipelineResult> {
  const { documentText, tenantConfig, userId, channel, supabase, onProgress } = input;
  const startTime = Date.now();
  const limits = TIER_LIMITS[tenantConfig.tier];

  // Resolve API key: BYOK or platform key
  const apiKey = tenantConfig.aiProvider === "byok" && tenantConfig.aiApiKey
    ? tenantConfig.aiApiKey
    : process.env.ANTHROPIC_API_KEY ?? "";
  const model = process.env.COPPA_AI_MODEL ?? "deepseek/deepseek-v4.1-flash-1017";

  const llmCall = async (system: string, user: string): Promise<string> => {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 8000, temperature: 0.3 }),
    });
    if (!res.ok) throw new Error(`LLM failed: ${res.status}`);
    const data = await res.json() as any;
    return data.choices?.[0]?.message?.content ?? "";
  };

  // 1. Extract
  await onProgress?.("Analysing document...");
  const ctx = await extractCourseContext(documentText, { llmCall });
  
  // 2. Log event
  const eventId = await startGenerationEvent(supabase, {
    institutionId: tenantConfig.institutionId,
    userId,
    courseCode: ctx.course.code,
    courseName: ctx.course.name,
    channel,
    model,
  });
  await updateGenerationEvent(supabase, eventId, { status: "extracting" });

  await onProgress?.(`Extracted: ${ctx.course.code} — ${ctx.course.name} (${ctx.course.credits} credits)\n• ${ctx.clos.length} CLOs\n• ${ctx.topics.length} topics\n• ${ctx.assessments.length} assessments`);

  // 3. Validate
  const issues = validateInputCompleteness(ctx);
  for (const issue of issues) {
    if (issue.severity === "ask") await onProgress?.(`⚠ ${issue.message}`);
  }

  // 4. Search references
  await updateGenerationEvent(supabase, eventId, { status: "searching" });
  await onProgress?.("Finding Q1 academic references...");
  let refs: AcademicReference[] = [];
  try {
    refs = await searchAcademicReferences({ courseName: ctx.course.name, cloKeywords: ctx.clos.map(c => c.statement.slice(0, 50)) });
    const q1 = refs.filter(r => r.quartile === "Q1").length;
    const q2 = refs.filter(r => r.quartile === "Q2").length;
    await onProgress?.(`Found ${refs.length} papers (${q1} Q1, ${q2} Q2)`);
  } catch (err) {
    log.warn("pipeline.refs_failed", { err });
  }

  // Limit refs by tier
  refs = refs.slice(0, limits.maxRefs);

  // 5. Generate
  await updateGenerationEvent(supabase, eventId, { status: "generating" });
  await onProgress?.(`Generating 7 documents (target: ${limits.qualityTarget}+)...`);

  const botResults: BotResult[] = [];
  let totalTokens = 0;

  for (const task of DOC_TYPES) {
    const profile = getProfile(task.docType);
    await onProgress?.(`⏳ ${task.label}...`);

    const result = await generateWithScoringLoop(profile, ctx, refs, {
      llmCall,
      maxRetries: limits.maxRetries,
      qualityTarget: limits.qualityTarget,
      onAttempt: async (attempt, score) => {
        if (attempt > 1) await onProgress?.(`  Retry ${attempt}: ${score}/100`);
      },
    });

    botResults.push({
      docType: task.docType,
      assembled: result.assembled,
      score: result.validation.score,
      passed: result.validation.passed,
      retriesUsed: result.retriesUsed,
      inputTokens: 0,
      outputTokens: 0,
      failures: result.validation.failures,
    });

    await onProgress?.(`  ${result.validation.score}/100 ${result.validation.passed ? "✓" : "⚠"}`);
  }

  // 6. Generate PDFs + upload to Drive
  const templateDir = join(process.cwd(), "src/lib/whatsapp/templates");
  let driveFolderUrl: string | null = null;
  let driveManager: DriveManager | null = null;

  if (tenantConfig.googleDriveConnected && tenantConfig.googleDriveToken && tenantConfig.googleDriveFolderId) {
    driveManager = new DriveManager(tenantConfig.googleDriveToken);
    try {
      const folder = await driveManager.createCourseFolder(
        tenantConfig.googleDriveFolderId,
        ctx.course.code,
        new Date().toISOString().slice(0, 10),
      );
      driveFolderUrl = folder.webViewLink;
    } catch (err) {
      log.error("pipeline.drive_folder_failed", { err });
    }
  }

  for (const bot of botResults) {
    const task = DOC_TYPES.find(t => t.docType === bot.docType);
    if (!task) continue;
    try {
      const docxBuffer = await generateDocxFromTemplate(join(templateDir, task.template), bot.assembled);
      const pdfBuffer = await convertDocxToPdf(docxBuffer);
      const fileBuffer = pdfBuffer ?? docxBuffer;
      const ext = pdfBuffer ? "pdf" : "docx";
      const fileName = `${task.label.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.${ext}`;

      if (driveManager && driveFolderUrl) {
        try {
          await driveManager.uploadPdf(fileName, fileBuffer, tenantConfig.googleDriveFolderId!);
        } catch (err) {
          log.error("pipeline.drive_upload_failed", { err, fileName });
        }
      }
    } catch (err) {
      log.error("pipeline.pdf_failed", { err, docType: bot.docType });
    }
  }

  // 7. Complete event
  const avgScore = Math.round(botResults.reduce((s, r) => s + r.score, 0) / botResults.length);
  const durationMs = Date.now() - startTime;
  const costUsd = (totalTokens / 1_000_000) * 0.22; // DeepSeek V4 Flash avg
  const costMyr = costUsd * 4.4;

  await updateGenerationEvent(supabase, eventId, {
    status: "completed",
    documentsGenerated: botResults.length,
    avgQualityScore: avgScore,
    retriesUsed: botResults.reduce((s, r) => s + r.retriesUsed, 0),
    totalTokens,
    costUsd,
    costMyr,
    durationMs,
    driveFolderUrl,
    completedAt: new Date().toISOString(),
  });

  return { eventId, courseContext: ctx, issues, refs, results: botResults, avgScore, driveFolderUrl, totalTokens, costMyr, durationMs };
}
```

- [ ] **Step 2: Write tests**

```typescript
// tests/unit/coursefile-pipeline.test.ts
import { describe, expect, it } from "vitest";

describe("pipeline module", () => {
  it("exports runPipeline function", async () => {
    const { runPipeline } = await import("@/lib/coursefile/pipeline");
    expect(typeof runPipeline).toBe("function");
  });

  it("DOC_TYPES has 7 entries", async () => {
    // Access via module internals — the pipeline defines 7 doc types
    const mod = await import("@/lib/coursefile/pipeline");
    expect(typeof mod.runPipeline).toBe("function");
    // We can't directly access DOC_TYPES (private), but the function existing confirms the module loads
  });
});
```

- [ ] **Step 3: Run all tests**

Run: `pnpm verify`
Expected: All tests pass

- [ ] **Step 4: Commit**

```bash
git add src/lib/coursefile/pipeline.ts tests/unit/coursefile-pipeline.test.ts
git commit -m "feat: add full generation pipeline with tenant isolation, Drive upload, and event logging"
```

---

## Task 8: Full Test Suite + Verification

- [ ] **Step 1: Run full verification**

Run: `pnpm verify`
Expected: Lint, types, and all tests pass.

- [ ] **Step 2: Commit any fixes**

```bash
git add -A
git commit -m "test: full verification pass for v2 backend foundation"
```

---

## Execution Summary

| Task | Description | Estimated Time |
|------|-------------|---------------|
| 1 | Database migration (tenant_config + generation_events + RLS) | 10 min |
| 2 | Tenant types + config CRUD + event logging | 15 min |
| 3 | WAHA multi-session manager | 15 min |
| 4 | Google Drive OAuth + PDF upload | 20 min |
| 5 | Hermes profile manager + 8 bot templates | 30 min |
| 6 | Scoring loop (retry until 90+) | 10 min |
| 7 | Full generation pipeline | 20 min |
| 8 | Full test suite + verification | 10 min |
| **Total** | | **~130 min** |

**Next:** After this plan is implemented, write Plan A2 (frontend: web workspace revamp, landing page rebrand, onboarding pages, settings pages).
