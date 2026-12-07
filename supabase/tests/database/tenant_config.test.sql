-- pgTAP tests for tenant_config and generation_events RLS policies.
-- Covers: allowed reads, denied cross-tenant reads, admin-only writes on
-- tenant_config, member insert/update on generation_events.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('a0000000-0000-0000-0000-000000000001', 'owner_a@tc.test',   now()),
  ('a0000000-0000-0000-0000-000000000002', 'admin_a@tc.test',   now()),
  ('a0000000-0000-0000-0000-000000000003', 'member_a@tc.test',  now()),
  ('a0000000-0000-0000-0000-000000000004', 'owner_b@tc.test',   now()),
  ('a0000000-0000-0000-0000-000000000005', 'member_b@tc.test',  now());

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text,
    true
  );
  execute 'set local role authenticated';
end $$;

-- Create institution A (owner_a becomes owner via create_institution trigger).
select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
select public.create_institution('Tenant Config Inst A', 'tc-inst-a');
reset role;

-- Create institution B.
select pg_temp.act_as('a0000000-0000-0000-0000-000000000004');
select public.create_institution('Tenant Config Inst B', 'tc-inst-b');
reset role;

-- Add admin_a and member_a to institution A.
insert into public.memberships (institution_id, user_id, role)
  select id, 'a0000000-0000-0000-0000-000000000002', 'admin'
    from public.institutions where slug = 'tc-inst-a';
insert into public.memberships (institution_id, user_id, role)
  select id, 'a0000000-0000-0000-0000-000000000003', 'lecturer'
    from public.institutions where slug = 'tc-inst-a';

-- Add member_b to institution B only.
insert into public.memberships (institution_id, user_id, role)
  select id, 'a0000000-0000-0000-0000-000000000005', 'lecturer'
    from public.institutions where slug = 'tc-inst-b';

-- Seed tenant_config for institution A via service role (bypasses RLS).
insert into public.tenant_config (institution_id, tier, waha_status)
  select id, 'pro', 'connected' from public.institutions where slug = 'tc-inst-a';

-- Seed tenant_config for institution B.
insert into public.tenant_config (institution_id, tier)
  select id, 'free' from public.institutions where slug = 'tc-inst-b';

-- Seed a generation_event for institution A.
insert into public.generation_events
  (institution_id, user_id, course_code, course_name, channel, status)
  select id, 'a0000000-0000-0000-0000-000000000001',
         'CS101', 'Intro to CS', 'web', 'completed'
    from public.institutions where slug = 'tc-inst-a';

-- Seed a generation_event for institution B.
insert into public.generation_events
  (institution_id, user_id, course_code, course_name, channel, status)
  select id, 'a0000000-0000-0000-0000-000000000004',
         'BM202', 'Bahasa Melayu', 'whatsapp', 'started'
    from public.institutions where slug = 'tc-inst-b';

