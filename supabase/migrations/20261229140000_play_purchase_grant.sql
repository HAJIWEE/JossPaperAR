-- ═══════════════════════════════════════════════════════════════════════════
--  GOOGLE PLAY CASH RAIL — purchase verification record + idempotent grant
--  SCRUM-285 · Sprint 6 · kanban t_a568ad33
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  ADR-005 makes the server the authority for money: the client sends only a
--  Play purchase token, and the server decides whether a grant exists, what it
--  is worth, and writes it once. This migration is the server half of the
--  Google Play Billing cash rail (SCRUM-285):
--
--    · public.play_products   — the SERVER product catalogue: the 14 one-time
--                               Play product IDs (SCRUM-292 comment 10978) mapped
--                               to what each one grants (credits / an offering /
--                               a decoration). The client never prices anything.
--    · public.play_purchases  — ONE row per granted Play purchase, keyed on the
--                               SHA-256 digest of the purchase token. The UNIQUE
--                               `purchase_token_digest` is the idempotency key:
--                               a replay returns the recorded grant and writes
--                               nothing. Raw tokens are never stored.
--    · public.grant_play_purchase()  — the ONE transaction that writes the
--                               entitlement (ledger row for credits, inventory
--                               for offerings/decorations). service_role ONLY;
--                               the verify-play-purchase Edge Function is its only
--                               caller. EXECUTE revoked from public/anon/authenticated.
--    · public.begin_play_purchase()  — pre-flight: product-catalogue check and
--                               the per-user rate limit, run BEFORE the Edge
--                               Function calls the Google Developer API so a
--                               valid JWT cannot drain the provider quota.
--    · public.ack_play_purchase()    — records the acknowledgement timestamp
--                               after the Developer API acknowledge succeeded.
--
--  ── PRODUCT MAPPING (SCRUM-292 comment 10978; SCRUM-291 price shelf) ────────
--  credits_1000 / credits_3000 / credits_6000 / credits_10000  → 1,000 / 3,000 /
--      6,000 / 10,000 photo credits (ledger row: currency 'credit', type
--      'topup' — the wallet invariant, src/domain/currency.ts: money mints
--      credits through `topup`, never `award`).
--  offering_<code> (5)   → grants the offering (bundles grant their components,
--      exactly as purchase_item does — offerings_catalog.composed_of).
--  decoration_<code> (5) → grants the decoration (festive_set grants its four
--      components — decorations_catalog.composed_of).
--
--  ⚠️ The 14 seeded rows are the contract. The product IDs are immutable in
--  Play Console once created (SCRUM-292), so these strings cannot drift.
--
--  ── WHAT THE LEDGER RECEIVES ──────────────────────────────────────────────
--  A credits bundle writes ONE `ledger_events` row: currency 'credit', type
--  'topup', amount +N, reason 'play_purchase:<product_id>', actor
--  'verify-play-purchase', ref_type 'play_purchase' / ref_id = the play_purchases
--  row, idempotency_key 'play-<sha256>' (a second DB-level guarantee that one
--  token can never write two rows).
--  An offering/decoration purchase writes NO ledger row: `ledger_events` is the
--  balance ledger (every balance = SUM(amount) per currency) and no currency
--  moves when a permanent item or an offering is granted — the append-only
--  `play_purchases` row plus `inventory.acquired_via = 'purchase'` are the
--  entitlement record. ⚠️ A ledger row cannot be zero-amount
--  (ledger_events.amount <> 0) and any non-zero row would corrupt a balance.
--
--  ── IDEMPOTENCY ORDER (submit_burn / purchase_item precedent) ──────────────
--  Replay is checked FIRST — before the rate limit and before the product
--  lookup — so a replayed token always returns the same grant and consumes no
--  rate limit. The same token presented by a DIFFERENT account is refused
--  (purchase_token_reused, plus an integrity_flags row); the same token with a
--  different product is refused (purchase_payload_mismatch).
--  ⚠️ RESIDUAL, recorded rather than claimed: the integrity_flags insert on the
--  refusal path follows the submit_burn / purchase_item idiom, and because the
--  refusal raises in the SAME transaction that insert is rolled back with it
--  (Postgres has no autonomous transaction). The refusal is enforced; a durable
--  abuse signal needs its own transaction.
--
--  ── ERROR CONTRACT ─────────────────────────────────────────────────────────
--  Refusals raise a conventional SQLSTATE plus `detail` = json object
--  { "refusal": "<code>" }, mirroring purchase_item (SCRUM-242). The Edge
--  Function maps the refusal code to a stable HTTP code (never provider text,
--  SCRUM-245):
--    unknown_product           22023  refusal unknown_product
--    bad_purchase_token        22023  refusal bad_purchase_token
--    purchase_token_reused     23505  refusal purchase_token_reused
--    purchase_payload_mismatch 22000  refusal purchase_payload_mismatch
--    rate_limited              P0001  refusal rate_limited
--
--  ── PRIVILEGES ─────────────────────────────────────────────────────────────
--  Both tables: RLS enabled. play_products: service_role only (no client
--  grants). play_purchases: a user may SELECT their own rows (transaction
--  history, SCRUM-286); INSERT/UPDATE/DELETE are revoked from public/anon/
--  authenticated — the only writer is grant_play_purchase().
--  Every function below is SECURITY DEFINER with EXECUTE revoked from public,
--  anon and authenticated; the three RPCs are granted to service_role only.
--
--  ── OUT OF SCOPE (documented follow-ups) ───────────────────────────────────
--    · The SCRUM-299 cash-rail kill switch is NOT read here yet — that flag is
--      owned by SCRUM-299 (kanban t_e0fa5f4e, in flight). When it lands, its
--      gate belongs inside grant_play_purchase so the flag read and the grant
--      share one transaction (SCRUM-299 comment 10936).
--    · Refund / revocation (Real-time Developer Notifications + the
--      voidedpurchases.list sweep) is NOT implemented here; the purchase-state
--      check in the Edge Function refuses a cancelled/pending token and grants
--      nothing.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · THE SERVER PRODUCT CATALOGUE ═════════════════════════════════════
create table public.play_products (
  product_id text primary key check (char_length(product_id) between 1 and 64),
  kind       text not null check (kind in ('credits', 'offering', 'decoration')),
  credits    integer check (credits is null or credits > 0),
  item_code  text,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  constraint play_products_grant_shape check (
    (kind = 'credits' and credits is not null and item_code is null)
    or (kind in ('offering', 'decoration') and credits is null and item_code is not null)
  )
);

