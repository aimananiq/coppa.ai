-- Security review fixes for the generation engine (docs/SECURITY.md § Review log, TB-1, TB-7, TB-10).

-- TB-1: users choose settings at insert, so the database bounds them (spend control starts here; the worker also
-- enforces per-book and per-institution token budgets).
alter table public.textbooks add constraint textbooks_settings_bounds check (
  jsonb_typeof(settings) = 'object'
  and (settings ->> 'budgetTokens' is null or (settings ->> 'budgetTokens')::numeric between 10000 and 600000)
  and (settings ->> 'sectionMaxTokens' is null or (settings ->> 'sectionMaxTokens')::numeric between 800 and 8000)
  and (settings ->> 'continuationMaxTokens' is null or (settings ->> 'continuationMaxTokens')::numeric between 500 and 4000)
  and (settings ->> 'maxAttempts' is null or (settings ->> 'maxAttempts')::numeric between 1 and 3)
  and (settings ->> 'maxContinuations' is null or (settings ->> 'maxContinuations')::numeric between 0 and 3)
);

-- TB-10: users can delete their own textbooks (frees quota; failed plans no longer count forever), but not while a run holds the lease.
grant delete on public.textbooks to authenticated;
create policy textbooks_delete on public.textbooks for delete to authenticated
  using (created_by = auth.uid() and public.is_member(institution_id));
create or replace function public.textbooks_delete_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.run_lease_until is not null and old.run_lease_until > now() then
    raise exception 'a running textbook cannot be deleted; cancel it first' using errcode = '55006';
  end if;
  return old;
end $$;
create trigger textbooks_delete_guard before delete on public.textbooks
  for each row execute function public.textbooks_delete_guard();

-- TB-7: while the worker holds the run lease, users cannot touch a generating section's content or counters, and a
-- section left "generating" by a crashed worker (expired lease) may be reset.
create or replace function public.textbook_sections_user_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  lease timestamptz;
begin
  if auth.role() <> 'authenticated' then return new; end if;
  select run_lease_until into lease from public.textbooks where id = new.textbook_id;
  if old.status = 'generating' and lease is not null and lease > now() then
    raise exception 'this section is being generated' using errcode = '55006';
  end if;
  if new.status is distinct from old.status and new.status <> 'pending' then
    raise exception 'sections can only be reset to pending' using errcode = '42501';
  end if;
  return new;
end $$;
