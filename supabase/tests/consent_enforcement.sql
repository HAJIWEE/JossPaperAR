-- ═══════════════════════════════════════════════════════════════════════════
--  SERVER-SIDE CONSENT ENFORCEMENT — t_900845eb
--
--  Proves the flag-gated ritual_data precondition on submit_burn /
--  request_cartoonize: OFF by default (no-op), ON blocks a non-consented actor
--  with C0001, a granted row (ANY notice_version) passes, a declined/wrong-kind
--  row does not, and the reader is fail-closed.
--
--  RUNNER CONTRACT (josspaperar-supabase skill):
--    · no top-level begin;/rollback;/commit; — runner uses -1 + ON_ERROR_STOP
--    · app_config flag value is CAPTURED at setup and RESTORED at teardown
--      (never a hardcoded default — the ai_budget.sql lesson)
--    · fixture identity marker in raw_app_meta_data {"fixture":"residue-test"}
--    · teardown deletes every fixture row it created
--
--  HOW TO RUN (local only — marked hosted: unsafe):
--    npx supabase db reset
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -1 -v ON_ERROR_STOP=1 -f - < supabase/tests/consent_enforcement.sql
--
--  ⚠️ hosted: unsafe — mutates app_config + inserts fixture auth.users rows.
--  Flip to `ok` only after a hosted dry-run confirms the teardown + residue gate.
-- ═══════════════════════════════════════════════════════════════════════════
-- hosted: unsafe

create or replace function pg_temp.assert_true(p_ok boolean, p_name text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception '✗ FAIL: %', p_name;
  end if;
  raise notice '  ✓ %', p_name;
end;
$$;

-- ── SETUP: capture the flag's pre-run value + one fixture user ───────────────
-- The snapshot table survives under -1 because this suite carries no top-level
-- txn control (an inner rollback would discard it — the skill's warned trap).
create temp table flag_snapshot as
  select key, value from public.app_config
   where key = 'consent_enforcement_enabled';

do $setup$
declare
  v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  -- clean any prior residue from this fixture uid (idempotent re-runs)
  delete from public.consent_records where user_id = v_u;
  delete from public.profiles        where user_id = v_u;
  delete from auth.users             where id = v_u;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'consent-enforcement@example.invalid', '', now(),
    '{"fixture":"residue-test"}', '{}', now(), now()
  );
  raise notice 'setup: one fixture user (marker in raw_app_meta_data), flag snapshotted';
end
$setup$;

-- ═══ E0 · the reader is fail-closed to OFF on a fresh apply ══════════════════
do $e0$
declare v_ok boolean;
begin
  select public.consent_enforcement_enabled() into v_ok;
  perform pg_temp.assert_true(v_ok = false, 'E0 reader defaults to false (enforcement OFF on apply)');
end
$e0$;

-- ═══ E1 · flag ON + NO consent -> submit_burn blocked with C0001 ═════════════
do $e1$
declare v_state text; v_msg text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  begin
    perform public.submit_burn(v_u, '{}'::jsonb, 'ce-key-e1-00000000');
    raise exception '✗ FAIL: E1 submit_burn should have been blocked';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    perform pg_temp.assert_true(v_state = 'C0001', 'E1a flag ON + no consent -> SQLSTATE C0001');
    perform pg_temp.assert_true(v_msg like '%ritual_data not granted%', 'E1b error names ritual_data');
  end;
end
$e1$;

-- ═══ E2 · flag OFF + no consent -> gate is SKIPPED (reaches payload validation) ═
do $e2$
declare v_state text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  update public.app_config set value = 'false'::jsonb where key = 'consent_enforcement_enabled';
  begin
    perform public.submit_burn(v_u, '{}'::jsonb, 'ce-key-e2-00000000');
    raise exception '✗ FAIL: E2 expected payload validation error';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    -- 22023 = 'accuracy is required' (section 3): the gate let it through
    perform pg_temp.assert_true(v_state = '22023', 'E2 flag OFF -> gate skipped, reaches payload validation (22023)');
  end;
end
$e2$;

-- ═══ E3 · flag ON + granted=true (ritual_data) -> gate PASSES ═════════════════
do $e3$
declare v_state text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  insert into public.consent_records (user_id, kind, granted, notice_version)
  values (v_u, 'ritual_data'::public.consent_kind, true, 'n2-2026-12');
  begin
    perform public.submit_burn(v_u, '{}'::jsonb, 'ce-key-e3-00000000');
    raise exception '✗ FAIL: E3 expected payload validation error';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = '22023', 'E3 flag ON + granted ritual_data -> gate passes (22023)');
  end;
  delete from public.consent_records where user_id = v_u and kind = 'ritual_data';
end
$e3$;

-- ═══ E4 · flag ON + granted=FALSE (declined) -> still blocked ════════════════
do $e4$
declare v_state text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  insert into public.consent_records (user_id, kind, granted, notice_version)
  values (v_u, 'ritual_data'::public.consent_kind, false, 'n2-2026-12');
  begin
    perform public.submit_burn(v_u, '{}'::jsonb, 'ce-key-e4-00000000');
    raise exception '✗ FAIL: E4 declined user should be blocked';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = 'C0001', 'E4 flag ON + granted=false -> blocked (decline is not consent)');
  end;
  delete from public.consent_records where user_id = v_u and kind = 'ritual_data';
