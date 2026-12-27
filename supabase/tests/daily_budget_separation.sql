-- ═══════════════════════════════════════════════════════════════════════════
-- SCRUM-244 · THE TWO DAILY BUDGETS DO NOT DRAIN EACH OTHER
-- (the 10-photo / 20-store separation had NO SQL assertion)
--
-- WHAT THIS PROVES. `submit_burn` enforces TWO independent per-USER daily
-- budgets. Doc 15 §5.2 (PM rule): *"Every quota and reward is per USER — the
-- existing caps (10 photo burns · 20 store burns / day) are shared across all
-- of the user's clans; no clan multiplies them."*
--
--   c_photo_day = 10   counted from burns WHERE capture_id IS NOT NULL
--   c_store_day = 20   counted from burns WHERE item_code  IS NOT NULL
--
-- The PHOTO cap was already proven in pr3_verification.sql (the 11th photo
-- burn). ⚠️ THE STORE HALF AND THE CROSS-KIND SEPARATION WERE PROVEN BY
-- NOTHING — follow-up-items.md: *"the 10-photo / 20-store budgets are enforced
-- and PROVEN BY NOTHING"*; `c_store_day` had 0 hits in supabase/tests/. This
-- suite closes that gap:
--
--   AC1   20 store burns pass; the 21st raises 'daily store allowance is complete'
--   AC2a  after exhausting the PHOTO budget (10 burns + refused 11th), a STORE
--         burn still passes — photo spend did not drain the store budget
--   AC2b  after exhausting the STORE budget (20 burns), a PHOTO burn still
--         passes — store spend did not drain the photo budget
--   ISO   one user's exhausted budget does not drain ANOTHER user's. Budgets are
--         per-USER (doc 15 §5.2), hence also CROSS-CLAN: v_u2 burns in a
--         different clan while v_u1's budget is exhausted.
--   AC4   rate_counters (the 6/min burst limiter) is reset between burn batches
--         so the per-minute rule cannot mask the daily quota gate.
--
-- ⚠️ THE BUDGETS ARE PER-USER, NOT PER-CLAN. There are no clan-scoped budget
-- counters; `quotas` is keyed (user_id, day) and the per-kind counts are derived
-- from `burns` (the authoritative record — the `quotas` table's single
-- `burns_used` column was never split per kind). A user in two clans shares ONE
-- photo/store budget. This suite therefore proves separation across KINDS
-- (photo vs store) and across USERS, which is what the enforced code actually
-- separates; "per clan" budgets do not exist to separate.
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
--   docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -f - < supabase/tests/daily_budget_separation.sql
-- (or `npm run check:db`, which runs every supabase/tests/*.sql against the
-- linked stack). It is RE-RUN SAFE: the teardown runs as a pre-clean, so a
-- failed run leaves nothing for the next one to trip over.
--
-- ⚠️ FAULT-TEST IT (the ticket's three mutations) — a harness that cannot fail
-- is not a check:
--   1. c_store_day 20 → 21            ⇒ AC1's "21st refused" goes RED.
--   2. store gate reads v_photo_used   ⇒ AC2a's "store still passes" goes RED.
--   3. delete the inventory seed       ⇒ the first store burn fails LOUDLY
--                                        ('offering … is not in the actor's
--                                        inventory'), not silently.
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

-- Runs p_sql and returns the error it raised; FAILS if it did not raise.
create or replace function pg_temp.expect_error(p_sql text, p_name text)
returns text language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return sqlstate || ' · ' || sqlerrm;
  end;
  raise exception '✗ FAIL: % — expected an error, but the statement succeeded', p_name;
end;
$$;

create or replace function pg_temp.count_where(p_sql text)
returns bigint language plpgsql as $$
declare v_n bigint;
begin
  execute p_sql into v_n;
  return v_n;
end;
$$;

-- ═══ TEARDOWN — the run leaves NO trace (and re-running stays safe) ════════
-- ⚠️ A SECURITY DEFINER helper, defined ABOVE the fixtures because the pre-clean
-- *calls* it (same trick + rationale as pr3_verification.sql).
-- ⚠️ ORDER MATTERS: clans FIRST. `clans.created_by` has NO on-delete cascade
-- (NO ACTION), so deleting a profile that created a clan is refused; clan_members
-- / burns / tributes / ancestors then cascade from the clan. Deleting the profile
-- cascades every other personal table (burns · inventory · captures ·
-- ledger_events · streaks · quotas · cell_burns · rate_counters …).
create or replace function pg_temp.scr244_teardown()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_u1 uuid := '55555555-5555-5555-5555-555555555555';
  v_u2 uuid := '66666666-6666-6666-6666-666666666666';
begin
  delete from public.clans             where created_by in (v_u1, v_u2);
  -- integrity_flags.user_id is ON DELETE SET NULL, so sweep by uid BEFORE the
  -- profile delete. (This suite mints NO flags — rate limit is reset between
  -- batches and every award is 0 — so there is no null-keyed residue to sweep.)
  delete from public.integrity_flags   where user_id in (v_u1, v_u2);
  delete from public.profiles          where user_id in (v_u1, v_u2);
  delete from auth.users               where id      in (v_u1, v_u2);
end;
$$;

-- ═══ PRE-CLEAN: undo any residue from a previous (possibly failed) run ═════
select pg_temp.scr244_teardown();

-- ═══ FIXTURES (as the database owner) ══════════════════════════════════════
-- Two anonymous users. The on_auth_user_created trigger bootstraps a profiles row
-- for each. ⚠️ The residue-test fixture marker rides in raw_app_meta_data (NOT
-- raw_user_meta_data — that column is client-writable and therefore forgeable;
-- app_metadata is admin-only). It sits additively beside `provider` and is inert
-- to the bootstrap trigger, which reads email only.
do $setup$
declare
  v_u1 uuid := '55555555-5555-5555-5555-555555555555';
  v_u2 uuid := '66666666-6666-6666-6666-666666666666';
begin
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'scr244-a@example.invalid', '', now(),
     '{"provider":"anonymous","providers":["anonymous"],"fixture":"scr244-daily-budget-separation"}',
     '{}', now(), now()),
    (v_u2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'scr244-b@example.invalid', '', now(),
     '{"provider":"anonymous","providers":["anonymous"],"fixture":"scr244-daily-budget-separation"}',
     '{}', now(), now());

  raise notice 'setup: two anonymous users (the profile bootstrap should fire)';
end
$setup$;

-- ═══ AS THE OWNER: the two budgets, their caps, and their separation ═══════
do $svc$
declare
  v_u1      uuid := '55555555-5555-5555-5555-555555555555';
  v_u2      uuid := '66666666-6666-6666-6666-666666666666';
  v_clan_a  uuid;
  v_clan_b  uuid;
  v_u1_cap  uuid;
  v_u2_cap  uuid;
  v_r       jsonb;
  v_err     text;
  i         integer;
begin
  -- ── fixtures: one clan per user, inventory, a styled capture each ─────────
  -- (code alphabet excludes 0/O/1/I/L; name length 2..20; both within CHECKs.)
  insert into public.clans (name, code, created_by)
  values ('SCRUM-244 Clan A', 'BUDGET24', v_u1) returning id into v_clan_a;
  insert into public.clans (name, code, created_by)
  values ('SCRUM-244 Clan B', 'BUDGET25', v_u2) returning id into v_clan_b;
  insert into public.clan_members (clan_id, user_id, role) values (v_clan_a, v_u1, 'head');
  insert into public.clan_members (clan_id, user_id, role) values (v_clan_b, v_u2, 'head');

  -- ⚠️ THE INVENTORY SEED IS LOAD-BEARING — fault-test #3 deletes it and the run
  -- must fail LOUDLY. A store throw grades MISS here (accuracy 500), and a miss
  -- RETURNS the offering (S9), so qty stays >= 1 across all 20 burns; the seed
  -- only has to satisfy the ownership check, not feed 20 consumptions.
  insert into public.inventory (user_id, item_code, qty, acquired_via)
  values (v_u1, 'joss_paper_stack', 5, 'grant');
  insert into public.inventory (user_id, item_code, qty, acquired_via)
  values (v_u2, 'joss_paper_stack', 5, 'grant');

  insert into public.captures (user_id, storage_path, status)
  values (v_u1, v_u1::text || '/scr244-cap-a.jpg', 'styled') returning id into v_u1_cap;
  insert into public.captures (user_id, storage_path, status)
  values (v_u2, v_u2::text || '/scr244-cap-b.jpg', 'styled') returning id into v_u2_cap;

  -- ═══ AC1 · THE 20/DAY STORE CAP (doc 10 §1) ══════════════════════════════
  -- ⚠️ AC4 — clear the per-MINUTE counters between batches. `rate_limit_allow`
  -- is a calendar-minute window (date_trunc('minute'), n <= 6); without the reset
  -- the 7th burn is refused as "shrine is busy" BEFORE the daily cap is reached —
  -- a second-order effect that would mask the quota gate (the same trap pr3's
  -- photo-cap section documents). Batches of <= 6, reset between.
  for i in 1..20 loop
    if i % 6 = 1 then
      delete from public.rate_counters where user_id = v_u1 and endpoint = 'submit_burn';
    end if;
    perform public.submit_burn(v_u1, jsonb_build_object(
              'item_code', 'joss_paper_stack', 'clan_id', v_clan_a, 'accuracy', 500),
            'scr244-u1-store-' || lpad(i::text, 3, '0'));
  end loop;
  perform pg_temp.assert_true(
    (select count(*) from public.burns where user_id = v_u1 and item_code is not null) = 20,
    'AC1  20 store burns were recorded — the store budget filled to exactly 20');

  -- the 21st store burn MUST be refused by the STORE gate
  delete from public.rate_counters where user_id = v_u1 and endpoint = 'submit_burn';
  v_err := pg_temp.expect_error(
    format('select public.submit_burn(%L::uuid, %L::jsonb, %L)', v_u1,
           jsonb_build_object('item_code', 'joss_paper_stack', 'clan_id', v_clan_a, 'accuracy', 500),
           'scr244-u1-store-021'),
    'the 21st store burn of the day');
  perform pg_temp.assert_true(v_err like '%daily store allowance is complete%',
    'AC1  the 21st store burn is REFUSED — the 20/day store cap holds (got ' || v_err || ')');

  -- ═══ AC2b · STORE EXHAUSTION DOES NOT DRAIN THE PHOTO BUDGET ═════════════
  -- v_u1's store budget is exhausted (20 burns). A PHOTO burn must still pass.
  delete from public.rate_counters where user_id = v_u1 and endpoint = 'submit_burn';
  v_r := public.submit_burn(v_u1, jsonb_build_object(
           'capture_id', v_u1_cap, 'clan_id', v_clan_a, 'accuracy', 500),
         'scr244-u1-photo-001');
  perform pg_temp.assert_true((v_r->>'band') = 'miss',
    'AC2b  after exhausting the STORE budget (20 burns), a PHOTO burn still SUCCEEDS');
  perform pg_temp.assert_true(
    (select count(*) from public.burns where user_id = v_u1 and capture_id is not null) = 1
    and
    (select count(*) from public.burns where user_id = v_u1 and item_code is not null) = 20,
    'AC2b  the two counters are INDEPENDENT — v_u1 holds 1 photo + 20 store burns');

  -- ═══ ISO · ONE USER'S SPEND DOES NOT DRAIN ANOTHER'S (per-USER, doc 15 §5.2) ═
  -- v_u1's store budget is exhausted. v_u2 — a DIFFERENT user in a DIFFERENT
  -- clan — must still have a full store budget. This is the cross-user /
  -- cross-clan guarantee the kanban handoff asked for; because budgets are
  -- per-USER, clan membership neither shares nor multiplies them.
  delete from public.rate_counters where user_id = v_u2 and endpoint = 'submit_burn';
  v_r := public.submit_burn(v_u2, jsonb_build_object(
           'item_code', 'joss_paper_stack', 'clan_id', v_clan_b, 'accuracy', 500),
         'scr244-u2-store-001');
  perform pg_temp.assert_true((v_r->>'band') = 'miss',
    'ISO  a store burn by v_u2 SUCCEEDS even though the store budget of v_u1 is '
      || 'exhausted — budgets are per-USER (and so cross-clan); one user spending '
      || 'never drains another');

  -- ═══ AC2a · PHOTO EXHAUSTION DOES NOT DRAIN THE STORE BUDGET ═════════════
  -- Precondition: fill v_u2's PHOTO budget to 10 and confirm it is exhausted, so
  -- the "store still passes" assertion below is meaningful (10 photo burns really
  -- do fill the photo budget — the cap is 10, not some larger number).
  for i in 1..10 loop
    insert into public.burns (user_id, clan_id, capture_id, band, accuracy, idempotency_key)
    values (v_u2, v_clan_b, v_u2_cap, 'miss', 1,
            'scr244-u2-photo-fill-' || lpad(i::text, 3, '0'));
  end loop;
  perform pg_temp.assert_true(
    (select count(*) from public.burns where user_id = v_u2 and capture_id is not null) = 10,
    'AC2a-pre  v_u2 now has 10 photo burns — the PHOTO budget is full');
  delete from public.rate_counters where user_id = v_u2 and endpoint = 'submit_burn';
  v_err := pg_temp.expect_error(
    format('select public.submit_burn(%L::uuid, %L::jsonb, %L)', v_u2,
           jsonb_build_object('capture_id', v_u2_cap, 'clan_id', v_clan_b, 'accuracy', 500),
           'scr244-u2-photo-011'),
    'the 11th photo burn of the day for v_u2');
  perform pg_temp.assert_true(v_err like '%daily photo allowance is complete%',
    'AC2a-pre  the photo budget IS exhausted — the 11th photo burn is refused (got '
      || v_err || ')');

  -- …and YET a STORE burn must still pass (photo spend did not drain store).
  delete from public.rate_counters where user_id = v_u2 and endpoint = 'submit_burn';
  v_r := public.submit_burn(v_u2, jsonb_build_object(
           'item_code', 'joss_paper_stack', 'clan_id', v_clan_b, 'accuracy', 500),
         'scr244-u2-store-002');
  perform pg_temp.assert_true((v_r->>'band') = 'miss',
    'AC2a  after exhausting the PHOTO budget (10 burns + refused 11th), a STORE '
      || 'burn still SUCCEEDS — photo spend did not drain the store budget');

  raise notice 'scr244: all daily-budget separation assertions passed';
end
$svc$;

-- ═══ TEARDOWN — the run leaves NO trace (and re-running stays safe) ════════
select pg_temp.scr244_teardown();