-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR ALTAR CAP — the edit-path slot rule enforced in the trigger, under
--  the clan-row FOR SHARE lock (SCRUM-47, kanban card t_c8c8535b)
--
--  Proves `supabase/migrations/20261230130000_play_slots_edit_cap_lock.sql`
--  against a real database. Precondition: the seed applied (`supabase db reset`).
--
--    E1  function shape — enforce_ancestor_cap() reads clans.ancestor_cap
--        `for share`, carries the update-path slot rule, the `live_count >= cap`
--        count check and the `at or above the clan altar cap` message
--    E2  the insert path still places a tablet at the first free slot
--    E3  an edit with an explicit p_slot at the cap (10 at cap 10) is refused
--        P0001 with the altar-cap message; the slot is unchanged
--    E4  an edit with an explicit p_slot below the cap (7) moves the tablet
--    E5  the rule lives in the TRIGGER: a direct UPDATE (superuser, RPC
--        bypassed) moving a tablet to slot 10 at cap 10 is refused P0001 and
--        the slot is unchanged
--    E6  the count cap is unchanged: a direct INSERT at the 10th live slot is
--        refused 23514 `... is at its ancestor cap (10)`
--    E7  a tablet at slot 11 with the cap lowered to 11 can still be renamed
--        (`p_slot` null keeps the slot) — the accepted state after a revocation
--    E8  the same tablet can still be MOVED to a slot below the cap (5)
--    E9  archiving a tablet above the cap never trips the trigger
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/play_slots_edit_cap.sql
--
--  ⚠️ Never run against the hosted project — fixtures are written to auth.users.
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

-- ═══ SETUP — two fixture users, two clans ════════════════════════════════════
do $setup$
declare
  v_head  uuid := 'e2480001-0000-4000-8000-000000000001';
  v_elder uuid := 'e2480002-0000-4000-8000-000000000002';
  v_clan_a uuid := 'e24800a0-0000-4000-8000-0000000000a0';
  v_clan_b uuid := 'e24800b0-0000-4000-8000-0000000000b0';
begin
  delete from public.ancestors    where clan_id in (v_clan_a, v_clan_b);
  delete from public.clan_members where clan_id in (v_clan_a, v_clan_b);
  delete from public.clans        where id in (v_clan_a, v_clan_b);
  delete from public.profiles     where user_id in (v_head, v_elder);
  delete from auth.users          where id in (v_head, v_elder);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_head,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'edit-cap-head@example.invalid',  '', now(), '{"fixture":"edit-cap-test"}', '{}', now(), now()),
    (v_elder, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'edit-cap-elder@example.invalid', '', now(), '{"fixture":"edit-cap-test"}', '{}', now(), now());

  insert into public.clans (id, name, code, created_by) values
    (v_clan_a, 'Edit Cap Clan A', 'ECA2BCDE', v_head),
    (v_clan_b, 'Edit Cap Clan B', 'ECB2BCDF', v_head);

  insert into public.clan_members (clan_id, user_id, role) values
    (v_clan_a, v_head,  'head'),
    (v_clan_a, v_elder, 'elder'),
    (v_clan_b, v_head,  'head');

  update public.clans set ancestor_cap = 10 where id = v_clan_a;
  raise notice 'setup: two fixture users, clan A (head + elder, cap 10), clan B (head)';
end
$setup$;

-- ═══ E1 · the function shape ═════════════════════════════════════════════════
do $e1$
declare
  v_def text;
