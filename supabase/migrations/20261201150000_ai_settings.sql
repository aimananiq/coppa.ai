-- Institution AI settings: bring-your-own Anthropic API key + model choice.
-- The key is encrypted by the application (AES-256-GCM, server-only COPPA_ENCRYPTION_KEY, AAD = institution id);
-- the database never sees plaintext. Non-secret settings live in a separate table members can read.

create table public.institution_ai_settings (
  institution_id uuid primary key references public.institutions (id) on delete cascade,
  provider text not null default 'anthropic' check (provider in ('anthropic')),
  has_key boolean not null default false,
  key_last4 text check (key_last4 is null or char_length(key_last4) = 4),
  default_model text check (default_model is null or default_model ~ '^[a-z0-9][a-z0-9._-]{2,80}$'),
  effort text check (effort is null or effort in ('low', 'medium', 'high', 'xhigh', 'max')),
  -- Cached Models API result: [{id, display_name, lifecycle, max_tokens, effort_levels[], structured_outputs}]
  models jsonb not null default '[]'::jsonb check (jsonb_typeof(models) = 'array'),
  models_refreshed_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.institution_ai_secrets (
  institution_id uuid primary key references public.institutions (id) on delete cascade,
  encrypted_key text not null check (encrypted_key ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger institution_ai_settings_touch before update on public.institution_ai_settings
  for each row execute function public.touch_updated_at();
create trigger institution_ai_secrets_touch before update on public.institution_ai_secrets
  for each row execute function public.touch_updated_at();

alter table public.institution_ai_settings enable row level security;
alter table public.institution_ai_secrets enable row level security;

-- Settings: members read (model list for chat); owners/admins manage.
create policy ai_settings_select on public.institution_ai_settings for select to authenticated
  using (public.is_member(institution_id));
create policy ai_settings_write on public.institution_ai_settings for all to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]))
  with check (public.has_role(institution_id, array['owner','admin']::public.app_role[]));

-- Secrets: members may read the CIPHERTEXT (the server decrypts it for their chat requests; without the
-- server-only key it is useless); only owners/admins write or delete.
create policy ai_secrets_select on public.institution_ai_secrets for select to authenticated
  using (public.is_member(institution_id));
create policy ai_secrets_write on public.institution_ai_secrets for all to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]))
  with check (public.has_role(institution_id, array['owner','admin']::public.app_role[]));

-- Per-conversation model choice (validated by the app against the institution's model list).
alter table public.conversations add column model text
  check (model is null or model ~ '^[a-z0-9][a-z0-9._-]{2,80}$');