comment on table public.play_products is
  'Server-side Play Billing product catalogue: 14 one-time product IDs mapped to the entitlement each grants. RLS on, no client policy — read through the service-role grant RPC only (SCRUM-285).';
comment on column public.play_products.item_code is
  'offerings_catalog.code (kind=offering) or decorations_catalog.code (kind=decoration); NULL for credits';

alter table public.play_products enable row level security;
revoke all on public.play_products from public, anon, authenticated;

insert into public.play_products (product_id, kind, credits, item_code) values
  ('credits_1000',               'credits',    1000,  null),
  ('credits_3000',               'credits',    3000,  null),
  ('credits_6000',               'credits',    6000,  null),
  ('credits_10000',              'credits',    10000, null),
  ('offering_joss_paper_stack',  'offering',   null,  'joss_paper_stack'),
  ('offering_gold_bar',          'offering',   null,  'gold_bar'),
  ('offering_smartphone',        'offering',   null,  'smartphone'),
  ('offering_house',             'offering',   null,  'house'),
  ('offering_wealth_bundle',     'offering',   null,  'wealth_bundle'),
  ('decoration_spring_couplets', 'decoration', null,  'spring_couplets'),
  ('decoration_zhong_kui',       'decoration', null,  'zhong_kui'),
  ('decoration_door_gods',       'decoration', null,  'door_gods'),
  ('decoration_lanterns',        'decoration', null,  'lanterns'),
  ('decoration_festive_set',     'decoration', null,  'festive_set')
on conflict (product_id) do update set
  kind      = excluded.kind,
  credits   = excluded.credits,
  item_code = excluded.item_code;

-- ═══ 2 · THE GRANT RECORD — ONE ROW PER PURCHASE TOKEN ═════════════════════
create table public.play_purchases (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references public.profiles (user_id) on delete cascade,
  product_id            text not null references public.play_products (product_id),
  purchase_token_digest text not null unique
    check (char_length(purchase_token_digest) = 64),
  order_id              text,
  kind                  text not null check (kind in ('credits', 'offering', 'decoration')),
  credits_granted       integer not null default 0 check (credits_granted >= 0),
  items_granted         text[] not null default '{}',
  purchase_time         timestamptz not null,
  acknowledged_at       timestamptz,
  created_at            timestamptz not null default now()
);
create index play_purchases_user_created_idx on public.play_purchases (user_id, created_at desc);

