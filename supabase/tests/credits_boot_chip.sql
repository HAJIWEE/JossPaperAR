-- ═══════════════════════════════════════════════════════════════════════════
-- THE CREDITS CHIP — its two gates, pinned (kanban t_6095c40f)
--
-- The chip renders at boot from ONE call (`home_summary()`) behind ONE gate
-- (`credits_visible()`), with the frontend contract: omitted/NULL ⇒ render
-- NOTHING, never render 0. This file pins both halves of that contract, and
-- the fail-closed posture of the gate.
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
-- The local Docker stack needs no account and no link, and applies the migrations
-- from the files:
--
--   npx supabase db reset        -- re-applies every migration file, fresh DB
--   docker exec -i supabase_db_JossPaperAR \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - \
--     < supabase/tests/credits_boot_chip.sql
--
-- ⚠️ The `postgresql://postgres:***@127.0.0.1:54322/postgres` URL that
-- tribute_wallet.sql (and AGENTS.md) documents NO LONGER AUTHENTICATES on this
-- stack version — the db container's superuser is `supabase_admin`, and host-network
-- password auth rejects both (measured 2026-12-25). The unix-socket `docker exec`
-- form above is what works; `supabase start` alone does NOT apply new migration
-- files to an existing volume — `db reset` does.
--
-- ⚠️ `--network host` is REQUIRED for any docker-run psql client pointed at the
-- local stack's loopback (AGENTS.md).
--
-- ── WHAT IT PROVES ─────────────────────────────────────────────────────────
--   K1  the seeded knob is the JSON boolean `true` and reads true through
--       the definer RPC (as `authenticated`)
--   K2  ⚠️ fail-closed: the knob row MISSING reads `false` — not an error
--   K3  ⚠️ fail-closed: a MALFORMED knob value ("yes") reads `false` — the
--       jsonb comparison has no exception path (a `::boolean` cast would RAISE)
--   H1  home_summary() returns exactly one row
--   H2  ⚠️⚠️ no credit ledger row ⇒ photo_credits IS NULL — never 0
--   H3  tribute_total / streak_days KEEP their coalesce-to-0 behaviour
--   H4  credit ledger rows ⇒ photo_credits = the wallet sum (250 + 50 = 300)
--   H5  the live body reads the `balances` view for BOTH currencies — asserted
--       against `pg_proc`, not a comment (the W4 rule of tribute_wallet.sql)
--   A1  anon still RAISES 42501 on home_summary() (the DROP+CREATE preserved it)
--   A2  anon cannot execute credits_visible() — the grant surface is unchanged
--
-- ⚠️ K2/K3 write `app_config` — the kill switch — so they run inside an
-- explicit transaction that is ROLLED BACK: the hosted knob is never actually
-- missing between statements, and if an assertion fails, ON_ERROR_STOP kills
-- psql and the open transaction rolls back with it (AGENTS.md: any script that
-- writes app_config must restore it — a rollback IS the restore).
--
-- ⚠️ The fixtures are inserted as the SUPERUSER (the ledger is append-only and no
-- client role may write it). The assertions run as `authenticated`, which is the
-- whole point: the RPC must answer the role the app actually is.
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

do $setup$
declare
  v_u1 uuid := 'cccc0002-0000-0000-0000-000000000002';
begin
  -- pre-clean, so a RE-RUN after a failed run is safe
  delete from public.ledger_events where user_id = v_u1;
  delete from public.profiles      where user_id = v_u1;
  delete from auth.users           where id = v_u1;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    v_u1::text || '@example.invalid', '', now(),
    '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now()
  );

  raise notice 'setup: one anonymous user (the profile bootstrap should fire)';
end
$setup$;

-- ── K1 · the seeded knob, read through the definer RPC ─────────────────────
do $k0$
declare
  v_val jsonb;
begin
  select value into v_val from public.app_config where key = 'credits_visible';
  perform pg_temp.assert_true(v_val = 'true'::jsonb,
    'K1a the seeded knob is the JSON boolean true');
end
$k0$;

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccc0002-0000-0000-0000-000000000002","role":"authenticated"}', false);

do $k1$
declare
  v_flag boolean;
begin
  select public.credits_visible() into v_flag;
  perform pg_temp.assert_true(v_flag = true,
    'K1b credits_visible() reads true through the definer RPC (as authenticated)');
end
$k1$;

reset role;

-- ── K2 · the knob row MISSING ⇒ false (fail-closed) ────────────────────────
-- ── K3 · a MALFORMED knob value  ⇒ false, never an exception ───────────────
-- ⚠️ One explicit transaction for both: every write here is ROLLED BACK, so
-- the knob is never actually absent from the committed database — and an
-- assertion failure aborts the whole run with the transaction rolled back.
-- ⚠️ app_config is RLS-on/no-policies, so EVERY write to it runs as the
-- SUPERUSER (before the role switch) — an `authenticated` INSERT is refused,
-- which is exactly the posture this pins. The claims GUC is set once with
-- is_local := true: it lives for the whole transaction and survives the role
-- switches (AGENTS.md: the is_local form works inside transaction blocks).
begin;

-- K2 · the knob row is deleted (superuser write), then read as authenticated
delete from public.app_config where key = 'credits_visible';

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccc0002-0000-0000-0000-000000000002","role":"authenticated"}', true);

do $k2$
declare
  v_flag boolean;
begin
  select public.credits_visible() into v_flag;
  perform pg_temp.assert_true(v_flag = false,
    'K2  ⚠️ knob row MISSING ⇒ credits_visible() = false — fail-closed, not an error');
end
$k2$;

reset role;

