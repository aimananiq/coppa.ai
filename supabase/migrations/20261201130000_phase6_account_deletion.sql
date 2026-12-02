-- Phase 6: account deletion (PDPA) without losing institutional records.
-- References to a deleted user become NULL ("Former member"); guards allow exactly that change.

create or replace function public.user_gone(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_user is not null and not exists (select 1 from auth.users u where u.id = p_user);
$$;

alter table public.academic_rulesets drop constraint academic_rulesets_created_by_fkey;
alter table public.academic_rulesets add constraint academic_rulesets_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table public.academic_rulesets drop constraint academic_rulesets_verified_by_fkey;
alter table public.academic_rulesets add constraint academic_rulesets_verified_by_fkey foreign key (verified_by) references auth.users (id) on delete set null;
alter table public.course_offerings drop constraint course_offerings_imported_by_fkey;
alter table public.course_offerings add constraint course_offerings_imported_by_fkey foreign key (imported_by) references auth.users (id) on delete set null;
alter table public.document_versions alter column created_by drop not null;
alter table public.document_versions drop constraint document_versions_created_by_fkey;
alter table public.document_versions add constraint document_versions_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table public.documents drop constraint documents_approved_by_fkey;
alter table public.documents add constraint documents_approved_by_fkey foreign key (approved_by) references auth.users (id) on delete set null;
alter table public.documents alter column created_by drop not null;
alter table public.documents drop constraint documents_created_by_fkey;
alter table public.documents add constraint documents_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table public.documents drop constraint documents_submitted_by_fkey;
alter table public.documents add constraint documents_submitted_by_fkey foreign key (submitted_by) references auth.users (id) on delete set null;
alter table public.institutions alter column created_by drop not null;
alter table public.institutions drop constraint institutions_created_by_fkey;
alter table public.institutions add constraint institutions_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table public.invitations drop constraint invitations_accepted_by_fkey;
alter table public.invitations add constraint invitations_accepted_by_fkey foreign key (accepted_by) references auth.users (id) on delete set null;
alter table public.invitations alter column invited_by drop not null;
alter table public.invitations drop constraint invitations_invited_by_fkey;
alter table public.invitations add constraint invitations_invited_by_fkey foreign key (invited_by) references auth.users (id) on delete set null;
alter table public.jobs drop constraint jobs_created_by_fkey;
alter table public.jobs add constraint jobs_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table public.knowledge_sources alter column uploaded_by drop not null;
alter table public.knowledge_sources drop constraint knowledge_sources_uploaded_by_fkey;
alter table public.knowledge_sources add constraint knowledge_sources_uploaded_by_fkey foreign key (uploaded_by) references auth.users (id) on delete set null;
alter table public.templates drop constraint templates_created_by_fkey;
alter table public.templates add constraint templates_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table public.templates drop constraint templates_verified_by_fkey;
alter table public.templates add constraint templates_verified_by_fkey foreign key (verified_by) references auth.users (id) on delete set null;

-- Ruleset guard: provenance stays immutable, except clearing a reference to a deleted user.
create or replace function public.guard_ruleset_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.status in ('verified', 'retired') then
    if new.key is distinct from old.key
       or new.version is distinct from old.version
       or new.rules is distinct from old.rules
       or new.source_reference is distinct from old.source_reference
       or new.institution_id is distinct from old.institution_id then
      raise exception 'verified or retired rulesets are immutable; publish a new version' using errcode = 'P0001';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then
      raise exception 'retired rulesets cannot be reactivated' using errcode = 'P0001';
    end if;
    if old.status = 'verified' and new.status = 'draft_unverified' then
      raise exception 'verified rulesets cannot return to draft' using errcode = 'P0001';
    end if;
  end if;
  new.created_by := case when new.created_by is null and public.user_gone(old.created_by) then null else old.created_by end;
  if new.status = 'verified' and old.status = 'draft_unverified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  else
    new.verified_by := case when new.verified_by is null and public.user_gone(old.verified_by) then null else old.verified_by end;
    new.verified_at := old.verified_at;
  end if;
  if new.status = 'retired' and old.status <> 'retired' then
    if exists (select 1 from public.institutions i where i.active_ruleset_id = old.id) then
      raise exception 'Choose a different active ruleset before retiring this one.' using errcode = 'P0001';
    end if;
    new.retired_at := now();
  else
    new.retired_at := old.retired_at;
  end if;
  return new;
end;
$$;

create or replace function public.guard_template_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.status in ('verified', 'retired') then
    if new.definition is distinct from old.definition
       or new.doc_type is distinct from old.doc_type
       or new.version is distinct from old.version
       or new.name is distinct from old.name
       or new.source_reference is distinct from old.source_reference
       or new.institution_id is distinct from old.institution_id then
      raise exception 'verified or retired templates are immutable; publish a new version' using errcode = 'P0001';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then
      raise exception 'retired templates cannot be reactivated' using errcode = 'P0001';
    end if;
    if old.status = 'verified' and new.status = 'draft_unverified' then
      raise exception 'verified templates cannot return to draft' using errcode = 'P0001';
    end if;
  end if;
  new.created_by := case when new.created_by is null and public.user_gone(old.created_by) then null else old.created_by end;
  if new.status = 'verified' and old.status = 'draft_unverified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  else
    new.verified_by := case when new.verified_by is null and public.user_gone(old.verified_by) then null else old.verified_by end;
    new.verified_at := old.verified_at;
  end if;
  if new.status = 'retired' and old.status <> 'retired' then
    new.retired_at := now();
  else
    new.retired_at := old.retired_at;
  end if;
  return new;
end;
$$;

-- Document workflow guard: also allow nulling approver/submitter references of deleted users.
create or replace function public.guard_document_workflow()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if coalesce(current_setting('coppa.workflow', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.current_version <> 0
       or new.approved_version is not null or new.approved_by is not null or new.approved_at is not null
       or new.submitted_by is not null or new.submitted_at is not null then
      raise exception 'new documents start as empty drafts' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status
     or new.current_version is distinct from old.current_version
     or new.approved_version is distinct from old.approved_version
     or (new.approved_by is distinct from old.approved_by and not (new.approved_by is null and public.user_gone(old.approved_by)))
     or new.approved_at is distinct from old.approved_at
     or (new.submitted_by is distinct from old.submitted_by and not (new.submitted_by is null and public.user_gone(old.submitted_by)))
     or new.submitted_at is distinct from old.submitted_at then
    raise exception 'document status and versions change only through the review workflow' using errcode = '42501';
  end if;
  return new;
end;
$$;

