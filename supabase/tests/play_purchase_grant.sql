-- ═══════════════════════════════════════════════════════════════════════════
--  THE PLAY CASH RAIL — idempotent grant, refusals, privileges (SCRUM-285)
--
--  Proves `supabase/migrations/20261229140000_play_purchase_grant.sql` against
--  a real database. Precondition: the seed applied (offerings_catalog and
--  decorations_catalog populated — `supabase db reset` runs seed.sql).
--
--    A1  first grant of credits_1000: one ledger row (credit / topup / +1000),
--        balance 1000, play_purchases row, receipt granted:true replay:false
--    A2  replay of the same token: same receipt (idempotent_replay:true), still
--        ONE ledger row, balance unchanged
--    A3  replay with a different product: 22000 purchase_payload_mismatch, no
--        new ledger row
--    A4  same token by another account: 23505 purchase_token_reused, nothing
--        written for the second account (the integrity_flags insert is rolled
--        back with the raising transaction — migration header residual)
--    A5  unknown product: 22023 unknown_product, nothing written
--    A6  bad token (too short): 22023 bad_purchase_token, nothing written
--    A7  gateway price: credits come from play_products only (accrual is NOT a
--        credit movement — no extra ledger row)
--    B1  offering_gold_bar: inventory gold_bar qty 1 acquired_via purchase, no
--        ledger row
--    B2  offering_wealth_bundle: the four components granted, no wealth_bundle row
--    B3  decoration_festive_set: the four components granted, no festive_set row
--    B4  decoration_lanterns: lanterns granted
--    B5  replay of an offering token: qty stays 1
--    B6  a catalogue row whose composed_of is the EMPTY array grants the item
--        itself (purchase_item parity) — never zero items
--    C1  begin_play_purchase: product catalogue + 6/min rate limit
--    C2  grant_play_purchase: 6/min rate limit (fresh tokens), replay not limited
--    C3  the project-wide daily Play API budget: the cap bites, the refusal is
--        rate_limited, and a missing knob fails closed
--    C4  an unknown product reserves nothing from the global budget
--    D1  ack_play_purchase marks acknowledged_at once (idempotent), own row only
--    E1  privileges: the three RPCs are service_role-only (no PUBLIC EXECUTE),
--        play_products invisible to clients, play_purchases select-own only
--    E2  a client role cannot write play_purchases / play_products
--    L1  ledger invariant: credit row is type 'topup' (never 'award')
--    U1  the UNIQUE purchase_token_digest refuses a direct duplicate insert
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/play_purchase_grant.sql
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
  v_a uuid := 'e2850001-0000-4000-8000-000000000001';
  v_b uuid := 'e2850002-0000-4000-8000-000000000002';
begin
  delete from public.play_purchases where user_id in (v_a, v_b);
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
     'play-rail-a@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now()),
    (v_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-rail-b@example.invalid', '', now(), '{"fixture":"residue-test"}', '{}', now(), now());

  raise notice 'setup: two fixture users (marker in raw_app_meta_data)';
end
$setup$;

-- ═══ A · credits_1000 — grant once, replay, refusals ════════════════════════
do $a1$
declare
  v_a      uuid := 'e2850001-0000-4000-8000-000000000001';
  v_token  text := 'play-token-credits-1000-0001';
  v_r      jsonb;
  v_ledger bigint;
  v_bal    bigint;
  v_row    public.ledger_events;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2850-0001', '2026-12-29T12:00:00Z'::timestamptz);

  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'A1a receipt granted:true');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is false, 'A1b receipt idempotent_replay:false');
  perform pg_temp.assert_true(v_r->>'product_id' = 'credits_1000', 'A1c receipt product_id credits_1000');
  perform pg_temp.assert_true((v_r->>'credits_granted')::int = 1000, 'A1d receipt credits_granted 1000');
  perform pg_temp.assert_true((v_r->>'credit_balance')::bigint = 1000, 'A1e receipt credit_balance 1000');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 1, 'A1f exactly ONE credit ledger row');

  select * into v_row from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_row.type = 'topup', 'L1a ledger row type is topup (never award)');
  perform pg_temp.assert_true(v_row.amount = 1000, 'A1g ledger amount +1000');
  perform pg_temp.assert_true(v_row.actor = 'verify-play-purchase', 'A1h ledger actor is the edge function');
  perform pg_temp.assert_true(v_row.reason = 'play_purchase:credits_1000', 'A1i ledger reason names the product');
  perform pg_temp.assert_true(v_row.ref_type = 'play_purchase', 'A1j ledger ref_type play_purchase');
  perform pg_temp.assert_true(v_row.idempotency_key = 'play-' || pg_temp.digest_of(v_token),
    'A1k ledger idempotency_key is play-<sha256>');
  perform pg_temp.assert_true(v_row.ref_id = (v_r->>'purchase_id')::uuid,
    'A1l ledger ref_id is the play_purchases row');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 1000, 'A1m credit balance is 1000');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and type = 'award';
  perform pg_temp.assert_true(v_ledger = 0, 'L1b no award ledger row exists for the purchase');
