-- ═══════════════════════════════════════════════════════════════════════════
--  CONSENT IS SERVER-WRITTEN — SCRUM-251 · review 2026-11-29
--
-- The table existed, `delete_my_data` counted it, and **nothing ever wrote to it**,
-- while doc 13 §5 claimed *"withdrawal is as auditable as granting"*.
--
-- ⚠️ THE CORE ASSERTION IS AN ABSENCE: `consent_insert_own` let any client POST
-- `granted: true` for a notice it never showed. A self-signed consent row is not
-- evidence — GDPR Art. 7(1) puts the burden of proving consent on the controller,
-- which is exactly the party whose assertion is in question.
--
-- ── RUNNER HYGIENE ──────────────────────────────────────────────────────────
--   · app_config knobs are snapshotted at setup and restored at teardown
--     (upsert — a row deleted mid-suite is re-inserted)
--   · the fixture user and its consent rows are deleted at teardown
--   · a residue self-gate asserts the fixture user is gone
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
--   npx supabase start
--   docker run --rm -i --network host postgres:17 \
--     psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -q -f - < supabase/tests/consent_server_written.sql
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

-- ── SETUP: snapshot the consent knobs before the run ─────────────────────────
create temp table knob_snapshot as
  select key, value from public.app_config
   where key in ('consent_enforcement_enabled', 'current_notice_version');

do $setup$
declare
  v_u uuid := 'aaaa0251-0000-4000-8000-000000000001';
begin
  delete from public.consent_records where user_id = v_u;
  delete from public.profiles        where user_id = v_u;
  delete from auth.users             where id = v_u;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'consent@example.invalid', '', now(),
    '{"provider":"email","providers":["email"],"fixture":"residue-test"}', '{}', now(), now()
  );
  raise notice 'setup: one fixture user (marker in raw_app_meta_data), knobs snapshotted';
end
$setup$;

set role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaa0251-0000-4000-8000-000000000001","role":"authenticated"}',
  false
);

-- ═══ C1 · ⚠️ THE CORE ONE — A CLIENT CANNOT SELF-ASSERT CONSENT ════════════
do $c1$
declare
  v_refused boolean := false;
  v_state   text;
begin
  begin
    insert into public.consent_records (user_id, kind, granted)
    values (auth.uid(), 'ritual_data', true);
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'C1 a direct INSERT into consent_records is REFUSED');
  perform pg_temp.assert_true(v_state = '42501', 'C1 …with 42501 (got ' || coalesce(v_state,'null') || ')');
end
$c1$;

-- ═══ C2–C3 · THE RPC IS THE WRITER ═════════════════════════════════════════
do $c2$
declare
  v_r jsonb;
  v_n bigint;
  v_owner uuid;
  v_version text;
begin
  v_r := public.record_consent('ritual_data'::public.consent_kind, true, 'n1-2026-11');

  perform pg_temp.assert_true((v_r->>'recorded')::boolean = true, 'C2 record_consent reports recorded');
  perform pg_temp.assert_true((v_r->'state'->>'ritual_data')::boolean = true,
    'C2 …and returns ritual_data = true');

  select count(*), (array_agg(user_id))[1], (array_agg(notice_version))[1]
    into v_n, v_owner, v_version
    from public.consent_records
   where user_id = auth.uid() and kind = 'ritual_data';

  perform pg_temp.assert_true(v_n = 1, 'C3 exactly one row was written (got ' || v_n || ')');
  perform pg_temp.assert_true(v_owner = auth.uid(),
    'C3 …and its owner is auth.uid() — the actor is never a parameter');
  perform pg_temp.assert_true(v_version = 'n1-2026-11',
    'C3 …and it records WHICH notice wording was agreed to');
end
$c2$;

-- ═══ C4–C5 · WITHDRAWAL IS A NEW ROW, NEVER AN EDIT ════════════════════════
do $c4$
declare
  v_r jsonb;
  v_n bigint;
  v_grants int;
begin
  v_r := public.record_consent('ritual_data'::public.consent_kind, false, 'n1-2026-11');

  select count(*), count(*) filter (where granted) into v_n, v_grants
    from public.consent_records where user_id = auth.uid() and kind = 'ritual_data';

  perform pg_temp.assert_true(v_n = 2, 'C4 a withdrawal APPENDS (2 rows, got ' || v_n || ')');
  perform pg_temp.assert_true(v_grants = 1, 'C4 …the original grant is still there — history is preserved');
  perform pg_temp.assert_true((v_r->'state'->>'ritual_data')::boolean = false,
    'C5 …and the returned state is FALSE — the latest row wins');
