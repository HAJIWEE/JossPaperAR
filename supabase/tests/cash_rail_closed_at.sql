-- ═══════════════════════════════════════════════════════════════════════════
--  THE CASH-RAIL CLOSED-AT KILL SWITCH — server-side truth table
--  (SCRUM-299 · SCRUM-310 spec · kanban t_542fef79)
--
--  Proves the closed-at kill switch against a real database: the timestamp knob is
--  enforced inside the grant transaction (grant gate + rail_closed_at + knob seeds
--  carried by `supabase/migrations/20261229220000_play_slots.sql`, the latest
--  definition) and `supabase/migrations/20261229260000_cash_rail_client_feature_flags.sql`
--  supplies the client read `client_feature_flags()` this test calls.
--
--    T1  the knobs are seeded as JSON null (open); the boolean keys
--        cash_rail_enabled / rewarded_ads_enabled are gone; rail_closed_at
--        reads null; client_feature_flags() answers (true, true)
--    T2  open rail: grant_play_purchase grants, one ledger row; replay returns
--        idempotent_replay:true
--    T3  closed_at set, purchase_time < closed_at: grant still succeeds
--        (a pre-flip sale is honoured)
--    T4  closed_at set, purchase_time = closed_at: P0001 refusal
--        cash_rail_closed, zero ledger rows, no play_purchases row, balance
--        unchanged (equality is closed); same for purchase_time > closed_at,
--        and for an offering bundle (no inventory row)
--    T5  replay of an already-granted token on a closed rail (the token's
--        purchase_time is at/after closed_at): the recorded receipt comes back
--        with idempotent_replay:true and no second ledger row — replay is FIRST
--    T6  malformed values ("yes", 1, object, unparseable date, array, true)
--        resolve rail_closed_at to now() without raising, the client flag reads
--        false, and a past purchase_time still grants
--    T7  a missing closed_at row fails closed for the flag and resolves to
--        now(); a past purchase_time still grants
--    T8  ads_closed_at: null → true, future → true, past → false, absent →
--        false, malformed → false
--    T9  begin_play_purchase reads NO knob (no pre-flight short-circuit) and
--        keeps the project-wide Play API budget gate; ack_play_purchase still
--        acknowledges a granted purchase while the rail is closed
--    T10 privileges: rail_closed_at is service_role-only (no PUBLIC / anon /
--        authenticated EXECUTE); client_feature_flags is authenticated-only;
--        client roles cannot write app_config
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/cash_rail_closed_at.sql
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
  v_a uuid := 'e2990002-0000-4000-8000-000000000001';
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
    'cashrail-closed-at@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now()
  );
end
$setup$;

-- ── T1 · seeded knobs, retired booleans, predicate and client read ──────────
do $t1$
declare
  v_cash_type text;
  v_ads_type  text;
  v_cash      boolean;
  v_ads       boolean;
begin
  select jsonb_typeof(value) into v_cash_type
    from public.app_config where key = 'cash_rail_closed_at';
  select jsonb_typeof(value) into v_ads_type
    from public.app_config where key = 'ads_closed_at';

  perform pg_temp.assert_true(v_cash_type = 'null',
    'T1a cash_rail_closed_at is seeded as JSON null (open)');
  perform pg_temp.assert_true(v_ads_type = 'null',
    'T1b ads_closed_at is seeded as JSON null (open)');

  perform pg_temp.assert_true(
    not exists (select 1 from public.app_config
                 where key in ('cash_rail_enabled', 'rewarded_ads_enabled')),
    'T1c the retired boolean keys are absent from app_config');

  perform pg_temp.assert_true(
    public.rail_closed_at('cash_rail_closed_at') is null,
    'T1d rail_closed_at(cash_rail_closed_at) is NULL while the knob is JSON null');

  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash is true and v_ads is true,
    'T1e client_feature_flags() answers true / true on the seeded open rail');
end
$t1$;

-- ── T2 · open rail: grant, then replay ──────────────────────────────────────
do $t2$
declare
  v_a      uuid := 'e2990002-0000-4000-8000-000000000001';
  v_token  text := 'play-token-closed-at-open-0001';
  v_r      jsonb;
  v_ledger bigint;
  v_bal    bigint;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.3100-0001', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true,
    'T2a open rail: grant_play_purchase grants');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is false,
    'T2b open rail: first grant reports idempotent_replay:false');
  perform pg_temp.assert_true((v_r->>'credits_granted')::int = 1000,
    'T2c open rail: 1000 credits granted');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 1, 'T2d open rail: one credit ledger row');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 1000, 'T2e open rail: balance is 1000');

  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.3100-0001', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true,
    'T2f open rail: replay reports idempotent_replay:true');
  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 1, 'T2g open rail: replay adds no ledger row');
