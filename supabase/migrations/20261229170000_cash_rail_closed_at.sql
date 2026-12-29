-- ═══════════════════════════════════════════════════════════════════════════
--  THE CASH-RAIL KILL SWITCH — the timestamp knob, enforced on the server
--  SCRUM-299 · SCRUM-310 spec · P3 finding batch (1) · kanban t_542fef79
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  security-engineer's P3 finding on PR #150 (t_6c15e6d4): client_feature_flags()
--  was an advisory UI gate only. That was accurate when raised, but SCRUM-285
--  then landed the server cash-rail path (20261229140000_play_purchase_grant.sql
--  + verify-play-purchase) which read no flag, so flipping the knob off was
--  cosmetic for a modified or stale client.
--
--  The authoritative knob shape is the PM decision on SCRUM-299 (Jira comments
--  10936, 10940, 11000) recorded in SCRUM-310 (card t_545060fa): a TIMESTAMP,
--  not the booleans PR #150's unmerged migration defined. SCRUM-299 comment
--  10930 AC requires that a token issued BEFORE the flip is still verified and
--  granted while a token bought AT OR AFTER the flip is refused — a boolean
--  cannot express that boundary; `purchase_time >= closed_at` can. The boolean
--  keys cash_rail_enabled / rewarded_ads_enabled are retired here.
--
--  This file supersedes the earlier boolean-gate draft that shipped inside this
--  same PR and keeps the server gate wired end to end:
--    · app_config.cash_rail_closed_at / ads_closed_at — JSON null = open; JSON
--      ISO-8601 string = the rail is closed from that instant. Both seeded as
--      JSON null (`on conflict (key) do nothing`, so an operator's later write
--      is never stomped). Writes stay service_role-only.
--    · Absent row, non-string value or unparseable timestamp ⇒ effective
--      closed-at is now() (fail closed). The predicate NEVER raises.
--    · public.rail_closed_at(p_key text) — the ONE SECURITY DEFINER predicate
--      (service_role-only, never client-callable), used by BOTH
--      client_feature_flags() and grant_play_purchase().
--    · public.client_feature_flags() — re-declared with the SAME signature and
--      field names (cash_rail_enabled boolean, rewarded_ads_enabled boolean);
--      each value is now derived with DB now(): closed_at is null or
--      now() < closed_at. Grants unchanged (revoked from public/anon, granted to
--      authenticated).
--    · public.grant_play_purchase(uuid, text, text, text, timestamptz) —
--      re-declared from the 20261229150000_play_purchase_budget_and_components.sql
--      body (keeping its `coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code])`
--      bundle guard), with the closed-at gate IMMEDIATELY AFTER the idempotent
--      replay block and BEFORE the advisory lock / rate limit. A replay of an
--      already-granted token returns its recorded receipt even while the rail is
--      closed (idempotency wins before the flag; no second ledger row).
--    · begin_play_purchase is NOT re-declared and reads NO knob: it cannot know
--      purchaseTime before the Play API call, and a pre-flip purchase must still
--      be verified and granted (SCRUM-299 comment 10936). The grant transaction
--      is the only authority — there is no pre-flight short-circuit.
--    · ack_play_purchase is NOT gated: acknowledging an already-granted purchase
--      prevents Play's 3-day auto-refund; the flag stops NEW grants and does not
--      unmake old ones.
--
--  ── ERROR CONTRACT (grant_play_purchase) ────────────────────────────────────
--  | errcode | detail.refusal     | when                                             |
--  | ------- | ------------------ | ------------------------------------------------ |
--  | P0001   | cash_rail_closed   | p_purchase_time >= effective cash_rail_closed_at |
--  (equality is closed; the refusal happens before any write, so zero ledger
--  rows, no play_purchases row and no inventory row are written.)
--  supabase/functions/_shared/playpurchase.ts maps refusal cash_rail_closed to
--  HTTP 409 (stable code `cash_rail_closed`, same style as purchase_token_reused).
--
--  ── TRUTH TABLE ─────────────────────────────────────────────────────────────
--  | cash_rail_closed_at        | purchase_time              | result               |
--  | -------------------------- | -------------------------- | -------------------- |
--  | JSON null (seeded)         | any verified token         | grant, one ledger row |
--  | closed_at set              | purchase_time < closed_at  | grant (pre-flip sale) |
--  | closed_at set              | purchase_time = closed_at  | P0001 cash_rail_closed |
--  | closed_at set              | purchase_time > closed_at  | P0001 cash_rail_closed |
--  | row absent                 | any past purchase_time     | flag false; grant still succeeds |
--  | malformed ("yes", 1, {"a":1}, unparseable date) | past purchase_time | flag false; grant still succeeds; no exception |
--  | closed_at set              | replay of an already-granted token | recorded receipt, idempotent_replay true, no second ledger row |
--  ads_closed_at: null / future / past / absent / malformed ⇒
--    client_feature_flags().rewarded_ads_enabled = true / true / false / false / false
--
--  ── RETIRING THE BOOLEAN KEYS ───────────────────────────────────────────────
--  PR #150's 20261229120000_feature_flags_kill_switch.sql (unmerged when this
--  was written; if it merges it sorts BEFORE this version) seeds the boolean
--  rows cash_rail_enabled / rewarded_ads_enabled and defines client_feature_flags()
--  from them. A db reset replays that file then this one, so: when a boolean row
--  is present and its value is NOT the JSON boolean true, the matching
--  *_closed_at is first seeded with to_jsonb(now()) (preserving a closed state),
--  then both boolean rows are deleted. client_feature_flags() is re-declared
--  above, so no function reads the boolean keys after this file.
--
--  ── OPERATOR FLIP (Dashboard SQL editor / any service-role connection) ──────
--    close the cash rail:
--      update public.app_config set value = to_jsonb(now()), updated_at = now()
--       where key = 'cash_rail_closed_at';
--    reopen it:
--      update public.app_config set value = 'null'::jsonb, updated_at = now()
--       where key = 'cash_rail_closed_at';
--    rewarded ads use key 'ads_closed_at' with the same two statements.
--  Deleting the row is also a kill (fail closed), but `null` is the durable
--  open state and a timestamp the durable closed state.
--
--  ── REWARDED ADS ────────────────────────────────────────────────────────────
--  No server path grants points/credits for a rewarded ad yet (SCRUM-141/142;
--  REWARDED_AD_ENTRY is null). When that path lands it must call
--  public.rail_closed_at('ads_closed_at') and refuse closed when the resolved
--  instant is at or before the ad grant time — recorded in follow-up-items.md
--  row 21 and doc 19 §12.65.
--
--  ── PRIVILEGES ──────────────────────────────────────────────────────────────
--  rail_closed_at: SECURITY DEFINER, EXECUTE revoked from public / anon /
--  authenticated, granted to service_role only. client_feature_flags: granted
--  to authenticated (revoked from public / anon), unchanged from SCRUM-299.
--  app_config client writes revoked again (replay-safe defence in depth).
--
--  A NEW version number, not an edit: 20261229140000 and 20261229150000 are
--  applied (or queued to be). Version 20261229170000 is chosen so it collides
--  with neither 20261229120000 (PR #150) nor 20261229160000 (reserved on the
--  SCRUM-310 card), and sorts after both.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · THE TWO KNOBS — seeded JSON null (open) ════════════════════════════
insert into public.app_config (key, value) values
  ('cash_rail_closed_at', 'null'::jsonb),
  ('ads_closed_at', 'null'::jsonb)
