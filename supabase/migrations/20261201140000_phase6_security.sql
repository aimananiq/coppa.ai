-- Phase 6 security review fixes (docs/SECURITY.md § Review log, P6-M1, P6-L1..L3).

-- P6-M1: 2FA factors belong to the whole account, so a reset needs authority over EVERY institution the
-- target belongs to (owner anywhere they are a member; admin where they are not an owner).
create or replace function public.can_reset_mfa(p_target uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
     and p_target <> auth.uid()
     and public.current_aal() = 'aal2'
     and exists (select 1 from public.memberships t where t.user_id = p_target)
     and not exists (
       select 1 from public.memberships t
       where t.user_id = p_target
         and not (
           public.has_role(t.institution_id, array['owner']::public.app_role[])
           or (t.role <> 'owner' and public.has_role(t.institution_id, array['admin']::public.app_role[]))
         )
     );
$$;
revoke all on function public.can_reset_mfa(uuid) from public;
grant execute on function public.can_reset_mfa(uuid) to authenticated;

-- P6-L1: documents.created_by is provenance: immutable except when the author's account was deleted.
create or replace function public.guard_document_workflow()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.created_by := case when new.created_by is null and public.user_gone(old.created_by) then null else old.created_by end;
  end if;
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

-- P6-L2: user_gone() reveals whether a uuid is a user; only triggers (running as owner) need it.
revoke execute on function public.user_gone(uuid) from public, anon, authenticated;

-- P6-L3: serialise concurrent owner removals per institution.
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
  -- Lock the institution row so two concurrent removals cannot both see "another owner remains".
  perform 1 from public.institutions where id = old.institution_id for update;
  if not found then
    return coalesce(new, old); -- institution itself is being deleted (cascade)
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
