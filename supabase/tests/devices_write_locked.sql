-- ═══════════════════════════════════════════════════════════════════════════
--  devices_write_locked.sql — SCRUM-273 suite
--
--  Precondition: migration 20261226180000_devices_drop_client_writes.sql applied.
--
--  WHAT THIS SUITE ASSERTS:
--    · B1–B4 (behaviour, as authenticated): INSERT and UPDATE on public.devices
--      are refused with SQLSTATE 42501 and the message "permission denied for
--      table devices" (privilege revoked — not an RLS violation message); the
--      client still SELECTs its own row and cannot see a stranger's row.
--    · C1–C4 (catalog): no INSERT/UPDATE policy remains on devices;
--      devices_select_own is kept; public, anon and authenticated hold no
--      INSERT/UPDATE/DELETE/TRUNCATE privilege; anon and authenticated keep
--      SELECT.
--    · Teardown removes every fixture row.
--
--  Run: docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--         -v ON_ERROR_STOP=1 -q -f - < supabase/tests/devices_write_locked.sql
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function pg_temp.assert_true(p_ok boolean, p_name text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception '✗ FAIL: %', p_name;
  end if;
  raise notice '  ✓ %', p_name;
end;
$$;

-- ── SETUP (as postgres): two fixture users, each owning ONE device row ────────
-- A = the user we act as (authenticated). B = a stranger whose row A must NOT see.
-- Pre-clean so a re-run after a failure is safe. The fixture marker lives in
-- raw_app_meta_data — raw_user_meta_data is client-writable and forgeable (ADR-005).
do $setup$
declare
  v_a uuid := 'dddd0273-0000-4000-8000-000000000001';
  v_b uuid := 'dddd0273-0000-4000-8000-000000000002';
begin
  delete from public.devices  where user_id in (v_a, v_b);
  delete from public.profiles where user_id in (v_a, v_b);
  delete from auth.users      where id  in (v_a, v_b);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'devices-write-lock-a@example.invalid', '', now(),
     '{"fixture":"residue-test","provider":"email","providers":["email"]}', '{}', now(), now()),
    (v_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'devices-write-lock-b@example.invalid', '', now(),
     '{"fixture":"residue-test","provider":"email","providers":["email"]}', '{}', now(), now());

  -- the on_auth_user_created trigger mints a profile; make sure one exists either way
  insert into public.profiles (user_id, display_label)
  values (v_a, 'DeviceLockA'), (v_b, 'DeviceLockB')
  on conflict (user_id) do nothing;

  -- one device row per user, so SELECT-own (B3) and SELECT-scoping (B4) are meaningful
  insert into public.devices (device_id, user_id, platform, last_seen_at) values
    ('dddd0273-0000-4000-8000-0000000000d1', v_a, 'android', now()),
    ('dddd0273-0000-4000-8000-0000000000d2', v_b, 'ios',     now());
  raise notice 'setup: two fixture users, one owned device row each';
end
$setup$;

-- ═══ BEHAVIOUR HALF — a client write is REFUSED as a PRIVILEGE error ═══
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dddd0273-0000-4000-8000-000000000001","role":"authenticated"}', false);

-- B1 · INSERT → 42501 "permission denied for table", NOT an RLS message
do $b1$
declare v_state text; v_msg text; v_refused boolean := false;
begin
  begin
    insert into public.devices (device_id, user_id, platform)
    values (gen_random_uuid(), auth.uid(), 'ios');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_refused, 'B1 a direct INSERT into devices is REFUSED');
  perform pg_temp.assert_true(v_state = '42501',
    'B1 …with 42501 (got '||coalesce(v_state,'null')||')');
  perform pg_temp.assert_true(coalesce(v_msg,'') like 'permission denied for table%',
    'B1 …as "permission denied for table" — the privilege path, not RLS');
  perform pg_temp.assert_true(coalesce(v_msg,'') not like '%row-level security%',
    'B1 …and NOT an RLS violation message');
end
$b1$;

