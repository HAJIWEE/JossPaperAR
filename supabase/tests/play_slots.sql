-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR SLOTS AS A PLAY ONE-TIME PRODUCT — the `slots` grant branch,
--  the cap ceiling, the buyer rule and the widened altar slot range (SCRUM-47)
--
--  Proves `supabase/migrations/20261229220000_play_slots.sql` against a real
--  database. Precondition: the seed applied (`supabase db reset`).
--
--    S1  catalogue shape — slot_1 is kind=slots slots=1; the grant_shape CHECK
--        refuses a slots row without `slots`, a credits row with `slots`, and
--        an unknown kind
--    S2  a clan HEAD buys slot_1: ancestor_cap 10 → 11; receipt kind slots /
--        slots_granted 1 / clan_id / ancestor_cap 11; play_purchases records
--        slots_granted + clan_id; NO ledger row, NO inventory row
--    S3  replay of the same token: idempotent_replay true, cap still 11, ONE
--        play_purchases row
--    S4  a CO-HEAD who did not found the clan buys: cap 11 → 12
--    S5  refusals `42501 not_clan_head` for an elder, a member and a clanless
--        buyer — nothing written, cap unchanged; the same token by another
--        account is `23505 purchase_token_reused`
--    S6  the buyer rule across several clans: the founder-first head-power
--        clan is raised (clan A), the other clan (B) is untouched
--    S7  the 100 ceiling: 99 + slot_2 → `P0001 slot_cap_reached` and no write;
--        98 + slot_2 → 100; 100 + slot_1 → `P0001 slot_cap_reached`
--    S8  the altar slot range: with cap 11, save_ancestor places the 11th
--        tablet at slot 10, the 12th is `P0001 no altar slot is free`, and an
--        archived tablet frees its index; slot 100 trips the CHECK
--    S9  privileges: grant_play_purchase is service_role-only, no PUBLIC
--        EXECUTE; authenticated cannot UPDATE clans.ancestor_cap
--    S10 a credits purchase keeps the old receipt shape (slots_granted 0,
--        clan_id null, ancestor_cap null)
--    S11 the pre-flight accepts the slots product
--    S12 the carried cash_rail_closed gate: refused P0001 at the closed
--        instant with zero writes, a pre-closed purchase grants, and a replay
--        still returns its recorded receipt while closed
--    S13 the carried consumable classification: slot_1 is consumable, receipts
--        carry consumable / consumed, consumed_at stays null on the row
--    S14 the hardening migration (`20261230120000`): an edit with an explicit
--        `p_slot` at or above the clan cap is refused P0001 (the insert-only
--        guard no longer leaks through the edit path), an edit with `p_slot`
--        null keeps its slot, an explicit `p_slot` below the cap still moves the
--        tablet, and the `ancestors_enforce_cap` trigger reads the cap FOR SHARE
--        (the trigger body comes from `20261230130000_play_slots_edit_cap_lock.sql`)
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR_slots psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/play_slots.sql
--
--  hosted: unsafe — creates and deletes fixture users, clans and products.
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

create or replace function pg_temp.digest_of(p_token text)
returns text language sql immutable as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- ═══ SETUP — six fixture users, two clans ═══════════════════════════════════
do $setup$
declare
  v_head   uuid := 'e2470001-0000-4000-8000-000000000001';
  v_mate   uuid := 'e2470002-0000-4000-8000-000000000002';
  v_elder  uuid := 'e2470003-0000-4000-8000-000000000003';
  v_member uuid := 'e2470004-0000-4000-8000-000000000004';
  v_loner  uuid := 'e2470005-0000-4000-8000-000000000005';
  v_rival  uuid := 'e2470006-0000-4000-8000-000000000006';
  v_clan_a uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_clan_b uuid := 'e24700b0-0000-4000-8000-0000000000b0';
