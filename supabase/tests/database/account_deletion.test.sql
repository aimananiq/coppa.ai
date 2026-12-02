-- Phase 6: deleting a user keeps institutional records (references become NULL) and does not weaken guards.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, email_confirmed_at) values
  ('30000000-0000-0000-0000-000000000001', 'founder@d.test', now()),
  ('30000000-0000-0000-0000-000000000002', 'author@d.test', now()),
  ('30000000-0000-0000-0000-000000000003', 'qa@d.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('30000000-0000-0000-0000-000000000001');
select public.create_institution('Delete Uni', 'delete-uni');
reset role;
create temp table ids as select id as inst from public.institutions where slug = 'delete-uni';
grant select on ids to authenticated;
insert into public.memberships (institution_id, user_id, role) select inst, '30000000-0000-0000-0000-000000000002', 'lecturer' from ids;
insert into public.memberships (institution_id, user_id, role) select inst, '30000000-0000-0000-0000-000000000003', 'qa_officer' from ids;

select pg_temp.act_as('30000000-0000-0000-0000-000000000002');
insert into public.documents (id, institution_id, doc_type, title, created_by)
  select '31000000-0000-0000-0000-000000000001', inst, 'lesson_plan', 'Plan', '30000000-0000-0000-0000-000000000002' from ids;
insert into public.document_versions (document_id, institution_id, version, content, created_by)
  select '31000000-0000-0000-0000-000000000001', inst, 1, '{"type":"doc"}', '30000000-0000-0000-0000-000000000002' from ids;
select public.submit_document('31000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.act_as('30000000-0000-0000-0000-000000000003');
select public.review_document('31000000-0000-0000-0000-000000000001', 1, 'approved');
insert into public.academic_rulesets (institution_id, key, version, source_reference, rules, created_by)
  select inst, 'del', '1.0.0', 'Delete Uni regs', '{}', '30000000-0000-0000-0000-000000000003' from ids;
select public.verify_ruleset((select id from public.academic_rulesets where key = 'del'));
reset role;

-- Guards still protect provenance of LIVING users.
select pg_temp.act_as('30000000-0000-0000-0000-000000000003');
update public.academic_rulesets set verified_by = null where key = 'del';
select is((select verified_by from public.academic_rulesets where key = 'del'), '30000000-0000-0000-0000-000000000003'::uuid,
  'verifier of a living user cannot be cleared');
reset role;

-- Delete the author and the QA officer (as the auth admin would).
select lives_ok($$ delete from auth.users where id in ('30000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003') $$,
  'users with authored, approved and verified records can be deleted');
select is((select count(*)::int from public.documents where id = '31000000-0000-0000-0000-000000000001'), 1, 'document is kept');
select ok((select created_by is null and approved_by is null and status = 'approved' from public.documents where id = '31000000-0000-0000-0000-000000000001'),
  'document keeps its approved status; author/approver become NULL');
select is((select count(*)::int from public.document_versions where document_id = '31000000-0000-0000-0000-000000000001' and created_by is null), 1,
  'version content kept, author NULL');
select ok((select status = 'verified' and verified_by is null and verified_at is not null from public.academic_rulesets where key = 'del'),
  'ruleset stays verified with its timestamp; verifier NULL');
select is((select count(*)::int from public.memberships where user_id in ('30000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000003')), 0,
  'memberships removed');
select throws_ok($$ delete from auth.users where id = '30000000-0000-0000-0000-000000000001' $$,
  'P0001', 'An institution must keep at least one owner', 'the sole owner cannot be deleted (transfer ownership first)');

select * from finish();
rollback;
