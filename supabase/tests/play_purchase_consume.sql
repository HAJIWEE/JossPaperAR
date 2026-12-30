-- ═══════════════════════════════════════════════════════════════════════════
--  THE PLAY CASH RAIL — consume for consumable products (SCRUM-285 follow-up)
--
--  Proves `supabase/migrations/20261229190000_play_purchase_consume.sql`
--  against a real database. Precondition: the seed applied (offerings_catalog
--  and decorations_catalog populated — `supabase db reset` runs seed.sql).
--
--    A1  the consumable classification: credits_*, offering_* and slot_* are
--        consumable, decoration_* are not (the generated column matches the
--        product kind)
--    B1  begin_play_purchase returns consumable:true for credits/offering and
--        consumable:false for a decoration; a fresh token is replay:false
--    C1  a fresh credits grant + consume_play_purchase records consumed_at and
--        acknowledged_at; a second call is idempotent; another account cannot
--        mark the row
--    C2  a replay of the same token reports idempotent_replay:true, consumed
--        and acknowledged true, and does not touch the balance
--    D1  begin_play_purchase serves the replay receipt BEFORE the rate limit
--        (a replay works while verify_play_purchase is exhausted)
--    E1  a FRESH token after the consume grants again (the repurchase path):
--        balance 2000, two ledger rows, two play_purchases rows
--    E2  replaying the first token again still grants nothing (one grant per token)
--    F1  the decoration path: consume_play_purchase refuses a decoration
--        (22023 not_consumable), ack_play_purchase marks it, consumed stays null
--    F2  begin replay of the decoration token reports acknowledged:true,
--        consumed:false, consumable:false
--    G1  offering_* is consumable too: a fresh token after the consume grants
--        the inventory again (qty 2)
--    H1  privileges: the four RPCs are service_role only, no PUBLIC EXECUTE;
--        the old 2-argument begin_play_purchase overload is gone
--    I1  a revoked token (play_revocations row) is refused 23514
--        purchase_revoked BEFORE the replay branch — by grant_play_purchase
--        and by begin_play_purchase (which returns no receipt)
--    I2  the closed-at gate: p_purchase_time >= app_config.cash_rail_closed_at
--        is refused P0001 cash_rail_closed (equality is closed, zero writes),
--        a purchase before the instant still grants, and a replay returns its
--        recorded receipt while the rail is closed
--    I3  rail_closed_at(text) exists and is service_role only
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/play_purchase_consume.sql
--
--  hosted: unsafe — creates and deletes fixture users and their rows.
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

-- ═══ SETUP — two fixture users ═══════════════════════════════════════════════
do $setup$
declare
  v_a uuid := 'e2850003-0000-4000-8000-000000000003';
  v_b uuid := 'e2850004-0000-4000-8000-000000000004';
begin
  delete from public.play_purchases where user_id in (v_a, v_b);
  delete from public.play_revocations where user_id in (v_a, v_b);
  delete from public.ledger_events  where user_id in (v_a, v_b);
  delete from public.inventory      where user_id in (v_a, v_b);
  delete from public.rate_counters  where user_id in (v_a, v_b);
  delete from public.integrity_flags where user_id in (v_a, v_b);
  delete from public.profiles       where user_id in (v_a, v_b);
  delete from auth.users            where id in (v_a, v_b);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-consume-a@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-consume-b@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now());

  raise notice 'setup: two fixture users (marker in raw_app_meta_data)';
end
$setup$;

-- ═══ A · the consumable classification ══════════════════════════════════════
do $a1$
declare
  v_bad bigint;
  v_consumable bigint;
  v_permanent bigint;
  v_credits boolean;
  v_offering boolean;
  v_decoration boolean;
  v_slot boolean;
begin
  select count(*) into v_bad from public.play_products
   where consumable <> (kind <> 'decoration');
  perform pg_temp.assert_true(v_bad = 0, 'A1a consumable is (kind <> decoration) on every row');

  select count(*) into v_consumable from public.play_products where consumable;
  select count(*) into v_permanent from public.play_products where not consumable;
  perform pg_temp.assert_true(v_consumable = 10, 'A1b ten consumable products (4 credits + 5 offerings + 1 slots)');
  perform pg_temp.assert_true(v_permanent = 5, 'A1c five non-consumable products (decorations)');

  select consumable into v_credits from public.play_products where product_id = 'credits_1000';
  select consumable into v_offering from public.play_products where product_id = 'offering_gold_bar';
  select consumable into v_decoration from public.play_products where product_id = 'decoration_lanterns';
  select consumable into v_slot from public.play_products where product_id = 'slot_1';
  perform pg_temp.assert_true(v_credits is true, 'A1d credits_1000 is consumable');
  perform pg_temp.assert_true(v_offering is true, 'A1e offering_gold_bar is consumable');
  perform pg_temp.assert_true(v_decoration is false, 'A1f decoration_lanterns is not consumable');
  perform pg_temp.assert_true(v_slot is true, 'A1g slot_1 is consumable');