begin
  delete from public.play_purchases  where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.ledger_events   where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.inventory       where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.rate_counters   where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.integrity_flags where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.ancestors       where clan_id in (v_clan_a, v_clan_b);
  delete from public.clan_members    where clan_id in (v_clan_a, v_clan_b);
  delete from public.clans           where id in (v_clan_a, v_clan_b);
  delete from public.play_products   where product_id = 'slot_2';
  delete from public.profiles        where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from auth.users             where id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_head,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-slots-head@example.invalid',   '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_mate,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-slots-mate@example.invalid',   '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_elder,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-slots-elder@example.invalid',  '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_member, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-slots-member@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_loner,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-slots-loner@example.invalid',  '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_rival,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-slots-rival@example.invalid',  '', now(), '{"fixture":"residue-test"}', '{}', now(), now());

  insert into public.clans (id, name, code, created_by) values
    (v_clan_a, 'Slot Clan A', 'ABCDEFGH', v_head),
    (v_clan_b, 'Slot Clan B', 'BCDEFGHJ', v_rival);

  insert into public.clan_members (clan_id, user_id, role) values
    (v_clan_a, v_head,   'head'),
    (v_clan_a, v_mate,   'co_head'),
    (v_clan_a, v_elder,  'elder'),
    (v_clan_a, v_member, 'member'),
    (v_clan_b, v_rival,  'head'),
    (v_clan_b, v_head,   'co_head');

  insert into public.play_products (product_id, kind, credits, item_code, slots)
  values ('slot_2', 'slots', null, null, 2);

  raise notice 'setup: six fixture users, two clans (A head u_head + co-head u_mate; B head u_rival + co-head u_head), fixture product slot_2';
end
$setup$;

-- ═══ S1 · the catalogue shape ═══════════════════════════════════════════════
do $s1$
declare
  v_row   public.play_products;
  v_bad   integer := 0;
  v_ok    boolean;
begin
  select * into v_row from public.play_products where product_id = 'slot_1';
  perform pg_temp.assert_true(v_row.product_id = 'slot_1', 'S1a slot_1 is seeded');
  perform pg_temp.assert_true(v_row.kind = 'slots', 'S1b slot_1 kind is slots');
  perform pg_temp.assert_true(v_row.slots = 1, 'S1c slot_1 grants 1 slot');
  perform pg_temp.assert_true(v_row.credits is null and v_row.item_code is null,
    'S1d slot_1 carries neither credits nor item_code');

  begin
    insert into public.play_products (product_id, kind, credits, item_code, slots)
    values ('slot_bad', 'slots', null, null, null);
    v_ok := false;
  exception when check_violation then v_bad := v_bad + 1; v_ok := true;
  end;
  perform pg_temp.assert_true(v_ok, 'S1e a slots product without slots violates play_products_grant_shape');

  begin
    insert into public.play_products (product_id, kind, credits, item_code, slots)
    values ('slot_bad', 'slots', 100, null, 1);
    v_ok := false;
  exception when check_violation then v_bad := v_bad + 1; v_ok := true;
  end;
  perform pg_temp.assert_true(v_ok, 'S1f a slots product with credits violates play_products_grant_shape');

  begin
    insert into public.play_products (product_id, kind, credits, item_code, slots)
    values ('slot_bad', 'credits', 100, null, 1);
    v_ok := false;
  exception when check_violation then v_bad := v_bad + 1; v_ok := true;
  end;
  perform pg_temp.assert_true(v_ok, 'S1g a credits product with slots violates play_products_grant_shape');

  begin
    insert into public.play_products (product_id, kind, credits, item_code, slots)
    values ('slot_bad', 'slotz', null, null, 1);
    v_ok := false;
  exception when check_violation then v_bad := v_bad + 1; v_ok := true;
  end;
  perform pg_temp.assert_true(v_ok, 'S1h an unknown kind violates play_products_kind_check');
  perform pg_temp.assert_true(v_bad = 4, 'S1i all four invalid catalogue rows were refused');
end
$s1$;

-- ═══ S2 · a clan HEAD buys slot_1 — cap 10 → 11 ═════════════════════════════
do $s2$
declare
  v_head uuid := 'e2470001-0000-4000-8000-000000000001';
  v_a    uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_b    uuid := 'e24700b0-0000-4000-8000-0000000000b0';
  v_r    jsonb;
  v_cap  smallint;
  v_capb smallint;
  v_p    public.play_purchases;
  v_n    bigint;
