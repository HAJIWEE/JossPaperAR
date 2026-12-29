-- ═══════════════════════════════════════════════════════════════════════════
--  CAPTURES · STORAGE PATH PIN — a client cannot point a capture row at
--  another user's raw photo, and the retention drain cannot delete it
--  SCRUM-300 follow-up · finding t_74de0b12 · 2026-12-29
--
--  `captures.storage_path` is the ONLY record of where a raw photo lives, and
--  `purge_raw_captures()` queues it for the service-role drain to delete. The
--  RLS boundary pins it to `<auth.uid()>/<capture id>.jpg` (the single key
--  `captureStoragePath()` derives), and the drain additionally refuses to
--  enqueue a path whose first segment is not the row's own `user_id`.
--
--  ⚠️ EVERY NEGATIVE HAS ITS POSITIVE. A pin that refused everything would
--  pass S2/S3 and break the app; S1 is the legitimate insert. A drain that
--  enqueued nothing would pass D1 and stop deleting photos; D2 is the control.
--
--  ── HOW TO RUN IT ──────────────────────────────────────────────────────────
--   npx supabase start
--   docker run --rm -i --network host postgres:17 \
--     psql "postgresql://postgres:***@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/captures_storage_path_pinned.sql
--  (or the whole suite: `bash supabase/checks/run-sql-tests.sh "<url>"`).
--
--  ⚠️ FAULT-TEST (red → green): drop the `storage_path = …` predicate from
--  `captures_insert_own` (or re-apply the 20261229120000 function body) and
--  S2 goes red; drop the `split_part(…)` predicate from the enqueue SELECT and
--  D1 goes red (the foreign path IS queued). Restore → green.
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

-- ═══ SETUP — victim A, attacker B; a capture id per case ═════════════════════
do $setup$
declare
  v_a    uuid := 'cafe0300-0000-4000-8000-0000000000aa';
  v_b    uuid := 'cafe0300-0000-4000-8000-0000000000bb';
  v_aobj uuid := 'cafe0300-0000-4000-8000-0000000000c1';  -- A's raw capture id (the victim object)
  v_s1   uuid := 'cafe0300-0000-4000-8000-000000000101';  -- S1 = S4's legitimate path
  v_d1   uuid := 'cafe0300-0000-4000-8000-000000000105';  -- D1 legacy mismatched row
  v_d2   uuid := 'cafe0300-0000-4000-8000-000000000106';  -- D2 matching-path row
begin
  -- pre-clean, so a re-run after a failing run is safe; the queue delete is
  -- scoped to these two fixture uids so other ledger rows survive
  delete from public.storage_purge_queue
   where object_path like v_a::text || '/%' or object_path like v_b::text || '/%';
  delete from public.cartoonize_jobs where capture_id in
    (v_s1, 'cafe0300-0000-4000-8000-000000000102', 'cafe0300-0000-4000-8000-000000000103',
     'cafe0300-0000-4000-8000-000000000104', v_d1, v_d2);
  delete from public.captures where user_id in (v_a, v_b);
  delete from public.profiles where user_id in (v_a, v_b);
  delete from auth.users    where id in (v_a, v_b);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pathpin-a@example.invalid', '', now(),
     '{"provider":"email","providers":["email"],"fixture":"residue-test"}', '{}', now(), now()),
    (v_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pathpin-b@example.invalid', '', now(),
     '{"provider":"email","providers":["email"],"fixture":"residue-test"}', '{}', now(), now());

  raise notice 'setup: victim A %s, attacker B %s, A''s object %s',
    left(v_a::text, 8), left(v_b::text, 8), left(v_aobj::text, 8);
end
$setup$;

-- ⚠️ session-scoped role + claims: the shared runner is autocommit, so `SET
-- LOCAL` would not survive the statement (AGENTS.md)
set role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cafe0300-0000-4000-8000-0000000000bb","role":"authenticated"}',
  false
);

-- ═══ S1 · POSITIVE — the legitimate key inserts ═════════════════════════════
do $s1$
declare
  v_ok boolean := false;
begin
  begin
    insert into public.captures (id, user_id, storage_path, status)
    values (
      'cafe0300-0000-4000-8000-000000000101',
      auth.uid(),
      auth.uid()::text || '/' || 'cafe0300-0000-4000-8000-000000000101'::text || '.jpg',
      'pending'
    );
    v_ok := true;
  exception when others then
    raise exception '✗ S1 a legitimate pinned capture was refused: %', sqlerrm;
  end;
  perform pg_temp.assert_true(v_ok, 'S1 a legitimate <uid>/<id>.jpg capture inserts');
end
$s1$;

-- ═══ S2 · NEGATIVE — another user's path is REFUSED (the measured defect) ════
do $s2$
declare
  v_refused boolean := false;
  v_state   text;
begin
  begin
    insert into public.captures (id, user_id, storage_path, status)
    values (
      'cafe0300-0000-4000-8000-000000000102',
      auth.uid(),
      'cafe0300-0000-4000-8000-0000000000aa/cafe0300-0000-4000-8000-0000000000c1.jpg',
      'pending'
    );
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'S2 a capture pointing at ANOTHER user''s object is REFUSED');
  perform pg_temp.assert_true(v_state = '42501',
    'S2 …with 42501 (got ' || coalesce(v_state,'null') || ')');
end
$s2$;

-- ═══ S3 · NEGATIVE — own prefix, wrong object name / wrong extension ════════
do $s3$
declare
  v_ref1 boolean := false;
  v_st1  text;
  v_ref2 boolean := false;
  v_st2  text;
