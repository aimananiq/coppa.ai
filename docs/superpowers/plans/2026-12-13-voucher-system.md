# Voucher Code System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone voucher code system that lets admins create redeemable codes granting free Basic or Pro subscriptions to demo users, developers, and testers.

**Architecture:** Two new DB tables (vouchers, voucher_redemptions). A `vouchers.ts` module handles validation and redemption, reusing the existing `activateSubscription()` for tier changes. Users redeem via API (`POST /api/subscription/redeem`), surfaced on the subscription page and onboarding form. Admins manage vouchers in `/workspace/admin/vouchers`.

**Tech Stack:** Supabase (Postgres + RLS), Next.js route handlers, Zod validation, M3 components.

**Spec:** `docs/superpowers/specs/2026-12-13-voucher-system-design.md`

---

## File Structure

### New files
| File | Responsibility |
|------|---------------|
| `supabase/migrations/20261213000000_vouchers.sql` | vouchers + voucher_redemptions tables + RLS |
| `src/lib/payment/vouchers.ts` | Voucher validation, redemption, CRUD, listing |
| `src/app/api/subscription/redeem/route.ts` | Redeem voucher API endpoint |
| `src/app/api/admin/vouchers/route.ts` | Admin: list + create vouchers |
| `src/app/api/admin/vouchers/[id]/route.ts` | Admin: update voucher status |
| `src/app/workspace/admin/vouchers/page.tsx` | Admin voucher management page |
| `src/app/workspace/settings/subscription/redeem-voucher.tsx` | Redeem input component |
| `tests/unit/vouchers.test.ts` | Unit tests for validation logic |

### Modified files
| File | Changes |
|------|---------|
| `src/app/workspace/settings/subscription/page.tsx` | Add RedeemVoucher component |
| `src/components/app/onboarding-form.tsx` | Add optional voucher code input |
| `src/app/workspace/admin/page.tsx` | Add Vouchers link to admin tools grid |

---

### Task 1: Database migration — voucher tables

**Files:**
- Create: `supabase/migrations/20261213000000_vouchers.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Voucher system: vouchers + voucher_redemptions
-- Spec: docs/superpowers/specs/2026-12-13-voucher-system-design.md §1

-- 1. Vouchers
create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  tier text not null check (tier in ('basic', 'pro')),
  duration_days integer,
  max_uses integer,
  uses_count integer not null default 0,
  label text not null default '',
  status text not null default 'active' check (status in ('active', 'disabled')),
  valid_until timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index idx_voucher_code on public.vouchers (upper(code));

alter table public.vouchers enable row level security;

-- Platform admins can manage vouchers (read handled by service client in admin routes)
-- No user-facing RLS needed — vouchers are accessed via service client only

-- 2. Voucher redemptions
create table public.voucher_redemptions (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.vouchers(id) on delete restrict,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  user_id uuid not null,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  redeemed_at timestamptz not null default now()
);

create index idx_vr_voucher on public.voucher_redemptions (voucher_id);
create index idx_vr_institution on public.voucher_redemptions (institution_id);
-- Prevent double-redemption per institution per voucher
create unique index idx_vr_unique_redemption on public.voucher_redemptions (voucher_id, institution_id);

alter table public.voucher_redemptions enable row level security;

-- Redemptions accessed via service client in API routes — no user-facing RLS needed
```

- [ ] **Step 2: Commit**

```bash
git add supabase/migrations/20261213000000_vouchers.sql
git commit -m "feat(db): add vouchers and voucher_redemptions tables"
```

---

### Task 2: Vouchers module — validation and redemption

**Files:**
- Create: `src/lib/payment/vouchers.ts`
- Create: `tests/unit/vouchers.test.ts`

- [ ] **Step 1: Write failing tests for voucher validation**

