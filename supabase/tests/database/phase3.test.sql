-- Phase 3: review workflow and knowledge base.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

insert into auth.users (id, email, email_confirmed_at) values
  ('60000000-0000-0000-0000-000000000001', 'owner@r.test', now()),
  ('60000000-0000-0000-0000-000000000002', 'lecturer@r.test', now()),
  ('60000000-0000-0000-0000-000000000003', 'leader@r.test', now()),
  ('60000000-0000-0000-0000-000000000004', 'viewer@r.test', now()),
  ('60000000-0000-0000-0000-000000000005', 'other@o.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('60000000-0000-0000-0000-000000000001');
select public.create_institution('Review Uni', 'review-uni');
reset role;
select pg_temp.act_as('60000000-0000-0000-0000-000000000005');
select public.create_institution('Other Review', 'other-review');
reset role;
create temp table ids as select
  (select id from public.institutions where slug = 'review-uni') as mine,
  (select id from public.institutions where slug = 'other-review') as theirs;
grant select on ids to authenticated;
insert into public.memberships (institution_id, user_id, role) select mine, '60000000-0000-0000-0000-000000000002', 'lecturer' from ids;
insert into public.memberships (institution_id, user_id, role) select mine, '60000000-0000-0000-0000-000000000003', 'programme_leader' from ids;
insert into public.memberships (institution_id, user_id, role) select mine, '60000000-0000-0000-0000-000000000004', 'viewer' from ids;

-- Lecturer writes a document (v1)
select pg_temp.act_as('60000000-0000-0000-0000-000000000002');
insert into public.documents (id, institution_id, doc_type, title, created_by)
  select '61000000-0000-0000-0000-000000000001', mine, 'assessment_plan', 'Plan', '60000000-0000-0000-0000-000000000002' from ids;
insert into public.document_versions (document_id, institution_id, version, content, created_by)
  select '61000000-0000-0000-0000-000000000001', mine, 1, '{"type":"doc"}', '60000000-0000-0000-0000-000000000002' from ids;

select throws_ok($$ update public.documents set status = 'approved' where id = '61000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'status cannot be changed directly');
select throws_ok($$ update public.documents set approved_version = 1 where id = '61000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'approval columns cannot be changed directly');
select is((select current_version from public.documents where id = '61000000-0000-0000-0000-000000000001'), 1,
  'inserting v1 advanced current_version');
select throws_ok($$ update public.documents set current_version = 9 where id = '61000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'P3-F1: current_version cannot be moved directly');
select throws_ok($$
  insert into public.documents (institution_id, doc_type, title, created_by, status, approved_version)
  select mine, 'lesson_plan', 'Pre-approved', '60000000-0000-0000-0000-000000000002', 'approved', 1 from ids
$$, '42501', null, 'P3-F1: documents cannot be inserted already approved');
select throws_ok($$
  insert into public.document_versions (document_id, institution_id, version, content, created_by)
  select '61000000-0000-0000-0000-000000000001', mine, 5, '{"type":"doc"}', '60000000-0000-0000-0000-000000000002' from ids
$$, '40001', null, 'P3-F1: versions must be sequential');
select lives_ok($$ update public.documents set title = 'Plan v2' where id = '61000000-0000-0000-0000-000000000001' $$,
  'ordinary edits still work');
select lives_ok($$ select public.submit_document('61000000-0000-0000-0000-000000000001', 'Ready') $$, 'author submits for review');
select is((select status::text from public.documents where id = '61000000-0000-0000-0000-000000000001'), 'in_review', 'status is in_review');
select throws_ok($$
  insert into public.document_versions (document_id, institution_id, version, content, created_by)
  select '61000000-0000-0000-0000-000000000001', mine, 2, '{"type":"doc"}', '60000000-0000-0000-0000-000000000002' from ids
$$, 'P0001', null, 'documents under review are locked');
select throws_ok($$ select public.review_document('61000000-0000-0000-0000-000000000001', 1, 'approved') $$,
  '42501', null, 'lecturers cannot approve');
select throws_ok($$ insert into public.document_reviews (institution_id, document_id, version, actor_id, decision)
  select mine, '61000000-0000-0000-0000-000000000001', 1, '60000000-0000-0000-0000-000000000002', 'approved' from ids $$,
  '42501', null, 'review records cannot be forged directly');
reset role;

select pg_temp.act_as('60000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.withdraw_document('61000000-0000-0000-0000-000000000001') $$, '42501', null, 'viewer cannot withdraw');
select lives_ok($$ select public.comment_document('61000000-0000-0000-0000-000000000001', 'Looks fine to me') $$, 'any member can comment');
reset role;

select pg_temp.act_as('60000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.review_document('61000000-0000-0000-0000-000000000001', 1, 'approved') $$,
  'P0002', null, 'other institution cannot review');
select is((select count(*)::int from public.document_reviews), 0, 'other institution cannot read reviews');
reset role;

select pg_temp.act_as('60000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.review_document('61000000-0000-0000-0000-000000000001', 1, 'changes_requested', '  ') $$,
  'P0001', null, 'changes requested needs a comment');
select throws_ok($$ select public.review_document('61000000-0000-0000-0000-000000000001', 2, 'approved') $$,
  '40001', null, 'P3-F1: cannot approve a version other than the current one');
select lives_ok($$ select public.review_document('61000000-0000-0000-0000-000000000001', 1, 'approved', 'Good') $$, 'programme leader approves');
select is((select approved_version from public.documents where id = '61000000-0000-0000-0000-000000000001'), 1, 'approved version recorded');
select is((select approved_by from public.documents where id = '61000000-0000-0000-0000-000000000001'), '60000000-0000-0000-0000-000000000003'::uuid, 'approver recorded');
reset role;

-- Editing an approved document returns it to draft (approval history kept)
select pg_temp.act_as('60000000-0000-0000-0000-000000000002');
insert into public.document_versions (document_id, institution_id, version, content, created_by)
  select '61000000-0000-0000-0000-000000000001', mine, 2, '{"type":"doc"}', '60000000-0000-0000-0000-000000000002' from ids;
select is((select status::text from public.documents where id = '61000000-0000-0000-0000-000000000001'), 'draft', 'new version after approval → draft');
select is((select array_agg(decision order by created_at)::text from public.document_reviews), '{submitted,comment,approved}', 'review history');
reset role;

-- Separation of duties: the leader authors and submits; the leader cannot approve own document
select pg_temp.act_as('60000000-0000-0000-0000-000000000003');
insert into public.documents (id, institution_id, doc_type, title, created_by) select '61000000-0000-0000-0000-000000000002', mine, 'lesson_plan', 'Mine', '60000000-0000-0000-0000-000000000003' from ids;
select public.submit_document('61000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.review_document('61000000-0000-0000-0000-000000000002', 0, 'approved') $$, '40001', null,
  'cannot approve a document with no content version');
reset role;

-- P3-F3: a leader who edited a lecturer's document cannot approve it
select pg_temp.act_as('60000000-0000-0000-0000-000000000002');
insert into public.documents (id, institution_id, doc_type, title, created_by) select '61000000-0000-0000-0000-000000000003', mine, 'lesson_plan', 'Shared', '60000000-0000-0000-0000-000000000002' from ids;
insert into public.document_versions (document_id, institution_id, version, content, created_by)
  select '61000000-0000-0000-0000-000000000003', mine, 1, '{"type":"doc"}', '60000000-0000-0000-0000-000000000002' from ids;
reset role;
select pg_temp.act_as('60000000-0000-0000-0000-000000000003');
insert into public.document_versions (document_id, institution_id, version, content, created_by)
  select '61000000-0000-0000-0000-000000000003', mine, 2, '{"type":"doc"}', '60000000-0000-0000-0000-000000000003' from ids;
reset role;
select pg_temp.act_as('60000000-0000-0000-0000-000000000002');
select public.submit_document('61000000-0000-0000-0000-000000000003');
reset role;
select pg_temp.act_as('60000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.review_document('61000000-0000-0000-0000-000000000003', 2, 'approved') $$, 'P0001', null,
  'P3-F3: editors of any version cannot approve');
reset role;

-- ----- Knowledge base -----
select pg_temp.act_as('60000000-0000-0000-0000-000000000002');
select throws_ok($$ insert into public.knowledge_sources (institution_id, title, file_name, mime_type, size_bytes, storage_path, uploaded_by)
  select mine, 'Regs', 'r.txt', 'text/plain', 10, mine || '/knowledge/a-r.txt', '60000000-0000-0000-0000-000000000002' from ids $$,
  '42501', null, 'lecturers cannot add knowledge sources');
reset role;
select pg_temp.act_as('60000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into public.knowledge_sources (institution_id, title, file_name, mime_type, size_bytes, storage_path, uploaded_by, status)
  select mine, 'Regs', 'r.txt', 'text/plain', 10, mine || '/knowledge/b-r.txt', '60000000-0000-0000-0000-000000000001', 'ready' from ids $$,
  '42501', null, 'sources cannot be inserted as ready');
select throws_ok($$ insert into public.knowledge_sources (institution_id, title, file_name, mime_type, size_bytes, storage_path, uploaded_by)
  select mine, 'Regs', 'r.txt', 'text/plain', 10, theirs || '/knowledge/c-r.txt', '60000000-0000-0000-0000-000000000001' from ids $$,
  '23514', null, 'storage path must be under the institution''s knowledge folder');
select throws_ok($$ insert into public.knowledge_sources (id, institution_id, title, file_name, mime_type, size_bytes, storage_path, uploaded_by)
  select '63000000-0000-0000-0000-000000000001', mine, 'Steal', 'x.docx', 'text/plain', 10,
    mine || '/knowledge/63000000-0000-0000-0000-000000000001-../../' || theirs || '/exports/d/v1.docx', '60000000-0000-0000-0000-000000000001' from ids $$,
  '23514', null, 'P3-F2: path traversal in storage_path is rejected');
select lives_ok($$ insert into public.knowledge_sources (id, institution_id, title, file_name, mime_type, size_bytes, storage_path, uploaded_by)
  select '63000000-0000-0000-0000-000000000002', mine, 'Ok', 'ok.txt', 'text/plain', 10,
    mine || '/knowledge/63000000-0000-0000-0000-000000000002-ok.txt', '60000000-0000-0000-0000-000000000001' from ids $$,
  'P3-F2: well-formed path accepted');
reset role;

-- Worker-side data (as superuser) then search as members
insert into public.knowledge_sources (id, institution_id, title, file_name, mime_type, size_bytes, storage_path, uploaded_by, status)
  select '62000000-0000-0000-0000-000000000001', mine, 'Academic Regulations', 'regs.txt', 'text/plain', 100, mine || '/knowledge/62000000-0000-0000-0000-000000000001-regs.txt', '60000000-0000-0000-0000-000000000001', 'ready' from ids;
insert into public.knowledge_chunks (institution_id, source_id, source_path, chunk_index, content)
  select mine, '62000000-0000-0000-0000-000000000001', mine || '/knowledge/regs.txt', 0, 'Final examination weightage shall not exceed sixty percent.' from ids;
insert into public.knowledge_sources (id, institution_id, title, file_name, mime_type, size_bytes, storage_path, uploaded_by, status)
  select '62000000-0000-0000-0000-000000000002', theirs, 'Their secrets', 's.txt', 'text/plain', 100, theirs || '/knowledge/62000000-0000-0000-0000-000000000002-s.txt', '60000000-0000-0000-0000-000000000005', 'ready' from ids;
insert into public.knowledge_chunks (institution_id, source_id, source_path, chunk_index, content)
  select theirs, '62000000-0000-0000-0000-000000000002', theirs || '/knowledge/s.txt', 0, 'Final examination secret plan.' from ids;

select pg_temp.act_as('60000000-0000-0000-0000-000000000004');
select is((select title from public.search_knowledge((select mine from ids), 'final examination weightage', 5) limit 1), 'Academic Regulations',
  'members can search their institution''s knowledge');
select is((select count(*)::int from public.search_knowledge((select theirs from ids), 'final examination', 5)), 0,
  'searching another institution returns nothing (RLS)');
reset role;

select * from finish();
rollback;