end
$t2$;

-- ── T3 · closed_at set, purchase_time BEFORE closed_at: grant honoured ──────
update public.app_config
   set value = to_jsonb('2026-12-29T13:00:00Z'::timestamptz), updated_at = now()
 where key = 'cash_rail_closed_at';

do $t3$
declare
  v_a      uuid := 'e2990002-0000-4000-8000-000000000001';
  v_r      jsonb;
  v_ledger bigint;
  v_bal    bigint;
begin
  perform pg_temp.assert_true(
    public.rail_closed_at('cash_rail_closed_at') = '2026-12-29T13:00:00Z'::timestamptz,
    'T3a rail_closed_at returns the configured ISO-8601 instant');

  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', 'play-token-closed-at-pre-0001', 'GPA.3100-0002',
    '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true,
    'T3b purchase_time < closed_at: grant succeeds (pre-flip sale honoured)');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 2, 'T3c pre-flip grant writes one ledger row');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 2000, 'T3d pre-flip grant balance is 2000');
end
$t3$;

-- ── T4 · equality is closed; later is closed; nothing written ───────────────
update public.app_config
   set value = to_jsonb('2026-12-29T12:30:00Z'::timestamptz), updated_at = now()
 where key = 'cash_rail_closed_at';

do $t4$
declare
  v_a      uuid := 'e2990002-0000-4000-8000-000000000001';
  v_state  text;
  v_detail text;
  v_rows   bigint;
  v_ledger bigint;
  v_bal    bigint;
  v_inv    bigint;
begin
  -- equality: purchase_time = closed_at
  begin
    perform public.grant_play_purchase(
      v_a, 'credits_1000', 'play-token-closed-at-eq-0001', 'GPA.3100-0003',
      '2026-12-29T12:30:00Z'::timestamptz);
    raise exception '✗ FAIL: T4a the grant at purchase_time = closed_at should have been refused'
      using errcode = 'P0099';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = 'P0001',
      'T4a purchase_time = closed_at: grant_play_purchase raises P0001');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'cash_rail_closed',
      'T4b purchase_time = closed_at: refusal is cash_rail_closed');
  end;

  -- after closed_at
  begin
    perform public.grant_play_purchase(
      v_a, 'credits_1000', 'play-token-closed-at-after-0001', 'GPA.3100-0004',
      '2026-12-29T12:31:00Z'::timestamptz);
    raise exception '✗ FAIL: T4c the grant after closed_at should have been refused'
      using errcode = 'P0099';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = 'P0001'
      and v_detail::jsonb->>'refusal' = 'cash_rail_closed',
      'T4c purchase_time > closed_at: P0001 refusal cash_rail_closed');
  end;

  select count(*) into v_rows from public.play_purchases
   where purchase_token_digest in (
     encode(extensions.digest('play-token-closed-at-eq-0001', 'sha256'), 'hex'),
     encode(extensions.digest('play-token-closed-at-after-0001', 'sha256'), 'hex'));
  perform pg_temp.assert_true(v_rows = 0,
    'T4d refused grants write no play_purchases row');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 2,
    'T4e refused grants write zero ledger rows (still the two controls)');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 2000, 'T4f refused grants leave the balance unchanged');

  -- an offering bundle refusal writes no play_purchases row and no inventory row
  select coalesce(sum(qty), 0) into v_inv from public.inventory
   where user_id = v_a and item_code = 'gold_bar';
  begin
    perform public.grant_play_purchase(
      v_a, 'offering_gold_bar', 'play-token-closed-at-offer-0001', 'GPA.3100-0005',
      '2026-12-29T12:30:00Z'::timestamptz);
    raise exception '✗ FAIL: T4g the offering grant at closed_at should have been refused'
      using errcode = 'P0099';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = 'P0001',
      'T4g offering at purchase_time = closed_at: refused P0001');
  end;
  select coalesce(sum(qty), 0) into v_rows from public.inventory
   where user_id = v_a and item_code = 'gold_bar';
  perform pg_temp.assert_true(v_rows = v_inv,
    'T4h refused offering grant writes no inventory row');
