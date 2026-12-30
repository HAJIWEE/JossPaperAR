-- ═══════════════════════════════════════════════════════════════════════════
--  captures_created_at_server_owned.sql — SCRUM-300 follow-up suite (t_dc5e616e)
--
--  Precondition: 20261229210000_captures_created_at_server_owned.sql applied.
--
--  WHAT THIS SUITE ASSERTS:
--    · C1–C7 (catalog, as postgres): authenticated cannot INSERT captures.created_at
--      or captures.moderation; it keeps INSERT on the four client-written columns
--      (id, user_id, storage_path, status) and SELECT; public/anon hold no INSERT
--      on captures; the created_at column default is still now().
--    · B1–B3 (behaviour, as authenticated with a real JWT subject): a client-supplied
--      FUTURE created_at is refused with 42501 on the privilege path (not RLS);
--      a client-supplied moderation is refused the same way; the legitimate
--      four-column insert still works and the stored created_at is SERVER now(),
--      so the pending-capture retention window cannot be pushed into the future.
--    · Teardown removes every fixture row.
--
--  hosted: unsafe — inserts fixture auth.users rows.
--
--  Run: docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--         -v ON_ERROR_STOP=1 -q -f - < supabase/tests/captures_created_at_server_owned.sql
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

-- ── SETUP (as postgres): one fixture user ────────────────────────────────────
do $setup$
declare
  v_u uuid := 'cafe0300-0000-4000-8000-000000000001';
begin
  delete from public.captures  where user_id = v_u;
  delete from public.profiles  where user_id = v_u;
  delete from auth.users       where id = v_u;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'captures-created-at@example.invalid', '', now(),
    '{"fixture":"residue-test","provider":"email","providers":["email"]}', '{}', now(), now()
  );

  insert into public.profiles (user_id, display_label)
  values (v_u, 'CaptureTsOwner')
  on conflict (user_id) do nothing;

  raise notice 'setup: one fixture user, no capture rows';
end
$setup$;

-- ═══ CATALOG HALF — the grants are narrowed and the default is server now() ══
do $c1$
begin
  perform pg_temp.assert_true(
    not has_column_privilege('authenticated','public.captures','created_at','INSERT'),
    'C1 authenticated CANNOT INSERT captures.created_at');
  perform pg_temp.assert_true(
    not has_column_privilege('authenticated','public.captures','moderation','INSERT'),
    'C1 authenticated CANNOT INSERT captures.moderation');
end
$c1$;

do $c2$
begin
  perform pg_temp.assert_true(
    has_column_privilege('authenticated','public.captures','id','INSERT'),
    'C2 authenticated CAN INSERT captures.id (positive control)');
  perform pg_temp.assert_true(
    has_column_privilege('authenticated','public.captures','user_id','INSERT'),
    'C2 authenticated CAN INSERT captures.user_id (positive control)');
  perform pg_temp.assert_true(
    has_column_privilege('authenticated','public.captures','storage_path','INSERT'),
    'C2 authenticated CAN INSERT captures.storage_path (positive control)');
  perform pg_temp.assert_true(
    has_column_privilege('authenticated','public.captures','status','INSERT'),
    'C2 authenticated CAN INSERT captures.status (positive control)');
end
$c2$;

do $c3$
begin
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated','public.captures','INSERT'),
    'C3 authenticated holds NO table-wide INSERT on captures');
  perform pg_temp.assert_true(
    not has_table_privilege('anon','public.captures','INSERT'),
    'C3 anon holds NO table-wide INSERT on captures');
  perform pg_temp.assert_true(
    not has_table_privilege('public','public.captures','INSERT'),
    'C3 PUBLIC holds NO table-wide INSERT on captures');
  perform pg_temp.assert_true(
    not has_column_privilege('anon','public.captures','id','INSERT'),
    'C3 anon holds NO column-level INSERT on captures');
end
$c3$;

