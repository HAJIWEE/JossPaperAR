-- ═══════════════════════════════════════════════════════════════════════════
--  THE CASH-RAIL KILL SWITCH, READ ON THE SERVER (SCRUM-299 · t_542fef79)
--
--  Proves `supabase/migrations/20261229160000_cash_rail_flag_server_gate.sql`
--  against a real database: the flag is enforced inside the grant transaction,
--  not just hidden in the UI.
--
--    F1  both knobs are seeded as JSON booleans true and server_flag_enabled
--        reads them true; an unknown key reads false
--    F2  flag ON: grant_play_purchase grants (control — the rail is open)
--    F3  flag OFF: begin_play_purchase returns {allowed:false,
--        refusal:'cash_rail_disabled'} and consumes NO rate limit;
--        grant_play_purchase raises P0001 refusal cash_rail_disabled and writes
--        NOTHING (no purchase row, no ledger row, no balance change); a replay
--        of the already-granted token is refused too
--    F4  malformed values fail closed: JSON string "true", number 1, null,
--        object, array — server_flag_enabled reads false and the grant refuses
--    F5  a missing app_config row fails closed; ack_play_purchase still
--        acknowledges the grant made in F2 (the ack is deliberately not gated)
--    F6  rewarded_ads_enabled has the same fail-closed truth table (no server
--        rewarded-ad grant path exists yet — the helper is the contract)
--    F7  privileges: server_flag_enabled is service_role-only (no PUBLIC /
--        anon / authenticated EXECUTE); client roles cannot write app_config
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/cash_rail_flag_gate.sql
--
--  hosted: unsafe
--
--  ⚠️ Every write to app_config runs inside ONE explicit transaction that is
--  ROLLED BACK — the committed kill switch is never actually changed by this
--  test, and ON_ERROR_STOP kills psql so a failed assertion rolls back too.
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

begin;

-- ── setup: one fixture user (all writes rolled back at the end) ─────────────
do $setup$
declare
  v_a uuid := 'e2990001-0000-4000-8000-000000000001';
begin
  delete from public.play_purchases where user_id = v_a;
  delete from public.ledger_events  where user_id = v_a;
  delete from public.inventory      where user_id = v_a;
  delete from public.rate_counters  where user_id = v_a;
  delete from public.integrity_flags where user_id = v_a;
  delete from public.profiles       where user_id = v_a;
  delete from auth.users            where id = v_a;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'cashrail-flag@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now()
  );
end
$setup$;

-- ── F1 · the seeded knobs are JSON booleans true and the helper reads them ──
do $f1$
declare
  v_cash_type text;
  v_ads_type  text;
  v_cash      jsonb;
  v_ads       jsonb;
begin
  select value, jsonb_typeof(value) into v_cash, v_cash_type
    from public.app_config where key = 'cash_rail_enabled';
  select value, jsonb_typeof(value) into v_ads, v_ads_type
    from public.app_config where key = 'rewarded_ads_enabled';

  perform pg_temp.assert_true(v_cash_type = 'boolean' and v_cash = 'true'::jsonb,
    'F1a cash_rail_enabled is seeded as the JSON boolean true');
  perform pg_temp.assert_true(v_ads_type = 'boolean' and v_ads = 'true'::jsonb,
    'F1b rewarded_ads_enabled is seeded as the JSON boolean true');
  perform pg_temp.assert_true(public.server_flag_enabled('cash_rail_enabled') is true,
    'F1c server_flag_enabled(cash_rail_enabled) reads true');
  perform pg_temp.assert_true(public.server_flag_enabled('rewarded_ads_enabled') is true,
    'F1d server_flag_enabled(rewarded_ads_enabled) reads true');
  perform pg_temp.assert_true(public.server_flag_enabled('no_such_flag_key') is false,
    'F1e a missing app_config row reads false (fail-closed)');
end
$f1$;