end
$c4$;

-- ═══ C6 · CONSENT IS NOT EDITABLE AFTERWARDS ═══════════════════════════════
do $c6$
declare
  v_upd_refused boolean := false;
  v_del_refused boolean := false;
  v_upd_state   text;
  v_del_state   text;
  v_upd_msg     text;
  v_del_msg     text;
  v_n           bigint;
  v_grants      int;
begin
  begin
    update public.consent_records set granted = true where user_id = auth.uid();
  exception when others then
    v_upd_refused := true;
    get stacked diagnostics v_upd_state = returned_sqlstate, v_upd_msg = message_text;
  end;
  begin
    delete from public.consent_records where user_id = auth.uid();
  exception when others then
    v_del_refused := true;
    get stacked diagnostics v_del_state = returned_sqlstate, v_del_msg = message_text;
  end;

  perform pg_temp.assert_true(v_upd_refused, 'C6 a client UPDATE on consent_records is REFUSED');
  perform pg_temp.assert_true(v_upd_state = '42501',
    'C6 …with 42501 (got ' || coalesce(v_upd_state,'null') || ')');
  perform pg_temp.assert_true(v_upd_msg like '%permission denied for table consent_records%',
    'C6 …as a table permission error (got ' || coalesce(v_upd_msg,'null') || ')');
  perform pg_temp.assert_true(v_del_refused, 'C6 a client DELETE on consent_records is REFUSED');
  perform pg_temp.assert_true(v_del_state = '42501',
    'C6 …with 42501 (got ' || coalesce(v_del_state,'null') || ')');
  perform pg_temp.assert_true(v_del_msg like '%permission denied for table consent_records%',
    'C6 …as a table permission error (got ' || coalesce(v_del_msg,'null') || ')');

  select count(*), count(*) filter (where granted) into v_n, v_grants
    from public.consent_records where user_id = auth.uid() and kind = 'ritual_data';
  perform pg_temp.assert_true(v_n = 2 and v_grants = 1,
    'C6 history is untouched (2 rows, exactly 1 granted)');
end
$c6$;

-- ═══ C8 · SAME-TRANSACTION WRITES — THE WITHDRAWAL STILL WINS ═══════════════
-- grant + withdrawal inside ONE transaction share `at` (now() is frozen at
-- transaction start); the newest-row read orders "at" desc, seq desc.
do $c8$
declare
  v_r jsonb;
begin
  v_r := public.record_consent('analytics'::public.consent_kind, true, 'n1-2026-11');
  v_r := public.record_consent('analytics'::public.consent_kind, false, 'n1-2026-11');
  perform pg_temp.assert_true((v_r->'state'->>'analytics')::boolean = false,
    'C8 grant+withdrawal in one transaction -> state FALSE (seq tie-break)');
end
$c8$;

reset role;

-- ═══ C7 · ANONYMOUS CANNOT RECORD CONSENT ══════════════════════════════════
set role anon;
do $c7$
declare
  v_refused boolean := false;
begin
  begin
    perform public.record_consent('analytics'::public.consent_kind, true, null);
  exception when others then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused, 'C7 anon cannot call record_consent (no execute grant)');
end
$c7$;
reset role;

-- ── TEARDOWN: restore the knobs from the snapshot, delete every fixture row ────
do $teardown$
declare v_u uuid := 'aaaa0251-0000-4000-8000-000000000001';
begin
  -- restore both knobs to their exact pre-run values
  insert into public.app_config (key, value)
  select key, value from knob_snapshot
  on conflict (key) do update set value = excluded.value;

  delete from public.consent_records where user_id = v_u;
  delete from public.profiles        where user_id = v_u;
  delete from auth.users             where id = v_u;
  raise notice 'teardown: knobs restored from snapshot, fixture rows deleted';
end
$teardown$;

drop table knob_snapshot;

-- ── RESIDUE SELF-GATE: the fixture user must be gone after teardown ───────────
do $residue$
declare v_after integer;
begin
  select count(*) into v_after
    from auth.users
   where jsonb_exists(raw_app_meta_data, 'fixture');
  perform pg_temp.assert_true(
    (select count(*) from auth.users where id = 'aaaa0251-0000-4000-8000-000000000001') = 0,
    'residue: fixture user deleted by teardown');
  raise notice 'residue: % fixture-marked auth.users rows remain (other suites may contribute)', v_after;
end
$residue$;

\echo '────────────────────────────────────────────────────────────'
\echo 'all consent checks passed'
