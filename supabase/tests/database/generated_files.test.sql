-- Generated files: private to their creator; immutable except the title; storage bound to '<inst>/<user>/'.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, email_confirmed_at) values
  ('20000000-0000-0000-0000-000000000001', 'gf-owner@t.test', now()),
  ('20000000-0000-0000-0000-000000000002', 'gf-lect@t.test', now()),
  ('20000000-0000-0000-0000-000000000003', 'gf-viewer@t.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('20000000-0000-0000-0000-000000000001'); select public.create_institution('GF Uni', 'gf-uni'); reset role;
create temp table gf as select (select id from public.institutions where slug = 'gf-uni') inst;
grant select on gf to authenticated;
insert into public.memberships (institution_id, user_id, role) select inst, '20000000-0000-0000-0000-000000000002', 'lecturer' from gf;
insert into public.memberships (institution_id, user_id, role) select inst, '20000000-0000-0000-0000-000000000003', 'viewer' from gf;

-- Owner creates a file record in their own folder.
select pg_temp.act_as('20000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.generated_files (id, institution_id, created_by, title, format, size_bytes, sha256, storage_path)
  select '21000000-0000-0000-0000-000000000001', inst, '20000000-0000-0000-0000-000000000001', 'Table 4', 'pdf', 1000, repeat('a', 64),
         inst::text || '/20000000-0000-0000-0000-000000000001/21000000-0000-0000-0000-000000000001.pdf' from gf $$, 'creator records a file in their folder');
select throws_ok($$ insert into public.generated_files (institution_id, created_by, title, format, size_bytes, sha256, storage_path)
  select inst, '20000000-0000-0000-0000-000000000001', 'Sneaky', 'pdf', 10, repeat('b', 64),
         inst::text || '/20000000-0000-0000-0000-000000000002/x.pdf' from gf $$, '23514', null, 'storage path must be in the creator''s own folder');
select throws_ok($$ insert into public.generated_files (institution_id, created_by, title, format, size_bytes, sha256, storage_path)
  select inst, '20000000-0000-0000-0000-000000000002', 'Impersonate', 'pdf', 10, repeat('c', 64),
         inst::text || '/20000000-0000-0000-0000-000000000002/y.pdf' from gf $$, '42501', null, 'cannot create files as someone else');
select throws_ok($$ insert into public.generated_files (institution_id, created_by, title, format, size_bytes, sha256, storage_path)
  select inst, '20000000-0000-0000-0000-000000000001', 'Exe', 'exe', 10, repeat('d', 64),
         inst::text || '/20000000-0000-0000-0000-000000000001/z.exe' from gf $$, '23514', null, 'only pdf/docx/xlsx formats');
select lives_ok($$ update public.generated_files set title = 'Table 4 v2' where id = '21000000-0000-0000-0000-000000000001' $$, 'creator can rename');
select throws_ok($$ update public.generated_files set storage_path = storage_path || '.bak' where id = '21000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'everything except the title is immutable');
select throws_ok($$ update public.generated_files set conversation_id = null, page_count = 9999 where id = '21000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'GF-L1: only the title column is updatable (column privilege)');
reset role;

-- Another member of the same institution cannot see, rename or delete it.
select pg_temp.act_as('20000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.generated_files), 0, 'files are private to their creator (same institution)');
select is_empty($$ update public.generated_files set title = 'hijack' returning 1 $$, 'others cannot rename');
select is_empty($$ delete from public.generated_files returning 1 $$, 'others cannot delete');
reset role;

-- Viewers (no agents.use) cannot create files.
select pg_temp.act_as('20000000-0000-0000-0000-000000000003');
select throws_ok($$ insert into public.generated_files (institution_id, created_by, title, format, size_bytes, sha256, storage_path)
  select inst, '20000000-0000-0000-0000-000000000003', 'Viewer file', 'pdf', 10, repeat('e', 64),
         inst::text || '/20000000-0000-0000-0000-000000000003/v.pdf' from gf $$, '42501', null, 'viewers cannot create files (mirrors agents.use)');
reset role;

-- Storage: objects in the 'generated' bucket are readable only from the owner's folder.
insert into storage.objects (bucket_id, name, owner)
select 'generated', inst::text || '/20000000-0000-0000-0000-000000000001/21000000-0000-0000-0000-000000000001.pdf', '20000000-0000-0000-0000-000000000001' from gf;
select pg_temp.act_as('20000000-0000-0000-0000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'generated'), 0, 'another member cannot read the stored object');
reset role;
select pg_temp.act_as('20000000-0000-0000-0000-000000000001');
select is((select count(*)::int from storage.objects where bucket_id = 'generated'), 1, 'the creator can read their stored object');
reset role;

select * from finish();
rollback;
