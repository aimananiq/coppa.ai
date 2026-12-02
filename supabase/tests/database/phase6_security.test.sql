-- Phase 6 security regressions: cross-institution 2FA reset authority, created_by provenance, user_gone exposure.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, email_confirmed_at) values
  ('20000000-0000-0000-0000-000000000001', 'adminX@s6.test', now()),
  ('20000000-0000-0000-0000-000000000002', 'victim@s6.test', now()),
  ('20000000-0000-0000-0000-000000000003', 'ownerY@s6.test', now()),
  ('20000000-0000-0000-0000-000000000004', 'plain@s6.test', now());

create or replace function pg_temp.act_as(uid uuid, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('20000000-0000-0000-0000-000000000001', 'aal2'); select public.create_institution('Inst X', 'inst-x'); reset role;
select pg_temp.act_as('20000000-0000-0000-0000-000000000003', 'aal2'); select public.create_institution('Inst Y', 'inst-y'); reset role;
insert into public.memberships (institution_id, user_id, role) select id, '20000000-0000-0000-0000-000000000002', 'lecturer' from public.institutions where slug = 'inst-x';
insert into public.memberships (institution_id, user_id, role) select id, '20000000-0000-0000-0000-000000000002', 'owner' from public.institutions where slug = 'inst-y';
insert into public.memberships (institution_id, user_id, role) select id, '20000000-0000-0000-0000-000000000004', 'lecturer' from public.institutions where slug = 'inst-x';

select pg_temp.act_as('20000000-0000-0000-0000-000000000001', 'aal2');
select ok(not public.can_reset_mfa('20000000-0000-0000-0000-000000000002'), 'P6-M1: admin of X cannot reset 2FA of someone who also owns Y');
select ok(public.can_reset_mfa('20000000-0000-0000-0000-000000000004'), 'owner of X can reset a member who belongs only to X');
select ok(not public.can_reset_mfa('20000000-0000-0000-0000-000000000001'), 'cannot reset own 2FA this way');
reset role;
select pg_temp.act_as('20000000-0000-0000-0000-000000000001', 'aal1');
select ok(not public.can_reset_mfa('20000000-0000-0000-0000-000000000004'), 'caller must have a two-factor session');
reset role;

-- P6-L1: created_by cannot be cleared or changed while the author exists
select pg_temp.act_as('20000000-0000-0000-0000-000000000004', 'aal1');
insert into public.documents (id, institution_id, doc_type, title, created_by)
  select '21000000-0000-0000-0000-000000000001', id, 'lesson_plan', 'Mine', '20000000-0000-0000-0000-000000000004' from public.institutions where slug = 'inst-x';
update public.documents set created_by = null where id = '21000000-0000-0000-0000-000000000001';
select is((select created_by from public.documents where id = '21000000-0000-0000-0000-000000000001'), '20000000-0000-0000-0000-000000000004'::uuid,
  'P6-L1: author cannot clear created_by');
update public.documents set created_by = '20000000-0000-0000-0000-000000000001' where id = '21000000-0000-0000-0000-000000000001';
select is((select created_by from public.documents where id = '21000000-0000-0000-0000-000000000001'), '20000000-0000-0000-0000-000000000004'::uuid,
  'P6-L1: author cannot reassign created_by');
reset role;

-- P6-L2
select throws_ok($$ set local role anon; select public.user_gone('20000000-0000-0000-0000-000000000004') $$, '42501', null, 'P6-L2: anon cannot call user_gone');
reset role;
select pg_temp.act_as('20000000-0000-0000-0000-000000000004', 'aal1');
select throws_ok($$ select public.user_gone('20000000-0000-0000-0000-000000000001') $$, '42501', null, 'P6-L2: authenticated cannot call user_gone');
reset role;

select * from finish();
rollback;