begin
  v_r := public.grant_play_purchase(
    v_head, 'slot_1', 'slot-token-head-0001', 'GPA.2470-0001', '2026-12-29T12:00:00Z'::timestamptz);

  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'S2a receipt granted:true');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is false, 'S2b receipt idempotent_replay:false');
  perform pg_temp.assert_true(v_r->>'kind' = 'slots', 'S2c receipt kind slots');
  perform pg_temp.assert_true((v_r->>'slots_granted')::int = 1, 'S2d receipt slots_granted 1');
  perform pg_temp.assert_true((v_r->>'clan_id')::uuid = v_a, 'S2e receipt clan_id is clan A');
  perform pg_temp.assert_true((v_r->>'ancestor_cap')::int = 11, 'S2f receipt ancestor_cap 11');
  perform pg_temp.assert_true((v_r->>'credits_granted')::int = 0, 'S2g receipt credits_granted 0');
  perform pg_temp.assert_true(jsonb_array_length(v_r->'items_granted') = 0, 'S2h receipt items_granted []');

  select ancestor_cap into v_cap from public.clans where id = v_a;
  select ancestor_cap into v_capb from public.clans where id = v_b;
  perform pg_temp.assert_true(v_cap = 11, 'S2i clan A ancestor_cap is 11');
  perform pg_temp.assert_true(v_capb = 10, 'S2j clan B is untouched (10)');

  select * into v_p from public.play_purchases where purchase_token_digest = pg_temp.digest_of('slot-token-head-0001');
  perform pg_temp.assert_true(v_p.kind = 'slots', 'S2k play_purchases.kind is slots');
  perform pg_temp.assert_true(v_p.slots_granted = 1, 'S2l play_purchases.slots_granted 1');
  perform pg_temp.assert_true(v_p.clan_id = v_a, 'S2m play_purchases.clan_id is clan A');
  perform pg_temp.assert_true(v_p.credits_granted = 0, 'S2n play_purchases.credits_granted 0');
  perform pg_temp.assert_true(v_p.items_granted = '{}'::text[], 'S2o play_purchases.items_granted empty');

  select count(*) into v_n from public.ledger_events where user_id = v_head;
  perform pg_temp.assert_true(v_n = 0, 'S2p a slot purchase writes NO ledger row');
  select count(*) into v_n from public.inventory where user_id = v_head;
  perform pg_temp.assert_true(v_n = 0, 'S2q a slot purchase writes NO inventory row');
end
$s2$;

-- ═══ S3 · replay — idempotent, cap unchanged ════════════════════════════════
do $s3$
declare
  v_head uuid := 'e2470001-0000-4000-8000-000000000001';
  v_r    jsonb;
  v_cap  smallint;
  v_n    bigint;
begin
  v_r := public.grant_play_purchase(
    v_head, 'slot_1', 'slot-token-head-0001', 'GPA.2470-0001', '2026-12-29T12:00:00Z'::timestamptz);

  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'S3a replay granted:true');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true, 'S3b replay idempotent_replay:true');
  perform pg_temp.assert_true((v_r->>'slots_granted')::int = 1, 'S3c replay returns the same slots_granted');
  perform pg_temp.assert_true((v_r->>'ancestor_cap')::int = 11, 'S3d replay reports ancestor_cap 11');
  perform pg_temp.assert_true((v_r->>'clan_id')::uuid = 'e24700a0-0000-4000-8000-0000000000a0',
    'S3e replay returns the same clan_id');

  select ancestor_cap into v_cap from public.clans where id = 'e24700a0-0000-4000-8000-0000000000a0';
  perform pg_temp.assert_true(v_cap = 11, 'S3f replay does NOT raise the cap again');

  select count(*) into v_n from public.play_purchases where user_id = v_head;
  perform pg_temp.assert_true(v_n = 1, 'S3g replay writes NO second play_purchases row');
end
$s3$;

-- ═══ S4 · a CO-HEAD who did not found the clan buys — cap 11 → 12 ═══════════
do $s4$
declare
  v_mate uuid := 'e2470002-0000-4000-8000-000000000002';
  v_r    jsonb;
  v_cap  smallint;
begin
  v_r := public.grant_play_purchase(
    v_mate, 'slot_1', 'slot-token-mate-0002', 'GPA.2470-0002', '2026-12-29T12:05:00Z'::timestamptz);

  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'S4a a co-head may buy a slot');
  perform pg_temp.assert_true((v_r->>'clan_id')::uuid = 'e24700a0-0000-4000-8000-0000000000a0',
    'S4b the co-head raises the clan they are co-head of');
  perform pg_temp.assert_true((v_r->>'ancestor_cap')::int = 12, 'S4c receipt ancestor_cap 12');

  select ancestor_cap into v_cap from public.clans where id = 'e24700a0-0000-4000-8000-0000000000a0';
  perform pg_temp.assert_true(v_cap = 12, 'S4d clan A ancestor_cap is 12');
