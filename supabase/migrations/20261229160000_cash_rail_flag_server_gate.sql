-- ═══════════════════════════════════════════════════════════════════════════
--  THE KILL SWITCH READ ON THE SERVER — cash_rail_enabled gates the grant
--  SCRUM-299 · P3 finding batch (1) · kanban t_542fef79
--  Finding from security-engineer review of PR #150 (t_6c15e6d4): the feature
--  flags are an advisory UI gate only; when a server credit/verification path
--  exists it must read the flag itself, refuse-closed, or flipping the knob
--  off is cosmetic for a modified or stale client.
--
--  ── WHY NOW ────────────────────────────────────────────────────────────────
--  The cash-rail server landed after PR #150 was raised: SCRUM-285
--  (20261229140000_play_purchase_grant.sql) adds `grant_play_purchase` and the
--  verify-play-purchase Edge Function, and does NOT read any flag (recorded as
--  an out-of-scope follow-up in that migration's header and as follow-up row
--  19). SCRUM-299 comment 10936 puts the authoritative flag read in the SAME
--  transaction as the grant. That predicate is added here.
--
--  ── WHAT THIS MIGRATION ADDS ───────────────────────────────────────────────
--    · seeds `cash_rail_enabled` and `rewarded_ads_enabled` as JSON booleans
--      `true` (`on conflict do nothing`, so an operator's false flip and the
--      sibling PR #150 migration 20261229120000 both compose safely; the same
--      two keys and seed values as that in-flight migration, restated here so
--      this file is self-contained in either merge order);
--    · revokes INSERT/UPDATE/DELETE/TRUNCATE on public.app_config from
--      public/anon/authenticated (replay-safe; the operator's flip path is
--      service_role/postgres, never a client role);
--    · adds `public.server_flag_enabled(p_key text)` — the ONE server-side flag
--      reader, SECURITY DEFINER, fail-closed: `value = 'true'::jsonb` is true
--      ONLY for the JSON boolean `true`, and a missing row reads false. A
--      malformed value cannot raise (jsonb comparison has no exception path);
--    · re-declares `begin_play_purchase` with the flag gate FIRST (before the
--      catalogue lookup and the rate limit): returns
--      `{ allowed: false, refusal: 'cash_rail_disabled' }` so the Edge
--      Function answers 503 before calling the Google Developer API;
--    · re-declares `grant_play_purchase` with the flag gate FIRST (before the
--      idempotent-replay lookup, the rate limit and the product lookup): raises
--      P0001 with `detail = { "refusal": "cash_rail_disabled" }`. The flag read
--      and the grant share one transaction — there is no window in which a
--      flip lands between the check and the entitlement write.
--
--  ── WHAT IS DELIBERATELY NOT GATED ─────────────────────────────────────────
--  `ack_play_purchase` is NOT gated: acknowledging a purchase that was already
--  granted prevents Play's 3-day auto-refund of an unacknowledged purchase.
--  Blocking the ack when the rail is off would refund a user whose credits were
--  already minted. The flag stops NEW grants; it does not unmake old ones.
--
--  ── FAIL-CLOSED PREDICATE (measured) ───────────────────────────────────────
--  app_config.cash_rail_enabled →  server_flag_enabled('cash_rail_enabled')
--    true (JSON boolean)          →  true    (rail open)
--    false                        →  false   (rail refused)
--    "true" (JSON string)         →  false   (refused)
--    1 / null / {}                →  false   (refused)
--    row missing                  →  false   (refused)
--  Proved by supabase/tests/cash_rail_flag_gate.sql (F1–F7) and the gate checks
--  in supabase/checks/play-rail-check.ts.
--
--  ── DURABLE OFF-STATE + OPERATOR FLIP ──────────────────────────────────────
--  The durable off-state is `value = 'false'::jsonb`, NOT deleting the row: a
--  fresh apply / `db reset` re-seeds `true` from this file, so a deleted row
--  does not survive a reset (it still fails closed at runtime). Flip from the
--  Dashboard SQL editor or any service-role connection:
--
--    update public.app_config set value = 'false'::jsonb, updated_at = now()
--     where key = 'cash_rail_enabled';
--
--  ── REWARDED ADS ───────────────────────────────────────────────────────────
--  No server path grants points/credits for a rewarded ad yet (SCRUM-141/142
--  has no entry component; REWARDED_AD_ENTRY is null). `server_flag_enabled`
--  takes the key as an argument so that when the rewarded-ad grant path lands
--  it calls `server_flag_enabled('rewarded_ads_enabled')` with the same
--  fail-closed semantics — recorded in follow-up-items.md and doc 19 §12.65.
--
--  ── PRIVILEGES ────────────────────────────────────────────────────────────
--  server_flag_enabled: SECURITY DEFINER, EXECUTE revoked from public/anon/
--  authenticated, granted to service_role only. begin_play_purchase and
--  grant_play_purchase keep their SCRUM-285 posture (service_role only), and
--  their comment/revoke/grant statements are restated so this file stands alone.
--
--  A new migration rather than an edit to 20261229140000 (applied): same rule
--  as 0002 / 0003 / 0007 / 0008.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · the two knobs — seeded ON; a durable kill is value = 'false'::jsonb ═
insert into public.app_config (key, value) values
  ('cash_rail_enabled', 'true'::jsonb),
  ('rewarded_ads_enabled', 'true'::jsonb)
