-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR SLOTS — the REVOCATION branch (SCRUM-47 · SCRUM-312 Q2 = A)
--
--  Proves `supabase/migrations/20261229230000_play_revocation_slots.sql`
--  against a real database. Precondition: the seed applied (`supabase db
--  reset`), and the SCRUM-309 refund rail (`20261229160000_play_revocation.sql`)
--  plus the slots migration (`20261229220000_play_slots.sql`) are applied.
--
--    V1  revoke a slot purchase at the floor: cap 11 → 10, slots_reversed 1,
--        outcome clawed_back, no ledger row, no inventory row
--    V2  the same token again → {recorded:false, already_revoked:true}, the cap
--        and the row are untouched (idempotent)
--    V3  ⚠️ the FLOOR holds: cap 12 with 12 live ancestors revoked → cap stays
--        12 and slots_reversed is 0 (the clan never loses ancestors it holds)
--    V4  archiving tablets frees the floor: with 10 live, revoking the second
--        slot purchase lowers 12 → 11, slots_reversed 1
--    V5  a cap BELOW the floor is not raised: cap 8, 10 live → the revocation
--        leaves the cap at 8 and records slots_reversed 0
--    V6  a 2-slot product reverses 2: cap 16 → 14 with 0 live, slots_reversed 2
--    V7  a deleted clan (clan_id NULL) → slots_reversed 0, no error
--    V8  the credits branch is unchanged: credits_reversed 1000 and a
--        credit/refund ledger row, slots_reversed 0
--    V9  privileges: record_play_revocation stays service_role-only
--    V10 play_revocations.slots_reversed CHECK (>= 0)
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR_slots psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/play_revocation_slots.sql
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

-- ═══ SETUP — two fixture users, two clans ═══════════════════════════════════
do $setup$
declare
  v_head  uuid := 'e2471001-0000-4000-8000-000000000001';
  v_other uuid := 'e2471002-0000-4000-8000-000000000002';
  v_clan_a uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_clan_b uuid := 'e24710b0-0000-4000-8000-0000000000b0';
begin
  delete from public.play_revocations where user_id in (v_head, v_other);
  delete from public.play_purchases   where user_id in (v_head, v_other);
  delete from public.ledger_events    where user_id in (v_head, v_other);
  delete from public.inventory        where user_id in (v_head, v_other);
  delete from public.rate_counters    where user_id in (v_head, v_other);
  delete from public.integrity_flags  where user_id in (v_head, v_other);
  delete from public.ancestors        where clan_id in (v_clan_a, v_clan_b);
  delete from public.clan_members     where clan_id in (v_clan_a, v_clan_b);
  delete from public.clans            where id in (v_clan_a, v_clan_b);
  delete from public.play_products    where product_id = 'slot_2';
  delete from public.profiles         where user_id in (v_head, v_other);
  delete from auth.users              where id in (v_head, v_other);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_head,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-revoke-slots-head@example.invalid',  '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_other, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-revoke-slots-other@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now());

  insert into public.clans (id, name, code, created_by) values
    (v_clan_a, 'Revoke Clan A', 'CDEFGHJK', v_head),
    (v_clan_b, 'Revoke Clan B', 'DEFGHJKM', v_other);

  insert into public.clan_members (clan_id, user_id, role) values
    (v_clan_a, v_head,  'head'),
    (v_clan_b, v_other, 'head');

  insert into public.play_products (product_id, kind, credits, item_code, slots)
  values ('slot_2', 'slots', null, null, 2);

  raise notice 'setup: two fixture users, two clans, fixture product slot_2';
end
$setup$;

-- ═══ V1 · revoke a slot purchase — cap 11 → 10 ══════════════════════════════
do $v1$
declare
  v_head uuid := 'e2471001-0000-4000-8000-000000000001';
  v_a    uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_g    jsonb;
  v_r    jsonb;
  v_cap  smallint;
  v_row  public.play_revocations;
  v_n    bigint;