end
$s4$;

-- ═══ S5 · refusals — elder, member, clanless, and token reuse ═══════════════
do $s5$
declare
  v_elder  uuid := 'e2470003-0000-4000-8000-000000000003';
  v_member uuid := 'e2470004-0000-4000-8000-000000000004';
  v_loner  uuid := 'e2470005-0000-4000-8000-000000000005';
  v_mate   uuid := 'e2470002-0000-4000-8000-000000000002';
  v_kind   text;
  v_state  text;
  v_detail text;
  v_cap    smallint;
  v_n      bigint;
begin
  for v_kind in select unnest(array['elder', 'member', 'loner']) loop
    begin
      if v_kind = 'elder' then
        perform public.grant_play_purchase(v_elder, 'slot_1', 'slot-token-elder-0003', 'GPA.2470-0003', now());
      elsif v_kind = 'member' then
        perform public.grant_play_purchase(v_member, 'slot_1', 'slot-token-member-0004', 'GPA.2470-0004', now());
      else
        perform public.grant_play_purchase(v_loner, 'slot_1', 'slot-token-loner-0005', 'GPA.2470-0005', now());
      end if;
      raise exception '✗ FAIL: S5 the % purchase should have been refused', v_kind;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
      perform pg_temp.assert_true(v_state = '42501', 'S5a ' || v_kind || ' refused 42501');
      perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'not_clan_head',
        'S5b ' || v_kind || ' detail names not_clan_head');
    end;
  end loop;

  select count(*) into v_n from public.play_purchases
   where user_id in (v_elder, v_member, v_loner);
  perform pg_temp.assert_true(v_n = 0, 'S5c a refused buyer writes NO play_purchases row');

  select ancestor_cap into v_cap from public.clans where id = 'e24700a0-0000-4000-8000-0000000000a0';
  perform pg_temp.assert_true(v_cap = 12, 'S5d a refused buyer leaves the cap unchanged (12)');

  begin
    perform public.grant_play_purchase(v_mate, 'slot_1', 'slot-token-head-0001', 'GPA.2470-0001', now());
    raise exception '✗ FAIL: S5 the same token by another account should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '23505', 'S5e the same token by another account → 23505');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'purchase_token_reused',
      'S5f detail names purchase_token_reused');
  end;
end
$s5$;

-- ═══ S6 · the buyer rule across several clans — founder-first ═══════════════
do $s6$
declare
  v_head uuid := 'e2470001-0000-4000-8000-000000000001';
  v_r    jsonb;
  v_capa smallint;
  v_capb smallint;
begin
  v_r := public.grant_play_purchase(
    v_head, 'slot_1', 'slot-token-head-0006', 'GPA.2470-0006', '2026-12-29T12:10:00Z'::timestamptz);

  perform pg_temp.assert_true((v_r->>'clan_id')::uuid = 'e24700a0-0000-4000-8000-0000000000a0',
    'S6a the founder-first head-power clan is raised (clan A, not clan B)');
  perform pg_temp.assert_true((v_r->>'ancestor_cap')::int = 13, 'S6b receipt ancestor_cap 13');

  select ancestor_cap into v_capa from public.clans where id = 'e24700a0-0000-4000-8000-0000000000a0';
  select ancestor_cap into v_capb from public.clans where id = 'e24700b0-0000-4000-8000-0000000000b0';
  perform pg_temp.assert_true(v_capa = 13, 'S6c clan A is 13');
  perform pg_temp.assert_true(v_capb = 10, 'S6d clan B is still 10');
end
$s6$;

-- ═══ S7 · the 100 ceiling ═══════════════════════════════════════════════════
do $s7$
declare
  v_head  uuid := 'e2470001-0000-4000-8000-000000000001';
  v_a     uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_state text;
  v_det   text;
  v_r     jsonb;
  v_cap   smallint;
  v_n     bigint;