-- K3 · K2 deleted the row, so re-insert it (superuser write) with a value
-- that is NOT a boolean, then read as authenticated again
insert into public.app_config (key, value) values ('credits_visible', '"yes"'::jsonb)
on conflict (key) do update set value = excluded.value;

set role authenticated;

do $k3$
declare
  v_flag boolean;
begin
  select public.credits_visible() into v_flag;
  perform pg_temp.assert_true(v_flag = false,
    'K3  ⚠️ malformed knob ("yes") ⇒ false — the jsonb comparison has NO exception path');
end
$k3$;

reset role;
rollback;

-- ── H1 · H2 · H3 · the boot read, before any credit write ──────────────────
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccc0002-0000-0000-0000-000000000002","role":"authenticated"}', false);

do $h1$
declare
  v_n       integer;
  v_credits bigint;
  v_tribute bigint;
  v_streak  integer;
begin
  select count(*) into v_n from public.home_summary();
  perform pg_temp.assert_true(v_n = 1, 'H1  home_summary() returns exactly one row');

  select h.photo_credits, h.tribute_total, h.streak_days
    into v_credits, v_tribute, v_streak
    from public.home_summary() h;

  -- ⚠️⚠️ THE PIN. If anyone re-adds a coalesce here, this goes RED: the chip
  -- would render a stale "0" before the first write — the SCRUM-150 failure
  -- class, now structurally impossible for credits.
  perform pg_temp.assert_true(v_credits is null,
    'H2  ⚠️⚠️ no credit ledger row ⇒ photo_credits IS NULL — NOT 0 (render-nothing)');

  -- the two OLD columns keep their exact behaviour — tribute and streak are
  -- still coalesced to 0 ("earned nothing" is legitimate for them)
  perform pg_temp.assert_true(v_tribute = 0 and v_streak = 0,
    'H3  tribute_total / streak_days KEEP coalesce-to-0 — the old contract is intact');
end
$h1$;

reset role;

-- ── the fixture: credit ledger rows, as the SUPERUSER ──────────────────────
-- `refund` and `adjustment` are the types that may legitimately INCREASE
-- credits (src/domain/currency.ts); `award`/`purchase`/`accrual` may NEVER
-- mint them. `adjustment` requires a reason (ledger_adjustment_needs_reason).
do $fixture$
declare
  v_u1 uuid := 'cccc0002-0000-0000-0000-000000000002';
begin
  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, idempotency_key
  ) values (
    v_u1, 1, 'credit', 'refund', 250, 'capture', 'store', 'credits-chip-test-1'
  );

  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, reason, idempotency_key
  ) values (
    v_u1, 2, 'credit', 'adjustment', 50, 'manual', 'admin',
    'test credit for the chip pin', 'credits-chip-test-2'
  );

  raise notice 'fixture: credit wallet = 300 (refund 250 + adjustment 50)';
end
$fixture$;

-- ── H4 · the wallet, once the rows exist ───────────────────────────────────
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccc0002-0000-0000-0000-000000000002","role":"authenticated"}', false);

do $h4$
declare
  v_credits bigint;
begin
  select h.photo_credits into v_credits from public.home_summary() h;
  perform pg_temp.assert_true(v_credits = 300,
    'H4  ⚠️ credit ledger rows ⇒ photo_credits = 300 — the wallet, the same balances read');
end
$h4$;

reset role;

-- ── H5 · the live body reads the `balances` view — META, per the W4 rule ───
do $h5$
declare
  v_src text;
begin
  select p.prosrc into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'home_summary';

  perform pg_temp.assert_true(v_src is not null, 'H5  home_summary() exists');
  perform pg_temp.assert_true(v_src like '%currency = ''tribute''%'
                              and v_src like '%currency = ''credit''%',
    'H5  ⚠️ the body reads the `balances` view for BOTH currencies — one proven plumbing');
  perform pg_temp.assert_true(v_src not like '%from public.tributes%',
    'H5  …and NOT `tributes` — the record reading SCRUM-150 paid for');
end
$h5$;

-- ── A1 · anon still RAISES on home_summary() ───────────────────────────────
-- The DROP+CREATE must not have lost the "not signed in" guard: "you have
-- earned nothing" and "you are not signed in" must not render identically.
do $a1$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  begin
    perform * from public.home_summary();
    raise exception '✗ FAIL: A1  home_summary() did NOT raise without an identity';
  exception
    when insufficient_privilege then
      raise notice '  ✓ A1  home_summary() raises 42501 with no identity';
  end;
end
$a1$;

-- ── A2 · the gate is authenticated-only, like every RPC on the surface ─────
-- ⚠️ The REAL request path maps the JWT's role claim to the DATABASE role
-- (PostgREST runs the query as `anon`), so the grant surface is tested by
-- switching the ROLE, not just the claims — a claims-only switch would still
-- pass the EXECUTE check as `authenticated` and prove nothing.
set role anon;
do $a2$
begin
  begin
    perform public.credits_visible();
    raise exception '✗ FAIL: A2  credits_visible() did NOT refuse anon';
  exception
    when insufficient_privilege then
      raise notice '  ✓ A2  credits_visible() is authenticated-only — anon gets 42501';
  end;
end
$a2$;
reset role;

-- ── clean up, so the next test run's counts are not polluted ───────────────
reset role;
select set_config('request.jwt.claims', '', false);
do $teardown$
declare
  v_u1 uuid := 'cccc0002-0000-0000-0000-000000000002';
begin
  delete from public.ledger_events where user_id = v_u1;
  delete from public.profiles      where user_id = v_u1;
  delete from auth.users           where id = v_u1;
  raise notice 'teardown: fixtures removed';
end
$teardown$;