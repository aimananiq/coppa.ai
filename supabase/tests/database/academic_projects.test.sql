-- Academic projects: private to the creator; document registry integrity; append-only context versions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email, email_confirmed_at) values
  ('30000000-0000-0000-0000-000000000001', 'ap-owner@t.test', now()),
  ('30000000-0000-0000-0000-000000000002', 'ap-lect@t.test', now()),
  ('30000000-0000-0000-0000-000000000003', 'ap-viewer@t.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('30000000-0000-0000-0000-000000000001'); select public.create_institution('AP Uni', 'ap-uni'); reset role;
create temp table ap as select (select id from public.institutions where slug = 'ap-uni') inst;
grant select on ap to authenticated;
insert into public.memberships (institution_id, user_id, role) select inst, '30000000-0000-0000-0000-000000000002', 'lecturer' from ap;
insert into public.memberships (institution_id, user_id, role) select inst, '30000000-0000-0000-0000-000000000003', 'viewer' from ap;

select pg_temp.act_as('30000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.academic_projects (id, institution_id, created_by, title)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'DBA4123 Marketing' from ap $$, 'creator makes a project');
select lives_ok($$ insert into public.project_documents (id, project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path)
  select '32000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001',
    'Table4.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 5000, repeat('a', 64),
    inst::text || '/30000000-0000-0000-0000-000000000001/32000000-0000-0000-0000-000000000001.xlsx' from ap $$, 'creator registers a document');
select throws_ok($$ insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'x.exe', 'application/x-msdownload', 10, repeat('b', 64),
    inst::text || '/30000000-0000-0000-0000-000000000001/x.exe' from ap $$, '23514', null, 'only the allowed document types');
select throws_ok($$ insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'y.pdf', 'application/pdf', 10, repeat('c', 64),
    inst::text || '/30000000-0000-0000-0000-000000000002/y.pdf' from ap $$, '23514', null, 'storage path must be in the uploader''s own folder');
select lives_ok($$ update public.project_documents set category = 'table4', category_source = 'user' where id = '32000000-0000-0000-0000-000000000001' $$, 'users can re-categorise');
select throws_ok($$ update public.project_documents set status = 'ready', extracted = '{"kind":"text","text":"forged"}' where id = '32000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'processing results can only be written by the worker (column privilege)');
select lives_ok($$ insert into public.academic_project_context_versions (project_id, institution_id, version, context, changed_by)
  select '31000000-0000-0000-0000-000000000001', inst, 1, '{"course":{"code":"DBA4123"}}', '30000000-0000-0000-0000-000000000001' from ap $$, 'context versions are appended');
select is_empty($$ update public.academic_project_context_versions set version = 2 returning 1 $$, 'context history cannot be edited (no update policy)');
reset role;

-- (runs as the project owner)
select pg_temp.act_as('30000000-0000-0000-0000-000000000001');
-- AP-M1: processing/approval fields cannot be set on insert; AP-M2: duplicates and quotas are database rules.
select throws_ok($$ insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path, approval_status)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'forged.pdf', 'application/pdf', 10, repeat('e', 64),
    inst::text || '/30000000-0000-0000-0000-000000000001/forged.pdf', 'approved' from ap $$, '42501', null, 'approval_status cannot be forged on insert');
select throws_ok($$ insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path, status, extracted)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'forged2.pdf', 'application/pdf', 10, repeat('f', 64),
    inst::text || '/30000000-0000-0000-0000-000000000001/forged2.pdf', 'ready', '{"kind":"text","text":"fake"}' from ap $$, '42501', null, 'status/extracted cannot be forged on insert');
select throws_ok($$ insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'dup.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 5000, repeat('a', 64),
    inst::text || '/30000000-0000-0000-0000-000000000001/dup.xlsx' from ap $$, '23505', null, 'the same file cannot be added twice to a project (atomic)');
select throws_ok($$ delete from public.academic_projects where id = '31000000-0000-0000-0000-000000000001' $$, '42501', null, 'projects cannot be deleted by users (would orphan stored files)');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) select 'project-docs', inst::text || '/30000000-0000-0000-0000-000000000001/unregistered.pdf', '30000000-0000-0000-0000-000000000001' from ap $$,
  '42501', null, 'AP-M2: no direct bucket upload without a registered, queued document row');
reset role;

-- A conversation cannot point at a project of another institution (composite FK).
insert into auth.users (id, email, email_confirmed_at) values ('30000000-0000-0000-0000-000000000009', 'ap-other@t.test', now());
select pg_temp.act_as('30000000-0000-0000-0000-000000000009'); select public.create_institution('AP Other', 'ap-other'); reset role;
select throws_ok($$ insert into public.conversations (institution_id, user_id, agent_id, project_id)
  select (select id from public.institutions where slug = 'ap-other'), '30000000-0000-0000-0000-000000000009', 'jebat', '31000000-0000-0000-0000-000000000001' $$,
  '23503', null, 'AP-L1: conversations.project_id must belong to the same institution');

-- Another member of the same institution sees nothing and cannot write into the project.
select pg_temp.act_as('30000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.academic_projects) + (select count(*)::int from public.project_documents) + (select count(*)::int from public.academic_project_context_versions), 0, 'projects, documents and history are private to their creator');
select throws_ok($$ insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000002', 'z.pdf', 'application/pdf', 10, repeat('d', 64),
    inst::text || '/30000000-0000-0000-0000-000000000002/z.pdf' from ap $$, '42501', null, 'cannot add documents to someone else''s project');
reset role;

-- Viewers (no agents.use) cannot create projects.
select pg_temp.act_as('30000000-0000-0000-0000-000000000003');
select throws_ok($$ insert into public.academic_projects (institution_id, created_by, title)
  select inst, '30000000-0000-0000-0000-000000000003', 'Viewer project' from ap $$, '42501', null, 'viewers cannot create projects (mirrors agents.use)');
reset role;

-- Storage objects are private to the uploader.
insert into storage.objects (bucket_id, name, owner)
select 'project-docs', inst::text || '/30000000-0000-0000-0000-000000000001/32000000-0000-0000-0000-000000000001.xlsx', '30000000-0000-0000-0000-000000000001' from ap;
select pg_temp.act_as('30000000-0000-0000-0000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'project-docs'), 0, 'another member cannot read the stored document');
reset role;
select pg_temp.act_as('30000000-0000-0000-0000-000000000001');
select is((select count(*)::int from storage.objects where bucket_id = 'project-docs'), 1, 'the uploader can read their document');
reset role;

-- AP-M2: per-project quota (40 documents) is enforced by the database.
insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path)
select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'bulk' || g || '.txt', 'text/plain', 10, lpad(g::text, 64, '0'),
  inst::text || '/30000000-0000-0000-0000-000000000001/bulk' || g || '.txt'
from ap, generate_series(1, 39) g;
select pg_temp.act_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into public.project_documents (project_id, institution_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_path)
  select '31000000-0000-0000-0000-000000000001', inst, '30000000-0000-0000-0000-000000000001', 'one-too-many.txt', 'text/plain', 10, repeat('9', 64),
    inst::text || '/30000000-0000-0000-0000-000000000001/one-too-many.txt' from ap $$, '54000', null, 'a project holds at most 40 documents');
reset role;

select * from finish();
rollback;
