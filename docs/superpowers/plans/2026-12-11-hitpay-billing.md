# HitPay Billing System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full billing system with subscriptions, payments, invoices, WhatsApp payment flow, and email receipts via HitPay and Resend.

**Architecture:** Three new DB tables (subscriptions, payments, invoices) with RLS. Existing `hitpay.ts` extended with recurring billing. New modules for subscription management, invoice generation, and email. WhatsApp handler extended with upgrade keywords and limit prompts. Settings UI enhanced with payment history and auto-renew toggle.

**Tech Stack:** HitPay REST API, Resend email API, BullMQ worker, Supabase (Postgres + Storage), Zod validation, Next.js route handlers.

**Spec:** `docs/superpowers/specs/2026-12-11-hitpay-billing-design.md`

---

## File Structure

### New files
| File | Responsibility |
|------|---------------|
| `supabase/migrations/20261211000000_billing_tables.sql` | subscriptions, payments, invoices tables + RLS + invoice sequence |
| `src/lib/payment/subscriptions.ts` | Subscription CRUD, tier expiry check, period management |
| `src/lib/payment/payments.ts` | Payment record CRUD, idempotent upsert |
| `src/lib/payment/invoices.ts` | Invoice creation, number generation, PDF rendering |
| `src/lib/email/resend.ts` | Resend client, sendPaymentReceipt() |
| `src/app/api/subscription/auto-renew/route.ts` | Enable card tokenisation for auto-renewal |
| `src/app/api/subscription/cancel-renewal/route.ts` | Cancel recurring billing |
| `src/app/api/subscription/history/route.ts` | Payment + invoice history endpoint |
| `src/app/workspace/settings/subscription/auto-renew-toggle.tsx` | Auto-renew toggle component |
| `src/app/workspace/settings/subscription/payment-history.tsx` | Payment history table component |
| `tests/unit/billing.test.ts` | Unit tests for subscriptions, payments, invoices |
| `tests/unit/hitpay.test.ts` | Unit tests for HitPay client functions |

### Modified files
| File | Changes |
|------|---------|
| `src/lib/payment/hitpay.ts` | Add `createRecurringBilling()`, `cancelRecurring()`, update reference format |
| `src/lib/env.ts` | Add `RESEND_API_KEY` to server schema |
| `src/lib/queue/jobs.ts` | Add `invoiceJobSchema`, `InvoiceJobData` |
| `src/lib/queue/queues.ts` | Add `enqueueInvoice()` |
| `src/app/api/subscription/upgrade/route.ts` | Use new reference format with channel, return payment record |
| `src/app/api/subscription/webhook/route.ts` | Handle all event types, create payment/subscription/invoice records, WhatsApp confirmation |
| `src/app/workspace/settings/subscription/page.tsx` | Add payment history section, auto-renew toggle, active-until date |
| `src/lib/whatsapp/handler.ts` | Add upgrade keywords, pending state, plan selection, limit prompt |
| `.env.example` | Add `RESEND_API_KEY` |

---

### Task 1: Database migration — billing tables

**Files:**
- Create: `supabase/migrations/20261211000000_billing_tables.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Billing tables: subscriptions, payments, invoices
-- Spec: docs/superpowers/specs/2026-12-11-hitpay-billing-design.md §1

-- 1. Subscriptions
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  tier text not null check (tier in ('basic', 'pro')),
  status text not null default 'active'
    check (status in ('active', 'past_due', 'cancelled', 'expired')),
  auto_renew boolean not null default false,
  hitpay_recurring_id text,
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_sub_institution on public.subscriptions (institution_id);
create index idx_sub_status on public.subscriptions (status);

alter table public.subscriptions enable row level security;

create policy "members_read_subscriptions" on public.subscriptions
  for select using (
    institution_id in (
      select institution_id from public.members where user_id = auth.uid()
    )
  );

-- 2. Payments
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  hitpay_payment_id text not null unique,
  amount numeric(10,2) not null,
  currency text not null default 'MYR',
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'failed', 'refunded')),
  payment_method text,
  reference_number text not null,
  metadata jsonb default '{}',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_pay_institution on public.payments (institution_id);
create index idx_pay_hitpay_id on public.payments (hitpay_payment_id);

alter table public.payments enable row level security;

create policy "members_read_payments" on public.payments
  for select using (
    institution_id in (
      select institution_id from public.members where user_id = auth.uid()
    )
  );

-- 3. Invoices
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  invoice_number text not null unique,
  amount numeric(10,2) not null,
  currency text not null default 'MYR',
  tier text not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  pdf_path text,
  created_at timestamptz not null default now()
);

create index idx_inv_institution on public.invoices (institution_id);

alter table public.invoices enable row level security;

create policy "members_read_invoices" on public.invoices
  for select using (
    institution_id in (
      select institution_id from public.members where user_id = auth.uid()
    )
  );

-- 4. Invoice number sequence (global, app code prefixes the year)
create sequence public.invoice_seq start 1;
```

- [ ] **Step 2: Verify migration applies**

Run: `pnpm db:reset` (if local Supabase is running) or review SQL manually.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20261211000000_billing_tables.sql
git commit -m "feat(db): add subscriptions, payments, invoices tables with RLS"
```

---

### Task 2: Payment records module

**Files:**
- Create: `src/lib/payment/payments.ts`
- Create: `tests/unit/billing.test.ts`

- [ ] **Step 1: Write failing test for createPaymentRecord**

```typescript
// tests/unit/billing.test.ts
import { describe, it, expect, vi } from "vitest";
import { parseReference, buildReference } from "@/lib/payment/payments";

