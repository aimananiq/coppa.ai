-- Security review fixes for generated files (docs/SECURITY.md § Review log, GF-M2, GF-L1).

-- GF-L1: only the title is updatable (column privilege), in addition to the guard trigger.
revoke update on public.generated_files from authenticated;
grant update (title) on public.generated_files to authenticated;
alter function public.generated_files_guard() security invoker;

-- GF-M2: a user can always find and delete THEIR OWN stored files, even in institutions they have left,
-- so account deletion (PDPA erasure) removes every object. Reading/downloading still requires membership.
create or replace function public.my_generated_file_paths()
returns setof text language sql stable security definer set search_path = '' as $$
  select storage_path from public.generated_files where created_by = auth.uid();
$$;
revoke all on function public.my_generated_file_paths() from public, anon;
grant execute on function public.my_generated_file_paths() to authenticated;

drop policy generated_bucket_delete on storage.objects;
create policy generated_bucket_delete on storage.objects for delete to authenticated
  using (bucket_id = 'generated' and (storage.foldername(name))[2] = auth.uid()::text);
