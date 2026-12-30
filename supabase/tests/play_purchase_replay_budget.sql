-- ═══════════════════════════════════════════════════════════════════════════
--  THE PLAY CASH RAIL — charge the replay-resume path (SCRUM-285 follow-up)
--
--  Proves `supabase/migrations/20261230160000_play_purchase_replay_budget.sql`
--  against a real database. Precondition: the seed applied (play_products and
--  the catalogues populated — `supabase db reset` runs seed.sql).
--
--    J1  an UNSETTLED consumable replay reserves the per-user limiter and 2
--        provider calls from the daily budget (play_api_quota.calls +2), carries
--        resume_allowed:true (top level, not inside receipt) and leaves the
--        receipt unchanged
--    J2  a SETTLED consumable replay (consumed_at set) is free: resume_allowed
--        true, quota calls unchanged, no rate-counter increment
--    J3  decoration: unsettled (acknowledged_at null) charged; settled free
--    J4  daily budget exhausted (daily_play_api_calls = 0) → an unsettled
--        replay STILL answers allowed:true, replay:true, receipt:{…} with
--        resume_allowed:false — never a refusal; a settled replay stays
--        resume_allowed:true and free; a fresh pre-flight still refuses
--        rate_limited
--    J5  per-user limit exhausted (6 fresh calls) → an unsettled replay still
--        returns the receipt with resume_allowed:false and takes nothing from
--        the daily budget; the fresh path still refuses rate_limited; once the
--        counter is cleared the replay resumes with resume_allowed:true
--    J6  privileges: begin_play_purchase(uuid,text,text) is service_role only,
--        SECURITY DEFINER, no PUBLIC EXECUTE; the 2-argument overload is gone
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/play_purchase_replay_budget.sql
--
--  hosted: unsafe — creates and deletes fixture users and their rows.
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

create or replace function pg_temp.digest_of(p_token text)
returns text language sql immutable as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- ═══ SETUP — two fixture users + the budget/quota snapshot ═══════════════════
do $setup$
declare
  v_a uuid := 'e2860003-0000-4000-8000-000000000003';
  v_b uuid := 'e2860004-0000-4000-8000-000000000004';
begin
  delete from public.play_purchases where user_id in (v_a, v_b);
  delete from public.play_revocations where user_id in (v_a, v_b);
  delete from public.ledger_events  where user_id in (v_a, v_b);
  delete from public.inventory      where user_id in (v_a, v_b);
  delete from public.rate_counters  where user_id in (v_a, v_b);
  delete from public.integrity_flags where user_id in (v_a, v_b);
  delete from public.profiles       where user_id in (v_a, v_b);
  delete from auth.users            where id in (v_a, v_b);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-replay-a@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_b, '00000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated',
     'play-replay-b@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now());

  -- the budget knob is restored from here; the day's quota row is reset
  update public.app_config set value = '2000'::jsonb, updated_at = now()
   where key = 'daily_play_api_calls';
  delete from public.play_api_quota where day = public.burn_day();

  raise notice 'setup: two fixture users, daily_play_api_calls = 2000, today''s quota cleared';
end
$setup$;

