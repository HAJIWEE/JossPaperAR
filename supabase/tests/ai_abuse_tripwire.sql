-- ═══════════════════════════════════════════════════════════════════════════
-- SCRUM-270 VERIFICATION — the AI-abuse tripwire throttle, against a real DB
--
-- Run it the same way as the other suites (no local psql; the CLI has no query
-- subcommand — the skill's docker-exec form is what authenticates):
--
--   npx supabase db reset            # from the worktree — applies the migrations
--   docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/ai_abuse_tripwire.sql
--
-- ── WHAT IT PROVES (each assertion RAISES, so the run is green or red) ──────
--   T1  the scripted 6-account drain (AC1 + AC2): five accounts from one
--       platform address proceed and their bucket rows persist; they then run
--       their full allowance (the ticket's 4.55M-micros drain); the SIXTH is
--       refused — and the refusal is a RECEIPT (refused: true), not a queue and
--       not a job row: the capture stays pending, nothing is spent. The
--       aggregate signal row exists (user_id NULL — AC5), and the receipt's own
--       numbers prove the refusal happened while the budget still had headroom
--       ("refused before budget exhausted").
--   T2  a real user on a different address still runs (AC3): the gate proceeds.
--   T3  the bucket key is the address the gate is GIVEN (AC4's DB half): the
--       RPC trusts p_client_address — the forgery resistance lives in the
--       orchestrator's cf-connecting-ip extraction (asserted by
--       check:clientaddr); this asserts anon/authenticated cannot reach the RPC
--       directly, which is the only way to lie about the address.
--   T4  the signal surfacing path (AC1 + the ticket's fault-test clause): the
--       tick returns warning text when the aggregate row is fresh +
--       unacknowledged, and NULL when it is acknowledged, stale, or absent —
--       red/visible in BOTH directions.
--   T5a a parked job is off the user's allowance (AC5): nine ran + one parked
--       still leaves the tenth attempt.
--   T5b a parked job raises no integrity flag (AC5): with the budget exhausted
--       the gate parks and writes no flag for the user.
--   T6  fail-open + signature compatibility: a 2-arg call (no address — the
--       deployed orchestrator's shape, and the local stack's) is processed.
--   T7  both cron jobs are scheduled (ai-tripwire-signal hourly,
--       purge-ai-abuse-buckets nightly).
--
-- ── ⚠️ IT IS ROBUST TO PRE-EXISTING DATA ───────────────────────────────────
-- The budget is global and the hosted project is live, so the suite never
-- assumes today's spend is zero: it sets the budget RELATIVE to the current
-- spend (spend + 6M headroom — enough for the suite's own 5.915M of seeded
-- costs) and the teardown RESTORES the value captured at setup. A hardcoded
-- restore would silently revert a deliberate operator flip.
--
-- ── ⚠️ FAULT-TEST IT ───────────────────────────────────────────────────────
-- Set c_tripwire_max_accounts := 999 in the migration, db reset, and confirm
-- T1 goes RED at the sixth-account refusal; delete the flag insert and confirm
-- T4 goes red. A harness that cannot fail is not a check.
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

-- Calls the gate WITHOUT tripping the 3/min burst limit that guards it: this
-- file makes more requests per account than a real user could in one minute,
-- so it clears the actor's window first (the same helper ai_budget.sql uses —
-- the limiter has its own coverage; it is not what is under test here).
create or replace function pg_temp.call_gate(p_actor uuid, p_capture uuid, p_address text default null)
returns jsonb language plpgsql as $$
begin
  delete from public.rate_counters where user_id = p_actor;
  if p_address is null then
    return public.request_cartoonize(p_actor, p_capture);
  end if;
  return public.request_cartoonize(p_actor, p_capture, p_address);
end;
$$;

-- The suite's own state: the captured budget (the teardown restores THIS, not a
-- hardcoded default) and the nine fixture uids.
create temp table pg_temp.scrum270_state (
  captured_budget bigint,
  suite_start     timestamptz
);
create temp table pg_temp.scrum270_fixtures (uid uuid primary key);

-- ═══ FIXTURES — nine anonymous users, marker-stamped per the residue rule ═══
-- ⚠️ The marker goes in raw_app_meta_data (admin-only; raw_user_meta_data is
-- client-writable and therefore forgeable — the ADR-005 anti-pattern). The
-- on_auth_user_created trigger reads new.email, not metadata, so the extra key
-- is inert to the profile bootstrap.
do $setup$
declare
  v_i integer;
  v_uid uuid;
begin
  insert into pg_temp.scrum270_state
  select coalesce((select (value #>> '{}')::bigint from public.app_config
                    where key = 'daily_ai_budget_micros'), 0), now();

  for v_i in 1..9 loop
    v_uid := ('77777777-7777-7777-7777-77777777000' || v_i)::uuid;
    insert into pg_temp.scrum270_fixtures values (v_uid);
    -- pre-clean, so a re-run after a failed attempt is safe
    delete from public.ai_abuse_buckets where user_id = v_uid;
    delete from public.integrity_flags  where user_id = v_uid;
    delete from public.rate_counters    where user_id = v_uid;
    delete from public.profiles         where user_id = v_uid;   -- cascades captures → jobs
    delete from auth.users              where id      = v_uid;

    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) values (
      v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'scrum270-' || v_i || '@example.invalid', '', now(),
      '{"provider":"anonymous","providers":["anonymous"],"fixture":"residue-test"}'::jsonb,
      '{}'::jsonb, now(), now()
    );
  end loop;

  -- headroom for the suite's own seeded costs (5.915M) — relative to whatever
  -- the day's spend already is, so the suite is robust on a live project
  update public.app_config
     set value = to_jsonb(public.ai_spend_today() + 6_000_000), updated_at = now()
   where key = 'daily_ai_budget_micros';

  raise notice 'setup: nine fixture users + budget headroom set';
end
$setup$;

-- ═══ T1 · THE SCRIPTED 6-ACCOUNT DRAIN (AC1 + AC2) ═════════════════════════
do $t1$
declare
  v_uids uuid[] := array[
    '77777777-7777-7777-7777-777777770001', '77777777-7777-7777-7777-777777770002',
    '77777777-7777-7777-7777-777777770003', '77777777-7777-7777-7777-777777770004',
    '77777777-7777-7777-7777-777777770005'];
  v_u6   uuid := '77777777-7777-7777-7777-777777770006';
  v_addr constant text := '203.0.113.6';   -- TEST-NET-3: the drain address
  v_uid  uuid;
  v_cap  uuid;
  v_r    jsonb;
  i      integer;
begin
  -- Phase 1 — the five accounts ask FIRST (their bucket rows must persist, so
  -- these calls must NOT raise: a raise would roll the insert back with the
  -- whole call).
  foreach v_uid in array v_uids loop
    insert into public.captures (id, user_id, storage_path, status)
    values (gen_random_uuid(), v_uid, v_uid || '/drain.jpg', 'pending')
    returning id into v_cap;
    v_r := pg_temp.call_gate(v_uid, v_cap, v_addr);
    perform pg_temp.assert_true(v_r->>'status' = 'queued' and (v_r->>'budget_exhausted')::boolean = false,
      'T1  account ' || left(v_uid::text, 8) || ' proceeds through the gate (bucket row committed)');
  end loop;

  perform pg_temp.assert_true(
    (select count(*) from public.ai_abuse_buckets
      where client_address = v_addr and burn_day = public.burn_day()) = 5,
    'T1  the bucket holds exactly five distinct accounts for the drain address');

  -- Phase 2 — the drain itself: each of the five runs its full 10-job
  -- allowance (50 jobs × 91,000 = 4.55M micros — the ticket's arithmetic:
  -- the spend the stop-rule would have allowed, and the tripwire prevents).
  foreach v_uid in array v_uids loop
    for i in 1..10 loop
      insert into public.captures (id, user_id, storage_path, status)
      values (gen_random_uuid(), v_uid, v_uid || '/ran' || i || '.jpg', 'styled')
      returning id into v_cap;
      insert into public.cartoonize_jobs (capture_id, provider, style, status, cost_micros)
      values (v_cap, 'fal', 'D', 'styled', 91_000);
    end loop;
  end loop;
  raise notice 'T1 seed: 50 ran jobs recorded (4.55M micros — the drain the throttle prevents)';

  -- Phase 3 — the sixth account arrives: REFUSED — a receipt, not a queue,
  -- not a job. The capture stays pending; nothing is spent.
  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u6, v_u6 || '/sixth.jpg', 'pending')
  returning id into v_cap;

  v_r := pg_temp.call_gate(v_u6, v_cap, v_addr);
  perform pg_temp.assert_true((v_r->>'refused')::boolean = true,
    'T1  the 6th account from the address is refused (AC2)');
  perform pg_temp.assert_true(v_r->>'code' = 'abuse_throttled',
    'T1  the refusal carries the stable abuse_throttled code');
  perform pg_temp.assert_true(v_r->>'status' = 'refused' and (v_r->>'queued')::boolean = false,
    'T1  the refusal is NOT a queue — the offering was never parked');
  perform pg_temp.assert_true(
    (select count(*) from public.cartoonize_jobs where capture_id = v_cap) = 0,
    'T1  no job row was created for the refused account');
  perform pg_temp.assert_true(
    (select status from public.captures where id = v_cap) = 'pending',
    'T1  the refused account''s capture stays pending — nothing spent');

  -- the refusal happened BEFORE the budget was touched (AC2's "before budget
  -- exhausted") — the receipt carries the numbers that prove it: the day's
  -- spend is the 4.55M drain, and the budget still has headroom over the floor.
  perform pg_temp.assert_true(
    (v_r->>'spend_micros_today')::bigint + 100_000 <= (v_r->>'budget_micros')::bigint,
    'T1  the refusal fired while the budget still had headroom (spend + floor <= budget)');
  perform pg_temp.assert_true(
    (v_r->>'spend_micros_today')::bigint >= 4_550_000,
    'T1  the drain really happened — the refusal is not a false positive on an empty day');

  -- the aggregate signal exists (AC1) — user_id NULL (AC5), scoped to this run
  perform pg_temp.assert_true(
    (select count(*) from public.integrity_flags
      where signal = 'ai_budget_drain_tripwire' and user_id is null
        and created_at >= (select suite_start from pg_temp.scrum270_state)) = 1,
    'T1  the aggregate signal row exists with user_id NULL (AC1 + AC5)');
  perform pg_temp.assert_true(
    ((select evidence from public.integrity_flags
       where signal = 'ai_budget_drain_tripwire' and user_id is null
         and created_at >= (select suite_start from pg_temp.scrum270_state)
       order by created_at desc limit 1)->>'distinct_accounts') = '5',
    'T1  the signal records the five accounts that filled the bucket');
  perform pg_temp.assert_true(
    not exists (select 1 from public.integrity_flags where user_id = v_u6),
    'T1  the refused account got no per-user flag — the signal is an aggregate (AC5)');
end
$t1$;

-- ═══ T2 · A REAL USER STILL RUNS (AC3) ═════════════════════════════════════
do $t2$
declare
  v_u7   uuid := '77777777-7777-7777-7777-777777770007';
  v_addr constant text := '198.51.100.7';   -- TEST-NET-2: a different address
  v_cap  uuid;
  v_r    jsonb;
begin
  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u7, v_u7 || '/real.jpg', 'pending')
  returning id into v_cap;
  v_r := pg_temp.call_gate(v_u7, v_cap, v_addr);
  perform pg_temp.assert_true((v_r->>'refused') is null or (v_r->>'refused')::boolean = false,
    'T2  a real user on a different address is NOT refused (AC3)');
  perform pg_temp.assert_true(v_r->>'status' = 'queued' and (v_r->>'budget_exhausted')::boolean = false,
    'T2  the real user''s job proceeds (queued, budget open)');