begin
  update public.clans set ancestor_cap = 99 where id = v_a;
  begin
    v_r := public.grant_play_purchase(v_head, 'slot_2', 'slot-token-head-0007', 'GPA.2470-0007', now());
    raise exception '✗ FAIL: S7 99 + 2 should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    perform pg_temp.assert_true(v_state = 'P0001', 'S7a 99 + 2 → P0001');
    perform pg_temp.assert_true(v_det::jsonb->>'refusal' = 'slot_cap_reached', 'S7b detail names slot_cap_reached');
    perform pg_temp.assert_true((v_det::jsonb->>'ancestor_cap')::int = 99, 'S7c detail carries ancestor_cap 99');
    perform pg_temp.assert_true((v_det::jsonb->>'slots')::int = 2, 'S7d detail carries slots 2');
  end;
  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 99, 'S7e a refused ceiling raise leaves the cap at 99');
  select count(*) into v_n from public.play_purchases where user_id = v_head;
  perform pg_temp.assert_true(v_n = 2, 'S7f a refused ceiling raise writes NO play_purchases row');

  update public.clans set ancestor_cap = 98 where id = v_a;
  v_r := public.grant_play_purchase(v_head, 'slot_2', 'slot-token-head-0008', 'GPA.2470-0008', now());
  perform pg_temp.assert_true((v_r->>'ancestor_cap')::int = 100, 'S7g 98 + 2 reaches exactly 100');
  perform pg_temp.assert_true((v_r->>'slots_granted')::int = 2, 'S7h receipt slots_granted 2');
  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 100, 'S7i clan A ancestor_cap is 100');

  begin
    v_r := public.grant_play_purchase(v_head, 'slot_1', 'slot-token-head-0009', 'GPA.2470-0009', now());
    raise exception '✗ FAIL: S7 100 + 1 should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    perform pg_temp.assert_true(v_state = 'P0001' and v_det::jsonb->>'refusal' = 'slot_cap_reached',
      'S7j 100 + 1 → P0001 slot_cap_reached');
  end;
end
$s7$;

-- ═══ S8 · the altar slot range above 10 ═════════════════════════════════════
do $s8a$
declare
  v_a uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_i integer;
  v_ok boolean;
begin
  update public.clans set ancestor_cap = 11 where id = v_a;
  for v_i in 0..9 loop
    insert into public.ancestors (clan_id, surname, slot) values (v_a, 'S' || v_i, v_i);
  end loop;
  perform pg_temp.assert_true(
    (select count(*) from public.ancestors where clan_id = v_a and archived_at is null) = 10,
    'S8a ten live tablets occupy slots 0..9');

  begin
    insert into public.ancestors (clan_id, surname, slot) values (v_a, 'TooFar', 100);
    v_ok := false;
  exception when check_violation then v_ok := true;
  end;
  perform pg_temp.assert_true(v_ok, 'S8b slot 100 violates ancestors_slot_check (0..99)');
end
$s8a$;

reset role;
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2470001-0000-4000-8000-000000000001","role":"authenticated"}', false);
do $s8b$
declare
  v_a     uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_r     jsonb;
  v_state text;
begin
  v_r := public.save_ancestor(v_a, 'Eleventh', null, null, null, null);
  perform pg_temp.assert_true((v_r->>'slot')::int = 10, 'S8c the 11th tablet is placed at slot 10');

  begin
    perform public.save_ancestor(v_a, 'Twelfth', null, null, null, null);
    raise exception '✗ FAIL: S8 the 12th tablet should have been refused at cap 11';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = 'P0001', 'S8d the 12th tablet → P0001 no altar slot is free');
  end;
end
$s8b$;
reset role;

do $s8c$
declare
  v_a uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_r jsonb;
  v_ok boolean;
  v_state text;
begin
  -- archive slot 10, place a new tablet: the freed index 10 is reused (cap 11)
  update public.ancestors set archived_at = now() where clan_id = v_a and slot = 10 and archived_at is null;

  perform set_config('request.jwt.claims',
    '{"sub":"e2470001-0000-4000-8000-000000000001","role":"authenticated"}', false);

  set role authenticated;
  begin
    v_r := public.save_ancestor(v_a, 'Reused', null, null, null, null);
    v_ok := (v_r->>'slot')::int = 10;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v_ok := false;
  end;
  reset role;
  perform pg_temp.assert_true(v_ok, 'S8e archiving the 11th tablet frees slot 10 for reuse');

  -- at the FREE cap (10) with ten live tablets the RPC refuses with the same message
  update public.ancestors set archived_at = now() where clan_id = v_a and slot = 10 and archived_at is null;
  update public.clans set ancestor_cap = 10 where id = v_a;
  set role authenticated;
  begin
    perform public.save_ancestor(v_a, 'OverCap', null, null, null, null);
    v_ok := false;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v_ok := v_state = 'P0001';
  end;
  reset role;
  perform pg_temp.assert_true(v_ok, 'S8f at cap 10 with 10 live tablets the add is refused P0001');
end
$s8c$;

-- ═══ S9 · privileges ════════════════════════════════════════════════════════
do $s9$
declare
  v_public boolean;
  v_ok boolean := false;
  v_state text;
  v_cap smallint;
begin
  perform pg_temp.assert_true(
    has_function_privilege('service_role', 'public.grant_play_purchase(uuid,text,text,text,timestamptz)', 'execute'),
    'S9a service_role CAN execute grant_play_purchase');
  perform pg_temp.assert_true(
    not has_function_privilege('anon', 'public.grant_play_purchase(uuid,text,text,text,timestamptz)', 'execute'),
    'S9b anon CANNOT execute grant_play_purchase');
  perform pg_temp.assert_true(
    not has_function_privilege('authenticated', 'public.grant_play_purchase(uuid,text,text,text,timestamptz)', 'execute'),
    'S9c authenticated CANNOT execute grant_play_purchase');

  select exists (
    select 1 from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'grant_play_purchase'
       and x.grantee = 0 and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false, 'S9d no PUBLIC EXECUTE entry on grant_play_purchase');

  perform pg_temp.assert_true(
    not has_column_privilege('authenticated', 'public.clans', 'ancestor_cap', 'update'),
    'S9e authenticated cannot UPDATE clans.ancestor_cap');
  perform pg_temp.assert_true(
    has_column_privilege('authenticated', 'public.clans', 'ancestor_cap', 'select'),
    'S9f authenticated CAN read clans.ancestor_cap');

  perform set_config('request.jwt.claims',
    '{"sub":"e2470001-0000-4000-8000-000000000001","role":"authenticated"}', false);
  set role authenticated;
  begin
    update public.clans set ancestor_cap = 50 where id = 'e24700a0-0000-4000-8000-0000000000a0';
    v_ok := false;
  exception when insufficient_privilege then
    get stacked diagnostics v_state = returned_sqlstate;
    v_ok := true;
  end;
  reset role;
  perform pg_temp.assert_true(v_ok, 'S9g a head UPDATE of ancestor_cap is refused 42501');

  select ancestor_cap into v_cap from public.clans where id = 'e24700a0-0000-4000-8000-0000000000a0';
  perform pg_temp.assert_true(v_cap = 10, 'S9h the cap is unchanged after the refused UPDATE');
end
$s9$;

-- ═══ S10 · a credits purchase keeps the old receipt shape ═══════════════════
do $s10$
declare
  v_head uuid := 'e2470001-0000-4000-8000-000000000001';
  v_r    jsonb;
begin
  v_r := public.grant_play_purchase(
    v_head, 'credits_1000', 'slot-token-head-credits-0010', 'GPA.2470-0010', '2026-12-29T12:20:00Z'::timestamptz);

  perform pg_temp.assert_true(v_r->>'kind' = 'credits', 'S10a a credits grant is unchanged');
  perform pg_temp.assert_true((v_r->>'credits_granted')::int = 1000, 'S10b credits_granted 1000');
  perform pg_temp.assert_true((v_r->>'slots_granted')::int = 0, 'S10c slots_granted 0');
  perform pg_temp.assert_true(v_r->'clan_id' = 'null'::jsonb, 'S10d clan_id null');
  perform pg_temp.assert_true(v_r->'ancestor_cap' = 'null'::jsonb, 'S10e ancestor_cap null');
end
$s10$;

-- ═══ S11 · the pre-flight accepts the slots product ═════════════════════════
do $s11$
declare
  v_head uuid := 'e2470001-0000-4000-8000-000000000001';
  v_r    jsonb;
begin
  v_r := public.begin_play_purchase(v_head, 'slot_1');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true, 'S11a begin_play_purchase allows slot_1');
  perform pg_temp.assert_true(v_r->>'kind' = 'slots', 'S11b the pre-flight reports kind slots');
  perform pg_temp.assert_true(v_r->'credits' = 'null'::jsonb, 'S11c credits null for a slots product');

  v_r := public.begin_play_purchase(v_head, 'slot_unknown');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is false
    and v_r->>'refusal' = 'unknown_product', 'S11d an unknown product is still refused');