-- ═══ J1 · an unsettled consumable replay is charged ══════════════════════════
do $j1$
declare
  v_a      uuid := 'e2860003-0000-4000-8000-000000000003';
  v_token  text := 'play-replay-budget-token-0001';
  v_r      jsonb;
  v_before integer;
  v_after  integer;
  v_n_before integer;
  v_n_after  integer;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2860-0001', '2026-12-30T03:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true
    and (v_r->>'consumed')::boolean is false,
    'J1a fixture: a granted-but-unconsumed credits purchase exists');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  select calls into v_before from public.play_api_quota where day = public.burn_day();
  v_before := coalesce(v_before, 0);
  select coalesce(max(n), 0) into v_n_before from public.rate_counters
   where user_id = v_a and endpoint = 'verify_play_purchase';

  v_r := public.begin_play_purchase(v_a, 'credits_1000', v_token);
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true, 'J1b unsettled replay allowed:true');
  perform pg_temp.assert_true((v_r->>'replay')::boolean is true, 'J1c unsettled replay replay:true');
  perform pg_temp.assert_true((v_r->>'resume_allowed')::boolean is true,
    'J1d unsettled replay resume_allowed:true');
  perform pg_temp.assert_true(v_r ? 'resume_allowed', 'J1e resume_allowed is a top-level gate field');
  perform pg_temp.assert_true((v_r->'receipt' ? 'resume_allowed') = false,
    'J1f the receipt object is unchanged (no resume_allowed inside it)');
  perform pg_temp.assert_true((v_r->'receipt'->>'granted')::boolean is true
    and (v_r->'receipt'->>'idempotent_replay')::boolean is true
    and (v_r->'receipt'->>'consumed')::boolean is false
    and (v_r->'receipt'->>'acknowledged')::boolean is false
    and (v_r->'receipt'->>'credits_granted')::int = 1000,
    'J1g the recorded receipt is unchanged');

  select calls into v_after from public.play_api_quota where day = public.burn_day();
  perform pg_temp.assert_true(coalesce(v_after, 0) = v_before + 2,
    'J1h the unsettled replay reserved 2 provider calls from the daily budget');

  select coalesce(max(n), 0) into v_n_after from public.rate_counters
   where user_id = v_a and endpoint = 'verify_play_purchase';
  perform pg_temp.assert_true(v_n_after = v_n_before + 1,
    'J1i the unsettled replay charged the per-user verify_play_purchase limiter');
end
$j1$;

-- ═══ J2 · a settled consumable replay is free ════════════════════════════════
do $j2$
declare
  v_a      uuid := 'e2860003-0000-4000-8000-000000000003';
  v_token  text := 'play-replay-budget-token-0001';
  v_r      jsonb;
  v_cons   jsonb;
  v_before integer;
  v_after  integer;
  v_n_before integer;
  v_n_after  integer;
begin
  v_cons := public.consume_play_purchase(v_a, v_token);
  perform pg_temp.assert_true((v_cons->>'consumed')::boolean is true,
    'J2a fixture: the row is consumed (consumed_at set)');

  select calls into v_before from public.play_api_quota where day = public.burn_day();
  v_before := coalesce(v_before, 0);
  select coalesce(max(n), 0) into v_n_before from public.rate_counters
   where user_id = v_a and endpoint = 'verify_play_purchase';

  v_r := public.begin_play_purchase(v_a, 'credits_1000', v_token);
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true
    and (v_r->>'replay')::boolean is true,
    'J2b settled replay still answers allowed:true replay:true');
  perform pg_temp.assert_true((v_r->>'resume_allowed')::boolean is true,
    'J2c settled replay carries resume_allowed:true');
  perform pg_temp.assert_true((v_r->'receipt'->>'consumed')::boolean is true
    and (v_r->'receipt'->>'acknowledged')::boolean is true,
    'J2d the settled receipt reports consumed:true');

  select calls into v_after from public.play_api_quota where day = public.burn_day();
  perform pg_temp.assert_true(coalesce(v_after, 0) = v_before,
    'J2e a settled replay takes nothing from the daily budget');
  select coalesce(max(n), 0) into v_n_after from public.rate_counters
   where user_id = v_a and endpoint = 'verify_play_purchase';
  perform pg_temp.assert_true(v_n_after = v_n_before,
    'J2f a settled replay does not charge the per-user limiter');
end
$j2$;

-- ═══ J3 · decoration: unsettled charged, settled free ════════════════════════
do $j3$
declare
  v_a      uuid := 'e2860003-0000-4000-8000-000000000003';
  v_token  text := 'play-replay-budget-token-0002';
  v_r      jsonb;
  v_before integer;
  v_after  integer;
