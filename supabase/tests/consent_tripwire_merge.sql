-- ═══════════════════════════════════════════════════════════════════════════
--  CONSENT-TRIPWIRE MERGE — the single authoritative request_cartoonize
--  (SCRUM-270 tripwire + flag-gated consent gate · user ruling 2026-12-26)
--
--  Proves the merge migration 20261226170000_consent_tripwire_merge.sql:
--    M1 ORDERING   — flag ON + no consent + a real address -> C0001 AND the
--                    actor writes NO ai_abuse_buckets row. Consent is the
--                    precondition for the feature, so a non-consented actor is
--                    refused BEFORE the tripwire and never consumes an address
--                    slot. This is the ordering proof the merge introduces.
--    M2 COEXISTENCE — flag ON + consent granted + six accounts from one address
--                    -> the first five pass BOTH gates (bucket rows commit) and
--                    the sixth is refused by the tripwire (abuse_throttled).
--    M3 DECOUPLING — flag OFF + no consent -> no C0001; the pipeline runs
--                    (Path-2 decoupling preserved: "code shipped" != "live").
--
--  Fixtures are marker-stamped (raw_app_meta_data.fixture=residue-test) and
--  fully torn down; knobs are restored from a snapshot. TEST-NET addresses.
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

-- Calls the gate, clearing the actor's rate-counter window first (the 3/min
-- burst limiter is not what is under test here — same helper ai_abuse_tripwire.sql
-- uses). Always calls the 3-arg canonical overload.
create or replace function pg_temp.call_gate(p_actor uuid, p_capture uuid, p_address text)
returns jsonb language plpgsql as $$
begin
  delete from public.rate_counters where user_id = p_actor;
  return public.request_cartoonize(p_actor, p_capture, p_address);
end;
$$;

-- Knob snapshot (restored on teardown) + suite start timestamp.
create temp table pg_temp.knob_snapshot as
  select key, value from public.app_config
   where key in ('consent_enforcement_enabled', 'current_notice_version',
                 'daily_ai_budget_micros');
create temp table pg_temp.merge_state (suite_start timestamptz);
create temp table pg_temp.merge_fixtures (uid uuid primary key);

do $setup$
declare
  v_i integer;
  v_uid uuid;
begin
  insert into pg_temp.merge_state select now();

  -- eight fixture users, marker-stamped per the residue rule
  for v_i in 1..8 loop
    v_uid := ('88888888-8888-4000-8000-00000000000' || v_i)::uuid;
    insert into pg_temp.merge_fixtures values (v_uid);
    -- pre-clean so a re-run after a failed attempt is safe
    delete from public.ai_abuse_buckets where user_id = v_uid;
    delete from public.integrity_flags  where user_id = v_uid;
    delete from public.rate_counters    where user_id = v_uid;
    delete from public.consent_records  where user_id = v_uid;
    delete from public.profiles         where user_id = v_uid;   -- cascades captures -> jobs
    delete from auth.users              where id      = v_uid;
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) values (
      v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'merge-' || v_i || '@example.invalid', '', now(),
      '{"provider":"anonymous","providers":["anonymous"],"fixture":"residue-test"}'::jsonb,
      '{}'::jsonb, now(), now()
    );
  end loop;

  -- budget headroom so the stop-rule does not interfere with the gate assertions
  update public.app_config
     set value = to_jsonb(public.ai_spend_today() + 6_000_000), updated_at = now()
   where key = 'daily_ai_budget_micros';

  raise notice 'setup: eight fixture users + budget headroom set';
end
$setup$;

-- ═══ M1 · ORDERING — consent fires BEFORE the tripwire ═════════════════════
do $m1$
declare
  v_state text;
  v_u    uuid := '88888888-8888-4000-8000-000000000001';
  v_cap  uuid;
  v_addr constant text := '203.0.113.6';   -- TEST-NET-3
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  delete from public.consent_records where user_id = v_u;   -- ensure NO consent

  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u, v_u || '/m1.jpg', 'pending')
  returning id into v_cap;

  begin
    perform pg_temp.call_gate(v_u, v_cap, v_addr);
    raise exception '✗ FAIL: M1 expected C0001';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = 'C0001',
      'M1a flag ON + no consent -> C0001 (consent gate fires first)');
  end;

  -- the ordering proof: the non-consented actor never reached the tripwire, so it
  -- wrote NO ai_abuse_buckets row — it did not consume an address slot.
  perform pg_temp.assert_true(
    (select count(*) from public.ai_abuse_buckets
      where client_address = v_addr and user_id = v_u
        and burn_day = public.burn_day()) = 0,
    'M1b consent fires BEFORE tripwire -> no ai_abuse_buckets row (slot not consumed)');
