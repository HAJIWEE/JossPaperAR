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
--      key is the ad job id (one row, one payout). A key that is missing,
--      empty, outside 8..200 characters, or differs from `ad_job_id` is
--      refused (22023); a key owned by another account is refused (23505).
--   ② Booked as ledger type `grant` (never `award`).
--   ③ **Post-ritual only** — not reachable from inside capture → burn → reward
--      flow. Requires a `ritual_id` for non-app-start grants.
--   ④ Honours free-photo cap (15/month) and B volume caps. Caps are derived
--      SERVER-SIDE from `ledger_events` (not client-supplied). The B-cap
--      buckets are matched on the fixed reason label (`Rewarded ad grant —
--      app start` / `Rewarded ad grant — post-ritual`), never on the
--      caller-supplied key — section 9 proves a key containing `post-ritual`
--      (or `app start`) cannot move a grant between buckets. The B-cap
--      counters are a ROLLING 24-HOUR WINDOW (SCRUM-316, PM decision
--      2027-01-02 option B): grants created at least 24 h ago do not count —
--      section 10 proves both sides of the boundary.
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
  v_u2      uuid := '00000000-0000-4000-8000-000000000902';
  v_clan    uuid;
  v_job     text := 'ad-job-001';
  v_key     text;
  v_long    text;
  v_err     text;
  v_burn    uuid;
  v_r       jsonb;
  v_reason  text;
  v_ledger  record;
  v_count   bigint;
  v_refused boolean;
