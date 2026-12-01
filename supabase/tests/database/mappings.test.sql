-- replace_course_mappings(): atomic, scoped to the course and its programme, RLS-enforced.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('b0000000-0000-0000-0000-000000000001', 'leader@a.test'),
  ('b0000000-0000-0000-0000-000000000002', 'viewer@a.test'),
  ('b0000000-0000-0000-0000-000000000003', 'other@b.test');

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('b0000000-0000-0000-0000-000000000001');
select public.create_institution('Inst A', 'a-inst');
reset role;
select pg_temp.act_as('b0000000-0000-0000-0000-000000000003');
select public.create_institution('Inst B', 'b-inst');
reset role;

-- Fixtures as superuser
insert into public.memberships (institution_id, user_id, role)
select id, 'b0000000-0000-0000-0000-000000000002', 'viewer' from public.institutions where slug = 'a-inst';
insert into public.programmes (id, institution_id, code, name)
select 'c0000000-0000-0000-0000-000000000001', id, 'P1', 'Prog' from public.institutions where slug = 'a-inst';
insert into public.programmes (id, institution_id, code, name)
select 'c0000000-0000-0000-0000-000000000002', id, 'P2', 'Other prog' from public.institutions where slug = 'a-inst';
insert into public.programme_outcomes (id, institution_id, programme_id, code, statement)
select 'd0000000-0000-0000-0000-000000000001', id, 'c0000000-0000-0000-0000-000000000001', 'PLO1', 'Apply knowledge' from public.institutions where slug = 'a-inst';
insert into public.programme_outcomes (id, institution_id, programme_id, code, statement)
select 'd0000000-0000-0000-0000-000000000002', id, 'c0000000-0000-0000-0000-000000000002', 'PLO1', 'Other programme PLO' from public.institutions where slug = 'a-inst';
insert into public.courses (id, institution_id, programme_id, code, name)
select 'e0000000-0000-0000-0000-000000000001', id, 'c0000000-0000-0000-0000-000000000001', 'C1', 'Course' from public.institutions where slug = 'a-inst';
insert into public.course_outcomes (id, institution_id, course_id, code, statement)
select 'f0000000-0000-0000-0000-000000000001', id, 'e0000000-0000-0000-0000-000000000001', 'CLO1', 'Analyse algorithms' from public.institutions where slug = 'a-inst';

select pg_temp.act_as('b0000000-0000-0000-0000-000000000001');
select is(
  public.replace_course_mappings('e0000000-0000-0000-0000-000000000001',
    '[{"clo":"f0000000-0000-0000-0000-000000000001","plo":"d0000000-0000-0000-0000-000000000001"},
      {"clo":"f0000000-0000-0000-0000-000000000001","plo":"d0000000-0000-0000-0000-000000000002"}]'),
  1, 'only pairs from the course''s own programme are inserted');
select is((select count(*)::int from public.clo_plo_mappings), 1, 'one mapping stored');
select is(public.replace_course_mappings('e0000000-0000-0000-0000-000000000001', '[]'), 0, 'empty list clears');
select is((select count(*)::int from public.clo_plo_mappings), 0, 'mappings cleared');
reset role;

select pg_temp.act_as('b0000000-0000-0000-0000-000000000002');
select throws_ok($$
  select public.replace_course_mappings('e0000000-0000-0000-0000-000000000001',
    '[{"clo":"f0000000-0000-0000-0000-000000000001","plo":"d0000000-0000-0000-0000-000000000001"}]')
$$, '42501', null, 'viewer cannot write mappings');
reset role;

select pg_temp.act_as('b0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.replace_course_mappings('e0000000-0000-0000-0000-000000000001', '[]') $$,
  'P0002', null, 'other institution cannot even see the course');
reset role;

select pg_temp.act_as('b0000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.replace_course_mappings('e0000000-0000-0000-0000-000000000001',
  '[{"clo":"f0000000-0000-0000-0000-000000000001","plo":"d0000000-0000-0000-0000-000000000001"}]') $$, 'leader re-maps');
reset role;

select * from finish();
rollback;
