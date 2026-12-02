-- Academic projects (JEBAT): a course development workspace with uploaded documents and structured, versioned memory.
-- Private to the creator (like conversations); uploaded files live in the private 'project-docs' bucket.

create table public.academic_projects (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  status text not null default 'active' check (status in ('active','archived')),
  -- Structured academic context (validated in the app by src/lib/projects/context.ts); the source of truth for agents.
  context jsonb not null default '{}'::jsonb check (jsonb_typeof(context) = 'object' and pg_column_size(context) <= 400000),
  context_version integer not null default 0,
  canonical_table4_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, institution_id)
);
create index academic_projects_owner_idx on public.academic_projects (created_by, updated_at desc);
create trigger academic_projects_touch before update on public.academic_projects
  for each row execute function public.touch_updated_at();

create table public.project_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  institution_id uuid not null references public.institutions (id) on delete cascade,
  uploaded_by uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null check (mime_type in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain', 'text/markdown')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 15728640),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null unique,
  category text not null default 'other' check (category in (
    'table4','programme_structure','programme_outcomes','course_outcomes','programme_standards','academic_policy',
    'course_outline','lesson_plan','teaching_notes','textbook','assessment_plan','assessment_rubric','jsu',
    'clo_plo_analysis','teaching_activities','cqi_report','student_data','academic_reference','academic_template','other')),
  category_source text not null default 'auto' check (category_source in ('auto','user')),
  category_confidence smallint check (category_confidence is null or category_confidence between 0 and 100),
  -- Uploads are never treated as official standards unless a reviewer marks them approved.
  approval_status text not null default 'unverified' check (approval_status in ('unverified','approved')),
  version integer not null default 1 check (version > 0),
  replaces_id uuid references public.project_documents (id) on delete set null,
  status text not null default 'queued' check (status in ('queued','processing','ready','limited','failed')),
  status_detail text check (status_detail is null or char_length(status_detail) <= 600),
  extracted jsonb check (extracted is null or pg_column_size(extracted) <= 6000000),
  extract_stats jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  foreign key (project_id, institution_id) references public.academic_projects (id, institution_id) on delete cascade,
  constraint project_documents_path_owner check (storage_path like institution_id::text || '/' || uploaded_by::text || '/%')
);
create index project_documents_project_idx on public.project_documents (project_id, created_at);

alter table public.academic_projects
  add constraint academic_projects_table4_fk foreign key (canonical_table4_id) references public.project_documents (id) on delete set null;

-- Append-only history of the project's structured context.
create table public.academic_project_context_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  institution_id uuid not null,
  version integer not null check (version > 0),
  context jsonb not null,
  reason text check (reason is null or char_length(reason) <= 300),
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, version),
  foreign key (project_id, institution_id) references public.academic_projects (id, institution_id) on delete cascade
);

alter table public.conversations add column project_id uuid references public.academic_projects (id) on delete set null;
create index conversations_project_idx on public.conversations (project_id);

-- ---------------------------------------------------------------------------
-- RLS: creator only, while a member of the institution; writers need agents.use (same roles as generated files).
-- ---------------------------------------------------------------------------
alter table public.academic_projects enable row level security;
alter table public.project_documents enable row level security;
alter table public.academic_project_context_versions enable row level security;

create policy projects_select on public.academic_projects for select to authenticated
  using (created_by = auth.uid() and public.is_member(institution_id));
create policy projects_insert on public.academic_projects for insert to authenticated
  with check (created_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[]));
create policy projects_update on public.academic_projects for update to authenticated
  using (created_by = auth.uid() and public.is_member(institution_id))
  with check (created_by = auth.uid() and public.is_member(institution_id));
create policy projects_delete on public.academic_projects for delete to authenticated
  using (created_by = auth.uid() and public.is_member(institution_id));

create policy project_docs_select on public.project_documents for select to authenticated
  using (uploaded_by = auth.uid() and public.is_member(institution_id));
create policy project_docs_insert on public.project_documents for insert to authenticated
  with check (uploaded_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[])
    and exists (select 1 from public.academic_projects p where p.id = project_id and p.created_by = auth.uid()));
create policy project_docs_update on public.project_documents for update to authenticated
  using (uploaded_by = auth.uid() and public.is_member(institution_id))
  with check (uploaded_by = auth.uid() and public.is_member(institution_id));
create policy project_docs_delete on public.project_documents for delete to authenticated
  using (uploaded_by = auth.uid() and public.is_member(institution_id));

create policy ctx_versions_select on public.academic_project_context_versions for select to authenticated
  using (exists (select 1 from public.academic_projects p where p.id = project_id and p.created_by = auth.uid() and public.is_member(p.institution_id)));
create policy ctx_versions_insert on public.academic_project_context_versions for insert to authenticated
  with check (changed_by = auth.uid()
    and exists (select 1 from public.academic_projects p where p.id = project_id and p.created_by = auth.uid() and public.is_member(p.institution_id)));

-- Users may only change a document's category (and its source flag); processing results are written by the worker.
revoke update on public.project_documents from authenticated;
grant update (category, category_source) on public.project_documents to authenticated;
-- Projects: title/status/context/canonical table 4 only.
revoke update on public.academic_projects from authenticated;
grant update (title, status, context, context_version, canonical_table4_id) on public.academic_projects to authenticated;

-- ---------------------------------------------------------------------------
-- Private bucket: '<institution>/<user>/<document id>.<ext>'
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-docs', 'project-docs', false, 15728640, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain', 'text/markdown'])
on conflict (id) do nothing;

create policy project_docs_bucket_select on storage.objects for select to authenticated
  using (bucket_id = 'project-docs' and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_member(((storage.foldername(name))[1])::uuid));
create policy project_docs_bucket_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-docs' and (storage.foldername(name))[2] = auth.uid()::text
    and public.has_role(((storage.foldername(name))[1])::uuid,
      array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[]));
create policy project_docs_bucket_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-docs' and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_member(((storage.foldername(name))[1])::uuid));
