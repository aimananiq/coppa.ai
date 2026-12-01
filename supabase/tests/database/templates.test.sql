-- Phase 2: template workflow, document/template and conversation/course tenant scoping.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email, email_confirmed_at) values
  ('70000000-0000-0000-0000-000000000001', 'qa@t.test', now()),
  ('70000000-0000-0000-0000-000000000002', 'lect@t.test', now()),
  ('70000000-0000-0000-0000-000000000003', 'other@o.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('70000000-0000-0000-0000-000000000001');
select public.create_institution('Template Uni', 'template-uni');
reset role;
select pg_temp.act_as('70000000-0000-0000-0000-000000000003');
select public.create_institution('Other Uni', 'other-uni');
reset role;
create temp table ids as select
  (select id from public.institutions where slug = 'template-uni') as mine,
  (select id from public.institutions where slug = 'other-uni') as theirs;
grant select on ids to authenticated;
insert into public.memberships (institution_id, user_id, role) select mine, '70000000-0000-0000-0000-000000000002', 'lecturer' from ids;
-- 'qa' is the owner; demote nothing — owner has templates.manage too.

select is((select count(*)::int from public.templates where institution_id is null), 3, 'three platform starters seeded');
select ok(not exists (select 1 from public.templates where doc_type = 'table4'), 'no Table 4 starter is shipped');

select pg_temp.act_as('70000000-0000-0000-0000-000000000002');
select throws_ok($$
  insert into public.templates (institution_id, doc_type, name, version, source_reference, definition, created_by)
  select mine, 'assessment_plan', 'Lecturer tpl', '1.0.0', 'Some form v1', '{"sections":[]}', '70000000-0000-0000-0000-000000000002' from ids
$$, '42501', null, 'lecturers cannot create templates');
reset role;

select pg_temp.act_as('70000000-0000-0000-0000-000000000001');
select lives_ok($$
  insert into public.templates (institution_id, doc_type, name, version, source_reference, definition, created_by)
  select mine, 'assessment_plan', 'Uni assessment plan', '1.0.0', 'Uni Form AP-01 rev 3', '{"sections":[{"heading":"A"}]}', '70000000-0000-0000-0000-000000000001' from ids
$$, 'owner/QA creates a draft template');
select throws_ok($$
  insert into public.templates (institution_id, doc_type, name, version, status, verified_at, source_reference, definition, created_by)
  select mine, 'lesson_plan', 'Pre-verified', '1.0.0', 'verified', now(), 'x form', '{}', '70000000-0000-0000-0000-000000000001' from ids
$$, '42501', null, 'cannot insert a verified template');
update public.templates set status = 'verified', verified_by = '70000000-0000-0000-0000-000000000003' where name = 'Uni assessment plan';
select is((select verified_by from public.templates where name = 'Uni assessment plan'), '70000000-0000-0000-0000-000000000001'::uuid,
  'verifier is recorded by the database, not the client');
select throws_ok($$ update public.templates set definition = '{}' where name = 'Uni assessment plan' $$, 'P0001', null,
  'verified templates are immutable');
select is_empty($$ delete from public.templates where name = 'Uni assessment plan' returning 1 $$, 'verified templates cannot be deleted');
select is_empty($$ update public.templates set name = 'hijack' where institution_id is null returning 1 $$, 'platform starters are read-only');
reset role;

-- Other tenant's template cannot be used for my documents
insert into public.templates (id, institution_id, doc_type, name, version, source_reference, definition)
  select '71000000-0000-0000-0000-000000000001', theirs, 'lesson_plan', 'Their tpl', '1.0.0', 'Their form', '{"sections":[{"heading":"A"}]}' from ids;
select pg_temp.act_as('70000000-0000-0000-0000-000000000002');
select throws_ok($$
  insert into public.documents (institution_id, doc_type, title, created_by, template_id)
  select mine, 'lesson_plan', 'Doc', '70000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001' from ids
$$, '42501', null, 'documents cannot use another institution''s template');
select lives_ok($$
  insert into public.documents (institution_id, doc_type, title, created_by, template_id)
  select mine, 'assessment_plan', 'Doc', '70000000-0000-0000-0000-000000000002',
    (select id from public.templates where institution_id is null and doc_type = 'assessment_plan') from ids
$$, 'documents can use platform starters');
reset role;

-- Conversations cannot reference another tenant's course
insert into public.courses (id, institution_id, code, name) select '72000000-0000-0000-0000-000000000001', theirs, 'T1', 'Their course' from ids;
select pg_temp.act_as('70000000-0000-0000-0000-000000000002');
select throws_ok($$
  insert into public.conversations (institution_id, user_id, agent_id, course_id)
  select mine, '70000000-0000-0000-0000-000000000002', 'jarvis', '72000000-0000-0000-0000-000000000001' from ids
$$, '23503', null, 'conversation course must belong to the same institution');
reset role;

-- P2-F1: document versions cannot reference another tenant's template; template deletion is not blockable
select pg_temp.act_as('70000000-0000-0000-0000-000000000002');
select throws_ok($$
  insert into public.document_versions (document_id, institution_id, version, content, template_id, created_by)
  select (select id from public.documents where title = 'Doc' limit 1), mine, 2, '{}', '71000000-0000-0000-0000-000000000001',
         '70000000-0000-0000-0000-000000000002' from ids
$$, '42501', null, 'P2-F1: document version cannot reference another tenant''s template');
reset role;
select is((select confdeltype::text from pg_constraint where conname = 'document_versions_template_id_fkey'), 'n',
  'P2-F1: deleting a template nulls version references (cannot be blocked)');

-- P2-F3: definition shape and clean inserts
select pg_temp.act_as('70000000-0000-0000-0000-000000000001');
select throws_ok($$
  insert into public.templates (institution_id, doc_type, name, version, source_reference, definition, created_by)
  select mine, 'lesson_plan', 'Garbage', '9.9.9', 'Some form v1', '{"sections":"garbage"}', '70000000-0000-0000-0000-000000000001' from ids
$$, '23514', null, 'P2-F3: malformed definitions are rejected');
select throws_ok($$
  insert into public.templates (institution_id, doc_type, name, version, source_reference, definition, created_by, retired_at)
  select mine, 'lesson_plan', 'Preretired', '9.9.8', 'Some form v1', '{"sections":[{"heading":"A"}]}', '70000000-0000-0000-0000-000000000001', now() from ids
$$, '42501', null, 'P2-F3: cannot insert with preset retired_at');
reset role;

select * from finish();
rollback;
