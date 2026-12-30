-- ═══════════════════════════════════════════════════════════════════════════
--  THE PLAY REFUND / REVOCATION RAIL — one row per refunded token, the
--  SCRUM-311 claw-back, the revoked-token refusal, the sweep gate (SCRUM-309)
--
--  Proves `supabase/migrations/20261229160000_play_revocation.sql` against a
--  real database. Precondition: the seed applied (offerings_catalog and
--  decorations_catalog populated — `supabase db reset` runs seed.sql).
--
--    R1   grant credits_1000 then revoke (source rtdn): ONE play_revocations row
--         (outcome clawed_back, credits_reversed 1000), ONE ledger row type
--         'refund' amount -1000 (ref_type play_revocation, ref_id = the
--         revocation, actor play-revocation, reason play_refund:<product>,
--         idempotency_key playrefund-<digest>, seq = max+1), balance 0
--    R2   duplicate delivery: {recorded:false, already_revoked:true}, NO write
--    R3   a sweep-sourced revocation on a granted token; then
--         grant_play_purchase on the revoked token → 23514 purchase_revoked
--         (on the replay path — a revoked token can never replay granted:true)
--    R4   Option A partial: 1000 granted, 600 spent → credits_reversed 400,
--         balance 0, ledger refund row -400
--    R5   the spent remainder: balance 0 → credits_reversed 0 → NO ledger row,
--         balance never below 0
--    R6   no_grant_found: a token with no grant records the revocation with
--         play_purchase_id NULL / user_id NULL; duplicate is a no-op
--    R7   items: offering / bundle / decoration — the purchased copies are
--         removed (inventory.qty decremented, floor 0); an emptied equipped
--         decoration loses its slot; a second copy keeps the slot
--    R8   items floor: a copy already at qty 0 → items_reversed '{}', never < 0
--    R9   refusals: bad_purchase_token, bad_source — 22023 with refusal detail
--    P1   privileges: record_play_revocation + play_voided_sweep_token_ok are
--         service_role-only (no PUBLIC EXECUTE); grant_play_purchase still is;
--         play_revocations RLS on, select-own only, no client writes
--    V1   the Vault sweep-token gate fails closed (unset → false; wrong → false;
--         matching → true)
--    V2   the pg_cron job play-voided-sweep exists at 30 3 * * * and reads the
--         two Vault secrets by name
--    U1   the UNIQUE purchase_token_digest refuses a direct duplicate insert
--
--  HOW TO RUN (local):
--    docker exec -i supabase_db_JossPaperAR psql -U postgres -d postgres \
--      -v ON_ERROR_STOP=1 -f - < supabase/tests/play_revocation.sql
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

-- the fixture tokens — every row this file writes carries one of them
create or replace function pg_temp.fixture_digests()
returns text[] language sql immutable as $$
  select array[
    pg_temp.digest_of('play-rev-token-credits-0001'),
    pg_temp.digest_of('play-rev-token-replay-0004'),
    pg_temp.digest_of('play-rev-token-credits-partial-0002'),
    pg_temp.digest_of('play-rev-token-credits-spent-0003'),
    pg_temp.digest_of('play-rev-token-nogrant-0005'),
    pg_temp.digest_of('play-rev-token-gold-0006'),
    pg_temp.digest_of('play-rev-token-gold-floor-0007'),
    pg_temp.digest_of('play-rev-token-lanterns-0008'),
    pg_temp.digest_of('play-rev-token-lanterns-two-0010'),
    pg_temp.digest_of('play-rev-token-lanterns-b-0011'),
    pg_temp.digest_of('play-rev-token-wealth-0009')
  ];
$$;

-- ═══ SETUP — two fixture users ═══════════════════════════════════════════════
do $setup$
declare
  v_a uuid := 'e3090001-0000-4000-8000-000000000001';
  v_b uuid := 'e3090002-0000-4000-8000-000000000002';
begin
  delete from public.play_revocations where user_id in (v_a, v_b)
     or purchase_token_digest = any(pg_temp.fixture_digests());
  delete from public.play_purchases  where user_id in (v_a, v_b);
  delete from public.ledger_events   where user_id in (v_a, v_b);
  delete from public.inventory       where user_id in (v_a, v_b);
  delete from public.equipped_decorations where user_id in (v_a, v_b);
  delete from public.rate_counters   where user_id in (v_a, v_b);
  delete from public.integrity_flags where user_id in (v_a, v_b);
  delete from public.profiles        where user_id in (v_a, v_b);
  delete from auth.users             where id in (v_a, v_b);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-rev-a@example.invalid', '', now(), '{"fixture":"play-revocation"}', '{}', now(), now()),
    (v_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'play-rev-b@example.invalid', '', now(), '{"fixture":"play-revocation"}', '{}', now(), now());

  raise notice 'setup: two fixture users';