do $c4$
declare v_def text;
begin
  select column_default into v_def from information_schema.columns
   where table_schema = 'public' and table_name = 'captures' and column_name = 'created_at';
  perform pg_temp.assert_true(coalesce(v_def,'') like '%now()%',
    'C4 captures.created_at keeps its server now() default (got ' || coalesce(v_def,'null') || ')');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated','public.captures','SELECT'),
    'C4 authenticated KEEPS SELECT on captures (read path intact)');
end
$c4$;

-- ═══ BEHAVIOUR HALF — a client-written created_at is REFUSED as a PRIVILEGE error ═══
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cafe0300-0000-4000-8000-000000000001","role":"authenticated"}', false);

-- B1 · a FUTURE created_at → 42501 "permission denied", NOT an RLS message
do $b1$
declare v_state text; v_msg text; v_refused boolean := false;
begin
  begin
    insert into public.captures (id, user_id, storage_path, status, created_at)
    values (gen_random_uuid(), auth.uid(),
            auth.uid()::text || '/' || gen_random_uuid()::text || '.jpg',
            'pending', now() + interval '10 years');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_refused,
    'B1 a client-supplied FUTURE created_at is REFUSED');
  perform pg_temp.assert_true(v_state = '42501',
    'B1 …with 42501 (got ' || coalesce(v_state,'null') || ')');
  perform pg_temp.assert_true(coalesce(v_msg,'') like 'permission denied%',
    'B1 …as "permission denied" — the privilege path, not RLS (got ' || coalesce(v_msg,'null') || ')');
  perform pg_temp.assert_true(coalesce(v_msg,'') not like '%row-level security%',
    'B1 …and NOT an RLS violation message');
end
$b1$;

-- B2 · a client-supplied moderation → refused on the privilege path too
do $b2$
declare v_state text; v_msg text; v_refused boolean := false;
begin
  begin
    insert into public.captures (id, user_id, storage_path, status, moderation)
    values (gen_random_uuid(), auth.uid(),
            auth.uid()::text || '/' || gen_random_uuid()::text || '.jpg',
            'pending', 'approved');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_refused,
    'B2 a client-supplied moderation is REFUSED');
  perform pg_temp.assert_true(v_state = '42501',
    'B2 …with 42501 (got ' || coalesce(v_state,'null') || ')');
  perform pg_temp.assert_true(coalesce(v_msg,'') like 'permission denied%',
    'B2 …as "permission denied" — the privilege path, not RLS');
end
$b2$;

-- B3 · the legitimate four-column insert still works and created_at is SERVER now()
do $b3$
declare
  v_id uuid := gen_random_uuid();
  v_created timestamptz;
  v_ok boolean := false;
begin
  begin
    insert into public.captures (id, user_id, storage_path, status)
    values (v_id, auth.uid(),
            auth.uid()::text || '/' || v_id::text || '.jpg', 'pending');
    v_ok := true;
  exception when others then
    raise exception '✗ B3 the legitimate four-column capture insert was refused: %', sqlerrm;
  end;
  perform pg_temp.assert_true(v_ok,
    'B3 the legitimate four-column capture insert still works');

  select created_at into v_created from public.captures where id = v_id;
  perform pg_temp.assert_true(
    v_created between now() - interval '5 minutes' and now() + interval '5 seconds',
    'B3 …and created_at is SERVER now(), not a client-supplied value (got '
      || coalesce(v_created::text,'null') || ')');
end
$b3$;

reset role;

-- ═══ TEARDOWN — remove every fixture row (restore-in-teardown, runner contract) ═══
do $teardown$
declare
  v_u uuid := 'cafe0300-0000-4000-8000-000000000001';
begin
  delete from public.captures  where user_id = v_u;
  delete from public.profiles  where user_id = v_u;
  delete from auth.users       where id = v_u;
  raise notice 'teardown: fixture rows removed';
end
$teardown$;

\echo '────────────────────────────────────────────────────────────'
\echo 'all captures created_at server-owned checks passed'