end
$a1$;

-- ═══ B · begin_play_purchase returns the classification ═════════════════════
do $b1$
declare
  v_a   uuid := 'e2850003-0000-4000-8000-000000000003';
  v_r   jsonb;
begin
  v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-consume-token-0001');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true, 'B1a fresh credits token allowed');
  perform pg_temp.assert_true((v_r->>'replay')::boolean is false, 'B1b fresh token is replay:false');
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is true, 'B1c credits_1000 consumable:true');
  perform pg_temp.assert_true(v_r->>'kind' = 'credits', 'B1d begin returns the product kind');

  v_r := public.begin_play_purchase(v_a, 'decoration_lanterns', 'play-consume-token-0003');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true, 'B1e fresh decoration token allowed');
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is false, 'B1f decoration consumable:false');

  v_r := public.begin_play_purchase(v_a, 'offering_gold_bar', 'play-consume-token-0004');
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is true, 'B1g offering consumable:true');
end
$b1$;

-- ═══ C · credits: grant → consume → record → replay ═════════════════════════
do $c1$
declare
  v_a      uuid := 'e2850003-0000-4000-8000-000000000003';
  v_b      uuid := 'e2850004-0000-4000-8000-000000000004';
  v_token  text := 'play-consume-token-0001';
  v_r      jsonb;
  v_cons   jsonb;
  v_t1     timestamptz;
  v_t2     timestamptz;
  v_ack    timestamptz;
  v_row    public.play_purchases;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2851-0001', '2026-12-29T15:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is true, 'C1a grant receipt consumable:true');
  perform pg_temp.assert_true((v_r->>'consumed')::boolean is false, 'C1b fresh grant receipt consumed:false');

  v_cons := public.consume_play_purchase(v_a, v_token);
  perform pg_temp.assert_true((v_cons->>'found')::boolean is true, 'C1c consume finds the row');
  perform pg_temp.assert_true((v_cons->>'consumed')::boolean is true, 'C1d consume marks consumed:true');
  v_t1 := (v_cons->>'consumed_at')::timestamptz;
  v_ack := (v_cons->>'acknowledged_at')::timestamptz;
  perform pg_temp.assert_true(v_t1 is not null, 'C1e consumed_at is recorded');
  perform pg_temp.assert_true(v_ack is not null, 'C1f acknowledged_at is recorded (consuming acknowledges)');

  v_cons := public.consume_play_purchase(v_a, v_token);
  v_t2 := (v_cons->>'consumed_at')::timestamptz;
  perform pg_temp.assert_true(v_t1 = v_t2, 'C1g consume is idempotent — consumed_at is not overwritten');

  v_cons := public.consume_play_purchase(v_b, v_token);
  perform pg_temp.assert_true((v_cons->>'found')::boolean is false, 'C1h another account cannot mark the row');

  select * into v_row from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of(v_token);
  perform pg_temp.assert_true(v_row.consumed_at is not null and v_row.acknowledged_at is not null,
    'C1i the play_purchases row carries both timestamps');
end
$c1$;

