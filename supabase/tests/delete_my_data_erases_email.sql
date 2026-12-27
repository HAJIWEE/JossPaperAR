-- ═══════════════════════════════════════════════════════════════════════════
-- THE ONE-TAP DELETE MUST ERASE THE EMAIL — the `auth.users` row
-- (SCRUM-219 AC: *"after `delete_my_data()`, the `auth.users` row and its email
-- are gone … asserted by a test — not by eye"*)
--
-- SCRUM-268 adds D8–D11: the user's Storage objects (captures/<uid>/ and
-- styled/<uid>/) are ENQUEUED into storage_purge_queue before the cascade, and
-- the receipt reports storage_queued in place of storage_note.
--
-- SCRUM-227 reconciliation (t_136fa5e5) adds D12–D13: delete_my_data() counts
-- and verifies couplet_inscriptions explicitly instead of relying on the FK
-- cascade alone.
--
-- ⚠️⚠️ THE DEFECT THIS PINS. `delete_my_data()` erased the ledger, the tablets,
-- the photos, the profile — and left the `auth.users` row, which is where the
-- EMAIL lives. Its own receipt said so:
--
--     'auth_user_retained', true,
--     'auth_user_note', 'the auth.users row is not removed by SQL — that needs
--                        the Admin API'
--
-- ⚠️ That is the worst shape a privacy defect can take: the erase LOOKS
-- complete, and the one field it leaves behind is the only field that
-- identifies a PERSON rather than a device (doc 13 §4).
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
-- The local Docker stack needs no account and no link:
--
--   npx supabase start
--   docker run --rm -i --network host postgres:17 \
--     psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/delete_my_data_erases_email.sql
--
-- ⚠️ `--network host` is REQUIRED against the local stack: `run-sql-tests.sh`
-- calls `docker run` WITHOUT it, so every file reports "Connection refused"
-- against a perfectly healthy stack (AGENTS.md).
--
-- ── WHAT IT PROVES ──────────────────────────────────────────────────────────
--   D1  the `auth.users` row is GONE after the delete
--   D2  ⚠️ the EMAIL is gone — searched by value, not by id, because "the row
--       went" and "the address went" are the claim and its consequence
--   D3  exactly ONE auth row was deleted (`counts.auth_users = 1`) — a delete
--       that matched 0 rows is the silent failure this whole change risks
--   D4  the receipt no longer claims `auth_user_retained: true`
--   D5  the receipt's own success condition survived: `verified_zero_rows`
--       and `rows_left_behind = 0` — ⚠️ the new probe is COUNTED in `v_left`,
--       or "zero rows left" would be a claim about every table EXCEPT the one
--       holding the email
--   D6  the rest of the erase still happened (profile · tributes · inventory ·
--       ledger) — this fix must not trade one half for the other
--   D7  ⚠️ THE SOURCE GATE: the live body still contains the `delete from
--       auth.users`. Asserted against `pg_proc`, so quietly removing the line
--       turns this RED rather than passing on an old receipt
--   D8  the captures/<uid>/ object is in storage_purge_queue after the delete
--   D9  the styled/<uid>/ object is in storage_purge_queue after the delete
--   D10 the receipt reports `storage_queued = 2` — one object per bucket
--   D11 ⚠️ THE SOURCE GATE (SCRUM-268): the live body enqueues into
--       storage_purge_queue and no longer emits storage_note
--   D12 the receipt COUNTS the explicit couplet_inscriptions delete — the
--       cascade alone would report no count at all
--   D13 ⚠️ THE SOURCE GATE (SCRUM-227 reconciliation): the live body deletes
--       couplet_inscriptions AND enumerates it in the zero-row VERIFY array
--
-- ⚠️ FAULT-TESTED: comment out the `delete from auth.users` line in the
-- migration, re-apply, and D1/D2/D3/D7 go red. A test that cannot fail is not
-- a test — and every one of these passes on the OLD function for D4–D6, which
-- is why D1–D3 exist. Comment out EITHER enqueue statement in
-- 20261227120000_delete_my_data_storage_enqueue.sql and its bucket's D8/D9
-- (and D10's count) go red. Faults measured 2026-12-27 (F1–F3): removing the
-- couplet_inscriptions delete block turns D12 red; removing ONLY the
-- VERIFY-array entry turns D13 red with D12 still green — the cascade erases
-- the row either way, so the source gate is the only witness of that half;
-- commenting the delete out turns D12 red only, because prosrc retains
-- commented text and D13's LIKE still matches.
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

-- The receipt has to survive between blocks (each DO has its own scope) and it
-- is produced while the connection is `authenticated`.
-- ⚠️ A `pg_temp` table grants NOTHING to PUBLIC, so the grant is not optional.
create table pg_temp.fx (k text primary key, v jsonb);
grant select, insert, update, delete on pg_temp.fx to authenticated;

-- `storage.objects` carries the `protect_objects_delete` trigger: direct deletes
-- are refused unless this session GUC is 'true'. Opened here for the fixture
-- pre-clean and the teardown at the foot of this file; closed again there.
select set_config('storage.allow_delete_query', 'true', false);

-- ═══ SETUP — a real user with an EMAIL and something worth erasing ═════════
do $setup$
declare
  v_u uuid := 'dddd0219-0000-4000-8000-000000000001';
begin
  -- pre-clean, so a RE-RUN after a failed attempt is safe
  delete from public.couplet_inscriptions where user_id = v_u;
  delete from public.ledger_events where user_id = v_u;
  delete from public.tributes      where user_id = v_u;
  delete from public.inventory     where user_id = v_u;
  delete from public.rate_counters where user_id = v_u;
  delete from public.clans         where created_by = v_u;
  delete from public.profiles      where user_id = v_u;
  delete from auth.users           where id = v_u;
  -- SCRUM-268: scoped to the fixture uid, so other suites' queue rows survive
  delete from public.storage_purge_queue where object_path like v_u::text || '/%';
  delete from storage.objects where bucket_id in ('captures', 'styled')
    and name like v_u::text || '/%';

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'scrum219@example.invalid', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );

  -- ⚠️ the address must be ON the row before the delete, or D2 is vacuous
  if not exists (select 1 from auth.users where id = v_u and email = 'scrum219@example.invalid') then
    raise exception '✗ setup: the fixture user has no email, so the erase cannot be proven';
  end if;

  -- ⚠️ THE FIXTURE IS DELIBERATELY THIN. `tributes` needs a `burn_id` AND a
  -- `clan_id`, and `ledger_events` needs `seq · currency · type · actor` — so
  -- seeding them would drag in a burn, a clan and an append-only ledger row, all
  -- of which belong to OTHER files' fixtures. ⚠️ `profiles` is the personal row
  -- that is guaranteed to exist here, because `handle_new_user` writes it from
  -- the `auth.users` insert above — so it is the honest witness that the
  -- ordinary half of the erase ran, not a rigged one.
  if not exists (select 1 from public.profiles where user_id = v_u) then
    raise exception '✗ setup: the profile bootstrap did not fire, so D6 would be vacuous';
  end if;

  -- SCRUM-268 fixture: one object per bucket under the uid prefix — the two
  -- prefixes the receipt names. The delete must enqueue both.
  insert into storage.objects (id, bucket_id, name)
    values (gen_random_uuid(), 'captures', v_u::text || '/cap1.jpg');
  insert into storage.objects (id, bucket_id, name)
    values (gen_random_uuid(), 'styled', v_u::text || '/sprite1.webp');

  -- SCRUM-227 reconciliation fixture: the user's trio-text row. The receipt
  -- must COUNT the explicit delete (D12) — the cascade alone reports nothing.
  insert into public.couplet_inscriptions (user_id, crown_text, left_text, right_text)
  values (v_u, '福', '天增岁月人增寿', '春满乾坤福满门');

  raise notice 'setup: one user WITH an email, the profile the trigger bootstrapped, one storage object per bucket, and one inscription row';