```typescript
// tests/unit/vouchers.test.ts
import { describe, it, expect } from "vitest";
import { validateVoucher, generateCode } from "@/lib/payment/vouchers";

describe("voucher validation", () => {
  const validVoucher = {
    id: "v1",
    code: "DEMO2026",
    tier: "pro" as const,
    durationDays: 90,
    maxUses: 50,
    usesCount: 3,
    label: "Demo",
    status: "active" as const,
    validUntil: "2027-12-31T23:59:59Z",
    createdBy: "u1",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  };

  it("accepts a valid voucher", () => {
    const result = validateVoucher(validVoucher, false);
    expect(result).toEqual({ valid: true });
  });

  it("rejects a disabled voucher", () => {
    const result = validateVoucher({ ...validVoucher, status: "disabled" }, false);
    expect(result).toEqual({ valid: false, reason: "voucher_invalid" });
  });

  it("rejects an expired voucher", () => {
    const result = validateVoucher({ ...validVoucher, validUntil: "2020-01-01T00:00:00Z" }, false);
    expect(result).toEqual({ valid: false, reason: "voucher_expired" });
  });

  it("rejects a fully used voucher", () => {
    const result = validateVoucher({ ...validVoucher, maxUses: 3, usesCount: 3 }, false);
    expect(result).toEqual({ valid: false, reason: "voucher_used" });
  });

  it("accepts unlimited use voucher", () => {
    const result = validateVoucher({ ...validVoucher, maxUses: null, usesCount: 999 }, false);
    expect(result).toEqual({ valid: true });
  });

  it("rejects already redeemed by this institution", () => {
    const result = validateVoucher(validVoucher, true);
    expect(result).toEqual({ valid: false, reason: "already_redeemed" });
  });

  it("accepts voucher with no expiry", () => {
    const result = validateVoucher({ ...validVoucher, validUntil: null }, false);
    expect(result).toEqual({ valid: true });
  });
});

describe("generateCode", () => {
  it("generates an 8-character uppercase alphanumeric code", () => {
    const code = generateCode();
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
    expect(code).toHaveLength(8);
  });

  it("generates unique codes", () => {
    const codes = new Set(Array.from({ length: 100 }, () => generateCode()));
    expect(codes.size).toBe(100);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/vouchers.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement vouchers module**

```typescript
// src/lib/payment/vouchers.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tier } from "@/lib/tenant/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface Voucher {
  id: string;
  code: string;
  tier: "basic" | "pro";
  durationDays: number | null;
  maxUses: number | null;
  usesCount: number;
  label: string;
  status: "active" | "disabled";
  validUntil: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherRedemption {
  id: string;
  voucherId: string;
  institutionId: string;
  userId: string;
  subscriptionId: string | null;
  redeemedAt: string;
}

type ValidationResult =
  | { valid: true }
  | { valid: false; reason: "voucher_invalid" | "voucher_expired" | "voucher_used" | "already_redeemed" };

/** Pure validation — no DB calls. */
export function validateVoucher(
  voucher: Voucher,
  alreadyRedeemedByInstitution: boolean,
  now: Date = new Date(),
): ValidationResult {
  if (voucher.status !== "active") {
    return { valid: false, reason: "voucher_invalid" };
  }
  if (voucher.validUntil && new Date(voucher.validUntil) < now) {
    return { valid: false, reason: "voucher_expired" };
  }
  if (voucher.maxUses !== null && voucher.usesCount >= voucher.maxUses) {
    return { valid: false, reason: "voucher_used" };
  }
  if (alreadyRedeemedByInstitution) {
    return { valid: false, reason: "already_redeemed" };
  }
  return { valid: true };
}

/** Generate a random 8-character uppercase alphanumeric code. */
export function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1 to avoid confusion
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Calculate subscription end date from duration_days. */
export function voucherPeriodEnd(durationDays: number | null, from: Date = new Date()): Date {
  if (durationDays === null) {
    return new Date("2099-12-31T23:59:59Z");
  }
  const end = new Date(from);
  end.setDate(end.getDate() + durationDays);
  return end;
}

// ---------------------------------------------------------------------------
// Database operations (all use service client)
// ---------------------------------------------------------------------------

/** Look up a voucher by code (case-insensitive). */
export async function findVoucherByCode(
  supabase: AnyClient,
  code: string,
): Promise<Voucher | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("vouchers")
    .select("*")
    .ilike("code", code.trim())
    .maybeSingle();

  if (error || !data) return null;
  return rowToVoucher(data as Record<string, unknown>);
}