-- ---------------------------------------------------------------------------
-- TC-R1: owner can read own tenant_config
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
select is(
  (select count(*)::int from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  1,
  'TC-R1: owner_a can read tenant_config for inst-a'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-R2: admin can read own tenant_config
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000002');
select is(
  (select count(*)::int from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  1,
  'TC-R2: admin_a can read tenant_config for inst-a'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-R3: plain member can read own tenant_config
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
select is(
  (select count(*)::int from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  1,
  'TC-R3: member_a can read tenant_config for inst-a'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-R4: member of inst-a cannot read inst-b config (cross-tenant denied)
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
select is(
  (select count(*)::int from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-b')),
  0,
  'TC-R4: member_a cannot read tenant_config for inst-b'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-W1: owner can update own tenant_config
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
update public.tenant_config
   set waha_status = 'pairing'
 where institution_id = (select id from public.institutions where slug = 'tc-inst-a');
select is(
  (select waha_status from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  'pairing',
  'TC-W1: owner can update tenant_config'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-W2: admin can update own tenant_config
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000002');
update public.tenant_config
   set waha_status = 'connected'
 where institution_id = (select id from public.institutions where slug = 'tc-inst-a');
select is(
  (select waha_status from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  'connected',
  'TC-W2: admin can update tenant_config'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-W3: plain member (lecturer) cannot update tenant_config
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
update public.tenant_config
   set waha_status = 'failed'
 where institution_id = (select id from public.institutions where slug = 'tc-inst-a');
select is(
  (select waha_status from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  'connected',
  'TC-W3: lecturer cannot update tenant_config (blocked by RLS)'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-W4: member of inst-b cannot update inst-a config (cross-tenant denied)
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000005');
update public.tenant_config
   set tier = 'pro'
 where institution_id = (select id from public.institutions where slug = 'tc-inst-a');
select is(
  (select tier from public.tenant_config
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  'pro',
  'TC-W4: member_b cannot update inst-a tenant_config (cross-tenant blocked)'
);
reset role;

-- ---------------------------------------------------------------------------
-- GE-R1: member can read own institution events
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
select is(
  (select count(*)::int from public.generation_events
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  1,
  'GE-R1: member_a can read generation_events for inst-a'
);
reset role;

-- ---------------------------------------------------------------------------
-- GE-R2: member of inst-b cannot read inst-a events (cross-tenant denied)
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000005');
select is(
  (select count(*)::int from public.generation_events
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  0,
  'GE-R2: member_b cannot read inst-a generation_events'
);
reset role;

-- ---------------------------------------------------------------------------
-- GE-I1: member can insert an event for own institution
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
insert into public.generation_events
  (institution_id, user_id, course_code, course_name, channel, status)
  select id, 'a0000000-0000-0000-0000-000000000003',
         'MT301', 'Mathematics', 'web', 'started'
    from public.institutions where slug = 'tc-inst-a';
select is(
  (select count(*)::int from public.generation_events
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')),
  2,
  'GE-I1: member_a can insert generation_event for inst-a'
);
reset role;

-- ---------------------------------------------------------------------------
-- GE-I2: member cannot insert event for a foreign institution
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
insert into public.generation_events
  (institution_id, user_id, course_code, course_name, channel, status)
  select id, 'a0000000-0000-0000-0000-000000000003',
         'XX999', 'Fake Course', 'web', 'started'
    from public.institutions where slug = 'tc-inst-b';
select is(
  (select count(*)::int from public.generation_events
     where institution_id = (select id from public.institutions where slug = 'tc-inst-b')),
  1,
  'GE-I2: member_a cannot insert generation_event for inst-b (cross-tenant blocked)'
);
reset role;

-- ---------------------------------------------------------------------------
-- GE-U1: member can update own institution's events
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
update public.generation_events
   set status = 'completed',
       completed_at = now()
 where institution_id = (select id from public.institutions where slug = 'tc-inst-a')
   and course_code = 'CS101';
select is(
  (select status from public.generation_events
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')
       and course_code = 'CS101'),
  'completed',
  'GE-U1: member can update generation_event in own institution'
);
reset role;

-- ---------------------------------------------------------------------------
-- GE-U2: member of inst-b cannot update inst-a events (cross-tenant denied)
-- ---------------------------------------------------------------------------
select pg_temp.act_as('a0000000-0000-0000-0000-000000000005');
update public.generation_events
   set status = 'failed'
 where institution_id = (select id from public.institutions where slug = 'tc-inst-a')
   and course_code = 'CS101';
select is(
  (select status from public.generation_events
     where institution_id = (select id from public.institutions where slug = 'tc-inst-a')
       and course_code = 'CS101'),
  'completed',
  'GE-U2: member_b cannot update inst-a generation_events (cross-tenant blocked)'
);
reset role;

-- ---------------------------------------------------------------------------
-- TC-IDX: indexes exist
-- ---------------------------------------------------------------------------
select has_index('public', 'tenant_config', 'idx_tc_tier', 'idx_tc_tier exists on tenant_config');
select has_index('public', 'generation_events', 'idx_ge_institution', 'idx_ge_institution exists');
select has_index('public', 'generation_events', 'idx_ge_user', 'idx_ge_user exists');
select has_index('public', 'generation_events', 'idx_ge_status', 'idx_ge_status exists');
select has_index('public', 'generation_events', 'idx_ge_started', 'idx_ge_started exists');

select * from finish();
rollback;
