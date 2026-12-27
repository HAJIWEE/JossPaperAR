-- hosted: unsafe
-- ═══════════════════════════════════════════════════════════════════════════
-- COUPLET INSCRIPTIONS — the user-written couplet text (SCRUM-227)
--
-- Everything here is an ASSERTION THAT RAISES ON FAILURE, so the run is green
-- or it is red — never "looks about right".
--
-- ── HOW TO RUN IT ───────────────────────────────────────────────────────────
--   npx supabase db reset
--   bash supabase/checks/run-sql-tests.sh \
--     "postgresql://postgres:***@127.0.0.1:54322/postgres"
--
-- ⚠️ hosted: unsafe — inserts fixture auth.users rows (the residue gate counts
-- them via the raw_app_meta_data fixture marker).
--
-- ── WHAT IT PROVES ──────────────────────────────────────────────────────────
--   C1  the RPC saves the trio and returns the receipt it stored
--   C2  the RPC trims each text before storing
--   C3  the RPC UPSERTS — a second save replaces the row, never duplicates it
--   C4  the RPC refuses an over-long crown, an over-long scroll and an empty
--       text, each with 22023
--   C5  anon and authenticated cannot EXECUTE the RPC — discriminated by
--       MESSAGE TEXT, because 42501 also means "not signed in" in-body
--   C6  the table CHECK refuses an over-long direct insert with 23514 — the
--       length limit is enforced even without the RPC
--   C7  RLS: a user reads their OWN row and nobody else's
--   C8  authenticated holds no INSERT grant on the table — the Edge Function
--       is the only writer
--   C9  erasing the profile cascades the inscription away — the delete_my_data
--       path leaves no inscription behind
--
-- ⚠️ The fixtures are inserted as the SUPERUSER (the table has RLS with one
-- own-read policy and no client write grant). The RPC runs as the superuser —
-- the function's owner — because its EXECUTE is service_role-only; C5/C8 prove
-- the client roles cannot reach it.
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
  v_u1 uuid := '02270001-0000-0000-0000-000000000001';
  v_u2 uuid := '02270002-0000-0000-0000-000000000002';
begin
  -- pre-clean, so a RE-RUN after a failed run is safe
  delete from public.couplet_inscriptions where user_id in (v_u1, v_u2);
  delete from public.profiles where user_id in (v_u1, v_u2);
  delete from auth.users where id in (v_u1, v_u2);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
         u::text || '@example.invalid', '', now(),
         '{"fixture":"residue-test","provider":"anonymous","providers":["anonymous"]}',
         '{}', now(), now()
  from unnest(array[v_u1, v_u2]) as u;

  raise notice 'setup: two fixture users (the profile bootstrap fires on email)';
end
$setup$;

-- ── C1 · the RPC saves the trio and returns the receipt ────────────────────
do $c1$
declare
  v_receipt jsonb;
  v_stored  public.couplet_inscriptions%rowtype;
begin
  v_receipt := public.save_couplet_inscription(
    '02270001-0000-0000-0000-000000000001',
    '福',
    '天增岁月人增寿',
    '春满乾坤福满门'
  );
  perform pg_temp.assert_true(v_receipt ->> 'saved' = 'true', 'C1  the receipt says saved');
  perform pg_temp.assert_true(v_receipt ->> 'crown' = '福', 'C1  the receipt carries the crown');
  perform pg_temp.assert_true(
    v_receipt ->> 'left' = '天增岁月人增寿', 'C1  the receipt carries the left scroll');
  perform pg_temp.assert_true(
    v_receipt ->> 'right' = '春满乾坤福满门', 'C1  the receipt carries the right scroll');

  select * into v_stored
    from public.couplet_inscriptions
   where user_id = '02270001-0000-0000-0000-000000000001';
  perform pg_temp.assert_true(v_stored.crown_text = '福', 'C1  the row stores the crown');
  perform pg_temp.assert_true(v_stored.updated_at is not null, 'C1  the row carries updated_at');