end
$setup$;

-- ═══ R1 · revoke once — credits_1000, full claw-back ════════════════════════
do $r1$
declare
  v_a     uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok   text := 'play-rev-token-credits-0001';
  v_g     jsonb;
  v_r     jsonb;
  v_rev   public.play_revocations;
  v_row   public.ledger_events;
  v_n     bigint;
  v_bal   bigint;
  v_purch uuid;
begin
  delete from public.rate_counters where user_id = v_a;

  v_g := public.grant_play_purchase(
    v_a, 'credits_1000', v_tok, 'GPA.3090-0001', '2026-12-29T12:00:00Z'::timestamptz);
  v_purch := (v_g->>'purchase_id')::uuid;

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0001', 'GPA.3090-0001', '2026-12-29T13:00:00Z'::timestamptz,
    1, 2, 1, 2);

  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'R1a recorded:true');
  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'R1b outcome clawed_back');
  perform pg_temp.assert_true((v_r->>'credits_reversed')::int = 1000, 'R1c credits_reversed 1000');
  perform pg_temp.assert_true(v_r->'items_reversed' = '[]'::jsonb, 'R1d items_reversed empty for credits');
  perform pg_temp.assert_true((v_r->>'credit_balance')::bigint = 0, 'R1e receipt credit_balance 0');
  perform pg_temp.assert_true((v_r->>'purchase_id')::uuid = v_purch, 'R1f receipt purchase_id is the grant');

  select * into v_rev from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of(v_tok);
  perform pg_temp.assert_true(v_rev.id = (v_r->>'revocation_id')::uuid, 'R1g revocation_id returned');
  perform pg_temp.assert_true(v_rev.play_purchase_id = v_purch, 'R1h revocation points at the purchase');
  perform pg_temp.assert_true(v_rev.user_id = v_a, 'R1i revocation user_id is the buyer');
  perform pg_temp.assert_true(v_rev.source = 'rtdn', 'R1j source rtdn');
  perform pg_temp.assert_true(v_rev.event_id = 'rtdn-msg-0001', 'R1k event_id is the Pub/Sub messageId');
  perform pg_temp.assert_true(v_rev.order_id = 'GPA.3090-0001', 'R1l order_id recorded');
  perform pg_temp.assert_true(v_rev.voided_time = '2026-12-29T13:00:00Z'::timestamptz, 'R1m voided_time recorded');
  perform pg_temp.assert_true(v_rev.voided_reason = 1 and v_rev.voided_source = 2
    and v_rev.refund_type = 1 and v_rev.product_type = 2, 'R1n the four integer fields recorded');
  perform pg_temp.assert_true(v_rev.outcome = 'clawed_back', 'R1o row outcome clawed_back');
  perform pg_temp.assert_true(v_rev.credits_reversed = 1000, 'R1p row credits_reversed 1000');
  perform pg_temp.assert_true(v_rev.items_reversed = '{}'::text[], 'R1q row items_reversed empty');
  perform pg_temp.assert_true(v_rev.purchase_token_digest = pg_temp.digest_of(v_tok),
    'R1r the row keys on the sha256 digest');

  -- the raw token is never stored
  select count(*) into v_n from public.play_revocations
   where event_id = v_tok or order_id = v_tok or purchase_token_digest = v_tok;
  perform pg_temp.assert_true(v_n = 0, 'R1s the raw purchase token is not stored');

  select count(*) into v_n from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_n = 2, 'R1t two credit ledger rows: the topup and the refund');

  select * into v_row from public.ledger_events
   where user_id = v_a and type = 'refund';
  perform pg_temp.assert_true(v_row.currency = 'credit', 'R1u refund row currency credit');
  perform pg_temp.assert_true(v_row.amount = -1000, 'R1v refund row amount -1000');
  perform pg_temp.assert_true(v_row.ref_type = 'play_revocation', 'R1w refund row ref_type play_revocation');
  perform pg_temp.assert_true(v_row.ref_id = v_rev.id, 'R1x refund row ref_id is the revocation id');
  perform pg_temp.assert_true(v_row.actor = 'play-revocation', 'R1y refund row actor play-revocation');
  perform pg_temp.assert_true(v_row.reason = 'play_refund:credits_1000', 'R1z refund row reason names the product');
  perform pg_temp.assert_true(v_row.idempotency_key = 'playrefund-' || pg_temp.digest_of(v_tok),
    'R1aa idempotency_key is playrefund-<sha256>');
  perform pg_temp.assert_true(v_row.seq = 2, 'R1ab refund seq is max+1 (2)');

  select coalesce((select balance from public.balances
                    where user_id = v_a and currency = 'credit'), 0) into v_bal;
  perform pg_temp.assert_true(v_bal = 0, 'R1ac credit balance is 0 after the claw-back');

  select count(*) into v_n from public.play_purchases
   where purchase_token_digest = pg_temp.digest_of(v_tok);
  perform pg_temp.assert_true(v_n = 1, 'R1ad the purchase row is kept (revoked, not deleted)');