end
$t2$;

-- ═══ T3 · THE BUCKET KEY IS THE ADDRESS THE GATE IS GIVEN (AC4's DB half) ═══
do $t3$
declare
  v_u6    uuid := '77777777-7777-7777-7777-777777770006';
  v_cap   uuid;
  v_r     jsonb;
  v_anon  boolean;
  v_auth  boolean;
  v_svc   boolean;
begin
  -- the refused account's capture is still pending (T1 proved it) — the SAME
  -- capture, but from a DIFFERENT address: a fresh bucket, so it proceeds.
  -- ⚠️ This documents the trust boundary: the RPC keys on the address it is
  -- GIVEN. The forgery resistance is NOT here — it is in the orchestrator's
  -- cf-connecting-ip extraction (check:clientaddr asserts it) and in the grants
  -- below: a client cannot reach the RPC directly to lie about the address.
  select id into v_cap from public.captures
   where user_id = v_u6 and status = 'pending' order by created_at limit 1;
  v_r := pg_temp.call_gate(v_u6, v_cap, '203.0.113.77');
  perform pg_temp.assert_true((v_r->>'refused') is null or (v_r->>'refused')::boolean = false,
    'T3  a different address is a different bucket — the key IS the address');
  perform pg_temp.assert_true(v_r->>'status' = 'queued',
    'T3  the request proceeds on the fresh bucket');

  select has_function_privilege('anon', 'request_cartoonize(uuid,uuid,text)', 'EXECUTE') into v_anon;
  select has_function_privilege('authenticated', 'request_cartoonize(uuid,uuid,text)', 'EXECUTE') into v_auth;
  select has_function_privilege('service_role', 'request_cartoonize(uuid,uuid,text)', 'EXECUTE') into v_svc;
  perform pg_temp.assert_true(v_anon = false and v_auth = false,
    'T3  anon/authenticated cannot execute the gate — the address cannot be forged from a client');
  perform pg_temp.assert_true(v_svc = true,
    'T3  service_role keeps the gate (the orchestrator is the only caller)');
end
$t3$;

-- ═══ T4 · THE SIGNAL SURFACING PATH — RED/VISIBLE IN BOTH DIRECTIONS ════════
do $t4$
declare
  v_flag  uuid;
  v_age   interval;
  v_evid  jsonb;
  v_msg   text;
  v_n     integer;
begin
  -- fresh + unacknowledged → the predicate SEES it and the tick RETURNS text
  select u.flag_id, u.age, u.evidence into v_flag, v_age, v_evid
    from public.ai_tripwire_unacknowledged() u;
  perform pg_temp.assert_true(v_flag is not null,
    'T4  the fresh unacknowledged aggregate row is visible to the cron predicate (AC1)');
  perform pg_temp.assert_true(v_age >= interval '0 seconds',
    'T4  the predicate reports the row''s age');
  perform pg_temp.assert_true(v_evid->>'burn_day' = to_char(public.burn_day(), 'YYYY-MM-DD'),
    'T4  the row is FRESH — created on the current burn day');
  v_msg := public.ai_tripwire_cron_tick();
  perform pg_temp.assert_true(v_msg is not null and v_msg like '%tripwire%',
    'T4  the tick returns the warning text while the row is fresh + unacknowledged');

  -- acknowledged → silent
  update public.integrity_flags set reviewed_at = now(), outcome = 'acknowledged by test'
   where id = v_flag;
  perform pg_temp.assert_true(public.ai_tripwire_cron_tick() is null,
    'T4  an acknowledged row goes silent (the ack is the operator''s "seen it")');

  -- stale (yesterday, unacknowledged) → silent — "while the day is still burning"
  update public.integrity_flags
     set created_at = (public.burn_day() - 1)::timestamp at time zone 'utc',
         reviewed_at = null
   where id = v_flag;
  perform pg_temp.assert_true(public.ai_tripwire_cron_tick() is null,
    'T4  a stale row (yesterday, unacknowledged) goes silent');

  -- absent → silent
  delete from public.integrity_flags where id = v_flag;
  perform pg_temp.assert_true(public.ai_tripwire_cron_tick() is null,
    'T4  no row → no warning (a healthy day is silent)');

  -- and a fresh row again → visible again (the path re-arms, not one-shot)
  insert into public.integrity_flags (user_id, signal, severity, evidence)
  values (null, 'ai_budget_drain_tripwire', 4,
          jsonb_build_object('burn_day', public.burn_day(), 'distinct_accounts', 6,
                             'spend_micros_today', 4550000, 'budget_micros', 6000000));
  select count(*) into v_n from public.ai_tripwire_unacknowledged();
  perform pg_temp.assert_true(v_n = 1 and public.ai_tripwire_cron_tick() is not null,
    'T4  a fresh unacknowledged row re-arms the warning (fault-test: this is the red/visible path)');
  delete from public.integrity_flags
   where signal = 'ai_budget_drain_tripwire' and user_id is null
     and created_at >= (select suite_start from pg_temp.scrum270_state);
end
$t4$;

-- ═══ T5a · A PARKED JOB IS OFF THE USER'S ALLOWANCE (AC5) ═══════════════════
do $t5a$
declare
  v_u8   uuid := '77777777-7777-7777-7777-777777770008';
  v_addr constant text := '192.0.2.10';     -- TEST-NET-1
  v_cap  uuid;
  v_r    jsonb;
  i      integer;
begin
  -- nine jobs that actually RAN …
  for i in 1..9 loop
    insert into public.captures (id, user_id, storage_path, status)
    values (gen_random_uuid(), v_u8, v_u8 || '/ran' || i || '.jpg', 'styled')
    returning id into v_cap;
    insert into public.cartoonize_jobs (capture_id, provider, style, status, cost_micros)
    values (v_cap, 'fal', 'D', 'styled', 91_000);
  end loop;
  -- … plus ONE parked job (queued, no cost) — modelled directly, the same shape
  -- the stop-rule leaves behind.
  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u8, v_u8 || '/parked.jpg', 'pending')
  returning id into v_cap;
  insert into public.cartoonize_jobs (capture_id, provider, style, status)
  values (v_cap, 'fal', 'D', 'queued');

  -- the tenth attempt: the parked job must NOT have burned it (if it had, the
  -- gate would raise 'allowance is complete' and this call would fail loudly)
  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u8, v_u8 || '/tenth.jpg', 'pending')
  returning id into v_cap;
  v_r := pg_temp.call_gate(v_u8, v_cap, v_addr);
  perform pg_temp.assert_true(v_r->>'status' = 'queued' and (v_r->>'refused') is null,
    'T5a  nine ran + one parked still leaves the tenth attempt (AC5)');