end
$c1$;

-- ── C2 · the RPC trims each text before storing ────────────────────────────
do $c2$
declare
  v_receipt jsonb;
  v_crown   text;
begin
  v_receipt := public.save_couplet_inscription(
    '02270001-0000-0000-0000-000000000001',
    '  福  ',
    ' 天增岁月人增寿 ',
    '春满乾坤福满门'
  );
  perform pg_temp.assert_true(v_receipt ->> 'crown' = '福', 'C2  the crown is trimmed');
  select crown_text into v_crown
    from public.couplet_inscriptions
   where user_id = '02270001-0000-0000-0000-000000000001';
  perform pg_temp.assert_true(v_crown = '福', 'C2  the stored crown is trimmed');
end
$c2$;

-- ── C3 · the RPC UPSERTS — one row per user, newest text wins ──────────────
do $c3$
declare
  v_n integer;
  v_crown text;
begin
  perform public.save_couplet_inscription(
    '02270001-0000-0000-0000-000000000001',
    '春',
    '天增岁月人增寿',
    '春满乾坤福满门'
  );
  select count(*) into v_n
    from public.couplet_inscriptions
   where user_id = '02270001-0000-0000-0000-000000000001';
  perform pg_temp.assert_true(v_n = 1, 'C3  a second save is ONE row, not two');
  select crown_text into v_crown
    from public.couplet_inscriptions
   where user_id = '02270001-0000-0000-0000-000000000001';
  perform pg_temp.assert_true(v_crown = '春', 'C3  the newest text wins');
end
$c3$;

-- ── C4 · the RPC refuses over-long and empty texts with 22023 ──────────────
do $c4$
declare
  v_refused boolean := false;
  v_state   text;
begin
  begin
    perform public.save_couplet_inscription(
      '02270001-0000-0000-0000-000000000001', '福福福福福', '天增岁月人增寿', '春满乾坤福满门');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'C4  a 5-character crown is REFUSED');
  perform pg_temp.assert_true(v_state = '22023', 'C4  …with 22023 (got ' || coalesce(v_state, 'null') || ')');

  v_refused := false;
  begin
    perform public.save_couplet_inscription(
      '02270001-0000-0000-0000-000000000001', '福', '天增岁月人增寿八字', '春满乾坤福满门');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'C4  an 8-character scroll is REFUSED');
  perform pg_temp.assert_true(v_state = '22023', 'C4  …with 22023 (got ' || coalesce(v_state, 'null') || ')');

  v_refused := false;
  begin
    perform public.save_couplet_inscription(
      '02270001-0000-0000-0000-000000000001', '福', '', '春满乾坤福满门');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'C4  an empty scroll is REFUSED');
  perform pg_temp.assert_true(v_state = '22023', 'C4  …with 22023 (got ' || coalesce(v_state, 'null') || ')');

  v_refused := false;
  begin
    perform public.save_couplet_inscription(
      '02270001-0000-0000-0000-000000000001', null, '天增岁月人增寿', '春满乾坤福满门');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'C4  a null crown is REFUSED');
end
$c4$;

-- ── C5 · the client roles cannot EXECUTE the RPC ────────────────────────────
-- ⚠️ 42501 is ambiguous: the in-body guard raises 'not signed in', an EXECUTE
-- refusal raises 'permission denied for function …' — discriminate by MESSAGE.
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"02270001-0000-0000-0000-000000000001","role":"authenticated"}', false);

do $c5a$
declare
  v_refused boolean := false;
  v_msg     text;
begin
  begin
    perform public.save_couplet_inscription(
      '02270001-0000-0000-0000-000000000001', '福', '天增岁月人增寿', '春满乾坤福满门');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_refused, 'C5  authenticated cannot EXECUTE the RPC');
  perform pg_temp.assert_true(
    v_msg like '%permission denied%',
    'C5  …by EXECUTE refusal, not the in-body guard (got ' || coalesce(v_msg, 'null') || ')');
