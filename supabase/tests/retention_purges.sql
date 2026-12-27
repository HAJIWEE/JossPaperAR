-- ═══════════════════════════════════════════════════════════════════════════
--  RETENTION PURGES — the windows the PRIVACY POLICY publishes
--  SCRUM-250 · review 2026-11-29
--
-- `public/privacy.html` tells every user: photo auto-deleted after 7 days,
-- location history 90 days, device records 90 days, fraud signals up to 12 months.
-- Before this migration **no purge function existed at all** — the policy described
-- behaviour the code did not have.
--
-- ⚠️ EVERY WINDOW IS TESTED BOTH WAYS. "The old row went" alone would pass for a
-- function that deletes everything, and "the new row stayed" alone would pass for a
-- function that does nothing. A retention rule is the PAIR.
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
--   npx supabase start
--   docker run --rm -i --network host postgres:17 \
--     psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/retention_purges.sql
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

create or replace function pg_temp.n(p_sql text)
returns bigint language plpgsql as $$
declare v bigint;
begin
  execute p_sql into v;
  return v;
end;
$$;

-- ═══ SETUP — one user, and for each window an EXPIRED row beside a FRESH one ═══
do $setup$
declare
  v_u    uuid := 'ffff0250-0000-4000-8000-000000000001';
  v_old  uuid := 'ffff0250-0000-4000-8000-0000000000a1';  -- terminal 8 days ago
  v_new  uuid := 'ffff0250-0000-4000-8000-0000000000a2';  -- terminal 1 day ago
  v_pend uuid := 'ffff0250-0000-4000-8000-0000000000a3';  -- never terminal
begin
  -- pre-clean, so a re-run after a failure is safe
  delete from public.storage_purge_queue;
  delete from public.cartoonize_jobs where capture_id in (v_old, v_new, v_pend);
  delete from public.captures        where user_id = v_u;
  delete from public.rate_counters   where user_id = v_u;
  delete from public.cell_burns      where user_id = v_u;
  delete from public.devices         where user_id = v_u;
  delete from public.integrity_flags where user_id = v_u;
  delete from public.profiles        where user_id = v_u;
  delete from auth.users             where id = v_u;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'retention@example.invalid', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );

  -- 1 · rate_counters — 25 hours old vs now
  insert into public.rate_counters (user_id, endpoint, window_start, n) values
    (v_u, 'probe_old', now() - interval '25 hours', 1),
    (v_u, 'probe_new', now(), 1);

  -- 2 · cell_burns — 91 days old vs today
  insert into public.cell_burns (user_id, cell_id, day, burn_count) values
    (v_u, 'oldcell', (current_date - 91), 1),
    (v_u, 'newcell', current_date, 1);

  -- 3 · devices — last seen 91 days ago vs now
  insert into public.devices (device_id, user_id, platform, last_seen_at) values
    ('ffff0250-0000-4000-8000-0000000000d1', v_u, 'android', now() - interval '91 days'),
    ('ffff0250-0000-4000-8000-0000000000d2', v_u, 'android', now());

  -- 4 · integrity_flags — 13 months old vs now
  insert into public.integrity_flags (user_id, signal, severity, created_at) values
    (v_u, 'probe_old', 1, now() - interval '13 months'),
    (v_u, 'probe_new', 1, now());

  -- 5 · captures — three: terminal long ago, terminal yesterday, never terminal
  insert into public.captures (id, user_id, storage_path, status, created_at) values
    (v_old,  v_u, v_u::text || '/' || v_old::text  || '.jpg', 'styled',  now() - interval '8 days'),
    (v_new,  v_u, v_u::text || '/' || v_new::text  || '.jpg', 'styled',  now() - interval '1 day'),
    (v_pend, v_u, v_u::text || '/' || v_pend::text || '.jpg', 'pending', now() - interval '30 days');

  insert into public.cartoonize_jobs (capture_id, provider, status, updated_at) values
    (v_old, 'fal', 'styled', now() - interval '8 days'),
    (v_new, 'fal', 'styled', now() - interval '1 day');

  -- 6 · ai_abuse_buckets — 2-day retention: 2 days old vs yesterday vs today
  insert into public.ai_abuse_buckets (client_address, user_id, burn_day) values
    ('192.0.2.1', v_u, current_date - 2),
    ('192.0.2.2', v_u, current_date - 1),
    ('192.0.2.3', v_u, current_date);

  raise notice 'setup: 5 windows + 3 captures (8-day terminal, 1-day terminal, 30-day pending) + ai_abuse_buckets (2-day retention)';
end
$setup$;

-- ═══ R1 · rate_counters — 24 h ════════════════════════════════════════════
do $r1$
declare v_removed integer;
begin
  v_removed := public.purge_rate_counters();
  perform pg_temp.assert_true(v_removed >= 1, 'R1 purge_rate_counters removed the expired counter');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.rate_counters where user_id='ffff0250-0000-4000-8000-000000000001' and endpoint='probe_old'$q$) = 0,
    'R1 …the 25-hour-old row is GONE');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.rate_counters where user_id='ffff0250-0000-4000-8000-000000000001' and endpoint='probe_new'$q$) = 1,
    'R1 …and the fresh row is KEPT');