end
$t5a$;

-- ═══ T5b · A PARKED JOB RAISES NO INTEGRITY FLAG (AC5) ══════════════════════
do $t5b$
declare
  v_u8   uuid := '77777777-7777-7777-7777-777777770008';
  v_u9   uuid := '77777777-7777-7777-7777-777777770009';
  v_addr constant text := '198.51.100.9';   -- TEST-NET-2
  v_cap  uuid;
  v_r    jsonb;
  i      integer;
begin
  -- push the day's spend past the ceiling: six more ran jobs (546K) take the
  -- suite's total to 5.915M against the 6M headroom — 5.915M + 0.1M > 6M
  for i in 1..6 loop
    insert into public.captures (id, user_id, storage_path, status)
    values (gen_random_uuid(), v_u8, v_u8 || '/extra' || i || '.jpg', 'styled')
    returning id into v_cap;
    insert into public.cartoonize_jobs (capture_id, provider, style, status, cost_micros)
    values (v_cap, 'fal', 'D', 'styled', 91_000);
  end loop;

  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u9, v_u9 || '/parked.jpg', 'pending')
  returning id into v_cap;
  v_r := pg_temp.call_gate(v_u9, v_cap, v_addr);
  perform pg_temp.assert_true((v_r->>'budget_exhausted')::boolean = true and v_r->>'status' = 'queued',
    'T5b  with the budget exhausted the gate PARKS (queue, never fail)');
  perform pg_temp.assert_true(
    (select count(*) from public.cartoonize_jobs where capture_id = v_cap and status = 'queued') = 1,
    'T5b  the parked job row exists — the offering is not lost');
  perform pg_temp.assert_true(
    (select cost_micros from public.cartoonize_jobs where capture_id = v_cap) is null,
    'T5b  nothing was spent on the parked job');
  perform pg_temp.assert_true(
    not exists (select 1 from public.integrity_flags where user_id = v_u9),
    'T5b  the parked job raised NO integrity flag — an exhausted budget is a designed state (AC5)');
