-- ═══════════════════════════════════════════════════════════════════════════
-- THE CREDITS CHIP — the `home_summary()` / `credits_visible()` gates and NULL ≠ 0, pinned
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
--   K1  the seeded knob is the JSON boolean `true` (jsonb_typeof, so a string
--       "true" cannot masquerade) and reads true through the definer RPC
--       (as `authenticated`)
--   K2  ⚠️ fail-closed: the knob row MISSING reads `false` — not an error
--   K3  ⚠️ fail-closed: a MALFORMED knob value ("yes") reads `false` — the
--       jsonb comparison has no exception path (a `::boolean` cast would RAISE)
--   K4  ⚠️ the OPERATOR's off-state — value = 'false'::jsonb — reads `false`:
--       the durable kill the migration comment tells an operator to produce
--       (set it false, do not delete it). The primary off-path must not rest
--       on the malformed-value case alone.
--   H1  home_summary() returns exactly one row
--   H2  ⚠️⚠️ no credit ledger row ⇒ photo_credits IS NULL — never 0
--   H3  tribute_total / streak_days KEEP their coalesce-to-0 behaviour
--   H4  credit ledger rows ⇒ photo_credits = the wallet sum (250 + 50 = 300)
--   H4b ⚠️ rows present summing to ZERO ⇒ photo_credits = 0 AND IS DISTINCT
--       FROM NULL — the other half of the NULL≠0 contract (the "provisioned,
--       exhausted → show top-up" state). A zero-amount row is NOT insertable
--       (amount <> 0 check), so the pair (+100 grant / −100 purchase) is the
--       only way to reach a present-but-zero wallet.
--   H4c mixed currencies: photo_credits is the CREDIT sum, never the tribute
--       sum — and a TRIBUTE-ONLY uid ⇒ photo_credits IS NULL while
--       tribute_total > 0. A currency-filter regression would 21000 (the
--       subselects sit in one SELECT list as expressions) or leak the wrong
--       number, not just mis-render the chip.
--   H6  ⚠️ CROSS-USER ISOLATION in ONE session: uid1 reads 300, uid2 reads 0 —
--       the definer function returns each caller ONLY its own balance. This is
--       the regression test for the ONLY guard there is: under SECURITY DEFINER
--       the `security_invoker` view's RLS evaluates as the definer OWNER (exempt
--       from its own policies), so isolation is the `b.user_id = auth.uid()`
--       predicate and nothing beneath it. Same connection for both reads, so a
--       cached v_uid would fail it.
--   H8  the SCRUM-154 streak_period_end column: NULL with no streaks row, and
--       the row's period_end verbatim with one
--   H5  the live body reads the `balances` view for BOTH currencies — asserted
--       against `pg_proc`, not a comment (the W4 rule of tribute_wallet.sql)
--   G1  ⚠️ the grant SURFACE off `proacl`, after the DROP+CREATE: anon = false,
--       authenticated = true for BOTH functions, and NO PUBLIC `=X` entry —
--       `has_function_privilege` takes a role name, not PUBLIC, so a reintroduced
--       `grant execute … to public` (the Postgres default a bare drop+create
--       leaves behind) is caught only by reading proacl directly.
--   H7  clients cannot self-provision: authenticated holds NO INSERT on
--       ledger_events — the NULL→0 transition is service-side only.
--   A1  claims-only anon (NO role switch — the DB role stays the superuser):
--       the BODY runs and raises 'not signed in' (42501). This pins the
--       v_uid-is-null guard; it is NOT EXECUTE refusal (see A1b). The message
--       text — not the SQLSTATE — is the discriminator.
--   A1b ⚠️ set role anon: EXECUTE is refused BEFORE the body runs — the error
--       message is `permission denied for function home_summary`, not
--       `not signed in`. Same SQLSTATE 42501, different cause; only this pair
--       proves both paths survived the DROP+CREATE.
--   A2  anon cannot execute credits_visible() — the grant surface is unchanged
--
-- ⚠️ K2/K3 write `app_config` — the kill switch — so they run inside an
-- explicit transaction that is ROLLED BACK: the hosted knob is never actually
-- missing between statements, and if an assertion fails, ON_ERROR_STOP kills
-- psql and the open transaction rolls back with it (AGENTS.md: any script that
-- writes app_config must restore it — a rollback IS the restore).
--
-- ⚠️ The fixtures are inserted as the SUPERUSER (the ledger is append-only and no
-- client role may write it), and TAGGED synthetic: actor = 'test:credits-boot-chip',
-- ref_type = 'test_fixture' — if a run dies between insert and teardown, the
-- residue in the append-only ledger is greppable as non-financial rather than
-- sitting there looking like a real money movement. The assertions run as
-- `authenticated`, which is the whole point: the RPC must answer the role the
-- app actually is.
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
  v_u2 uuid := 'cccc0003-0000-0000-0000-000000000003';
  v_u3 uuid := 'cccc0004-0000-0000-0000-000000000004';
