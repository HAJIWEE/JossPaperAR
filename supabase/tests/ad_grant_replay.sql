-- ═══════════════════════════════════════════════════════════════════════════
-- AD GRANT REPLAY TEST (SCRUM-141 · rule ①: idempotent — must pay once)
--
--   docker exec -i supabase_db_<project> psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/ad_grant_replay.sql
--
-- This drives the REAL `submit_ad_grant` RPC against a real database, so the
-- document and this file are two statements of the same thing and a run fails
-- if they part.
--
-- Rules asserted:
--   ① **Idempotent** — replayed callback must not pay twice. The idempotency
--      key is the ad job id (one row, one payout).
--   ② Booked as ledger type `grant` (never `award`).
--   ③ **Post-ritual only** — not reachable from inside capture → burn → reward
--      flow. Requires a `ritual_id` for non-app-start grants.
--   ④ Honours free-photo cap (15/month) and B volume caps. Caps are derived
--      SERVER-SIDE from `ledger_events` (not client-supplied).
--   ⑤ Honours the ads kill switch (`app_config.ads_closed_at`) — refused with
--      P0001 while closed, zero ledger rows written, pays once reopened.
--
-- ⚠️ FAULT-TEST IT: change an expected credit and confirm the run goes RED.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function pg_temp.assert_true(p_ok boolean, p_name text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception '✗ FAIL: %', p_name; end if;
  raise notice '  ✓ %', p_name;
end;
$$;

do $t$
declare
  v_u       uuid := '00000000-0000-4000-8000-000000000901';
  v_clan    uuid;
  v_job     text := 'ad-job-001';
  v_key     text;
  v_burn    uuid;
  v_r       jsonb;
  v_ledger  record;
  v_count   bigint;
  v_refused boolean;
begin
  -- ── fixture ─────────────────────────────────────────────────────────────
  delete from public.ledger_events where user_id = v_u;
  delete from public.burns         where user_id = v_u;
  delete from public.captures      where user_id = v_u;
  delete from public.clan_members  where user_id = v_u;
  delete from public.clans         where created_by = v_u;
  delete from public.profiles      where user_id = v_u;
  delete from auth.users           where id = v_u;

  insert into auth.users (id) values (v_u);
  update public.profiles set display_label = 'ADGRANT' where user_id = v_u;
  insert into public.clans (name, code, created_by)
    values ('Ad Grant Test', 'ADGRANTX', v_u) returning id into v_clan;
  insert into public.clan_members (clan_id, user_id, role) values (v_clan, v_u, 'head');

  -- Simulate an authenticated session: auth.uid() reads request.jwt.claims.sub
  -- ⚠️ SESSION-scoped (false), not local (true) — the runner runs each statement
  --    in its own transaction, so `true` would NOT survive to the RPC call.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_u)::text, false);

  -- ── 1 · FIRST GRANT — pays +1 credit, booked as `grant` ─────────────────
  v_key := v_job;
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', v_job,
           'rewarded_at', now(),
           'app_start', true
         ), v_key);

  perform pg_temp.assert_true((v_r->>'credits')::int = 1,
    'rule ① · first grant pays +1 credit');
  perform pg_temp.assert_true((v_r->>'ledger_type') = 'grant',
    'rule ② · booked as `grant`, not `award`');
  perform pg_temp.assert_true((v_r->>'capped')::boolean = false,
    'rule ④ · not capped on first grant');
  perform pg_temp.assert_true((v_r->>'declined_reason') is null,
    'rule ④ · no decline reason on first grant');

  -- ── 2 · REPLAY — same idempotency key, must NOT pay twice ──────────────
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', v_job,
           'rewarded_at', now(),
           'app_start', true
         ), v_key);

  perform pg_temp.assert_true((v_r->>'credits')::int = 0,
    'rule ① · replayed callback pays 0 credits (idempotent)');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean = true,
    'rule ① · replay is REPORTED as idempotent_replay = true');

  -- ── 3 · LEDGER — exactly one `grant` row for this ad job ───────────────
  select count(*) into v_count from public.ledger_events
   where user_id = v_u and type = 'grant' and idempotency_key = v_key;

  perform pg_temp.assert_true(v_count = 1,
    'rule ① · exactly one ledger row for this ad job (got ' || v_count || ')');

  -- ── 4 · MONTHLY CAP — 15th grant is declined ───────────────────────────
  delete from public.ledger_events where user_id = v_u;
  delete from public.burns where user_id = v_u;

  -- Seed 15 grant rows directly (bypassing RPC) so B volume doesn't accumulate.
  -- This isolates the monthly-cap assertion from the B-cap logic.
  for i in 1..15 loop
    insert into public.ledger_events (user_id, seq, currency, type, amount, ref_type, actor, reason, idempotency_key)
      values (v_u, i, 'credit', 'grant', 1, 'ad_grant', 'ad_grant_service', 'seeded monthly grant ' || i, 'seeded-monthly-' || i);
  end loop;

  -- Create a burn row for the ritual reference.
  insert into public.burns (user_id, clan_id, item_code, band, accuracy, new_ground, idempotency_key)
    values (v_u, v_clan, 'joss_paper_stack', 'bullseye', 0, true, 'ritual-monthly-cap') returning id into v_burn;

  -- 16th grant via RPC should be declined due to monthly cap.
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', 'ad-job-monthly-cap',
           'rewarded_at', now(),
           'app_start', false,
           'ritual_id', v_burn
         ), 'ad-job-monthly-cap');

  perform pg_temp.assert_true((v_r->>'credits')::int = 0,
    'rule ④ · 16th grant is declined (monthly cap reached)');
  perform pg_temp.assert_true((v_r->>'declined_reason') = 'monthly_cap',
    'rule ④ · decline reason is `monthly_cap`');
  perform pg_temp.assert_true((v_r->>'capped')::boolean = true,
    'rule ④ · capped flag is true on monthly-cap decline');

  -- ── 5 · B CAP — app start: 2, post-ritual: 3 ───────────────────────────
  delete from public.ledger_events where user_id = v_u;

  -- App start: first 2 grants pay, 3rd is declined
  for i in 1..3 loop
    v_key := 'ad-job-appstart-' || i;
    v_r := public.submit_ad_grant(v_u, jsonb_build_object(
             'ad_job_id', v_key,
             'rewarded_at', now(),
             'app_start', true
           ), v_key);

    if i <= 2 then
      perform pg_temp.assert_true((v_r->>'credits')::int = 1,
        'rule ④ · app-start grant ' || i || ' pays +1');
    else
      perform pg_temp.assert_true((v_r->>'credits')::int = 0,
        'rule ④ · 3rd app-start grant is declined (b_cap reached)');
      perform pg_temp.assert_true((v_r->>'declined_reason') = 'b_cap',
        'rule ④ · decline reason is `b_cap`');
    end if;
  end loop;

  -- Post-ritual: first 3 grants pay, 4th is declined
  -- Create a burn row for the ritual reference.
  insert into public.burns (user_id, clan_id, item_code, band, accuracy, new_ground, idempotency_key)
    values (v_u, v_clan, 'joss_paper_stack', 'bullseye', 0, true, 'ritual-postritual') returning id into v_burn;

  for i in 1..4 loop
    v_r := public.submit_ad_grant(v_u, jsonb_build_object(
             'ad_job_id', 'ad-job-postritual-' || i,
             'rewarded_at', now(),
             'app_start', false,
             'ritual_id', v_burn
           ), 'ad-job-postritual-' || i);

    if i <= 3 then
      perform pg_temp.assert_true((v_r->>'credits')::int = 1,
        'rule ④ · post-ritual grant ' || i || ' pays +1');
    else
      perform pg_temp.assert_true((v_r->>'credits')::int = 0,
        'rule ④ · 4th post-ritual grant is declined (b_cap reached)');
      perform pg_temp.assert_true((v_r->>'declined_reason') = 'b_cap',
        'rule ④ · decline reason is `b_cap`');
    end if;
  end loop;

  -- ── 6 · RITUAL GUARD — unknown or malformed ritual_id is rejected ────────
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-bad-ritual',
              'rewarded_at', now(),
              'app_start', false,
              'ritual_id', 'not-a-uuid'
            ), 'ad-job-bad-ritual');
    perform pg_temp.assert_true(false,
      'rule ③ · malformed ritual_id is rejected');
  exception when sqlstate '42601' then
    perform pg_temp.assert_true(true,
      'rule ③ · malformed ritual_id is rejected (ritual_id not found)');
  end;

  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-unknown-ritual',
              'rewarded_at', now(),
              'app_start', false,
              'ritual_id', '00000000-0000-4000-8000-000000000999'
            ), 'ad-job-unknown-ritual');
    perform pg_temp.assert_true(false,
      'rule ③ · unknown ritual_id is rejected');
  exception when sqlstate '42601' then
    perform pg_temp.assert_true(true,
      'rule ③ · unknown ritual_id is rejected (ritual_id not found)');
  end;

  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-missing-ritual',
              'rewarded_at', now(),
              'app_start', false
            ), 'ad-job-missing-ritual');
    perform pg_temp.assert_true(false,
      'rule ③ · missing ritual_id is rejected');
  exception when sqlstate '42601' then
    perform pg_temp.assert_true(true,
      'rule ③ · missing ritual_id is rejected');
  end;

  -- ── 7 · ADS KILL SWITCH — closed rail refuses, writes nothing ────────────
  delete from public.ledger_events where user_id = v_u;

  insert into public.app_config (key, value)
    values ('ads_closed_at', to_jsonb(now()))
  on conflict (key) do update set value = excluded.value, updated_at = now();

  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-closed',
              'rewarded_at', now(),
              'app_start', true
            ), 'ad-job-closed');
  exception when sqlstate 'P0001' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ⑤ · closed ads rail refuses the grant (P0001)');

  select count(*) into v_count from public.ledger_events
   where user_id = v_u and type = 'grant' and idempotency_key = 'ad-job-closed';
  perform pg_temp.assert_true(v_count = 0,
    'rule ⑤ · closed ads rail writes no ledger row (got ' || v_count || ')');

  -- Reopen the rail (JSON null) — the same ad job now pays once.
  insert into public.app_config (key, value)
    values ('ads_closed_at', 'null'::jsonb)
  on conflict (key) do update set value = excluded.value, updated_at = now();

  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', 'ad-job-closed',
           'rewarded_at', now(),
           'app_start', true
         ), 'ad-job-closed');
  perform pg_temp.assert_true((v_r->>'credits')::int = 1,
    'rule ⑤ · reopened ads rail pays the grant');

  -- A replay of the recorded job on a closed rail still returns its receipt.
  insert into public.app_config (key, value)
    values ('ads_closed_at', to_jsonb(now()))
  on conflict (key) do update set value = excluded.value, updated_at = now();

  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', 'ad-job-closed',
           'rewarded_at', now(),
           'app_start', true
         ), 'ad-job-closed');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean = true
      and (v_r->>'credits')::int = 0,
    'rule ⑤ · a replay on a closed rail returns its recorded receipt (no P0001)');

  -- Malformed knob fails closed (rail_closed_at resolves to now()).
  update public.app_config
     set value = '"yes"'::jsonb, updated_at = now()
   where key = 'ads_closed_at';

  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-closed-malformed',
              'rewarded_at', now(),
              'app_start', true
            ), 'ad-job-closed-malformed');
  exception when sqlstate 'P0001' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ⑤ · malformed ads_closed_at fails closed (P0001)');

  -- Restore the seeded open state.
  insert into public.app_config (key, value)
    values ('ads_closed_at', 'null'::jsonb)
  on conflict (key) do update set value = excluded.value, updated_at = now();

  -- ── teardown ───────────────────────────────────────────────────────────
  delete from public.ledger_events where user_id = v_u;
  delete from public.burns         where user_id = v_u;
  delete from public.captures      where user_id = v_u;
  delete from public.clan_members  where user_id = v_u;
  delete from public.clans         where created_by = v_u;
  delete from public.profiles      where user_id = v_u;
  delete from auth.users           where id = v_u;

  raise notice '═══════════════════════════════════════════════════════════════════════════';
  raise notice 'AD GRANT REPLAY TEST — ALL RULES ASSERTED';
  raise notice '═══════════════════════════════════════════════════════════════════════════';
end;
$t$;