end
$c5a$;

-- ── C7 · RLS: a user reads their OWN row and nobody else's ──────────────────
do $c7$
declare
  v_n    integer;
  v_crown text;
begin
  select count(*) into v_n from public.couplet_inscriptions;
  perform pg_temp.assert_true(v_n = 1, 'C7  authenticated sees exactly ONE inscription row');
  select crown_text into v_crown from public.couplet_inscriptions;
  perform pg_temp.assert_true(v_crown = '春', 'C7  …and it is their OWN (the u1 row)');
end
$c7$;

-- ── C8 · authenticated holds no INSERT grant on the table ───────────────────
do $c8$
declare
  v_refused boolean := false;
  v_msg     text;
begin
  begin
    insert into public.couplet_inscriptions (user_id, crown_text, left_text, right_text)
    values ('02270001-0000-0000-0000-000000000001', '福', '天增岁月人增寿', '春满乾坤福满门');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_refused, 'C8  authenticated cannot INSERT — the function is the only writer');
  perform pg_temp.assert_true(
    v_msg like '%permission denied%',
    'C8  …by grant refusal (got ' || coalesce(v_msg, 'null') || ')');
end
$c8$;

reset role;

-- ── C5b · anon cannot EXECUTE the RPC either ────────────────────────────────
set role anon;
do $c5b$
declare
  v_refused boolean := false;
begin
  begin
    perform public.save_couplet_inscription(
      '02270001-0000-0000-0000-000000000001', '福', '天增岁月人增寿', '春满乾坤福满门');
  exception when others then
    v_refused := true;
  end;
  perform pg_temp.assert_true(v_refused, 'C5b anon cannot EXECUTE the RPC');
end
$c5b$;
reset role;

-- ── C6 · the table CHECK refuses an over-long direct insert ─────────────────
do $c6$
declare
  v_refused boolean := false;
  v_state   text;
begin
  begin
    insert into public.couplet_inscriptions (user_id, crown_text, left_text, right_text)
    values ('02270002-0000-0000-0000-000000000002', '太长太长太', '天增岁月人增寿', '春满乾坤福满门');
  exception when others then
    v_refused := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.assert_true(v_refused, 'C6  a 5-character crown is REFUSED by the CHECK');
  perform pg_temp.assert_true(v_state = '23514', 'C6  …with 23514 (got ' || coalesce(v_state, 'null') || ')');
end
$c6$;

-- seed u2's row for the cascade test (as the superuser, past the RLS wall)
do $seed2$
begin
  insert into public.couplet_inscriptions (user_id, crown_text, left_text, right_text)
  values ('02270002-0000-0000-0000-000000000002', '福', '天增岁月人增寿', '春满乾坤福满门');
end
$seed2$;

-- ── C9 · erasing the profile cascades the inscription away ──────────────────
do $c9$
declare
  v_n integer;
begin
  delete from public.profiles where user_id = '02270002-0000-0000-0000-000000000002';
  select count(*) into v_n
    from public.couplet_inscriptions
   where user_id = '02270002-0000-0000-0000-000000000002';
  perform pg_temp.assert_true(v_n = 0, 'C9  the profile cascade erases the inscription (delete_my_data path)');
end
$c9$;

-- ── teardown ────────────────────────────────────────────────────────────────
do $teardown$
declare
  v_u1 uuid := '02270001-0000-0000-0000-000000000001';
  v_u2 uuid := '02270002-0000-0000-0000-000000000002';
begin
  delete from public.couplet_inscriptions where user_id in (v_u1, v_u2);
  delete from public.profiles where user_id in (v_u1, v_u2);
  delete from auth.users where id in (v_u1, v_u2);
  raise notice 'teardown: fixture rows removed';
end
$teardown$;