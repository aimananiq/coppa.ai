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
      select institution_id from public.memberships where user_id = auth.uid()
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
      select institution_id from public.memberships where user_id = auth.uid()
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
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

-- 4. Invoice number sequence (global, app code prefixes the year)
create sequence public.invoice_seq start 1;

-- 5. Helper function so the app can call nextval via RPC
create or replace function public.nextval_text(seq_name text)
returns text language sql security definer as $$
  select nextval(seq_name)::text;
$$;
