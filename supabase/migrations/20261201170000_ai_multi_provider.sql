-- Multiple AI providers per institution (Anthropic, OpenAI, Google Gemini, OpenRouter, Mistral, Groq, DeepSeek, xAI).
-- Model references become "<provider>:<model id>".

create table public.institution_ai_providers (
  institution_id uuid not null references public.institutions (id) on delete cascade,
  provider text not null check (provider in ('anthropic','openai','google','openrouter','mistral','groq','deepseek','xai')),
  key_last4 text check (key_last4 is null or char_length(key_last4) = 4),
  models jsonb not null default '[]'::jsonb check (jsonb_typeof(models) = 'array'),
  models_refreshed_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (institution_id, provider)
);
create trigger institution_ai_providers_touch before update on public.institution_ai_providers
  for each row execute function public.touch_updated_at();
alter table public.institution_ai_providers enable row level security;
create policy ai_providers_select on public.institution_ai_providers for select to authenticated
  using (public.is_member(institution_id));
create policy ai_providers_write on public.institution_ai_providers for all to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]))
  with check (public.has_role(institution_id, array['owner','admin']::public.app_role[]));

-- Existing Anthropic configuration moves to the per-provider table.
insert into public.institution_ai_providers (institution_id, provider, key_last4, models, models_refreshed_at, updated_by)
select institution_id, 'anthropic', key_last4, models, models_refreshed_at, updated_by
from public.institution_ai_settings where has_key;

-- Secrets: one per (institution, provider).
alter table public.institution_ai_secrets add column provider text not null default 'anthropic'
  check (provider in ('anthropic','openai','google','openrouter','mistral','groq','deepseek','xai'));
alter table public.institution_ai_secrets drop constraint institution_ai_secrets_pkey;
alter table public.institution_ai_secrets add primary key (institution_id, provider);
alter table public.institution_ai_secrets alter column provider drop default;

-- Settings keep only institution-wide preferences; model refs become "<provider>:<model>".
alter table public.institution_ai_settings drop column has_key;
alter table public.institution_ai_settings drop column key_last4;
alter table public.institution_ai_settings drop column models;
alter table public.institution_ai_settings drop column models_refreshed_at;
alter table public.institution_ai_settings drop constraint institution_ai_settings_default_model_check;
update public.institution_ai_settings set default_model = 'anthropic:' || default_model
  where default_model is not null and position(':' in default_model) = 0;
alter table public.institution_ai_settings add constraint institution_ai_settings_default_model_check
  check (default_model is null or default_model ~ '^[a-z]+:[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,150}$');

alter table public.conversations drop constraint conversations_model_check;
update public.conversations set model = 'anthropic:' || model where model is not null and position(':' in model) = 0;
alter table public.conversations add constraint conversations_model_check
  check (model is null or model ~ '^[a-z]+:[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,150}$');
