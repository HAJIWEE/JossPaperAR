-- ═══════════════════════════════════════════════════════════════════════════
--  GOOGLE PLAY REFUND / REVOCATION RAIL — the revocation record, the
--  claw-back RPC, the revoked-token refusal, the sweep token gate and the
--  nightly voided-purchases sweep schedule
--  SCRUM-309 · Sprint 6 · kanban t_13930cc0
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  SCRUM-285 built the grant half of the Play cash rail: a token is verified
--  with the Developer API and granted ONCE (grant_play_purchase). It did NOT
--  answer the other half — a refund or revocation that arrives AFTER the
--  grant. A refunded token could still be replayed for its receipt, and a
--  granted entitlement stayed forever.
--
--  SCRUM-311 (Done, owner Gwee Jia Han) settled the policy:
--    · credits — OPTION A: claw back the UNSPENT credits, floored at zero.
--      The spent remainder is written off; the balance never goes below 0.
--    · items (offerings / decorations) — remove the purchased copies:
--      decrement inventory.qty by the granted count (floor 0) and clear an
--      equipped_decorations slot that the decrement emptied.
--
--  This migration is the database half of SCRUM-309; the two Edge Functions
--  (play-rtdn — the Cloud Pub/Sub push receiver with Google OIDC verification
--  — and play-voided-sweep — the voidedpurchases.list floor) live in
--  supabase/functions/.
--
--  ── WHAT ────────────────────────────────────────────────────────────────────
--    · public.play_revocations — ONE row per refunded/revoked token, keyed on
--      the SHA-256 digest of the purchase token (UNIQUE = the idempotency key;
--      raw tokens are never stored). outcome is 'clawed_back' when a granted
--      purchase was reversed, 'no_grant_found' when the token was never
--      granted, 'flagged' is reserved and never written by this migration.
--    · public.record_play_revocation(...) — the ONE transaction that records
--      a revocation and applies the SCRUM-311 policy. SECURITY DEFINER,
--      service_role ONLY; the two Edge Functions are its only callers.
--    · public.grant_play_purchase(...) — RE-DECLARED IN FULL with ONE added
--      check: a token that has a play_revocations row is refused with
--      `23514` / refusal `purchase_revoked` BEFORE the replay branch (else a
--      refunded token would replay `granted:true`).
--    · public.play_voided_sweep_token_ok(text) — the sweep's own Vault token
--      gate, a SHA-256 digest compare that fails CLOSED (the SCRUM-267 /
--      SCRUM-275 purge-storage token pattern, on its own Vault secret).
--    · the pg_cron job `play-voided-sweep` — 03:30 UTC daily, pg_net →
--      play-voided-sweep, reading `play_voided_sweep_url` and
--      `play_voided_sweep_token` from Vault at call time (the
--      purge-storage schedule is the template).
--
--  ── HOW (the claw-back transaction) ────────────────────────────────────────
--  1 · digest the token (same encoding as grant_play_purchase; 8..4096 chars
--      else `22023` / refusal `bad_purchase_token`).
--  2 · digest already in play_revocations → return
--      {recorded:false, already_revoked:true, outcome:<existing>}, NO write.
--      A duplicate RTDN delivery and a later sweep are therefore no-ops.
--  3 · no play_purchases row → insert the revocation with
--      outcome 'no_grant_found', play_purchase_id NULL, user_id NULL.
--  4 · a granted row → take `pg_advisory_xact_lock(hashtextextended(uid, 0))`
--      (the SAME per-user lock grant_play_purchase takes), re-check the
--      revocation row, then in ONE transaction:
--        credits_reversed := least(credits_granted, greatest(credit balance, 0))
--        items_reversed   := the granted codes whose inventory.qty was > 0
--        insert play_revocations (outcome 'clawed_back')  → revocation id
--        decrement inventory.qty by 1 per reversed code (floor 0); when a
--        decrement empties a code, delete its equipped_decorations slots
--        if credits_reversed > 0 → ONE ledger row:
--          currency 'credit' · type 'refund' · amount −credits_reversed ·
--          ref_type 'play_revocation' · ref_id <revocation id> ·
--          actor 'play-revocation' · reason 'play_refund:<product_id>' ·
--          idempotency_key 'playrefund-' || digest
--      ⚠️ credits_reversed = 0 ⇒ NO ledger row: ledger_events.amount <> 0 and a
--      zero row would corrupt the balance invariant (SUM(amount)).
--  5 · seq is `max(seq) + 1` per user, read under the per-user lock — the
--      same rule grant_play_purchase uses.
--
--  ⚠️ The REVOCATION IS RECORDED BEFORE THE INVENTORY IS TOUCHED (the insert
--  returns the revocation id the ledger row needs). A concurrent duplicate is
--  absorbed by `on conflict (purchase_token_digest) do nothing` → the function
--  answers `already_revoked` and the transaction makes no other change.
--
--  ── WHEN ────────────────────────────────────────────────────────────────────
--  A NEW version number. 20261229140000_play_purchase_grant.sql and
--  20261229150000_play_purchase_budget_and_components.sql are applied by the
--  merge lane; an applied migration is never edited. This file is now the
--  LATEST definition of grant_play_purchase — any later migration that
--  replaces it (the SCRUM-299 kill switch in particular) must re-derive from
--  this body.
--
--  ── REFUSAL CONTRACT ────────────────────────────────────────────────────────
--  Same convention as grant_play_purchase (SCRUM-242): a conventional SQLSTATE
--  plus `detail = {"refusal": "<code>"}`; never provider text (SCRUM-245).
--    bad_purchase_token  22023  token shorter than 8 or longer than 4096 chars
--    bad_source          22023  p_source not in ('rtdn', 'sweep', 'manual')
--    purchase_revoked    23514  grant_play_purchase on a token with a
--                               play_revocations row
--
--  ── PRIVILEGES ──────────────────────────────────────────────────────────────
--  play_revocations: RLS on; a user may SELECT their own rows only
--  (user_id = auth.uid()); INSERT/UPDATE/DELETE/TRUNCATE revoked from public/
--  anon/authenticated. record_play_revocation() and
--  play_voided_sweep_token_ok() are SECURITY DEFINER with EXECUTE revoked from
--  public, anon, authenticated and granted to service_role ONLY.
--
--  ── OUT OF SCOPE (recorded, not silently missing) ───────────────────────────
--    · No Play credential is configured in this repo/session — the sweep's
--      Developer API call is covered by URL/call tests against a mocked API,
--      not against Google.
--    · The GCP RTDN topic + push subscription, the PLAY_RTDN_AUDIENCE /
--      PLAY_RTDN_SERVICE_ACCOUNT_EMAIL secrets, the Vault rows
--      play_voided_sweep_url / play_voided_sweep_token and the function
--      deploys are a USER handoff (doc 19 §12.65).
--    · A revocation that arrives BEFORE its grant row is committed records
--      'no_grant_found' and is never revisited — the grant row cannot be
--      revoked later because the revocation row already exists. The window is
--      the commit-to-commit gap; recorded as a residual.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · THE REVOCATION RECORD — ONE ROW PER REFUNDED TOKEN ════════════════
create table public.play_revocations (
  id                    uuid primary key default gen_random_uuid(),
  play_purchase_id      uuid references public.play_purchases (id) on delete set null,
  user_id               uuid references public.profiles (user_id) on delete set null,
  purchase_token_digest text not null unique
    check (char_length(purchase_token_digest) = 64),
  source                text not null check (source in ('rtdn', 'sweep', 'manual')),
  event_id              text,
  order_id              text,
  voided_time           timestamptz,
  voided_reason         integer,
  voided_source         integer,
  refund_type           integer,
  product_type          integer,
  outcome               text not null check (outcome in ('clawed_back', 'flagged', 'no_grant_found')),
  credits_reversed      integer not null default 0 check (credits_reversed >= 0),
  items_reversed        text[] not null default '{}',
  created_at            timestamptz not null default now()
);
create index play_revocations_user_created_idx on public.play_revocations (user_id, created_at desc);