begin
  begin
    -- own uid prefix, but a DIFFERENT capture id in the key
    insert into public.captures (id, user_id, storage_path, status)
    values (
      'cafe0300-0000-4000-8000-000000000103',
      auth.uid(),
      auth.uid()::text || '/' || 'cafe0300-0000-4000-8000-000000000101'::text || '.jpg',
      'pending'
    );
  exception when others then
    v_ref1 := true;
    get stacked diagnostics v_st1 = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_ref1, 'S3 a path naming a different capture id under own uid is REFUSED');
  perform pg_temp.assert_true(v_st1 = '42501',
    'S3 …with 42501 (got ' || coalesce(v_st1,'null') || ')');

  begin
    -- own uid + own id, wrong extension
    insert into public.captures (id, user_id, storage_path, status)
    values (
      'cafe0300-0000-4000-8000-000000000104',
      auth.uid(),
      auth.uid()::text || '/' || 'cafe0300-0000-4000-8000-000000000104'::text || '.png',
      'pending'
    );
  exception when others then
    v_ref2 := true;
    get stacked diagnostics v_st2 = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_ref2, 'S3 …and a non-.jpg extension is REFUSED');
  perform pg_temp.assert_true(v_st2 = '42501',
    'S3 …with 42501 (got ' || coalesce(v_st2,'null') || ')');
end
$s3$;

-- ═══ S4 · NEGATIVE — no storage_path at all is refused for a client ══════════
do $s4$
declare
  v_ref boolean := false;
  v_st  text;
begin
  begin
    insert into public.captures (id, user_id, storage_path, status)
    values (
      'cafe0300-0000-4000-8000-000000000107',
      auth.uid(),
      null,
      'pending'
    );
  exception when others then
    v_ref := true;
    get stacked diagnostics v_st = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_ref, 'S4 a NULL storage_path is REFUSED for authenticated');
  perform pg_temp.assert_true(v_st = '42501',
    'S4 …with 42501 (got ' || coalesce(v_st,'null') || ')');
end
$s4$;

reset role;

-- ═══ D1 / D2 — the drain: seed legacy rows as owner, run the purge ══════════
-- D1 is the legacy / out-of-band row the RLS pin cannot reach: it already
-- exists with a FOREIGN path. D2 is the matching-path control.
do $seed$
declare
  v_a  uuid := 'cafe0300-0000-4000-8000-0000000000aa';
  v_b  uuid := 'cafe0300-0000-4000-8000-0000000000bb';
  v_d1 uuid := 'cafe0300-0000-4000-8000-000000000105';
  v_d2 uuid := 'cafe0300-0000-4000-8000-000000000106';
begin
  delete from public.captures where id in (v_d1, v_d2);
  insert into public.captures (id, user_id, storage_path, status, created_at) values
    (v_d1, v_a, v_b::text || '/' || v_d1::text || '.jpg', 'pending', now() - interval '30 days'),
    (v_d2, v_a, v_a::text || '/' || v_d2::text || '.jpg', 'styled',  now() - interval '8 days');
end
$seed$;

do $purge$
declare
  v_removed integer;
begin
  v_removed := public.purge_raw_captures();
  perform pg_temp.assert_true(v_removed >= 2,
    'D purge_raw_captures cleared at least the two fixture rows (got ' || v_removed || ')');
end
$purge$;

-- ═══ D1 · NEGATIVE — the foreign path is NOT enqueued (its own column is nulled)
do $d1$
declare
  v_a  uuid := 'cafe0300-0000-4000-8000-0000000000aa';
  v_b  uuid := 'cafe0300-0000-4000-8000-0000000000bb';
  v_d1 uuid := 'cafe0300-0000-4000-8000-000000000105';
begin
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.storage_purge_queue
                where bucket = 'captures'$q$
                 || ' and object_path = ''' || v_b::text || '/' || v_d1::text || '.jpg''') = 0,
    'D1 a legacy row''s FOREIGN storage_path is never enqueued for deletion');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.captures
                where id = 'cafe0300-0000-4000-8000-000000000105'
                  and storage_path is null$q$) = 1,
    'D1 …and the row''s own storage_path is cleared');
end
$d1$;

-- ═══ D2 · POSITIVE CONTROL — a matching-path row IS enqueued and cleared ═════
do $d2$
declare
  v_a  uuid := 'cafe0300-0000-4000-8000-0000000000aa';
  v_d2 uuid := 'cafe0300-0000-4000-8000-000000000106';
begin
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.storage_purge_queue
                where bucket = 'captures'$q$
                 || ' and object_path = ''' || v_a::text || '/' || v_d2::text || '.jpg''') = 1,
    'D2 a matching-path capture IS enqueued (the drain still deletes real photos)');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.captures
                where id = 'cafe0300-0000-4000-8000-000000000106'
                  and storage_path is null$q$) = 1,
    'D2 …and its storage_path is cleared');
end
$d2$;

-- ═══ TEARDOWN — leave no fixture residue ════════════════════════════════════
do $teardown$
declare
  v_a uuid := 'cafe0300-0000-4000-8000-0000000000aa';
  v_b uuid := 'cafe0300-0000-4000-8000-0000000000bb';
begin
  delete from public.storage_purge_queue
   where object_path like v_a::text || '/%' or object_path like v_b::text || '/%';
  delete from public.cartoonize_jobs where capture_id in
    (select id from public.captures where user_id in (v_a, v_b));
  delete from public.captures where user_id in (v_a, v_b);
  delete from public.profiles where user_id in (v_a, v_b);
  delete from auth.users    where id in (v_a, v_b);
  perform set_config('request.jwt.claims', '{}', false);
  raise notice 'teardown: fixture users, captures and queue rows removed';
end
$teardown$;

\echo '────────────────────────────────────────────────────────────'
\echo 'all 14 captures storage-path pin assertions passed (S1-S4 · D1-D2 · purge)'
