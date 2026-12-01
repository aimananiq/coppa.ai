-- Tenant isolation & RBAC tests. Run: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Fixtures: two users in two separate institutions, plus a viewer in institution A.
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'alice@a.test', '{"full_name":"Alice"}'),
  ('22222222-2222-2222-2222-222222222222', 'bob@b.test', '{}'),
  ('33333333-3333-3333-3333-333333333333', 'vera@a.test', '{}');

select is((select full_name from public.profiles where id = '11111111-1111-1111-1111-111111111111'), 'Alice',
  'profile is created for new auth users');

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Alice creates institution A, Bob creates institution B.
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.create_institution('Alpha University', 'alpha') $$, 'alice can create an institution');
reset role;
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select lives_ok($$ select public.create_institution('Beta College', 'beta') $$, 'bob can create an institution');
reset role;

-- Viewer membership for Vera in A (set up as superuser).
insert into public.memberships (institution_id, user_id, role)
select id, '33333333-3333-3333-3333-333333333333', 'viewer' from public.institutions where slug = 'alpha';

select is((select role::text from public.memberships m join public.institutions i on i.id = m.institution_id
           where i.slug = 'alpha' and m.user_id = '11111111-1111-1111-1111-111111111111'), 'owner',
  'creator becomes owner');

-- Alice: sees only her institution
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.institutions), 1, 'alice sees exactly one institution');
select is((select slug from public.institutions), 'alpha', 'alice sees only alpha');

-- Alice creates a document in A
select lives_ok($$
  insert into public.documents (institution_id, doc_type, title, created_by)
  select id, 'table4', 'Alpha Table 4', '11111111-1111-1111-1111-111111111111' from public.institutions where slug = 'alpha'
$$, 'owner can create a document');

-- Alice cannot write into B (she cannot even see B's id, so use a subquery as superuser later)
reset role;
create temp table beta_id as select id from public.institutions where slug = 'beta';
grant select on beta_id to authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select throws_ok($$
  insert into public.documents (institution_id, doc_type, title, created_by)
  select id, 'table4', 'Intrusion', '11111111-1111-1111-1111-111111111111' from beta_id
$$, '42501', null, 'alice cannot create documents in another institution');

select throws_ok($$
  insert into public.memberships (institution_id, user_id, role)
  select id, '11111111-1111-1111-1111-111111111111', 'owner' from beta_id
$$, '42501', null, 'alice cannot add herself to another institution');
reset role;

-- Bob: cannot see A's documents
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.documents), 0, 'bob cannot see alpha documents');
select is((select count(*)::int from public.profiles where id = '11111111-1111-1111-1111-111111111111'), 0,
  'bob cannot see alice''s profile');
reset role;

-- Vera (viewer in A): can read but not create documents
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.documents), 1, 'viewer can read institution documents');
select throws_ok($$
  insert into public.documents (institution_id, doc_type, title, created_by)
  select id, 'table4', 'Viewer doc', '33333333-3333-3333-3333-333333333333' from public.institutions where slug = 'alpha'
$$, '42501', null, 'viewer cannot create documents');
select is((select count(*)::int from public.audit_logs), 0, 'viewer cannot read audit logs');
reset role;

-- Conversations are private per user, even within the same institution
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
insert into public.conversations (institution_id, user_id, agent_id)
select id, '11111111-1111-1111-1111-111111111111', 'jarvis' from public.institutions where slug = 'alpha';
reset role;
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.conversations), 0, 'co-members cannot read each other''s conversations');
reset role;

-- Rulesets must cite verification consistently
select throws_ok($$
  insert into public.academic_rulesets (key, version, status, source_reference, rules)
  values ('x', '1.0.0', 'verified', 'src', '{}')
$$, '23514', null, 'a verified ruleset requires verified_at');

select * from finish();
rollback;