comment on table public.play_revocations is
  'One row per refunded/revoked Google Play purchase; purchase_token_digest (sha256 hex of the Play purchase token) is the idempotency key. Written only by record_play_revocation(); a user may read their own rows. Raw tokens are never stored (SCRUM-309).';

alter table public.play_revocations enable row level security;

create policy play_revocations_select_own
  on public.play_revocations
  for select
  to authenticated
  using (user_id = auth.uid());

revoke insert, update, delete, truncate on public.play_revocations from public, anon, authenticated;
revoke all on public.play_revocations from anon;
grant select on public.play_revocations to authenticated;

-- ═══ 2 · record_play_revocation — THE ONE TRANSACTION THAT REVERSES ═════════
create or replace function public.record_play_revocation(
  p_purchase_token text,
  p_source         text,
  p_event_id       text,
  p_order_id       text,
  p_voided_time    timestamptz,
  p_voided_reason  integer,
  p_voided_source  integer,
  p_refund_type    integer,
  p_product_type   integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_credit_key        constant text := 'playrefund-';
  v_token             text := btrim(coalesce(p_purchase_token, ''));
  v_source            text := btrim(coalesce(p_source, ''));
  v_event_id          text := nullif(btrim(coalesce(p_event_id, '')), '');
  v_order_id          text := nullif(btrim(coalesce(p_order_id, '')), '');
  v_digest            text;
  v_existing          public.play_revocations;
  v_purchase          public.play_purchases;
  v_uid               uuid;
  v_revocation_id     uuid;
  v_credits_reversed  integer := 0;
  v_items_reversed    text[] := '{}';
  v_balance           bigint := 0;
  v_item              text;
  v_qty               integer;
  v_seq               bigint;
begin
  if char_length(v_token) < 8 or char_length(v_token) > 4096 then
    raise exception 'purchase token must be 8..4096 characters' using errcode = '22023',
      detail = json_build_object('refusal', 'bad_purchase_token')::text;
  end if;
  if v_source not in ('rtdn', 'sweep', 'manual') then
    raise exception 'unknown revocation source' using errcode = '22023',
      detail = json_build_object('refusal', 'bad_source')::text;
  end if;

  v_digest := encode(extensions.digest(v_token, 'sha256'), 'hex');

  -- ── 1 · ONE ROW PER TOKEN — a duplicate delivery or sweep is a no-op ───────
  select * into v_existing from public.play_revocations
   where purchase_token_digest = v_digest;
  if found then
    return jsonb_build_object(
      'recorded',        false,
      'already_revoked', true,
      'outcome',         v_existing.outcome
    );
  end if;

  -- ── 2 · NO GRANT ON RECORD — record the revocation and stop ────────────────
  select * into v_purchase from public.play_purchases
   where purchase_token_digest = v_digest;
  if not found then
    insert into public.play_revocations (
      purchase_token_digest, source, event_id, order_id, voided_time,
      voided_reason, voided_source, refund_type, product_type, outcome
    ) values (
      v_digest, v_source, v_event_id, v_order_id, p_voided_time,
      p_voided_reason, p_voided_source, p_refund_type, p_product_type, 'no_grant_found'
    )
    on conflict (purchase_token_digest) do nothing
    returning id into v_revocation_id;

    if v_revocation_id is null then
      select * into v_existing from public.play_revocations
       where purchase_token_digest = v_digest;
      return jsonb_build_object(
        'recorded',        false,
        'already_revoked', true,
        'outcome',         v_existing.outcome
      );
    end if;

    return jsonb_build_object(
      'recorded',      true,
      'outcome',       'no_grant_found',
      'revocation_id', v_revocation_id
    );
  end if;

  -- ── 3 · A GRANTED PURCHASE — the SCRUM-311 claw-back ───────────────────────
  v_uid := v_purchase.user_id;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  -- re-checked under the per-user lock: a concurrent delivery may have won
  select * into v_existing from public.play_revocations
   where purchase_token_digest = v_digest;
  if found then
    return jsonb_build_object(
      'recorded',        false,
      'already_revoked', true,
      'outcome',         v_existing.outcome
    );
  end if;

  -- credits — Option A: claw back the UNSPENT credits, floored at zero
  select coalesce((select balance from public.balances
                    where user_id = v_uid and currency = 'credit'), 0) into v_balance;
  v_credits_reversed := least(v_purchase.credits_granted::bigint, greatest(v_balance, 0))::integer;

  -- items — the granted codes whose inventory.qty is above zero
  for v_item in
    select distinct c from unnest(coalesce(v_purchase.items_granted, '{}'::text[])) as c
  loop
    if exists (select 1 from public.inventory
                where user_id = v_uid and item_code = v_item and qty > 0) then
      v_items_reversed := array_append(v_items_reversed, v_item);
    end if;
  end loop;

  -- the revocation row first — it carries the id the ledger row refers to
  insert into public.play_revocations (
    play_purchase_id, user_id, purchase_token_digest, source, event_id, order_id,
    voided_time, voided_reason, voided_source, refund_type, product_type,
    outcome, credits_reversed, items_reversed
  ) values (
    v_purchase.id, v_uid, v_digest, v_source, v_event_id, v_order_id,
    p_voided_time, p_voided_reason, p_voided_source, p_refund_type, p_product_type,
    'clawed_back', v_credits_reversed, v_items_reversed
  )
  on conflict (purchase_token_digest) do nothing
  returning id into v_revocation_id;

  if v_revocation_id is null then
    select * into v_existing from public.play_revocations
     where purchase_token_digest = v_digest;
    return jsonb_build_object(
      'recorded',        false,
      'already_revoked', true,
      'outcome',         v_existing.outcome
    );
  end if;

  -- remove the purchased copies (floor 0); an emptied decoration is unequipped
  foreach v_item in array v_items_reversed loop
    update public.inventory
       set qty = greatest(qty - 1, 0)
     where user_id = v_uid and item_code = v_item
    returning qty into v_qty;

    if v_qty = 0 then
      delete from public.equipped_decorations
       where user_id = v_uid and item_code = v_item;
    end if;
  end loop;

  -- the ledger row ONLY when credits actually move (a 0 row is impossible)
  if v_credits_reversed > 0 then
    select coalesce(max(seq), 0) + 1 into v_seq
      from public.ledger_events where user_id = v_uid;
    insert into public.ledger_events (
      user_id, seq, currency, type, amount, ref_type, ref_id, actor, reason, idempotency_key
    ) values (
      v_uid, v_seq, 'credit', 'refund', -v_credits_reversed, 'play_revocation', v_revocation_id,
      'play-revocation', 'play_refund:' || v_purchase.product_id, c_credit_key || v_digest
    );
  end if;

  select coalesce((select balance from public.balances
                    where user_id = v_uid and currency = 'credit'), 0) into v_balance;

  return jsonb_build_object(
    'recorded',         true,
    'outcome',          'clawed_back',
    'revocation_id',    v_revocation_id,
    'purchase_id',      v_purchase.id,
    'product_id',       v_purchase.product_id,
    'credits_reversed', v_credits_reversed,
    'items_reversed',   to_jsonb(v_items_reversed),
    'credit_balance',   v_balance
  );
end;
$$;

comment on function public.record_play_revocation(text, text, text, text, timestamptz, integer, integer, integer, integer) is
  'Records a Play refund/revocation once per token (UNIQUE purchase_token_digest) and applies the SCRUM-311 policy: credits clawed back to the unspent balance (ledger credit/refund row, floored at zero, no row when zero), purchased item copies decremented from inventory (floor 0) with an emptied decoration unequipped. SECURITY DEFINER, service_role only — play-rtdn and play-voided-sweep are its only callers (SCRUM-309).';

revoke execute on function public.record_play_revocation(text, text, text, text, timestamptz, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_play_revocation(text, text, text, text, timestamptz, integer, integer, integer, integer)
  to service_role;

-- ═══ 3 · grant_play_purchase — RE-DECLARED with the purchase_revoked check ══
-- The body below is the 20261229150000 definition plus ONE added check: a
-- token with a play_revocations row is refused BEFORE the replay branch.
create or replace function public.grant_play_purchase(
  p_actor           uuid,
  p_product_id      text,
  p_purchase_token  text,
  p_order_id        text,
  p_purchase_time   timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_per_min    constant integer := 6;
  c_credit_key constant text := 'play-';
  v_uid        uuid := p_actor;
  v_product_id text := btrim(coalesce(p_product_id, ''));
  v_token      text := btrim(coalesce(p_purchase_token, ''));
  v_order_id   text := nullif(btrim(coalesce(p_order_id, '')), '');
  v_digest     text;
  v_product    public.play_products;
  v_existing   public.play_purchases;
  v_purchase_id uuid;
  v_items      text[];
  v_seq        bigint;
  v_balance    bigint;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501',
      detail = json_build_object('refusal', 'not_signed_in')::text;
  end if;
  if not exists (select 1 from public.profiles where user_id = v_uid) then
    raise exception 'no profile for actor %', v_uid using errcode = '23503';
  end if;
  if p_purchase_time is null then
    raise exception 'purchase_time is required' using errcode = '22023',
      detail = json_build_object('refusal', 'bad_purchase_token')::text;
  end if;
  if char_length(v_token) < 8 or char_length(v_token) > 4096 then
    raise exception 'purchase token must be 8..4096 characters' using errcode = '22023',
      detail = json_build_object('refusal', 'bad_purchase_token')::text;
  end if;

  v_digest := encode(extensions.digest(v_token, 'sha256'), 'hex');

  -- ── 0 · A REVOKED TOKEN IS REFUSED — before the replay branch ──────────────
  if exists (select 1 from public.play_revocations where purchase_token_digest = v_digest) then
    raise exception 'this purchase was refunded or revoked' using errcode = '23514',
      detail = json_build_object('refusal', 'purchase_revoked')::text;
  end if;

  -- ── 1 · REPLAY FIRST (before the rate limit and before the product lookup) ──
  select * into v_existing from public.play_purchases
   where purchase_token_digest = v_digest;
  if found then
    if v_existing.user_id <> v_uid then
      insert into public.integrity_flags (user_id, signal, severity, evidence)
      values (v_uid, 'purchase_token_reuse', 3,
              jsonb_build_object('product_id', v_existing.product_id, 'owner', v_existing.user_id));
      raise exception 'purchase token already granted to another account' using errcode = '23505',
        detail = json_build_object('refusal', 'purchase_token_reused')::text;
    end if;
    if v_existing.product_id <> v_product_id then
      insert into public.integrity_flags (user_id, signal, severity, evidence)
      values (v_uid, 'purchase_payload_mismatch', 3,
              jsonb_build_object('recorded_product', v_existing.product_id,
                                 'presented_product', v_product_id));
      raise exception 'purchase token was granted for a different product' using errcode = '22000',
        detail = json_build_object('refusal', 'purchase_payload_mismatch')::text;
    end if;
    select coalesce((select balance from public.balances
                      where user_id = v_uid and currency = 'credit'), 0) into v_balance;
    return jsonb_build_object(
      'granted',          true,
      'idempotent_replay', true,
      'purchase_id',      v_existing.id,
      'product_id',       v_existing.product_id,
      'kind',             v_existing.kind,
      'credits_granted',  v_existing.credits_granted,
      'items_granted',    to_jsonb(v_existing.items_granted),
      'order_id',         v_existing.order_id,
      'purchase_time',    v_existing.purchase_time,
      'acknowledged',     v_existing.acknowledged_at is not null,
      'credit_balance',   v_balance
    );
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  if not public.rate_limit_allow(v_uid, 'grant_play_purchase', c_per_min) then
    raise exception 'the cash rail is busy — try again in a moment' using errcode = 'P0001',
      detail = json_build_object('refusal', 'rate_limited')::text;
  end if;

  -- ── 2 · the product, against the server catalogue ──────────────────────────
  select * into v_product from public.play_products
   where product_id = v_product_id and active;
  if not found then
    raise exception 'unknown play product: %', v_product_id using errcode = '22023',
      detail = json_build_object('refusal', 'unknown_product', 'product_id', v_product_id)::text;
  end if;

  -- ── 3 · the entitlement parts (bundles grant their components) ─────────────
  if v_product.kind = 'credits' then
    v_items := '{}'::text[];
  elsif v_product.kind = 'offering' then
    select coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code]) into v_items
      from public.offerings_catalog c where c.code = v_product.item_code;
    if v_items is null then
      raise exception 'offering % is not in offerings_catalog', v_product.item_code using errcode = '22023',
        detail = json_build_object('refusal', 'unknown_product', 'product_id', v_product_id)::text;
    end if;
  else
    select coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code]) into v_items
      from public.decorations_catalog c where c.code = v_product.item_code;
    if v_items is null then
      raise exception 'decoration % is not in decorations_catalog', v_product.item_code using errcode = '22023',
        detail = json_build_object('refusal', 'unknown_product', 'product_id', v_product_id)::text;
    end if;
  end if;

  -- ── 4 · the grant record — the UNIQUE digest claims the token ──────────────
  begin
    insert into public.play_purchases (
      user_id, product_id, purchase_token_digest, order_id, kind,
      credits_granted, items_granted, purchase_time
    ) values (
      v_uid, v_product.product_id, v_digest, v_order_id, v_product.kind,
      coalesce(v_product.credits, 0), coalesce(v_items, '{}'::text[]), p_purchase_time
    ) returning id into v_purchase_id;
  exception when unique_violation then
    -- a concurrent request granted the same token first: answer with its receipt
    select * into v_existing from public.play_purchases
     where purchase_token_digest = v_digest;
    if v_existing.user_id <> v_uid then
      insert into public.integrity_flags (user_id, signal, severity, evidence)
      values (v_uid, 'purchase_token_reuse', 3,
              jsonb_build_object('product_id', v_existing.product_id, 'owner', v_existing.user_id));
      raise exception 'purchase token already granted to another account' using errcode = '23505',
        detail = json_build_object('refusal', 'purchase_token_reused')::text;
    end if;
    if v_existing.product_id <> v_product_id then
      raise exception 'purchase token was granted for a different product' using errcode = '22000',
        detail = json_build_object('refusal', 'purchase_payload_mismatch')::text;
    end if;
    select coalesce((select balance from public.balances
                      where user_id = v_uid and currency = 'credit'), 0) into v_balance;
    return jsonb_build_object(
      'granted',          true,
      'idempotent_replay', true,
      'purchase_id',      v_existing.id,
      'product_id',       v_existing.product_id,
      'kind',             v_existing.kind,
      'credits_granted',  v_existing.credits_granted,
      'items_granted',    to_jsonb(v_existing.items_granted),
      'order_id',         v_existing.order_id,
      'purchase_time',    v_existing.purchase_time,
      'acknowledged',     v_existing.acknowledged_at is not null,
      'credit_balance',   v_balance
    );
  end;

  -- ── 5 · the entitlement ─────────────────────────────────────────────────────
  if v_product.kind = 'credits' then
    select coalesce(max(seq), 0) + 1 into v_seq
      from public.ledger_events where user_id = v_uid;
    insert into public.ledger_events (
      user_id, seq, currency, type, amount, ref_type, ref_id, actor, reason, idempotency_key
    ) values (
      v_uid, v_seq, 'credit', 'topup', v_product.credits, 'play_purchase', v_purchase_id,
      'verify-play-purchase', 'play_purchase:' || v_product.product_id, c_credit_key || v_digest
    );
  else
    insert into public.inventory (user_id, item_code, qty, acquired_via)
    select v_uid, c, 1, 'purchase'
      from (select distinct unnest(v_items) as c) parts
    on conflict (user_id, item_code) do update set qty = public.inventory.qty + 1;
  end if;

  select coalesce((select balance from public.balances
                    where user_id = v_uid and currency = 'credit'), 0) into v_balance;
  return jsonb_build_object(
    'granted',          true,
    'idempotent_replay', false,
    'purchase_id',      v_purchase_id,
    'product_id',       v_product.product_id,
    'kind',             v_product.kind,
    'credits_granted',  coalesce(v_product.credits, 0),
    'items_granted',    to_jsonb(coalesce(v_items, '{}'::text[])),
    'order_id',         v_order_id,
    'purchase_time',    p_purchase_time,
    'acknowledged',     false,
    'credit_balance',   v_balance
  );