begin
  -- pre-clean, so a RE-RUN after a failed run is safe
  delete from public.ledger_events where user_id in (v_u1, v_u2, v_u3);
  delete from public.profiles      where user_id in (v_u1, v_u2, v_u3);
  delete from auth.users           where id     in (v_u1, v_u2, v_u3);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    v_u1::text || '@example.invalid', '', now(),
    '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now()
  );
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    v_u2::text || '@example.invalid', '', now(),
    '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now()
  );
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u3, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    v_u3::text || '@example.invalid', '', now(),
    '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now()
  );

  raise notice 'setup: three anonymous users (the profile bootstrap should fire)';
end
$setup$;

-- ── K1 · the seeded knob, read through the definer RPC ─────────────────────
do $k0$
declare
  v_val   jsonb;
  v_type  text;
begin
  select value, jsonb_typeof(value) into v_val, v_type
    from public.app_config where key = 'credits_visible';
  perform pg_temp.assert_true(v_type = 'boolean',
    'K1a the seeded knob is a JSON boolean (jsonb_typeof — a string "true" cannot masquerade)');
  perform pg_temp.assert_true(v_val = 'true'::jsonb,
    'K1b the seeded knob reads the JSON boolean true');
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
    'K1c credits_visible() reads true through the definer RPC (as authenticated)');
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

-- K4 · the OPERATOR's off-state: the DURABLE kill is `value = 'false'::jsonb`
-- (the migration comment says set it false, do NOT delete it — a fresh apply
-- re-seeds true). K3 alone would not catch a later "simplification" to
-- `value is not null`; this pins the primary off-path itself. Still inside
-- the ROLLED-BACK transaction: the committed knob is untouched.
update public.app_config set value = 'false'::jsonb where key = 'credits_visible';

set role authenticated;

do $k4$
declare
  v_flag boolean;
begin
  select public.credits_visible() into v_flag;
  perform pg_temp.assert_true(v_flag = false,
    'K4  ⚠️ operator off-state (value = false::jsonb) ⇒ credits_visible() = false — the durable kill');
end
$k4$;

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

-- ── the fixture: credit + tribute ledger rows, as the SUPERUSER ────────────
-- `refund` and `adjustment` are the types that may legitimately INCREASE
-- credits (src/domain/currency.ts); `award`/`purchase`/`accrual` may NEVER
-- mint them. `adjustment` requires a reason (ledger_adjustment_needs_reason).
-- `amount <> 0` is a table check, so the zero-sum wallet (H4b) is a PAIR
-- (+100 grant / −100 purchase), never one zero row. `idempotency_key` is
-- GLOBALLY unique (not per-user), so every key below is distinct across uids.
-- ⚠️ TAGGED synthetic (actor/ref_type) so mid-run residue is greppable.
do $fixture$
declare
  v_u1 uuid := 'cccc0002-0000-0000-0000-000000000002';
  v_u2 uuid := 'cccc0003-0000-0000-0000-000000000003';
  v_u3 uuid := 'cccc0004-0000-0000-0000-000000000004';
