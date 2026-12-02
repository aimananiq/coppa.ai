-- Institution AI settings and encrypted key storage.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email, email_confirmed_at) values
  ('10000000-0000-0000-0000-000000000001', 'own@ai.test', now()),
  ('10000000-0000-0000-0000-000000000002', 'lect@ai.test', now()),
  ('10000000-0000-0000-0000-000000000003', 'other@ai.test', now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('10000000-0000-0000-0000-000000000001'); select public.create_institution('AI Uni', 'ai-uni'); reset role;
select pg_temp.act_as('10000000-0000-0000-0000-000000000003'); select public.create_institution('Other AI', 'other-ai'); reset role;
create temp table ids as select (select id from public.institutions where slug='ai-uni') mine, (select id from public.institutions where slug='other-ai') theirs;
grant select on ids to authenticated;
insert into public.memberships (institution_id, user_id, role) select mine, '10000000-0000-0000-0000-000000000002', 'lecturer' from ids;

select pg_temp.act_as('10000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.institution_ai_secrets (institution_id, provider, encrypted_key, updated_by)
  select mine, 'anthropic', 'v1.aaaa.bbbb.cccc', '10000000-0000-0000-0000-000000000001' from ids $$, 'owner stores an encrypted key');
select lives_ok($$ insert into public.institution_ai_secrets (institution_id, provider, encrypted_key)
  select mine, 'openai', 'v1.dddd.eeee.ffff' from ids $$, 'one key per provider (OpenAI alongside Anthropic)');
select throws_ok($$ insert into public.institution_ai_secrets (institution_id, provider, encrypted_key)
  select mine, 'evilcorp', 'v1.a.b.c' from ids $$, '23514', null, 'unknown providers are rejected');
select lives_ok($$ insert into public.institution_ai_providers (institution_id, provider, key_last4, models)
  select mine, 'openai', 'ABCD', '[{"key":"openai:gpt-5.5"}]'::jsonb from ids $$, 'owner saves a provider model list');
select throws_ok($$ update public.institution_ai_secrets set encrypted_key = 'sk-ant-plaintext' where provider = 'anthropic' $$, '23514', null,
  'plaintext keys are rejected by the format check');
select throws_ok($$ update public.institution_ai_providers set models = (select jsonb_agg(jsonb_build_object('id', g)) from generate_series(1, 1001) g) $$,
  '23514', null, 'AI-L5: model lists are capped at 1000 entries');
select lives_ok($$ insert into public.institution_ai_settings (institution_id, default_model, effort)
  select mine, 'openrouter:meta-llama/llama-4-maverick:free', 'high' from ids $$, 'owner saves settings (provider-qualified model)');
select throws_ok($$ update public.institution_ai_settings set default_model = 'gpt 5; drop' $$, '23514', null, 'malformed model keys are rejected');
reset role;

select pg_temp.act_as('10000000-0000-0000-0000-000000000002');
select is((select default_model from public.institution_ai_settings), 'openrouter:meta-llama/llama-4-maverick:free', 'members can read non-secret settings');
select is((select count(*)::int from public.institution_ai_providers), 1, 'members can read provider model lists');
select is_empty($$ update public.institution_ai_providers set key_last4 = 'HACK' returning 1 $$, 'lecturers cannot change provider rows');
select is((select count(*)::int from public.institution_ai_secrets), 0, 'AI-M1: members cannot read the key ciphertext');
select is_empty($$ update public.institution_ai_settings set default_model = 'anthropic:claude-haiku-4-5' returning 1 $$, 'lecturers cannot change settings');
select throws_ok($$ insert into public.institution_ai_secrets (institution_id, provider, encrypted_key) select theirs, 'openai', 'v1.a.b.c' from ids $$,
  '42501', null, 'cannot write another institution''s key');
select is_empty($$ delete from public.institution_ai_secrets returning 1 $$, 'lecturers cannot delete the key');
reset role;

select pg_temp.act_as('10000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.institution_ai_secrets), 2, 'owner can read own ciphertexts (needed for upsert)');
reset role;
select pg_temp.act_as('10000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.institution_ai_secrets), 0, 'other institutions cannot read the ciphertext');
select is((select count(*)::int from public.institution_ai_settings), 0, 'other institutions cannot read settings');
select is((select count(*)::int from public.institution_ai_providers), 0, 'other institutions cannot read provider rows');
reset role;

select * from finish();
rollback;
