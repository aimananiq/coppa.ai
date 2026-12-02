-- Users may ask for a section to be regenerated: reset it to 'pending' (and its progress counters). The status can
-- only ever be moved to 'pending' by users (the worker owns every other transition).
grant update (status, attempts, continuations, finish_reason, error) on public.textbook_sections to authenticated;

create or replace function public.textbook_sections_user_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  -- Only user sessions are restricted; the worker (service role) is not 'authenticated'.
  if auth.role() = 'authenticated' and new.status is distinct from old.status then
    if new.status <> 'pending' or old.status = 'generating' then
      raise exception 'sections can only be reset to pending (and not while generating)' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger textbook_sections_user_guard before update on public.textbook_sections
  for each row execute function public.textbook_sections_user_guard();