end
$a1$;

do $a2$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_token text := 'play-token-credits-1000-0001';
  v_r     jsonb;
  v_ledger bigint;
  v_bal   bigint;
  v_rows  bigint;
begin
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2850-0001', '2026-12-29T12:00:00Z'::timestamptz);

  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'A2a replay granted:true');
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true, 'A2b replay idempotent_replay:true');
  perform pg_temp.assert_true((v_r->>'credits_granted')::int = 1000, 'A2c replay returns the same grant');
  perform pg_temp.assert_true((v_r->>'purchase_id') is not null, 'A2d replay returns the same purchase_id');

  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 1, 'A2e replay writes NO second ledger row');

  select count(*) into v_rows from public.play_purchases where user_id = v_a;
  perform pg_temp.assert_true(v_rows = 1, 'A2f replay writes NO second play_purchases row');

  select coalesce((select balance from public.balances where user_id = v_a and currency = 'credit'), 0)
    into v_bal;
  perform pg_temp.assert_true(v_bal = 1000, 'A2g replay does not change the balance');
end
$a2$;

do $a3$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_state text;
  v_detail text;
  v_ledger bigint;
begin
  begin
    perform public.grant_play_purchase(
      v_a, 'credits_3000', 'play-token-credits-1000-0001', 'GPA.2850-0001', '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: A3 replay with a different product should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '22000', 'A3a different product on a granted token → 22000');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'purchase_payload_mismatch',
      'A3b detail names purchase_payload_mismatch');
  end;
  select count(*) into v_ledger from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_ledger = 1, 'A3c no new ledger row after a payload mismatch');
end
$a3$;

do $a4$
declare
  v_b      uuid := 'e2850002-0000-4000-8000-000000000002';
  v_state  text;
  v_detail text;
  v_rows   bigint;
begin
  begin
    perform public.grant_play_purchase(
      v_b, 'credits_1000', 'play-token-credits-1000-0001', 'GPA.2850-0001', '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: A4 the same token for another account should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '23505', 'A4a same token, other account → 23505');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'purchase_token_reused',
      'A4b detail names purchase_token_reused');
  end;

  select count(*) into v_rows from public.play_purchases where user_id = v_b;
  perform pg_temp.assert_true(v_rows = 0, 'A4c nothing written for the second account');

  select count(*) into v_rows from public.ledger_events where user_id = v_b;
  perform pg_temp.assert_true(v_rows = 0, 'A4d no ledger row for the second account');
end
$a4$;

do $a5$
declare
  v_a      uuid := 'e2850001-0000-4000-8000-000000000001';
  v_state  text;
  v_detail text;
  v_rows   bigint;
begin
  begin
    perform public.grant_play_purchase(
      v_a, 'credits_999999', 'play-token-unknown-product-0001', 'GPA.2850-0002', '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: A5 an unknown product should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '22023', 'A5a unknown product → 22023');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'unknown_product',
      'A5b detail names unknown_product');
  end;
  select count(*) into v_rows from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of('play-token-unknown-product-0001');
  perform pg_temp.assert_true(v_rows = 0, 'A5c unknown product writes nothing');
end
$a5$;

do $a6$
declare
  v_a      uuid := 'e2850001-0000-4000-8000-000000000001';
  v_state  text;
  v_detail text;