end
$r1$;

-- ═══ R2 · a duplicate delivery is a no-op ════════════════════════════════════
do $r2$
declare
  v_a   uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok text := 'play-rev-token-credits-0001';
  v_r   jsonb;
  v_rev bigint;
  v_led bigint;
  v_bal bigint;
begin
  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0002', 'GPA.3090-0001', '2026-12-29T13:01:00Z'::timestamptz,
    null, null, null, null);

  perform pg_temp.assert_true((v_r->>'recorded')::boolean is false, 'R2a duplicate recorded:false');
  perform pg_temp.assert_true((v_r->>'already_revoked')::boolean is true, 'R2b already_revoked:true');
  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'R2c returns the existing outcome');

  select count(*) into v_rev from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of(v_tok);
  perform pg_temp.assert_true(v_rev = 1, 'R2d still ONE play_revocations row');

  select count(*) into v_led from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_led = 2, 'R2e duplicate writes NO second ledger row');

  select coalesce((select balance from public.balances
                    where user_id = v_a and currency = 'credit'), 0) into v_bal;
  perform pg_temp.assert_true(v_bal = 0, 'R2f the balance is unchanged');
end
$r2$;

-- ═══ R3 · the sweep catches a missed RTDN; a revoked token is refused ═══════
do $r3$
declare
  v_a     uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok   text := 'play-rev-token-replay-0004';
  v_g     jsonb;
  v_r     jsonb;
  v_state text;
  v_det   text;
  v_led   bigint;
  v_bal   bigint;
begin
  delete from public.rate_counters where user_id = v_a;

  v_g := public.grant_play_purchase(
    v_a, 'credits_1000', v_tok, 'GPA.3090-0004', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'granted')::boolean is true, 'R3a grant before the sweep');

  v_r := public.record_play_revocation(
    v_tok, 'sweep', 'sweep:1798554240000', 'GPA.3090-0004', '2026-12-29T13:10:00Z'::timestamptz,
    null, null, 1, 2);
  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'R3b the sweep records the revocation');
  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'R3c sweep outcome clawed_back');
  perform pg_temp.assert_true((v_r->>'credits_reversed')::int = 1000, 'R3d sweep claws back 1000');

  select count(*) into v_led from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_led = 4, 'R3e the sweep writes one refund ledger row (4 total)');

  select coalesce((select balance from public.balances
                    where user_id = v_a and currency = 'credit'), 0) into v_bal;
  perform pg_temp.assert_true(v_bal = 0, 'R3f balance 0 after the sweep claw-back');

  -- the replay path: a refunded token must NOT replay granted:true
  begin
    perform public.grant_play_purchase(
      v_a, 'credits_1000', v_tok, 'GPA.3090-0004', '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: R3g a revoked token should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '23514', 'R3g a revoked token → 23514');
    perform pg_temp.assert_true(v_det::jsonb->>'refusal' = 'purchase_revoked',
      'R3h detail names purchase_revoked');
  end;

  begin
    perform public.grant_play_purchase(
      v_a, 'credits_3000', v_tok, 'GPA.3090-0004', '2026-12-29T12:00:00Z'::timestamptz);
    raise exception '✗ FAIL: R3i a revoked token with another product should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '23514' and v_det::jsonb->>'refusal' = 'purchase_revoked',
      'R3i the revoked check runs before the payload comparison');
  end;

  select count(*) into v_led from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_led = 4, 'R3j the refused replays wrote no ledger row');
end
$r3$;

-- ═══ R4 · Option A partial — 1000 granted, 600 spent, 400 clawed back ═══════
do $r4$
declare
  v_a     uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok   text := 'play-rev-token-credits-partial-0002';
  v_g     jsonb;
  v_r     jsonb;
  v_row   public.ledger_events;
  v_bal   bigint;
  v_led   bigint;
begin
  delete from public.rate_counters where user_id = v_a;

  v_g := public.grant_play_purchase(
    v_a, 'credits_1000', v_tok, 'GPA.3090-0002', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'credit_balance')::bigint = 1000, 'R4a balance 1000 after the grant');

  insert into public.ledger_events (user_id, seq, currency, type, amount, ref_type, actor, reason)
  values (v_a,
          (select coalesce(max(seq), 0) + 1 from public.ledger_events where user_id = v_a),
          'credit', 'purchase', -600, 'play_revocation_fixture', 'fixture', 'spent 600');

  select coalesce((select balance from public.balances
                    where user_id = v_a and currency = 'credit'), 0) into v_bal;
  perform pg_temp.assert_true(v_bal = 400, 'R4b balance 400 after spending 600');

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0003', 'GPA.3090-0002', '2026-12-29T13:20:00Z'::timestamptz,
    null, null, 1, 2);
  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'R4c recorded:true');
  perform pg_temp.assert_true((v_r->>'credits_reversed')::int = 400,
    'R4d credits_reversed is the UNSPENT 400, not the granted 1000');
  perform pg_temp.assert_true((v_r->>'credit_balance')::bigint = 0, 'R4e receipt balance 0');

  select * into v_row from public.ledger_events
   where user_id = v_a and type = 'refund' and ref_id = (v_r->>'revocation_id')::uuid;
  perform pg_temp.assert_true(v_row.amount = -400, 'R4f the refund ledger row is -400');

  select count(*) into v_led from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_led = 7, 'R4g ledger rows: 4 + topup + spend + refund = 7');

  select coalesce((select balance from public.balances
                    where user_id = v_a and currency = 'credit'), 0) into v_bal;
  perform pg_temp.assert_true(v_bal = 0, 'R4h balance 0 — the spent 600 is written off');
end
$r4$;

-- ═══ R5 · fully spent → credits_reversed 0 → NO ledger row ══════════════════
do $r5$
declare
  v_a     uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok   text := 'play-rev-token-credits-spent-0003';
  v_g     jsonb;
  v_r     jsonb;
  v_rev   public.play_revocations;
  v_bal   bigint;
  v_led   bigint;
  v_row   bigint;
begin
  delete from public.rate_counters where user_id = v_a;

  v_g := public.grant_play_purchase(
    v_a, 'credits_1000', v_tok, 'GPA.3090-0003', '2026-12-29T12:00:00Z'::timestamptz);
  perform pg_temp.assert_true((v_g->>'credit_balance')::bigint = 1000, 'R5a balance 1000 after the grant');

  insert into public.ledger_events (user_id, seq, currency, type, amount, ref_type, actor, reason)
  values (v_a,
          (select coalesce(max(seq), 0) + 1 from public.ledger_events where user_id = v_a),
          'credit', 'purchase', -1000, 'play_revocation_fixture', 'fixture', 'spent all 1000');

  select count(*) into v_led from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_led = 9, 'R5b ledger rows 9 before the revocation');

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0004', 'GPA.3090-0003', '2026-12-29T13:30:00Z'::timestamptz,
    null, null, 1, 2);
  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'R5c recorded:true');
  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'R5d outcome clawed_back');
  perform pg_temp.assert_true((v_r->>'credits_reversed')::int = 0, 'R5e credits_reversed 0');

  select count(*) into v_led from public.ledger_events
   where user_id = v_a and currency = 'credit';
  perform pg_temp.assert_true(v_led = 9, 'R5f ZERO claw-back writes NO ledger row');

  select count(*) into v_row from public.ledger_events
   where user_id = v_a and idempotency_key = 'playrefund-' || pg_temp.digest_of(v_tok);
  perform pg_temp.assert_true(v_row = 0, 'R5g no refund row with the idempotency key exists');

  select * into v_rev from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of(v_tok);
  perform pg_temp.assert_true(v_rev.credits_reversed = 0, 'R5h the row records credits_reversed 0');
  perform pg_temp.assert_true(v_rev.outcome = 'clawed_back', 'R5i the row still records clawed_back');

  select coalesce((select balance from public.balances
                    where user_id = v_a and currency = 'credit'), 0) into v_bal;
  perform pg_temp.assert_true(v_bal = 0, 'R5j the balance never goes below 0');
end
$r5$;

-- ═══ R6 · no_grant_found ═════════════════════════════════════════════════════
do $r6$
declare
  v_tok text := 'play-rev-token-nogrant-0005';
  v_r   jsonb;
  v_rev public.play_revocations;
  v_n   bigint;
begin
  v_r := public.record_play_revocation(
    v_tok, 'sweep', 'sweep:1798554240000', null, '2026-12-29T13:40:00Z'::timestamptz,
    null, null, null, null);

  perform pg_temp.assert_true((v_r->>'recorded')::boolean is true, 'R6a recorded:true');
  perform pg_temp.assert_true(v_r->>'outcome' = 'no_grant_found', 'R6b outcome no_grant_found');

  select * into v_rev from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of(v_tok);
  perform pg_temp.assert_true(v_rev.play_purchase_id is null, 'R6c play_purchase_id NULL');
  perform pg_temp.assert_true(v_rev.user_id is null, 'R6d user_id NULL');
  perform pg_temp.assert_true(v_rev.outcome = 'no_grant_found', 'R6e row outcome no_grant_found');
  perform pg_temp.assert_true(v_rev.source = 'sweep', 'R6f source sweep');
  perform pg_temp.assert_true(v_rev.event_id = 'sweep:1798554240000', 'R6g event_id sweep:<ms>');
  perform pg_temp.assert_true(v_rev.credits_reversed = 0 and v_rev.items_reversed = '{}'::text[],
    'R6h nothing reversed on a no_grant_found row');

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0005', null, null, null, null, null, null);
  perform pg_temp.assert_true((v_r->>'recorded')::boolean is false
    and (v_r->>'already_revoked')::boolean is true
    and v_r->>'outcome' = 'no_grant_found',
    'R6i a later delivery of the same token is a no-op');

  select count(*) into v_n from public.play_revocations
   where purchase_token_digest = pg_temp.digest_of(v_tok);
  perform pg_temp.assert_true(v_n = 1, 'R6j still ONE row for the token');
end
$r6$;

-- ═══ R7 · items — the purchased copies are removed ══════════════════════════
do $r7a$
declare
  v_a   uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok text := 'play-rev-token-gold-0006';
  v_r   jsonb;
  v_qty int;
  v_led bigint;
begin
  delete from public.rate_counters where user_id = v_a;
  perform public.grant_play_purchase(
    v_a, 'offering_gold_bar', v_tok, 'GPA.3090-0006', '2026-12-29T12:00:00Z'::timestamptz);

  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'gold_bar';
  perform pg_temp.assert_true(v_qty = 1, 'R7a gold_bar qty 1 after the grant');

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0006', 'GPA.3090-0006', '2026-12-29T14:00:00Z'::timestamptz,
    null, null, 8, 2);

  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'R7b offering revocation outcome clawed_back');
  perform pg_temp.assert_true((v_r->>'credits_reversed')::int = 0, 'R7c an offering reverses no credits');
  perform pg_temp.assert_true(v_r->'items_reversed' = '["gold_bar"]'::jsonb,
    'R7d items_reversed names the component');

  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'gold_bar';
  perform pg_temp.assert_true(v_qty = 0, 'R7e the purchased copy is removed (qty 0)');

  select count(*) into v_led from public.ledger_events
   where user_id = v_a and ref_id = (v_r->>'revocation_id')::uuid;
  perform pg_temp.assert_true(v_led = 0, 'R7f an offering claw-back writes no ledger row');
end
$r7a$;

do $r7b$
declare
  v_a   uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok text := 'play-rev-token-wealth-0009';
  v_r   jsonb;
  v_qty int;
  v_zero int;
begin
  perform public.grant_play_purchase(
    v_a, 'offering_wealth_bundle', v_tok, 'GPA.3090-0009', '2026-12-29T12:00:00Z'::timestamptz);

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0009', 'GPA.3090-0009', '2026-12-29T14:10:00Z'::timestamptz,
    null, null, null, 2);

  perform pg_temp.assert_true(jsonb_array_length(v_r->'items_reversed') = 4,
    'R7g a bundle reverses its four components');
  perform pg_temp.assert_true((v_r->'items_reversed') ?& array['joss_paper_stack', 'gold_bar', 'smartphone', 'house'],
    'R7h items_reversed lists the four component codes');

  select count(*) into v_zero from public.inventory
   where user_id = v_a and item_code in ('joss_paper_stack', 'gold_bar', 'smartphone', 'house')
     and qty = 0;
  perform pg_temp.assert_true(v_zero = 4, 'R7i all four components are back to qty 0');

  select count(*) into v_qty from public.inventory
   where user_id = v_a and item_code = 'wealth_bundle';
  perform pg_temp.assert_true(v_qty = 0, 'R7j no wealth_bundle row was ever created');
end
$r7b$;

do $r7c$
declare
  v_a   uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok text := 'play-rev-token-lanterns-0008';
  v_r   jsonb;
  v_qty int;
  v_eq  int;
begin
  perform public.grant_play_purchase(
    v_a, 'decoration_lanterns', v_tok, 'GPA.3090-0008', '2026-12-29T12:00:00Z'::timestamptz);
  insert into public.equipped_decorations (user_id, slot, item_code)
  values (v_a, 'top_left', 'lanterns');

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0008', 'GPA.3090-0008', '2026-12-29T14:20:00Z'::timestamptz,
    null, null, null, 2);

  perform pg_temp.assert_true(v_r->'items_reversed' = '["lanterns"]'::jsonb, 'R7k lanterns reversed');
  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_qty = 0, 'R7l lanterns qty 0');
  select count(*) into v_eq from public.equipped_decorations
   where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_eq = 0, 'R7m the emptied decoration loses its equipped slot');
