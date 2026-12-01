-- Phase 4: attainment import (aggregates only), authorisation, validation, tenant isolation.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email, email_confirmed_at) values
  ('50000000-0000-0000-0000-000000000001', 'own@a.test', now()),
  ('50000000-0000-0000-0000-000000000002', 'lect@a.test', now()),
  ('50000000-0000-0000-0000-000000000003', 'view@a.test', now()),
  ('50000000-0000-0000-0000-000000000004', 'other@b.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.hist(at_score integer, n integer) returns jsonb language sql as $$
  select jsonb_agg(case when i = at_score then n else 0 end order by i) from generate_series(0, 100) i;
$$;

select pg_temp.act_as('50000000-0000-0000-0000-000000000001'); select public.create_institution('Att Uni', 'att-uni'); reset role;
select pg_temp.act_as('50000000-0000-0000-0000-000000000004'); select public.create_institution('Other Att', 'other-att'); reset role;
create temp table ids as select (select id from public.institutions where slug='att-uni') mine, (select id from public.institutions where slug='other-att') theirs;
grant select on ids to authenticated;
insert into public.memberships (institution_id, user_id, role) select mine, '50000000-0000-0000-0000-000000000002', 'lecturer' from ids;
insert into public.memberships (institution_id, user_id, role) select mine, '50000000-0000-0000-0000-000000000003', 'viewer' from ids;
insert into public.courses (id, institution_id, code, name) select '51000000-0000-0000-0000-000000000001', mine, 'C1', 'Course' from ids;
insert into public.course_outcomes (id, institution_id, course_id, code, statement) select '52000000-0000-0000-0000-000000000001', mine, '51000000-0000-0000-0000-000000000001', 'CLO1', 'Analyse things' from ids;
insert into public.courses (id, institution_id, code, name) select '51000000-0000-0000-0000-000000000002', theirs, 'T1', 'Theirs' from ids;
insert into public.course_outcomes (id, institution_id, course_id, code, statement) select '52000000-0000-0000-0000-000000000002', theirs, '51000000-0000-0000-0000-000000000002', 'CLO1', 'Their CLO' from ids;

select pg_temp.act_as('50000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-1', 3, 'scores.xlsx',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',3,'score_sum',210,'histogram',pg_temp.hist(70,3)))) $$,
  'lecturer imports aggregate results');
select is((select assessed from public.clo_results), 3, 'aggregate stored');
select lives_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-1', 2, 'v2.xlsx',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',2,'score_sum',100,'histogram',pg_temp.hist(50,2)))) $$,
  're-import replaces the session');
select is((select count(*)::int from public.course_offerings), 1, 'still one offering for the session');
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-2', 2, 'x.xlsx',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',5,'score_sum',100,'histogram',pg_temp.hist(50,2)))) $$,
  '22023', null, 'histogram must sum to the assessed count');
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-2', 2, 'x.xlsx',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000002','assessed',2,'score_sum',100,'histogram',pg_temp.hist(50,2)))) $$,
  '22023', null, 'cannot attach another course''s (tenant''s) CLO');
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000002', '2026-1', 1, 'x.xlsx', '[]') $$,
  'P0002', null, 'cannot import into another institution''s course');
select is_empty($$ delete from public.course_offerings returning 1 $$, 'lecturers cannot delete results');
select is((select source_file from public.course_offerings limit 1), null, 'no file name is stored');
-- P4-F3: implausible numbers are rejected
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-x', 1, '',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',1,'score_sum',9999999,'histogram',pg_temp.hist(50,1)))) $$,
  '22023', null, 'P4-F3: score total must match the distribution');
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-x', 1, '',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',1,'score_sum','NaN','histogram',pg_temp.hist(50,1)))) $$,
  '22023', null, 'P4-F3: NaN rejected');
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-x', 1, '',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',2,'score_sum',100,'histogram',pg_temp.hist(50,2)))) $$,
  '22023', null, 'P4-F3: cannot assess more students than the session has');
reset role;

-- Lecturers cannot read the audit log; verify the rows as superuser.
select is((select count(*)::int from public.audit_logs where institution_id = (select mine from ids) and action in ('attainment.import','attainment.replace')), 2,
  'P4-F2: every import writes an audit row (inside the function)');

-- P4-F2: another lecturer cannot replace this session; a programme leader can
insert into auth.users (id, email, email_confirmed_at) values ('50000000-0000-0000-0000-000000000005', 'lect2@a.test', now());
insert into public.memberships (institution_id, user_id, role) select mine, '50000000-0000-0000-0000-000000000005', 'lecturer' from ids;
select pg_temp.act_as('50000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-1', 1, '',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',0,'score_sum',0,'histogram',pg_temp.hist(0,0)))) $$,
  '42501', null, 'P4-F2: a different lecturer cannot overwrite a session');
reset role;

select pg_temp.act_as('50000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-3', 1, 'x.xlsx',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',1,'score_sum',50,'histogram',pg_temp.hist(50,1)))) $$,
  'P0002', null, 'viewers cannot import');
select is((select count(*)::int from public.clo_results), 1, 'viewers can read results');
reset role;

select pg_temp.act_as('50000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.course_offerings), 0, 'other institution cannot read results');
reset role;

select pg_temp.act_as('50000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.import_attainment('51000000-0000-0000-0000-000000000001', '2026-1', 1, '',
  jsonb_build_array(jsonb_build_object('clo_id','52000000-0000-0000-0000-000000000001','assessed',1,'score_sum',80.4,'histogram',pg_temp.hist(80,1)))) $$,
  'P4-F2: owner/leader can replace a session (fractional score within rounding tolerance)');
reset role;

select * from finish();
rollback;