begin
  v_r := public.grant_play_purchase(
    v_a, 'decoration_lanterns', v_token, 'GPA.2860-0002', '2026-12-30T03:05:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is false
    and (v_r->>'acknowledged')::boolean is false,
    'J3a fixture: an unacknowledged decoration purchase exists');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  select calls into v_before from public.play_api_quota where day = public.burn_day();
  v_before := coalesce(v_before, 0);

  v_r := public.begin_play_purchase(v_a, 'decoration_lanterns', v_token);
  perform pg_temp.assert_true((v_r->>'replay')::boolean is true
    and (v_r->>'resume_allowed')::boolean is true,
    'J3b unsettled decoration replay is replay:true resume_allowed:true');
  perform pg_temp.assert_true((v_r->'receipt'->>'acknowledged')::boolean is false,
    'J3c the unsettled decoration receipt reports acknowledged:false');
  select calls into v_after from public.play_api_quota where day = public.burn_day();
  perform pg_temp.assert_true(coalesce(v_after, 0) = v_before + 2,
    'J3d the unsettled decoration replay reserved 2 provider calls');

  v_r := public.ack_play_purchase(v_a, v_token);
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true,
    'J3e fixture: the decoration is acknowledged');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  select calls into v_before from public.play_api_quota where day = public.burn_day();
  v_before := coalesce(v_before, 0);
  v_r := public.begin_play_purchase(v_a, 'decoration_lanterns', v_token);
  perform pg_temp.assert_true((v_r->>'resume_allowed')::boolean is true
    and (v_r->'receipt'->>'acknowledged')::boolean is true,
    'J3f settled decoration replay carries resume_allowed:true and acknowledged:true');
  select calls into v_after from public.play_api_quota where day = public.burn_day();
  perform pg_temp.assert_true(coalesce(v_after, 0) = v_before,
    'J3g a settled decoration replay takes nothing from the daily budget');
end
$j3$;

-- ═══ J4 · daily budget exhausted — receipt still returned, resume_allowed:false ═
do $j4$
declare
  v_a      uuid := 'e2860003-0000-4000-8000-000000000003';
  v_open   jsonb;
  v_r      jsonb;
  v_today  date := public.burn_day();
  v_before integer;
  v_after  integer;
  v_state  text;
  v_det    text;
begin
  select value into v_open from public.app_config where key = 'daily_play_api_calls';
  begin
    v_r := public.grant_play_purchase(
      v_a, 'credits_1000', 'play-replay-budget-token-0003', 'GPA.2860-0003',
      '2026-12-30T03:10:00Z'::timestamptz);
    perform pg_temp.assert_true((v_r->>'consumed')::boolean is false,
      'J4a fixture: a second unsettled credits purchase exists');

    update public.app_config set value = '0'::jsonb, updated_at = now()
     where key = 'daily_play_api_calls';
    delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';

    select calls into v_before from public.play_api_quota where day = v_today;
    v_before := coalesce(v_before, 0);

    v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-replay-budget-token-0003');
    perform pg_temp.assert_true((v_r->>'allowed')::boolean is true,
      'J4b exhausted budget: the replay is STILL allowed:true');
    perform pg_temp.assert_true((v_r->>'replay')::boolean is true,
      'J4c exhausted budget: the replay is STILL replay:true');
    perform pg_temp.assert_true((v_r->>'resume_allowed')::boolean is false,
      'J4d exhausted budget: resume_allowed:false (provider calls throttled)');
    perform pg_temp.assert_true((v_r ? 'refusal') = false,
      'J4e exhausted budget: the replay is never a refusal');
    perform pg_temp.assert_true((v_r->'receipt'->>'granted')::boolean is true
      and (v_r->'receipt'->>'consumed')::boolean is false
      and (v_r->'receipt'->>'credits_granted')::int = 1000,
      'J4f exhausted budget: the recorded receipt is returned unchanged');

    select calls into v_after from public.play_api_quota where day = v_today;
    perform pg_temp.assert_true(coalesce(v_after, 0) = v_before + 2,
      'J4g the refused resume attempt still reserved the 2 calls (take increments before comparing)');

    -- a settled replay stays free AND resumable-free: no gate runs at all
    delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
    select calls into v_before from public.play_api_quota where day = v_today;
    v_before := coalesce(v_before, 0);
    v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-replay-budget-token-0001');
    perform pg_temp.assert_true((v_r->>'resume_allowed')::boolean is true,
      'J4h a settled replay stays resume_allowed:true while the budget is exhausted');
    select calls into v_after from public.play_api_quota where day = v_today;
    perform pg_temp.assert_true(coalesce(v_after, 0) = v_before,
      'J4i a settled replay takes nothing while the budget is exhausted');

    -- the fresh path still refuses rate_limited
    delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
    v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-replay-budget-fresh-0009');
    perform pg_temp.assert_true((v_r->>'allowed')::boolean is false
      and v_r->>'refusal' = 'rate_limited',
      'J4j the fresh path still refuses rate_limited when the budget is exhausted');
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    update public.app_config set value = coalesce(v_open, '2000'::jsonb), updated_at = now()
     where key = 'daily_play_api_calls';
    raise;
  end;

  update public.app_config set value = coalesce(v_open, '2000'::jsonb), updated_at = now()
   where key = 'daily_play_api_calls';
  delete from public.play_api_quota where day = v_today;
  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  perform pg_temp.assert_true(
    (select value from public.app_config where key = 'daily_play_api_calls') is not distinct from coalesce(v_open, '2000'::jsonb),
    'J4k the daily_play_api_calls knob is restored');
