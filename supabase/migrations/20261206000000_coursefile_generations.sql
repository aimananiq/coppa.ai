-- Course-file generation pipeline: generation requests, generated documents,
-- shared academic reference cache, and subscription tracking.
-- See docs/DATABASE.md for the entity overview.

-- ---------------------------------------------------------------------------
-- coursefile_generations
-- Tracks each course-file generation request (one per course per channel).
-- ---------------------------------------------------------------------------
create table public.coursefile_generations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  user_id uuid not null,
  course_code text not null,
  course_name text not null,
  course_context jsonb not null default '{}'::jsonb,
  academic_refs jsonb,
  status text not null default 'pending'
    check (status in ('pending','extracting','searching','generating','completed','failed')),
  quality_score integer check (quality_score between 0 and 100),
  channel text not null default 'whatsapp'
    check (channel in ('whatsapp','web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_cg_institution on public.coursefile_generations (institution_id);
create index idx_cg_user on public.coursefile_generations (user_id);
create index idx_cg_status on public.coursefile_generations (status);

alter table public.coursefile_generations enable row level security;

create policy "cg_select" on public.coursefile_generations
  for select to authenticated
  using (
    user_id = auth.uid()
    and institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

create policy "cg_insert" on public.coursefile_generations
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

create policy "cg_update" on public.coursefile_generations
  for update to authenticated
  using (
    user_id = auth.uid()
    and institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- coursefile_documents
-- Individual generated documents that belong to a generation request.
-- ---------------------------------------------------------------------------
create table public.coursefile_documents (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null references public.coursefile_generations (id) on delete cascade,
  institution_id uuid not null references public.institutions (id) on delete cascade,
  doc_type text not null
    check (doc_type in ('table4','textbook','lesson_plan','jsu','cap','teaching_activities','cqi')),
  title text not null,
  file_path text not null,
  file_format text not null default 'pdf'
    check (file_format in ('pdf','docx')),
  file_size integer,
  page_count integer,
  quality_score integer check (quality_score between 0 and 100),
  validation_results jsonb,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index idx_cd_generation on public.coursefile_documents (generation_id);
create index idx_cd_institution on public.coursefile_documents (institution_id);

alter table public.coursefile_documents enable row level security;

create policy "cd_select" on public.coursefile_documents
  for select to authenticated
  using (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

create policy "cd_insert" on public.coursefile_documents
  for insert to authenticated
  with check (
    institution_id in (
      select institution_id from public.memberships where user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- academic_references
-- Shared cache of academic paper search results keyed by topic.
-- Not tenant-scoped — readable by all authenticated users.
-- ---------------------------------------------------------------------------
create table public.academic_references (
  topic_key text primary key,
  results jsonb not null default '[]'::jsonb,
  paper_count integer not null default 0,
  q1_count integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index idx_ar_expires on public.academic_references (expires_at);

alter table public.academic_references enable row level security;

create policy "ar_select_authenticated" on public.academic_references
  for select to authenticated
  using (true);

-- Only the service role (worker) may write to this cache.

-- ---------------------------------------------------------------------------
-- subscriptions
-- Per-user subscription and usage tracking within an institution.
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  user_id uuid not null,
  tier text not null check (tier in ('basic','pro','team')),
  generations_included integer not null,
  generations_used integer not null default 0,
  period_start timestamptz not null,
  period_end timestamptz not null,
  status text not null default 'active'
    check (status in ('active','cancelled','expired')),
  created_at timestamptz not null default now()
);

create index idx_sub_user on public.subscriptions (user_id);

alter table public.subscriptions enable row level security;

create policy "sub_select" on public.subscriptions
  for select to authenticated
  using (user_id = auth.uid());
