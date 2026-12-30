-- ═══════════════════════════════════════════════════════════════════════════
--  GOOGLE PLAY CASH RAIL — consume consumable purchases (SCRUM-285 follow-up)
--  Sprint 6 · kanban t_6cbc641c
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  The first cash-rail migration (20261229140000_play_purchase_grant.sql)
--  acknowledged every purchase with `purchases.products.acknowledge` and never
--  called `purchases.products.consume`. Google Play keeps an acknowledged
--  one-time product in the player's product library; only `consume` makes the
--  product purchasable again, and consuming also acknowledges the purchase.
--  A player who bought credits_1000 once could therefore never buy it again.
--
--  Scope is the product kind (SCRUM-292 comment 10978):
--    · credits_* / offering_* → CONSUMABLE — grant → consume → consumed_at
--    · decoration_*           → NON-CONSUMABLE (permanent unlock) — grant →
--                               acknowledge → acknowledged_at
--
--  ── WHAT CHANGES ────────────────────────────────────────────────────────────
--    · public.play_products.consumable  — generated stored column
--      (kind <> 'decoration'); the single classification the Edge Function reads.
--    · public.play_purchases.consumed_at — set by consume_play_purchase() after
--      purchases.products.consume succeeded; NULL means not yet consumed.
--    · public.begin_play_purchase(uuid, text, text)  — now takes the purchase
--      token. A replay (same account + same product) answers FIRST, before the
--      product lookup, the rate limit and any provider call, with the recorded
--      receipt (`replay: true`): a retried request never grants again and never
--      fails the receipt — even when Google no longer returns a consumed token.
--      A token with a play_revocations row is refused BEFORE the replay answer
--      (23514, detail refusal purchase_revoked), so a refunded token is never
--      answered as a replay.
--      The 2-argument form is dropped; the Edge Function is its only caller and
--      `p_purchase_token` defaults to NULL for a token-less pre-flight.
--    · public.grant_play_purchase(...)  — receipts gain `consumable` and
--      `consumed`; the replay rule (UNIQUE purchase_token_digest) is unchanged.
--    · public.consume_play_purchase(uuid, text)  — records consumed_at AND
--      acknowledged_at (consuming acknowledges the purchase). Idempotent: the
--      first timestamps are never overwritten. A decoration row is refused
--      (22023 / not_consumable) — consuming a permanent unlock would remove
--      ownership. service_role only.
--
--  ── CARRIED FORWARD FROM 20261229150000 / 20261229160000 / 20261229170000 ───
--  Both RPCs are re-created here IN FULL, so this file is the latest definition
--  of each (the rule stated in the 20261229150000 header). Everything the
--  earlier revisions added is preserved here:
--    · begin_play_purchase reserves the project-wide daily Play API budget
--      (c_provider_calls = 2, public.play_api_quota_take) on a fresh pre-flight,
--      after the per-user rate limit; a replay answers before it (and spends
--      nothing, as it does before the rate limit).
--    · grant_play_purchase keeps the empty-composed_of guard
--      (coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code])) so a
--      bundle row whose composed_of is '{}' grants the item itself.
--    · grant_play_purchase keeps the purchase_revoked refusal from
--      20261229160000 (SCRUM-309): an exists(play_revocations) check BEFORE the
--      replay branch, errcode 23514, detail refusal purchase_revoked — a
--      refunded token neither grants nor replays. begin_play_purchase carries
--      the same refusal before its replay answer, because the Edge Function
--      answers a begin replay without calling grant_play_purchase.
--    · grant_play_purchase keeps the cash_rail_closed refusal from
--      20261229170000 (SCRUM-299 / SCRUM-310): public.rail_closed_at(
--      'cash_rail_closed_at') is read AFTER the replay branch and before the
--      advisory lock; p_purchase_time >= closed_at is refused with errcode
--      P0001, detail refusal cash_rail_closed (equality is closed; zero writes;
--      a replay of an already-granted token still returns its recorded
--      receipt). public.rail_closed_at(p_key text), the app_config keys
--      cash_rail_closed_at / ads_closed_at (seeded JSON null = open, on
--      conflict do nothing) and the app_config write revoke are re-declared
--      here so the predicate exists whether or not 20261229170000 is applied.
--
--  ── ERROR CONTRACT (begin_play_purchase) ────────────────────────────────────
--  | errcode | detail.refusal     | when                                              |
--  | ------- | ------------------ | ------------------------------------------------- |
--  | 23514   | purchase_revoked   | a play_revocations row exists (before the replay) |
--
--  ── ERROR CONTRACT (grant_play_purchase) ────────────────────────────────────
--  | errcode | detail.refusal     | when                                             |
--  | ------- | ------------------ | ------------------------------------------------ |
--  | 23514   | purchase_revoked   | a play_revocations row exists (before replay)    |
--  | P0001   | cash_rail_closed   | p_purchase_time >= effective cash_rail_closed_at |
--
--  ── CONTRACT (Google Play Developer API v3) ────────────────────────────────
--    POST /androidpublisher/v3/applications/{packageName}/purchases/products/
--         {productId}/tokens/{token}:consume      (request body empty)
--    `purchases.products.get` reports `consumptionState`:
--      0 = yet to be consumed, 1 = consumed.
--    The Edge Function consumes only when consumptionState is not yet consumed
--    and the row has no consumed_at.
--
--  ── PRIOR ROWS ──────────────────────────────────────────────────────────────
--  Existing play_purchases rows keep consumed_at NULL. A consumable token the
--  previous code acknowledged is consumed by the Edge Function the next time the
--  token is presented (replay resume). No Play credential was configured and the
--  function was not deployed against a live purchase, so no production row is
--  affected; the migration invents no timestamps.
--
--  ── PRIVILEGES ──────────────────────────────────────────────────────────────
--  Every function below is SECURITY DEFINER with EXECUTE revoked from public,
--  anon and authenticated; granted to service_role only.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · consumable classification ══════════════════════════════════════════
alter table public.play_products
  add column consumable boolean not null generated always as (kind <> 'decoration') stored;