begin
  begin
    perform public.grant_play_purchase(
      v_a, 'credits_1000', 'short', null, '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: A6 a short token should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '22023', 'A6a short token → 22023');
    perform pg_temp.assert_true(v_detail::jsonb->>'refusal' = 'bad_purchase_token',
      'A6b detail names bad_purchase_token');
  end;
end
$a6$;

-- ═══ B · offerings + decorations — inventory grants ════════════════════════
do $b1$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r     jsonb;
  v_qty   int;
  v_via   public.acquired_via;
  v_ledger bigint;
begin
  v_r := public.grant_play_purchase(
    v_a, 'offering_gold_bar', 'play-token-offering-gold-bar-0001', 'GPA.2850-0003',
    '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'B1a offering_gold_bar granted');
  perform pg_temp.assert_true(v_r->>'kind' = 'offering', 'B1b receipt kind offering');
  perform pg_temp.assert_true((v_r->>'credits_granted')::int = 0, 'B1c offering grants no credits');

  select qty, acquired_via into v_qty, v_via from public.inventory
   where user_id = v_a and item_code = 'gold_bar';
  perform pg_temp.assert_true(v_qty = 1, 'B1d inventory gold_bar qty 1');
  perform pg_temp.assert_true(v_via = 'purchase', 'B1e acquired_via purchase');

  select count(*) into v_ledger from public.ledger_events where user_id = v_a;
  perform pg_temp.assert_true(v_ledger = 1, 'B1f offering grant writes no ledger row (only the credit topup exists)');
end
$b1$;

do $b2$
declare
  v_a   uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r   jsonb;
  v_n   int;
  v_bundle int;
begin
  v_r := public.grant_play_purchase(
    v_a, 'offering_wealth_bundle', 'play-token-offering-wealth-bundle-0001', 'GPA.2850-0004',
    '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'B2a wealth bundle granted');

  select count(*) into v_n from public.inventory
   where user_id = v_a and item_code in ('joss_paper_stack', 'gold_bar', 'smartphone', 'house');
  perform pg_temp.assert_true(v_n = 4, 'B2b the four components are in inventory');

  select qty into v_bundle from public.inventory where user_id = v_a and item_code = 'wealth_bundle';
  perform pg_temp.assert_true(v_bundle is null, 'B2c no wealth_bundle inventory row is created');
end
$b2$;

do $b3$
declare
  v_a uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r jsonb;
  v_n int;
  v_set int;
begin
  v_r := public.grant_play_purchase(
    v_a, 'decoration_festive_set', 'play-token-decoration-festive-set-0001', 'GPA.2850-0005',
    '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'B3a festive set granted');
  perform pg_temp.assert_true(v_r->>'kind' = 'decoration', 'B3b receipt kind decoration');

  select count(*) into v_n from public.inventory
   where user_id = v_a and item_code in ('lanterns', 'spring_couplets', 'zhong_kui', 'door_gods');
  perform pg_temp.assert_true(v_n = 4, 'B3c the four decoration components are in inventory');

  select qty into v_set from public.inventory where user_id = v_a and item_code = 'festive_set';
  perform pg_temp.assert_true(v_set is null, 'B3d no festive_set inventory row is created');
end
$b3$;

do $b4$
declare
  v_a uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r jsonb;
  v_qty int;
begin
  v_r := public.grant_play_purchase(
    v_a, 'decoration_lanterns', 'play-token-decoration-lanterns-0001', 'GPA.2850-0006',
    '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'B4a lanterns granted');
  select qty into v_qty from public.inventory
   where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_qty = 2, 'B4b lanterns qty 2 (one from the festive set, one direct)');
end
$b4$;

do $b5$
declare
  v_a uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r jsonb;
  v_qty int;
begin
  v_r := public.grant_play_purchase(
    v_a, 'decoration_lanterns', 'play-token-decoration-lanterns-0001', 'GPA.2850-0006',
    '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true, 'B5a replay reports idempotent_replay:true');
  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_qty = 2, 'B5b replay does not increment inventory');
end
$b5$;

-- ═══ B6 · an empty composed_of grants the item itself (purchase_item parity) ═
do $b6$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r     jsonb;
  v_items jsonb;
  v_qty   int;
begin
  insert into public.offerings_catalog (code, name_en, name_zh, tier, price, composed_of)
  values ('play_rail_empty_bundle', 'Play rail empty-array fixture', '空数组夹具', 1, 10, '{}'::text[])
  on conflict (code) do update set composed_of = '{}'::text[];

  insert into public.play_products (product_id, kind, credits, item_code)
  values ('offering_play_rail_empty_bundle', 'offering', null, 'play_rail_empty_bundle')
  on conflict (product_id) do update
    set kind = excluded.kind, credits = excluded.credits, item_code = excluded.item_code;

  v_r := public.grant_play_purchase(
    v_a, 'offering_play_rail_empty_bundle', 'play-token-empty-composed-of-0001', 'GPA.2850-0090',
    '2026-12-29T12:00:00Z'::timestamptz);
  v_items := v_r->'items_granted';
  perform pg_temp.assert_true((v_r->>'granted')::boolean is true, 'B6a empty composed_of: the purchase is granted');
  perform pg_temp.assert_true(v_items = '["play_rail_empty_bundle"]'::jsonb,
    'B6b an empty composed_of grants the item itself');
  perform pg_temp.assert_true(jsonb_array_length(v_items) = 1, 'B6c exactly ONE item granted — never zero');

  select qty into v_qty from public.inventory
   where user_id = v_a and item_code = 'play_rail_empty_bundle';
  perform pg_temp.assert_true(v_qty = 1, 'B6d the item is in inventory with qty 1');
end
$b6$;

-- ═══ C1 · begin_play_purchase — catalogue + 6/min rate limit ════════════════
do $c1$
declare
  v_b      uuid := 'e2850002-0000-4000-8000-000000000002';
  v_stub   uuid := 'e2850009-0000-4000-8000-000000000009';
  v_r      jsonb;
  v_state  text;
begin
  v_r := public.begin_play_purchase(v_b, 'not_a_product');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is false, 'C1a unknown product → allowed:false');
  perform pg_temp.assert_true(v_r->>'refusal' = 'unknown_product', 'C1b unknown product refusal code');

  begin
    perform public.begin_play_purchase(v_stub, 'credits_1000');
    raise exception '✗ FAIL: C1c an actor without a profile should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = '23503', 'C1c an actor without a profile → 23503');
  end;
end
$c1$;

do $c1_rate$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r     jsonb;
  v_i     int;
  v_ok    int := 0;
  v_limited int := 0;
begin
  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';

  v_r := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true, 'C1d known product → allowed:true');
  perform pg_temp.assert_true((v_r->>'credits')::int = 1000, 'C1e begin returns the product credits');
  perform pg_temp.assert_true(v_r->>'kind' = 'credits', 'C1f begin returns the product kind');

  -- the first call above consumed 1 of the 6; five more are allowed, the 7th is refused
  for v_i in 2..8 loop
    v_r := public.begin_play_purchase(v_a, 'credits_1000');
    if (v_r->>'allowed')::boolean then
      v_ok := v_ok + 1;
    elsif v_r->>'refusal' = 'rate_limited' then
      v_limited := v_limited + 1;
    end if;
  end loop;
  perform pg_temp.assert_true(v_ok = 5, 'C1g five more calls allowed in the minute (6 total)');
  perform pg_temp.assert_true(v_limited = 2, 'C1h the 7th and 8th are rate limited');
end
$c1_rate$;

-- ═══ C2 · grant_play_purchase — 6/min rate limit, replay exempt ═════════════
do $c2$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_i     int;
  v_r     jsonb;
  v_ok    int := 0;
  v_state text;
  v_detail text;
  v_limited int := 0;
begin
  delete from public.rate_counters where user_id = v_a and endpoint = 'grant_play_purchase';

  for v_i in 1..8 loop
    begin
      v_r := public.grant_play_purchase(
        v_a, 'credits_1000', 'play-token-rate-' || lpad(v_i::text, 4, '0'), 'GPA.2850-01' || v_i,
        '2026-12-29T12:00:00Z'::timestamptz);
      v_ok := v_ok + 1;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
      if v_state = 'P0001' and v_detail::jsonb->>'refusal' = 'rate_limited' then
        v_limited := v_limited + 1;
      else
        raise;
      end if;
    end;
  end loop;
  perform pg_temp.assert_true(v_ok = 6, 'C2a six fresh grants allowed in the minute');
  perform pg_temp.assert_true(v_limited = 2, 'C2b the 7th and 8th fresh grants are rate limited');

  -- a replay is answered BEFORE the rate limit: the first token still returns its receipt
  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', 'play-token-rate-0001', 'GPA.2850-011',
    '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'idempotent_replay')::boolean is true,
    'C2c replay is served while the rate limit is exhausted');

  delete from public.rate_counters where user_id = v_a and endpoint = 'grant_play_purchase';
end
$c2$;

-- ═══ C3 · the project-wide daily Play API budget ═════════════════════════════
do $c3$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_r     jsonb;
  v_today date := public.burn_day();
  v_calls integer;
begin
  delete from public.play_api_quota where day = v_today;
  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  update public.app_config set value = '2'::jsonb, updated_at = now()
   where key = 'daily_play_api_calls';

  v_r := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true,
    'C3a the day''s first pre-flight fits a 2-call budget');

  v_r := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is false,
    'C3b the project-wide daily budget refuses the second pre-flight');
  perform pg_temp.assert_true(v_r->>'refusal' = 'rate_limited',
    'C3c the global budget refusal uses the rate_limited shape');

  select calls into v_calls from public.play_api_quota where day = v_today;
  perform pg_temp.assert_true(v_calls = 4, 'C3d both pre-flights recorded 2 reserved calls each');

  delete from public.app_config where key = 'daily_play_api_calls';
  delete from public.play_api_quota where day = v_today;
  v_r := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is false
    and v_r->>'refusal' = 'rate_limited',
    'C3e a missing budget knob refuses every pre-flight (fails closed)');

  insert into public.app_config (key, value) values ('daily_play_api_calls', '2000'::jsonb)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  delete from public.play_api_quota where day = v_today;
  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  v_r := public.begin_play_purchase(v_a, 'credits_1000');
  perform pg_temp.assert_true((v_r->>'allowed')::boolean is true,
    'C3f with the knob restored the pre-flight is allowed again');

  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  delete from public.play_api_quota where day = v_today;