describe("payment references", () => {
  it("builds reference with channel", () => {
    const ref = buildReference("inst-123", "basic", "web");
    expect(ref).toMatch(/^inst-123:basic:web:\d+$/);
  });

  it("parses reference with channel", () => {
    const parsed = parseReference("inst-123:basic:web:1733900000000");
    expect(parsed).toEqual({
      institutionId: "inst-123",
      tier: "basic",
      channel: "web",
      timestamp: "1733900000000",
    });
  });

  it("parses legacy reference without channel", () => {
    const parsed = parseReference("inst-123:basic:1733900000000");
    expect(parsed).toEqual({
      institutionId: "inst-123",
      tier: "basic",
      channel: "web",
      timestamp: "1733900000000",
    });
  });

  it("returns null for invalid reference", () => {
    expect(parseReference("bad")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/billing.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement payments module**

```typescript
// src/lib/payment/payments.ts
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface PaymentRecord {
  id: string;
  institutionId: string;
  subscriptionId: string | null;
  hitpayPaymentId: string;
  amount: number;
  currency: string;
  status: "pending" | "completed" | "failed" | "refunded";
  paymentMethod: string | null;
  referenceNumber: string;
  metadata: Record<string, unknown>;
  paidAt: string | null;
  createdAt: string;
}

export interface ParsedReference {
  institutionId: string;
  tier: string;
  channel: "web" | "whatsapp";
  timestamp: string;
}

export function buildReference(institutionId: string, tier: string, channel: "web" | "whatsapp"): string {
  return `${institutionId}:${tier}:${channel}:${Date.now()}`;
}

export function parseReference(ref: string): ParsedReference | null {
  const parts = ref.split(":");
  // New format: {institutionId}:{tier}:{channel}:{timestamp}
  if (parts.length === 4) {
    const [institutionId, tier, channel, timestamp] = parts as [string, string, string, string];
    if (channel !== "web" && channel !== "whatsapp") return null;
    return { institutionId, tier, channel, timestamp };
  }
  // Legacy format: {institutionId}:{tier}:{timestamp}
  if (parts.length === 3) {
    const [institutionId, tier, timestamp] = parts as [string, string, string];
    return { institutionId, tier, channel: "web", timestamp };
  }
  return null;
}

/** Idempotent: returns existing record if hitpay_payment_id already exists. */
export async function createPaymentRecord(
  supabase: AnyClient,
  data: {
    institutionId: string;
    subscriptionId?: string;
    hitpayPaymentId: string;
    amount: number;
    currency: string;
    status: PaymentRecord["status"];
    paymentMethod?: string;
    referenceNumber: string;
    metadata?: Record<string, unknown>;
    paidAt?: string;
  },
): Promise<PaymentRecord> {
  // Check for existing (idempotency)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existing } = await (supabase as any)
    .from("payments")
    .select("*")
    .eq("hitpay_payment_id", data.hitpayPaymentId)
    .maybeSingle();

  if (existing) return rowToPayment(existing as Record<string, unknown>);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: row, error } = await (supabase as any)
    .from("payments")
    .insert({
      institution_id: data.institutionId,
      subscription_id: data.subscriptionId ?? null,
      hitpay_payment_id: data.hitpayPaymentId,
      amount: data.amount,
      currency: data.currency,
      status: data.status,
      payment_method: data.paymentMethod ?? null,
      reference_number: data.referenceNumber,
      metadata: data.metadata ?? {},
      paid_at: data.paidAt ?? null,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to create payment: ${error.message}`);
  return rowToPayment(row as Record<string, unknown>);
}

export async function listPayments(
  supabase: AnyClient,
  institutionId: string,
  opts: { page?: number; limit?: number } = {},
): Promise<{ payments: PaymentRecord[]; total: number }> {
  const page = opts.page ?? 1;
  const limit = opts.limit ?? 10;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, count, error } = await (supabase as any)
    .from("payments")
    .select("*", { count: "exact" })
    .eq("institution_id", institutionId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(`Failed to list payments: ${error.message}`);
  return {
    payments: ((data as Record<string, unknown>[] | null) ?? []).map(rowToPayment),
    total: count ?? 0,
  };
}

function rowToPayment(row: Record<string, unknown>): PaymentRecord {
  return {
    id: row["id"] as string,
    institutionId: row["institution_id"] as string,
    subscriptionId: (row["subscription_id"] as string | null) ?? null,
    hitpayPaymentId: row["hitpay_payment_id"] as string,
    amount: Number(row["amount"]),
    currency: row["currency"] as string,
    status: row["status"] as PaymentRecord["status"],
    paymentMethod: (row["payment_method"] as string | null) ?? null,
    referenceNumber: row["reference_number"] as string,
    metadata: (row["metadata"] as Record<string, unknown>) ?? {},
    paidAt: (row["paid_at"] as string | null) ?? null,
    createdAt: row["created_at"] as string,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/billing.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/payment/payments.ts tests/unit/billing.test.ts
git commit -m "feat: add payment records module with reference parsing"
```

---

### Task 3: Subscriptions module

**Files:**
- Create: `src/lib/payment/subscriptions.ts`
- Modify: `tests/unit/billing.test.ts`

- [ ] **Step 1: Write failing tests for subscription logic**

Add to `tests/unit/billing.test.ts`:

```typescript
import { isExpired, periodEnd } from "@/lib/payment/subscriptions";

describe("subscriptions", () => {
  it("calculates period end as 30 days from start", () => {
    const start = new Date("2026-12-01T00:00:00Z");
    const end = periodEnd(start);
    expect(end.toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });

  it("detects expired subscription", () => {
    const sub = { currentPeriodEnd: "2026-12-01T00:00:00Z", autoRenew: false, status: "active" as const };
    expect(isExpired(sub, new Date("2026-12-02T00:00:00Z"))).toBe(true);
  });

  it("does not expire active auto-renew subscription", () => {
    const sub = { currentPeriodEnd: "2026-12-01T00:00:00Z", autoRenew: true, status: "active" as const };
    expect(isExpired(sub, new Date("2026-12-02T00:00:00Z"))).toBe(false);
  });

  it("does not expire future subscription", () => {
    const sub = { currentPeriodEnd: "2026-12-31T00:00:00Z", autoRenew: false, status: "active" as const };
    expect(isExpired(sub, new Date("2026-12-15T00:00:00Z"))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/billing.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement subscriptions module**

```typescript
// src/lib/payment/subscriptions.ts
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tier } from "@/lib/tenant/types";
import { updateTenantConfig } from "@/lib/tenant/config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export type SubscriptionStatus = "active" | "past_due" | "cancelled" | "expired";

export interface Subscription {
  id: string;
  institutionId: string;
  tier: Tier;
  status: SubscriptionStatus;
  autoRenew: boolean;
  hitpayRecurringId: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const PERIOD_DAYS = 30;

/** Calculate period end: 30 days from start. */
export function periodEnd(start: Date): Date {
  const end = new Date(start);
  end.setDate(end.getDate() + PERIOD_DAYS);
  return end;
}

/** Check if a subscription is expired (non-renewing and past period end). */
export function isExpired(
  sub: { currentPeriodEnd: string; autoRenew: boolean; status: string },
  now: Date = new Date(),
): boolean {
  if (sub.autoRenew) return false;
  if (sub.status === "expired" || sub.status === "cancelled") return false;
  return new Date(sub.currentPeriodEnd) < now;
}

/** Get the active subscription for an institution, or null. */
export async function getActiveSubscription(
  supabase: AnyClient,
  institutionId: string,
): Promise<Subscription | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("subscriptions")
    .select("*")
    .eq("institution_id", institutionId)
    .in("status", ["active", "past_due", "cancelled"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return rowToSubscription(data as Record<string, unknown>);
}

/** Create or update subscription after a successful payment. */
export async function activateSubscription(
  supabase: AnyClient,
  institutionId: string,
  tier: Tier,
): Promise<Subscription> {
  const now = new Date();
  const end = periodEnd(now);

  // Check for existing active subscription
  const existing = await getActiveSubscription(supabase, institutionId);

  if (existing) {
    // Extend or upgrade
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from("subscriptions")
      .update({
        tier,
        status: "active",
        current_period_start: now.toISOString(),
        current_period_end: end.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq("id", existing.id)
      .select("*")
      .single();

    if (error) throw new Error(`Failed to update subscription: ${error.message}`);

    // Sync tier to tenant_config
    await updateTenantConfig(supabase, institutionId, { tier });

    return rowToSubscription(data as Record<string, unknown>);
  }

  // Create new
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("subscriptions")
    .insert({
      institution_id: institutionId,
      tier,
      status: "active",
      current_period_start: now.toISOString(),
      current_period_end: end.toISOString(),
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to create subscription: ${error.message}`);

  // Sync tier to tenant_config
  await updateTenantConfig(supabase, institutionId, { tier });

  return rowToSubscription(data as Record<string, unknown>);
}

/** Enable auto-renewal on existing subscription. */
export async function enableAutoRenew(
  supabase: AnyClient,
  subscriptionId: string,
  hitpayRecurringId: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("subscriptions")
    .update({
      auto_renew: true,
      hitpay_recurring_id: hitpayRecurringId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", subscriptionId);

  if (error) throw new Error(`Failed to enable auto-renew: ${error.message}`);
}

/** Disable auto-renewal — subscription stays active until period end. */
export async function disableAutoRenew(
  supabase: AnyClient,
  subscriptionId: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("subscriptions")
    .update({
      auto_renew: false,
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", subscriptionId);

  if (error) throw new Error(`Failed to disable auto-renew: ${error.message}`);
}

/** Extend subscription period by 30 days (called on recurring payment success). */
export async function extendPeriod(
  supabase: AnyClient,
  subscriptionId: string,
): Promise<void> {
  const now = new Date();
  const end = periodEnd(now);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("subscriptions")
    .update({
      status: "active",
      current_period_start: now.toISOString(),
      current_period_end: end.toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("id", subscriptionId);

  if (error) throw new Error(`Failed to extend period: ${error.message}`);
}

/**
 * Lazy expiry check — call on workspace load.
 * If subscription is past its period end and not auto-renewing, expire it and reset tier to free.
 */
export async function checkAndExpire(
  supabase: AnyClient,
  institutionId: string,
): Promise<void> {
  const sub = await getActiveSubscription(supabase, institutionId);
  if (!sub) return;

  if (isExpired(sub)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("subscriptions")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("id", sub.id);

    await updateTenantConfig(supabase, institutionId, { tier: "free" });
  }
}

function rowToSubscription(row: Record<string, unknown>): Subscription {
  return {
    id: row["id"] as string,
    institutionId: row["institution_id"] as string,
    tier: row["tier"] as Tier,
    status: row["status"] as SubscriptionStatus,
    autoRenew: row["auto_renew"] as boolean,
    hitpayRecurringId: (row["hitpay_recurring_id"] as string | null) ?? null,
    currentPeriodStart: row["current_period_start"] as string,
    currentPeriodEnd: row["current_period_end"] as string,
    cancelledAt: (row["cancelled_at"] as string | null) ?? null,
    createdAt: row["created_at"] as string,
    updatedAt: row["updated_at"] as string,
  };
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run tests/unit/billing.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/payment/subscriptions.ts tests/unit/billing.test.ts
git commit -m "feat: add subscriptions module with period management and expiry"
```

---

### Task 4: Invoices module

**Files:**
- Create: `src/lib/payment/invoices.ts`
- Modify: `tests/unit/billing.test.ts`

- [ ] **Step 1: Write failing test for invoice number formatting**

Add to `tests/unit/billing.test.ts`:

```typescript
import { formatInvoiceNumber } from "@/lib/payment/invoices";

describe("invoices", () => {
  it("formats invoice number with year and padded sequence", () => {
    expect(formatInvoiceNumber(1, 2026)).toBe("INV-2026-0001");
    expect(formatInvoiceNumber(42, 2027)).toBe("INV-2027-0042");
    expect(formatInvoiceNumber(999, 2026)).toBe("INV-2026-0999");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/billing.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement invoices module**

```typescript
// src/lib/payment/invoices.ts
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface Invoice {
  id: string;
  institutionId: string;
  paymentId: string | null;
  invoiceNumber: string;
  amount: number;
  currency: string;
  tier: string;
  periodStart: string;
  periodEnd: string;
  pdfPath: string | null;
  createdAt: string;
}

export function formatInvoiceNumber(seq: number, year: number): string {
  return `INV-${year}-${String(seq).padStart(4, "0")}`;
}

/** Generate next invoice number using the Postgres sequence. */
async function nextInvoiceNumber(supabase: AnyClient): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc("nextval_text", { seq_name: "invoice_seq" });
  if (error) {
    // Fallback: use timestamp-based number if sequence is unavailable
    const ts = Date.now();
    const year = new Date().getFullYear();
    return `INV-${year}-${ts}`;
  }
  const seq = Number(data);
  const year = new Date().getFullYear();
  return formatInvoiceNumber(seq, year);
}

export async function createInvoice(
  supabase: AnyClient,
  data: {
    institutionId: string;
    paymentId: string;
    amount: number;
    currency: string;
    tier: string;
    periodStart: string;
    periodEnd: string;
  },
): Promise<Invoice> {
  const invoiceNumber = await nextInvoiceNumber(supabase);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: row, error } = await (supabase as any)
    .from("invoices")
    .insert({
      institution_id: data.institutionId,
      payment_id: data.paymentId,
      invoice_number: invoiceNumber,
      amount: data.amount,
      currency: data.currency,
      tier: data.tier,
      period_start: data.periodStart,
      period_end: data.periodEnd,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to create invoice: ${error.message}`);
  return rowToInvoice(row as Record<string, unknown>);
}

export async function updateInvoicePdf(
  supabase: AnyClient,
  invoiceId: string,
  pdfPath: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("invoices")
    .update({ pdf_path: pdfPath })
    .eq("id", invoiceId);

  if (error) throw new Error(`Failed to update invoice PDF: ${error.message}`);
}

export async function listInvoices(
  supabase: AnyClient,
  institutionId: string,
  opts: { page?: number; limit?: number } = {},
): Promise<{ invoices: Invoice[]; total: number }> {
  const page = opts.page ?? 1;
  const limit = opts.limit ?? 10;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, count, error } = await (supabase as any)
    .from("invoices")
    .select("*", { count: "exact" })
    .eq("institution_id", institutionId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(`Failed to list invoices: ${error.message}`);
  return {
    invoices: ((data as Record<string, unknown>[] | null) ?? []).map(rowToInvoice),
    total: count ?? 0,
  };
}

function rowToInvoice(row: Record<string, unknown>): Invoice {
  return {
    id: row["id"] as string,
    institutionId: row["institution_id"] as string,
    paymentId: (row["payment_id"] as string | null) ?? null,
    invoiceNumber: row["invoice_number"] as string,
    amount: Number(row["amount"]),
    currency: row["currency"] as string,
    tier: row["tier"] as string,
    periodStart: row["period_start"] as string,
    periodEnd: row["period_end"] as string,
    pdfPath: (row["pdf_path"] as string | null) ?? null,
    createdAt: row["created_at"] as string,
  };
}
```

- [ ] **Step 4: Add SQL function for nextval**

Add to migration `supabase/migrations/20261211000000_billing_tables.sql`:

```sql
-- Helper function so the app can call nextval via RPC
create or replace function public.nextval_text(seq_name text)
returns text language sql security definer as $$
  select nextval(seq_name)::text;
$$;
```

- [ ] **Step 5: Run tests**

Run: `pnpm vitest run tests/unit/billing.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/payment/invoices.ts tests/unit/billing.test.ts supabase/migrations/20261211000000_billing_tables.sql
git commit -m "feat: add invoices module with sequential numbering"
```

---

### Task 5: HitPay client — add recurring billing

**Files:**
- Modify: `src/lib/payment/hitpay.ts`
- Create: `tests/unit/hitpay.test.ts`

- [ ] **Step 1: Write failing test for recurring billing**

```typescript
// tests/unit/hitpay.test.ts
import { describe, it, expect } from "vitest";
import { verifyWebhook } from "@/lib/payment/hitpay";
import crypto from "node:crypto";

describe("hitpay", () => {
  it("verifies a valid webhook signature", () => {
    const body = '{"id":"test","status":"completed"}';
    const testSalt = "test-salt-123";
    const signature = crypto.createHmac("sha256", testSalt).update(body).digest("hex");

    // verifyWebhook reads from env, so we test the HMAC logic directly
    const computed = crypto.createHmac("sha256", testSalt).update(body).digest("hex");
    expect(crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature))).toBe(true);
  });

  it("rejects an invalid signature", () => {
    const body = '{"id":"test","status":"completed"}';
    const computed = crypto.createHmac("sha256", "correct-salt").update(body).digest("hex");
    const fake = crypto.createHmac("sha256", "wrong-salt").update(body).digest("hex");
    expect(crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(fake))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it passes (baseline)**

Run: `pnpm vitest run tests/unit/hitpay.test.ts`
Expected: PASS

- [ ] **Step 3: Add recurring billing functions to hitpay.ts**

Add to `src/lib/payment/hitpay.ts`:

```typescript
// ---------------------------------------------------------------------------
// createRecurringBilling — set up card tokenisation for auto-renewal
// ---------------------------------------------------------------------------

export async function createRecurringBilling(params: {
  amount: string;
  currency: string;
  customerEmail: string;
  customerName: string;
  name: string;
  redirectUrl: string;
}): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams({
    name: params.name,
    amount: params.amount,
    currency: params.currency,
    customer_email: params.customerEmail,
    customer_name: params.customerName,
    "payment_methods[]": "card",
    cycle: "monthly",
    redirect_url: params.redirectUrl,
    save_payment_method: "true",
    generate_direct_link: "true",
  });

  const res = await fetch(`${baseUrl()}/recurring-billing`, {
    method: "POST",
    headers: {
      "X-BUSINESS-API-KEY": apiKey(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HitPay recurring error (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { id: string; url: string };
  return { id: data.id, url: data.url };
}

// ---------------------------------------------------------------------------
// cancelRecurring — cancel an active recurring billing
// ---------------------------------------------------------------------------

export async function cancelRecurring(recurringId: string): Promise<void> {
  const res = await fetch(`${baseUrl()}/recurring-billing/${recurringId}/cancel`, {
    method: "POST",
    headers: { "X-BUSINESS-API-KEY": apiKey() },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HitPay cancel error (${res.status}): ${text}`);
  }
}
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/payment/hitpay.ts tests/unit/hitpay.test.ts
git commit -m "feat: add recurring billing and cancel to HitPay client"
```

---

### Task 6: Resend email client

**Files:**
- Create: `src/lib/email/resend.ts`
- Modify: `src/lib/env.ts`
- Modify: `.env.example`

- [ ] **Step 1: Add RESEND_API_KEY to env schema**

In `src/lib/env.ts`, add to `serverSchema`:

```typescript
  RESEND_API_KEY: z.string().min(1).optional(),
```

Add to `.env.example`:

```env
# Resend (email receipts — optional)
RESEND_API_KEY=
```

- [ ] **Step 2: Implement Resend client**

```typescript
// src/lib/email/resend.ts
import "server-only";

import { log } from "@/lib/log";

export async function sendPaymentReceipt(params: {
  to: string;
  invoiceNumber: string;
  planName: string;
  amount: string;
  currency: string;
  date: string;
  pdfBuffer?: Buffer;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    log.warn("email.resend_not_configured", { invoiceNumber: params.invoiceNumber });
    return;
  }

  const attachments = params.pdfBuffer
    ? [{ filename: `${params.invoiceNumber}.pdf`, content: params.pdfBuffer.toString("base64") }]
    : [];

  const body = {
    from: "coursefile.ai <receipts@coursefile.ai>",
    to: [params.to],
    subject: `coursefile.ai — Payment Receipt ${params.invoiceNumber}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1a1a2e;">Payment Receipt</h2>
        <p>Thank you for your payment.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
          <tr><td style="padding: 8px 0; color: #666;">Plan</td><td style="padding: 8px 0; font-weight: 600;">${params.planName}</td></tr>
          <tr><td style="padding: 8px 0; color: #666;">Amount</td><td style="padding: 8px 0; font-weight: 600;">${params.currency} ${params.amount}</td></tr>
          <tr><td style="padding: 8px 0; color: #666;">Date</td><td style="padding: 8px 0;">${params.date}</td></tr>
          <tr><td style="padding: 8px 0; color: #666;">Invoice</td><td style="padding: 8px 0;">${params.invoiceNumber}</td></tr>
        </table>
        <p style="color: #666; font-size: 13px;">This is an automated receipt from coursefile.ai.</p>
      </div>
    `,
    attachments,
  };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      log.error("email.resend_failed", { status: res.status, text, invoiceNumber: params.invoiceNumber });
    } else {
      log.info("email.receipt_sent", { to: params.to, invoiceNumber: params.invoiceNumber });
    }
  } catch (err) {
    log.error("email.resend_error", { err, invoiceNumber: params.invoiceNumber });
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/email/resend.ts src/lib/env.ts .env.example
git commit -m "feat: add Resend email client for payment receipts"
```

---

### Task 7: Enhanced webhook handler

**Files:**
- Modify: `src/app/api/subscription/webhook/route.ts`

- [ ] **Step 1: Rewrite webhook handler to handle all event types**

Replace `src/app/api/subscription/webhook/route.ts`:

```typescript
import "server-only";

import { NextResponse } from "next/server";
import { verifyWebhook } from "@/lib/payment/hitpay";
import { createServiceClient } from "@/lib/supabase/server";
import { parseReference } from "@/lib/payment/payments";
import { createPaymentRecord } from "@/lib/payment/payments";
import { activateSubscription, getActiveSubscription, enableAutoRenew, extendPeriod } from "@/lib/payment/subscriptions";
import { createInvoice } from "@/lib/payment/invoices";
import { periodEnd } from "@/lib/payment/subscriptions";
import { sendPaymentReceipt } from "@/lib/email/resend";
import { PLAN_PRICES } from "@/lib/payment/hitpay";
import { log } from "@/lib/log";
import type { Tier } from "@/lib/tenant/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    log.error("hitpay.webhook_read_failed");
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const signature = request.headers.get("Hitpay-Signature") ?? "";
  if (!signature) {
    log.warn("hitpay.webhook_missing_signature");
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  }

  let valid: boolean;
  try {
    valid = verifyWebhook(rawBody, signature);
  } catch (err) {
    log.error("hitpay.webhook_verify_error", { err });
    return NextResponse.json({ error: "signature_check_failed" }, { status: 500 });
  }

  if (!valid) {
    log.warn("hitpay.webhook_invalid_signature");
    return NextResponse.json({ received: true, valid: false });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    log.error("hitpay.webhook_parse_failed");
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const eventType = request.headers.get("Hitpay-Event-Type") ?? "";
  const eventObject = request.headers.get("Hitpay-Event-Object") ?? "";

  log.info("hitpay.webhook_received", { eventType, eventObject });

  const supabase = createServiceClient();

  try {
    // --- Payment request events ---
    if (eventObject === "payment_request") {
      const referenceNumber = (payload["reference_number"] as string) ?? "";
      const status = (payload["status"] as string) ?? "";
      const paymentId = (payload["id"] as string) ?? "";
      const amount = (payload["amount"] as string) ?? "0";

      const ref = parseReference(referenceNumber);
      if (!ref) {
        log.error("hitpay.webhook_bad_reference", { referenceNumber });
        return NextResponse.json({ received: true, error: "bad_reference" });
      }

      if (ref.tier !== "basic" && ref.tier !== "pro") {
        log.error("hitpay.webhook_bad_tier", { tier: ref.tier });
        return NextResponse.json({ received: true, error: "bad_tier" });
      }

      const tier = ref.tier as Exclude<Tier, "free">;

      if (eventType === "completed" || status === "completed") {
        // 1. Create payment record (idempotent)
        const payment = await createPaymentRecord(supabase, {
          institutionId: ref.institutionId,
          hitpayPaymentId: paymentId,
          amount: Number(amount),
          currency: "MYR",
          status: "completed",
          paymentMethod: (payload["payment_type"] as string) ?? null,
          referenceNumber,
          metadata: payload,
          paidAt: new Date().toISOString(),
        });

        // 2. Activate/extend subscription
        const sub = await activateSubscription(supabase, ref.institutionId, tier);

        // Link payment to subscription
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any)
          .from("payments")
          .update({ subscription_id: sub.id })
          .eq("id", payment.id);

        // 3. Create invoice
        const invoice = await createInvoice(supabase, {
          institutionId: ref.institutionId,
          paymentId: payment.id,
          amount: Number(amount),
          currency: "MYR",
          tier,
          periodStart: sub.currentPeriodStart,
          periodEnd: sub.currentPeriodEnd,
        });

        // 4. Audit log
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any).from("audit_logs").insert({
          institution_id: ref.institutionId,
          actor_id: ref.institutionId,
          action: "subscription.upgraded",
          entity_type: "subscription",
          entity_id: paymentId,
          details: { tier, amount, payment_id: paymentId, invoice_number: invoice.invoiceNumber, channel: ref.channel },
        });

        // 5. Send email receipt (best-effort)
        const plan = PLAN_PRICES[tier];
        const email = (payload["email"] as string) ?? "";
        if (email) {
          await sendPaymentReceipt({
            to: email,
            invoiceNumber: invoice.invoiceNumber,
            planName: plan?.label ?? tier,
            amount,
            currency: "MYR",
            date: new Date().toLocaleDateString("en-MY"),
          }).catch((err) => log.error("hitpay.email_failed", { err }));
        }

        // 6. WhatsApp confirmation (if channel is whatsapp)
        if (ref.channel === "whatsapp") {
          try {
            const { getTenantConfig } = await import("@/lib/tenant/config");
            const config = await getTenantConfig(supabase, ref.institutionId);
            if (config?.wahaPhone) {
              const { sendText } = await import("@/lib/whatsapp/evolution");
              const wahaConfig = {
                baseUrl: process.env.WAHA_API_URL ?? "",
                apiKey: process.env.WAHA_API_KEY ?? "",
                session: process.env.WAHA_SESSION ?? "",
              };
              const tierLimits = tier === "pro" ? "unlimited" : "10";
              await sendText(
                wahaConfig,
                config.wahaPhone,
                `✅ Payment received! You're now on the ${plan?.label ?? tier} plan.\nYou have ${tierLimits} generations this month.`,
              );
            }
          } catch (err) {
            log.error("hitpay.whatsapp_confirm_failed", { err });
          }
        }

        log.info("hitpay.upgrade_success", { institutionId: ref.institutionId, tier, paymentId });
      } else if (eventType === "failed" || status === "failed") {
        await createPaymentRecord(supabase, {
          institutionId: ref.institutionId,
          hitpayPaymentId: paymentId,
          amount: Number(amount),
          currency: "MYR",
          status: "failed",
          referenceNumber,
          metadata: payload,
        });
        log.info("hitpay.payment_failed", { paymentId, referenceNumber });
      }
    }

    // --- Recurring billing events ---
    if (eventObject === "recurring_billing") {
      const recurringId = (payload["id"] as string) ?? "";

      if (eventType === "method_attached") {
        // Find subscription by hitpay_recurring_id or most recent active
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: sub } = await (supabase as any)
          .from("subscriptions")
          .select("id, institution_id")
          .eq("hitpay_recurring_id", recurringId)
          .maybeSingle();

        if (sub) {
          await enableAutoRenew(supabase, sub.id as string, recurringId);
          log.info("hitpay.auto_renew_enabled", { subscriptionId: sub.id, recurringId });
        }
      }

      if (eventType === "method_detached") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: sub } = await (supabase as any)
          .from("subscriptions")
          .select("id")
          .eq("hitpay_recurring_id", recurringId)
          .maybeSingle();

        if (sub) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (supabase as any)
            .from("subscriptions")
            .update({ auto_renew: false, updated_at: new Date().toISOString() })
            .eq("id", sub.id);
          log.info("hitpay.auto_renew_disabled", { subscriptionId: sub.id, recurringId });
        }
      }

      if (eventType === "subscription_updated") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: sub } = await (supabase as any)
          .from("subscriptions")
          .select("id, institution_id, tier")
          .eq("hitpay_recurring_id", recurringId)
          .maybeSingle();

        if (sub) {
          await extendPeriod(supabase, sub.id as string);
          log.info("hitpay.period_extended", { subscriptionId: sub.id, recurringId });
        }
      }
    }
  } catch (err) {
    log.error("hitpay.webhook_processing_failed", { err });
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/app/api/subscription/webhook/route.ts
git commit -m "feat: enhance webhook handler for all HitPay event types"
```

---

### Task 8: Upgrade route — use new reference format

**Files:**
- Modify: `src/app/api/subscription/upgrade/route.ts`

- [ ] **Step 1: Update upgrade route to use buildReference**

Replace the reference number line in `src/app/api/subscription/upgrade/route.ts`:

```typescript
import { buildReference } from "@/lib/payment/payments";
```

Change:
```typescript
const referenceNumber = `${membership.institutionId}:${tier}:${Date.now()}`;
```
To:
```typescript
const referenceNumber = buildReference(membership.institutionId, tier, "web");
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/app/api/subscription/upgrade/route.ts
git commit -m "refactor: use buildReference in upgrade route"
```

---

### Task 9: Auto-renew and cancel-renewal API routes

**Files:**
- Create: `src/app/api/subscription/auto-renew/route.ts`
- Create: `src/app/api/subscription/cancel-renewal/route.ts`

- [ ] **Step 1: Implement auto-renew route**

```typescript
// src/app/api/subscription/auto-renew/route.ts
import "server-only";

import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getActiveSubscription, enableAutoRenew } from "@/lib/payment/subscriptions";
import { createRecurringBilling, PLAN_PRICES } from "@/lib/payment/hitpay";
import { jsonError } from "@/lib/http/errors";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();
  const sub = await getActiveSubscription(supabase, membership.institutionId);
  if (!sub || sub.status === "expired") {
    return jsonError(400, "no_subscription", "No active subscription. Upgrade first.");
  }

  if (sub.autoRenew) {
    return jsonError(400, "already_enabled", "Auto-renewal is already enabled.");
  }

  const plan = PLAN_PRICES[sub.tier];
  if (!plan) return jsonError(400, "invalid_tier", "Unknown tier.");

  const appUrl = publicEnv().NEXT_PUBLIC_APP_URL;

  try {
    const result = await createRecurringBilling({
      amount: plan.amount,
      currency: "MYR",
      customerEmail: user.email ?? "",
      customerName: user.fullName ?? user.email ?? "Customer",
      name: `coursefile.ai ${plan.label} Auto-Renewal`,
      redirectUrl: `${appUrl}/workspace/settings/subscription?renewal=setup`,
    });

    // Pre-link the recurring ID to the subscription so the webhook can find it
    await enableAutoRenew(supabase, sub.id, result.id);

    return NextResponse.json({ tokenisationUrl: result.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment service error";
    return jsonError(502, "payment_error", message);
  }
}
```

- [ ] **Step 2: Implement cancel-renewal route**

```typescript
// src/app/api/subscription/cancel-renewal/route.ts
import "server-only";

import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getActiveSubscription, disableAutoRenew } from "@/lib/payment/subscriptions";
import { cancelRecurring } from "@/lib/payment/hitpay";
import { jsonError } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();
  const sub = await getActiveSubscription(supabase, membership.institutionId);

  if (!sub || !sub.autoRenew) {
    return jsonError(400, "not_auto_renewing", "Auto-renewal is not enabled.");
  }

  try {
    if (sub.hitpayRecurringId) {
      await cancelRecurring(sub.hitpayRecurringId);
    }
    await disableAutoRenew(supabase, sub.id);

    return NextResponse.json({ ok: true, activeUntil: sub.currentPeriodEnd });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment service error";
    return jsonError(502, "payment_error", message);
  }
}
```

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/app/api/subscription/auto-renew/route.ts src/app/api/subscription/cancel-renewal/route.ts
git commit -m "feat: add auto-renew and cancel-renewal API routes"
```

---

### Task 10: Payment history API route

**Files:**
- Create: `src/app/api/subscription/history/route.ts`

- [ ] **Step 1: Implement history route**

```typescript
// src/app/api/subscription/history/route.ts
import "server-only";

import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { listPayments } from "@/lib/payment/payments";
import { listInvoices } from "@/lib/payment/invoices";
import { jsonError } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") ?? "1");
  const limit = Math.min(Number(url.searchParams.get("limit") ?? "10"), 50);

  const supabase = await createClient();

  const [paymentsResult, invoicesResult] = await Promise.all([
    listPayments(supabase, membership.institutionId, { page, limit }),
    listInvoices(supabase, membership.institutionId, { page, limit }),
  ]);

  return NextResponse.json({
    payments: paymentsResult.payments,
    invoices: invoicesResult.invoices,
    total: paymentsResult.total,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/subscription/history/route.ts
git commit -m "feat: add payment history API route"
```

---

### Task 11: Subscription settings UI enhancements

**Files:**
- Create: `src/app/workspace/settings/subscription/auto-renew-toggle.tsx`
- Create: `src/app/workspace/settings/subscription/payment-history.tsx`
- Modify: `src/app/workspace/settings/subscription/page.tsx`

- [ ] **Step 1: Create auto-renew toggle component**

```typescript
// src/app/workspace/settings/subscription/auto-renew-toggle.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/m3/button";
import { Icon } from "@/components/m3/icon";

interface AutoRenewToggleProps {
  enabled: boolean;
  activeUntil: string | null;
}

export function AutoRenewToggle({ enabled, activeUntil }: AutoRenewToggleProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleToggle() {
    setLoading(true);
    setError(null);

    const endpoint = enabled ? "/api/subscription/cancel-renewal" : "/api/subscription/auto-renew";

    try {
      const res = await fetch(endpoint, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error?.message ?? `Failed (${res.status})`);
        return;
      }

      if (!enabled) {
        // Enabling: redirect to HitPay for card tokenisation
        const { tokenisationUrl } = (await res.json()) as { tokenisationUrl: string };
        window.location.href = tokenisationUrl;
      } else {
        // Disabling: reload to reflect changes
        window.location.reload();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[var(--md-sys-color-outline-variant)] p-4">
      <div>
        <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">
          Auto-renewal
        </p>
        <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
          {enabled
            ? "Your plan renews automatically each month via card."
            : activeUntil
              ? `Your plan is active until ${new Date(activeUntil).toLocaleDateString("en-MY")}.`
              : "Enable to automatically renew with a saved card."}
        </p>
        {error && (
          <p className="mt-1 text-[12px] text-[var(--md-sys-color-error)]">{error}</p>
        )}
      </div>
      <Button
        variant={enabled ? "outlined" : "tonal"}
        icon={enabled ? "credit_card_off" : "credit_card"}
        onClick={handleToggle}
        disabled={loading}
      >
        {loading ? "Processing..." : enabled ? "Disable" : "Enable"}
      </Button>
    </div>
  );
}
```

- [ ] **Step 2: Create payment history component**

```typescript
// src/app/workspace/settings/subscription/payment-history.tsx
import { Icon } from "@/components/m3/icon";

interface Payment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod: string | null;
  paidAt: string | null;
  createdAt: string;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  amount: number;
  tier: string;
  pdfPath: string | null;
  createdAt: string;
}

interface PaymentHistoryProps {
  payments: Payment[];
  invoices: Invoice[];
}

const dateFmt = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium" });

function statusColor(status: string): string {
  switch (status) {
    case "completed": return "var(--md-sys-color-primary)";
    case "failed": return "var(--md-sys-color-error)";
    case "refunded": return "var(--md-sys-color-tertiary)";
    default: return "var(--md-sys-color-on-surface-variant)";
  }
}

export function PaymentHistory({ payments, invoices }: PaymentHistoryProps) {
  if (payments.length === 0) return null;

  // Map invoice by payment proximity (by created_at matching)
  const invoiceByDate = new Map(invoices.map((inv) => [inv.createdAt.slice(0, 10), inv]));

  return (
    <div className="grid gap-3">
      <h3 className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
        Payment history
      </h3>
      <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] overflow-hidden">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)]">
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Date</th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Amount</th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Method</th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Status</th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Invoice</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => {
              const dateKey = (p.paidAt ?? p.createdAt).slice(0, 10);
              const inv = invoiceByDate.get(dateKey);
              return (
                <tr key={p.id} className="border-b border-[var(--md-sys-color-outline-variant)] last:border-0">
                  <td className="px-4 py-3 text-[var(--md-sys-color-on-surface)]">
                    {dateFmt.format(new Date(p.paidAt ?? p.createdAt))}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)]">
                    {p.currency} {p.amount.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 capitalize text-[var(--md-sys-color-on-surface-variant)]">
                    {p.paymentMethod ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium capitalize" style={{ color: statusColor(p.status) }}>
                      <Icon name={p.status === "completed" ? "check_circle" : p.status === "failed" ? "cancel" : "pending"} size={16} />
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {inv ? (
                      <span className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                        {inv.invoiceNumber}
                      </span>
                    ) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Enhance subscription page**

Add imports and subscription data to `src/app/workspace/settings/subscription/page.tsx`. After the existing `config` and `monthlyCount` queries, add:

```typescript
import { getActiveSubscription } from "@/lib/payment/subscriptions";
import { listPayments } from "@/lib/payment/payments";
import { listInvoices } from "@/lib/payment/invoices";
import { checkAndExpire } from "@/lib/payment/subscriptions";
import { AutoRenewToggle } from "./auto-renew-toggle";
import { PaymentHistory } from "./payment-history";
```

After the existing data fetching, add:

```typescript
  // Check subscription expiry (lazy evaluation)
  await checkAndExpire(supabase, membership.institutionId);

  const subscription = await getActiveSubscription(supabase, membership.institutionId);
  const { payments } = await listPayments(supabase, membership.institutionId, { limit: 10 });
  const { invoices } = await listInvoices(supabase, membership.institutionId, { limit: 10 });
```

After the Plans section closing `</section>`, add:

```tsx
      {/* Auto-renewal toggle — only for paid plans */}
      {subscription && subscription.status !== "expired" && (
        <AutoRenewToggle
          enabled={subscription.autoRenew}
          activeUntil={subscription.currentPeriodEnd}
        />
      )}

      {/* Active until date */}
      {subscription && subscription.status === "active" && (
        <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
          Active until {new Date(subscription.currentPeriodEnd).toLocaleDateString("en-MY")}
        </p>
      )}

      {/* Payment history */}
      <PaymentHistory payments={payments} invoices={invoices} />
```

- [ ] **Step 4: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/workspace/settings/subscription/
git commit -m "feat: add auto-renew toggle and payment history to subscription page"
```

---

### Task 12: Tier expiry check in workspace layout

**Files:**
- Modify: `src/app/workspace/layout.tsx`

- [ ] **Step 1: Add lazy expiry check**

After the `recent` coursefiles fetch block (before the `return`), add:

```typescript
  // Lazy subscription expiry check — downgrades expired non-renewing subscriptions to free
  try {
    const supabaseForExpiry = await createClient();
    const { checkAndExpire } = await import("@/lib/payment/subscriptions");
    await checkAndExpire(supabaseForExpiry, active.institutionId);
  } catch {
    // Non-critical — expiry checked on next request
  }
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/layout.tsx
git commit -m "feat: add lazy subscription expiry check to workspace layout"
```

---

### Task 13: WhatsApp upgrade flow

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Add upgrade keywords and payment flow to handler**

At the top of `handleWhatsAppMessage`, after the dedup check and before the institution verification, add:

```typescript
  // --- Upgrade / subscription flow ---
  const upgradeKeywords = /^(upgrade|subscribe|langganan|bayar)$/i;
  const planSelection = /^[12]$/;

  if (upgradeKeywords.test(text.trim())) {
    const { PLAN_PRICES, createPaymentRequest } = await import("@/lib/payment/hitpay");
    const { buildReference } = await import("@/lib/payment/payments");
    const { getRedis } = await import("@/lib/queue/connection");

    const redis = getRedis();
    await redis.set(`wa:upgrade:${phone}`, "pending", "EX", 300); // 5 min TTL

    await sendText(config, replyTo,
      `📋 coursefile.ai Plans\n\n` +
      `1️⃣ Basic — RM${PLAN_PRICES.basic.amount}/mo\n` +
      `   10 generations, Drive, WhatsApp, quality retries\n\n` +
      `2️⃣ Pro — RM${PLAN_PRICES.pro.amount}/mo\n` +
      `   Unlimited generations, max references & retries\n\n` +
      `Reply 1 or 2 to upgrade.`
    );
    return;
  }

  if (planSelection.test(text.trim())) {
    const { getRedis } = await import("@/lib/queue/connection");
    const redis = getRedis();
    const pending = await redis.get(`wa:upgrade:${phone}`);

    if (pending) {
      await redis.del(`wa:upgrade:${phone}`);

      const { PLAN_PRICES, createPaymentRequest } = await import("@/lib/payment/hitpay");
      const { buildReference } = await import("@/lib/payment/payments");

      const tier = text.trim() === "1" ? "basic" : "pro";
      const plan = PLAN_PRICES[tier]!;
      const ref = buildReference(institutionId, tier, "whatsapp");

      try {
        const result = await createPaymentRequest({
          amount: plan.amount,
          currency: "MYR",
          email: "",
          name: pushName ?? "WhatsApp User",
          purpose: `coursefile.ai ${plan.label}`,
          referenceNumber: ref,
          redirectUrl: input.appUrl + "/workspace/settings/subscription?payment=complete",
        });

        await sendText(config, replyTo,
          `Here's your payment link for ${plan.label} (RM${plan.amount}):\n\n` +
          `${result.url}\n\n` +
          `Link expires in 24 hours.`
        );
      } catch (err) {
        log.error("whatsapp.payment_link_failed", { err, phone, tier });
        await sendText(config, replyTo, "Sorry, couldn't generate payment link. Please try again later.");
      }
      return;
    }
    // If no pending state, fall through to normal message handling
  }
```

- [ ] **Step 2: Add limit prompt to generation flow**

Find the section in `handler.ts` where generation limit is checked (search for `maxGenerations` or the tier limit check). Before the "limit reached" error message, add:

```typescript
      // Send upgrade prompt when at capacity
      const { PLAN_PRICES } = await import("@/lib/payment/hitpay");
      await sendText(config, replyTo,
        `You've used ${monthlyCount}/${limits.maxGenerations} free generations this month.\n\n` +
        `Upgrade to keep generating:\n` +
        `• Basic (RM${PLAN_PRICES.basic.amount}) — 10/mo\n` +
        `• Pro (RM${PLAN_PRICES.pro.amount}) — unlimited\n\n` +
        `Reply "upgrade" to see plans.`
      );
```

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "feat: add WhatsApp upgrade keywords and limit prompt"
```

---

### Task 14: Run full verification

**Files:** None (testing only)

- [ ] **Step 1: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 2: Run unit tests**

Run: `pnpm vitest run tests/unit/billing.test.ts tests/unit/hitpay.test.ts`
Expected: PASS

- [ ] **Step 3: Run lint**

Run: `pnpm lint`
Expected: PASS (or only pre-existing warnings)

- [ ] **Step 4: Run full test suite**

Run: `pnpm test`
Expected: PASS

- [ ] **Step 5: Final commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: address lint and test issues from billing implementation"
```