comment on column public.play_products.consumable is
  'true for repeatable products (credits / offering): purchases.products.consume after the grant; false for permanent unlocks (decoration): purchases.products.acknowledge only (SCRUM-285).';

-- ═══ 2 · consumption timestamp ══════════════════════════════════════════════
alter table public.play_purchases
  add column consumed_at timestamptz;

comment on column public.play_purchases.consumed_at is
  'Set by consume_play_purchase() after purchases.products.consume succeeded; NULL until consumed (SCRUM-285).';

-- ═══ 2b · cash-rail closed-at knob + predicate ══════════════════════════════
insert into public.app_config (key, value) values
  ('cash_rail_closed_at', 'null'::jsonb),
  ('ads_closed_at', 'null'::jsonb)
on conflict (key) do nothing;

revoke insert, update, delete, truncate on public.app_config from public, anon, authenticated;

create or replace function public.rail_closed_at(p_key text)
returns timestamptz
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_value jsonb;
begin
  select value into v_value from public.app_config where key = p_key;
  if not found then
    return now();
  end if;
  if jsonb_typeof(v_value) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v_value) <> 'string' then
    return now();
  end if;
  begin
    return (v_value #>> '{}')::timestamptz;
  exception when others then
    return now();
  end;
end;
$$;

comment on function public.rail_closed_at(text) is
  'The closed-at instant for an app_config kill switch (SCRUM-310): JSON null returns NULL (open); a valid ISO-8601 JSON string returns that timestamptz; a missing row, a non-string value or an unparseable string returns now() (fail closed). Never raises. Used by client_feature_flags() and grant_play_purchase(). SECURITY DEFINER, service_role only.';

revoke all on function public.rail_closed_at(text) from public;
revoke all on function public.rail_closed_at(text) from anon;
revoke all on function public.rail_closed_at(text) from authenticated;
grant execute on function public.rail_closed_at(text) to service_role;

-- ═══ 3 · begin_play_purchase — replay first, then catalogue + rate limit ════
drop function public.begin_play_purchase(uuid, text);

create or replace function public.begin_play_purchase(
  p_actor uuid,
  p_product_id text,
  p_purchase_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_per_min constant integer := 6;
  c_provider_calls constant integer := 2;
  v_product public.play_products;
  v_product_id text := btrim(coalesce(p_product_id, ''));
  v_token text := btrim(coalesce(p_purchase_token, ''));
  v_digest text;
  v_existing public.play_purchases;
  v_balance bigint;
begin
  if p_actor is null then
    raise exception 'not signed in' using errcode = '42501',
      detail = json_build_object('refusal', 'not_signed_in')::text;
  end if;
  if not exists (select 1 from public.profiles where user_id = p_actor) then
    raise exception 'no profile for actor %', p_actor using errcode = '23503';
  end if;

  if char_length(v_token) between 8 and 4096 then
    v_digest := encode(extensions.digest(v_token, 'sha256'), 'hex');
  end if;

  -- ── 0 · A REVOKED TOKEN IS REFUSED — before the replay branch ──────────────
  if exists (select 1 from public.play_revocations where purchase_token_digest = v_digest) then
    raise exception 'this purchase was refunded or revoked' using errcode = '23514',
      detail = json_build_object('refusal', 'purchase_revoked')::text;
  end if;

  -- ── 1 · REPLAY FIRST (before the product lookup, the rate limit and the provider) ──
  if v_digest is not null then
    select * into v_existing from public.play_purchases
     where purchase_token_digest = v_digest;
    if found and v_existing.user_id = p_actor and v_existing.product_id = v_product_id then
      select * into v_product from public.play_products
       where product_id = v_existing.product_id;
      select coalesce((select balance from public.balances
                        where user_id = p_actor and currency = 'credit'), 0) into v_balance;
      return jsonb_build_object(
        'allowed',    true,
        'replay',     true,
        'product_id', v_product.product_id,
        'kind',       v_product.kind,
        'credits',    v_product.credits,
        'item_code',  v_product.item_code,
        'consumable', v_product.consumable,
        'receipt',    jsonb_build_object(
          'granted',          true,
          'idempotent_replay', true,
          'purchase_id',      v_existing.id,
          'product_id',       v_existing.product_id,
          'kind',             v_existing.kind,
          'consumable',       v_product.consumable,
          'credits_granted',  v_existing.credits_granted,
          'items_granted',    to_jsonb(v_existing.items_granted),
          'order_id',         v_existing.order_id,
          'purchase_time',    v_existing.purchase_time,
          'acknowledged',     v_existing.acknowledged_at is not null,
          'consumed',         v_existing.consumed_at is not null,
          'credit_balance',   v_balance
        )
      );
    end if;
  end if;

  select * into v_product from public.play_products
   where product_id = v_product_id and active;
  if not found then
    return jsonb_build_object('allowed', false, 'refusal', 'unknown_product');
  end if;

  if not public.rate_limit_allow(p_actor, 'verify_play_purchase', c_per_min) then
    return jsonb_build_object('allowed', false, 'refusal', 'rate_limited');
  end if;

  if not public.play_api_quota_take(c_provider_calls) then
    return jsonb_build_object('allowed', false, 'refusal', 'rate_limited');
  end if;

  return jsonb_build_object(
    'allowed',    true,
    'replay',     false,
    'product_id', v_product.product_id,
    'kind',       v_product.kind,
    'credits',    v_product.credits,
    'item_code',  v_product.item_code,
    'consumable', v_product.consumable
  );
end;
$$;

comment on function public.begin_play_purchase(uuid, text, text) is
  'Cash-rail pre-flight: a token with a play_revocations row is refused first (23514 purchase_revoked); then the replay lookup (same account + product → recorded receipt, no rate limit, no provider call), then the server product catalogue check, the per-user rate limit (6/min, rate_counters endpoint verify_play_purchase) and the project-wide daily provider-call budget (play_api_quota_take, 2 calls reserved). Returns {allowed, replay, consumable, ...} or {allowed:false, refusal}. SECURITY DEFINER, service_role only (SCRUM-285, SCRUM-309).';

revoke execute on function public.begin_play_purchase(uuid, text, text) from public, anon, authenticated;
grant execute on function public.begin_play_purchase(uuid, text, text) to service_role;

-- ═══ 4 · grant_play_purchase — receipts gain consumable + consumed ══════════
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
  v_closed_at  timestamptz;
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
      'consumable',       v_existing.kind <> 'decoration',
      'credits_granted',  v_existing.credits_granted,
      'items_granted',    to_jsonb(v_existing.items_granted),
      'order_id',         v_existing.order_id,
      'purchase_time',    v_existing.purchase_time,
      'acknowledged',     v_existing.acknowledged_at is not null,
      'consumed',         v_existing.consumed_at is not null,
      'credit_balance',   v_balance
    );
  end if;

  v_closed_at := public.rail_closed_at('cash_rail_closed_at');
  if v_closed_at is not null and p_purchase_time >= v_closed_at then
    raise exception 'the cash rail is closed' using errcode = 'P0001',
      detail = json_build_object('refusal', 'cash_rail_closed')::text;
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
      'consumable',       v_product.consumable,
      'credits_granted',  v_existing.credits_granted,
      'items_granted',    to_jsonb(v_existing.items_granted),
      'order_id',         v_existing.order_id,
      'purchase_time',    v_existing.purchase_time,
      'acknowledged',     v_existing.acknowledged_at is not null,
      'consumed',         v_existing.consumed_at is not null,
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
    'consumable',       v_product.consumable,
    'credits_granted',  coalesce(v_product.credits, 0),
    'items_granted',    to_jsonb(coalesce(v_items, '{}'::text[])),
    'order_id',         v_order_id,
    'purchase_time',    p_purchase_time,
    'acknowledged',     false,
    'consumed',         false,
    'credit_balance',   v_balance
  );