end
$r7c$;

do $r7d$
declare
  v_a    uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok1 text := 'play-rev-token-lanterns-0008';
  v_tok2 text := 'play-rev-token-lanterns-b-0011';
  v_tok3 text := 'play-rev-token-lanterns-two-0010';
  v_r    jsonb;
  v_qty  int;
  v_eq   int;
begin
  delete from public.rate_counters where user_id = v_a;

  -- two fresh copies of lanterns (two different purchases of the same product)
  perform public.grant_play_purchase(
    v_a, 'decoration_lanterns', v_tok2, 'GPA.3090-0011', '2026-12-29T12:00:00Z'::timestamptz);
  perform public.grant_play_purchase(
    v_a, 'decoration_lanterns', v_tok3, 'GPA.3090-0010', '2026-12-29T12:00:00Z'::timestamptz);
  insert into public.equipped_decorations (user_id, slot, item_code)
  values (v_a, 'top_right', 'lanterns');

  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_qty = 2, 'R7n two copies owned: qty 2');

  v_r := public.record_play_revocation(
    v_tok3, 'rtdn', 'rtdn-msg-0010', 'GPA.3090-0010', '2026-12-29T14:30:00Z'::timestamptz,
    null, null, null, 2);

  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_qty = 1, 'R7o revoking one purchase removes ONE copy (qty 1)');
  select count(*) into v_eq from public.equipped_decorations
   where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_eq = 1, 'R7p a decoration still owned keeps its equipped slot');
  perform pg_temp.assert_true(v_r->'items_reversed' = '["lanterns"]'::jsonb,
    'R7q items_reversed still names lanterns once');

  -- the remaining copy: revoke the second purchase too → qty 0, slot cleared
  v_r := public.record_play_revocation(
    v_tok2, 'sweep', 'sweep:1798554300000', 'GPA.3090-0011', '2026-12-29T14:31:00Z'::timestamptz,
    null, null, null, 2);
  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_qty = 0, 'R7r the last copy is removed: qty 0');
  select count(*) into v_eq from public.equipped_decorations
   where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_eq = 0, 'R7s the now-empty decoration is unequipped');

  -- the earlier token revoke is a no-op even though a later one happened
  v_r := public.record_play_revocation(
    v_tok1, 'rtdn', 'rtdn-msg-redeliver', 'GPA.3090-0008', null, null, null, null, null);
  perform pg_temp.assert_true((v_r->>'already_revoked')::boolean is true,
    'R7t re-delivering the FIRST token is a no-op (no extra decrement)');
  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'lanterns';
  perform pg_temp.assert_true(v_qty = 0, 'R7u the no-op did not push the qty below 0');
end
$r7d$;

-- ═══ R8 · items floor — a copy already at qty 0 is never pushed below 0 ══════
do $r8$
declare
  v_a   uuid := 'e3090001-0000-4000-8000-000000000001';
  v_tok text := 'play-rev-token-gold-floor-0007';
  v_r   jsonb;
  v_qty int;
begin
  delete from public.rate_counters where user_id = v_a;
  perform public.grant_play_purchase(
    v_a, 'offering_gold_bar', v_tok, 'GPA.3090-0007', '2026-12-29T12:00:00Z'::timestamptz);
  update public.inventory set qty = 0 where user_id = v_a and item_code = 'gold_bar';

  v_r := public.record_play_revocation(
    v_tok, 'rtdn', 'rtdn-msg-0007', 'GPA.3090-0007', '2026-12-29T14:40:00Z'::timestamptz,
    null, null, null, 2);

  perform pg_temp.assert_true(v_r->>'outcome' = 'clawed_back', 'R8a the revocation is still recorded');
  perform pg_temp.assert_true(v_r->'items_reversed' = '[]'::jsonb,
    'R8b nothing was reversed — the copy was already gone');
  select qty into v_qty from public.inventory where user_id = v_a and item_code = 'gold_bar';
  perform pg_temp.assert_true(v_qty = 0, 'R8c qty stays 0 (never negative)');
end
$r8$;

-- ═══ R9 · refusals — conventional SQLSTATE + refusal detail ═════════════════
do $r9$
declare
  v_tok   text := 'play-rev-token-credits-0001';
  v_state text;
  v_det   text;
  v_n     bigint;