begin
  select pg_get_functiondef('public.enforce_ancestor_cap()'::regprocedure) into v_def;

  perform pg_temp.assert_true(position('for share' in lower(v_def)) > 0,
    'E1a enforce_ancestor_cap reads clans.ancestor_cap FOR SHARE');

  perform pg_temp.assert_true(
    position('new.slot is distinct from old.slot and new.slot >= cap' in v_def) > 0
      and position('tg_op = ''UPDATE''' in v_def) > 0,
    'E1b enforce_ancestor_cap carries the update-path slot rule');

  perform pg_temp.assert_true(
    position('at or above the clan altar cap' in v_def) > 0
      and position('live_count >= cap' in v_def) > 0
      and position('check_violation' in v_def) > 0,
    'E1c the altar-cap message and the live_count count check are intact');

  perform pg_temp.assert_true(position('security definer' in lower(v_def)) > 0,
    'E1d enforce_ancestor_cap is SECURITY DEFINER');

  perform pg_temp.assert_true(
    exists (
      select 1 from pg_trigger t
       where t.tgrelid = 'public.ancestors'::regclass
         and t.tgname = 'ancestors_enforce_cap'
         and t.tgfoid = 'public.enforce_ancestor_cap()'::regprocedure
         and t.tgenabled = 'O'
    ),
    'E1e the ancestors_enforce_cap trigger is bound to enforce_ancestor_cap() and enabled');
end
$e1$;

-- ═══ E2–E6 · clan A: edit cap, trigger rule, count cap ═══════════════════════
do $e2$
declare
  v_head   uuid := 'e2480001-0000-4000-8000-000000000001';
  v_elder  uuid := 'e2480002-0000-4000-8000-000000000002';
  v_clan_a uuid := 'e24800a0-0000-4000-8000-0000000000a0';
  v_r      jsonb;
  v_ok     boolean;
  v_state  text;
  v_msg    text;
  v_tid    uuid;
  v_slot   integer;
begin
  perform set_config('request.jwt.claims',
    '{"sub":"e2480002-0000-4000-8000-000000000002","role":"authenticated"}', false);

  -- E2: the insert path places a tablet at the first free slot (0)
  set role authenticated;
  v_r := public.save_ancestor(v_clan_a, 'Founder', null, null, null, null);
  reset role;
  v_tid := (v_r->>'ancestor_id')::uuid;
  perform pg_temp.assert_true((v_r->>'slot')::int = 0 and v_tid is not null,
    'E2 the insert path places a tablet at slot 0');

  -- E3: an edit with an explicit p_slot at the cap is refused, slot unchanged
  set role authenticated;
  begin
    perform public.save_ancestor(v_clan_a, 'Above', null, null, 10::smallint, v_tid);
    v_ok := false;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    v_ok := v_state = 'P0001'
      and v_msg = 'altar slot 10 is at or above the clan altar cap (10)';
  end;
  reset role;
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_ok, 'E3a an edit with p_slot 10 at cap 10 is refused P0001');
  perform pg_temp.assert_true(v_slot = 0, 'E3b the refused edit left the tablet at slot 0');

  -- E4: an edit with an explicit p_slot below the cap moves the tablet
  set role authenticated;
  begin
    v_r := public.save_ancestor(v_clan_a, 'Moved', null, null, 7::smallint, v_tid);
    v_ok := (v_r->>'slot')::int = 7;
  exception when others then
    v_ok := false;
  end;
  reset role;
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_ok and v_slot = 7, 'E4 an edit with p_slot 7 moves the tablet');

  -- E5: the rule lives in the trigger — a direct UPDATE (RPC bypassed) is refused
  begin
    update public.ancestors set slot = 10 where id = v_tid;
    v_ok := false;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    v_ok := v_state = 'P0001'
      and v_msg = 'altar slot 10 is at or above the clan altar cap (10)';
  end;
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_ok, 'E5a a direct UPDATE to slot 10 at cap 10 is refused P0001');
  perform pg_temp.assert_true(v_slot = 7, 'E5b the refused direct UPDATE left the slot at 7');

  -- fill clan A to the cap: slots 0..6, 8, 9 (slot 7 is taken)
  insert into public.ancestors (clan_id, surname, slot)
  select v_clan_a, 'Fill', s from unnest(array[0,1,2,3,4,5,6,8,9]) s;

  -- E6: the count cap is unchanged — an 11th live tablet is refused 23514
  begin
    insert into public.ancestors (clan_id, surname, slot) values (v_clan_a, 'Eleventh', 10);
    v_ok := false;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    v_ok := v_state = '23514'
      and v_msg = 'clan ' || v_clan_a::text || ' is at its ancestor cap (10)';
  end;
  perform pg_temp.assert_true(v_ok, 'E6 a direct INSERT at the 10th live slot is refused 23514');
end
$e2$;

-- ═══ E7–E9 · clan B: a slot index above a lowered cap ════════════════════════
do $e3$
declare
  v_head   uuid := 'e2480001-0000-4000-8000-000000000001';
  v_clan_b uuid := 'e24800b0-0000-4000-8000-0000000000b0';
  v_r      jsonb;
  v_ok     boolean;
  v_tid    uuid;
  v_slot   integer;
begin
  perform set_config('request.jwt.claims',
    '{"sub":"e2480001-0000-4000-8000-000000000001","role":"authenticated"}', false);

  update public.clans set ancestor_cap = 12 where id = v_clan_b;

  -- a tablet placed at slot 11 while the cap is 12
  set role authenticated;
  v_r := public.save_ancestor(v_clan_b, 'High', null, null, 11::smallint, null);
  reset role;
  v_tid := (v_r->>'ancestor_id')::uuid;
  perform pg_temp.assert_true((v_r->>'slot')::int = 11,
    'E7a a tablet can be placed at slot 11 while the cap is 12');

  -- the cap lowered to 11 (the state record_play_revocation's floor can leave)
  update public.clans set ancestor_cap = 11 where id = v_clan_b;

  -- E7: a rename keeps the slot and passes at an index above the cap
  set role authenticated;
  begin
    v_r := public.save_ancestor(v_clan_b, 'Renamed', null, null, null, v_tid);
    v_ok := (v_r->>'slot')::int = 11 and v_r->>'surname' = 'Renamed';
  exception when others then
    v_ok := false;
  end;
  reset role;
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_ok and v_slot = 11,
    'E7b an edit with p_slot null keeps slot 11 at cap 11');

  -- E8: the same tablet can still move to a slot below the cap
  set role authenticated;
  begin
    v_r := public.save_ancestor(v_clan_b, 'Moved', null, null, 5::smallint, v_tid);
    v_ok := (v_r->>'slot')::int = 5;
  exception when others then
    v_ok := false;
  end;
  reset role;
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_ok and v_slot = 5,
    'E8 an edit with p_slot 5 moves the tablet below the cap');

  -- E9: archiving (archived_at set) never trips the trigger
  begin
    update public.ancestors set slot = 11, archived_at = now() where id = v_tid;
    v_ok := true;
  exception when others then
    v_ok := false;
  end;
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_ok and v_slot = 11,
    'E9 archiving a tablet at slot 11 at cap 11 is allowed');
end
$e3$;

-- ═══ TEARDOWN — no residue ═══════════════════════════════════════════════════
do $teardown$
declare
  v_head   uuid := 'e2480001-0000-4000-8000-000000000001';
  v_elder  uuid := 'e2480002-0000-4000-8000-000000000002';
  v_clan_a uuid := 'e24800a0-0000-4000-8000-0000000000a0';
  v_clan_b uuid := 'e24800b0-0000-4000-8000-0000000000b0';
  v_left   bigint;
begin
  delete from public.ancestors    where clan_id in (v_clan_a, v_clan_b);
  delete from public.clan_members where clan_id in (v_clan_a, v_clan_b);
  delete from public.clans        where id in (v_clan_a, v_clan_b);
  delete from public.profiles     where user_id in (v_head, v_elder);
  delete from auth.users          where id in (v_head, v_elder);

  select count(*) into v_left from public.ancestors
   where clan_id in (v_clan_a, v_clan_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no ancestors residue');
  select count(*) into v_left from public.clans where id in (v_clan_a, v_clan_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no clans residue');
  select count(*) into v_left from auth.users where id in (v_head, v_elder);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no auth.users residue');
end
$teardown$;
