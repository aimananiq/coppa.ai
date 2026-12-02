-- Persistent long-form generation (Textbook Studio): textbooks → chapters → sections, with checkpoints.
-- Private to the creator. Rows are written by the background worker (service role) and by the API through narrow
-- column grants; progress shown to users is derived from these rows.

create table public.textbooks (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  project_id uuid not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  status text not null default 'planning' check (status in ('planning','planned','generating','paused','completed','partial','failed','cancelled')),
  -- run / pause / cancel requested by the user; the worker checks it between sections.
  control text not null default 'run' check (control in ('run','pause','cancel')),
  model text not null check (model ~ '^[a-z]+:[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,150}$'),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  blueprint jsonb check (blueprint is null or pg_column_size(blueprint) <= 400000),
  style_guide text check (style_guide is null or char_length(style_guide) <= 4000),
  glossary jsonb not null default '[]'::jsonb check (jsonb_typeof(glossary) = 'array' and pg_column_size(glossary) <= 400000),
  status_detail text check (status_detail is null or char_length(status_detail) <= 600),
  tokens_used bigint not null default 0,
  run_lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, institution_id),
  foreign key (project_id, institution_id) references public.academic_projects (id, institution_id) on delete cascade
);
create index textbooks_owner_idx on public.textbooks (created_by, updated_at desc);
create index textbooks_project_idx on public.textbooks (project_id);
create trigger textbooks_touch before update on public.textbooks for each row execute function public.touch_updated_at();

create table public.textbook_chapters (
  id uuid primary key default gen_random_uuid(),
  textbook_id uuid not null,
  institution_id uuid not null,
  position integer not null check (position > 0),
  title text not null check (char_length(title) between 1 and 300),
  objectives jsonb not null default '[]'::jsonb,
  clos jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending','generating','completed','failed')),
  summary text check (summary is null or char_length(summary) <= 4000),
  key_terms jsonb not null default '[]'::jsonb,
  word_count integer not null default 0,
  error text check (error is null or char_length(error) <= 600),
  updated_at timestamptz not null default now(),
  unique (textbook_id, position),
  unique (id, textbook_id),
  foreign key (textbook_id, institution_id) references public.textbooks (id, institution_id) on delete cascade
);
create trigger textbook_chapters_touch before update on public.textbook_chapters for each row execute function public.touch_updated_at();

create table public.textbook_sections (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null,
  textbook_id uuid not null,
  institution_id uuid not null,
  position integer not null check (position > 0),
  heading text not null check (char_length(heading) between 1 and 300),
  brief text not null default '' check (char_length(brief) <= 2000),
  status text not null default 'pending' check (status in ('pending','generating','completed','failed')),
  content text check (content is null or char_length(content) <= 120000),
  word_count integer not null default 0,
  attempts integer not null default 0,
  continuations integer not null default 0,
  finish_reason text check (finish_reason is null or char_length(finish_reason) <= 60),
  error text check (error is null or char_length(error) <= 600),
  -- Optional user instruction for the next (re)generation of this section.
  instruction text check (instruction is null or char_length(instruction) <= 1000),
  lease_until timestamptz,
  updated_at timestamptz not null default now(),
  unique (chapter_id, position),
  foreign key (chapter_id, textbook_id) references public.textbook_chapters (id, textbook_id) on delete cascade,
  foreign key (textbook_id, institution_id) references public.textbooks (id, institution_id) on delete cascade
);
create index textbook_sections_book_idx on public.textbook_sections (textbook_id, chapter_id, position);
create trigger textbook_sections_touch before update on public.textbook_sections for each row execute function public.touch_updated_at();

alter table public.textbooks enable row level security;
alter table public.textbook_chapters enable row level security;
alter table public.textbook_sections enable row level security;

create policy textbooks_select on public.textbooks for select to authenticated
  using (created_by = auth.uid() and public.is_member(institution_id));
create policy textbooks_insert on public.textbooks for insert to authenticated
  with check (created_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[])
    and exists (select 1 from public.academic_projects p where p.id = project_id and p.created_by = auth.uid()));
create policy textbooks_update on public.textbooks for update to authenticated
  using (created_by = auth.uid() and public.is_member(institution_id))
  with check (created_by = auth.uid() and public.is_member(institution_id));

create policy chapters_select on public.textbook_chapters for select to authenticated
  using (exists (select 1 from public.textbooks t where t.id = textbook_id and t.created_by = auth.uid() and public.is_member(t.institution_id)));
create policy sections_select on public.textbook_sections for select to authenticated
  using (exists (select 1 from public.textbooks t where t.id = textbook_id and t.created_by = auth.uid() and public.is_member(t.institution_id)));
create policy sections_update on public.textbook_sections for update to authenticated
  using (exists (select 1 from public.textbooks t where t.id = textbook_id and t.created_by = auth.uid() and public.is_member(t.institution_id)))
  with check (exists (select 1 from public.textbooks t where t.id = textbook_id and t.created_by = auth.uid() and public.is_member(t.institution_id)));

-- Narrow column privileges: users create a textbook (title/model/settings), request pause/cancel/run, and edit
-- section text or leave an instruction. Everything else (status, blueprint, counters, chapters) is worker-written.
revoke insert, update, delete on public.textbooks from authenticated;
grant insert (id, institution_id, project_id, created_by, title, model, settings) on public.textbooks to authenticated;
grant update (title, control) on public.textbooks to authenticated;
revoke insert, update, delete on public.textbook_chapters from authenticated;
revoke insert, update, delete on public.textbook_sections from authenticated;
grant update (content, word_count, instruction) on public.textbook_sections to authenticated;

-- Quota: books per user.
create or replace function public.textbooks_quota() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.textbooks where created_by = new.created_by) >= 30 then
    raise exception 'Textbook quota reached (30 per user)' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger textbooks_quota before insert on public.textbooks for each row execute function public.textbooks_quota();