do $c2$
declare
  v_a     uuid := 'e2850003-0000-4000-8000-000000000003';
  v_token text := 'play-consume-token-0001';
  v_r     jsonb;
  v_bal   bigint;
  v_ledger bigint;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2851-0001', '2026-12-29T15:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true, 'C2a same token after consume → idempotent_replay:true');
  perform pg_temp.assert_true((v_r->>'consumed')::boolean is true, 'C2b replay receipt reports consumed:true');
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true, 'C2c replay receipt reports acknowledged:true');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  select count(*) into v_ledger from public.ledger_events where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_bal = 1000, 'C2d replay does not change the balance');
  perform pg_temp.assert_true(v_ledger = 1, 'C2e replay writes no second ledger row');

  v_r := public.begin_play_purchase(v_a, 'credits_1000', v_token);
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true, 'C2f begin replay allowed:true');
  perform pg_temp.assert_true((v_r->>'replay')::boolean is true, 'C2g begin replay replay:true');
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is true, 'C2h begin replay consumable:true');
  perform pg_temp.assert_true((v_r->'receipt'->>'idempotent_replay')::boolean is true, 'C2i begin replay receipt idempotent_replay:true');
  perform pg_temp.assert_true((v_r->'receipt'->>'consumed')::boolean is true, 'C2j begin replay receipt consumed:true');
  perform pg_temp.assert_true((v_r->'receipt'->>'acknowledged')::boolean is true, 'C2k begin replay receipt acknowledged:true');
  perform pg_temp.assert_true((v_r->'receipt'->>'credits_granted')::int = 1000, 'C2l begin replay receipt credits_granted 1000');
  perform pg_temp.assert_true((v_r->'receipt'->>'credit_balance')::bigint = 1000, 'C2m begin replay receipt credit_balance 1000');
end
$c2$;

-- ═══ D · replay is served before the rate limit ═════════════════════════════
do $d1$
declare
  v_a       uuid := 'e2850003-0000-4000-8000-000000000003';
  v_i       int;
  v_r       jsonb;
  v_ok      int := 0;
  v_limited int := 0;
begin
  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';

  for v_i in 1..8 loop
    v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-consume-rate-' || lpad(v_i::text, 4, '0'));
    if (v_r->>'allowed')::boolean then
      v_ok := v_ok + 1;
    elsif v_r->>'refusal' = 'rate_limited' then
      v_limited := v_limited + 1;
    end if;
  end loop;
  perform pg_temp.assert_true(v_ok = 6, 'D1a six fresh pre-flight calls allowed in the minute');
  perform pg_temp.assert_true(v_limited = 2, 'D1b the 7th and 8th fresh calls are rate limited');

  v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-consume-token-0001');
  perform pg_temp.assert_true((v_r->>'replay')::boolean is true,
    'D1c a replay is answered while the rate limit is exhausted');
  perform pg_temp.assert_true((v_r->'receipt'->>'consumed')::boolean is true,
    'D1d the replay receipt carries the consumption state');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
end
$d1$;

-- ═══ E · a fresh token after the consume grants again ═══════════════════════
do $e1$
declare
  v_a     uuid := 'e2850003-0000-4000-8000-000000000003';
  v_r     jsonb;
  v_bal   bigint;
  v_ledger bigint;
  v_rows  bigint;
  v_cons  jsonb;
  v_pid1  uuid;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', 'play-consume-token-0002', 'GPA.2851-0002', '2026-12-29T15:05:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'E1a a fresh token after consume is granted');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is false, 'E1b the second token is not a replay');

  v_cons := public.consume_play_purchase(v_a, 'play-consume-token-0002');
  perform pg_temp.assert_true((v_cons->>'consumed')::boolean is true, 'E1c the second token is consumed');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  select count(*) into v_ledger from public.ledger_events where user_id = v_a and currency = 'credit';
  select count(*) into v_rows from public.play_purchases where user_id = v_a and kind = 'credits';
  perform pg_temp.assert_true(v_bal = 2000, 'E1d balance is 2000 after the repurchase');
  perform pg_temp.assert_true(v_ledger = 2, 'E1e two credit ledger rows exist');
  perform pg_temp.assert_true(v_rows = 2, 'E1f two play_purchases rows exist (one per token)');

  select id into v_pid1 from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of('play-consume-token-0001');
  v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-consume-token-0002');
  perform pg_temp.assert_true((v_r->>'replay')::boolean is true, 'E1g begin replay of the second token');
  perform pg_temp.assert_true((v_r->'receipt'->>'purchase_id')::uuid <> v_pid1,
    'E1h the second token replays its own play_purchases row');
  perform pg_temp.assert_true((v_r->'receipt'->>'credit_balance')::bigint = 2000,
    'E1i the replay receipt reports the new balance');
end
$e1$;

do $e2$
declare
  v_a     uuid := 'e2850003-0000-4000-8000-000000000003';
  v_r     jsonb;
  v_ledger bigint;
  v_rows  bigint;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', 'play-consume-token-0001', 'GPA.2851-0001', '2026-12-29T15:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true, 'E2a the first token is still a replay');
  select count(*) into v_ledger from public.ledger_events where user_id = v_a and currency = 'credit';
  select count(*) into v_rows from public.play_purchases where user_id = v_a and kind = 'credits';
  perform pg_temp.assert_true(v_ledger = 2, 'E2b no third ledger row from the replay');
  perform pg_temp.assert_true(v_rows = 2, 'E2c no third play_purchases row from the replay');