begin
  v_g := public.grant_play_purchase(
    v_head, 'slot_1', 'revoke-slot-token-0001', 'GPA.2471-0001', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'ancestor_cap')::int = 11, 'V1a the purchase raised the cap to 11');

  v_r := public.record_play_revocation(
    'revoke-slot-token-0001', 'rtdn', 'evt-0001', 'GPA.2471-0001', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'V1b revocation recorded');
  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'V1c outcome clawed_back');
  perform pg_temp.assert_true((v_r->>'slots_reversed')::int = 1, 'V1d receipt slots_reversed 1');
  perform pg_temp.assert_true((v_r->>'credits_reversed')::int = 0, 'V1e credits_reversed 0');

  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 10, 'V1f cap lowered 11 → 10 (floor max(10, 0))');

  select * into v_row from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of('revoke-slot-token-0001');
  perform pg_temp.assert_true(v_row.slots_reversed = 1, 'V1g the revocation row records slots_reversed 1');
  perform pg_temp.assert_true(v_row.credits_reversed = 0, 'V1h credits_reversed 0 on the row');

  select count(*) into v_n from public.ledger_events where user_id = v_head;
  perform pg_temp.assert_true(v_n = 0, 'V1i no ledger row for a slot revocation');
  select count(*) into v_n from public.inventory where user_id = v_head;
  perform pg_temp.assert_true(v_n = 0, 'V1j no inventory row for a slot revocation');
end
$v1$;

-- ═══ V2 · the same token again — idempotent no-op ═══════════════════════════
do $v2$
declare
  v_a   uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_r   jsonb;
  v_cap smallint;
  v_n   bigint;
begin
  v_r := public.record_play_revocation(
    'revoke-slot-token-0001', 'sweep', 'sweep:1700000000000', 'GPA.2471-0001', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'recorded')::boolean is false, 'V2a duplicate recorded:false');
  perform pg_temp.assert_true((v_r->>'already_revoked')::boolean is true, 'V2b already_revoked:true');
  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'V2c outcome is the recorded one');

  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 10, 'V2d the cap is unchanged (10)');
  select count(*) into v_n from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of('revoke-slot-token-0001');
  perform pg_temp.assert_true(v_n = 1, 'V2e still ONE revocation row');
end
$v2$;

-- ═══ V3 · the FLOOR holds — cap 12 with 12 live ancestors ═══════════════════
do $v3$
declare
  v_head uuid := 'e2471001-0000-4000-8000-000000000001';
  v_a    uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_g    jsonb;
  v_r    jsonb;
  v_cap  smallint;
  v_i    integer;
  v_row  public.play_revocations;
begin
  v_g := public.grant_play_purchase(
    v_head, 'slot_1', 'revoke-slot-token-0002', 'GPA.2471-0002', '2026-12-29T12:01:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'ancestor_cap')::int = 11, 'V3a cap 10 → 11');
  v_g := public.grant_play_purchase(
    v_head, 'slot_1', 'revoke-slot-token-0003', 'GPA.2471-0003', '2026-12-29T12:02:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'ancestor_cap')::int = 12, 'V3b cap 11 → 12');

  for v_i in 0..11 loop
    insert into public.ancestors (clan_id, surname, slot) values (v_a, 'A' || v_i, v_i);
  end loop;
  perform pg_temp.assert_true(
    (select count(*) from public.ancestors where clan_id = v_a and archived_at is null) = 12,
    'V3c twelve live ancestors are placed');

  v_r := public.record_play_revocation(
    'revoke-slot-token-0002', 'rtdn', 'evt-0002', 'GPA.2471-0002', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'V3d revocation recorded');
  perform pg_temp.assert_true((v_r->>'slots_reversed')::int = 0, 'V3e slots_reversed 0 — the floor held');

  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 12, 'V3f the cap STAYS 12 while 12 ancestors are live');

  select * into v_row from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of('revoke-slot-token-0002');
  perform pg_temp.assert_true(v_row.slots_reversed = 0, 'V3g the row records slots_reversed 0');
end
$v3$;

-- ═══ V4 · archiving tablets frees the floor — 12 → 11 ═══════════════════════
do $v4$
declare
  v_a   uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_r   jsonb;
  v_cap smallint;
begin
  update public.ancestors set archived_at = now()
   where clan_id = v_a and slot in (10, 11) and archived_at is null;

  v_r := public.record_play_revocation(
    'revoke-slot-token-0003', 'rtdn', 'evt-0003', 'GPA.2471-0003', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'slots_reversed')::int = 1, 'V4a with 10 live, slots_reversed 1');
  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 11, 'V4b cap 12 → 11');