end
$t5b$;

-- ═══ T6 · FAIL-OPEN + SIGNATURE COMPATIBILITY ═══════════════════════════════
do $t6$
declare
  v_u7  uuid := '77777777-7777-7777-7777-777777770007';
  v_cap uuid;
  v_r   jsonb;
begin
  -- a 2-arg call — the deployed orchestrator's shape, and the local stack's
  -- (no Cloudflare ⇒ no cf-connecting-ip ⇒ null): the tripwire is SKIPPED
  -- (documented fail-open) and the request is processed.
  delete from public.rate_counters where user_id = v_u7;
  insert into public.captures (id, user_id, storage_path, status)
  values (gen_random_uuid(), v_u7, v_u7 || '/noaddr.jpg', 'pending')
  returning id into v_cap;
  v_r := public.request_cartoonize(v_u7, v_cap);
  perform pg_temp.assert_true(v_r->>'status' = 'queued' and (v_r->>'refused') is null,
    'T6  a null address skips the tripwire and the request is processed (fail-open)');
end
$t6$;

-- ═══ T7 · THE SCHEDULERS EXIST ═════════════════════════════════════════════
do $t7$
declare
  v_signal  integer;
  v_purge   integer;
begin
  select count(*) into v_signal from cron.job where jobname = 'ai-tripwire-signal';
  select count(*) into v_purge  from cron.job where jobname = 'purge-ai-abuse-buckets';
  perform pg_temp.assert_true(v_signal = 1,
    'T7  the hourly ai-tripwire-signal job is scheduled (AC1)');
  perform pg_temp.assert_true(v_purge = 1,
    'T7  the nightly purge-ai-abuse-buckets job is scheduled (2-day retention)');