end
$c3$;

-- ═══ C4 · an unknown product reserves nothing from the global budget ════════
do $c4$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_today date := public.burn_day();
  v_calls bigint;
begin
  delete from public.play_api_quota where day = v_today;
  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
  perform public.begin_play_purchase(v_a, 'not_a_product');
  select coalesce(sum(calls), 0) into v_calls from public.play_api_quota where day = v_today;
  perform pg_temp.assert_true(v_calls = 0, 'C4 an unknown product reserves no provider-call budget');
  delete from public.rate_counters where user_id = v_a and endpoint = 'verify_play_purchase';
end
$c4$;

-- ═══ D · ack_play_purchase ══════════════════════════════════════════════════
do $d1$
declare
  v_a     uuid := 'e2850001-0000-4000-8000-000000000001';
  v_b     uuid := 'e2850002-0000-4000-8000-000000000002';
  v_token text := 'play-token-credits-1000-0001';
  v_r     jsonb;
  v_first timestamptz;
  v_second timestamptz;
  v_other jsonb;
begin
  v_r := public.ack_play_purchase(v_a, v_token);
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true, 'D1a ack marks the purchase');
  v_first := (v_r->>'acknowledged_at')::timestamptz;

  v_r := public.ack_play_purchase(v_a, v_token);
  v_second := (v_r->>'acknowledged_at')::timestamptz;
  perform pg_temp.assert_true(v_first = v_second, 'D1b ack is idempotent — the timestamp is not overwritten');

  v_other := public.ack_play_purchase(v_b, v_token);
  perform pg_temp.assert_true((v_other->>'found')::boolean is false, 'D1c another account cannot ack the row');

  v_r := public.grant_play_purchase(
    v_a, 'credits_1000', v_token, 'GPA.2850-0001', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_r->>'acknowledged')::boolean is true,
    'D1d a replay receipt reports the recorded acknowledgement');
