-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR SLOTS AS A GOOGLE PLAY ONE-TIME PRODUCT — the `slots` product
--  kind, the cap-raise grant branch and the altar slot range above 10
--  SCRUM-47 · Sprint 6 · kanban card t_9a01e1a7
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  A clan's ancestor cap defaults to 10 (`clans.ancestor_cap default 10
--  check (ancestor_cap between 1 and 100)`). doc 15 §6 made the cap a
--  server-side per-clan value precisely so extra tablets could be SOLD later.
--  SCRUM-312 (Done, owner Gwee Jia Han, 2026-12-29) settled the shape:
--
--    Q1 = A — an ancestor slot is sold as a Google Play **one-time product**:
--             a new `play_products.kind = 'slots'` (product `slot_1` = +1 slot),
--             granted by `grant_play_purchase()`.
--    Q2 = A — a refunded / revoked slot purchase lowers the clan's cap back,
--             floored at max(10, live ancestor count): the clan never loses
--             ancestors it already holds. Recorded as
--             `play_revocations.slots_reversed` (the revocation half of SCRUM-47
--             lives in its own migration after SCRUM-309's rail lands).
--
--  ── WHAT ────────────────────────────────────────────────────────────────────
--   · public.play_products — `kind` CHECK gains 'slots'; a new `slots integer`
--     column (+ CHECK slots > 0); `play_products_grant_shape` extended so a
--     slots row carries `slots`, no `credits` and no `item_code`.
--     One product seeded: `slot_1` → kind 'slots', slots 1.
--   · public.play_products.consumable and public.play_purchases.consumed_at —
--     the 20261229190000 consumable classification, carried here idempotently
--     (`add column if not exists`) so the consolidated grant can read
--     `v_product.consumable` and `v_existing.consumed_at` with or without
--     20261229190000 applied.
--   · public.rail_closed_at(text), app_config.cash_rail_closed_at /
--     ads_closed_at and the app_config write revoke — the 20261229170000 /
--     20261229190000 kill-switch predicate and its keys, carried here
--     idempotently for the cash_rail_closed gate.
--   · public.play_purchases — `kind` CHECK gains 'slots'; a new
--     `slots_granted integer not null default 0` column and a `clan_id uuid`
--     FK (`on delete set null`) recording WHICH clan the slots were bought for.
--     The entitlement is PER CLAN: the purchase row keeps the target clan even
--     if the buyer later leaves it, so a revocation lowers the right clan's cap.
--   · public.grant_play_purchase — re-declared IN FULL as the COMPLETE latest
--     definition: the 20261229190000 body (SCRUM-309's `purchase_revoked`
--     refusal before the replay branch, the 20261229170000 `cash_rail_closed`
--     gate after the replay branch, the 20261229190000 `consumable` / `consumed`
--     receipt keys) plus the `slots` branch: the buyer's clan (see BUYER RULE)
--     has `ancestor_cap` raised by `play_products.slots`, the purchase row
--     records `slots_granted` + `clan_id`, and the receipt gains
--     `slots_granted`, `clan_id`, `ancestor_cap`.
--   · public.ancestors.slot — CHECK widened from 0..9 to 0..99. ⚠️ REQUIRED:
--     `slot between 0 and 9` had exactly ten values, so an 11th tablet could
--     not be placed once the cap is raised — the paid cap would have been inert.
--   · public.save_ancestor — first-free-slot search widened to 0..99 and the
--     friendly `P0001 no altar slot is free in this clan` now also fires when
--     the first free index is at or past the clan's cap.
--
--  ── HOW (the slots branch of grant_play_purchase) ───────────────────────────
--  0 · a token with a `play_revocations` row is refused `23514 purchase_revoked`
--     BEFORE the replay branch (SCRUM-309's check, carried here because this
--     file is the LATEST definition of the function — see WHEN).
--  1 · REPLAY FIRST (unchanged) — the replay receipt carries the same keys
--     (`consumable`, `consumed` and the slots keys).
--  1b· a purchase at or after `app_config.cash_rail_closed_at` is refused
--     `P0001 cash_rail_closed` (20261229170000's gate; equality is closed, a
--     replay of a granted token still returns its recorded receipt).
--  2 · the product is read from `play_products` (unchanged).
--  3 · kind = 'slots': resolve THE CLAN — the buyer's first head-power clan by
--     `(created_by = actor) DESC, created_at ASC, id ASC` among the ACTIVE
--     clans where `clan_members.role in ('head', 'co_head')`; the row is locked
--     `for update` so a concurrent slot purchase for the same clan serialises
--     on the cap. No such clan → refusal `not_clan_head`. The raise would pass
--     the `ancestors_cap <= 100` ceiling → refusal `slot_cap_reached`.
--     ⚠️ A refusal happens BEFORE any write, so a refused purchase leaves the
--     token unconsumed and no play_purchases row.
--  4 · the play_purchases row is written (unchanged + slots_granted, clan_id).
--  5 · the entitlement: `update clans set ancestor_cap = ancestor_cap + slots`
--     (no inventory row, no ledger row — a cap is not a balance).
--
--  ── BUYER RULE (settled here, recorded in doc 15 §10 and doc 19 §12.75) ────
--  The buyer must be `head` or `co_head` of an active clan at purchase time —
--  the same head-power set every clan-management act uses (`hasHeadPower`).
--  A buyer holding head power in several clans always upgrades the founder-first
--  clan (then earliest `created_at`, then `id`): deterministic, no clan picker
--  in the RPC signature. An elder or member is refused `not_clan_head`.
--
--  ── REFUSAL CONTRACT (SCRUM-242 shape: SQLSTATE + detail.refusal) ───────────
--    purchase_revoked 23514 a token with a play_revocations row (SCRUM-309)  → 409
--    cash_rail_closed P0001 p_purchase_time >= cash_rail_closed_at (20261229170000) → 409
--    not_clan_head    42501 the buyer holds head power in no active clan  → 403
--    slot_cap_reached P0001 the raise would exceed the 100 cap ceiling    → 409
--  ⚠️ All map in `playRefusalToHttp` (_shared/playpurchase.ts); never provider
--  text (SCRUM-245).
--
--  ── PRIVILEGES ──────────────────────────────────────────────────────────────
--  No new table, no new grant: `grant_play_purchase` and `rail_closed_at` stay
--  SECURITY DEFINER, service_role ONLY (the verify-play-purchase Edge Function
--  is their only caller); clients still cannot UPDATE `clans.ancestor_cap`
--  (SCRUM-265 column grants) nor write `app_config`.
--
--  ── WHEN (and the RPC collision it carries) ─────────────────────────────────
--  A NEW version number: 20261229140000_play_purchase_grant.sql,
--  20261229150000_play_purchase_budget_and_components.sql,
--  20261229160000_play_revocation.sql, 20261229170000_cash_rail_closed_at.sql
--  and 20261229190000_play_purchase_consume.sql are applied or in flight, and
--  an applied migration is never edited. This file is the LATEST definition of
--  grant_play_purchase and save_ancestor and it carries EVERY branch those
--  files added — purchase_revoked (160000), cash_rail_closed (170000),
--  consumable / consumed (190000) and slots (this card) — because LAST APPLIED
--  WINS and this file sorts above all of them. The schema pieces the body
--  reads (rail_closed_at, the two app_config keys, play_products.consumable,
--  play_purchases.consumed_at) are re-declared here idempotently, so this file
--  applies whether or not 170000 or 190000 is on main.
--  ⚠️ A later migration that re-declares grant_play_purchase must carry the
--  slots branch too. Hotspot recorded on card t_9a01e1a7 and in
--  follow-up-items.md.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 0 · carried forward — the kill switch + consumable classification ═══════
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

alter table public.play_products
  add column if not exists consumable boolean not null generated always as (kind <> 'decoration') stored;

comment on column public.play_products.consumable is
  'true for repeatable products (credits / offering / slots): purchases.products.consume after the grant; false for permanent unlocks (decoration): purchases.products.acknowledge only (SCRUM-285).';

alter table public.play_purchases
  add column if not exists consumed_at timestamptz;

comment on column public.play_purchases.consumed_at is
  'Set by consume_play_purchase() after purchases.products.consume succeeded; NULL until consumed (SCRUM-285).';

-- ═══ 1 · play_products — the `slots` kind ═══════════════════════════════════
alter table public.play_products drop constraint play_products_grant_shape;
alter table public.play_products drop constraint play_products_kind_check;

alter table public.play_products
  add column slots integer check (slots is null or slots > 0),
  add constraint play_products_kind_check
    check (kind in ('credits', 'offering', 'decoration', 'slots')),
  add constraint play_products_grant_shape check (
    (kind = 'credits' and credits is not null and item_code is null and slots is null)
    or (kind in ('offering', 'decoration') and credits is null and item_code is not null and slots is null)
    or (kind = 'slots' and credits is null and item_code is null and slots is not null)
  );

comment on column public.play_products.item_code is
  'offerings_catalog.code (kind=offering) or decorations_catalog.code (kind=decoration); NULL for credits and slots';
comment on column public.play_products.slots is
  'Ancestor slots granted by a kind=slots product (added to the buyer clan ancestor_cap); NULL for every other kind';

insert into public.play_products (product_id, kind, credits, item_code, slots) values
  ('slot_1', 'slots', null, null, 1)
on conflict (product_id) do update set
  kind      = excluded.kind,
  credits   = excluded.credits,
  item_code = excluded.item_code,
  slots     = excluded.slots;

-- ═══ 2 · play_purchases — the slot entitlement record ═══════════════════════
alter table public.play_purchases drop constraint play_purchases_kind_check;

alter table public.play_purchases
  add column slots_granted integer not null default 0 check (slots_granted >= 0),
  add column clan_id uuid references public.clans (id) on delete set null,
  add constraint play_purchases_kind_check
    check (kind in ('credits', 'offering', 'decoration', 'slots'));

comment on column public.play_purchases.slots_granted is
  'Ancestor slots this purchase added to the clan ancestor_cap; 0 for credits, offering and decoration purchases';
comment on column public.play_purchases.clan_id is
  'The clan whose ancestor_cap a kind=slots purchase raised (the entitlement is per clan); NULL for every other kind';

-- ═══ 3 · ancestors.slot — the placement range widens with the cap ═══════════
alter table public.ancestors drop constraint ancestors_slot_check;
alter table public.ancestors
  add constraint ancestors_slot_check check (slot between 0 and 99);

comment on column public.ancestors.slot is
  'Placement index on the clan altar, 0..99 (the ancestor_cap ceiling is 100). ancestors_live_slot_uniq keeps one live tablet per index';

-- ═══ 4 · save_ancestor — first free slot across the widened range ═══════════
create or replace function public.save_ancestor(
  p_clan_id      uuid,
  p_surname      text,
  p_given_name   text     default null,
  p_relationship text     default null,
  p_slot         smallint default null,
  p_ancestor_id  uuid     default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := auth.uid();
  v_role public.clan_role;
  v_slot smallint := p_slot;
  v_cap  smallint;
  v_row  public.ancestors;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_clan_id is null then
    raise exception 'clan_id is required' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_surname, ''))) not between 1 and 20 then
    raise exception 'surname must be 1..20 characters' using errcode = '22023';
  end if;

  v_role := public.clan_role_of(p_clan_id);
  if v_role is null then
    raise exception 'the caller is not a member of clan %', p_clan_id using errcode = '42501';
  end if;
  if v_role not in ('head', 'co_head', 'elder') then
    raise exception 'members may not add or edit tablets' using errcode = '42501';
  end if;

  select ancestor_cap into v_cap from public.clans where id = p_clan_id;

  if p_ancestor_id is null and v_slot is null then
    select s into v_slot
      from generate_series(0, 99) s
     where not exists (
             select 1 from public.ancestors a
              where a.clan_id = p_clan_id and a.slot = s and a.archived_at is null
           )
     order by s
     limit 1;
  end if;

  if p_ancestor_id is null and (v_slot is null or v_slot >= v_cap) then
    raise exception 'no altar slot is free in this clan' using errcode = 'P0001';
  end if;

  if v_slot is not null and exists (
    select 1 from public.ancestors
     where clan_id = p_clan_id and slot = v_slot and archived_at is null
       and (p_ancestor_id is null or id <> p_ancestor_id)
  ) then
    raise exception 'altar slot % is already taken', v_slot using errcode = '23505';
  end if;

  if p_ancestor_id is null then
    insert into public.ancestors (clan_id, surname, given_name, relationship, slot)
    values (
      p_clan_id, btrim(p_surname),
      nullif(btrim(coalesce(p_given_name, '')), ''),
      nullif(btrim(coalesce(p_relationship, '')), ''),
      v_slot
    )
    returning * into v_row;
  else
    update public.ancestors
       set surname      = btrim(p_surname),
           given_name   = nullif(btrim(coalesce(p_given_name, '')), ''),
           relationship = nullif(btrim(coalesce(p_relationship, '')), ''),
           slot         = coalesce(v_slot, slot)
     where id = p_ancestor_id and clan_id = p_clan_id
     returning * into v_row;
    if not found then
      raise exception 'tablet % is not in clan %', p_ancestor_id, p_clan_id
        using errcode = '42501';
    end if;
  end if;

  return jsonb_build_object(
    'ancestor_id', v_row.id, 'clan_id', v_row.clan_id,
    'surname', v_row.surname, 'given_name', v_row.given_name,
    'relationship', v_row.relationship, 'slot', v_row.slot
  );
end;
$$;

-- ═══ 5 · grant_play_purchase — THE ONE TRANSACTION THAT GRANTS ══════════════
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
  c_per_min      constant integer := 6;
  c_credit_key   constant text := 'play-';
  c_slot_cap_max constant integer := 100;
  v_uid          uuid := p_actor;
  v_product_id   text := btrim(coalesce(p_product_id, ''));
  v_token        text := btrim(coalesce(p_purchase_token, ''));
  v_order_id     text := nullif(btrim(coalesce(p_order_id, '')), '');
  v_digest       text;
  v_product      public.play_products;
  v_existing     public.play_purchases;
  v_purchase_id  uuid;
  v_items        text[];
  v_seq          bigint;
  v_balance      bigint;
  v_closed_at    timestamptz;
  v_clan_id      uuid;
  v_clan_cap     smallint;
  v_new_cap      smallint;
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
      'slots_granted',    v_existing.slots_granted,
      'clan_id',          v_existing.clan_id,
      'ancestor_cap',     (select c.ancestor_cap from public.clans c where c.id = v_existing.clan_id),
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
  elsif v_product.kind = 'slots' then
    v_items := '{}'::text[];
    select c.id, c.ancestor_cap into v_clan_id, v_clan_cap
      from public.clans c
      join public.clan_members m on m.clan_id = c.id and m.user_id = v_uid
     where m.role in ('head', 'co_head')
       and c.archived_at is null
     order by (c.created_by = v_uid) desc, c.created_at asc, c.id asc
     limit 1
       for update of c;
    if v_clan_id is null then
      raise exception 'the buyer is not a head or co-head of a clan' using errcode = '42501',
        detail = json_build_object('refusal', 'not_clan_head')::text;
    end if;
    if v_clan_cap + v_product.slots > c_slot_cap_max then
      raise exception 'the clan is at the ancestor cap maximum (%)', c_slot_cap_max using errcode = 'P0001',
        detail = json_build_object('refusal', 'slot_cap_reached',
                                   'ancestor_cap', v_clan_cap,
                                   'slots', v_product.slots)::text;
    end if;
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
      credits_granted, items_granted, slots_granted, clan_id, purchase_time
    ) values (
      v_uid, v_product.product_id, v_digest, v_order_id, v_product.kind,
      coalesce(v_product.credits, 0), coalesce(v_items, '{}'::text[]),
      coalesce(v_product.slots, 0), v_clan_id, p_purchase_time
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
      'slots_granted',    v_existing.slots_granted,
      'clan_id',          v_existing.clan_id,
      'ancestor_cap',     (select c.ancestor_cap from public.clans c where c.id = v_existing.clan_id),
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
  elsif v_product.kind = 'slots' then
    v_new_cap := (v_clan_cap + v_product.slots)::smallint;
    update public.clans set ancestor_cap = v_new_cap where id = v_clan_id;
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
    'slots_granted',    coalesce(v_product.slots, 0),
    'clan_id',          v_clan_id,
    'ancestor_cap',     v_new_cap,
    'order_id',         v_order_id,
    'purchase_time',    p_purchase_time,
    'acknowledged',     false,
    'consumed',         false,
    'credit_balance',   v_balance
  );
end;
$$;

comment on function public.grant_play_purchase(uuid, text, text, text, timestamptz) is
  'The ONE transaction that grants a Play cash purchase: a token with a play_revocations row is refused first (23514 purchase_revoked); idempotent on the SHA-256 digest of the purchase token (replay returns the recorded receipt); a purchase at or after app_config.cash_rail_closed_at is refused (P0001 cash_rail_closed); priced from play_products only; writes one credit topup ledger row for credits, the inventory grant for offerings/decorations (a bundle grants its composed_of components; an empty composed_of grants the item itself, matching purchase_item), or raises the buyer clan ancestor_cap by play_products.slots for kind=slots (refusals not_clan_head 42501, slot_cap_reached P0001). Receipt carries consumable/consumed plus slots_granted/clan_id/ancestor_cap. SECURITY DEFINER, service_role only — the verify-play-purchase Edge Function is its only caller (SCRUM-285, SCRUM-299, SCRUM-309, SCRUM-47).';

revoke execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  to service_role;