end;
$$;

comment on function public.grant_play_purchase(uuid, text, text, text, timestamptz) is
  'The ONE transaction that grants a Play cash purchase: a token with a play_revocations row is refused (23514 purchase_revoked) BEFORE the replay branch; otherwise idempotent on the SHA-256 digest of the purchase token (replay returns the recorded receipt), priced from play_products only, writes one credit topup ledger row for credits or the inventory grant for offerings/decorations (a bundle grants its composed_of components; an empty composed_of grants the item itself, matching purchase_item). SECURITY DEFINER, service_role only — the verify-play-purchase Edge Function is its only caller (SCRUM-285, SCRUM-309).';

revoke execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  to service_role;

-- ═══ 4 · the sweep's own Vault token gate — fail closed, digest compare ═════
create or replace function public.play_voided_sweep_token_ok(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_expected text := (
    select decrypted_secret from vault.decrypted_secrets
     where name = 'play_voided_sweep_token'
  );
begin
  if v_expected is null or p_token is null or p_token = '' then
    return false;
  end if;
  return extensions.digest(p_token, 'sha256') = extensions.digest(v_expected, 'sha256');
end;
$$;

comment on function public.play_voided_sweep_token_ok(text) is
  'The voided-purchases sweep''s own credential: compares SHA-256 digests of the presented token and the Vault secret play_voided_sweep_token. SECURITY DEFINER because the token is never client-readable, and execute is revoked from anon/authenticated so it cannot be probed from a browser. Fails CLOSED when the secret is unset. SCRUM-309 (the SCRUM-267/275 purge-storage pattern).';

revoke all on function public.play_voided_sweep_token_ok(text) from public, anon, authenticated;
grant execute on function public.play_voided_sweep_token_ok(text) to service_role;

-- ═══ 5 · THE NIGHTLY SCHEDULE — pg_cron → pg_net → play-voided-sweep ════════
-- The two Vault rows are created ONCE per environment, out of band:
--     select vault.create_secret('https://<ref>.supabase.co/functions/v1/play-voided-sweep',
--                               'play_voided_sweep_url');
--     select vault.create_secret(encode(gen_random_bytes(32), 'hex'),
--                               'play_voided_sweep_token');
-- Unset, the job RAISES A WARNING every night rather than passing quietly.
create extension if not exists pg_net;

select cron.schedule(
  'play-voided-sweep',
  '30 3 * * *',
  $job$
  do $sweep$
  declare
    v_url   text := (select decrypted_secret from vault.decrypted_secrets
                      where name = 'play_voided_sweep_url');
    v_token text := (select decrypted_secret from vault.decrypted_secrets
                      where name = 'play_voided_sweep_token');
  begin
    -- LOUD, NOT SILENT. Either secret missing means the sweep cannot run, and a
    -- warning lands in `cron.job_run_details` — which is read when a refund is
    -- questioned. Silence here would let a refunded entitlement outlive the refund
    -- with every dashboard green.
    if v_url is null or v_token is null then
      raise warning 'play-voided-sweep is DISABLED: vault secret % is missing',
        case when v_url is null then 'play_voided_sweep_url' else 'play_voided_sweep_token' end;
      return;
    end if;

    perform net.http_post(
      url     := v_url,
      headers := jsonb_build_object(
                   'Content-Type',  'application/json',
                   'Authorization', 'Bearer ' || v_token
                 ),
      body    := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  end
  $sweep$;
  $job$
);

comment on extension pg_cron is
  'Eleven jobs: the league roll (weekly-roll, SCRUM-11), the stale-job sweep '
  '(stale-cartoonize-sweep, SCRUM-126), the five retention purges promised by doc 13 §2 '
  '(SCRUM-250) — purge-rate-counters 24 h · purge-cell-burns 90 d · purge-devices 90 d · '
  'purge-integrity-flags 12 m · purge-raw-captures 7 d — the storage drain '
  '(purge-storage-drain, SCRUM-267) that erases the bytes those purges can only queue, '
  'the hourly ai-tripwire-signal (SCRUM-270) that surfaces an unacknowledged '
  'AI-budget-drain aggregate while the day is still burning, its 2-day bucket purge '
  '(purge-ai-abuse-buckets), and the play-voided-sweep job (SCRUM-309) that catches a '
  'refund RTDN missed.';
