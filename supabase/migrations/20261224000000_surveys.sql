-- Survey system: surveys + survey_responses
-- Public survey forms powered by SurveyJS, responses stored in Supabase

create table public.surveys (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  schema jsonb not null default '{}',
  status text not null default 'active' check (status in ('active', 'closed', 'draft')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index idx_survey_slug on public.surveys (slug);

alter table public.surveys enable row level security;

-- Surveys are publicly readable (respondents don't need to log in)
create policy "public_read_active_surveys" on public.surveys
  for select using (status = 'active');

create table public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  data jsonb not null default '{}',
  respondent_meta jsonb not null default '{}',
  submitted_at timestamptz not null default now()
);

create index idx_sr_survey on public.survey_responses (survey_id);

alter table public.survey_responses enable row level security;

-- Responses: anyone can insert (public survey), only admins read
create policy "public_insert_responses" on public.survey_responses
  for insert with check (true);