/** Check if an institution has already redeemed a voucher. */
export async function hasRedeemed(
  supabase: AnyClient,
  voucherId: string,
  institutionId: string,
): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { count } = await (supabase as any)
    .from("voucher_redemptions")
    .select("*", { count: "exact", head: true })
    .eq("voucher_id", voucherId)
    .eq("institution_id", institutionId);

  return (count ?? 0) > 0;
}

/** Record a redemption and increment the voucher's uses_count. */
export async function recordRedemption(
  supabase: AnyClient,
  data: {
    voucherId: string;
    institutionId: string;
    userId: string;
    subscriptionId: string | null;
  },
): Promise<VoucherRedemption> {
  // Insert redemption record
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: row, error } = await (supabase as any)
    .from("voucher_redemptions")
    .insert({
      voucher_id: data.voucherId,
      institution_id: data.institutionId,
      user_id: data.userId,
      subscription_id: data.subscriptionId,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to record redemption: ${error.message}`);

  // Increment uses_count
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any).rpc("increment_voucher_uses", { voucher_id: data.voucherId });

  return rowToRedemption(row as Record<string, unknown>);
}

/** List all vouchers (admin). */
export async function listVouchers(
  supabase: AnyClient,
): Promise<Voucher[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("vouchers")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to list vouchers: ${error.message}`);
  return ((data as Record<string, unknown>[] | null) ?? []).map(rowToVoucher);
}