end
$d1$;

-- ═══ E · privileges — service_role only, client read posture ════════════════
do $e1$
declare
  v_fn text;
  v_row record;
  v_public boolean;
  v_n bigint;
begin
  for v_fn in
    select unnest(array[
      'public.begin_play_purchase(uuid,text,text)',
      'public.grant_play_purchase(uuid,text,text,text,timestamptz)',
      'public.ack_play_purchase(uuid,text)'
    ])
  loop
    perform pg_temp.assert_true(
      has_function_privilege('service_role', v_fn, 'execute') is true,
      'E1 service_role CAN execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('anon', v_fn, 'execute') is false,
      'E1 anon CANNOT execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('authenticated', v_fn, 'execute') is false,
      'E1 authenticated CANNOT execute ' || v_fn);
  end loop;

  select exists (
    select 1
      from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('begin_play_purchase', 'grant_play_purchase', 'ack_play_purchase')
       and x.grantee = 0
       and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false, 'E1 no PUBLIC EXECUTE entry on the three RPCs');

  select count(*) = 3
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname in ('play_products', 'play_purchases', 'play_api_quota')
     and c.relrowsecurity
  into v_public;
  perform pg_temp.assert_true(v_public is true,
    'E1 RLS is enabled on play_products, play_purchases and play_api_quota');

  for v_fn in
    select unnest(array[
      'public.play_api_daily_budget()',
      'public.play_api_quota_take(integer)'
    ])
  loop
    perform pg_temp.assert_true(
      has_function_privilege('anon', v_fn, 'execute') is false,
      'E1 anon CANNOT execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('authenticated', v_fn, 'execute') is false,
      'E1 authenticated CANNOT execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('service_role', v_fn, 'execute') is false,
      'E1 service_role has no grant on the internal helper ' || v_fn);
  end loop;

  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_api_quota', 'select') is false,
    'E1 authenticated cannot SELECT the project-wide budget counter');
  perform pg_temp.assert_true(
    has_table_privilege('anon', 'public.play_api_quota', 'select') is false,
    'E1 anon cannot SELECT the project-wide budget counter');

  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_products', 'select') is false,
    'E1 authenticated cannot SELECT play_products');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_purchases', 'select') is true,
    'E1 authenticated can SELECT play_purchases (own rows via RLS)');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_purchases', 'insert') is false,
    'E2 authenticated CANNOT insert play_purchases');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_purchases', 'update') is false,
    'E2 authenticated CANNOT update play_purchases');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_purchases', 'delete') is false,
    'E2 authenticated CANNOT delete play_purchases');
  perform pg_temp.assert_true(
    has_table_privilege('anon', 'public.play_purchases', 'select') is false,
    'E1 anon cannot SELECT play_purchases');
