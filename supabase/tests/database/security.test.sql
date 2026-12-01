-- Regression tests for the Phase 1 security review findings F1–F5.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, email_confirmed_at) values
  ('90000000-0000-0000-0000-000000000001', 'owner1@s.test', now()),
  ('90000000-0000-0000-0000-000000000002', 'owner2@s.test', now()),
  ('90000000-0000-0000-0000-000000000003', 'admin@s.test', now()),
  ('90000000-0000-0000-0000-000000000004', 'attacker@x.test', now()),
  ('90000000-0000-0000-0000-000000000005', 'unconfirmed@s.test', null),
  ('90000000-0000-0000-0000-000000000006', 'lect@s.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('90000000-0000-0000-0000-000000000001');
select public.create_institution('Secure Uni', 'secure-uni');
reset role;
select pg_temp.act_as('90000000-0000-0000-0000-000000000004');
select public.create_institution('Attacker Inc', 'attacker-inc');
reset role;

create temp table ids as
  select (select id from public.institutions where slug = 'secure-uni') as victim,
         (select id from public.institutions where slug = 'attacker-inc') as attacker;
grant select on ids to authenticated;
insert into public.memberships (institution_id, user_id, role) select victim, '90000000-0000-0000-0000-000000000002', 'owner' from ids;
insert into public.memberships (institution_id, user_id, role) select victim, '90000000-0000-0000-0000-000000000003', 'admin' from ids;
insert into public.memberships (institution_id, user_id, role) select victim, '90000000-0000-0000-0000-000000000006', 'lecturer' from ids;
insert into public.programmes (id, institution_id, code, name)
  select '91000000-0000-0000-0000-000000000001', victim, 'VP', 'Victim programme' from ids;
insert into public.courses (id, institution_id, programme_id, code, name)
  select '92000000-0000-0000-0000-000000000001', victim, '91000000-0000-0000-0000-000000000001', 'VC', 'Victim course' from ids;

-- F1: admin cannot modify owner rows; nobody can move memberships between users/institutions
select pg_temp.act_as('90000000-0000-0000-0000-000000000003');
select is_empty($$ update public.memberships set role = 'viewer' where user_id = '90000000-0000-0000-0000-000000000002' returning 1 $$,
  'F1: admin cannot demote a (non-last) owner');
select is((select role::text from public.memberships where user_id = '90000000-0000-0000-0000-000000000002'), 'owner',
  'F1: owner role unchanged');
select is_empty($$ delete from public.memberships where user_id = '90000000-0000-0000-0000-000000000002' returning 1 $$,
  'F1: admin cannot remove an owner');
select throws_ok($$ update public.memberships set user_id = '90000000-0000-0000-0000-000000000004'
  where user_id = '90000000-0000-0000-0000-000000000006' $$, '42501', null, 'F1: membership cannot be reassigned to another user');
reset role;
select pg_temp.act_as('90000000-0000-0000-0000-000000000001');
select lives_ok($$ update public.memberships set role = 'admin' where user_id = '90000000-0000-0000-0000-000000000002' $$,
  'F1: an owner can still demote another owner');
reset role;

-- F2: provenance cannot be forged after verification
select pg_temp.act_as('90000000-0000-0000-0000-000000000003');
insert into public.academic_rulesets (institution_id, key, version, source_reference, rules, created_by)
  select victim, 'sec', '1.0.0', 'Secure Uni regulations s.1', '{}', '90000000-0000-0000-0000-000000000003' from ids;
select public.verify_ruleset((select id from public.academic_rulesets where key = 'sec'));
update public.academic_rulesets set verified_by = '90000000-0000-0000-0000-000000000001', verified_at = '2020-01-01', created_by = null
  where key = 'sec';
select is((select verified_by from public.academic_rulesets where key = 'sec'), '90000000-0000-0000-0000-000000000003'::uuid,
  'F2: verified_by cannot be rewritten');
select isnt((select verified_at::date from public.academic_rulesets where key = 'sec'), '2020-01-01'::date,
  'F2: verified_at cannot be backdated');
select is((select created_by from public.academic_rulesets where key = 'sec'), '90000000-0000-0000-0000-000000000003'::uuid,
  'F2: created_by cannot be rewritten');

-- F5: the active ruleset cannot be retired directly
select public.set_active_ruleset((select victim from ids), (select id from public.academic_rulesets where key = 'sec'));
select throws_ok($$ update public.academic_rulesets set status = 'retired' where key = 'sec' $$, 'P0001', null,
  'F5: active ruleset cannot be retired');
reset role;

-- F3: cross-tenant parent references are rejected
select pg_temp.act_as('90000000-0000-0000-0000-000000000004');
select throws_ok($$
  insert into public.programme_outcomes (institution_id, programme_id, code, statement)
  select attacker, '91000000-0000-0000-0000-000000000001', 'PLO9', 'Planted outcome text' from ids
$$, '23503', null, 'F3: cannot attach a PLO to another tenant''s programme');
select throws_ok($$
  insert into public.courses (institution_id, programme_id, code, name)
  select attacker, '91000000-0000-0000-0000-000000000001', 'X1', 'Planted course' from ids
$$, '23503', null, 'F3: cannot attach a course to another tenant''s programme');
select throws_ok($$
  insert into public.course_outcomes (institution_id, course_id, code, statement)
  select attacker, '92000000-0000-0000-0000-000000000001', 'CLO9', 'Planted outcome text' from ids
$$, '23503', null, 'F3: cannot attach a CLO to another tenant''s course');
reset role;

-- F4: unconfirmed email cannot accept; invitation lifetime is bounded
insert into public.invitations (institution_id, email, role, token_hash, invited_by)
  select victim, 'unconfirmed@s.test', 'viewer', encode(extensions.digest('tok-unconf', 'sha256'), 'hex'), '90000000-0000-0000-0000-000000000001' from ids;
select pg_temp.act_as('90000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.accept_invitation('tok-unconf') $$, '42501', null, 'F4: unconfirmed email cannot accept');
reset role;
select throws_ok($$
  insert into public.invitations (institution_id, email, role, token_hash, invited_by, expires_at)
  select victim, 'long@s.test', 'viewer', 'h-long', '90000000-0000-0000-0000-000000000001', now() + interval '365 days' from ids
$$, '23514', null, 'F5: invitation expiry is capped at 30 days');

select * from finish();
rollback;