begin
  -- ── fixture ─────────────────────────────────────────────────────────────
  delete from public.integrity_flags where user_id in (v_u, v_u2);
  delete from public.ledger_events where user_id in (v_u, v_u2);
  delete from public.burns         where user_id in (v_u, v_u2);
  delete from public.captures      where user_id in (v_u, v_u2);
  delete from public.clan_members  where user_id in (v_u, v_u2);
  delete from public.clans         where created_by in (v_u, v_u2);
  delete from public.profiles      where user_id in (v_u, v_u2);
  delete from auth.users           where id in (v_u, v_u2);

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

  -- ── 8 · KEY HYGIENE — key validated 8..200 chars, = ad_job_id, one owner ──
  delete from public.ledger_events where user_id = v_u;

  -- NULL key → refused (22023).
  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-null-key',
              'app_start', true
            ), null);
  exception when sqlstate '22023' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ① · NULL idempotency key is refused (22023)');

  -- Empty key → refused (22023).
  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', '',
              'app_start', true
            ), '');
  exception when sqlstate '22023' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ① · empty idempotency key is refused (22023)');

  -- 7-character key → refused (22023).
  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job1',
              'app_start', true
            ), 'ad-job1');
  exception when sqlstate '22023' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ① · 7-character idempotency key is refused (22023)');

  -- 201-character key → refused (22023).
  v_long := repeat('a', 201);
  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', v_long,
              'app_start', true
            ), v_long);
  exception when sqlstate '22023' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ① · 201-character idempotency key is refused (22023)');

  -- Key differing from ad_job_id → refused (22023).
  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-key-check',
              'app_start', true
            ), 'ad-job-key-check-alt');
  exception when sqlstate '22023' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ① · idempotency key differing from ad_job_id is refused (22023)');

  select count(*) into v_count from public.ledger_events where user_id = v_u;
  perform pg_temp.assert_true(v_count = 0,
    'rule ① · refused key calls write no ledger row (got ' || v_count || ')');

  -- Pay one valid grant, then retry the SAME ad_job_id under a different key.
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', 'ad-job-key-check',
           'app_start', true
         ), 'ad-job-key-check');
  perform pg_temp.assert_true((v_r->>'credits')::int = 1,
    'rule ① · a valid key pays +1 (key hygiene fixture)');

  v_refused := false;
  begin
    perform public.submit_ad_grant(v_u, jsonb_build_object(
              'ad_job_id', 'ad-job-key-check',
              'app_start', true
            ), 'ad-job-key-check-alt');
  exception when sqlstate '22023' then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ① · same ad_job_id with a different key is refused (22023)');

  select count(*) into v_count from public.ledger_events
   where user_id = v_u and idempotency_key = 'ad-job-key-check';
  perform pg_temp.assert_true(v_count = 1,
    'rule ① · one ad job still has exactly one ledger row (got ' || v_count || ')');

  -- Cross-account reuse of the same key → refused (23505).
  insert into auth.users (id) values (v_u2);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_u2)::text, false);

  v_refused := false;
  v_err := null;
  begin
    perform public.submit_ad_grant(v_u2, jsonb_build_object(
              'ad_job_id', 'ad-job-key-check',
              'app_start', true
            ), 'ad-job-key-check');
  exception when sqlstate '23505' then
    v_refused := true;
    v_err := sqlerrm;
  end;
  perform pg_temp.assert_true(v_refused,
    'rule ① · another account cannot reuse the same idempotency key (23505)');
  perform pg_temp.assert_true(v_err = 'idempotency key already used by another account',
    'rule ① · cross-account refusal names the reuse (got ' || coalesce(v_err, '<none>') || ')');

  select count(*) into v_count from public.ledger_events where user_id = v_u2;
  perform pg_temp.assert_true(v_count = 0,
    'rule ① · cross-account reuse writes no ledger row (got ' || v_count || ')');

  -- Restore the original session claim.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_u)::text, false);

  -- ── 9 · B-CAP BUCKET INTEGRITY — caller text cannot move a grant ─────────
  delete from public.ledger_events where user_id = v_u;
  delete from public.burns where user_id = v_u;

  -- An app-start grant whose idempotency key contains "post-ritual".
  v_key := 'ad-job-x-post-ritual-x';
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', v_key,
           'rewarded_at', now(),
           'app_start', true
         ), v_key);
  perform pg_temp.assert_true((v_r->>'credits')::int = 1,
    'rule ④ · an app-start grant with a `post-ritual` key pays +1');

  select reason into v_reason from public.ledger_events
   where user_id = v_u and idempotency_key = v_key;
  perform pg_temp.assert_true(v_reason = 'Rewarded ad grant — app start',
    'rule ④ · the ledger reason is the fixed app-start label (got ' || coalesce(v_reason, '<none>') || ')');
  perform pg_temp.assert_true(position(v_key in coalesce(v_reason, '')) = 0,
    'rule ④ · the ledger reason does not embed the idempotency key');

  -- The app-start grant must not spend the post-ritual bucket: 3 post-ritual
  -- grants still pay, the 4th is declined.
  insert into public.burns (user_id, clan_id, item_code, band, accuracy, new_ground, idempotency_key)
    values (v_u, v_clan, 'joss_paper_stack', 'bullseye', 0, true, 'ritual-bucket-integrity') returning id into v_burn;

  for i in 1..4 loop
    v_key := 'ad-job-postritual-bucket-' || i;
    v_r := public.submit_ad_grant(v_u, jsonb_build_object(
             'ad_job_id', v_key,
             'rewarded_at', now(),
             'app_start', false,
             'ritual_id', v_burn
           ), v_key);
    if i <= 3 then
      perform pg_temp.assert_true((v_r->>'credits')::int = 1,
        'rule ④ · post-ritual grant ' || i || ' pays after a `post-ritual`-keyed app-start grant');
    else
      perform pg_temp.assert_true((v_r->>'credits')::int = 0
          and (v_r->>'declined_reason') = 'b_cap',
        'rule ④ · the 4th post-ritual grant is declined with `b_cap`');
    end if;
  end loop;

  -- The converse: a post-ritual grant whose key contains "app start".
  delete from public.ledger_events where user_id = v_u;

  v_key := 'ad-job-x-app start-x';
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', v_key,
           'rewarded_at', now(),
           'app_start', false,
           'ritual_id', v_burn
         ), v_key);
  perform pg_temp.assert_true((v_r->>'credits')::int = 1,
    'rule ④ · a post-ritual grant with an `app start` key pays +1');

  select reason into v_reason from public.ledger_events
   where user_id = v_u and idempotency_key = v_key;
  perform pg_temp.assert_true(v_reason = 'Rewarded ad grant — post-ritual',
    'rule ④ · the ledger reason is the fixed post-ritual label (got ' || coalesce(v_reason, '<none>') || ')');

  -- 2 app-start grants still pay, the 3rd is declined: the post-ritual grant
  -- did not spend the app-start bucket.
  for i in 1..3 loop
    v_key := 'ad-job-appstart-bucket-' || i;
    v_r := public.submit_ad_grant(v_u, jsonb_build_object(
             'ad_job_id', v_key,
             'rewarded_at', now(),
             'app_start', true
           ), v_key);
    if i <= 2 then
      perform pg_temp.assert_true((v_r->>'credits')::int = 1,
        'rule ④ · app-start grant ' || i || ' pays after an `app start`-keyed post-ritual grant');
    else
      perform pg_temp.assert_true((v_r->>'credits')::int = 0
          and (v_r->>'declined_reason') = 'b_cap',
        'rule ④ · the 3rd app-start grant is declined with `b_cap`');
    end if;
  end loop;

  -- ── 10 · B-CAP ROLLING 24-HOUR WINDOW (SCRUM-316) ───────────────────────
  delete from public.ledger_events where user_id = v_u;
  delete from public.burns where user_id = v_u;

  -- App-start bucket: a grant 23 h old still counts, one 25 h old does not.
  insert into public.ledger_events (user_id, seq, currency, type, amount, ref_type, actor, reason, idempotency_key, created_at)
    values
      (v_u, 1, 'credit', 'grant', 1, 'ad_grant', 'ad_grant_service', 'Rewarded ad grant — app start',
       'ad-job-window-old-25h', now() - interval '25 hours'),
      (v_u, 2, 'credit', 'grant', 1, 'ad_grant', 'ad_grant_service', 'Rewarded ad grant — app start',
       'ad-job-window-recent-23h', now() - interval '23 hours');

  -- One in-window app-start row exists -> the next grant is the 2nd and pays.
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', 'ad-job-window-appstart-1',
           'rewarded_at', now(),
           'app_start', true
         ), 'ad-job-window-appstart-1');
  perform pg_temp.assert_true((v_r->>'credits')::int = 1,
    'rule ④ · the 23 h-old grant counts and the 25 h-old grant does not (2nd in-window app-start grant pays)');

  -- Two in-window app-start rows now (23 h old + the paid grant) -> capped.
  v_r := public.submit_ad_grant(v_u, jsonb_build_object(
           'ad_job_id', 'ad-job-window-appstart-2',
           'rewarded_at', now(),
           'app_start', true
         ), 'ad-job-window-appstart-2');
  perform pg_temp.assert_true((v_r->>'credits')::int = 0
      and (v_r->>'declined_reason') = 'b_cap',
    'rule ④ · the 3rd app-start grant inside the 24 h window is declined with `b_cap`');

  -- Post-ritual bucket: three grants older than 24 h do not count at all.
  delete from public.ledger_events where user_id = v_u;
  insert into public.ledger_events (user_id, seq, currency, type, amount, ref_type, actor, reason, idempotency_key, created_at)
    values
      (v_u, 1, 'credit', 'grant', 1, 'ad_grant', 'ad_grant_service', 'Rewarded ad grant — post-ritual',
       'ad-job-window-post-old-1', now() - interval '25 hours'),
      (v_u, 2, 'credit', 'grant', 1, 'ad_grant', 'ad_grant_service', 'Rewarded ad grant — post-ritual',
       'ad-job-window-post-old-2', now() - interval '26 hours'),
      (v_u, 3, 'credit', 'grant', 1, 'ad_grant', 'ad_grant_service', 'Rewarded ad grant — post-ritual',
       'ad-job-window-post-old-3', now() - interval '27 hours');

  insert into public.burns (user_id, clan_id, item_code, band, accuracy, new_ground, idempotency_key)
    values (v_u, v_clan, 'joss_paper_stack', 'bullseye', 0, true, 'ritual-window') returning id into v_burn;

  for i in 1..4 loop
    v_key := 'ad-job-window-post-' || i;
    v_r := public.submit_ad_grant(v_u, jsonb_build_object(
             'ad_job_id', v_key,
             'rewarded_at', now(),
             'app_start', false,
             'ritual_id', v_burn
           ), v_key);
    if i <= 3 then
      perform pg_temp.assert_true((v_r->>'credits')::int = 1,
        'rule ④ · post-ritual grant ' || i || ' pays — grants older than 24 h do not count');
    else
      perform pg_temp.assert_true((v_r->>'credits')::int = 0
          and (v_r->>'declined_reason') = 'b_cap',
        'rule ④ · the 4th post-ritual grant in the 24 h window is declined with `b_cap`');
    end if;
  end loop;

  -- ── teardown ───────────────────────────────────────────────────────────
  delete from public.integrity_flags where user_id in (v_u, v_u2);
  delete from public.ledger_events where user_id in (v_u, v_u2);
  delete from public.burns         where user_id in (v_u, v_u2);
  delete from public.captures      where user_id in (v_u, v_u2);
  delete from public.clan_members  where user_id in (v_u, v_u2);
  delete from public.clans         where created_by in (v_u, v_u2);
  delete from public.profiles      where user_id in (v_u, v_u2);
  delete from auth.users           where id in (v_u, v_u2);

  raise notice '═══════════════════════════════════════════════════════════════════════════';
  raise notice 'AD GRANT REPLAY TEST — ALL RULES ASSERTED';
  raise notice '═══════════════════════════════════════════════════════════════════════════';
end;
$t$;