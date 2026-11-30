-- ═══════════════════════════════════════════════════════════════════════════
--  THE LEAGUE IS SCOPED TO THE CALLER'S OWN COHORT — ADR-007 review, SCRUM-247
--  Decision (owner, 2026-11-29): *"it should key in on the caller's own cohort"*
--
-- ── THE DEFECT ──────────────────────────────────────────────────────────────
-- Four league tables were readable by EVERY authenticated user:
--
--     using (true)   ← cohorts · cohort_members · league_weeks · weekly_rolls
--
-- The migration's own comment defended that as *"pseudonymous by construction"* —
-- true of NAMES, false of IDENTIFIERS. `cohort_members` carries **`user_id` beside
-- `display_label`**, so any signed-in user could map a pseudonym to a stable account
-- id, and then follow that account across cohorts and weeks. It also disclosed every
-- cohort's table to everyone, for no product reason: a player only ever sees their
-- own.
--
-- It was flagged on SCRUM-11 as needing an ADR-007 review and never decided. The
-- owner's answer above settles it.
--
-- ── WHY THE POLICY NEEDS A DEFINER HELPER ─────────────────────────────────
-- "the caller's cohorts" is itself a read of `cohort_members`. Putting that read
-- directly in the policy recurses infinitely (the policy would evaluate itself), so
-- the helper is SECURITY DEFINER — it runs as the owner, sees the table without RLS,
-- and returns ONLY the caller's own ids. It is not a leak: the one thing it can tell
-- you is which cohorts you are in.
--
-- ── ⚠️ `league_weeks` IS DELIBERATELY LEFT OPEN ───────────────────────────
-- It holds `{id, start_date, end_date, status, created_at}` — a CALENDAR, with no
-- personal data of any kind. Two reasons not to scope it:
--   1. it would buy nothing (no identifier, no label), and
--   2. ⚠️ it would make the board LIE. `get_league_board()` reads the active week
--      FIRST; if that row were invisible to an unplaced user, `v_week.id` would be
--      null and they would be told *"no league week is open yet"* instead of
--      *"not placed in a cohort this week"*. A privacy change must not produce a
--      false statement about the product — that trade is recorded, not hidden.
--
-- ── ⚠️ `weekly_rolls` IS WEEK-SCOPED, NOT COHORT-SCOPED, AND THAT IS A LIMIT ─
-- It has `week_id` and no `cohort_id`, so the tightest predicate available is "weeks
-- I am in". Its `promoted`/`demoted` arrays hold display LABELS from every cohort in
-- that week — so this closes cross-WEEK exposure but not cross-COHORT labels within
-- a week. Fixing that properly needs a schema change (a cohort_id on the roll row),
-- which is out of scope here; recorded on SCRUM-247.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── the caller's cohort ids (DEFINER: a policy cannot read its own table) ───
create or replace function public.my_cohort_ids()
returns setof uuid
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select cm.cohort_id
    from public.cohort_members cm
   where cm.user_id = auth.uid();
$$;

comment on function public.my_cohort_ids() is
  'The CALLER''s own cohort ids. SECURITY DEFINER because RLS policies on '
  'cohort_members cannot read cohort_members without recursing. Returns only the '
  'caller''s ids, so it discloses nothing else (SCRUM-247).';

-- ── the weeks those cohorts belong to ──────────────────────────────────────
create or replace function public.my_week_ids()
returns setof uuid
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select c.week_id
    from public.cohorts c
   where c.id in (select public.my_cohort_ids());
$$;

comment on function public.my_week_ids() is
  'The league weeks the CALLER has a cohort in. Used by the weekly_rolls policy '
  '(the roll row carries week_id and no cohort_id — see the migration note). SCRUM-247.';

-- ⚠️ The helper must be EXECUTABLE by the role the policy runs as, and by nobody
-- else. `anon` has no auth.uid() so it could only ever get an empty set.
revoke execute on function public.my_cohort_ids() from public, anon;
revoke execute on function public.my_week_ids()   from public, anon;
grant  execute on function public.my_cohort_ids() to authenticated;
grant  execute on function public.my_week_ids()   to authenticated;

-- ── the policies ───────────────────────────────────────────────────────────
drop policy if exists cohorts_read on public.cohorts;
create policy cohorts_read on public.cohorts
  for select to authenticated
  using (id in (select public.my_cohort_ids()));

drop policy if exists cohort_members_read on public.cohort_members;
create policy cohort_members_read on public.cohort_members
  for select to authenticated
  using (cohort_id in (select public.my_cohort_ids()));

drop policy if exists weekly_rolls_read on public.weekly_rolls;
create policy weekly_rolls_read on public.weekly_rolls
  for select to authenticated
  using (week_id in (select public.my_week_ids()));

-- ⚠️ `league_weeks_read` is NOT dropped. See the header: it is a calendar with no
-- personal data, and scoping it would make the board tell unplaced users that no week
-- is open. Deliberate, reasoned, and recorded.
comment on policy league_weeks_read on public.league_weeks is
  'Readable by all authenticated users ON PURPOSE: this row is a CALENDAR (dates + '
  'status) with no personal data, and get_league_board() needs it to distinguish "no '
  'week open" from "not placed this week". Scoping it would make that message false. '
  'SCRUM-247.';
