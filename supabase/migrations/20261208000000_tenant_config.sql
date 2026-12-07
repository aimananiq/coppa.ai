-- tenant_config: per-tenant SaaS configuration (WAHA, Google Drive, Hermes, AI, tier).
-- generation_events: FinOps event log for every generation request.
-- See docs/DATABASE.md for the entity overview.

-- ---------------------------------------------------------------------------
-- tenant_config
-- One row per institution. Created on first write (upsert by the worker).
-- ---------------------------------------------------------------------------
create table public.tenant_config (
  institution_id uuid primary key references public.institutions (id) on delete cascade,
  waha_session_id text,
  waha_phone text,
  waha_status text not null default 'disconnected'
    check (waha_status in ('disconnected', 'pairing', 'connected', 'failed')),
  waha_last_active timestamptz,
  google_drive_token text,
  google_drive_folder_id text,
  google_drive_connected boolean not null default false,
  hermes_profile_id text,
  hermes_status text not null default 'inactive'
    check (hermes_status in ('inactive', 'active', 'generating')),
  ai_provider text not null default 'platform'
    check (ai_provider in ('platform', 'byok', 'topup')),
  ai_api_key text,
  tier text not null default 'free'
    check (tier in ('free', 'basic', 'pro')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_tc_tier on public.tenant_config (tier);

alter table public.tenant_config enable row level security;

-- Members can read their institution's config.
create policy "tc_select" on public.tenant_config
  for select to authenticated
  using (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

-- Only owners and admins may update the config.
create policy "tc_update" on public.tenant_config
  for update to authenticated
  using (
    institution_id in (
      select institution_id from public.memberships
      where user_id = auth.uid()
        and role in ('owner', 'admin')
    )
  )
  with check (
    institution_id in (
      select institution_id from public.memberships
      where user_id = auth.uid()
        and role in ('owner', 'admin')
    )
  );

-- Only owners and admins may insert a config row (initial setup).
create policy "tc_insert" on public.tenant_config
  for insert to authenticated
  with check (
    institution_id in (
      select institution_id from public.memberships
      where user_id = auth.uid()
        and role in ('owner', 'admin')
    )
  );

-- ---------------------------------------------------------------------------
-- generation_events
-- Append-only FinOps ledger for every generation run across all channels.
-- ---------------------------------------------------------------------------
create table public.generation_events (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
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

create index idx_ge_institution on public.generation_events (institution_id);
create index idx_ge_user on public.generation_events (user_id);
create index idx_ge_status on public.generation_events (status);
create index idx_ge_started on public.generation_events (started_at);

alter table public.generation_events enable row level security;

-- Members see all events for their institution.
create policy "ge_select" on public.generation_events
  for select to authenticated
  using (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

-- Any institution member may insert an event (worker runs as service role, but
-- authenticated inserts are allowed for direct-channel triggers).
create policy "ge_insert" on public.generation_events
  for insert to authenticated
  with check (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

-- Members may update their own events (e.g. marking completed/failed from the client).
create policy "ge_update" on public.generation_events
  for update to authenticated
  using (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  )
  with check (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );
