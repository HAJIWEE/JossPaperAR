-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR ALTAR SLOT CAP — the slot-index rule on DIRECT writes to
--  public.ancestors (INSERT, a changed UPDATE slot, an unarchive and a clan
--  change) (SCRUM-47, cards t_9ed332e2 and t_302873f3)
--
--  Proves `supabase/migrations/20261230140000_ancestor_slot_cap_guard.sql` and
--  `supabase/migrations/20261230150000_ancestor_slot_cap_transitions.sql`
--  against a real database. Precondition: the seed applied (`supabase db reset`).
--
--    T1  shape — enforce_ancestor_slot_cap() exists, reads clans.ancestor_cap
--        `for share`, and the BEFORE INSERT OR UPDATE trigger
--        `ancestors_slot_cap_guard` is bound to it; EXECUTE is revoked from
--        anon / authenticated / service_role and there is no PUBLIC entry
--    T2  an AUTHENTICATED elder's direct INSERT at slot 50 at cap 10 with no
--        live rows → P0001 `altar slot 50 is at or above the clan altar cap
--        (10)`, nothing written (the finding's measured case)
--    T3  the boundary — a direct INSERT at slot 10 (== cap) → the same P0001
--    T4  positive control — a direct INSERT at slot 3 is ADMITTED (the write
--        path itself is open; the refusal above is the slot rule)
--    T5  the slot rule fires BELOW the count cap: with 9 live rows at cap 10 a
--        direct INSERT at slot 12 → P0001 and still 9 live rows
--    T6  the count cap is unchanged: with 10 live rows at cap 10 a direct
--        INSERT → 23514 `... is at its ancestor cap (10)`
--    T7  a direct UPDATE moving a tablet to slot 10 at cap 10 → P0001, the slot
--        is unchanged
--    T8  cap lowered to 6 with two live tablets above it (slots 7, 8, the
--        accepted post-revocation state): the tablet at slot 8 can still be
--        renamed (slot unchanged)
--    T9  the same tablet CANNOT be moved to slot 6 (== lowered cap) → P0001,
--        the slot is unchanged
--    T10 the same tablet CAN be moved to a free slot below the cap (4)
--    T11 archiving a tablet above the cap never trips the rule
--    T12 the save_ancestor RPC path is unchanged: an explicit p_slot at the cap
--        is refused P0001 `no altar slot is free in this clan`
--    T13 archived insert at slot 50 (cap 10) is admitted, but the UNARCHIVE
--        (slot unchanged) → P0001 and the row stays archived (finding t_718fc625)
--    T14 unarchiving a tablet BELOW the cap is admitted (positive control)
--    T15 a live tablet at slot 50 moved from a cap-100 clan into a cap-10 clan
--        (clan changed, slot unchanged) → P0001 and it stays in the cap-100 clan
--    T16 moving a tablet whose slot is BELOW the destination cap is admitted
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_<stack> psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/ancestor_slot_cap.sql
--
--  ⚠️ Never run against the hosted project — fixtures are written to auth.users.
-- ═══════════════════════════════════════════════════════════════════════════
-- hosted: unsafe

create or replace function pg_temp.assert_true(p_ok boolean, p_name text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception '✗ FAIL: %', p_name;
  end if;
  raise notice '  ✓ %', p_name;
end;
$$;

-- ═══ SETUP — two fixture users, one clan at the free cap 10 ══════════════════
do $setup$
declare
  v_head  uuid := 'e2510001-0000-4000-8000-000000000001';
  v_elder uuid := 'e2510002-0000-4000-8000-000000000002';
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
begin
  delete from public.ancestors    where clan_id = v_clan;
  delete from public.clan_members where clan_id = v_clan;
  delete from public.clans        where id = v_clan;
  delete from public.profiles     where user_id in (v_head, v_elder);
  delete from auth.users          where id in (v_head, v_elder);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_head,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'slot-cap-head@example.invalid',  '', now(), '{"fixture":"slot-cap-test"}', '{}', now(), now()),
    (v_elder, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'slot-cap-elder@example.invalid', '', now(), '{"fixture":"slot-cap-test"}', '{}', now(), now());

  insert into public.clans (id, name, code, created_by)
  values (v_clan, 'Slot Cap Guard Clan', 'ASG9E2FG', v_head);

  insert into public.clan_members (clan_id, user_id, role) values
    (v_clan, v_head,  'head'),
    (v_clan, v_elder, 'elder');

  update public.clans set ancestor_cap = 10 where id = v_clan;
  raise notice 'setup: head + elder, one clan at cap 10, no tablets';
end
$setup$;

-- ═══ T1 · the function and trigger shape, and the ACL ═══════════════════════
do $t1$
declare
  v_def     text;
  v_trig    text;
  v_public  boolean;
begin
  select pg_get_functiondef('public.enforce_ancestor_slot_cap()'::regprocedure) into v_def;
  perform pg_temp.assert_true(position('for share' in lower(v_def)) > 0,
    'T1a enforce_ancestor_slot_cap reads clans.ancestor_cap FOR SHARE');
  perform pg_temp.assert_true(position('new.slot >= cap' in v_def) > 0,
    'T1b the function carries the new.slot >= cap rule');
  perform pg_temp.assert_true(position('old.archived_at is not null' in v_def) > 0,
    'T1j the function carries the unarchive rule (old.archived_at is not null)');
  perform pg_temp.assert_true(position('new.clan_id is distinct from old.clan_id' in v_def) > 0,
    'T1k the function carries the clan-change rule (clan_id distinct)');

  select pg_get_triggerdef(t.oid) into v_trig
    from pg_trigger t
   where t.tgname = 'ancestors_slot_cap_guard'
     and t.tgrelid = 'public.ancestors'::regclass
     and not t.tgisinternal;
  perform pg_temp.assert_true(v_trig is not null,
    'T1c the trigger ancestors_slot_cap_guard is bound to public.ancestors');
  perform pg_temp.assert_true(position('BEFORE INSERT OR UPDATE ON public.ancestors' in v_trig) > 0,
    'T1d the trigger is BEFORE INSERT OR UPDATE');
  perform pg_temp.assert_true(position('enforce_ancestor_slot_cap()' in v_trig) > 0,
    'T1e the trigger calls enforce_ancestor_slot_cap()');

  perform pg_temp.assert_true(
    not has_function_privilege('anon', 'public.enforce_ancestor_slot_cap()', 'execute'),
    'T1f anon CANNOT execute enforce_ancestor_slot_cap');
  perform pg_temp.assert_true(
    not has_function_privilege('authenticated', 'public.enforce_ancestor_slot_cap()', 'execute'),
    'T1g authenticated CANNOT execute enforce_ancestor_slot_cap');
  perform pg_temp.assert_true(
    not has_function_privilege('service_role', 'public.enforce_ancestor_slot_cap()', 'execute'),
    'T1h service_role CANNOT execute enforce_ancestor_slot_cap');

  select exists (
    select 1 from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'enforce_ancestor_slot_cap'
       and x.grantee = 0 and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false,
    'T1i no PUBLIC EXECUTE entry on enforce_ancestor_slot_cap');
end
$t1$;

-- ═══ T2 · the finding's case — a direct authenticated INSERT at slot 50 ═════
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2510002-0000-4000-8000-000000000002","role":"authenticated"}', false);

do $t2$
declare
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
  v_n     bigint;
begin
  begin
    insert into public.ancestors (clan_id, surname, slot)
    values (v_clan, 'DirectHigh', 50);
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T2a a direct authenticated INSERT at slot 50 is refused');
  perform pg_temp.assert_true(v_state = 'P0001', 'T2b direct INSERT at slot 50 → P0001');
  perform pg_temp.assert_true(
    v_msg = 'altar slot 50 is at or above the clan altar cap (10)',
    'T2c the message names the slot and the cap');

  select count(*) into v_n from public.ancestors where clan_id = v_clan;
  perform pg_temp.assert_true(v_n = 0, 'T2d nothing was written');
end
$t2$;

-- ═══ T3 · the boundary — a direct authenticated INSERT at slot == cap (10) ═══
do $t3$
declare
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
  v_n     bigint;
begin
  begin
    insert into public.ancestors (clan_id, surname, slot)
    values (v_clan, 'DirectAtCap', 10);
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T3a a direct authenticated INSERT at slot 10 is refused');
  perform pg_temp.assert_true(v_state = 'P0001' and v_msg = 'altar slot 10 is at or above the clan altar cap (10)',
    'T3b direct INSERT at slot 10 (== cap) → P0001 with the altar-cap message');

  select count(*) into v_n from public.ancestors where clan_id = v_clan;
  perform pg_temp.assert_true(v_n = 0, 'T3c nothing was written');
end
$t3$;

-- ═══ T4 · positive control — a direct INSERT below the cap is ADMITTED ═══════
do $t4$
declare
  v_clan uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_slot smallint;
begin
  insert into public.ancestors (clan_id, surname, slot)
  values (v_clan, 'DirectOk', 3);

  select slot into v_slot from public.ancestors
   where clan_id = v_clan and surname = 'DirectOk' and archived_at is null;
  perform pg_temp.assert_true(v_slot = 3,
    'T4a a direct authenticated INSERT at slot 3 is admitted');
end
$t4$;

reset role;

-- ═══ T5 · the slot rule fires below the count cap (9 live rows, cap 10) ══════
do $t5a$
declare
  v_clan uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_i    integer;
begin
  for v_i in 0..8 loop
    if v_i <> 3 then
      insert into public.ancestors (clan_id, surname, slot)
      values (v_clan, 'Live' || v_i, v_i::smallint);
    end if;
  end loop;
  perform pg_temp.assert_true(
    (select count(*) from public.ancestors where clan_id = v_clan and archived_at is null) = 9,
    'T5a nine live tablets occupy slots 0..8');
end
$t5a$;

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2510002-0000-4000-8000-000000000002","role":"authenticated"}', false);

do $t5b$
declare
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
  v_n     bigint;
begin
  begin
    insert into public.ancestors (clan_id, surname, slot)
    values (v_clan, 'OverSlot', 12);
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T5b a direct authenticated INSERT at slot 12 with 9 live rows is refused');
  perform pg_temp.assert_true(v_state = 'P0001' and v_msg = 'altar slot 12 is at or above the clan altar cap (10)',
    'T5c with 9 live rows (below the cap) the slot rule refuses slot 12 → P0001');

  select count(*) into v_n from public.ancestors where clan_id = v_clan and archived_at is null;
  perform pg_temp.assert_true(v_n = 9, 'T5d still nine live rows');
end
$t5b$;

reset role;

-- ═══ T6 · the count cap is unchanged (10 live rows, cap 10) ══════════════════
do $t6a$
declare
  v_clan uuid := 'e25100a0-0000-4000-8000-0000000000a0';
begin
  insert into public.ancestors (clan_id, surname, slot)
  values (v_clan, 'Live9', 9);
  perform pg_temp.assert_true(
    (select count(*) from public.ancestors where clan_id = v_clan and archived_at is null) = 10,
    'T6a ten live tablets occupy slots 0..9');
end
$t6a$;

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2510002-0000-4000-8000-000000000002","role":"authenticated"}', false);

do $t6b$
declare
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
begin
  begin
    insert into public.ancestors (clan_id, surname, slot)
    values (v_clan, 'CountCap', 12);
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T6b a direct authenticated INSERT at the cap is refused');
  perform pg_temp.assert_true(v_state = '23514',
    'T6c with 10 live rows the count cap still refuses → 23514');
  perform pg_temp.assert_true(position('is at its ancestor cap (10)' in v_msg) > 0,
    'T6d the message is the count-cap message');
end
$t6b$;

-- ═══ T7 · a direct UPDATE moving a tablet to slot 10 at cap 10 → P0001 ══════
do $t7$
declare
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
  v_slot  smallint;
begin
  begin
    update public.ancestors set slot = 10
     where clan_id = v_clan and slot = 3 and archived_at is null;
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T7a a direct authenticated UPDATE to slot 10 is refused');
  perform pg_temp.assert_true(v_state = 'P0001' and v_msg = 'altar slot 10 is at or above the clan altar cap (10)',
    'T7b a direct UPDATE that changes slot to 10 at cap 10 → P0001');

  select slot into v_slot from public.ancestors
   where clan_id = v_clan and surname = 'DirectOk' and archived_at is null;
  perform pg_temp.assert_true(v_slot = 3, 'T7c the slot is unchanged (3)');
end
$t7$;

-- ═══ T8 · after a cap lowering, a tablet above the cap can still be renamed ══
reset role;
do $t8a$
declare
  v_clan uuid := 'e25100a0-0000-4000-8000-0000000000a0';
begin
  update public.ancestors set archived_at = now()
   where clan_id = v_clan and archived_at is null and slot in (3, 4, 5, 6, 9);
  update public.clans set ancestor_cap = 6 where id = v_clan;
  perform pg_temp.assert_true(
    (select count(*) from public.ancestors where clan_id = v_clan and archived_at is null) = 5,
    'T8a five live tablets remain (slots 0, 1, 2, 7, 8)');
  perform pg_temp.assert_true(
    (select count(*) from public.ancestors where clan_id = v_clan and archived_at is null and slot >= 6) = 2,
    'T8b cap lowered to 6 with two live tablets above it (slots 7, 8) — the accepted state');
end
$t8a$;

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2510002-0000-4000-8000-000000000002","role":"authenticated"}', false);

do $t8c$
declare
  v_clan uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_name text;
begin
  update public.ancestors set surname = 'Renamed'
   where clan_id = v_clan and slot = 8 and archived_at is null;

  select surname into v_name from public.ancestors
   where clan_id = v_clan and slot = 8 and archived_at is null;
  perform pg_temp.assert_true(v_name = 'Renamed',
    'T8c a rename of a tablet above the lowered cap is admitted');
end
$t8c$;

-- ═══ T9 · the same tablet CANNOT be moved to slot 6 (== cap 6) ═══════════════
do $t9$
declare
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
  v_slot  smallint;
begin
  begin
    update public.ancestors set slot = 6
     where clan_id = v_clan and slot = 8 and archived_at is null;
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T9a a direct UPDATE to slot 6 (== cap 6) is refused');
  perform pg_temp.assert_true(v_state = 'P0001' and v_msg = 'altar slot 6 is at or above the clan altar cap (6)',
    'T9b moving a tablet to slot 6 (== lowered cap 6) → P0001');

  select slot into v_slot from public.ancestors
   where clan_id = v_clan and archived_at is null and surname = 'Renamed';
  perform pg_temp.assert_true(v_slot = 8, 'T9c the slot is unchanged (8)');
end
$t9$;

-- ═══ T10 · the same tablet CAN be moved to a free slot below the cap (4) ═════
do $t10$
declare
  v_clan uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_slot smallint;
begin
  update public.ancestors set slot = 4
   where clan_id = v_clan and slot = 8 and archived_at is null;

  select slot into v_slot from public.ancestors
   where clan_id = v_clan and archived_at is null and surname = 'Renamed';
  perform pg_temp.assert_true(v_slot = 4,
    'T10a a move to the free slot 4 (below the cap 6) is admitted');
end
$t10$;

-- ═══ T11 · archiving a tablet above the cap never trips the rule ═════════════
do $t11$
declare
  v_clan uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_arch timestamptz;
begin
  update public.ancestors set archived_at = now()
   where clan_id = v_clan and slot = 7 and archived_at is null;

  select archived_at into v_arch from public.ancestors
   where clan_id = v_clan and slot = 7;
  perform pg_temp.assert_true(v_arch is not null,
    'T11a archiving a tablet above the lowered cap is admitted');
end
$t11$;

-- ═══ T12 · the save_ancestor RPC path is unchanged ═══════════════════════════
do $t12$
declare
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
begin
  begin
    perform public.save_ancestor(v_clan, 'RpcRefused', null, null, 6::smallint, null);
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T12a save_ancestor with an explicit p_slot at the cap is refused');
  perform pg_temp.assert_true(v_state = 'P0001' and v_msg = 'no altar slot is free in this clan',
    'T12b save_ancestor still refuses P0001 no altar slot is free in this clan');
end
$t12$;

reset role;

-- ═══ T13–T16 · the unarchive and clan-change transitions (finding t_718fc625) ══
do $t13setup$
declare
  v_head  uuid := 'e2510001-0000-4000-8000-000000000001';
  v_elder uuid := 'e2510002-0000-4000-8000-000000000002';
  v_cap10 uuid := 'e25100b0-0000-4000-8000-0000000000b0';
  v_cap100 uuid := 'e25100c0-0000-4000-8000-0000000000c0';
begin
  delete from public.ancestors    where clan_id in (v_cap10, v_cap100);
  delete from public.clan_members where clan_id in (v_cap10, v_cap100);
  delete from public.clans        where id in (v_cap10, v_cap100);

  insert into public.clans (id, name, code, created_by)
  values
    (v_cap10,  'Slot Cap Ten Clan',  'ASG9E2FH', v_head),
    (v_cap100, 'Slot Cap High Clan', 'ASG9E2FJ', v_head);

  insert into public.clan_members (clan_id, user_id, role) values
    (v_cap10,  v_head,  'head'),
    (v_cap10,  v_elder, 'elder'),
    (v_cap100, v_head,  'head'),
    (v_cap100, v_elder, 'elder');

  update public.clans set ancestor_cap = 10  where id = v_cap10;
  update public.clans set ancestor_cap = 100 where id = v_cap100;

  insert into public.ancestors (clan_id, surname, slot) values
    (v_cap100, 'Mover',    50),
    (v_cap100, 'MoverLow',  3);

  raise notice 'T13 setup: cap-10 clan + cap-100 clan, one elder in both, two live tablets in the cap-100 clan';
end
$t13setup$;

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2510002-0000-4000-8000-000000000002","role":"authenticated"}', false);

-- T13 · archived insert at slot 50 is admitted, the unarchive is refused
do $t13$
declare
  v_cap10 uuid := 'e25100b0-0000-4000-8000-0000000000b0';
  v_state text;
  v_caught boolean := false;
  v_msg   text;
  v_arch  timestamptz;
  v_live  bigint;
begin
  insert into public.ancestors (clan_id, surname, slot, archived_at)
  values (v_cap10, 'ArchHigh', 50, now());

  begin
    update public.ancestors set archived_at = null
     where clan_id = v_cap10 and surname = 'ArchHigh';
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T13a unarchiving a tablet at slot 50 (cap 10) is refused');
  perform pg_temp.assert_true(v_state = 'P0001' and v_msg = 'altar slot 50 is at or above the clan altar cap (10)',
    'T13b the unarchive refusal is P0001 with the altar-cap message');

  select archived_at into v_arch from public.ancestors
   where clan_id = v_cap10 and surname = 'ArchHigh';
  perform pg_temp.assert_true(v_arch is not null, 'T13c the tablet stays archived');
  select count(*) into v_live from public.ancestors
   where clan_id = v_cap10 and archived_at is null;
  perform pg_temp.assert_true(v_live = 0, 'T13d no live tablet was created in the cap-10 clan');
end
$t13$;

-- T14 · positive control — unarchiving a tablet below the cap is admitted
do $t14$
declare
  v_cap10 uuid := 'e25100b0-0000-4000-8000-0000000000b0';
  v_arch  timestamptz;
  v_slot  smallint;
begin
  insert into public.ancestors (clan_id, surname, slot, archived_at)
  values (v_cap10, 'ArchLow', 2, now());

  update public.ancestors set archived_at = null
   where clan_id = v_cap10 and surname = 'ArchLow';

  select archived_at, slot into v_arch, v_slot from public.ancestors
   where clan_id = v_cap10 and surname = 'ArchLow';
  perform pg_temp.assert_true(v_arch is null and v_slot = 2,
    'T14a unarchiving at slot 2 (below cap 10) is admitted and the row is live');
end
$t14$;

-- T15 · cross-clan move of a live tablet at slot 50 into the cap-10 clan
do $t15$
declare
  v_cap10  uuid := 'e25100b0-0000-4000-8000-0000000000b0';
  v_cap100 uuid := 'e25100c0-0000-4000-8000-0000000000c0';
  v_state  text;
  v_caught boolean := false;
  v_msg    text;
  v_clan   uuid;
begin
  begin
    update public.ancestors set clan_id = v_cap10
     where clan_id = v_cap100 and surname = 'Mover';
  exception when others then
    v_caught := true;
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform pg_temp.assert_true(v_caught, 'T15a moving a slot-50 tablet into the cap-10 clan is refused');
  perform pg_temp.assert_true(v_state = 'P0001' and v_msg = 'altar slot 50 is at or above the clan altar cap (10)',
    'T15b the clan-change refusal is P0001 with the altar-cap message');

  select clan_id into v_clan from public.ancestors where surname = 'Mover';
  perform pg_temp.assert_true(v_clan = v_cap100, 'T15c the tablet stays in the cap-100 clan');
end
$t15$;

-- T16 · positive control — a cross-clan move below the destination cap is admitted
do $t16$
declare
  v_cap10  uuid := 'e25100b0-0000-4000-8000-0000000000b0';
  v_cap100 uuid := 'e25100c0-0000-4000-8000-0000000000c0';
  v_clan   uuid;
begin
  update public.ancestors set clan_id = v_cap10
   where clan_id = v_cap100 and surname = 'MoverLow';

  select clan_id into v_clan from public.ancestors where surname = 'MoverLow';
  perform pg_temp.assert_true(v_clan = v_cap10,
    'T16a moving a slot-3 tablet into the cap-10 clan is admitted');
end
$t16$;

reset role;

-- ═══ TEARDOWN — no residue ══════════════════════════════════════════════════
do $teardown$
declare
  v_head  uuid := 'e2510001-0000-4000-8000-000000000001';
  v_elder uuid := 'e2510002-0000-4000-8000-000000000002';
  v_clan  uuid := 'e25100a0-0000-4000-8000-0000000000a0';
  v_cap10 uuid := 'e25100b0-0000-4000-8000-0000000000b0';
  v_cap100 uuid := 'e25100c0-0000-4000-8000-0000000000c0';
  v_left  bigint;
begin
  delete from public.ancestors    where clan_id in (v_clan, v_cap10, v_cap100);
  delete from public.clan_members where clan_id in (v_clan, v_cap10, v_cap100);
  delete from public.clans        where id in (v_clan, v_cap10, v_cap100);
  delete from public.profiles     where user_id in (v_head, v_elder);
  delete from auth.users          where id in (v_head, v_elder);

  select count(*) into v_left from public.ancestors where clan_id in (v_clan, v_cap10, v_cap100);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no ancestors residue');
  select count(*) into v_left from public.clan_members where clan_id in (v_clan, v_cap10, v_cap100);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no clan_members residue');
  select count(*) into v_left from public.clans where id in (v_clan, v_cap10, v_cap100);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no clans residue');
  select count(*) into v_left from public.profiles where user_id in (v_head, v_elder);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no profiles residue');
  select count(*) into v_left from auth.users where id in (v_head, v_elder);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no auth.users residue');
end
$teardown$;
