-- Phase 1: invitations, active ruleset, ruleset verification/immutability,
-- last-owner protection, safer storage policies, global baseline ruleset seed.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.try_uuid(value text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return value::uuid;
exception when others then
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage policies: deny (not error) on malformed paths  (fixes PROGRESS I-1)
-- ---------------------------------------------------------------------------
drop policy if exists documents_bucket_select on storage.objects;
drop policy if exists documents_bucket_insert on storage.objects;

create policy documents_bucket_select on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and public.try_uuid((storage.foldername(name))[1]) is not null
    and public.is_member(public.try_uuid((storage.foldername(name))[1]))
  );
create policy documents_bucket_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and public.try_uuid((storage.foldername(name))[1]) is not null
    and public.has_role(public.try_uuid((storage.foldername(name))[1]),
      array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[])
  );

-- ---------------------------------------------------------------------------
-- Last-owner protection
-- ---------------------------------------------------------------------------
create or replace function public.prevent_last_owner_removal()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  remaining integer;
begin
  if old.role <> 'owner' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.role = 'owner' then
    return new;
  end if;
  -- Allow cascades when the whole institution is being deleted.
  if not exists (select 1 from public.institutions where id = old.institution_id) then
    return coalesce(new, old);
  end if;
  select count(*) into remaining
  from public.memberships
  where institution_id = old.institution_id and role = 'owner' and id <> old.id;
  if remaining = 0 then
    raise exception 'An institution must keep at least one owner' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger memberships_keep_owner
  before update or delete on public.memberships
  for each row execute function public.prevent_last_owner_removal();

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  email text not null check (email = lower(email) and position('@' in email) > 1),
  role public.app_role not null default 'lecturer',
  token_hash text not null unique,          -- sha256 hex of the secret token; the token itself is never stored
  invited_by uuid not null references auth.users (id),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create unique index invitations_pending_unique
  on public.invitations (institution_id, email) where accepted_at is null;

alter table public.invitations enable row level security;

create policy invitations_select on public.invitations for select to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]));
create policy invitations_insert on public.invitations for insert to authenticated
  with check (
    invited_by = auth.uid()
    and accepted_at is null
    and (
      public.has_role(institution_id, array['owner']::public.app_role[])
      or (public.has_role(institution_id, array['admin']::public.app_role[]) and role <> 'owner')
    )
  );
create policy invitations_delete on public.invitations for delete to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]));

-- Accept an invitation with its secret token. The signed-in user's email must match.
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invitations%rowtype;
  caller_email text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select lower(email) into caller_email from auth.users where id = auth.uid();

  select * into inv from public.invitations
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;

  if not found or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'invitation is invalid or has expired' using errcode = 'P0002';
  end if;
  if inv.email <> caller_email then
    raise exception 'invitation was issued to a different email address' using errcode = '42501';
  end if;

  insert into public.memberships (institution_id, user_id, role)
  values (inv.institution_id, auth.uid(), inv.role)
  on conflict (institution_id, user_id) do nothing;

  update public.invitations
  set accepted_at = now(), accepted_by = auth.uid()
  where id = inv.id;

  return inv.institution_id;
end;
$$;
revoke all on function public.accept_invitation(text) from public;
grant execute on function public.accept_invitation(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Rulesets: verification workflow, immutability, active ruleset per institution
-- ---------------------------------------------------------------------------
alter table public.academic_rulesets add column created_by uuid references auth.users (id);
alter table public.academic_rulesets add column retired_at timestamptz;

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
  -- Verification metadata is always set by the database, never trusted from the client.
  if new.status = 'verified' and old.status <> 'verified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  end if;
  if new.status = 'retired' and old.status <> 'retired' then
    new.retired_at := now();
  end if;
  return new;
end;
$$;

create trigger academic_rulesets_guard
  before update on public.academic_rulesets
  for each row execute function public.guard_ruleset_update();

-- Replace the broad "for all" policy: drafts are created unverified by the caller; only drafts can be deleted.
drop policy rulesets_write on public.academic_rulesets;
create policy rulesets_insert on public.academic_rulesets for insert to authenticated
  with check (
    institution_id is not null
    and status = 'draft_unverified'
    and verified_by is null
    and created_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[])
  );
create policy rulesets_update on public.academic_rulesets for update to authenticated
  using (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]))
  with check (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));
create policy rulesets_delete on public.academic_rulesets for delete to authenticated
  using (
    institution_id is not null
    and status = 'draft_unverified'
    and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[])
  );

alter table public.institutions
  add column active_ruleset_id uuid references public.academic_rulesets (id) on delete set null;

-- Only owner/admin/QA may choose the active ruleset; it must be visible to the institution and not retired.
create or replace function public.set_active_ruleset(p_institution uuid, p_ruleset uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role(p_institution, array['owner','admin','qa_officer']::public.app_role[]) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_ruleset is not null and not exists (
    select 1 from public.academic_rulesets r
    where r.id = p_ruleset
      and (r.institution_id is null or r.institution_id = p_institution)
      and r.status <> 'retired'
  ) then
    raise exception 'ruleset not available to this institution' using errcode = 'P0002';
  end if;
  update public.institutions set active_ruleset_id = p_ruleset where id = p_institution;
end;
$$;
revoke all on function public.set_active_ruleset(uuid, uuid) from public;
grant execute on function public.set_active_ruleset(uuid, uuid) to authenticated;

-- QA verification records who verified and when (sets the consistency columns atomically).
create or replace function public.verify_ruleset(p_ruleset uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  target public.academic_rulesets%rowtype;
begin
  select * into target from public.academic_rulesets where id = p_ruleset for update;
  if not found or target.institution_id is null then
    raise exception 'ruleset not found' using errcode = 'P0002';
  end if;
  if not public.has_role(target.institution_id, array['owner','admin','qa_officer']::public.app_role[]) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if target.status <> 'draft_unverified' then
    raise exception 'only draft rulesets can be verified' using errcode = 'P0001';
  end if;
  update public.academic_rulesets set status = 'verified' where id = p_ruleset;
end;
$$;
revoke all on function public.verify_ruleset(uuid) from public;
grant execute on function public.verify_ruleset(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Global baseline ruleset (mirrors src/lib/academic/ruleset.ts BASELINE_RULESET)
-- ---------------------------------------------------------------------------
insert into public.academic_rulesets (institution_id, key, version, status, source_reference, rules)
values (
  null,
  'baseline-pedagogy',
  '0.1.0',
  'draft_unverified',
  'Anderson & Krathwohl (2001), A Taxonomy for Learning, Teaching, and Assessing (revised Bloom''s taxonomy) — cognitive domain only. Regulator parameters intentionally unset.',
  '{"notionalHoursPerCredit":null,"assessmentTotalPercent":100,"taxonomyLevels":["C1","C2","C3","C4","C5","C6"],"measurableVerbs":{"C1":["define","list","recall","identify","name","state","recognise"],"C2":["explain","describe","summarise","classify","interpret","compare","discuss"],"C3":["apply","demonstrate","solve","use","implement","calculate","execute"],"C4":["analyse","differentiate","examine","organise","distinguish","investigate"],"C5":["evaluate","justify","critique","assess","judge","defend","appraise"],"C6":["create","design","construct","develop","formulate","propose","produce"]},"discouragedVerbs":["understand","know","learn","appreciate","be aware of","be familiar with"],"requireFullPloCoverage":true}'::jsonb
)
on conflict do nothing;
