-- Textbook generation engine tables: private to the creator; users cannot forge worker-owned fields.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email, email_confirmed_at) values
  ('40000000-0000-0000-0000-000000000001', 'tb-owner@t.test', now()),
  ('40000000-0000-0000-0000-000000000002', 'tb-lect@t.test', now()),
  ('40000000-0000-0000-0000-000000000003', 'tb-viewer@t.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('40000000-0000-0000-0000-000000000001'); select public.create_institution('TB Uni', 'tb-uni'); reset role;
create temp table tb as select (select id from public.institutions where slug = 'tb-uni') inst;
grant select on tb to authenticated;
insert into public.memberships (institution_id, user_id, role) select inst, '40000000-0000-0000-0000-000000000002', 'lecturer' from tb;
insert into public.memberships (institution_id, user_id, role) select inst, '40000000-0000-0000-0000-000000000003', 'viewer' from tb;

select pg_temp.act_as('40000000-0000-0000-0000-000000000001');
insert into public.academic_projects (id, institution_id, created_by, title)
  select '41000000-0000-0000-0000-000000000001', inst, '40000000-0000-0000-0000-000000000001', 'TB project' from tb;
select lives_ok($$ insert into public.textbooks (id, institution_id, project_id, created_by, title, model)
  select '42000000-0000-0000-0000-000000000001', inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Marketing textbook', 'anthropic:claude-opus-5-5' from tb $$, 'owner creates a textbook');
select throws_ok($$ insert into public.textbooks (institution_id, project_id, created_by, title, model, status)
  select inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Forged', 'anthropic:x-model', 'completed' from tb $$, '42501', null, 'status cannot be forged on insert (column privilege)');
select throws_ok($$ insert into public.textbooks (institution_id, project_id, created_by, title, model)
  select inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Bad model', 'not a model key' from tb $$, '23514', null, 'model must be a provider-qualified key');
select lives_ok($$ update public.textbooks set control = 'pause' where id = '42000000-0000-0000-0000-000000000001' $$, 'creator can request pause');
select throws_ok($$ update public.textbooks set status = 'completed', tokens_used = 0 where id = '42000000-0000-0000-0000-000000000001' $$, '42501', null, 'status and counters are worker-owned');
select throws_ok($$ update public.textbooks set control = 'explode' where id = '42000000-0000-0000-0000-000000000001' $$, '23514', null, 'control values are constrained');
-- TB-1: user-chosen settings are bounded by the database.
select throws_ok($$ insert into public.textbooks (institution_id, project_id, created_by, title, model, settings)
  select inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Huge budget', 'anthropic:claude-opus-5-5', '{"budgetTokens": 5000000}' from tb $$, '23514', null, 'TB-1: an oversized token budget is rejected');
select throws_ok($$ insert into public.textbooks (institution_id, project_id, created_by, title, model, settings)
  select inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Huge output', 'anthropic:claude-opus-5-5', '{"sectionMaxTokens": 16000, "maxAttempts": 5}' from tb $$, '23514', null, 'TB-1: oversized output/attempt settings are rejected');
select lives_ok($$ insert into public.textbooks (id, institution_id, project_id, created_by, title, model, settings)
  select '42000000-0000-0000-0000-000000000009', inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Throwaway', 'anthropic:claude-opus-5-5', '{"budgetTokens": 200000}' from tb $$, 'in-range settings are accepted');
select lives_ok($$ delete from public.textbooks where id = '42000000-0000-0000-0000-000000000009' $$, 'TB-10: users can delete their own textbook');
reset role;

-- A running book (valid lease) cannot be deleted, and its generating sections are locked for users (TB-7).
insert into public.textbooks (id, institution_id, project_id, created_by, title, model, status, run_lease_until)
  select '42000000-0000-0000-0000-000000000008', inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Running book', 'anthropic:claude-opus-5-5', 'generating', now() + interval '5 minutes' from tb;
insert into public.textbook_chapters (id, textbook_id, institution_id, position, title)
  select '43000000-0000-0000-0000-000000000008', '42000000-0000-0000-0000-000000000008', inst, 1, 'Running chapter' from tb;
insert into public.textbook_sections (id, chapter_id, textbook_id, institution_id, position, heading, status, content)
  select '44000000-0000-0000-0000-000000000008', '43000000-0000-0000-0000-000000000008', '42000000-0000-0000-0000-000000000008', inst, 1, 'Live', 'generating', 'in progress text' from tb;
select pg_temp.act_as('40000000-0000-0000-0000-000000000001');
select throws_ok($$ delete from public.textbooks where id = '42000000-0000-0000-0000-000000000008' $$, '55006', null, 'TB-10: a running textbook cannot be deleted');
select throws_ok($$ update public.textbook_sections set content = 'tampered while generating, long enough' where id = '44000000-0000-0000-0000-000000000008' $$, '55006', null, 'TB-7: generating sections are locked for users while the lease is valid');
reset role;
update public.textbooks set run_lease_until = now() - interval '1 minute' where id = '42000000-0000-0000-0000-000000000008';
select pg_temp.act_as('40000000-0000-0000-0000-000000000001');
select lives_ok($$ update public.textbook_sections set status = 'pending', content = null where id = '44000000-0000-0000-0000-000000000008' $$, 'TB-7: after a crash (expired lease) the stuck section can be reset');
reset role;

-- Structure is written by the worker (service role / superuser here).
insert into public.textbook_chapters (id, textbook_id, institution_id, position, title)
  select '43000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', inst, 1, 'Chapter one' from tb;
insert into public.textbook_sections (id, chapter_id, textbook_id, institution_id, position, heading, status, content)
  select '44000000-0000-0000-0000-000000000001', '43000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', inst, 1, 'Intro', 'completed', 'Original text of the section.' from tb;

select pg_temp.act_as('40000000-0000-0000-0000-000000000001');
select lives_ok($$ update public.textbook_sections set content = 'Edited by the lecturer, long enough.', word_count = 6 where id = '44000000-0000-0000-0000-000000000001' $$, 'creator edits section text');
select lives_ok($$ update public.textbook_sections set status = 'pending', content = null where id = '44000000-0000-0000-0000-000000000001' $$, 'creator may reset a section to pending (regenerate)');
select throws_ok($$ update public.textbook_sections set status = 'completed' where id = '44000000-0000-0000-0000-000000000001' $$, '42501', null, 'users can never mark a section completed');
select throws_ok($$ insert into public.textbook_chapters (textbook_id, institution_id, position, title) select '42000000-0000-0000-0000-000000000001', inst, 9, 'Forged chapter' from tb $$, '42501', null, 'users cannot create chapters');
reset role;

-- Private to the creator.
select pg_temp.act_as('40000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.textbooks) + (select count(*)::int from public.textbook_chapters) + (select count(*)::int from public.textbook_sections), 0, 'textbooks, chapters and sections are private to their creator');
select is_empty($$ update public.textbooks set control = 'cancel' returning 1 $$, 'others cannot control someone else''s textbook');
reset role;

-- Viewers cannot create textbooks (mirrors agents.use).
select pg_temp.act_as('40000000-0000-0000-0000-000000000003');
select throws_ok($$ insert into public.textbooks (institution_id, project_id, created_by, title, model)
  select inst, '41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', 'Viewer book', 'anthropic:claude-opus-5-5' from tb $$, '42501', null, 'viewers cannot create textbooks');
reset role;

select * from finish();
rollback;
