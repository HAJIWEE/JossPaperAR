-- ═══════════════════════════════════════════════════════════════════════════
--  GOOGLE PLAY CASH RAIL — charge the replay-resume path (SCRUM-285 follow-up)
--  Sprint 6 · kanban t_634ca23b · finding t_9b242833 (P3)
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  20261229190000_play_purchase_consume.sql answers a replay FIRST, before the
--  product lookup, the per-user rate limit and the daily Play API budget take.
--  That is PR #156's rule — a retry never fails the receipt. The Edge Function
--  (verify-play-purchase §6) still makes provider calls on a replay whose
--  recorded receipt is UNSETTLED: one `purchases.products.get` refresh plus one
--  `consume` / `acknowledge`. Those calls were charged to neither the 6/min
--  per-user limiter nor the project-wide daily budget, so a granted-but-
--  unsettled token could be replayed repeatedly to spend Play Developer API
--  quota unthrottled.
--
--  Both gates (`rate_limit_allow`, `play_api_quota_take`) are revoked from
--  service_role, so they can only run inside this SECURITY DEFINER RPC.
--
--  ── WHAT CHANGES ────────────────────────────────────────────────────────────
--  ONLY public.begin_play_purchase(uuid, text, text) is re-created IN FULL.
--  `grant_play_purchase` is NOT re-declared here — 20261229220000_play_slots.sql
--  owns its complete latest definition.
--
--  · SETTLED replay (consumable with consumed_at set, or decoration with
--    acknowledged_at set): UNCHANGED — recorded receipt, no rate limit, no
--    budget take. The Edge Function's settlement step is 'none', so no provider
--    call follows either.
--  · UNSETTLED replay (a null play_products.consumable counts as unsettled):
--    the per-user limiter (`rate_limit_allow(p_actor, 'verify_play_purchase',
--    c_per_min)`) runs, then, only if it allows, the daily budget
--    (`play_api_quota_take(c_provider_calls)`, c_provider_calls = 2).
--    If either gate refuses the answer is STILL `allowed: true, replay: true`
--    with the recorded `receipt` — the receipt is never refused; the provider
--    calls are what gets throttled. The replay jsonb gains ONE top-level gate
--    field `resume_allowed` (false when a gate refused). `receipt` is
--    unchanged. The Edge Function skips its provider calls when
--    `resume_allowed` is false.
--  · FRESH path: unchanged (catalogue check, per-user rate limit, daily budget
--    take, all before any provider call).
--
--  ── ERROR CONTRACT ──────────────────────────────────────────────────────────
--  | errcode | detail.refusal     | when                                              |
--  | ------- | ------------------ | ------------------------------------------------- |
--  | 42501   | not_signed_in      | p_actor is null                                   |
--  | 23503   | (no detail)        | no profiles row for p_actor                       |
--  | 23514   | purchase_revoked   | a play_revocations row exists (before the replay) |
--  Fresh-path refusals are still the jsonb shapes `{allowed:false, refusal:
--  'unknown_product'|'rate_limited'}`.
--
--  ── SEQUENCING ──────────────────────────────────────────────────────────────
--  Re-derived from the 20261229190000_play_purchase_consume.sql body (the
--  previous latest definition of begin_play_purchase) and carries forward
--  everything it had: the null-actor / profile checks, the purchase_revoked
--  refusal before the replay branch, the replay-first block, the 3-argument
--  signature with `p_purchase_token text default null`, the catalogue check,
--  the per-user rate limit and `play_api_quota_take(c_provider_calls)` on the
--  fresh path. This file sorts after every migration on origin/main and is the
--  new LATEST definition of begin_play_purchase — any later re-declaration must
--  re-derive from THIS body.
--
--  ── PRIVILEGES ──────────────────────────────────────────────────────────────
--  SECURITY DEFINER, `set search_path = public, pg_temp`, EXECUTE revoked from
--  public, anon and authenticated; granted to service_role only.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · begin_play_purchase — replay first; unsettled replays are charged ══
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
  v_settled boolean;
  v_resume_allowed boolean;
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

      -- a settled receipt makes no provider call: free. An unsettled replay
      -- reserves the per-user rate limit first, then the daily budget.
      v_settled := case v_product.consumable
        when true  then v_existing.consumed_at is not null
        when false then v_existing.acknowledged_at is not null
      end;
      if not coalesce(v_settled, false) then
        v_resume_allowed := public.rate_limit_allow(p_actor, 'verify_play_purchase', c_per_min);
        if v_resume_allowed then
          v_resume_allowed := public.play_api_quota_take(c_provider_calls);
        end if;
      else
        v_resume_allowed := true;
      end if;

      return jsonb_build_object(
        'allowed',        true,
        'replay',         true,
        'resume_allowed', v_resume_allowed,
        'product_id',     v_product.product_id,
        'kind',           v_product.kind,
        'credits',        v_product.credits,
        'item_code',      v_product.item_code,
        'consumable',     v_product.consumable,
        'receipt',        jsonb_build_object(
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
  'Cash-rail pre-flight: a token with a play_revocations row is refused first (23514 purchase_revoked); then the replay lookup (same account + product → recorded receipt with a top-level resume_allowed gate — a settled replay takes no rate limit and no budget; an unsettled replay reserves the per-user 6/min limiter then the project-wide daily provider-call budget, and answers resume_allowed:false when either refuses, never refusing the receipt), then the server product catalogue check, the per-user rate limit (6/min, rate_counters endpoint verify_play_purchase) and the project-wide daily provider-call budget (play_api_quota_take, 2 calls reserved) on the fresh path. Returns {allowed, replay, resume_allowed, consumable, ...} or {allowed:false, refusal}. SECURITY DEFINER, service_role only (SCRUM-285, SCRUM-309).';

revoke execute on function public.begin_play_purchase(uuid, text, text) from public, anon, authenticated;
grant execute on function public.begin_play_purchase(uuid, text, text) to service_role;