begin
  -- u1: credit wallet = 300 (refund 250 + adjustment 50) — the H4 case
  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, idempotency_key
  ) values (
    v_u1, 1, 'credit', 'refund', 250, 'test_fixture', 'test:t_6095c40f',
    'credits-chip-test-u1-seq1'
  );
  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, reason, idempotency_key
  ) values (
    v_u1, 2, 'credit', 'adjustment', 50, 'test_fixture', 'test:t_6095c40f',
    'test credit for the chip pin', 'credits-chip-test-u1-seq2'
  );

  -- u2: credit rows summing to ZERO (the only insertable way to a present
  -- but exhausted wallet) + a TRIBUTE row, so the mixed-currency case proves
  -- photo_credits reads the CREDIT sum and never borrows the tribute sum
  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, idempotency_key
  ) values (
    v_u2, 1, 'credit', 'grant', 100, 'test_fixture', 'test:t_6095c40f',
    'credits-chip-test-u2-seq1'
  );
  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, idempotency_key
  ) values (
    v_u2, 2, 'credit', 'purchase', -100, 'test_fixture', 'test:t_6095c40f',
    'credits-chip-test-u2-seq2'
  );
  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, idempotency_key
  ) values (
    v_u2, 3, 'tribute', 'grant', 500, 'test_fixture', 'test:t_6095c40f',
    'credits-chip-test-u2-seq3'
  );

  -- u3: TRIBUTE-ONLY — photo_credits must be NULL even with a funded tribute
  -- wallet (H4c: the credit read never borrows another currency's sum)
  insert into public.ledger_events (
    user_id, seq, currency, type, amount, ref_type, actor, idempotency_key
  ) values (
    v_u3, 1, 'tribute', 'accrual', 777, 'test_fixture', 'test:t_6095c40f',
    'credits-chip-test-u3-seq1'
  );

  -- u1: a streaks row with a fixed server period_end (H8, SCRUM-154)
  insert into public.streaks (user_id, current_days, period_end)
  values (v_u1, 3, '2027-01-05 16:00:00+00');

  raise notice 'fixture: u1 credit=300 · u2 credit=0 tribute=500 · u3 tribute=777 only';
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

-- ── H6 · ⚠️ CROSS-USER ISOLATION — ONE session, two identities ─────────────
-- The definer function must answer EACH caller with ONLY its own balance.
-- Both reads run in the SAME connection (claims GUC re-set between them), so
-- a cached v_uid would return uid1's numbers for uid2 and go RED. This is the
-- regression test for the ONLY guard there is: RLS is bypassed under the
-- definer owner, so `b.user_id = auth.uid()` is the isolation — nothing
-- beneath it.
do $h6$
declare
  v_c1 bigint;
  v_c2 bigint;
begin
  -- uid1 (already the current claims): reads 300
  select h.photo_credits into v_c1 from public.home_summary() h;

  -- switch identity IN SESSION (is_local := false — persists for the session)
  perform set_config('request.jwt.claims',
    '{"sub":"cccc0003-0000-0000-0000-000000000003","role":"authenticated"}', false);
  select h.photo_credits into v_c2 from public.home_summary() h;

  perform pg_temp.assert_true(v_c1 = 300,
    'H6a ⚠️ uid1 reads ITS OWN balance (300) — not uid2''s');
  perform pg_temp.assert_true(v_c2 = 0 and v_c2 is distinct from null,
    'H6b ⚠️ uid2 (same session, new claims) reads ITS OWN wallet (0) — isolation holds');
end
$h6$;

-- ── H4b/H4c · the zero-sum wallet and the currency filter ──────────────────
-- uid2's claims are already set from H6; read once more explicitly.
do $h4b$
declare
  v_credits bigint;
  v_tribute bigint;
begin
  select h.photo_credits, h.tribute_total into v_credits, v_tribute
    from public.home_summary() h;
  perform pg_temp.assert_true(v_credits = 0 and v_credits is distinct from null,
    'H4b ⚠️ provisioned-and-exhausted ⇒ photo_credits = 0 AND IS DISTINCT FROM NULL — the top-up state');
  perform pg_temp.assert_true(v_tribute = 500 and v_credits is distinct from v_tribute,
    'H4c ⚠️ mixed currencies: photo_credits (0) is the CREDIT sum, never the tribute sum (500)');
end
$h4b$;

-- ── H4d · a TRIBUTE-ONLY uid ⇒ photo_credits IS NULL ───────────────────────
select set_config('request.jwt.claims',
  '{"sub":"cccc0004-0000-0000-0000-000000000004","role":"authenticated"}', false);

do $h4c$
declare
  v_credits bigint;
  v_tribute bigint;
begin
  select h.photo_credits, h.tribute_total into v_credits, v_tribute
    from public.home_summary() h;
  perform pg_temp.assert_true(v_credits is null and v_tribute = 777,
    'H4d ⚠️ tribute-ONLY uid ⇒ photo_credits IS NULL while tribute_total = 777 — no cross-currency leak');
end
$h4c$;

-- ── H8 · the SCRUM-154 streak_period_end column ────────────────────────────
-- u3 (the current claims) has no streaks row ⇒ NULL; u1 has a fixed
-- period_end ⇒ returned verbatim. Both reads run as `authenticated`.
do $h8$
declare
  v_end timestamptz;
begin
  select h.streak_period_end into v_end from public.home_summary() h;
  perform pg_temp.assert_true(v_end is null,
    'H8a  no streaks row ⇒ streak_period_end IS NULL');

  perform set_config('request.jwt.claims',
    '{"sub":"cccc0002-0000-0000-0000-000000000002","role":"authenticated"}', false);
  select h.streak_period_end into v_end from public.home_summary() h;
  perform pg_temp.assert_true(v_end = '2027-01-05 16:00:00+00'::timestamptz,
    'H8b  a streaks row ⇒ streak_period_end is that row''s period_end (the server instant)');
end
$h8$;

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

-- ── G1 · the grant SURFACE off proacl — AFTER the DROP+CREATE ──────────────
-- ⚠️ has_function_privilege takes a ROLE name, not PUBLIC — a reintroduced
-- `grant execute … to public` (exactly what a bare drop+create leaves, since
-- Postgres grants EXECUTE to PUBLIC by default) is invisible to role checks
-- and caught ONLY by reading proacl: PUBLIC appears as the empty grantee,
-- rendered `=X/…`. Both functions must show anon=false, authenticated=true,
-- and no PUBLIC entry.
do $g1$
declare
  v_n integer;
begin
  select count(*) into v_n from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('home_summary', 'credits_visible')
     and exists (select 1 from unnest(p.proacl) e where e::text like '=X/%');
  perform pg_temp.assert_true(v_n = 0,
    'G1a ⚠️ NO PUBLIC `=X` entry in proacl for either function — the drop+create restated the revokes');

  perform pg_temp.assert_true(
      has_function_privilege('anon', 'public.home_summary()', 'EXECUTE') = false
   and has_function_privilege('authenticated', 'public.home_summary()', 'EXECUTE') = true,
    'G1b ⚠️ home_summary(): anon = false, authenticated = true (off proacl, after the recreate)');
  perform pg_temp.assert_true(
      has_function_privilege('anon', 'public.credits_visible()', 'EXECUTE') = false
   and has_function_privilege('authenticated', 'public.credits_visible()', 'EXECUTE') = true,
    'G1c ⚠️ credits_visible(): anon = false, authenticated = true');
end
$g1$;

-- ── H7 · clients cannot self-provision ─────────────────────────────────────
-- The NULL→0 transition must stay service-side only: no table-level INSERT
-- for `authenticated` on the money ledger. (The currency literal inside the
-- definer bodies is the second half of this rule — see the migration comment.)
do $h7$
declare
  v_ok boolean;
begin
  v_ok := has_table_privilege('authenticated', 'public.ledger_events', 'INSERT');
  perform pg_temp.assert_true(v_ok = false,
    'H7  ⚠️ authenticated holds NO INSERT on ledger_events — the NULL→0 transition is service-side only');
end
$h7$;

-- ── A1 · claims-only anon: the BODY guard (NOT EXECUTE refusal) ────────────
-- ⚠️ No `set role anon` here — the DB role stays the superuser, so EXECUTE is
-- never refused and the function BODY runs; `auth.uid()` is null (claims carry
-- no sub) and the in-body guard raises 'not signed in'. This pins THAT guard:
-- "you have earned nothing" and "you are not signed in" must not render
-- identically. The message text — not the SQLSTATE — is what proves it:
-- A1b below covers the EXECUTE-refusal path, which shares SQLSTATE 42501.
do $a1$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  begin
    perform * from public.home_summary();
    raise exception '✗ FAIL: A1  home_summary() did NOT raise without an identity';
  exception
    when insufficient_privilege then
      -- ⚠️ discriminate by MESSAGE: the body guard says 'not signed in';
      -- an EXECUTE refusal would say 'permission denied for function ...'
      if sqlerrm = 'not signed in' then
        raise notice '  ✓ A1  claims-only anon: the BODY guard raises ''not signed in'' (42501)';
      else
        raise exception '✗ FAIL: A1  unexpected message — got %, expected the body guard ''not signed in''', sqlerrm;
      end if;
  end;
end
$a1$;

-- ── A1b · set role anon: EXECUTE refusal, BEFORE the body ──────────────────
-- The real request path maps the JWT's role claim to the DATABASE role
-- (PostgREST runs the query as `anon`), so the grant surface is tested by
-- switching the ROLE — and the discriminator is the MESSAGE: EXECUTE refusal
-- says `permission denied for function home_summary`, the body guard says
-- `not signed in`. Same SQLSTATE, different cause; only this pair proves both.
set role anon;
do $a1b$
begin
  begin
    perform * from public.home_summary();
    raise exception '✗ FAIL: A1b home_summary() did NOT refuse anon EXECUTE';
  exception
    when insufficient_privilege then
      if sqlerrm like 'permission denied for function home_summary%' then
        raise notice '  ✓ A1b ⚠️ set role anon: EXECUTE refused BEFORE the body — ''permission denied for function home_summary'' (42501)';
      else
        raise exception '✗ FAIL: A1b unexpected message — got %, expected ''permission denied for function home_summary''', sqlerrm;
      end if;
  end;
end
$a1b$;

-- ── A2 · the gate is authenticated-only, like every RPC on the surface ─────
do $a2$
begin
  begin
    perform public.credits_visible();
    raise exception '✗ FAIL: A2  credits_visible() did NOT refuse anon';
  exception
    when insufficient_privilege then
      if sqlerrm like 'permission denied for function credits_visible%' then
        raise notice '  ✓ A2  credits_visible() is authenticated-only — anon gets 42501 (EXECUTE refused)';
      else
        raise exception '✗ FAIL: A2  unexpected message — got %', sqlerrm;
      end if;
  end;
end
$a2$;
reset role;

-- ── clean up, so the next test run's counts are not polluted ───────────────
reset role;
select set_config('request.jwt.claims', '', false);
do $teardown$
declare
  v_left integer;
begin
  delete from public.ledger_events where user_id::text like 'cccc000%';
  delete from public.profiles      where user_id::text like 'cccc000%';
  delete from auth.users           where id::text      like 'cccc000%';

  -- ⚠️ ASSERT the cleanup, do not assume the cascade: zero rows must remain
  -- for the seeded uids in the append-only ledger.
  select count(*) into v_left from public.ledger_events
   where user_id in ('cccc0002-0000-0000-0000-000000000002',
                     'cccc0003-0000-0000-0000-000000000003',
                     'cccc0004-0000-0000-0000-000000000004');
  if v_left <> 0 then
    raise exception '✗ FAIL: teardown left % ledger rows behind', v_left;
  end if;
  raise notice 'teardown: fixtures removed — 0 ledger rows remain for the seeded uids';
end
$teardown$;