on conflict (key) do nothing;

-- ═══ 2 · app_config stays operator-only — close the client write grants ═════
revoke insert, update, delete, truncate on public.app_config from public, anon, authenticated;

-- ═══ 3 · server_flag_enabled — THE server-side flag read, FAIL-CLOSED ═══════
create or replace function public.server_flag_enabled(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- A JSONB COMPARISON, NOT A CAST. `value = 'true'::jsonb` is true ONLY for
  -- the JSON boolean `true`; a missing row, `false`, `null`, a string "true",
  -- a number or any malformed value all read false, and jsonb comparison has
  -- no exception path. A cast would raise on a malformed row.
  select coalesce(
    (select value = 'true'::jsonb
       from public.app_config
      where key = p_key),
    false)
$$;

comment on function public.server_flag_enabled(text) is
  'Server-side kill-switch read (SCRUM-299, t_542fef79): true ONLY when app_config row p_key is the JSON boolean true; a missing/false/malformed row reads false (fail-closed, no exception path). Called inside grant_play_purchase and begin_play_purchase for cash_rail_enabled; the rewarded-ad grant path must call it for rewarded_ads_enabled. SECURITY DEFINER, service_role only.';

revoke all on function public.server_flag_enabled(text) from public;
revoke all on function public.server_flag_enabled(text) from anon;
revoke all on function public.server_flag_enabled(text) from authenticated;
grant execute on function public.server_flag_enabled(text) to service_role;

-- ═══ 4 · begin_play_purchase — the flag gate runs FIRST (pre-flight) ════════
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

  if not public.server_flag_enabled('cash_rail_enabled') then
    return jsonb_build_object('allowed', false, 'refusal', 'cash_rail_disabled');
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
  'Cash-rail pre-flight: cash_rail_enabled kill-switch check (fail-closed, refusal cash_rail_disabled), server product catalogue check + per-user rate limit (6/min, rate_counters endpoint verify_play_purchase). Returns {allowed, refusal?} or the product row. SECURITY DEFINER, service_role only (SCRUM-285, SCRUM-299 gate).';

revoke execute on function public.begin_play_purchase(uuid, text) from public, anon, authenticated;
grant execute on function public.begin_play_purchase(uuid, text) to service_role;

-- ═══ 5 · grant_play_purchase — the flag read shares the grant transaction ═══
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

  if not public.server_flag_enabled('cash_rail_enabled') then
    raise exception 'the cash rail is switched off' using errcode = 'P0001',
      detail = json_build_object('refusal', 'cash_rail_disabled')::text;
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
  'The ONE transaction that grants a Play cash purchase: refuses closed with cash_rail_disabled unless app_config.cash_rail_enabled is the JSON boolean true (SCRUM-299, same transaction as the grant); idempotent on the SHA-256 digest of the purchase token (replay returns the recorded receipt), priced from play_products only, writes one credit topup ledger row for credits or the inventory grant for offerings/decorations. SECURITY DEFINER, service_role only — the verify-play-purchase Edge Function is its only caller (SCRUM-285).';

revoke execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  to service_role;
