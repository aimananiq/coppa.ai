-- Phase 5 security review fixes (docs/SECURITY.md § Review log, P5-H1).
-- Personal 2FA enforced in the database: a user with a verified factor whose session is not aal2
-- receives no tenant access at all (is_member/has_role back every tenant RLS policy).

create or replace function public.mfa_satisfied()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.current_aal() = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      );
$$;
revoke all on function public.mfa_satisfied() from public;
grant execute on function public.mfa_satisfied() to authenticated;

create or replace function public.is_member(target_institution uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.mfa_satisfied() and exists (
    select 1 from public.memberships m
    where m.institution_id = target_institution and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_role(target_institution uuid, allowed public.app_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.mfa_satisfied() and exists (
    select 1
    from public.memberships m
    join public.institutions i on i.id = m.institution_id
    where m.institution_id = target_institution
      and m.user_id = auth.uid()
      and m.role = any (allowed)
      and not (i.require_mfa_admins and m.role in ('owner', 'admin') and public.current_aal() <> 'aal2')
  );
$$;

-- Own-row policies that do not go through is_member().
drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    public.mfa_satisfied() and (
      id = auth.uid() or exists (
        select 1 from public.memberships mine
        join public.memberships theirs on theirs.institution_id = mine.institution_id
        where mine.user_id = auth.uid() and theirs.user_id = profiles.id
      )
    )
  );
drop policy profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() and public.mfa_satisfied()) with check (id = auth.uid());

-- RPCs that create memberships must not run on a single-factor session of an enrolled user.
create or replace function public.require_mfa_satisfied()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.mfa_satisfied() then
    raise exception 'Two-factor verification required.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.create_institution(p_name text, p_slug text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform public.require_mfa_satisfied();
  insert into public.institutions (name, slug, created_by) values (p_name, p_slug, auth.uid()) returning id into new_id;
  insert into public.memberships (institution_id, user_id, role) values (new_id, auth.uid(), 'owner');
  return new_id;
end;
$$;

-- accept_invitation: same body as 20261201040000 plus the 2FA check.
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
  perform public.require_mfa_satisfied();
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
  insert into public.memberships (institution_id, user_id, role) values (inv.institution_id, auth.uid(), inv.role)
  on conflict (institution_id, user_id) do nothing;
  update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
  return inv.institution_id;
end;
$$;