begin
  begin
    perform public.record_play_revocation(
      'short', 'rtdn', 'rtdn-msg-bad', null, null, null, null, null, null);
    raise exception '✗ FAIL: R9a a short token should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '22023', 'R9a short token → 22023');
    perform pg_temp.assert_true(v_det::jsonb->>'refusal' = 'bad_purchase_token',
      'R9b detail names bad_purchase_token');
  end;

  begin
    perform public.record_play_revocation(
      v_tok, 'carrier-pigeon', 'rtdn-msg-bad', null, null, null, null, null, null);
    raise exception '✗ FAIL: R9c an unknown source should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    perform pg_temp.assert_true(v_state = '22023', 'R9c unknown source → 22023');
    perform pg_temp.assert_true(v_det::jsonb->>'refusal' = 'bad_source',
      'R9d detail names bad_source');
  end;

  begin
    perform public.record_play_revocation(
      null, 'rtdn', null, null, null, null, null, null, null);
    raise exception '✗ FAIL: R9e a null token should have been refused';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform pg_temp.assert_true(v_state = '22023', 'R9e null token → 22023');
  end;

  select count(*) into v_n from public.play_revocations
   where event_id in ('rtdn-msg-bad');
  perform pg_temp.assert_true(v_n = 0, 'R9f a refused call writes nothing');
end
$r9$;

-- ═══ P1 · privileges — service_role only, client read posture ═══════════════
do $p1$
declare
  v_fn     text;
  v_public boolean;
  v_n      bigint;
begin
  for v_fn in
    select unnest(array[
      'public.record_play_revocation(text,text,text,text,timestamptz,integer,integer,integer,integer)',
      'public.play_voided_sweep_token_ok(text)',
      'public.grant_play_purchase(uuid,text,text,text,timestamptz)'
    ])
  loop
    perform pg_temp.assert_true(
      has_function_privilege('service_role', v_fn, 'execute') is true,
      'P1 service_role CAN execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('anon', v_fn, 'execute') is false,
      'P1 anon CANNOT execute ' || v_fn);
    perform pg_temp.assert_true(
      has_function_privilege('authenticated', v_fn, 'execute') is false,
      'P1 authenticated CANNOT execute ' || v_fn);
  end loop;

  select exists (
    select 1
      from pg_proc p
      cross join lateral aclexplode(p.proacl) x
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('record_play_revocation', 'play_voided_sweep_token_ok')
       and x.grantee = 0
       and x.privilege_type = 'EXECUTE'
  ) into v_public;
  perform pg_temp.assert_true(v_public is false,
    'P1 no PUBLIC EXECUTE entry on the two new functions');

  select count(*) = 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'play_revocations'
     and c.relrowsecurity
  into v_public;
  perform pg_temp.assert_true(v_public is true, 'P1 play_revocations has RLS enabled');

  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_revocations', 'select') is true,
    'P1 authenticated can SELECT play_revocations (own rows via RLS)');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_revocations', 'insert') is false,
    'P1 authenticated CANNOT insert play_revocations');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_revocations', 'update') is false,
    'P1 authenticated CANNOT update play_revocations');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_revocations', 'delete') is false,
    'P1 authenticated CANNOT delete play_revocations');
  perform pg_temp.assert_true(
    has_table_privilege('authenticated', 'public.play_revocations', 'truncate') is false,
    'P1 authenticated CANNOT truncate play_revocations');
  perform pg_temp.assert_true(
    has_table_privilege('anon', 'public.play_revocations', 'select') is false,
    'P1 anon cannot SELECT play_revocations');

  select count(*) into v_n from pg_policies
   where schemaname = 'public' and tablename = 'play_revocations'
     and policyname = 'play_revocations_select_own';
  perform pg_temp.assert_true(v_n = 1, 'P1 the select-own policy exists');
end
$p1$;

-- ═══ P2 · a client reads ONLY its own revocation rows ═══════════════════════
reset role;
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e3090002-0000-4000-8000-000000000002","role":"authenticated"}', false);
do $p2a$
begin
  perform pg_temp.assert_true(
    (select count(*) from public.play_revocations) = 0,
    'P2a the other account sees ZERO revocation rows through RLS');
end
$p2a$;

select set_config('request.jwt.claims',
  '{"sub":"e3090001-0000-4000-8000-000000000001","role":"authenticated"}', false);
do $p2b$
begin
  perform pg_temp.assert_true(
    (select count(*) from public.play_revocations where outcome = 'clawed_back') >= 1,
    'P2b the owner sees its own revocation rows');
end
$p2b$;
reset role;

-- ═══ V1 · the Vault sweep-token gate fails closed ═══════════════════════════
do $v1$
declare
  v_created boolean := false;
  c_tok     constant text := 'play-voided-sweep-fixture-token-0001';
  v_exists  boolean;
