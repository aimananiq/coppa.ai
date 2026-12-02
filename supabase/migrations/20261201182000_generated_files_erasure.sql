-- GF-M2 (revised): Postgres applies SELECT policies to DELETE ... WHERE, so a membership-free delete policy cannot
-- erase objects an ex-member can no longer see. Erasure on account deletion now runs server-side (ADR-021);
-- restore the stricter delete policy and drop the unused helper.
drop policy generated_bucket_delete on storage.objects;
create policy generated_bucket_delete on storage.objects for delete to authenticated
  using (bucket_id = 'generated'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_member(((storage.foldername(name))[1])::uuid));
drop function public.my_generated_file_paths();