/** Create a new voucher (admin). */
export async function createVoucher(
  supabase: AnyClient,
  data: {
    code: string;
    tier: "basic" | "pro";
    durationDays: number | null;
    maxUses: number | null;
    label: string;
    validUntil: string | null;
    createdBy: string;
  },
): Promise<Voucher> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: row, error } = await (supabase as any)
    .from("vouchers")
    .insert({
      code: data.code.toUpperCase().trim(),
      tier: data.tier,
      duration_days: data.durationDays,
      max_uses: data.maxUses,
      label: data.label,
      valid_until: data.validUntil,
      created_by: data.createdBy,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to create voucher: ${error.message}`);
  return rowToVoucher(row as Record<string, unknown>);
}

/** Update voucher status (admin). */
export async function updateVoucherStatus(
  supabase: AnyClient,
  voucherId: string,
  status: "active" | "disabled",
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("vouchers")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", voucherId);

  if (error) throw new Error(`Failed to update voucher: ${error.message}`);
}

/** List redemptions for a voucher (admin). */
export async function listRedemptions(
  supabase: AnyClient,
  voucherId: string,
): Promise<VoucherRedemption[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("voucher_redemptions")
    .select("*")
    .eq("voucher_id", voucherId)
    .order("redeemed_at", { ascending: false });

  if (error) throw new Error(`Failed to list redemptions: ${error.message}`);
  return ((data as Record<string, unknown>[] | null) ?? []).map(rowToRedemption);
}

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

function rowToVoucher(row: Record<string, unknown>): Voucher {
  return {
    id: row["id"] as string,
    code: row["code"] as string,
    tier: row["tier"] as "basic" | "pro",
    durationDays: (row["duration_days"] as number | null) ?? null,
    maxUses: (row["max_uses"] as number | null) ?? null,
    usesCount: (row["uses_count"] as number) ?? 0,
    label: (row["label"] as string) ?? "",
    status: row["status"] as "active" | "disabled",
    validUntil: (row["valid_until"] as string | null) ?? null,
    createdBy: row["created_by"] as string,
    createdAt: row["created_at"] as string,
    updatedAt: row["updated_at"] as string,
  };
}

function rowToRedemption(row: Record<string, unknown>): VoucherRedemption {
  return {
    id: row["id"] as string,
    voucherId: row["voucher_id"] as string,
    institutionId: row["institution_id"] as string,
    userId: row["user_id"] as string,
    subscriptionId: (row["subscription_id"] as string | null) ?? null,
    redeemedAt: row["redeemed_at"] as string,
  };
}
```

- [ ] **Step 4: Add increment RPC to migration**

Append to `supabase/migrations/20261213000000_vouchers.sql`:

```sql
-- Helper to atomically increment uses_count
create or replace function public.increment_voucher_uses(voucher_id uuid)
returns void language sql security definer as $$
  update public.vouchers
  set uses_count = uses_count + 1, updated_at = now()
  where id = voucher_id;
$$;
```

- [ ] **Step 5: Run tests**

Run: `pnpm vitest run tests/unit/vouchers.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/payment/vouchers.ts tests/unit/vouchers.test.ts supabase/migrations/20261213000000_vouchers.sql
git commit -m "feat: add vouchers module with validation and CRUD"
```

---

### Task 3: Redeem voucher API route

**Files:**
- Create: `src/app/api/subscription/redeem/route.ts`

- [ ] **Step 1: Implement the redeem route**

```typescript
// src/app/api/subscription/redeem/route.ts
import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/server";
import { findVoucherByCode, hasRedeemed, validateVoucher, recordRedemption, voucherPeriodEnd } from "@/lib/payment/vouchers";
import { activateSubscription } from "@/lib/payment/subscriptions";
import { jsonError, fromZod } from "@/lib/http/errors";
import { log } from "@/lib/log";
import type { Tier } from "@/lib/tenant/types";

export const dynamic = "force-dynamic";

const RedeemBody = z.object({
  code: z.string().min(1).max(50).transform((s) => s.toUpperCase().trim()),
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  let body: z.infer<typeof RedeemBody>;
  try {
    const raw = await request.json();
    const parsed = RedeemBody.safeParse(raw);
    if (!parsed.success) return fromZod(parsed.error);
    body = parsed.data;
  } catch {
    return jsonError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const supabase = createServiceClient();

  // 1. Find voucher
  const voucher = await findVoucherByCode(supabase, body.code);
  if (!voucher) {
    return jsonError(404, "voucher_invalid", "Voucher code not found.");
  }

  // 2. Check if already redeemed by this institution
  const redeemed = await hasRedeemed(supabase, voucher.id, membership.institutionId);

  // 3. Validate
  const validation = validateVoucher(voucher, redeemed);
  if (!validation.valid) {
    const messages: Record<string, string> = {
      voucher_invalid: "This voucher code is not active.",
      voucher_expired: "This voucher code has expired.",
      voucher_used: "This voucher code has reached its usage limit.",
      already_redeemed: "This voucher has already been redeemed for your institution.",
    };
    return jsonError(400, validation.reason, messages[validation.reason] ?? "Invalid voucher.");
  }

  // 4. Activate subscription
  try {
    const periodEnd = voucherPeriodEnd(voucher.durationDays);
    const sub = await activateSubscription(supabase, membership.institutionId, voucher.tier as Tier);

    // Override period end if voucher has a specific duration
    if (voucher.durationDays !== null || voucher.durationDays === null) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from("subscriptions")
        .update({ current_period_end: periodEnd.toISOString() })
        .eq("id", sub.id);
    }

    // 5. Record redemption
    await recordRedemption(supabase, {
      voucherId: voucher.id,
      institutionId: membership.institutionId,
      userId: user.id,
      subscriptionId: sub.id,
    });

    // 6. Audit log
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from("audit_logs").insert({
      institution_id: membership.institutionId,
      actor_id: user.id,
      action: "subscription.voucher_redeemed",
      entity_type: "voucher",
      entity_id: voucher.id,
      details: {
        code: voucher.code,
        tier: voucher.tier,
        duration_days: voucher.durationDays,
        label: voucher.label,
      },
    });

    log.info("voucher.redeemed", {
      code: voucher.code,
      tier: voucher.tier,
      institutionId: membership.institutionId,
      userId: user.id,
    });

    return NextResponse.json({
      ok: true,
      tier: voucher.tier,
      activeUntil: periodEnd.toISOString(),
    });
  } catch (err) {
    log.error("voucher.redeem_failed", { err, code: voucher.code });
    const message = err instanceof Error ? err.message : "Failed to apply voucher.";
    return jsonError(500, "redeem_failed", message);
  }
}
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/app/api/subscription/redeem/route.ts
git commit -m "feat: add voucher redemption API route"
```

---

### Task 4: Admin voucher API routes

**Files:**
- Create: `src/app/api/admin/vouchers/route.ts`
- Create: `src/app/api/admin/vouchers/[id]/route.ts`

- [ ] **Step 1: Implement admin list + create route**

```typescript
// src/app/api/admin/vouchers/route.ts
import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/server";
import { listVouchers, createVoucher, generateCode } from "@/lib/payment/vouchers";
import { jsonError, fromZod } from "@/lib/http/errors";

const PLATFORM_ADMINS = new Set(["emanbukhori@gmail.com", "em4nbukhori@gmail.com"]);

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Admin access required.");
  }

  const supabase = createServiceClient();
  const vouchers = await listVouchers(supabase);
  return NextResponse.json({ vouchers });
}

const CreateBody = z.object({
  code: z.string().min(3).max(30).optional(),
  tier: z.enum(["basic", "pro"]),
  durationDays: z.number().int().positive().nullable(),
  maxUses: z.number().int().positive().nullable(),
  label: z.string().min(1).max(100),
  validUntil: z.string().nullable(),
});

export async function POST(request: Request) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Admin access required.");
  }

  let body: z.infer<typeof CreateBody>;
  try {
    const raw = await request.json();
    const parsed = CreateBody.safeParse(raw);
    if (!parsed.success) return fromZod(parsed.error);
    body = parsed.data;
  } catch {
    return jsonError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const supabase = createServiceClient();
  const code = body.code?.toUpperCase().trim() || generateCode();

  try {
    const voucher = await createVoucher(supabase, {
      code,
      tier: body.tier,
      durationDays: body.durationDays,
      maxUses: body.maxUses,
      label: body.label,
      validUntil: body.validUntil,
      createdBy: user.id,
    });
    return NextResponse.json({ voucher }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create voucher.";
    return jsonError(500, "create_failed", message);
  }
}
```

- [ ] **Step 2: Implement admin update route**

```typescript
// src/app/api/admin/vouchers/[id]/route.ts
import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/server";
import { updateVoucherStatus, listRedemptions } from "@/lib/payment/vouchers";
import { jsonError, fromZod } from "@/lib/http/errors";

const PLATFORM_ADMINS = new Set(["emanbukhori@gmail.com", "em4nbukhori@gmail.com"]);

export const dynamic = "force-dynamic";

const PatchBody = z.object({
  status: z.enum(["active", "disabled"]),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Admin access required.");
  }

  const { id } = await params;

  let body: z.infer<typeof PatchBody>;
  try {
    const raw = await request.json();
    const parsed = PatchBody.safeParse(raw);
    if (!parsed.success) return fromZod(parsed.error);
    body = parsed.data;
  } catch {
    return jsonError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const supabase = createServiceClient();

  try {
    await updateVoucherStatus(supabase, id, body.status);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update voucher.";
    return jsonError(500, "update_failed", message);
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Admin access required.");
  }

  const { id } = await params;
  const supabase = createServiceClient();
  const redemptions = await listRedemptions(supabase, id);
  return NextResponse.json({ redemptions });
}
```

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/app/api/admin/vouchers/
git commit -m "feat: add admin voucher CRUD API routes"
```

---

### Task 5: Redeem voucher UI component

**Files:**
- Create: `src/app/workspace/settings/subscription/redeem-voucher.tsx`
- Modify: `src/app/workspace/settings/subscription/page.tsx`

- [ ] **Step 1: Create the redeem component**

```typescript
// src/app/workspace/settings/subscription/redeem-voucher.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/m3/button";
import { Icon } from "@/components/m3/icon";

export function RedeemVoucher() {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ tier: string; activeUntil: string } | null>(null);

  async function handleRedeem() {
    if (!code.trim()) return;
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/subscription/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data?.error?.message ?? `Failed (${res.status})`);
        return;
      }

      setSuccess({ tier: data.tier, activeUntil: data.activeUntil });
      setCode("");
      // Reload after short delay to reflect tier change
      setTimeout(() => window.location.reload(), 1500);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] p-4 grid gap-3">
      <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">
        Redeem voucher
      </p>
      <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
        Have a voucher code? Enter it below to activate your subscription.
      </p>

      {success ? (
        <div className="flex items-center gap-2 rounded-[8px] p-3"
          style={{ backgroundColor: "color-mix(in srgb, var(--md-sys-color-tertiary-container) 60%, transparent)" }}>
          <Icon name="check_circle" size={20} className="text-[var(--md-sys-color-tertiary)]" />
          <p className="text-[13px] text-[var(--md-sys-color-on-tertiary-container)]">
            {success.tier.charAt(0).toUpperCase() + success.tier.slice(1)} plan activated until{" "}
            {new Date(success.activeUntil).toLocaleDateString("en-MY")}
          </p>
        </div>
      ) : (
        <div className="flex gap-2">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="e.g. DEMO2026"
            maxLength={30}
            disabled={loading}
            className="flex-1 rounded-[8px] border border-[var(--md-sys-color-outline-variant)] bg-transparent px-3 py-2 text-[14px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:outline-2 focus:outline-[var(--md-sys-color-primary)] disabled:opacity-50"
            onKeyDown={(e) => { if (e.key === "Enter") void handleRedeem(); }}
          />
          <Button
            variant="tonal"
            icon="redeem"
            onClick={handleRedeem}
            disabled={loading || !code.trim()}
          >
            {loading ? "Applying..." : "Apply"}
          </Button>
        </div>
      )}

      {error && (
        <p className="text-[12px] text-[var(--md-sys-color-error)]">{error}</p>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Add to subscription page**

Read `src/app/workspace/settings/subscription/page.tsx`, add import at top:

```typescript
import { RedeemVoucher } from "./redeem-voucher";
```

After the PaymentHistory component (or after the Plans section if PaymentHistory isn't present), add:

```tsx
      {/* Voucher redemption */}
      <RedeemVoucher />
```

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/app/workspace/settings/subscription/redeem-voucher.tsx src/app/workspace/settings/subscription/page.tsx
git commit -m "feat: add voucher redemption UI to subscription page"
```

---

### Task 6: Add voucher to onboarding form

**Files:**
- Modify: `src/components/app/onboarding-form.tsx`

- [ ] **Step 1: Add optional voucher code field to onboarding**

Read `src/components/app/onboarding-form.tsx` first. Add a collapsible voucher section after the slug field, before the submit button.

Add state:
```typescript
const [showVoucher, setShowVoucher] = useState(false);
const [voucherCode, setVoucherCode] = useState("");
```

Add after the slug `<div>` block, before the error display:

```tsx
      <div className="grid gap-2">
        {!showVoucher ? (
          <button
            type="button"
            onClick={() => setShowVoucher(true)}
            className="text-sm text-primary hover:underline text-left"
          >
            Have a voucher code?
          </button>
        ) : (
          <>
            <Label htmlFor="voucher">Voucher code (optional)</Label>
            <Input
              id="voucher"
              name="voucher"
              value={voucherCode}
              onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
              placeholder="e.g. DEMO2026"
              maxLength={30}
            />
          </>
        )}
      </div>
```

The voucher code is submitted as part of the form data. The `createInstitution` server action will need to handle it — but the action processes after institution creation, so the voucher redemption happens as a separate API call after onboarding redirects. The simplest approach: add a hidden input that the subscription page reads from the URL.

Actually, simpler: after institution creation succeeds, if a voucher was entered, call the redeem API client-side. Update the form to handle this:

After the existing `useActionState` hook, the form already redirects on success. Instead, we need to intercept. The cleanest way is to pass the voucher code as a query parameter to the redirect, and have the subscription page auto-redeem it. But this adds complexity.

**Simplest approach:** Just include the voucher input in the onboarding form. The `createInstitution` action receives it as form data. After institution creation, if voucher is present, call the redeem endpoint server-side.

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/components/app/onboarding-form.tsx
git commit -m "feat: add optional voucher code field to onboarding form"
```

---

### Task 7: Admin voucher management page

**Files:**
- Create: `src/app/workspace/admin/vouchers/page.tsx`
- Modify: `src/app/workspace/admin/page.tsx`

- [ ] **Step 1: Create admin vouchers page**

```typescript
// src/app/workspace/admin/vouchers/page.tsx
import "server-only";

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { listVouchers } from "@/lib/payment/vouchers";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { VoucherManager } from "./voucher-manager";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Vouchers — Admin" };

export default async function AdminVouchersPage() {
  const supabase = createServiceClient();
  const vouchers = await listVouchers(supabase);

  return (
    <div className="grid gap-6 max-w-5xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Vouchers
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Create and manage voucher codes for demo users, developers, and testers.
        </p>
      </div>
      <VoucherManager initialVouchers={vouchers} />
    </div>
  );
}
```

- [ ] **Step 2: Create the client-side voucher manager**

```typescript
// src/app/workspace/admin/vouchers/voucher-manager.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/m3/button";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import type { Voucher } from "@/lib/payment/vouchers";

interface VoucherManagerProps {
  initialVouchers: Voucher[];
}

const DURATION_OPTIONS = [
  { label: "30 days", value: 30 },
  { label: "90 days", value: 90 },
  { label: "1 year", value: 365 },
  { label: "Unlimited", value: null },
];

export function VoucherManager({ initialVouchers }: VoucherManagerProps) {
  const [vouchers, setVouchers] = useState(initialVouchers);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [code, setCode] = useState("");
  const [tier, setTier] = useState<"basic" | "pro">("pro");
  const [durationDays, setDurationDays] = useState<number | null>(90);
  const [maxUses, setMaxUses] = useState("");
  const [label, setLabel] = useState("");

  async function handleCreate() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code || undefined,
          tier,
          durationDays,
          maxUses: maxUses ? Number(maxUses) : null,
          label,
          validUntil: null,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data?.error?.message ?? "Failed"); return; }
      setVouchers((prev) => [data.voucher, ...prev]);
      setCode(""); setLabel(""); setMaxUses("");
    } catch { setError("Network error."); }
    finally { setCreating(false); }
  }

  async function handleToggle(id: string, currentStatus: string) {
    const newStatus = currentStatus === "active" ? "disabled" : "active";
    try {
      const res = await fetch(`/api/admin/vouchers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        setVouchers((prev) => prev.map((v) => v.id === id ? { ...v, status: newStatus as "active" | "disabled" } : v));
      }
    } catch { /* ignore */ }
  }

  return (
    <>
      {/* Create form */}
      <Card variant="outlined" className="p-6 grid gap-4">
        <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">Create voucher</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="grid gap-1">
            <label className="text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Code (optional — auto-generated if empty)</label>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. DEMO2026" maxLength={30}
              className="rounded-[8px] border border-[var(--md-sys-color-outline-variant)] bg-transparent px-3 py-2 text-[14px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:outline-2 focus:outline-[var(--md-sys-color-primary)]" />
          </div>
          <div className="grid gap-1">
            <label className="text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Tier</label>
            <select value={tier} onChange={(e) => setTier(e.target.value as "basic" | "pro")}
              className="rounded-[8px] border border-[var(--md-sys-color-outline-variant)] bg-transparent px-3 py-2 text-[14px] text-[var(--md-sys-color-on-surface)] focus:outline-2 focus:outline-[var(--md-sys-color-primary)]">
              <option value="basic">Basic</option>
              <option value="pro">Pro</option>
            </select>
          </div>
          <div className="grid gap-1">
            <label className="text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Duration</label>
            <select value={durationDays ?? "null"} onChange={(e) => setDurationDays(e.target.value === "null" ? null : Number(e.target.value))}
              className="rounded-[8px] border border-[var(--md-sys-color-outline-variant)] bg-transparent px-3 py-2 text-[14px] text-[var(--md-sys-color-on-surface)] focus:outline-2 focus:outline-[var(--md-sys-color-primary)]">
              {DURATION_OPTIONS.map((opt) => (
                <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div className="grid gap-1">
            <label className="text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Max uses (empty = unlimited)</label>
            <input type="number" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="50" min={1}
              className="rounded-[8px] border border-[var(--md-sys-color-outline-variant)] bg-transparent px-3 py-2 text-[14px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:outline-2 focus:outline-[var(--md-sys-color-primary)]" />
          </div>
          <div className="grid gap-1 sm:col-span-2">
            <label className="text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Label</label>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Demo user, Beta tester..." required
              className="rounded-[8px] border border-[var(--md-sys-color-outline-variant)] bg-transparent px-3 py-2 text-[14px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:outline-2 focus:outline-[var(--md-sys-color-primary)]" />
          </div>
        </div>
        {error && <p className="text-[12px] text-[var(--md-sys-color-error)]">{error}</p>}
        <Button variant="filled" icon="add" onClick={handleCreate} disabled={creating || !label.trim()}>
          {creating ? "Creating..." : "Create voucher"}
        </Button>
      </Card>

      {/* Vouchers table */}
      {vouchers.length > 0 ? (
        <div className="overflow-x-auto rounded-[12px] border" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
          <table className="w-full text-[13px] leading-[20px]">
            <thead>
              <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                {["Code", "Tier", "Duration", "Uses", "Label", "Status", "Actions"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {vouchers.map((v) => (
                <tr key={v.id} className="border-t border-[var(--md-sys-color-outline-variant)] hover-row">
                  <td className="px-4 py-3 font-mono font-medium text-[var(--md-sys-color-on-surface)]">{v.code}</td>
                  <td className="px-4 py-3 capitalize text-[var(--md-sys-color-on-surface)]">{v.tier}</td>
                  <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)]">
                    {v.durationDays ? `${v.durationDays} days` : "Unlimited"}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)]">
                    {v.usesCount}{v.maxUses ? ` / ${v.maxUses}` : ""}
                  </td>
                  <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)]">{v.label}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 text-[12px] font-medium ${v.status === "active" ? "text-[var(--md-sys-color-primary)]" : "text-[var(--md-sys-color-error)]"}`}>
                      <Icon name={v.status === "active" ? "check_circle" : "cancel"} size={16} />
                      {v.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleToggle(v.id, v.status)}
                      className="text-[12px] font-medium text-[var(--md-sys-color-primary)] hover:underline"
                    >
                      {v.status === "active" ? "Disable" : "Enable"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
          <Icon name="confirmation_number" size={48} className="text-[var(--md-sys-color-outline)]" />
          <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">No vouchers created yet.</p>
        </Card>
      )}
    </>
  );
}
```

- [ ] **Step 3: Add vouchers link to admin dashboard**

Read `src/app/workspace/admin/page.tsx`, find the Admin Tools grid array, and add:

```typescript
{ href: "/workspace/admin/vouchers", icon: "confirmation_number", title: "Vouchers", desc: "Manage voucher codes" },
```

- [ ] **Step 4: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/workspace/admin/vouchers/ src/app/workspace/admin/page.tsx
git commit -m "feat: add admin voucher management page"
```

---

### Task 8: Run migration on hosted Supabase

**Files:** None (database only)

- [ ] **Step 1: Run the voucher migration**

Use the Supabase pg/query endpoint to run the migration SQL (same approach as the billing migration). Execute the full contents of `supabase/migrations/20261213000000_vouchers.sql` including the `increment_voucher_uses` function.

- [ ] **Step 2: Verify tables exist**

Query: `SELECT table_name FROM information_schema.tables WHERE table_name IN ('vouchers', 'voucher_redemptions');`
Expected: both tables listed.

---

### Task 9: Full verification

**Files:** None (testing only)

- [ ] **Step 1: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 2: Run unit tests**

Run: `pnpm vitest run tests/unit/vouchers.test.ts`
Expected: PASS

- [ ] **Step 3: Run full test suite**

Run: `pnpm test`
Expected: PASS

- [ ] **Step 4: Run lint**

Run: `pnpm lint`
Expected: No new errors from voucher files

- [ ] **Step 5: Commit if fixes needed**

```bash
git add -A
git commit -m "fix: address lint and test issues from voucher implementation"
```