end
$v4$;

-- ═══ V5 · a cap BELOW the floor is never raised ═════════════════════════════
do $v5$
declare
  v_head uuid := 'e2471001-0000-4000-8000-000000000001';
  v_a    uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_g    jsonb;
  v_r    jsonb;
  v_cap  smallint;
begin
  v_g := public.grant_play_purchase(
    v_head, 'slot_1', 'revoke-slot-token-0004', 'GPA.2471-0004', '2026-12-29T12:03:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'ancestor_cap')::int = 12, 'V5a cap 11 → 12');

  update public.clans set ancestor_cap = 8 where id = v_a;

  v_r := public.record_play_revocation(
    'revoke-slot-token-0004', 'rtdn', 'evt-0004', 'GPA.2471-0004', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'slots_reversed')::int = 0, 'V5b slots_reversed 0');
  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 8, 'V5c the cap stays 8 — a revocation never raises it');
end
$v5$;

-- ═══ V6 · a 2-slot product reverses 2 ═══════════════════════════════════════
do $v6$
declare
  v_head uuid := 'e2471001-0000-4000-8000-000000000001';
  v_a    uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_g    jsonb;
  v_r    jsonb;
  v_cap  smallint;
begin
  update public.clans set ancestor_cap = 14 where id = v_a;
  update public.ancestors set archived_at = now()
   where clan_id = v_a and archived_at is null;

  v_g := public.grant_play_purchase(
    v_head, 'slot_2', 'revoke-slot-token-0005', 'GPA.2471-0005', '2026-12-29T12:04:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'ancestor_cap')::int = 16, 'V6a cap 14 → 16 (slot_2)');

  v_r := public.record_play_revocation(
    'revoke-slot-token-0005', 'rtdn', 'evt-0005', 'GPA.2471-0005', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'slots_reversed')::int = 2, 'V6b slots_reversed 2');
  select ancestor_cap into v_cap from public.clans where id = v_a;
  perform pg_temp.assert_true(v_cap = 14, 'V6c cap 16 → 14');
end
$v6$;

-- ═══ V7 · a deleted clan — clan_id NULL, slots_reversed 0, no error ═════════
do $v7$
declare
  v_other uuid := 'e2471002-0000-4000-8000-000000000002';
  v_b     uuid := 'e24710b0-0000-4000-8000-0000000000b0';
  v_g     jsonb;
  v_r     jsonb;
begin
  v_g := public.grant_play_purchase(
    v_other, 'slot_1', 'revoke-slot-token-0006', 'GPA.2471-0006', '2026-12-29T12:05:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'ancestor_cap')::int = 11, 'V7a clan B cap 10 → 11');

  delete from public.clans where id = v_b;

  v_r := public.record_play_revocation(
    'revoke-slot-token-0006', 'rtdn', 'evt-0006', 'GPA.2471-0006', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'V7b the revocation is still recorded');
  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'V7c outcome clawed_back');
  perform pg_temp.assert_true((v_r->>'slots_reversed')::int = 0, 'V7d a deleted clan reverses 0 slots');
end
$v7$;

-- ═══ V8 · the credits branch is unchanged ═══════════════════════════════════
do $v8$
declare
  v_other uuid := 'e2471002-0000-4000-8000-000000000002';
  v_g     jsonb;
  v_r     jsonb;
  v_row   public.ledger_events;