end;
$$;

comment on function public.grant_play_purchase(uuid, text, text, text, timestamptz) is
  'The ONE transaction that grants a Play cash purchase: a token with a play_revocations row is refused first (23514 purchase_revoked); idempotent on the SHA-256 digest of the purchase token (replay returns the recorded receipt); a purchase at or after app_config.cash_rail_closed_at is refused (P0001 cash_rail_closed); priced from play_products only, writes one credit topup ledger row for credits or the inventory grant for offerings/decorations (a bundle grants its composed_of components; an empty composed_of grants the item itself, matching purchase_item). Receipt carries consumable/consumed. SECURITY DEFINER, service_role only — the verify-play-purchase Edge Function is its only caller (SCRUM-285, SCRUM-299, SCRUM-309).';

revoke execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  to service_role;

-- ═══ 5 · consume_play_purchase — record the consumption timestamp ═══════════
create or replace function public.consume_play_purchase(p_actor uuid, p_purchase_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token       text := btrim(coalesce(p_purchase_token, ''));
  v_digest      text;
  v_row         public.play_purchases;
  v_consumable  boolean;
begin
  if p_actor is null then
    raise exception 'not signed in' using errcode = '42501',
      detail = json_build_object('refusal', 'not_signed_in')::text;
  end if;
  if char_length(v_token) < 8 or char_length(v_token) > 4096 then
    raise exception 'purchase token must be 8..4096 characters' using errcode = '22023',
      detail = json_build_object('refusal', 'bad_purchase_token')::text;
  end if;

  v_digest := encode(extensions.digest(v_token, 'sha256'), 'hex');

  select * into v_row from public.play_purchases
   where purchase_token_digest = v_digest
     and user_id = p_actor
   for update;
  if not found then
    return jsonb_build_object('found', false, 'consumed', false);
  end if;

  select p.consumable into v_consumable
    from public.play_products p where p.product_id = v_row.product_id;
  if v_consumable is distinct from true then
    raise exception 'product % is not consumable', v_row.product_id using errcode = '22023',
      detail = json_build_object('refusal', 'not_consumable')::text;
  end if;

  update public.play_purchases
     set consumed_at = coalesce(consumed_at, now()),
         acknowledged_at = coalesce(acknowledged_at, now())
   where id = v_row.id
  returning * into v_row;

  return jsonb_build_object(
    'found', true,
    'consumed', true,
    'consumed_at', v_row.consumed_at,
    'acknowledged_at', v_row.acknowledged_at
  );
end;
$$;

comment on function public.consume_play_purchase(uuid, text) is
  'Records consumed_at and acknowledged_at (consuming acknowledges the purchase) on the caller''s own play_purchases row after purchases.products.consume succeeded. Idempotent; the first timestamps are never overwritten. A decoration row is refused (22023 not_consumable). SECURITY DEFINER, service_role only (SCRUM-285).';

revoke execute on function public.consume_play_purchase(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_play_purchase(uuid, text) to service_role;