begin
  select exists (select 1 from vault.secrets where name = 'play_voided_sweep_token') into v_exists;
  if not v_exists then
    perform vault.create_secret(c_tok, 'play_voided_sweep_token',
      'test fixture — deleted by supabase/tests/play_revocation.sql teardown');
    v_created := true;
  end if;

  if v_created then
    perform pg_temp.assert_true(public.play_voided_sweep_token_ok(c_tok) is true,
      'V1a the Vault token matches itself');
    perform pg_temp.assert_true(public.play_voided_sweep_token_ok('not-the-token-00000000') is false,
      'V1b a wrong token is refused');
    perform pg_temp.assert_true(public.play_voided_sweep_token_ok('') is false,
      'V1c an empty token is refused');
    perform pg_temp.assert_true(public.play_voided_sweep_token_ok(null) is false,
      'V1d a null token is refused');

    delete from vault.secrets where name = 'play_voided_sweep_token';
    perform pg_temp.assert_true(public.play_voided_sweep_token_ok(c_tok) is false,
      'V1e with the secret unset the gate fails closed');
  else
    -- a real secret is seeded in this environment: assert the wrong-token refusal only
    perform pg_temp.assert_true(public.play_voided_sweep_token_ok('not-the-token-00000000') is false,
      'V1b a wrong token is refused');
    raise notice '  · play_voided_sweep_token already seeded — the unset-secret branch was skipped';
  end if;
end
$v1$;

-- ═══ V2 · the pg_cron schedule exists and reads the two Vault names ═════════
do $v2$
declare
  v_cmd   text;
  v_sched text;
  v_n     bigint;
begin
  select count(*) into v_n from cron.job where jobname = 'play-voided-sweep';
  perform pg_temp.assert_true(v_n = 1, 'V2a exactly ONE pg_cron job named play-voided-sweep');

  select command, schedule into v_cmd, v_sched from cron.job where jobname = 'play-voided-sweep';
  perform pg_temp.assert_true(v_sched = '30 3 * * *', 'V2b the schedule is 30 3 * * * (UTC)');
  perform pg_temp.assert_true(v_cmd like '%play_voided_sweep_url%'
    and v_cmd like '%play_voided_sweep_token%',
    'V2c the job reads play_voided_sweep_url and play_voided_sweep_token from Vault');
  perform pg_temp.assert_true(v_cmd like '%net.http_post%', 'V2d the job calls net.http_post');
  perform pg_temp.assert_true(v_cmd like '%raise warning%',
    'V2e the job raises a warning when a Vault secret is missing');
end
$v2$;

-- ═══ U1 · the UNIQUE digest refuses a duplicate revocation insert ═══════════
do $u1$
begin
  begin
    insert into public.play_revocations (
      purchase_token_digest, source, outcome
    ) values (
      pg_temp.digest_of('play-rev-token-credits-0001'), 'manual', 'no_grant_found'
    );
    raise exception '✗ FAIL: U1 a duplicate purchase_token_digest should violate UNIQUE';
  exception when unique_violation then
    perform pg_temp.assert_true(true, 'U1 a duplicate revocation digest is refused (23505)');
  end;
end
$u1$;

-- ═══ TEARDOWN — no residue ═══════════════════════════════════════════════════
do $teardown$
declare
  v_a uuid := 'e3090001-0000-4000-8000-000000000001';
  v_b uuid := 'e3090002-0000-4000-8000-000000000002';
  v_left bigint;
begin
  delete from public.play_revocations where user_id in (v_a, v_b)
     or purchase_token_digest = any(pg_temp.fixture_digests());
  delete from public.play_purchases  where user_id in (v_a, v_b);
  delete from public.ledger_events   where user_id in (v_a, v_b);
  delete from public.inventory       where user_id in (v_a, v_b);
  delete from public.equipped_decorations where user_id in (v_a, v_b);
  delete from public.rate_counters   where user_id in (v_a, v_b);
  delete from public.integrity_flags where user_id in (v_a, v_b);
  delete from public.profiles        where user_id in (v_a, v_b);
  delete from auth.users             where id in (v_a, v_b);

  select count(*) into v_left from public.play_revocations
   where user_id in (v_a, v_b) or purchase_token_digest = any(pg_temp.fixture_digests());
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_revocations residue');

  select count(*) into v_left from public.play_purchases where user_id in (v_a, v_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no play_purchases residue');

  select count(*) into v_left from public.ledger_events where user_id in (v_a, v_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no ledger_events residue');

  select count(*) into v_left from public.profiles where user_id in (v_a, v_b);
  perform pg_temp.assert_true(v_left = 0, 'teardown: no profiles residue');
end
$teardown$;