end
$setup$;

-- ═══ THE DELETE, RUN AS THE ROLE THE APP ACTUALLY IS ═══════════════════════
-- ⚠️ `set role` at TOP LEVEL, not inside a DO block, and `set_config(..., false)`
-- is SESSION-scoped: under `run-sql-tests.sh` psql runs each statement in its own
-- transaction, so `SET LOCAL` would not survive to the next statement (AGENTS.md).
set role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"dddd0219-0000-4000-8000-000000000001","role":"authenticated"}',
  false
);

-- ⚠️ ONE statement, therefore ONE transaction: the receipt is captured even
-- though the function deletes the very row the session belongs to.
insert into pg_temp.fx (k, v)
select 'receipt', public.delete_my_data();

reset role;

-- ═══ ASSERTIONS ════════════════════════════════════════════════════════════
do $assert$
declare
  v_u uuid := 'dddd0219-0000-4000-8000-000000000001';
  r   jsonb;
  v_n integer;
begin
  select v into r from pg_temp.fx where k = 'receipt';
  if r is null then
    raise exception '✗ FAIL: the RPC returned no receipt';
  end if;

  select count(*) into v_n from auth.users where id = v_u;
  perform pg_temp.assert_true(v_n = 0, 'D1  the auth.users row is GONE');

  -- ⚠️ searched by VALUE. "The row went" and "the address went" are the claim
  -- and its consequence, and only this one is what ADR-007 §9 promises.
  select count(*) into v_n from auth.users where email = 'scrum219@example.invalid';
  perform pg_temp.assert_true(v_n = 0, 'D2  ⚠️ the EMAIL is gone — searched by value, not by id');

  -- ⚠️ THE CANARY. If `postgres` ever loses BYPASSRLS (or a policy is added to
  -- `auth.users`), the delete matches 0 rows and says nothing — this is the
  -- assertion that catches a fix which silently stopped working.
  perform pg_temp.assert_true(
    (r->'counts'->>'auth_users')::int = 1,
    'D3  exactly ONE auth row was deleted — a 0-row match is the silent failure');

  perform pg_temp.assert_true(
    (r->>'auth_user_retained')::boolean = false,
    'D4  the receipt no longer claims auth_user_retained: true');

  perform pg_temp.assert_true(
    (r->>'verified_zero_rows')::boolean = true and (r->>'rows_left_behind')::int = 0,
    'D5  the receipt''s own success condition survived — and COUNTS the new probe');

  select count(*) into v_n from public.profiles where user_id = v_u;
  perform pg_temp.assert_true(v_n = 0, 'D6  the ordinary half still ran — the profile is gone');

  -- ⚠️ This is what proves the ORDER: the auth delete is last, so the profile
  -- count it reports is the row the delete actually removed, not a cascade.
  perform pg_temp.assert_true(
    (r->'counts'->>'profiles')::int = 1,
    'D6b …and its count was REPORTED as 1, so the auth delete ran after the counts');

  -- ⚠️ THE SOURCE GATE: asserted against `pg_proc`, so deleting the line from
  -- the migration turns this RED instead of the suite passing on a stale receipt.
  perform pg_temp.assert_true(
    exists (
      select 1 from pg_proc
       where proname = 'delete_my_data'
         and prosrc like '%delete from auth.users%'
    ),
    'D7  ⚠️ SOURCE GATE: the live body still deletes auth.users');

  -- ── SCRUM-268: the storage objects are QUEUED, not orphaned ──────────────
  perform pg_temp.assert_true(
    exists (
      select 1 from public.storage_purge_queue
       where bucket = 'captures'
         and object_path = 'dddd0219-0000-4000-8000-000000000001/cap1.jpg'
    ),
    'D8  the captures/<uid>/ object is in storage_purge_queue after the delete');

  perform pg_temp.assert_true(
    exists (
      select 1 from public.storage_purge_queue
       where bucket = 'styled'
         and object_path = 'dddd0219-0000-4000-8000-000000000001/sprite1.webp'
    ),
    'D9  the styled/<uid>/ object is in storage_purge_queue after the delete');

  perform pg_temp.assert_true(
    (r->>'storage_queued')::int = 2,
    'D10 the receipt reports storage_queued = 2 — one object per bucket');

  -- ⚠️ SOURCE GATE (SCRUM-268), same shape as D7: reverting the enqueue — or
  -- putting storage_note back — turns this RED.
  perform pg_temp.assert_true(
    exists (
      select 1 from pg_proc
       where proname = 'delete_my_data'
         and prosrc like '%storage_purge_queue%'
         and prosrc not like '%storage_note%'
    ),
    'D11 ⚠️ SOURCE GATE: the live body enqueues into storage_purge_queue and no longer emits storage_note');

  -- ── SCRUM-227 reconciliation: the trio-text row is COUNTED, not just cascaded ──
  perform pg_temp.assert_true(
    (r->'counts'->>'couplet_inscriptions')::int = 1,
    'D12 the receipt counts the explicit couplet_inscriptions delete — the cascade alone reports nothing');

  -- ⚠️ SOURCE GATE (SCRUM-227 reconciliation), same shape as D7/D11: reverting
  -- either addition — the delete line or the VERIFY-array entry — turns this RED.
  perform pg_temp.assert_true(
    exists (
      select 1 from pg_proc
       where proname = 'delete_my_data'
         and prosrc like '%delete from public.couplet_inscriptions%'
         and prosrc like '%''clan_members'', ''couplet_inscriptions''%'
    ),
    'D13 ⚠️ SOURCE GATE: the live body deletes couplet_inscriptions and enumerates it in the VERIFY array');

  raise notice '✓ all 14 assertions passed — SCRUM-219 + SCRUM-268 + SCRUM-227 reconciliation AC met';
end
$assert$;

-- tidy, so a re-run starts from a known state (the user row is already gone)
delete from storage.objects
 where bucket_id in ('captures', 'styled')
   and name like 'dddd0219-0000-4000-8000-000000000001/%';
delete from public.storage_purge_queue
 where object_path like 'dddd0219-0000-4000-8000-000000000001/%';
select set_config('storage.allow_delete_query', 'false', false);
drop table if exists pg_temp.fx;