end
$e2$;

-- ═══ F · decorations stay acknowledge-only ═══════════════════════════════════
do $f1$
declare
  v_a     uuid := 'e2850003-0000-4000-8000-000000000003';
  v_token text := 'play-consume-token-0003';
  v_r     jsonb;
  v_state text;
  v_detail text;
  v_row   public.play_purchases;
begin
  v_r := public.grant_play_purchase(
    v_a, 'decoration_lanterns', v_token, 'GPA.2851-0003', '2026-12-29T15:10:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is false, 'F1a decoration grant consumable:false');
  perform pg_temp.assert_true((v_r->>'consumed')::boolean is false, 'F1b decoration grant consumed:false');

  begin
    perform public.consume_play_purchase(v_a, v_token);
    raise exception '✗ FAIL: F1c consuming a decoration should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '22023', 'F1c consuming a decoration → 22023');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'not_consumable',
      'F1d detail names not_consumable');
  end;

  select * into v_row from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of(v_token);
  perform pg_temp.assert_true(v_row.consumed_at is null, 'F1e the decoration row has no consumed_at');

  v_r := public.ack_play_purchase(v_a, v_token);
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true, 'F1f ack_play_purchase marks the decoration');
  select * into v_row from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of(v_token);
  perform pg_temp.assert_true(v_row.acknowledged_at is not null and v_row.consumed_at is null,
    'F1g the decoration is acknowledged and NOT consumed');
end
$f1$;

do $f2$
declare
  v_a     uuid := 'e2850003-0000-4000-8000-000000000003';
  v_token text := 'play-consume-token-0003';
  v_r     jsonb;
begin
  v_r := public.begin_play_purchase(v_a, 'decoration_lanterns', v_token);
  perform pg_temp.assert_true((v_r->>'replay')::boolean is true, 'F2a begin replay of the decoration token');
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is false, 'F2b replay consumable:false');
  perform pg_temp.assert_true((v_r->'receipt'->>'acknowledged')::boolean is true, 'F2c replay receipt acknowledged:true');
  perform pg_temp.assert_true((v_r->'receipt'->>'consumed')::boolean is false, 'F2d replay receipt consumed:false');
end
$f2$;

-- ═══ G · offerings are consumable too ═══════════════════════════════════════
do $g1$
declare
  v_a   uuid := 'e2850003-0000-4000-8000-000000000003';
  v_r   jsonb;
  v_cons jsonb;
  v_qty int;