end
$j4$;

-- ═══ J5 · per-user limit exhausted — receipt returned, resume_allowed:false ══
do $j5$
declare
  v_a       uuid := 'e2860003-0000-4000-8000-000000000003';
  v_token   text := 'play-replay-budget-token-0004';
  v_r       jsonb;
  v_today   date := public.burn_day();
  v_before  integer;
  v_after   integer;
  v_ok      int := 0;
  v_limited int := 0;
  v_i       int;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2860-0004', '2026-12-30T03:15:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'consumed')::boolean is false,
    'J5a fixture: an unsettled credits purchase exists');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  for v_i in 1..8 loop
    v_r := public.begin_play_purchase(v_a, 'credits_1000',
      'play-replay-budget-rate-' || lpad(v_i::text, 4, '0'));
    if (v_r->>'allowed')::boolean then
      v_ok := v_ok + 1;
    elsif v_r->>'refusal' = 'rate_limited' then
      v_limited := v_limited + 1;
    end if;
  end loop;
  perform pg_temp.assert_true(v_ok = 6, 'J5b six fresh pre-flight calls allowed in the minute');
  perform pg_temp.assert_true(v_limited = 2, 'J5c the 7th and 8th fresh calls refuse rate_limited');

  v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-replay-budget-rate-fresh-0009');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is false
    and v_r->>'refusal' = 'rate_limited',
    'J5d the fresh path still refuses rate_limited while the per-user limit is exhausted');

  select calls into v_before from public.play_api_quota where day = v_today;
  v_before := coalesce(v_before, 0);
  v_r := public.begin_play_purchase(v_a, 'credits_1000', v_token);
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true,
    'J5e the unsettled replay is STILL allowed:true while the per-user limit is exhausted');
  perform pg_temp.assert_true((v_r->>'replay')::boolean is true,
    'J5f the unsettled replay is STILL replay:true');
  perform pg_temp.assert_true((v_r->>'resume_allowed')::boolean is false,
    'J5g the unsettled replay answers resume_allowed:false');
  perform pg_temp.assert_true((v_r->'receipt'->>'granted')::boolean is true
    and (v_r->'receipt'->>'consumed')::boolean is false,
    'J5h the recorded receipt is returned unchanged');
  select calls into v_after from public.play_api_quota where day = v_today;
  perform pg_temp.assert_true(coalesce(v_after, 0) = v_before,
    'J5i the refused resume took nothing from the daily budget (the limiter ran first)');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  select calls into v_before from public.play_api_quota where day = v_today;
  v_before := coalesce(v_before, 0);
  v_r := public.begin_play_purchase(v_a, 'credits_1000', v_token);
  perform pg_temp.assert_true((v_r->>'resume_allowed')::boolean is true,
    'J5j with the limiter cleared the unsettled replay resumes with resume_allowed:true');
  select calls into v_after from public.play_api_quota where day = v_today;
  perform pg_temp.assert_true(coalesce(v_after, 0) = v_before + 2,
    'J5k the resumed unsettled replay then reserves its 2 provider calls');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
