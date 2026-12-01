-- Phase 5: optional institution policy requiring two-factor authentication for owners and admins.
-- Enforced in the database: without an aal2 session, owner/admin memberships grant only member-level access.

alter table public.institutions add column require_mfa_admins boolean not null default false;

create or replace function public.current_aal()
returns text
language sql stable set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1');
$$;

create or replace function public.has_role(target_institution uuid, allowed public.app_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.institutions i on i.id = m.institution_id
    where m.institution_id = target_institution
      and m.user_id = auth.uid()
      and m.role = any (allowed)
      and not (i.require_mfa_admins and m.role in ('owner', 'admin') and public.current_aal() <> 'aal2')
  );
$$;

-- Only an owner with a two-factor session may change the policy (prevents an admin, or a stolen
-- single-factor owner session, from switching it off).
create or replace function public.guard_institution_mfa_policy()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.require_mfa_admins is distinct from old.require_mfa_admins then
    if public.current_aal() <> 'aal2' or not exists (
      select 1 from public.memberships m where m.institution_id = new.id and m.user_id = auth.uid() and m.role = 'owner'
    ) then
      raise exception 'Only an owner signed in with two-factor authentication can change this policy.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger institutions_mfa_policy_guard before update on public.institutions
  for each row execute function public.guard_institution_mfa_policy();