-- B2 · UPDATE → 42501 "permission denied for table", NOT an RLS message
do $b2$
declare v_state text; v_msg text; v_refused boolean := false;
begin
  begin
    update public.devices set last_seen_at = now() where user_id = auth.uid();
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_refused, 'B2 a direct UPDATE of devices is REFUSED');
  perform pg_temp.assert_true(v_state = '42501',
    'B2 …with 42501 (got '||coalesce(v_state,'null')||')');
  perform pg_temp.assert_true(coalesce(v_msg,'') like 'permission denied for table%',
    'B2 …as "permission denied for table" — the privilege path, not RLS');
  perform pg_temp.assert_true(coalesce(v_msg,'') not like '%row-level security%',
    'B2 …and NOT an RLS violation message');
end
$b2$;

-- B3 · the client can still READ its own row (AC4 — the read path works)
do $b3$
declare v_n int;
begin
  select count(*) into v_n from public.devices where user_id = auth.uid();
  perform pg_temp.assert_true(v_n = 1,
    'B3 authenticated still SELECTs its OWN device row (got '||v_n||')');
end
$b3$;

-- B4 · the client CANNOT read a stranger's row (RLS scoping still intact)
do $b4$
declare v_n int;
begin
  select count(*) into v_n from public.devices
   where user_id = 'dddd0273-0000-4000-8000-000000000002'::uuid;
  perform pg_temp.assert_true(v_n = 0,
    'B4 authenticated CANNOT see a strangers device row (RLS scoping intact)');
end
$b4$;

reset role;

-- ═══ CATALOG HALF — the write policies and grants are GONE ═══
-- C1 · no INSERT / UPDATE policy remains on devices
do $c1$
declare v_n int;
begin
  select count(*) into v_n from pg_policies
   where schemaname = 'public' and tablename = 'devices' and cmd in ('INSERT','UPDATE');
  perform pg_temp.assert_true(v_n = 0,
    'C1 pg_policies shows NO insert/update policy on devices (got '||v_n||')');
end
$c1$;

-- C2 · devices_select_own is KEPT (AC4)
do $c2$
declare v_n int;
begin
  select count(*) into v_n from pg_policies
   where schemaname = 'public' and tablename = 'devices'
     and policyname = 'devices_select_own' and cmd = 'SELECT';
  perform pg_temp.assert_true(v_n = 1, 'C2 devices_select_own is KEPT (AC4)');
end
$c2$;

-- C3 · public, anon and authenticated hold NO write privilege
do $c3$
begin
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated','public.devices','INSERT'),
    'C3 authenticated has NO INSERT privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated','public.devices','UPDATE'),
    'C3 authenticated has NO UPDATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated','public.devices','DELETE'),
    'C3 authenticated has NO DELETE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated','public.devices','TRUNCATE'),
    'C3 authenticated has NO TRUNCATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('anon','public.devices','INSERT'),
    'C3 anon has NO INSERT privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('anon','public.devices','UPDATE'),
    'C3 anon has NO UPDATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('anon','public.devices','DELETE'),
    'C3 anon has NO DELETE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('anon','public.devices','TRUNCATE'),
    'C3 anon has NO TRUNCATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('public','public.devices','INSERT'),
    'C3 PUBLIC has NO INSERT privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('public','public.devices','UPDATE'),
    'C3 PUBLIC has NO UPDATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('public','public.devices','DELETE'),
    'C3 PUBLIC has NO DELETE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('public','public.devices','TRUNCATE'),
    'C3 PUBLIC has NO TRUNCATE privilege');
end
$c3$;

-- C4 · SELECT is KEPT for anon and authenticated (the read path survives)
do $c4$
begin
  perform pg_temp.assert_true(
    has_table_privilege('authenticated','public.devices','SELECT'),
    'C4 authenticated KEEPS the SELECT privilege (read path intact)');
  perform pg_temp.assert_true(
    has_table_privilege('anon','public.devices','SELECT'),
    'C4 anon KEEPS the SELECT privilege (read path intact)');
end
$c4$;

-- ═══ TEARDOWN — remove every fixture row (restore-in-teardown, runner contract) ═══
do $teardown$
declare
  v_a uuid := 'dddd0273-0000-4000-8000-000000000001';
  v_b uuid := 'dddd0273-0000-4000-8000-000000000002';
begin
  delete from public.devices  where user_id in (v_a, v_b);
  delete from public.profiles where user_id in (v_a, v_b);
  delete from auth.users      where id  in (v_a, v_b);
  raise notice 'teardown: fixture rows removed';
end
$teardown$;

\echo '────────────────────────────────────────────────────────────'
\echo 'all devices write-lock checks passed'