begin
  v_g := public.grant_play_purchase(
    v_other, 'credits_1000', 'revoke-credit-token-0007', 'GPA.2471-0007', '2026-12-29T12:06:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'credits_granted')::int = 1000, 'V8a credits granted 1000');

  v_r := public.record_play_revocation(
    'revoke-credit-token-0007', 'rtdn', 'evt-0007', 'GPA.2471-0007', now(), 1, 1, 1, 0);

  perform pg_temp.assert_true((v_r->>'credits_reversed')::int = 1000, 'V8b credits_reversed 1000');
  perform pg_temp.assert_true((v_r->>'slots_reversed')::int = 0, 'V8c slots_reversed 0');

  select * into v_row from public.ledger_events
   where user_id = v_other and type = 'refund';
  perform pg_temp.assert_true(v_row.amount = -1000, 'V8d the credit/refund ledger row is −1000');
end
$v8$;

-- ═══ V9 · privileges ════════════════════════════════════════════════════════
do $v9$
declare
  v_public boolean;
begin
  perform pg_temp.assert_true(
    has_function_privilege('service_role',
      'public.record_play_revocation(text,text,text,text,timestamptz,integer,integer,integer,integer)', 'execute'),
    'V9a service_role CAN execute record_play_revocation');
  perform pg_temp.assert_true(
    not has_function_privilege('anon',
      'public.record_play_revocation(text,text,text,text,timestamptz,integer,integer,integer,integer)', 'execute'),
    'V9b anon CANNOT execute record_play_revocation');
  perform pg_temp.assert_true(
    not has_function_privilege('authenticated',
      'public.record_play_revocation(text,text,text,text,timestamptz,integer,integer,integer,integer)', 'execute'),
    'V9c authenticated CANNOT execute record_play_revocation');

  select exists (
    select 1 from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'record_play_revocation'
       and x.grantee = 0 and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false, 'V9d no PUBLIC EXECUTE entry on record_play_revocation');
end
$v9$;

-- ═══ V10 · the slots_reversed CHECK refuses a negative ══════════════════════
do $v10$
declare
  v_ok boolean := false;
begin
  begin
    insert into public.play_revocations (
      purchase_token_digest, source, outcome, slots_reversed
    ) values (pg_temp.digest_of('negative-slots-reversed-fixture-0001'), 'manual', 'no_grant_found', -1);
  exception when check_violation then v_ok := true;
  end;
  perform pg_temp.assert_true(v_ok, 'V10 a negative slots_reversed violates the CHECK');
end
$v10$;

-- ═══ TEARDOWN — no residue ══════════════════════════════════════════════════
do $teardown$
declare
  v_head  uuid := 'e2471001-0000-4000-8000-000000000001';
  v_other uuid := 'e2471002-0000-4000-8000-000000000002';
  v_clan_a uuid := 'e24710a0-0000-4000-8000-0000000000a0';
  v_left  bigint;
begin
  delete from public.play_revocations
   where user_id in (v_head, v_other)
      or purchase_token_digest = pg_temp.digest_of('negative-slots-reversed-fixture-0001');
  delete from public.play_purchases  where user_id in (v_head, v_other);
  delete from public.ledger_events   where user_id in (v_head, v_other);
  delete from public.inventory       where user_id in (v_head, v_other);
  delete from public.rate_counters   where user_id in (v_head, v_other);
  delete from public.integrity_flags where user_id in (v_head, v_other);
  delete from public.ancestors       where clan_id = v_clan_a;
  delete from public.clan_members    where user_id in (v_head, v_other);
  delete from public.clans           where created_by in (v_head, v_other);
  delete from public.play_products   where product_id = 'slot_2';
  delete from public.profiles        where user_id in (v_head, v_other);
  delete from auth.users             where id in (v_head, v_other);

  select count(*) into v_left from public.play_revocations where user_id in (v_head, v_other);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_revocations residue');
  select count(*) into v_left from public.play_purchases where user_id in (v_head, v_other);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_purchases residue');
  select count(*) into v_left from public.ancestors where clan_id = v_clan_a;
  perform pg_temp.assert_true(v_left = 0, 'teardown: no ancestors residue');
  select count(*) into v_left from auth.users where id in (v_head, v_other);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no auth.users residue');
end
$teardown$;
