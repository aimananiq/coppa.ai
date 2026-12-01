-- Phase 1: invitations, roles, owner protection, rulesets, storage. Run: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email, email_confirmed_at) values
  ('a0000000-0000-0000-0000-000000000001', 'owner@uni.test', now()),
  ('a0000000-0000-0000-0000-000000000002', 'admin@uni.test', now()),
  ('a0000000-0000-0000-0000-000000000003', 'newbie@uni.test', now()),
  ('a0000000-0000-0000-0000-000000000004', 'outsider@other.test', now()),
  ('a0000000-0000-0000-0000-000000000005', 'qa@uni.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
select public.create_institution('Uni', 'uni');
reset role;
create temp table ctx as select id as inst from public.institutions where slug = 'uni';
grant select on ctx to authenticated;
insert into public.memberships (institution_id, user_id, role) select inst, 'a0000000-0000-0000-0000-000000000002', 'admin' from ctx;
insert into public.memberships (institution_id, user_id, role) select inst, 'a0000000-0000-0000-0000-000000000005', 'qa_officer' from ctx;

-- ----- Invitations -----
select pg_temp.act_as('a0000000-0000-0000-0000-000000000002');
select lives_ok($$
  insert into public.invitations (institution_id, email, role, token_hash, invited_by)
  select inst, 'newbie@uni.test', 'lecturer', encode(extensions.digest('tok-good', 'sha256'), 'hex'), 'a0000000-0000-0000-0000-000000000002' from ctx
$$, 'admin can invite a lecturer');
select throws_ok($$
  insert into public.invitations (institution_id, email, role, token_hash, invited_by)
  select inst, 'boss@uni.test', 'owner', encode(extensions.digest('tok-owner', 'sha256'), 'hex'), 'a0000000-0000-0000-0000-000000000002' from ctx
$$, '42501', null, 'admin cannot invite an owner');
select throws_ok($$
  insert into public.invitations (institution_id, email, role, token_hash, invited_by)
  select inst, 'newbie@uni.test', 'viewer', encode(extensions.digest('tok-dup', 'sha256'), 'hex'), 'a0000000-0000-0000-0000-000000000002' from ctx
$$, '23505', null, 'only one pending invitation per email');
reset role;

select pg_temp.act_as('a0000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.invitations), 0, 'QA officer cannot see invitations');
reset role;

select pg_temp.act_as('a0000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.accept_invitation('tok-good') $$, '42501', null, 'invitation cannot be accepted by a different email');
select throws_ok($$ select public.accept_invitation('nope') $$, 'P0002', null, 'unknown token is rejected');
reset role;

select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.institutions), 0, 'invitee sees nothing before accepting');
select lives_ok($$ select public.accept_invitation('tok-good') $$, 'invitee accepts with matching email');
select is((select role::text from public.memberships where user_id = 'a0000000-0000-0000-0000-000000000003'), 'lecturer', 'invitee becomes lecturer');
select throws_ok($$ select public.accept_invitation('tok-good') $$, 'P0002', null, 'invitation cannot be reused');
reset role;

-- Expired invitations
insert into public.invitations (institution_id, email, role, token_hash, invited_by, expires_at)
select inst, 'outsider@other.test', 'viewer', encode(extensions.digest('tok-old', 'sha256'), 'hex'), 'a0000000-0000-0000-0000-000000000001', now() - interval '1 day' from ctx;
select pg_temp.act_as('a0000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.accept_invitation('tok-old') $$, 'P0002', null, 'expired invitation is rejected');
reset role;

-- ----- Role management & owner protection -----
select pg_temp.act_as('a0000000-0000-0000-0000-000000000002');
select throws_ok($$
  update public.memberships set role = 'owner' where user_id = 'a0000000-0000-0000-0000-000000000003'
$$, '42501', null, 'admin cannot promote to owner');
select lives_ok($$
  update public.memberships set role = 'viewer' where user_id = 'a0000000-0000-0000-0000-000000000003'
$$, 'admin can change a lecturer to viewer');
reset role;
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.memberships where role = 'viewer'
  and user_id = 'a0000000-0000-0000-0000-000000000003'), 1, 'role change took effect');
select is_empty($$ update public.memberships set role = 'owner' where user_id = 'a0000000-0000-0000-0000-000000000003' returning 1 $$,
  'viewer cannot change roles (no rows updated)');
reset role;
select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
select throws_ok($$
  delete from public.memberships where user_id = 'a0000000-0000-0000-0000-000000000001'
$$, 'P0001', 'An institution must keep at least one owner', 'last owner cannot leave');
select throws_ok($$
  update public.memberships set role = 'admin' where user_id = 'a0000000-0000-0000-0000-000000000001'
$$, 'P0001', 'An institution must keep at least one owner', 'last owner cannot demote themselves');
reset role;

-- ----- Rulesets -----
select is((select count(*)::int from public.academic_rulesets where institution_id is null and key = 'baseline-pedagogy'), 1,
  'global baseline ruleset is seeded');

select pg_temp.act_as('a0000000-0000-0000-0000-000000000005');
select lives_ok($$
  insert into public.academic_rulesets (institution_id, key, version, source_reference, rules, created_by)
  select inst, 'uni-rules', '1.0.0', 'Uni Academic Regulations 2026, s.4', '{"assessmentTotalPercent":100}', 'a0000000-0000-0000-0000-000000000005' from ctx
$$, 'QA officer can create a draft ruleset');
select throws_ok($$
  insert into public.academic_rulesets (institution_id, key, version, status, verified_at, source_reference, rules, created_by)
  select inst, 'uni-rules', '1.0.1', 'verified', now(), 'x', '{}', 'a0000000-0000-0000-0000-000000000005' from ctx
$$, '42501', null, 'cannot insert an already-verified ruleset');
select lives_ok($$ select public.verify_ruleset((select id from public.academic_rulesets where key = 'uni-rules')) $$, 'QA officer verifies the ruleset');
select is((select verified_by from public.academic_rulesets where key = 'uni-rules'), 'a0000000-0000-0000-0000-000000000005'::uuid,
  'verification records the verifying user');
select throws_ok($$ update public.academic_rulesets set rules = '{}' where key = 'uni-rules' $$, 'P0001', null,
  'verified rulesets are immutable');
select is_empty($$ delete from public.academic_rulesets where key = 'uni-rules' returning 1 $$, 'verified rulesets cannot be deleted');
select lives_ok($$ select public.set_active_ruleset((select inst from ctx), (select id from public.academic_rulesets where key = 'uni-rules')) $$,
  'QA officer sets the active ruleset');
reset role;

select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.set_active_ruleset((select inst from ctx), null) $$, '42501', null, 'viewer cannot change the active ruleset');
reset role;

-- ----- Storage -----
select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('documents', 'not-a-uuid/file.docx') $$,
  '42501', null, 'malformed storage path is denied cleanly');
reset role;

select is(public.try_uuid('nope'), null, 'try_uuid returns null for invalid input');

select * from finish();
rollback;
