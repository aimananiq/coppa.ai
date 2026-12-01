-- Security hardening from the Phase 1 review (docs/SECURITY.md § Review log, F1–F5).

-- ---------------------------------------------------------------------------
-- F1 (HIGH): admins could update owner rows directly via PostgREST.
-- USING now also checks the row's CURRENT role; tenant/user columns are immutable.
-- ---------------------------------------------------------------------------
drop policy memberships_update on public.memberships;
create policy memberships_update on public.memberships for update to authenticated
  using (
    public.has_role(institution_id, array['owner']::public.app_role[])
    or (public.has_role(institution_id, array['admin']::public.app_role[]) and role <> 'owner')
  )
  with check (
    public.has_role(institution_id, array['owner']::public.app_role[])
    or (public.has_role(institution_id, array['admin']::public.app_role[]) and role <> 'owner')
  );

create or replace function public.guard_membership_identity()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id or new.institution_id is distinct from old.institution_id then
    raise exception 'membership user and institution cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger memberships_identity_guard
  before update on public.memberships
  for each row execute function public.guard_membership_identity();

-- ---------------------------------------------------------------------------
-- F2 (MEDIUM): verification/provenance columns were editable after verification.
-- F5 (LOW): the active ruleset of any institution could be retired directly.
-- ---------------------------------------------------------------------------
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

  -- Provenance is owned by the database.
  new.created_by := old.created_by;
  if new.status = 'verified' and old.status = 'draft_unverified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  else
    new.verified_by := old.verified_by;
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

-- ---------------------------------------------------------------------------
-- F3 (MEDIUM): child rows could reference another tenant's parent row.
-- Composite foreign keys force parent and child to share institution_id.
-- ---------------------------------------------------------------------------
alter table public.programmes add constraint programmes_id_institution_key unique (id, institution_id);
alter table public.programme_outcomes add constraint programme_outcomes_id_institution_key unique (id, institution_id);
alter table public.courses add constraint courses_id_institution_key unique (id, institution_id);
alter table public.course_outcomes add constraint course_outcomes_id_institution_key unique (id, institution_id);
alter table public.documents add constraint documents_id_institution_key unique (id, institution_id);
alter table public.conversations add constraint conversations_id_institution_key unique (id, institution_id);

alter table public.programme_outcomes add constraint programme_outcomes_same_tenant
  foreign key (programme_id, institution_id) references public.programmes (id, institution_id) on delete cascade;
alter table public.courses add constraint courses_programme_same_tenant
  foreign key (programme_id, institution_id) references public.programmes (id, institution_id) on delete set null (programme_id);
alter table public.course_outcomes add constraint course_outcomes_same_tenant
  foreign key (course_id, institution_id) references public.courses (id, institution_id) on delete cascade;
alter table public.clo_plo_mappings add constraint clo_plo_mappings_clo_same_tenant
  foreign key (clo_id, institution_id) references public.course_outcomes (id, institution_id) on delete cascade;
alter table public.clo_plo_mappings add constraint clo_plo_mappings_plo_same_tenant
  foreign key (plo_id, institution_id) references public.programme_outcomes (id, institution_id) on delete cascade;
alter table public.documents add constraint documents_course_same_tenant
  foreign key (course_id, institution_id) references public.courses (id, institution_id) on delete set null (course_id);
alter table public.document_versions add constraint document_versions_same_tenant
  foreign key (document_id, institution_id) references public.documents (id, institution_id) on delete cascade;
alter table public.messages add constraint messages_same_tenant
  foreign key (conversation_id, institution_id) references public.conversations (id, institution_id) on delete cascade;

-- ---------------------------------------------------------------------------
-- F4 (LOW): invitation email binding skipped NULL emails and accepted unconfirmed addresses.
-- ---------------------------------------------------------------------------
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invitations%rowtype;
  caller_email text;
  confirmed timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select lower(email), email_confirmed_at into caller_email, confirmed from auth.users where id = auth.uid();

  select * into inv from public.invitations
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;

  if not found or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'invitation is invalid or has expired' using errcode = 'P0002';
  end if;
  if caller_email is null or confirmed is null or inv.email is distinct from caller_email then
    raise exception 'invitation was issued to a different (or unconfirmed) email address' using errcode = '42501';
  end if;

  insert into public.memberships (institution_id, user_id, role)
  values (inv.institution_id, auth.uid(), inv.role)
  on conflict (institution_id, user_id) do nothing;

  update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
  return inv.institution_id;
end;
$$;

-- F5 (LOW): bound invitation lifetime.
alter table public.invitations add constraint invitations_expiry_bounded
  check (expires_at <= created_at + interval '30 days');