end
$e1$;

-- ═══ E3 · an authenticated client reads ONLY its own purchases ═══════════════
do $e3$
begin
  perform pg_temp.assert_true(
    (select count(*) from public.play_purchases) >= 1,
    'E3a the fixture account sees its own purchase rows');
end
$e3$;

reset role;
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2850002-0000-4000-8000-000000000002","role":"authenticated"}', false);
do $e3b$
begin
  perform pg_temp.assert_true(
    (select count(*) from public.play_purchases) = 0,
    'E3b the other account sees ZERO rows through RLS');
end
$e3b$;

select set_config('request.jwt.claims',
  '{"sub":"e2850001-0000-4000-8000-000000000001","role":"authenticated"}', false);
do $e3c$
begin
  perform pg_temp.assert_true(
    (select count(*) from public.play_purchases) >= 1,
    'E3c the owner sees its own rows');
end
$e3c$;
reset role;

-- ═══ U · the UNIQUE token digest refuses a duplicate insert ═════════════════
do $u1$
declare
  v_a uuid := 'e2850001-0000-4000-8000-000000000001';
  v_state text;
begin
  begin
    insert into public.play_purchases (user_id, product_id, purchase_token_digest, kind, credits_granted, purchase_time)
    values (v_a, 'credits_1000', pg_temp.digest_of('play-token-credits-1000-0001'), 'credits', 1000, now());
    raise exception '✗ FAIL: U1 a duplicate purchase_token_digest should violate UNIQUE';
  exception when unique_violation then
    v_state := '23505';
    perform pg_temp.assert_true(v_state = '23505', 'U1 duplicate purchase_token_digest is refused (23505)');
  end;
end
$u1$;

-- ═══ TEARDOWN — no residue ══════════════════════════════════════════════════
do $teardown$
declare
  v_a uuid := 'e2850001-0000-4000-8000-000000000001';
  v_b uuid := 'e2850002-0000-4000-8000-000000000002';
  v_left bigint;
begin
  delete from public.play_purchases where user_id in (v_a, v_b);
  delete from public.ledger_events  where user_id in (v_a, v_b);
  delete from public.inventory      where user_id in (v_a, v_b);
  delete from public.rate_counters  where user_id in (v_a, v_b);
  delete from public.integrity_flags where user_id in (v_a, v_b);
  delete from public.play_api_quota where day = public.burn_day();
  delete from public.play_products  where product_id = 'offering_play_rail_empty_bundle';
  delete from public.offerings_catalog where code = 'play_rail_empty_bundle';
  delete from public.profiles       where user_id in (v_a, v_b);
  delete from auth.users            where id in (v_a, v_b);

  select count(*) into v_left
    from public.play_purchases
   where user_id in (v_a, v_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_purchases residue');

  select count(*) into v_left
    from public.play_api_quota
   where day = public.burn_day();
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_api_quota residue');

  select count(*) into v_left
    from public.offerings_catalog
   where code = 'play_rail_empty_bundle';
  perform pg_temp.assert_true(v_left = 0, 'teardown: no empty-bundle catalogue fixture residue');
end
$teardown$;