end
$s11$;

-- ═══ S12 · the carried cash_rail_closed gate ═════════════════════════════════
do $s12$
declare
  v_head    uuid := 'e2470001-0000-4000-8000-000000000001';
  v_a       uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_state   text;
  v_det     text;
  v_cap     smallint;
  v_n       bigint;
  v_pre     jsonb;
  v_replay  jsonb;
begin
  delete from public.rate_counters where user_id = v_head and endpoint = 'grant_play_purchase';
  update public.app_config set value = to_jsonb('2026-12-30T00:00:00Z'::timestamptz)
   where key = 'cash_rail_closed_at';
  if not found then
    insert into public.app_config (key, value) values
      ('cash_rail_closed_at', to_jsonb('2026-12-30T00:00:00Z'::timestamptz));
  end if;

  begin
    perform public.grant_play_purchase(v_head, 'slot_1', 'slot-token-head-0012', 'GPA.2470-0012',
      '2026-12-30T00:00:00Z'::timestamptz);
    v_state := null;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
  end;

  v_pre := public.grant_play_purchase(v_head, 'slot_1', 'slot-token-head-0013', 'GPA.2470-0013',
    '2026-12-29T23:59:59Z'::timestamptz);

  v_replay := public.grant_play_purchase(v_head, 'slot_1', 'slot-token-head-0001', 'GPA.2470-0001',
    '2026-12-30T00:00:00Z'::timestamptz);

  update public.app_config set value = 'null'::jsonb where key = 'cash_rail_closed_at';

  perform pg_temp.assert_true(v_state = 'P0001', 'S12a a purchase at cash_rail_closed_at → P0001');
  perform pg_temp.assert_true(v_det::jsonb->>'refusal' = 'cash_rail_closed',
    'S12b detail names cash_rail_closed');

  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 11, 'S12c the closed refusal left the cap at 10 and the pre-closed grant raised it to 11');
  select count(*) into v_n from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of('slot-token-head-0012');
  perform pg_temp.assert_true(v_n = 0, 'S12d a closed-rail refusal writes NO play_purchases row');

  perform pg_temp.assert_true((v_pre->>'granted')::boolean is true, 'S12e a purchase before the closed instant grants');
  perform pg_temp.assert_true((v_pre->>'consumable')::boolean is true, 'S12f the fresh slots receipt carries consumable true');
  perform pg_temp.assert_true((v_pre->>'consumed')::boolean is false, 'S12g the fresh slots receipt carries consumed false');
  perform pg_temp.assert_true((v_replay->>'idempotent_replay')::boolean is true,
    'S12h a replay still answers while the rail is closed');
  perform pg_temp.assert_true((v_replay->>'granted')::boolean is true, 'S12i the closed-rail replay is granted:true');
end
$s12$;

-- ═══ S13 · the carried consumable classification ════════════════════════════
do $s13$
declare
  v_head uuid := 'e2470001-0000-4000-8000-000000000001';
  v_prod public.play_products;
  v_row  public.play_purchases;
  v_r    jsonb;
begin
  select * into v_prod from public.play_products where product_id = 'slot_1';
  perform pg_temp.assert_true(v_prod.consumable is true,
    'S13a slot_1 is classified consumable (kind <> decoration)');

  v_r := public.grant_play_purchase(v_head, 'slot_1', 'slot-token-head-0013', 'GPA.2470-0013',
    '2026-12-29T23:59:59Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true, 'S13b replay of the pre-closed token');
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is true, 'S13c the replay receipt carries consumable true');
  perform pg_temp.assert_true((v_r->>'consumed')::boolean is false, 'S13d the replay receipt carries consumed false');

  select * into v_row from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of('slot-token-head-0013');
  perform pg_temp.assert_true(v_row.consumed_at is null, 'S13e the slots purchase row has consumed_at null');
end
$s13$;

-- ═══ S14 · the hardening migration — edit-path slot cap + clan-row lock ══════
do $s14a$
declare
  v_a   uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_cap smallint;
  v_def text;
begin
  update public.clans set ancestor_cap = 10 where id = v_a;
  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 10, 'S14a clan A is back at the free cap 10');

  select pg_get_functiondef('public.enforce_ancestor_cap()'::regprocedure) into v_def;
  perform pg_temp.assert_true(position('for share' in lower(v_def)) > 0,
    'S14b enforce_ancestor_cap reads clans.ancestor_cap FOR SHARE');
