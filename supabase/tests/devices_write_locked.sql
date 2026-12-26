-- ═══════════════════════════════════════════════════════════════════════════
--  DEVICES: THE CLIENT CANNOT WRITE — SCRUM-273
--
--  ⚠️ THE CORE ASSERTION IS AN ABSENCE, AND IT IS A *PRIVILEGE* ABSENCE, NOT AN
--  RLS ABSENCE. After SCRUM-273 a client INSERT/UPDATE on `devices` must fail
--  with 42501 "permission denied for table devices" — the privilege was revoked
--  — and NOT with "new row violates row-level security policy" (what dropping the
--  policy ALONE would have produced). The two share a SQLSTATE (42501) and are
--  told apart by MESSAGE TEXT alone, so every behaviour check asserts both.
--
--  The table has NO writer (nothing in migrations/functions/seeds/client code
--  inserts into it), so the whole client write half is removed; only the read
--  path (devices_select_own, scoped to user_id = auth.uid()) survives.
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
--   (an already-running local stack; `npx supabase start` if none)
--   docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/devices_write_locked.sql
--
-- ── ORDER: BEHAVIOUR FIRST, THEN CATALOG ────────────────────────────────────
--   Deliberate, so each AC5 fault trips its MATCHING half before ON_ERROR_STOP
--   aborts on the first red (see FAULT-TEST below).
--
-- ── FAULT-TEST (AC5) — a test that cannot fail is not a test ────────────────
--   · re-add EITHER write policy ALONE (grant stays revoked):
--       writes still fail as "permission denied" (the grant gates first), so
--       B1–B4 stay GREEN — but C1 (pg_policies) goes RED: the stray policy is
--       caught even though it is inert without its grant.
--   · re-add EITHER write grant ALONE (no policy):
--       INSERT/UPDATE now pass the privilege check and fall through to RLS, so
--       B1/B2 go RED — the error flips from "permission denied for table" to a
--       row-level-security violation. (C3 would go red with it.)
--   Restore by re-applying 20261226120000_devices_drop_client_writes.sql
--   (drop … if exists + revoke are replay-safe no-ops once already applied).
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

-- ═══ BEHAVIOUR HALF (AC3) — a client write is REFUSED as a PRIVILEGE error ═══
-- Runs FIRST so a re-added grant trips B1/B2 here, before the catalog checks.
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

-- ═══ CATALOG HALF (AC2) — the write policies and grants are GONE ════════════
-- Runs AFTER behaviour, as postgres. A re-added policy trips C1 here.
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

-- C3 · the client roles hold NO write privilege (AC2) — the AC1 pair + DELETE/TRUNCATE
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
end
$c3$;

-- C4 · SELECT is KEPT for the client roles (AC4 — the read path survives)
do $c4$
begin
  perform pg_temp.assert_true(
    has_table_privilege('authenticated','public.devices','SELECT'),
    'C4 authenticated KEEPS the SELECT privilege (read path intact)');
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