-- ── F2 · flag ON: the grant works (control) ─────────────────────────────────
do $f2$
declare
  v_a     uuid := 'e2990001-0000-4000-8000-000000000001';
  v_token text := 'play-token-flag-on-0001';
  v_r     jsonb;
  v_bal   bigint;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2990-0001', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true,
    'F2a flag ON: grant_play_purchase grants');
  perform pg_temp.assert_true((v_r->>'credits_granted')::int = 1000,
    'F2b flag ON: 1000 credits granted');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 1000, 'F2c flag ON: balance is 1000');
end
$f2$;

-- ── F3 · flag OFF: pre-flight and grant both refuse, nothing written ────────
update public.app_config
   set value = 'false'::jsonb, updated_at = now()
 where key = 'cash_rail_enabled';

do $f3$
declare
  v_a      uuid := 'e2990001-0000-4000-8000-000000000001';
  v_b      jsonb;
  v_state  text;
  v_detail text;
  v_rows   bigint;
  v_ledger bigint;
  v_bal    bigint;
  v_rate   bigint;
begin
  v_b := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_b->>'allowed')::boolean is false,
    'F3a flag OFF: begin_play_purchase returns allowed:false');
  perform pg_temp.assert_true(v_b->>'refusal' = 'cash_rail_disabled',
    'F3b flag OFF: begin_play_purchase refusal is cash_rail_disabled');

  select count(*) into v_rate from public.rate_counters
   where user_id = v_a and endpoint = 'verify_play_purchase';
  perform pg_temp.assert_true(v_rate = 0,
    'F3c flag OFF: the pre-flight refusal consumes NO verify_play_purchase rate limit');

  begin
    perform public.grant_play_purchase(
      v_a, 'credits_1000', 'play-token-flag-off-0001', 'GPA.2990-0002',
      '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: F3d the grant should have been refused while the flag is off';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = 'P0001',
      'F3d flag OFF: grant_play_purchase raises P0001');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'cash_rail_disabled',
      'F3e flag OFF: refusal is cash_rail_disabled');
  end;

  -- replay of the ALREADY-GRANTED F2 token is refused too (no receipt while off)
  begin
    perform public.grant_play_purchase(
      v_a, 'credits_1000', 'play-token-flag-on-0001', 'GPA.2990-0001',
      '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: F3f a replay should have been refused while the flag is off';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = 'P0001'
      and v_detail::jsonb->>'refusal' = 'cash_rail_disabled',
      'F3f flag OFF: a replay of a granted token is refused with cash_rail_disabled');
  end;

  select count(*) into v_rows from public.play_purchases
   where purchase_token_digest = encode(extensions.digest('play-token-flag-off-0001', 'sha256'), 'hex');
  perform pg_temp.assert_true(v_rows = 0, 'F3g flag OFF: no play_purchases row was written');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 1,
    'F3h flag OFF: still ONE credit ledger row (only the F2 control grant)');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 1000, 'F3i flag OFF: balance unchanged');
end
$f3$;

-- ── F4 · malformed values fail closed ───────────────────────────────────────
do $f4$
declare
  v_val    jsonb;
  v_label  text;
  v_state  text;
  v_detail text;
  v_a      uuid := 'e2990001-0000-4000-8000-000000000001';
  v_cases  text[] := array['"true"', '1', 'null', '{"on":true}', '[]'];
  v_i      integer;
begin
  for v_i in 1..array_length(v_cases, 1) loop
    v_val := v_cases[v_i]::jsonb;
    v_label := v_cases[v_i];
    update public.app_config set value = v_val, updated_at = now()
     where key = 'cash_rail_enabled';

    perform pg_temp.assert_true(public.server_flag_enabled('cash_rail_enabled') is false,
      format('F4 server_flag_enabled reads false for %s', v_label));

    begin
      perform public.grant_play_purchase(
        v_a, 'credits_1000', 'play-token-malformed-' || v_i, 'GPA.2990-01' || v_i,
        '2026-12-29T12:00:00Z'::timestamptz);
      raise exception '✗ FAIL: F4 the grant should have been refused for value %', v_label;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
      perform pg_temp.assert_true(v_state = 'P0001'
        and v_detail::jsonb->>'refusal' = 'cash_rail_disabled',
        format('F4 grant refused with cash_rail_disabled for malformed value %s', v_label));
    end;
  end loop;