end
$m1$;

-- ═══ M2 · COEXISTENCE — consented accounts still hit the tripwire ══════════
do $m2$
declare
  v_uids uuid[] := array[
    '88888888-8888-4000-8000-000000000002', '88888888-8888-4000-8000-000000000003',
    '88888888-8888-4000-8000-000000000004', '88888888-8888-4000-8000-000000000005',
    '88888888-8888-4000-8000-000000000006'];
  v_u6   uuid := '88888888-8888-4000-8000-000000000007';
  v_addr constant text := '198.51.100.7';   -- TEST-NET-2
  v_uid  uuid;
  v_cap  uuid;
  v_r    jsonb;
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';

  -- grant consent to all six, at whatever version the knob currently names
  insert into public.consent_records (user_id, kind, granted, notice_version)
  select u, 'ritual_data'::public.consent_kind, true, public.current_notice_version()
    from unnest(v_uids || array[v_u6]) as u;

  -- the first five pass BOTH gates (consent, then tripwire counts them)
  foreach v_uid in array v_uids loop
    insert into public.captures (id, user_id, storage_path, status)
    values (gen_random_uuid(), v_uid, v_uid || '/m2.jpg', 'pending')
    returning id into v_cap;
    v_r := pg_temp.call_gate(v_uid, v_cap, v_addr);
    perform pg_temp.assert_true(coalesce((v_r->>'refused')::boolean, false) = false
                                and v_r->>'status' = 'queued',
      'M2a consented account …' || right(v_uid::text, 2) || ' passes both gates -> queued');
  end loop;

  perform pg_temp.assert_true(
    (select count(*) from public.ai_abuse_buckets
      where client_address = v_addr and burn_day = public.burn_day()) = 5,
    'M2b bucket holds exactly five consented accounts for the address');

  -- the sixth: consent passes, then the tripwire REFUSES (receipt, not a raise)
  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u6, v_u6 || '/m2sixth.jpg', 'pending')
  returning id into v_cap;
  v_r := pg_temp.call_gate(v_u6, v_cap, v_addr);
  perform pg_temp.assert_true((v_r->>'refused')::boolean = true,
    'M2c 6th consented account refused by the tripwire (coexistence)');
  perform pg_temp.assert_true(v_r->>'code' = 'abuse_throttled',
    'M2d refusal carries the stable abuse_throttled code');
  perform pg_temp.assert_true(v_r->>'status' = 'refused',
    'M2e refusal is a receipt, not a queue');
end
$m2$;

-- ═══ M3 · DECOUPLING — flag OFF means consent is not required ══════════════
do $m3$
declare
  v_u    uuid := '88888888-8888-4000-8000-000000000008';
  v_cap  uuid;
  v_addr constant text := '192.0.2.10';     -- TEST-NET-1, fresh address
  v_r    jsonb;
begin
  update public.app_config set value = 'false'::jsonb where key = 'consent_enforcement_enabled';
  delete from public.consent_records where user_id = v_u;   -- NO consent at all

  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u, v_u || '/m3.jpg', 'pending')
  returning id into v_cap;

  -- flag OFF: the consent gate is a no-op, so the call must NOT raise C0001.
  -- fresh address (first account) so the tripwire does not refuse either.
  v_r := pg_temp.call_gate(v_u, v_cap, v_addr);
  perform pg_temp.assert_true(coalesce((v_r->>'refused')::boolean, false) = false,
    'M3 flag OFF + no consent -> no C0001, pipeline runs (decoupling preserved)');
end
$m3$;

-- ── TEARDOWN: restore the knobs, delete every fixture row + the aggregate flag ──
do $teardown$
declare
  v_u     uuid;
  v_start timestamptz;
begin
  select suite_start into v_start from pg_temp.merge_state;

  update public.app_config ac
     set value = ks.value, updated_at = now()
    from pg_temp.knob_snapshot ks
   where ac.key = ks.key;

  for v_u in select uid from pg_temp.merge_fixtures loop
    delete from public.ai_abuse_buckets where user_id = v_u;
    delete from public.integrity_flags  where user_id = v_u;
    delete from public.rate_counters    where user_id = v_u;
    delete from public.consent_records  where user_id = v_u;
    delete from public.profiles         where user_id = v_u;   -- cascades captures -> jobs
    delete from auth.users              where id      = v_u;
  end loop;

  -- the aggregate tripwire flag raised by M2's sixth account (user_id NULL)
  delete from public.integrity_flags
   where signal = 'ai_budget_drain_tripwire'
     and user_id is null
     and created_at >= v_start;

  raise notice 'teardown: knobs restored, fixtures + aggregate flag deleted';
end
$teardown$;