end
$t4$;

-- ── T5 · replay wins over the gate; ack stays open ──────────────────────────
update public.app_config
   set value = to_jsonb('2026-12-29T11:00:00Z'::timestamptz), updated_at = now()
 where key = 'cash_rail_closed_at';

do $t5$
declare
  v_a      uuid := 'e2990002-0000-4000-8000-000000000001';
  v_token  text := 'play-token-closed-at-open-0001';
  v_r      jsonb;
  v_ledger bigint;
  v_bal    bigint;
begin
  -- the granted token's purchase_time (12:00Z) is AFTER closed_at (11:00Z):
  -- the gate would refuse a fresh grant, but the replay must return the receipt
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.3100-0001', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true
    and (v_r->>'idempotent_replay')::boolean is true,
    'T5a replay on a closed rail returns the recorded receipt (idempotent_replay:true)');
  perform pg_temp.assert_true(v_r->>'product_id' = 'credits_1000'
    and (v_r->>'credits_granted')::int = 1000,
    'T5b replay receipt carries the recorded product and credits');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 2, 'T5c replay on a closed rail adds no ledger row');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 2000, 'T5d replay on a closed rail leaves the balance unchanged');

  v_r := public.ack_play_purchase(v_a, v_token);
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true,
    'T5e ack_play_purchase still acknowledges a granted purchase on a closed rail');
end
$t5$;

-- ── T6 · malformed values fail closed, never raise, past grant still works ──
do $t6$
declare
  v_a     uuid := 'e2990002-0000-4000-8000-000000000001';
  v_cases text[] := array['"yes"', '1', '{"a":1}', '"2026-13-45T99:99:99"', '[]', 'true'];
  v_i     integer;
  v_label text;
  v_flag  boolean;
  v_r     jsonb;
begin
  for v_i in 1..array_length(v_cases, 1) loop
    v_label := v_cases[v_i];
    update public.app_config set value = v_label::jsonb, updated_at = now()
     where key = 'cash_rail_closed_at';

    perform pg_temp.assert_true(
      public.rail_closed_at('cash_rail_closed_at') = now(),
      format('T6 rail_closed_at resolves to now() for malformed value %s (no exception)', v_label));

    select cash_rail_enabled into v_flag from public.client_feature_flags();
    perform pg_temp.assert_true(v_flag is false,
      format('T6 client_feature_flags().cash_rail_enabled is false for malformed value %s', v_label));

    delete from public.rate_counters where user_id = v_a;
    v_r := public.grant_play_purchase(
      v_a, 'credits_1000', 'play-token-closed-at-malformed-' || v_i, 'GPA.3100-01' || v_i,
      '2026-01-01T00:00:00Z'::timestamptz);
    perform pg_temp.assert_true((v_r->>'granted')::boolean is true,
      format('T6 a past purchase_time still grants with malformed value %s', v_label));
  end loop;
end
$t6$;

-- ── T7 · a missing row fails closed for the flag; past grant still works ────
do $t7$
declare
  v_a    uuid := 'e2990002-0000-4000-8000-000000000001';
  v_flag boolean;
  v_r    jsonb;
begin
  delete from public.app_config where key = 'cash_rail_closed_at';

  perform pg_temp.assert_true(
    public.rail_closed_at('cash_rail_closed_at') = now(),
    'T7a a missing cash_rail_closed_at row resolves to now()');

  select cash_rail_enabled into v_flag from public.client_feature_flags();
  perform pg_temp.assert_true(v_flag is false,
    'T7b client_feature_flags().cash_rail_enabled is false when the row is missing');

  delete from public.rate_counters where user_id = v_a;
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', 'play-token-closed-at-absent-0001', 'GPA.3100-020',
    '2026-01-01T00:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true,
    'T7c a past purchase_time still grants when the row is missing');
end
$t7$;

-- ── T8 · ads_closed_at truth table ──────────────────────────────────────────
do $t8$
declare
  v_flag boolean;
