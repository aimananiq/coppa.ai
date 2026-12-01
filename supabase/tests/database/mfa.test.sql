-- Phase 5: institution 2FA policy enforced by has_role().
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, email_confirmed_at) values
  ('40000000-0000-0000-0000-000000000001', 'o@m.test', now()),
  ('40000000-0000-0000-0000-000000000002', 'l@m.test', now());

create or replace function pg_temp.act_as(uid uuid, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('40000000-0000-0000-0000-000000000001', 'aal1');
select public.create_institution('MFA Uni', 'mfa-uni');
reset role;
create temp table ids as select id as inst from public.institutions where slug = 'mfa-uni';
grant select on ids to authenticated;
insert into public.memberships (institution_id, user_id, role) select inst, '40000000-0000-0000-0000-000000000002', 'lecturer' from ids;

select pg_temp.act_as('40000000-0000-0000-0000-000000000001', 'aal1');
select throws_ok($$ update public.institutions set require_mfa_admins = true $$, '42501', null, 'policy needs an aal2 owner session');
reset role;
select pg_temp.act_as('40000000-0000-0000-0000-000000000001', 'aal2');
select lives_ok($$ update public.institutions set require_mfa_admins = true $$, 'aal2 owner enables the policy');
select ok(public.has_role((select inst from ids), array['owner']::public.app_role[]), 'aal2 owner keeps owner rights');
reset role;
select pg_temp.act_as('40000000-0000-0000-0000-000000000001', 'aal1');
select ok(not public.has_role((select inst from ids), array['owner']::public.app_role[]), 'aal1 owner loses owner rights under the policy');
select ok(public.is_member((select inst from ids)), 'but remains a member (read access)');
select is_empty($$ update public.memberships set role = 'viewer' where user_id = '40000000-0000-0000-0000-000000000002' returning 1 $$,
  'aal1 owner cannot manage members');
reset role;
select pg_temp.act_as('40000000-0000-0000-0000-000000000002', 'aal1');
select ok(public.has_role((select inst from ids), array['lecturer']::public.app_role[]), 'policy does not affect non-admin roles');
reset role;

-- P5-H1: personal 2FA enforced in the database for enrolled users
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 'test', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP');
select pg_temp.act_as('40000000-0000-0000-0000-000000000002', 'aal1');
select ok(not public.mfa_satisfied(), 'P5-H1: enrolled user at aal1 is not satisfied');
select is((select count(*)::int from public.institutions), 0, 'P5-H1: enrolled user at aal1 sees no institutions');
select is((select count(*)::int from public.memberships), 0, 'P5-H1: …no memberships');
select is((select count(*)::int from public.profiles), 0, 'P5-H1: …not even own profile');
select throws_ok($$ select public.create_institution('Sneaky', 'sneaky') $$, '42501', null, 'P5-H1: cannot create institutions at aal1');
reset role;
select pg_temp.act_as('40000000-0000-0000-0000-000000000002', 'aal2');
select is((select count(*)::int from public.institutions), 1, 'P5-H1: same user at aal2 regains access');
reset role;

select * from finish();
rollback;