end
$s14a$;

do $s14b$
declare
  v_a     uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_tid   uuid;
  v_r     jsonb;
  v_ok    boolean;
  v_state text;
  v_slot  integer;
begin
  select id into v_tid from public.ancestors
   where clan_id = v_a and slot = 0 and archived_at is null;
  perform pg_temp.assert_true(v_tid is not null, 'S14c fixture: slot 0 holds a live tablet');

  perform set_config('request.jwt.claims',
    '{"sub":"e2470001-0000-4000-8000-000000000001","role":"authenticated"}', false);

  -- edit path: an explicit p_slot at the cap (11 at cap 10) is refused P0001
  set role authenticated;
  begin
    perform public.save_ancestor(v_a, 'Moved', null, null, 11::smallint, v_tid);
    v_ok := false;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v_ok := v_state = 'P0001';
  end;
  reset role;
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_ok, 'S14d an edit with p_slot 11 at cap 10 is refused P0001');
  perform pg_temp.assert_true(v_slot = 0, 'S14e the refused edit left the tablet at slot 0');

  -- edit path: p_slot null keeps the current slot
  set role authenticated;
  begin
    v_r := public.save_ancestor(v_a, 'Renamed', null, null, null, v_tid);
    v_ok := (v_r->>'slot')::int = 0 and v_r->>'surname' = 'Renamed';
  exception when others then
    v_ok := false;
  end;
  reset role;
  perform pg_temp.assert_true(v_ok, 'S14f an edit with p_slot null keeps the slot and renames the tablet');

  -- edit path: an explicit p_slot below the cap still moves the tablet
  update public.ancestors set archived_at = now()
   where clan_id = v_a and slot = 7 and archived_at is null;
  set role authenticated;
  begin
    v_r := public.save_ancestor(v_a, 'Moved', null, null, 7::smallint, v_tid);
    v_ok := (v_r->>'slot')::int = 7;
  exception when others then
    v_ok := false;
  end;
  reset role;
  perform pg_temp.assert_true(v_ok, 'S14g an edit with p_slot 7 (below the cap) moves the tablet');
  select slot into v_slot from public.ancestors where id = v_tid;
  perform pg_temp.assert_true(v_slot = 7, 'S14h the moved tablet sits at slot 7');
end
$s14b$;

-- ═══ TEARDOWN — no residue ══════════════════════════════════════════════════
do $teardown$
declare
  v_head   uuid := 'e2470001-0000-4000-8000-000000000001';
  v_mate   uuid := 'e2470002-0000-4000-8000-000000000002';
  v_elder  uuid := 'e2470003-0000-4000-8000-000000000003';
  v_member uuid := 'e2470004-0000-4000-8000-000000000004';
  v_loner  uuid := 'e2470005-0000-4000-8000-000000000005';
  v_rival  uuid := 'e2470006-0000-4000-8000-000000000006';
  v_clan_a uuid := 'e24700a0-0000-4000-8000-0000000000a0';
  v_clan_b uuid := 'e24700b0-0000-4000-8000-0000000000b0';
  v_left   bigint;
begin
  delete from public.play_purchases  where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.ledger_events   where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.inventory       where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.rate_counters   where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.integrity_flags where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from public.ancestors       where clan_id in (v_clan_a, v_clan_b);
  delete from public.clan_members    where clan_id in (v_clan_a, v_clan_b);
  delete from public.clans           where id in (v_clan_a, v_clan_b);
  delete from public.play_products   where product_id = 'slot_2';
  delete from public.profiles        where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  delete from auth.users             where id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);

  select count(*) into v_left from public.play_purchases
   where user_id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_purchases residue');
  select count(*) into v_left from public.ancestors where clan_id in (v_clan_a, v_clan_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no ancestors residue');
  select count(*) into v_left from public.clans where id in (v_clan_a, v_clan_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no clans residue');
  select count(*) into v_left from public.play_products where product_id = 'slot_2';
  perform pg_temp.assert_true(v_left = 0, 'teardown: no fixture product residue');
  select count(*) into v_left from auth.users
   where id in (v_head, v_mate, v_elder, v_member, v_loner, v_rival);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no auth.users residue');
end
$teardown$;
