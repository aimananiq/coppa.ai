# HitPay Billing System Design

**Date:** 2026-12-11
**Status:** Approved
**Scope:** Full billing system — subscriptions, payments, invoices, WhatsApp flow, email receipts

---

## Overview

Integrate HitPay as the payment gateway for coursefile.ai subscription billing. Supports one-time payment (default) and optional card-based auto-renewal. Available via web app and WhatsApp.

### Pricing

| Tier | Price | Generations | Retries | References |
|------|-------|-------------|---------|------------|
| Free | RM0 | 2/month | 0 | 5 |
| Basic | RM9.90/month | 10/month | 3 | 10 |
| Pro | RM29.90/month | Unlimited | 5 | 15 |

### HitPay Configuration

| Environment | Base URL |
|-------------|----------|
| Sandbox | `https://api.sandbox.hit-pay.com/v1` |
| Production | `https://api.hit-pay.com/v1` |

Auth: `X-BUSINESS-API-KEY` header. Webhook verification: HMAC-SHA256 with `HITPAY_SALT`.

Rate limits: 400 req/min general, 70 req/min payment creation.

---

## 1. Data Model

### 1.1 `subscriptions` table

```sql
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

-- RLS: members can read their institution's subscriptions
create policy "members_read_subscriptions" on public.subscriptions
  for select using (
    institution_id in (
      select institution_id from public.members where user_id = auth.uid()
    )
  );
```

### 1.2 `payments` table

```sql
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  hitpay_payment_id text not null,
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
```

### 1.3 `invoices` table

```sql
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
```

### 1.4 Invoice number sequence

```sql
create sequence public.invoice_seq start 1;
-- App code: SELECT nextval('invoice_seq') → format as INV-{YYYY}-{padded number}
-- Year prefix is applied in application code, sequence is global and never resets.
```

### 1.5 Idempotency

- `payments.hitpay_payment_id` has a unique index to prevent duplicate webhook processing.
- Webhook handler checks for existing payment record before creating a new one.

### 1.6 WhatsApp channel tracking

- Reference number format extended to: `{institutionId}:{tier}:{channel}:{timestamp}`
- `channel` is `web` or `whatsapp`
- On webhook completion, if channel is `whatsapp`, look up phone from `tenant_config.waha_phone` and send confirmation message via WAHA.

---

## 2. Payment Flows

### 2.1 Web — One-time upgrade

1. User clicks "Upgrade" on `/workspace/settings/subscription`
2. Client `POST /api/subscription/upgrade` with `{ tier: "basic" | "pro" }`
3. Server creates HitPay payment request (FPX + card):
   - `reference_number`: `{institutionId}:{tier}:{timestamp}`
   - `redirect_url`: `{APP_URL}/workspace/settings/subscription?payment=complete`
4. Server returns `{ paymentUrl }` → client redirects to HitPay checkout
5. User pays → HitPay redirects to success page
6. HitPay webhook `POST /api/subscription/webhook`:
   - Verify HMAC signature
   - Parse reference number → extract `institutionId`, `tier`
   - Create `payment` record (status=completed)
   - Create or update `subscription` (status=active, period_end = now + 30 days)
   - Generate `invoice` with sequential number
   - Update `tenant_config.tier`
   - Queue invoice PDF generation (BullMQ)
   - Queue email receipt (Resend)
   - Log to `audit_logs`

### 2.2 Web — Enable auto-renewal

1. User toggles "Auto-renew" on subscription page
2. Client `POST /api/subscription/auto-renew`
3. Server calls HitPay `POST /v1/recurring-billing`:
   - `payment_methods[]`: `card`
   - `cycle`: `monthly`
   - `amount`, `currency`, `customer_email`, `customer_name`
   - `redirect_url`: `{APP_URL}/workspace/settings/subscription?renewal=setup`
4. Returns checkout URL for card tokenisation → client redirects
5. User enters card details on HitPay
6. HitPay webhook `recurring_billing.method_attached`:
   - Update `subscription.auto_renew = true`
   - Store `subscription.hitpay_recurring_id`