end
$t7$;

-- ═══ TEARDOWN — the budget restore comes FIRST ══════════════════════════════
-- The budget is GLOBAL: a run that left it wrong would lock every user out (or
-- hand out headroom), so the restore of the CAPTURED value is unconditional and
-- comes before anything else. The rest of the fixtures cascade away with the
-- profiles. ⚠️ Under autocommit a mid-file failure skips this block — the
-- header documents that residual risk; the restore target is the value captured
-- at SETUP, never a hardcoded default.
create or replace function pg_temp.scrum270_teardown()
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_budget bigint;
begin
  select captured_budget into v_budget from pg_temp.scrum270_state;
  update public.app_config
     set value = to_jsonb(v_budget), updated_at = now()
   where key = 'daily_ai_budget_micros';

  delete from public.integrity_flags
   where signal = 'ai_budget_drain_tripwire' and user_id is null
     and created_at >= (select suite_start from pg_temp.scrum270_state);
  delete from public.ai_abuse_buckets
   where user_id in (select uid from pg_temp.scrum270_fixtures);
  delete from public.rate_counters
   where user_id in (select uid from pg_temp.scrum270_fixtures);
  delete from public.profiles
   where user_id in (select uid from pg_temp.scrum270_fixtures);   -- cascades captures → jobs
  delete from auth.users
   where id in (select uid from pg_temp.scrum270_fixtures);
end;
$$;

select pg_temp.scrum270_teardown();

-- …and PROVE the restore, because the alternative is an outage.
do $restored$
declare
  v_now bigint;
  v_want bigint;
begin
  select (value #>> '{}')::bigint into v_now from public.app_config
   where key = 'daily_ai_budget_micros';
  select captured_budget into v_want from pg_temp.scrum270_state;
  if v_now is distinct from v_want then
    raise exception '✗ FAIL: teardown left the global budget at % — restore it by hand to %', v_now, v_want;
  end if;
  if exists (select 1 from public.ai_abuse_buckets
              where user_id in (select uid from pg_temp.scrum270_fixtures)) then
    raise exception '✗ FAIL: bucket residue left behind';
  end if;
  raise notice 'teardown: the global budget is back at %, fixtures gone', v_now;
end
$restored$;