end
$j5$;

-- ═══ J6 · privileges and the 3-argument overload ═════════════════════════════
do $j6$
declare
  v_fn     text := 'public.begin_play_purchase(uuid,text,text)';
  v_secdef boolean;
  v_cfg    text[];
  v_public boolean;
begin
  perform pg_temp.assert_true(
    has_function_privilege('service_role', v_fn, 'execute') is true,
    'J6a service_role CAN execute public.begin_play_purchase(uuid,text,text)');
  perform pg_temp.assert_true(
    has_function_privilege('anon', v_fn, 'execute') is false,
    'J6b anon CANNOT execute public.begin_play_purchase(uuid,text,text)');
  perform pg_temp.assert_true(
    has_function_privilege('authenticated', v_fn, 'execute') is false,
    'J6c authenticated CANNOT execute public.begin_play_purchase(uuid,text,text)');

  select exists (
    select 1
      from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'begin_play_purchase'
       and x.grantee = 0
       and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false, 'J6d no PUBLIC EXECUTE entry on begin_play_purchase');

  perform pg_temp.assert_true(
    to_regprocedure('public.begin_play_purchase(uuid,text)') is null,
    'J6e the old 2-argument overload is absent');
  perform pg_temp.assert_true(
    to_regprocedure(v_fn) is not null,
    'J6f the 3-argument begin_play_purchase exists');

  select p.prosecdef, p.proconfig into v_secdef, v_cfg
    from pg_proc p where p.oid = v_fn::regprocedure;
  perform pg_temp.assert_true(v_secdef is true, 'J6g begin_play_purchase is SECURITY DEFINER');
  perform pg_temp.assert_true(
    v_cfg is not null and array_to_string(v_cfg, ',') like '%search_path=public, pg_temp%',
    'J6h begin_play_purchase pins search_path = public, pg_temp');
end
$j6$;

-- ═══ TEARDOWN — no residue ═══════════════════════════════════════════════════
do $teardown$
declare
  v_a uuid := 'e2860003-0000-4000-8000-000000000003';
  v_b uuid := 'e2860004-0000-4000-8000-000000000004';
  v_left bigint;
  v_today date := public.burn_day();
begin
  delete from public.play_purchases where user_id in (v_a, v_b);
  delete from public.play_revocations where user_id in (v_a, v_b);
  delete from public.ledger_events  where user_id in (v_a, v_b);
  delete from public.inventory      where user_id in (v_a, v_b);
  delete from public.rate_counters  where user_id in (v_a, v_b);
  delete from public.integrity_flags where user_id in (v_a, v_b);
  delete from public.profiles       where user_id in (v_a, v_b);
  delete from auth.users            where id in (v_a, v_b);

  delete from public.play_api_quota where day = v_today;
  update public.app_config set value = '2000'::jsonb, updated_at = now()
   where key = 'daily_play_api_calls';

  select count(*) into v_left
    from public.play_purchases
   where user_id in (v_a, v_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_purchases residue');
  perform pg_temp.assert_true(
    (select value from public.app_config where key = 'daily_play_api_calls') = '2000'::jsonb,
    'teardown: daily_play_api_calls knob restored to 2000');
end
$teardown$;