begin
  v_r := public.grant_play_purchase(
    v_a, 'offering_gold_bar', 'play-consume-token-0004', 'GPA.2851-0004', '2026-12-29T15:15:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is true, 'G1a offering grant consumable:true');
  v_cons := public.consume_play_purchase(v_a, 'play-consume-token-0004');
  perform pg_temp.assert_true((v_cons->>'consumed')::boolean is true, 'G1b offering consume recorded');

  v_r := public.grant_play_purchase(
    v_a, 'offering_gold_bar', 'play-consume-token-0005', 'GPA.2851-0005', '2026-12-29T15:20:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is false, 'G1c a fresh offering token grants again');
  perform pg_temp.assert_true((v_r->>'consumable')::boolean is true, 'G1d the repurchase is consumable:true');

  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'gold_bar';
  perform pg_temp.assert_true(v_qty = 2, 'G1e gold_bar qty 2 after the repurchase');
end
$g1$;

-- ═══ H · privileges and the dropped 2-argument overload ═════════════════════
do $h1$
declare
  v_fn text;
  v_public boolean;
begin
  for v_fn in
    select unnest(array[
      'public.begin_play_purchase(uuid,text,text)',
      'public.grant_play_purchase(uuid,text,text,text,timestamptz)',
      'public.ack_play_purchase(uuid,text)',
      'public.consume_play_purchase(uuid,text)'
    ])
  loop
    perform pg_temp.assert_true(
      has_function_privilege('service_role', v_fn, 'execute') is true,
      'H1 service_role CAN execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('anon', v_fn, 'execute') is false,
      'H1 anon CANNOT execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('authenticated', v_fn, 'execute') is false,
      'H1 authenticated CANNOT execute ' || v_fn);
  end loop;

  select exists (
    select 1
      from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('begin_play_purchase', 'grant_play_purchase', 'ack_play_purchase', 'consume_play_purchase')
       and x.grantee = 0
       and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false, 'H1 no PUBLIC EXECUTE entry on the four RPCs');

  perform pg_temp.assert_true(
    to_regprocedure('public.begin_play_purchase(uuid,text)') is null,
    'H1 the old 2-argument begin_play_purchase overload is dropped');
  perform pg_temp.assert_true(
    to_regprocedure('public.begin_play_purchase(uuid,text,text)') is not null,
    'H1 the 3-argument begin_play_purchase exists');

  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_purchases', 'update') is false,
    'H1 authenticated cannot write consumed_at on play_purchases');

  perform pg_temp.assert_true(
    to_regprocedure('public.rail_closed_at(text)') is not null,
    'H1 rail_closed_at(text) exists');
  perform pg_temp.assert_true(
    has_function_privilege('service_role', 'public.rail_closed_at(text)', 'execute') is true,
    'H1 service_role CAN execute public.rail_closed_at(text)');
  perform pg_temp.assert_true(
    has_function_privilege('anon', 'public.rail_closed_at(text)', 'execute') is false,
    'H1 anon CANNOT execute public.rail_closed_at(text)');
  perform pg_temp.assert_true(
    has_function_privilege('authenticated', 'public.rail_closed_at(text)', 'execute') is false,
    'H1 authenticated CANNOT execute public.rail_closed_at(text)');
end
$h1$;

-- ═══ I · carried gates — revoked token + closed cash rail ═══════════════════
do $i1$
declare
  v_a      uuid := 'e2850003-0000-4000-8000-000000000003';
  v_tok    text := 'play-consume-token-0001';
  v_allow  text := 'play-consume-closed-allow-0001';
  v_deny   text := 'play-consume-closed-deny-0001';
  v_late   text := 'play-consume-closed-deny-0002';
  v_open   jsonb;
  v_state  text;
  v_det    text;
  v_r      jsonb;
  v_rows   bigint;
  v_refusal text;
  v_closed timestamptz := '2026-12-29T18:00:00Z'::timestamptz;
begin
  -- I1 · a revoked token is refused BEFORE the replay branch (it already has a grant row)
  insert into public.play_revocations (user_id, purchase_token_digest, source, outcome)
  values (v_a, pg_temp.digest_of(v_tok), 'manual', 'flagged');
  begin
    perform public.grant_play_purchase(v_a, 'credits_1000', v_tok, 'GPA.2851-0001',
      '2026-12-29T15:10:00Z'::timestamptz);
    raise exception '✗ FAIL: I1a a revoked token should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    v_refusal := case when coalesce(v_det, '') <> '' then (v_det::jsonb)->>'refusal' end;
    perform pg_temp.assert_true(v_state = '23514', 'I1a a revoked token → 23514');
    perform pg_temp.assert_true(v_refusal = 'purchase_revoked',
      'I1b detail names purchase_revoked (the revocation check precedes the replay)');
  end;

  -- I1c-I1e · the pre-flight refuses the revoked replay too (the Edge Function
  -- answers a begin replay without calling grant_play_purchase)
  begin
    v_r := public.begin_play_purchase(v_a, 'credits_1000', v_tok);
    raise exception '✗ FAIL: I1c begin_play_purchase should have refused the revoked replay';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    v_refusal := case when coalesce(v_det, '') <> '' then (v_det::jsonb)->>'refusal' end;
    perform pg_temp.assert_true(v_state = '23514',
      'I1c begin_play_purchase refuses a revoked token → 23514');
    perform pg_temp.assert_true(v_refusal = 'purchase_revoked',
      'I1d begin_play_purchase detail names purchase_revoked');
  end;
  perform pg_temp.assert_true(v_r is null,
    'I1e begin_play_purchase returned no receipt for a revoked token');

  -- I1f · a revoked digest with no grant row is refused at the pre-flight
  insert into public.play_revocations (user_id, purchase_token_digest, source, outcome)
  values (v_a, pg_temp.digest_of('play-consume-revoked-fresh-0001'), 'rtdn', 'no_grant_found');
  begin
    v_r := public.begin_play_purchase(v_a, 'credits_1000', 'play-consume-revoked-fresh-0001');
    raise exception '✗ FAIL: I1f begin_play_purchase should refuse an ungranted revoked token';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    v_refusal := case when coalesce(v_det, '') <> '' then (v_det::jsonb)->>'refusal' end;
    perform pg_temp.assert_true(v_state = '23514' and v_refusal = 'purchase_revoked',
      'I1f an ungranted revoked token is refused 23514 purchase_revoked at the pre-flight');
  end;
  delete from public.play_revocations where purchase_token_digest = pg_temp.digest_of(v_tok);
  delete from public.play_revocations where purchase_token_digest = pg_temp.digest_of('play-consume-revoked-fresh-0001');

  -- I2 · the closed-at gate
  select value into v_open from public.app_config where key = 'cash_rail_closed_at';
  update public.app_config set value = to_jsonb(v_closed), updated_at = now()
   where key = 'cash_rail_closed_at';

  begin
    begin
      perform public.grant_play_purchase(v_a, 'credits_1000', v_deny, 'GPA.2851-0002', v_closed);
      raise exception '✗ FAIL: I2a a purchase at the closed-at instant should have been refused';
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
      v_refusal := case when coalesce(v_det, '') <> '' then (v_det::jsonb)->>'refusal' end;
      perform pg_temp.assert_true(v_state = 'P0001', 'I2a purchase_time = closed_at → P0001');
      perform pg_temp.assert_true(v_refusal = 'cash_rail_closed',
        'I2b detail names cash_rail_closed (equality is closed)');
    end;

    begin
      perform public.grant_play_purchase(v_a, 'credits_1000', v_late, 'GPA.2851-0003',
        v_closed + interval '1 minute');
      raise exception '✗ FAIL: I2c a purchase after the closed-at instant should have been refused';
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
      v_refusal := case when coalesce(v_det, '') <> '' then (v_det::jsonb)->>'refusal' end;
      perform pg_temp.assert_true(v_state = 'P0001' and v_refusal = 'cash_rail_closed',
        'I2c purchase_time after closed_at → P0001 cash_rail_closed');
    end;

    select count(*) into v_rows from public.play_purchases
     where purchase_token_digest in (pg_temp.digest_of(v_deny), pg_temp.digest_of(v_late));
    perform pg_temp.assert_true(v_rows = 0, 'I2d the refused grants wrote no play_purchases row');

    v_r := public.grant_play_purchase(v_a, 'credits_1000', v_allow, 'GPA.2851-0004',
      v_closed - interval '1 second');
    perform pg_temp.assert_true((v_r->>'granted')::boolean is true
      and (v_r->>'idempotent_replay')::boolean is false,
      'I2e a purchase BEFORE the closed-at instant still grants');

    v_r := public.grant_play_purchase(v_a, 'credits_1000', v_tok, 'GPA.2851-0001',
      '2026-12-29T15:10:00Z'::timestamptz);
    perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true,
      'I2f a replay of an already-granted token returns its receipt while the rail is closed');
  exception when others then
    update public.app_config set value = coalesce(v_open, 'null'::jsonb), updated_at = now()
     where key = 'cash_rail_closed_at';
    raise;
  end;

  update public.app_config set value = coalesce(v_open, 'null'::jsonb), updated_at = now()
   where key = 'cash_rail_closed_at';
  perform pg_temp.assert_true(
    (select value from public.app_config where key = 'cash_rail_closed_at') is not distinct from coalesce(v_open, 'null'::jsonb),
    'I2g the cash_rail_closed_at knob is restored');
end
$i1$;

-- ═══ TEARDOWN — no residue ══════════════════════════════════════════════════
do $teardown$
declare
  v_a uuid := 'e2850003-0000-4000-8000-000000000003';
  v_b uuid := 'e2850004-0000-4000-8000-000000000004';
  v_left bigint;
begin
  delete from public.play_purchases where user_id in (v_a, v_b);
  delete from public.play_revocations where user_id in (v_a, v_b);
  delete from public.ledger_events  where user_id in (v_a, v_b);
  delete from public.inventory      where user_id in (v_a, v_b);
  delete from public.rate_counters  where user_id in (v_a, v_b);
  delete from public.integrity_flags where user_id in (v_a, v_b);
  delete from public.profiles       where user_id in (v_a, v_b);
  delete from auth.users            where id in (v_a, v_b);

  select count(*) into v_left
    from public.play_purchases
   where user_id in (v_a, v_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_purchases residue');
end
$teardown$;
