-- Security review fixes for academic projects (docs/SECURITY.md § Review log, AP-M1…M3, L1).

-- AP-M1: users may not set processing/approval fields on insert (they could forge `approved`, `ready` or `extracted`).
revoke insert on public.project_documents from authenticated;
grant insert (id, project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path, version, replaces_id)
  on public.project_documents to authenticated;
revoke insert on public.academic_projects from authenticated;
grant insert (id, institution_id, created_by, title) on public.academic_projects to authenticated;
-- No UI deletes projects; deleting one would orphan its stored files (AP-M3).
revoke delete on public.academic_projects from authenticated;

-- AP-M2: duplicates are a database invariant (no check-then-insert race) and quotas are enforced in the database.
create unique index project_documents_project_sha_idx on public.project_documents (project_id, sha256);

create or replace function public.project_documents_quota() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  n_user integer; bytes_user bigint; n_project integer;
begin
  select count(*), coalesce(sum(size_bytes), 0) into n_user, bytes_user from public.project_documents where uploaded_by = new.uploaded_by;
  select count(*) into n_project from public.project_documents where project_id = new.project_id;
  if n_project >= 40 then raise exception 'A project can hold up to 40 documents' using errcode = '54000'; end if;
  if n_user >= 300 then raise exception 'Document quota reached (300 per user)' using errcode = '54000'; end if;
  if bytes_user + new.size_bytes > 629145600 then raise exception 'Storage quota reached (600 MB per user)' using errcode = '54000'; end if;
  return new;
end $$;
create trigger project_documents_quota before insert on public.project_documents
  for each row execute function public.project_documents_quota();

create or replace function public.academic_projects_quota() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.academic_projects where created_by = new.created_by) >= 40 then
    raise exception 'Project quota reached (40 per user)' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger academic_projects_quota before insert on public.academic_projects
  for each row execute function public.academic_projects_quota();

-- Direct uploads to the bucket (bypassing the API's type checks, rate limit and quotas) need a registered, queued row.
drop policy project_docs_bucket_insert on storage.objects;
create policy project_docs_bucket_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'project-docs'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.project_documents d
      where d.storage_path = name and d.uploaded_by = auth.uid() and d.status = 'queued'
    )
  );

-- AP-L1: a conversation's project must belong to the same institution (composite FK; only project_id is nulled).
alter table public.conversations drop constraint conversations_project_id_fkey;
alter table public.conversations
  add constraint conversations_project_fk foreign key (project_id, institution_id)
  references public.academic_projects (id, institution_id) on delete set null (project_id);