end
$f4$;

-- ── F5 · a missing row fails closed; ack stays open (deliberately) ──────────
delete from public.app_config where key = 'cash_rail_enabled';

do $f5$
declare
  v_a     uuid := 'e2990001-0000-4000-8000-000000000001';
  v_b     jsonb;
  v_state text;
  v_detail text;
  v_r     jsonb;
begin
  perform pg_temp.assert_true(public.server_flag_enabled('cash_rail_enabled') is false,
    'F5a a missing cash_rail_enabled row reads false');

  v_b := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_b->>'allowed')::boolean is false
    and v_b->>'refusal' = 'cash_rail_disabled',
    'F5b missing row: begin_play_purchase refuses with cash_rail_disabled');

  begin
    perform public.grant_play_purchase(
      v_a, 'credits_1000', 'play-token-missing-row-0001', 'GPA.2990-020',
      '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: F5c the grant should have been refused with the row missing';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = 'P0001'
      and v_detail::jsonb->>'refusal' = 'cash_rail_disabled',
      'F5c missing row: grant_play_purchase refuses with cash_rail_disabled');
  end;

  -- ack_play_purchase is NOT gated: acknowledging an already-granted purchase
  -- prevents Play's auto-refund of an unacknowledged payment
  v_r := public.ack_play_purchase(v_a, 'play-token-flag-on-0001');
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true,
    'F5d ack_play_purchase still acknowledges the F2 grant while the rail is off');
end
$f5$;

-- ── F6 · rewarded_ads_enabled has the same fail-closed truth table ──────────
do $f6$
begin
  update public.app_config set value = 'false'::jsonb, updated_at = now()
   where key = 'rewarded_ads_enabled';
  perform pg_temp.assert_true(public.server_flag_enabled('rewarded_ads_enabled') is false,
    'F6a rewarded_ads_enabled false reads false');

  update public.app_config set value = '"true"'::jsonb, updated_at = now()
   where key = 'rewarded_ads_enabled';
  perform pg_temp.assert_true(public.server_flag_enabled('rewarded_ads_enabled') is false,
    'F6b rewarded_ads_enabled JSON string "true" reads false');

  delete from public.app_config where key = 'rewarded_ads_enabled';
  perform pg_temp.assert_true(public.server_flag_enabled('rewarded_ads_enabled') is false,
    'F6c a missing rewarded_ads_enabled row reads false');
end
$f6$;

-- ── F7 · privileges: server_flag_enabled is service_role-only ───────────────
do $f7$
declare
  v_public boolean;
begin
  perform pg_temp.assert_true(
    has_function_privilege('service_role', 'public.server_flag_enabled(text)', 'execute') is true,
    'F7a service_role CAN execute server_flag_enabled');
  perform pg_temp.assert_true(
    has_function_privilege('anon', 'public.server_flag_enabled(text)', 'execute') is false,
    'F7b anon CANNOT execute server_flag_enabled');
  perform pg_temp.assert_true(
    has_function_privilege('authenticated', 'public.server_flag_enabled(text)', 'execute') is false,
    'F7c authenticated CANNOT execute server_flag_enabled');

  select exists (
    select 1
      from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'server_flag_enabled'
       and x.grantee = 0
       and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false,
    'F7d no PUBLIC EXECUTE entry on server_flag_enabled');

  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.app_config', 'insert') is false
      and has_table_privilege('authenticated', 'public.app_config', 'update') is false
      and has_table_privilege('authenticated', 'public.app_config', 'delete') is false,
    'F7e authenticated cannot INSERT/UPDATE/DELETE app_config');
  perform pg_temp.assert_true(
    has_table_privilege('anon', 'public.app_config', 'insert') is false
      and has_table_privilege('anon', 'public.app_config', 'update') is false
      and has_table_privilege('anon', 'public.app_config', 'delete') is false,
    'F7f anon cannot INSERT/UPDATE/DELETE app_config');
end
$f7$;

rollback;