on conflict (key) do nothing;

-- ═══ 2 · RETIRE THE BOOLEAN KEYS — preserve a closed state before deleting ══
do $retire$
begin
  if exists (
    select 1 from public.app_config
     where key = 'cash_rail_enabled'
       and value is distinct from 'true'::jsonb
  ) then
    update public.app_config
       set value = to_jsonb(now()), updated_at = now()
     where key = 'cash_rail_closed_at'
       and value = 'null'::jsonb;
  end if;

  if exists (
    select 1 from public.app_config
     where key = 'rewarded_ads_enabled'
       and value is distinct from 'true'::jsonb
  ) then
    update public.app_config
       set value = to_jsonb(now()), updated_at = now()
     where key = 'ads_closed_at'
       and value = 'null'::jsonb;
  end if;
end
$retire$;

delete from public.app_config
 where key in ('cash_rail_enabled', 'rewarded_ads_enabled');

-- ═══ 3 · app_config WRITES STAY service_role-ONLY ═══════════════════════════
revoke insert, update, delete, truncate on public.app_config from public, anon, authenticated;

-- ═══ 4 · rail_closed_at — THE predicate, fail-closed, NEVER raises ══════════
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

-- ═══ 5 · client_feature_flags — SAME signature and field names, DB now() ════
create or replace function public.client_feature_flags()
returns table (cash_rail_enabled boolean, rewarded_ads_enabled boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    coalesce(
      public.rail_closed_at('cash_rail_closed_at') is null
        or now() < public.rail_closed_at('cash_rail_closed_at'),
      false),
    coalesce(
      public.rail_closed_at('ads_closed_at') is null
        or now() < public.rail_closed_at('ads_closed_at'),
      false)
$$;

comment on function public.client_feature_flags() is
  'The server-read kill switches (SCRUM-299, SCRUM-310): cash_rail_enabled is true when app_config.cash_rail_closed_at is JSON null or in the future, rewarded_ads_enabled likewise for ads_closed_at; an absent or malformed row resolves through rail_closed_at() to now() and reads false (fail closed). Field names are kept so the approved client is unchanged. Authenticated-only EXECUTE.';

revoke all on function public.client_feature_flags() from public;
revoke all on function public.client_feature_flags() from anon;
grant execute on function public.client_feature_flags() to authenticated;

comment on table public.app_config is
  'Server-only config knobs (RLS on, no policies). Read through definer functions, never from the client: daily_ai_budget_micros, credits_visible, consent_enforcement_enabled, current_notice_version, cash_rail_closed_at, ads_closed_at. Writes are service_role-only (privileges revoked from public/anon/authenticated, SCRUM-299).';

-- ═══ 6 · grant_play_purchase — replay FIRST, then the closed-at gate ════════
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
  'The ONE transaction that grants a Play cash purchase: idempotent on the SHA-256 digest of the purchase token (replay returns the recorded receipt first, even when the rail is closed), priced from play_products only, writes one credit topup ledger row for credits or the inventory grant for offerings/decorations (a bundle grants its composed_of components; an empty composed_of grants the item itself, matching purchase_item). Refuses closed with P0001 and refusal cash_rail_closed when app_config.cash_rail_closed_at resolves to an instant at or before p_purchase_time (equality is closed; absent or malformed resolves to now()); a purchase before the closed-at instant still grants. SECURITY DEFINER, service_role only — the verify-play-purchase Edge Function is its only caller (SCRUM-285, SCRUM-310).';

revoke execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  to service_role;
