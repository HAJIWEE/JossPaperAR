-- ═══════════════════════════════════════════════════════════════════════════
--  GOOGLE PLAY CASH RAIL — project-wide daily provider-call budget + the
--  bundle-components guard
--  SCRUM-285 · kanban t_f5ee8cc7 (findings batch)
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  Two non-blocking findings from the SCRUM-285 review gate on
--  20261229140000_play_purchase_grant.sql:
--
--  1 · P3 — no project-wide budget on Google Play Developer API calls. The only
--      throttle was the per-user 6/min counter, so every authenticated account
--      can spend 6 provider lookups/min (≈ 8,640/day) with a token string that
--      need not be valid. Accounts sign in anonymously, so ~23 accounts in a
--      day exhaust the default per-project Play Developer API quota (order
--      200k queries/day) and turn the rail into a 502 for everyone. This
--      migration adds a project-wide DAILY budget on provider calls, checked
--      in begin_play_purchase BEFORE the provider call and refused with the
--      existing `rate_limited` refusal shape. Compare
--      app_config.daily_ai_budget_micros (SCRUM-126 class).
--
--  2 · P4 — grant_play_purchase resolved bundle components with
--      `coalesce(c.composed_of, array[c.code])`. A catalogue row whose
--      composed_of is the EMPTY array '{}' (not NULL) makes coalesce return
--      '{}': the play_purchases row is written and the purchase is granted
--      with items_granted [] and zero inventory rows. purchase_item
--      (20261121120000_purchase_item_machine_readable_refusal.sql:168) guards
--      the same column with `array_length(...) > 0`; this migration mirrors it
--      with `coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code])`.
--
--  ── HOW ─────────────────────────────────────────────────────────────────────
--  · app_config.daily_play_api_calls — the budget knob, integer calls per UTC
--    day (public.burn_day()). Seeded at 2000 ≈ 1,000 verified purchases per
--    day, ~1% of the ~200k/day project quota. A missing or non-numeric row
--    reads as 0 and FAILS CLOSED, the same reading ai_budget_micros() gives.
--  · public.play_api_quota — the project-wide counter, one row per UTC day.
--    RLS on, no policy, no client grants; written only by
--    play_api_quota_take(), which runs inside the definer RPC.
--  · public.play_api_quota_take(p_calls) — SECURITY DEFINER; increments
--    today's row and returns TRUE while the day's count is within the budget.
--  · begin_play_purchase reserves 2 provider calls per allowed pre-flight
--    (purchases.products.get and, after the grant, :acknowledge), so the
--    recorded count is an UPPER BOUND on calls spent: the budget can be hit
--    early, never late. An unknown product or a per-user rate-limit refusal
--    consumes nothing.
--  · begin_play_purchase and grant_play_purchase are re-created here IN FULL,
--    so this file is the latest definition of both. Any later migration that
--    replaces either one — the SCRUM-299 kill switch (t_8b66edca) in
--    particular — must re-derive from this body.
--
--  ── WHEN ────────────────────────────────────────────────────────────────────
--  A NEW version number, not an edit: 20261229140000_play_purchase_grant.sql
--  is applied by the merge lane (supabase db push --linked), and an applied
--  migration is never edited.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · THE BUDGET KNOB ════════════════════════════════════════════════════
insert into public.app_config (key, value) values ('daily_play_api_calls', '2000'::jsonb)
on conflict (key) do nothing;

create or replace function public.play_api_daily_budget()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
           (select (value #>> '{}')::integer
              from public.app_config
             where key = 'daily_play_api_calls'
               and jsonb_typeof(value) = 'number'),
           0)
$$;

comment on function public.play_api_daily_budget() is
  'The configured daily cap on Google Play Developer API calls, from app_config.daily_play_api_calls. A missing or non-numeric row reads as 0, which FAILS CLOSED: an unset budget refuses every provider call rather than allowing it. Internal — no client grant (SCRUM-285).';

-- ═══ 2 · THE PROJECT-WIDE DAILY COUNTER ═════════════════════════════════════
create table if not exists public.play_api_quota (
  day        date primary key,
  calls      integer not null default 0 check (calls >= 0),
  updated_at timestamptz not null default now()
);

comment on table public.play_api_quota is
  'Project-wide daily count of Google Play Developer API calls reserved by begin_play_purchase, one row per UTC day. RLS on, no client grants; written only through play_api_quota_take() (SCRUM-285).';

alter table public.play_api_quota enable row level security;
revoke all on public.play_api_quota from public, anon, authenticated;

create or replace function public.play_api_quota_take(p_calls integer default 1)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_calls_to_take constant integer := greatest(coalesce(p_calls, 1), 0);
  v_day           date := public.burn_day();
  v_calls         integer;
begin
  insert into public.play_api_quota (day, calls, updated_at)
  values (v_day, v_calls_to_take, now())
  on conflict (day) do update
    set calls      = public.play_api_quota.calls + v_calls_to_take,
        updated_at = now()
  returning calls into v_calls;
  return v_calls <= public.play_api_daily_budget();
end;
$$;

comment on function public.play_api_quota_take(integer) is
  'Reserves p_calls (default 1) from the project-wide daily Google Play Developer API budget: increments today''s play_api_quota row and returns TRUE while the day''s count is within app_config.daily_play_api_calls. A missing knob reads as 0 and refuses. Internal — no client grant (SCRUM-285).';

revoke execute on function public.play_api_daily_budget() from public, anon, authenticated, service_role;
revoke execute on function public.play_api_quota_take(integer) from public, anon, authenticated, service_role;

-- ═══ 3 · begin_play_purchase — pre-flight + the project-wide budget gate ═════
create or replace function public.begin_play_purchase(p_actor uuid, p_product_id text)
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

  if not public.play_api_quota_take(c_provider_calls) then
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
  'Cash-rail pre-flight: server product catalogue check, the per-user rate limit (6/min, rate_counters endpoint verify_play_purchase) and the project-wide daily provider-call budget (play_api_quota_take, 2 calls reserved). Returns {allowed, refusal?} or the product row. SECURITY DEFINER, service_role only (SCRUM-285).';

revoke execute on function public.begin_play_purchase(uuid, text) from public, anon, authenticated;
grant execute on function public.begin_play_purchase(uuid, text) to service_role;

-- ═══ 4 · grant_play_purchase — THE ONE TRANSACTION THAT GRANTS ══════════════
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
  'The ONE transaction that grants a Play cash purchase: idempotent on the SHA-256 digest of the purchase token (replay returns the recorded receipt), priced from play_products only, writes one credit topup ledger row for credits or the inventory grant for offerings/decorations (a bundle grants its composed_of components; an empty composed_of grants the item itself, matching purchase_item). SECURITY DEFINER, service_role only — the verify-play-purchase Edge Function is its only caller (SCRUM-285).';

revoke execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_play_purchase(uuid, text, text, text, timestamptz)
  to service_role;
