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
create unique index idx_vr_unique_redemption on public.voucher_redemptions (voucher_id, institution_id);

alter table public.voucher_redemptions enable row level security;

-- 3. Helper to atomically increment uses_count
create or replace function public.increment_voucher_uses(voucher_id uuid)
returns void language sql security definer as $$
  update public.vouchers
  set uses_count = uses_count + 1, updated_at = now()
  where id = voucher_id;
$$;
