-- ═══════════════════════════════════════════════════════════════════════════
--  THE LEAGUE IS COHORT-SCOPED — SCRUM-247 · decision 2026-11-29
--
--  "it should key in on the caller's own cohort"
--
-- Before: four league tables were readable by EVERY authenticated user, and
-- `cohort_members` carries `user_id` beside `display_label` — so any player could map
-- a pseudonym to a stable account id and follow it across cohorts and weeks.
--
-- ⚠️ AND ONE THING MUST NOT BE OVER-FIXED: `league_weeks` stays readable by all. It is
-- a CALENDAR (dates + status) with no personal data, and `get_league_board()` reads the
-- active week FIRST — scoping it would make an unplaced user be told "no league week is
-- open yet" instead of "not placed in a cohort this week". A privacy fix must not make
-- the product lie. L5/L7 pin that.
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
--   npx supabase start
--   docker run --rm -i --network host postgres:17 \
--     psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/league_cohort_scope.sql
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

do $setup$
declare
  v_a    uuid := 'cccc0247-0000-4000-8000-00000000000a';  -- cohort 101
  v_b    uuid := 'cccc0247-0000-4000-8000-00000000000b';  -- cohort 102
  v_c    uuid := 'cccc0247-0000-4000-8000-00000000000c';  -- PLACED NOWHERE
  v_week uuid := 'cccc0247-0000-4000-8000-0000000000e1';
  v_c1   uuid := 'cccc0247-0000-4000-8000-0000000001c1';
  v_c2   uuid := 'cccc0247-0000-4000-8000-0000000001c2';
  u      uuid;
begin
  delete from public.weekly_rolls   where week_id = v_week;
  delete from public.cohort_members where cohort_id in (v_c1, v_c2);
  delete from public.cohorts        where id in (v_c1, v_c2);
  delete from public.league_weeks   where id = v_week;
  foreach u in array array[v_a, v_b, v_c] loop
    delete from public.profiles where user_id = u;
    delete from auth.users      where id = u;
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) values (
      u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      u::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now()
    );
  end loop;

  insert into public.league_weeks (id, start_date, end_date, status)
  values (v_week, current_date - 2, current_date + 5, 'active');

  insert into public.cohorts (id, week_id, tier, cohort_no) values
    (v_c1, v_week, 1, 101),
    (v_c2, v_week, 1, 102);

  insert into public.cohort_members (cohort_id, user_id, display_label, weekly_points) values
    (v_c1, v_a, 'Amber-' || left(v_a::text, 4), 500),
    (v_c2, v_b, 'Blue-'  || left(v_b::text, 4), 900);

  insert into public.weekly_rolls (week_id, cohorts_ranked, members_ranked, promoted, demoted)
  values (v_week, 2, 2, array['Blue-cccc'], array['Amber-cccc']);

  raise notice 'setup: A in cohort 101 · B in cohort 102 · C placed nowhere · one active week';
end
$setup$;

set role authenticated;

-- ═══ AS A (cohort 101) ════════════════════════════════════════════════════
select set_config('request.jwt.claims',
  '{"sub":"cccc0247-0000-4000-8000-00000000000a","role":"authenticated"}', false);

do $as_a$
declare
  v_board jsonb;
begin
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohorts$q$) = 1,
    'L1 A sees exactly ONE cohort — its own');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohorts where cohort_no = 102$q$) = 0,
    'L1 …and NOT the other cohort (101 vs 102)');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohort_members$q$) = 1,
    'L2 A sees ONE member row — its own, not the cohort''s neighbours');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohort_members where user_id <> auth.uid()$q$) = 0,
    'L2 ⚠️ …so no OTHER user_id is readable beside a display_label — the mapping is closed');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.league_weeks$q$) = 1,
    'L3 the CALENDAR row is still visible (no personal data — see the header)');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.weekly_rolls$q$) = 1,
    'L4 A reads the roll for its OWN week');

  v_board := public.get_league_board();
  perform pg_temp.assert_true(
    v_board ? 'week_start' and v_board ? 'cohort_id' and v_board ? 'tier'
      and v_board ? 'rows' and v_board ? 'members' and v_board ? 'my_rank'
      and v_board ? 'note',
    'L6 get_league_board still returns the full key set for a PLACED user');
  perform pg_temp.assert_true((v_board->>'cohort_no')::int = 101,
    'L6 …and it is A''s own cohort (got ' || coalesce(v_board->>'cohort_no','null') || ')');
end
$as_a$;

-- ═══ AS B (cohort 102) — symmetric ════════════════════════════════════════
select set_config('request.jwt.claims',
  '{"sub":"cccc0247-0000-4000-8000-00000000000b","role":"authenticated"}', false);

do $as_b$
begin
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohorts where cohort_no = 102$q$) = 1,
    'L1b B sees its own cohort 102');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohorts where cohort_no = 101$q$) = 0,
    'L1b …and NOT 101');
end
$as_b$;

-- ═══ AS C (placed nowhere) — THE OVER-FIX GUARD ═══════════════════════════
select set_config('request.jwt.claims',
  '{"sub":"cccc0247-0000-4000-8000-00000000000c","role":"authenticated"}', false);

do $as_c$
declare
  v_board jsonb;
  v_note  text;
begin
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohorts$q$) = 0,
    'L5 an UNPLACED user sees no cohorts');
  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.cohort_members$q$) = 0,
    'L5 …and no member rows');

  perform pg_temp.assert_true(
    pg_temp.n($q$select count(*) from public.league_weeks$q$) = 1,
    'L7 ⚠️ …but STILL sees the week — the calendar must not be scoped away');

  v_board := public.get_league_board();
  v_note  := coalesce(v_board->>'note', '');
  perform pg_temp.assert_true(
    v_board ? 'week_start' and v_board ? 'cohort_id' and v_board ? 'tier'
      and v_board ? 'rows' and v_board ? 'members' and v_board ? 'my_rank'
      and v_board ? 'note',
    'L7 the board still returns the full key set for an UNPLACED user');
  perform pg_temp.assert_true(
    v_note like '%not placed%',
    'L7 ⚠️ …and says "not placed", NOT "no league week is open yet" (got: ' || v_note || ')');
end
$as_c$;
reset role;



-- ═══ TEARDOWN ══════════════════════════════════════════════════════════════
-- ⚠️ REQUIRED, not tidy-mindedness. `league_bootstrap.sql` opens with the assertion
-- *"no ACTIVE league week exists — a leftover would hide the fix"*, and this test
-- creates one. Leaving it behind broke that file on the next run (measured). A test
-- that leaves global state is the order-dependence this project already has a rule
-- against.
do $teardown$
declare
  v_week uuid := 'cccc0247-0000-4000-8000-0000000000e1';
  v_c1   uuid := 'cccc0247-0000-4000-8000-0000000001c1';
  v_c2   uuid := 'cccc0247-0000-4000-8000-0000000001c2';
begin
  delete from public.weekly_rolls   where week_id = v_week;
  delete from public.cohort_members where cohort_id in (v_c1, v_c2);
  delete from public.cohorts        where id in (v_c1, v_c2);
  delete from public.league_weeks   where id = v_week;
  raise notice 'teardown: the active week and both cohorts are gone';
end
$teardown$;

reset role;

\echo '────────────────────────────────────────────────────────────'
\echo 'all league cohort-scope checks passed'