end
$e4$;

-- ═══ E5 · flag ON + granted=true but WRONG KIND (analytics) -> blocked ════════
do $e5$
declare v_state text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  insert into public.consent_records (user_id, kind, granted, notice_version)
  values (v_u, 'analytics'::public.consent_kind, true, 'n2-2026-12');
  begin
    perform public.submit_burn(v_u, '{}'::jsonb, 'ce-key-e5-00000000');
    raise exception '✗ FAIL: E5 wrong-kind consent should not unlock ritual_data';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = 'C0001', 'E5 flag ON + analytics-only consent -> blocked (kind must be ritual_data)');
  end;
  delete from public.consent_records where user_id = v_u and kind = 'analytics';
end
$e5$;

-- ═══ E6 · flag ON + ANY notice_version (stale n1) -> gate PASSES (option b) ═══
do $e6$
declare v_state text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  -- a STALE version still counts: the RPC does not couple to NOTICE_VERSION
  insert into public.consent_records (user_id, kind, granted, notice_version)
  values (v_u, 'ritual_data'::public.consent_kind, true, 'n1-2026-11');
  begin
    perform public.submit_burn(v_u, '{}'::jsonb, 'ce-key-e6-00000000');
    raise exception '✗ FAIL: E6 expected payload validation error';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = '22023', 'E6 any notice_version counts (option b: version ignored)');
  end;
  delete from public.consent_records where user_id = v_u and kind = 'ritual_data';
end
$e6$;

-- ═══ E7 · request_cartoonize: flag ON + no consent -> C0001 ═══════════════════
do $e7$
declare v_state text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001'; v_cap uuid;
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  v_cap := gen_random_uuid();
  begin
    perform public.request_cartoonize(v_u, v_cap, null);
    raise exception '✗ FAIL: E7 request_cartoonize should have been blocked';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = 'C0001', 'E7 request_cartoonize flag ON + no consent -> C0001');
  end;
end
$e7$;

-- ═══ E8 · request_cartoonize: flag ON + granted -> gate passes (42501) ════════
do $e8$
declare v_state text; v_u uuid := 'cccc0900-0000-4000-8000-000000000001'; v_cap uuid;
begin
  update public.app_config set value = 'true'::jsonb where key = 'consent_enforcement_enabled';
  insert into public.consent_records (user_id, kind, granted, notice_version)
  values (v_u, 'ritual_data'::public.consent_kind, true, 'n2-2026-12');
  v_cap := gen_random_uuid();
  begin
    perform public.request_cartoonize(v_u, v_cap, null);
    raise exception '✗ FAIL: E8 expected pending-capture error';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    -- 42501 = 'capture is not a pending capture owned by the actor': gate passed
    perform pg_temp.assert_true(v_state = '42501', 'E8 request_cartoonize flag ON + granted -> gate passes (42501)');
  end;
  delete from public.consent_records where user_id = v_u and kind = 'ritual_data';
end
$e8$;

-- ═══ E9 · reader fail-closed on a MALFORMED knob value ════════════════════════
do $e9$
declare v_ok boolean;
begin
  update public.app_config set value = '{"broken":1}'::jsonb where key = 'consent_enforcement_enabled';
  select public.consent_enforcement_enabled() into v_ok;
  perform pg_temp.assert_true(v_ok = false, 'E9 malformed knob reads false (fail-closed; missing row -> false via coalesce)');
end
$e9$;

-- ── TEARDOWN: restore the flag from the snapshot, delete every fixture row ────
do $teardown$
declare v_u uuid := 'cccc0900-0000-4000-8000-000000000001';
begin
  -- restore the flag to its exact pre-run value (never a hardcoded default)
  update public.app_config a
     set value = s.value
    from flag_snapshot s
   where a.key = s.key;

  delete from public.consent_records where user_id = v_u;
  delete from public.profiles        where user_id = v_u;
  delete from auth.users             where id = v_u;
  raise notice 'teardown: flag restored from snapshot, fixture rows deleted';
end
$teardown$;

drop table flag_snapshot;

-- ── RESIDUE SELF-GATE: fixture marker count must not have increased ───────────
do $residue$
declare v_after integer;
begin
  select count(*) into v_after
    from auth.users
   where jsonb_exists(raw_app_meta_data, 'fixture');
  -- this suite deletes its own fixture in teardown, so the marker count should
  -- be back to the pre-suite baseline (0 from THIS suite's uid)
  perform pg_temp.assert_true(
    (select count(*) from auth.users where id = 'cccc0900-0000-4000-8000-000000000001') = 0,
    'residue: fixture user deleted by teardown');
  raise notice 'residue: % fixture-marked auth.users rows remain (other suites may contribute)', v_after;
end
$residue$;