7. Each month HitPay auto-charges the card:
   - Webhook `payment_request.completed` → create `payment`, `invoice`, extend `current_period_end` by 30 days

### 2.3 Web — Disable auto-renewal

1. User toggles off auto-renew
2. Client `POST /api/subscription/cancel-renewal`
3. Server calls HitPay `POST /v1/recurring-billing/{id}/cancel`
4. Update `subscription.auto_renew = false`, `subscription.status = cancelled`, `cancelled_at = now()`
5. Subscription stays active until `current_period_end`
6. After expiry: tier resets to free (lazy check)

### 2.4 WhatsApp — Keyword trigger

Keywords: `upgrade`, `subscribe`, `langganan`, `bayar`

1. WhatsApp handler detects keyword
2. Look up institution via `tenant_config.waha_phone`
3. Reply with plan selection message:
   ```
   📋 coursefile.ai Plans
   
   1️⃣ Basic — RM9.90/mo
      10 generations, Drive, WhatsApp, quality retries
   
   2️⃣ Pro — RM29.90/mo
      Unlimited generations, max references & retries
   
   Reply 1 or 2 to upgrade.
   ```
4. Store `pending_upgrade` state in Redis (key: `wa:upgrade:{phone}`, TTL: 5 min)
5. User replies "1" or "2" → check Redis for pending state
6. Create HitPay payment request → reply with checkout URL
7. On webhook completion → send WhatsApp confirmation:
   ```
   ✅ Payment received! You're now on the Basic plan.
   You have 10 generations this month.
   ```

### 2.5 WhatsApp — Limit prompt

Triggered in generation handler when `monthlyCount >= maxGenerations`:

```
You've used 2/2 free generations this month.

Upgrade to keep generating:
• Basic (RM9.90) — 10/mo
• Pro (RM29.90) — unlimited

Reply "upgrade" to see plans.
```

---

## 3. Module Structure

### 3.1 New files

```
src/lib/payment/
├── hitpay.ts              # existing — add createRecurringBilling(), cancelRecurring()
├── subscriptions.ts       # subscription CRUD, tier expiry check, period management
├── payments.ts            # payment record CRUD, status transitions
└── invoices.ts            # invoice creation, number generation, PDF generation

src/lib/email/
└── resend.ts              # Resend client, sendPaymentReceipt()

supabase/migrations/
└── 2026MMDD_billing_tables.sql   # subscriptions, payments, invoices tables + RLS
```

### 3.2 Modified files

```
src/app/api/subscription/
├── upgrade/route.ts       # enhanced — create payment + subscription records
├── webhook/route.ts       # enhanced — handle all HitPay event types
├── auto-renew/route.ts    # new — enable card tokenisation
├── cancel-renewal/route.ts # new — cancel recurring billing
└── history/route.ts       # new — payment + invoice history

src/app/workspace/settings/subscription/
├── page.tsx               # enhanced — add payment history, auto-renew toggle
├── auto-renew-toggle.tsx  # new — toggle component with card setup redirect
└── payment-history.tsx    # new — payments table with invoice download

src/lib/whatsapp/handler.ts  # add upgrade keywords, limit prompt, payment link delivery
```

### 3.3 Environment variables

```env
# HitPay (existing)
HITPAY_API_KEY=
HITPAY_SALT=
HITPAY_SANDBOX=true

# Resend (new)
RESEND_API_KEY=
```

---

## 4. API Routes

### `POST /api/subscription/upgrade`
- **Auth:** Requires authenticated user + active membership
- **Body:** `{ tier: "basic" | "pro" }`
- **Response:** `{ paymentUrl: string }`
- **Logic:** Create HitPay payment request, return checkout URL

### `POST /api/subscription/auto-renew`
- **Auth:** Requires authenticated user + active subscription
- **Body:** `{}`
- **Response:** `{ tokenisationUrl: string }`
- **Logic:** Create HitPay recurring billing session (card only), return URL

### `POST /api/subscription/cancel-renewal`
- **Auth:** Requires authenticated user + active subscription with auto_renew=true
- **Body:** `{}`
- **Response:** `{ ok: true, activeUntil: string }`
- **Logic:** Cancel HitPay recurring billing, update subscription