comment on table public.play_purchases is
  'One row per granted Google Play purchase; purchase_token_digest (sha256 hex of the Play purchase token) is the idempotency key. Written only by grant_play_purchase(); a user may read their own rows (SCRUM-285).';

alter table public.play_purchases enable row level security;

create policy play_purchases_select_own
  on public.play_purchases
  for select
  to authenticated
  using (user_id = auth.uid());

revoke insert, update, delete, truncate on public.play_purchases from public, anon, authenticated;
revoke all on public.play_purchases from anon;
grant select on public.play_purchases to authenticated;

-- ═══ 3 · begin_play_purchase — pre-flight gate (service_role only) ═════════
-- Server-catalogue product check + per-user rate limit. Called by the Edge
-- Function before the Developer API call.
create or replace function public.begin_play_purchase(p_actor uuid, p_product_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_per_min constant integer := 6;
  v_product public.play_products;
  v_product_id text := btrim(coalesce(p_product_id, ''));
begin
  if p_actor is null then
    raise exception 'not signed in' using errcode = '42501',
      detail = json_build_object('refusal', 'not_signed_in')::text;
  end if;
  if not exists (select 1 from public.profiles where user_id = p_actor) then
    raise exception 'no profile for actor %', p_actor using errcode = '23503';
  end if;

  select * into v_product from public.play_products
   where product_id = v_product_id and active;
  if not found then
    return jsonb_build_object('allowed', false, 'refusal', 'unknown_product');
  end if;

  if not public.rate_limit_allow(p_actor, 'verify_play_purchase', c_per_min) then
    return jsonb_build_object('allowed', false, 'refusal', 'rate_limited');
  end if;

  return jsonb_build_object(
    'allowed',    true,
    'product_id', v_product.product_id,
    'kind',       v_product.kind,
    'credits',    v_product.credits,
    'item_code',  v_product.item_code
  );
end;
$$;

comment on function public.begin_play_purchase(uuid, text) is
  'Cash-rail pre-flight: server product catalogue check + per-user rate limit (6/min, rate_counters endpoint verify_play_purchase). Returns {allowed, refusal?} or the product row. SECURITY DEFINER, service_role only (SCRUM-285).';

revoke execute on function public.begin_play_purchase(uuid, text) from public, anon, authenticated;
grant execute on function public.begin_play_purchase(uuid, text) to service_role;

-- ═══ 4 · grant_play_purchase — THE ONE TRANSACTION THAT GRANTS ═════════════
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
    select coalesce(c.composed_of, array[c.code]) into v_items
      from public.offerings_catalog c where c.code = v_product.item_code;
    if v_items is null then
      raise exception 'offering % is not in offerings_catalog', v_product.item_code using errcode = '22023',
        detail = json_build_object('refusal', 'unknown_product', 'product_id', v_product_id)::text;
    end if;
  else
    select coalesce(c.composed_of, array[c.code]) into v_items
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
  'The ONE transaction that grants a Play cash purchase: idempotent on the SHA-256 digest of the purchase token (replay returns the recorded receipt), priced from play_products only, writes one credit topup ledger row for credits or the inventory grant for offerings/decorations. SECURITY DEFINER, service_role only — the verify-play-purchase Edge Function is its only caller (SCRUM-285).';

revoke execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  to service_role;

-- ═══ 5 · ack_play_purchase — record the acknowledgement timestamp ═══════════
create or replace function public.ack_play_purchase(p_actor uuid, p_purchase_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token  text := btrim(coalesce(p_purchase_token, ''));
  v_digest text;
  v_row    public.play_purchases;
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

  update public.play_purchases
     set acknowledged_at = coalesce(acknowledged_at, now())
   where purchase_token_digest = v_digest
     and user_id = p_actor
  returning * into v_row;

  if not found then
    return jsonb_build_object('found', false, 'acknowledged', false);
  end if;
  return jsonb_build_object(
    'found', true,
    'acknowledged', true,
    'acknowledged_at', v_row.acknowledged_at
  );
end;
$$;

comment on function public.ack_play_purchase(uuid, text) is
  'Records acknowledged_at on the caller''s own play_purchases row (idempotent; the timestamp is never overwritten). Called by verify-play-purchase after the Developer API acknowledge succeeds. SECURITY DEFINER, service_role only (SCRUM-285).';

revoke execute on function public.ack_play_purchase(uuid, text) from public, anon, authenticated;
grant execute on function public.ack_play_purchase(uuid, text) to service_role;
