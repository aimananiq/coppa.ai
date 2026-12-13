# Voucher Code System Design

**Date:** 2026-12-13
**Status:** Approved
**Scope:** Standalone voucher system for granting free subscriptions to demo users, developers, testers

---

## Overview

A voucher code system that lets admins create redeemable codes granting free Basic or Pro subscriptions for a configurable duration. Independent of HitPay — no payment involved. Users redeem codes during onboarding (new users) or on the subscription page (existing users).

---

## 1. Data Model

### 1.1 `vouchers` table

```sql
create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  tier text not null check (tier in ('basic', 'pro')),
  duration_days integer,  -- null = unlimited
  max_uses integer,       -- null = unlimited
  uses_count integer not null default 0,
  label text not null default '',
  status text not null default 'active' check (status in ('active', 'disabled')),
  valid_until timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index idx_voucher_code on public.vouchers (code);

alter table public.vouchers enable row level security;

-- Only admins/owners can read and manage vouchers
create policy "admins_manage_vouchers" on public.vouchers
  for all using (
    exists (
      select 1 from public.memberships
      where user_id = auth.uid() and role in ('owner', 'admin')
    )
  );
```

### 1.2 `voucher_redemptions` table

```sql
create table public.voucher_redemptions (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.vouchers(id) on delete restrict,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  subscription_id uuid references public.subscriptions(id) on delete set null,
  redeemed_at timestamptz not null default now()
);

create index idx_vr_voucher on public.voucher_redemptions (voucher_id);
create index idx_vr_institution on public.voucher_redemptions (institution_id);

alter table public.voucher_redemptions enable row level security;

-- Members can read their own institution's redemptions
create policy "members_read_redemptions" on public.voucher_redemptions
  for select using (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

-- Admins can read all redemptions
create policy "admins_read_all_redemptions" on public.voucher_redemptions
  for select using (
    exists (
      select 1 from public.memberships
      where user_id = auth.uid() and role in ('owner', 'admin')
    )
  );
```

---

## 2. Redemption Flow

### 2.1 Validation rules (checked in order)

1. Code exists and `status = 'active'`
2. Code not expired: `valid_until` is null or `valid_until > now()`
3. Usage limit not reached: `max_uses` is null or `uses_count < max_uses`
4. Institution hasn't already redeemed this code (one redemption per institution per voucher)

### 2.2 On successful redemption

1. Create or update subscription via existing `activateSubscription(supabase, institutionId, tier)`
2. Set `current_period_end`:
   - If `duration_days` is set: `now() + duration_days`
   - If `duration_days` is null: `2099-12-31T23:59:59Z` (effectively unlimited)
3. Create `voucher_redemptions` record linking voucher, institution, user, subscription
4. Increment `vouchers.uses_count` by 1
5. Log to `audit_logs` with action `subscription.voucher_redeemed`, details: `{ code, tier, duration_days, label }`

### 2.3 API route

**`POST /api/subscription/redeem`**
- Auth: requires authenticated user + active membership
- Body: `{ code: "DEMO2026" }`
- Response (success): `{ ok: true, tier: "pro", activeUntil: "2027-03-13T..." }`
- Response (error): `{ error: { code: "voucher_invalid" | "voucher_expired" | "voucher_used" | "already_redeemed", message: "..." } }`

---

## 3. Where Users Redeem

### 3.1 Onboarding page

After the institution name form in `/workspace/onboarding`, add an optional collapsible section:

- "Have a voucher code?" link/button
- Click reveals: text input + "Apply" button
- On success: show green confirmation ("Pro plan activated for 90 days"), then continue to dashboard
- On error: show inline error message, let user retry or skip

### 3.2 Subscription page

On `/workspace/settings/subscription`, below the plan cards, add:

- "Redeem voucher" section with text input + "Apply" button
- Same success/error handling
- On success: page refreshes showing the new active tier

---

## 4. Admin Panel

### 4.1 New page: `/workspace/admin/vouchers`

Accessible to owner/admin roles only (same guard as other admin pages).

### 4.2 Create voucher form

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| Code | text | yes | Auto-uppercased, or "Generate random" button (8-char alphanumeric) |
| Tier | dropdown | yes | Basic / Pro |
| Duration | dropdown | yes | 30 days / 90 days / 1 year / Unlimited |
| Max uses | number | no | Empty = unlimited |
| Label | text | yes | "Demo user", "Beta tester", "Developer access" |
| Expiry date | date picker | no | When the code itself stops working |

### 4.3 Vouchers table

Columns: Code, Tier, Duration, Uses (e.g. "3 / 50"), Label, Status, Created date.

Actions per row:
- Toggle Enable/Disable (no delete — audit trail preserved)
- Click row → expandable detail showing redemption history (user name, institution, date)

---

## 5. Module Structure

### New files

| File | Responsibility |
|------|---------------|
| `supabase/migrations/20261213000000_vouchers.sql` | vouchers + voucher_redemptions tables + RLS |
| `src/lib/payment/vouchers.ts` | Validation, redemption, listing, CRUD |
| `src/app/api/subscription/redeem/route.ts` | Redeem voucher API endpoint |
| `src/app/api/admin/vouchers/route.ts` | Admin CRUD API (GET list, POST create) |
| `src/app/api/admin/vouchers/[id]/route.ts` | Admin update (PATCH status) |
| `src/app/workspace/admin/vouchers/page.tsx` | Admin voucher management page |
| `src/app/workspace/settings/subscription/redeem-voucher.tsx` | Redeem input component (used in subscription page) |
| `tests/unit/vouchers.test.ts` | Unit tests for validation logic |

### Modified files

| File | Changes |
|------|---------|
| `src/app/workspace/settings/subscription/page.tsx` | Add RedeemVoucher component below plan cards |
| `src/components/app/onboarding-form.tsx` | Add optional voucher code input |

---

## 6. Security

- Voucher codes are case-insensitive (stored and compared uppercase)
- Rate limit on `/api/subscription/redeem`: max 10 attempts per minute per user (prevent brute-force)
- Admin routes check owner/admin role
- Redemption is atomic: validation + subscription + redemption record + counter increment in one transaction
- No delete on vouchers — only disable (preserves audit trail)
- Voucher codes should be non-guessable: minimum 6 characters, alphanumeric

---

## 7. Testing

- **Unit tests:** `vouchers.ts` — validation logic (expired, used up, already redeemed, valid)
- **RLS tests (pgTAP):** admins can CRUD vouchers, regular members cannot; members can read own redemptions
- **Integration test:** full redeem flow (create voucher → redeem → verify tier changed)