end
$r1$;

-- ═══ R2 · cell_burns — 90 days ════════════════════════════════════════════
do $r2$
declare v_removed integer;
begin
  v_removed := public.purge_cell_burns();
  perform pg_temp.assert_true(v_removed >= 1, 'R2 purge_cell_burns removed the expired cell history');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cell_burns where user_id='ffff0250-0000-4000-8000-000000000001' and cell_id='oldcell'$q$) = 0,
    'R2 …the 91-day-old cell row is GONE');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cell_burns where user_id='ffff0250-0000-4000-8000-000000000001' and cell_id='newcell'$q$) = 1,
    'R2 …and today''s cell row is KEPT');
end
$r2$;

-- ═══ R3 · devices — 90 days idle ══════════════════════════════════════════
do $r3$
declare v_removed integer;
begin
  v_removed := public.purge_devices();
  perform pg_temp.assert_true(v_removed >= 1, 'R3 purge_devices removed the idle device');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.devices where device_id='ffff0250-0000-4000-8000-0000000000d1'$q$) = 0,
    'R3 …the 91-day-idle device is GONE');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.devices where device_id='ffff0250-0000-4000-8000-0000000000d2'$q$) = 1,
    'R3 …and the active device is KEPT');
end
$r3$;

-- ═══ R4 · integrity_flags — 12 months ═════════════════════════════════════
do $r4$
declare v_removed integer;
begin
  v_removed := public.purge_integrity_flags();
  perform pg_temp.assert_true(v_removed >= 1, 'R4 purge_integrity_flags removed the 13-month-old flag');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.integrity_flags where user_id='ffff0250-0000-4000-8000-000000000001' and signal='probe_old'$q$) = 0,
    'R4 …the 13-month-old flag is GONE');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.integrity_flags where user_id='ffff0250-0000-4000-8000-000000000001' and signal='probe_new'$q$) = 1,
    'R4 …and today''s flag is KEPT');
end
$r4$;

-- ═══ R5–R8 · raw captures — 7 days after TERMINAL ═════════════════════════
do $r5$
declare v_removed integer;
begin
  v_removed := public.purge_raw_captures();

  perform pg_temp.assert_true(v_removed = 1,
    'R5 purge_raw_captures removed EXACTLY the one eligible capture (got ' || v_removed || ')');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.captures where storage_path is null and id='ffff0250-0000-4000-8000-0000000000a1'$q$) = 1,
    'R6 …the 8-day-terminal capture''s storage_path is CLEARED');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.storage_purge_queue where object_path like '%ffff0250-0000-4000-8000-0000000000a1%'$q$) = 1,
    'R7 ⚠️ …and its PATH was ENQUEUED FIRST — the only record that survives the clear');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.captures where storage_path is not null and id='ffff0250-0000-4000-8000-0000000000a2'$q$) = 1,
    'R8 …the 1-day-terminal capture is KEPT (still inside the retry window)');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.captures where storage_path is not null and id='ffff0250-0000-4000-8000-0000000000a3'$q$) = 1,
    'R8 …and the 30-day PENDING capture is KEPT — `pending` is not terminal');
end
$r5$;

-- ═══ R9 · a client cannot call a purge ════════════════════════════════════
-- ⚠️ The revokes are the whole reason these are safe to exist. A purge deletes rows
-- and clears paths; if a client could call one it could destroy its own evidence.
set role authenticated;
do $r9$
declare v_refused boolean := false; v_state text;
begin
  begin
    perform public.purge_raw_captures();
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'R9 a client CANNOT call purge_raw_captures');
  perform pg_temp.assert_true(v_state = '42501', 'R9 …with 42501 (got ' || coalesce(v_state,'null') || ')');
end
$r9$;
reset role;

-- ═══ R10 · ai_abuse_buckets — 2 days ══════════════════════════════════════
do $r10$
declare v_removed integer;
begin
  v_removed := public.purge_ai_abuse_buckets();
  perform pg_temp.assert_true(v_removed >= 1, 'R10 purge_ai_abuse_buckets removed the expired bucket');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.ai_abuse_buckets where client_address='192.0.2.1' and user_id='ffff0250-0000-4000-8000-000000000001'$q$) = 0,
    'R10 …the 2-day-old row is GONE');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.ai_abuse_buckets where client_address='192.0.2.2' and user_id='ffff0250-0000-4000-8000-000000000001'$q$) = 1,
    'R10 …yesterday''s row is KEPT');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.ai_abuse_buckets where client_address='192.0.2.3' and user_id='ffff0250-0000-4000-8000-000000000001'$q$) = 1,
    'R10 …and today''s row is KEPT');
end
$r10$;

-- ═══ R11 · a client cannot call purge_ai_abuse_buckets ════════════════════
set role authenticated;
do $r11$
declare v_refused boolean := false; v_state text;
begin
  begin
    perform public.purge_ai_abuse_buckets();
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'R11 a client CANNOT call purge_ai_abuse_buckets');
  perform pg_temp.assert_true(v_state = '42501', 'R11 …with 42501 (got ' || coalesce(v_state,'null') || ')');
end
$r11$;
reset role;

\echo '────────────────────────────────────────────────────────────'
\echo 'all retention-purge checks passed'