### `POST /api/subscription/webhook`
- **Auth:** HMAC-SHA256 signature verification (no user auth)
- **Events handled:**
  - `payment_request.completed` → create payment, subscription, invoice, upgrade tier
  - `payment_request.failed` → create payment (status=failed), log
  - `recurring_billing.method_attached` → update subscription auto_renew
  - `recurring_billing.method_detached` → disable auto_renew
  - `recurring_billing.subscription_updated` → extend period, create payment + invoice
- **Response:** `{ received: true }`

### `GET /api/subscription/history`
- **Auth:** Requires authenticated user + active membership
- **Query:** `?page=1&limit=10`
- **Response:** `{ payments: Payment[], invoices: Invoice[], total: number }`

---

## 5. Invoice System

### Generation
- Triggered on successful payment (via BullMQ worker job `invoice.generate`)
- Uses `@react-pdf/renderer` or HTML-to-PDF
- Content: coursefile.ai logo, invoice number, date, institution name, plan, amount, payment method, "PAID" label

### Storage
- Supabase Storage bucket: `invoices`
- Path: `{institutionId}/{invoice_number}.pdf`
- Download via signed URL (60-min expiry) from payment history page

### Numbering
- Format: `INV-{YYYY}-{0001}` — sequential per year
- Generated via Postgres sequence: `nextval('invoice_seq_' || extract(year from now())::text)`

---

## 6. Email Receipts

### Provider: Resend
- Free tier: 100 emails/day, 3,000/month
- Single API call: `POST https://api.resend.com/emails`

### Receipt email
- **From:** `receipts@coursefile.ai`
- **Subject:** `coursefile.ai — Payment Receipt {invoice_number}`
- **Body:** Plan name, amount, date, next billing date (if auto-renew)
- **Attachment:** Invoice PDF
- **Triggered:** After invoice PDF is generated (BullMQ job chain: `invoice.generate` → `email.receipt`)

---

## 7. Tier Expiry

### Lazy evaluation (no cron)
- On every authenticated workspace request (in `src/app/workspace/layout.tsx`)
- Check: does `subscription.current_period_end < now()` and `auto_renew = false`?
- If yes: update `subscription.status = 'expired'`, `tenant_config.tier = 'free'`
- If `auto_renew = true` and payment is overdue: set `subscription.status = 'past_due'` (HitPay handles retry)

### Grace period
- No grace period for one-time payments — tier expires immediately at period end
- For auto-renew: HitPay retries failed charges for up to 7 days before `method_detached` event

---

## 8. Settings UI

### Subscription page enhancements

**Current plan card** (existing, enhanced):
- Show `current_period_end` as "Active until {date}"
- Show auto-renew status with toggle

**Auto-renew toggle** (new):
- Off by default
- Toggle on → redirect to HitPay card tokenisation
- Toggle off → confirm dialog ("Your plan stays active until {date}") → cancel recurring

**Payment history** (new):
- Table: date, amount, plan, payment method, status, invoice download
- Paginated, newest first
- Invoice download: signed URL from Supabase Storage

---

## 9. Security

- All webhook payloads verified via HMAC-SHA256 before processing
- Payment routes require authenticated user + membership check
- Webhook route uses service client (bypasses RLS) — reviewed exception per CLAUDE.md rule 4
- No payment card data touches our servers — HitPay handles all card tokenisation
- Invoice PDFs in private Storage bucket — access via signed URLs only
- Reference number contains no sensitive data (institutionId is a UUID)

---

## 10. Testing

- **Unit tests:** `hitpay.ts` (payment creation, webhook verification), `subscriptions.ts` (period calculations, expiry), `invoices.ts` (number generation)
- **RLS tests (pgTAP):** members can read their own subscriptions/payments/invoices, cannot read others'
- **Integration test:** mock HitPay API, full upgrade flow (create payment → webhook → tier change)
- **E2E test:** subscription page renders plans, upgrade button creates payment request