begin
  update public.app_config set value = 'null'::jsonb, updated_at = now()
   where key = 'ads_closed_at';
  select rewarded_ads_enabled into v_flag from public.client_feature_flags();
  perform pg_temp.assert_true(v_flag is true, 'T8a ads_closed_at null → rewarded_ads_enabled true');

  update public.app_config
     set value = to_jsonb('2030-01-01T00:00:00Z'::timestamptz), updated_at = now()
   where key = 'ads_closed_at';
  select rewarded_ads_enabled into v_flag from public.client_feature_flags();
  perform pg_temp.assert_true(v_flag is true, 'T8b ads_closed_at future → true');

  update public.app_config
     set value = to_jsonb('2026-01-01T00:00:00Z'::timestamptz), updated_at = now()
   where key = 'ads_closed_at';
  select rewarded_ads_enabled into v_flag from public.client_feature_flags();
  perform pg_temp.assert_true(v_flag is false, 'T8c ads_closed_at past → false');

  delete from public.app_config where key = 'ads_closed_at';
  select rewarded_ads_enabled into v_flag from public.client_feature_flags();
  perform pg_temp.assert_true(v_flag is false, 'T8d ads_closed_at absent → false');

  insert into public.app_config (key, value) values ('ads_closed_at', '"yes"'::jsonb);
  select rewarded_ads_enabled into v_flag from public.client_feature_flags();
  perform pg_temp.assert_true(v_flag is false, 'T8e ads_closed_at malformed → false');
end
$t8$;

-- ── T9 · begin_play_purchase reads NO knob; budget gate survives; ack open ──
do $t9$
declare
  v_a uuid := 'e2990002-0000-4000-8000-000000000001';
  v_b jsonb;
  v_r jsonb;
begin
  update public.app_config
     set value = to_jsonb('2026-01-01T00:00:00Z'::timestamptz), updated_at = now()
   where key = 'cash_rail_closed_at';

  v_b := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_b->>'allowed')::boolean is true,
    'T9a closed rail: begin_play_purchase still allows (no pre-flight short-circuit)');

  update public.app_config set value = '0'::jsonb, updated_at = now()
   where key = 'daily_play_api_calls';
  v_b := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_b->>'allowed')::boolean is false
    and v_b->>'refusal' = 'rate_limited',
    'T9b the project-wide Play API budget gate is still enforced (budget 0 refuses)');
  update public.app_config set value = '2000'::jsonb, updated_at = now()
   where key = 'daily_play_api_calls';

  v_r := public.ack_play_purchase(v_a, 'play-token-closed-at-open-0001');
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true,
    'T9c ack_play_purchase remains reachable while the cash rail is closed');
end
$t9$;

-- ── T10 · privileges ────────────────────────────────────────────────────────
do $t10$
declare
  v_public boolean;
begin
  perform pg_temp.assert_true(
    has_function_privilege('service_role', 'public.rail_closed_at(text)', 'execute') is true,
    'T10a service_role CAN execute rail_closed_at');
  perform pg_temp.assert_true(
    has_function_privilege('anon', 'public.rail_closed_at(text)', 'execute') is false,
    'T10b anon CANNOT execute rail_closed_at');
  perform pg_temp.assert_true(
    has_function_privilege('authenticated', 'public.rail_closed_at(text)', 'execute') is false,
    'T10c authenticated CANNOT execute rail_closed_at');

  select exists (
    select 1
      from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'rail_closed_at'
       and x.grantee = 0
       and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false,
    'T10d no PUBLIC EXECUTE entry on rail_closed_at');

  perform pg_temp.assert_true(
    has_function_privilege('authenticated', 'public.client_feature_flags()', 'execute') is true,
    'T10e authenticated CAN execute client_feature_flags');
  perform pg_temp.assert_true(
    has_function_privilege('anon', 'public.client_feature_flags()', 'execute') is false,
    'T10f anon CANNOT execute client_feature_flags');

  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.app_config', 'insert') is false
      and has_table_privilege('authenticated', 'public.app_config', 'update') is false
      and has_table_privilege('authenticated', 'public.app_config', 'delete') is false,
    'T10g authenticated cannot INSERT/UPDATE/DELETE app_config');
  perform pg_temp.assert_true(
    has_table_privilege('anon', 'public.app_config', 'insert') is false
      and has_table_privilege('anon', 'public.app_config', 'update') is false
      and has_table_privilege('anon', 'public.app_config', 'delete') is false,
    'T10h anon cannot INSERT/UPDATE/DELETE app_config');
end
$t10$;

rollback;
