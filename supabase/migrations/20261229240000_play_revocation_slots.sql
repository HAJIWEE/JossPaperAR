-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR SLOTS — the revocation branch: a refunded slot purchase lowers the
--  clan's ancestor_cap, floored at max(10, live ancestor count)
--  SCRUM-47 · Sprint 6 · kanban card t_9a01e1a7
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  SCRUM-312 (Done, owner Gwee Jia Han, 2026-12-29) settled Q2 = A: a refunded
--  or revoked slot purchase lowers the clan's cap back, FLOORED at
--  max(10, live ancestor count) — a clan never loses ancestors it already holds.
--  The floor is evaluated ONCE, at revocation time: when live ancestors already
--  fill the post-reversal cap the floor holds and `slots_reversed = 0` is
--  recorded; archiving tablets later does NOT re-apply that held reversal, so
--  the cap stays above 10 permanently (owner decision 2026-12-30, SCRUM-47 —
--  doc 19 §12.66). The reversal is recorded on the revocation row as
--  `play_revocations.slots_reversed` (the mirror of `credits_reversed` /
--  `items_reversed`).
--
--  ⚠️ SEQUENCING: this file extends SCRUM-309's refund rail
--  (`20261229160000_play_revocation.sql`: the `play_revocations` table and
--  `record_play_revocation`). It MUST sort after that file — see WHEN below.
--
--  ── WHAT ────────────────────────────────────────────────────────────────────
--   · public.play_revocations — a new `slots_reversed integer not null default 0
--     check (slots_reversed >= 0)` column: the number of ancestor slots the
--     revocation ACTUALLY removed from the clan cap (0 when the floor held).
--   · public.record_play_revocation — re-declared IN FULL with the `slots`
--     branch: a revoked purchase with `kind = 'slots'` lowers that purchase's
--     clan (`play_purchases.clan_id`) `ancestor_cap` and records the reduction.
--     The credits and items branches are unchanged (SCRUM-311 / SCRUM-309).
--
--  ── HOW (the slots branch) ──────────────────────────────────────────────────
--  For a granted purchase with kind = 'slots' and a recorded clan_id:
--    1 · lock the clan row `for update` (a concurrent slot grant or revocation
--        for the same clan serialises on the cap).
--    2 · live := count(*) of that clan's `ancestors` rows with archived_at NULL.
--    3 · floor := least(cap, greatest(10, live)).
--          `greatest(10, live)` is the SCRUM-312 promise (the free 10, or the
--          tablets the clan already holds when that is more); the outer
--          `least(cap, …)` keeps a revocation from RAISING a cap that sits
--          below the floor.
--    4 · new_cap := greatest(cap - slots_granted, floor).
--    5 · slots_reversed := cap - new_cap; the row records it, and the clan cap
--       is updated only when slots_reversed > 0.
--  A slots purchase whose clan was deleted (`clan_id` NULL via `on delete set
--  null`) records slots_reversed 0 and changes nothing.
--
--  ── WHEN ────────────────────────────────────────────────────────────────────
--  A NEW version number, sorting AFTER 20261229160000_play_revocation.sql — the
--  table and function it extends are created there and that file is never
--  edited. `record_play_revocation` is re-declared here IN FULL, so this file
--  is the latest definition of it. Version 20261229230000 is taken by
--  20261229230000_captures_storage_path_pinned.sql (SCRUM-300 follow-up,
--  open PR #161): `supabase_migrations.schema_migrations.version` is the
--  primary key, so two migration files cannot share a version — this file
--  is 20261229240000.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · play_revocations — the slot reversal record ════════════════════════
alter table public.play_revocations
  add column slots_reversed integer not null default 0 check (slots_reversed >= 0);

comment on column public.play_revocations.slots_reversed is
  'Ancestor slots actually removed from the purchase clan ancestor_cap by this revocation (lowered by slots_granted, floored at max(10, live ancestors)); 0 for every other kind and when the floor held';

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
  c_free_ancestor_cap constant integer := 10;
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
  v_slots_reversed    integer := 0;
  v_balance           bigint := 0;
  v_item              text;
  v_qty               integer;
  v_seq               bigint;
  v_clan_cap          smallint;
  v_live              bigint;
  v_floor             integer;
  v_new_cap           integer;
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

  -- ── 3 · A GRANTED PURCHASE — the claw-back ─────────────────────────────────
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

  -- slots — lower the purchase's clan cap, floored at max(10, live ancestors)
  if v_purchase.kind = 'slots' and v_purchase.clan_id is not null then
    select ancestor_cap into v_clan_cap
      from public.clans where id = v_purchase.clan_id
       for update;
    if v_clan_cap is not null then
      select count(*) into v_live
        from public.ancestors
       where clan_id = v_purchase.clan_id and archived_at is null;
      v_floor := least(v_clan_cap::integer, greatest(c_free_ancestor_cap, v_live::integer));
      v_new_cap := greatest(v_clan_cap::integer - v_purchase.slots_granted, v_floor);
      v_slots_reversed := v_clan_cap::integer - v_new_cap;
    end if;
  end if;

  -- the revocation row first — it carries the id the ledger row refers to
  insert into public.play_revocations (
    play_purchase_id, user_id, purchase_token_digest, source, event_id, order_id,
    voided_time, voided_reason, voided_source, refund_type, product_type,
    outcome, credits_reversed, items_reversed, slots_reversed
  ) values (
    v_purchase.id, v_uid, v_digest, v_source, v_event_id, v_order_id,
    p_voided_time, p_voided_reason, p_voided_source, p_refund_type, p_product_type,
    'clawed_back', v_credits_reversed, v_items_reversed, v_slots_reversed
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

  -- lower the clan cap by the reversed slots (only when the floor allowed it)
  if v_slots_reversed > 0 then
    update public.clans
       set ancestor_cap = v_new_cap::smallint
     where id = v_purchase.clan_id;
  end if;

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
    'slots_reversed',   v_slots_reversed,
    'credit_balance',   v_balance
  );
end;
$$;

comment on function public.record_play_revocation(text, text, text, text, timestamptz, integer, integer, integer, integer) is
  'Records a Play refund/revocation once per token (UNIQUE purchase_token_digest) and applies the SCRUM-311 policy plus the SCRUM-47 slots branch: credits clawed back to the unspent balance (ledger credit/refund row, floored at zero, no row when zero), purchased item copies decremented from inventory (floor 0) with an emptied decoration unequipped, and a kind=slots purchase lowering its clan ancestor_cap by slots_granted floored at max(10, live ancestor count) with slots_reversed recorded. SECURITY DEFINER, service_role only — play-rtdn and play-voided-sweep are its only callers (SCRUM-309, SCRUM-47).';

revoke execute on function public.record_play_revocation(text, text, text, text, timestamptz, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_play_revocation(text, text, text, text, timestamptz, integer, integer, integer, integer)
  to service_role;
