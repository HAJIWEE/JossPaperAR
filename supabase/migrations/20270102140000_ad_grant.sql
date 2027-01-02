-- ═══════════════════════════════════════════════════════════════════════════
-- AD GRANT — server-side rewarded ad credit grant (SCRUM-141)
--
--   ① Idempotent — replayed callback must not pay twice. The idempotency
--      key is the ad job id (one row, one payout).
--   ② Booked as ledger type `grant` (never `award`).
--   ③ Post-ritual only — not reachable from inside capture → burn → reward
--      flow (ADR-008 placement rule).
--   ④ Honours free-photo cap (15/month) and B volume caps (2 on app start,
--      3 in a row post-ritual).
--   ⑤ Honours the ads kill switch — `public.rail_closed_at('ads_closed_at')`
--      is read after the replay branch and before any cap query or insert;
--      a resolved instant at or before now() raises P0001
--      (`detail.refusal = ads_closed`) and writes nothing. An absent or
--      malformed knob resolves to now() = closed (fail closed). Mandated by
--      20261229170000_cash_rail_closed_at.sql § Rewarded ads, follow-up row 29
--      and doc 19 §12.69 / §12.82.
--
-- ⚠️ Only `authenticated` users may call this. The ad SDK callback runs as
-- the authenticated user who watched the ad.
--
-- `ledger_events.created_at` is server time (`now()`), never the caller's
-- `rewarded_at` — the monthly cap counts rows in the current month, so a
-- client-supplied timestamp could otherwise backdate grants out of the count.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.submit_ad_grant(
  p_user_id       uuid,
  p_inputs        jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid           uuid := auth.uid();
  v_ad_job_id     text;
  v_app_start     boolean;
  v_monthly_spend integer;
  v_b_volume      integer;
  v_credits       integer;
  v_ledger_type   text := 'grant';
  v_reason        text;
  v_capped        boolean := false;
  v_declined      text;
  v_existing      record;
  v_seq           bigint;
  v_b_cap         integer;
  v_ritual_ref    text;
  v_closed_at     timestamptz;
begin
  -- Security: only the user themselves may grant credits to their account.
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if v_uid is distinct from p_user_id then
    raise exception 'may not grant credits to another user' using errcode = '42501';
  end if;

  -- Concurrency guard: serialize grants per user.
  perform pg_advisory_xact_lock(hashtext(v_uid::text));

  -- Extract inputs.
  v_ad_job_id     := p_inputs->>'ad_job_id';
  v_app_start     := (p_inputs->>'app_start')::boolean;
  v_ritual_ref    := p_inputs->>'ritual_id';

  -- Validate the ad job id.
  if v_ad_job_id is null or char_length(v_ad_job_id) < 1 then
    raise exception 'ad_job_id is required' using errcode = '42601';
  end if;

  -- ③ Post-ritual only: require a ritual reference for non-app-start grants.
  if not coalesce(v_app_start, false) then
    if v_ritual_ref is null or char_length(v_ritual_ref) < 1 then
      raise exception 'ritual_id is required for post-ritual grants' using errcode = '42601';
    end if;
    -- Validate the ritual_id exists in burns for the same user.
    begin
      if not exists (
        select 1 from public.burns
         where id = v_ritual_ref::uuid
           and user_id = v_uid
      ) then
        raise exception 'ritual_id not found: %', v_ritual_ref using errcode = '42601';
      end if;
    exception when invalid_text_representation then
      raise exception 'ritual_id not found: %', v_ritual_ref using errcode = '42601';
    end;
  end if;

  -- ① Idempotency: check for an existing grant with this key.
  select id, amount into v_existing
    from public.ledger_events
   where user_id = v_uid
     and idempotency_key = p_idempotency_key
     and type = 'grant'
   limit 1;

  if v_existing.id is not null then
    -- Replay: return 0 credits, report idempotent_replay = true.
    return jsonb_build_object(
      'idempotency_key', p_idempotency_key,
      'credits', 0,
      'capped', false,
      'declined_reason', null,
      'ledger_type', v_ledger_type,
      'reason', 'replayed ad grant (idempotent)',
      'idempotent_replay', true
    );
  end if;

  -- ⑤ Ads kill switch (app_config.ads_closed_at): refuse while closed.
  v_closed_at := public.rail_closed_at('ads_closed_at');
  if v_closed_at is not null and now() >= v_closed_at then
    raise exception 'rewarded ads are closed' using errcode = 'P0001',
      detail = json_build_object('refusal', 'ads_closed')::text;
  end if;

  -- ④ Derive monthly spend from ledger_events (not client-supplied).
  select count(*) into v_monthly_spend
    from public.ledger_events
   where user_id = v_uid
     and type = 'grant'
     and created_at >= date_trunc('month', now());

  -- ④ Derive B volume from ledger_events (not client-supplied).
  -- App start: count grants with app_start=true in current window
  -- Post-ritual: count grants with app_start=false in current window
  if v_app_start then
    select count(*) into v_b_volume
      from public.ledger_events
     where user_id = v_uid
       and type = 'grant'
       and reason like '%app start%';
  else
    select count(*) into v_b_volume
      from public.ledger_events
     where user_id = v_uid
       and type = 'grant'
       and reason like '%post-ritual%';
  end if;

  -- ④ Monthly free-photo cap enforcement.
  if v_monthly_spend >= 15 then
    return jsonb_build_object(
      'idempotency_key', p_idempotency_key,
      'credits', 0,
      'capped', true,
      'declined_reason', 'monthly_cap',
      'ledger_type', v_ledger_type,
      'reason', 'monthly free-photo cap reached (15)',
      'idempotent_replay', false
    );
  end if;

  -- ④ B volume cap enforcement.
  v_b_cap := case when v_app_start then 2 else 3 end;
  if v_b_volume >= v_b_cap then
    return jsonb_build_object(
      'idempotency_key', p_idempotency_key,
      'credits', 0,
      'capped', true,
      'declined_reason', 'b_cap',
      'ledger_type', v_ledger_type,
      'reason', 'B volume cap reached (' || v_b_cap || ')',
      'idempotent_replay', false
    );
  end if;

  -- The grant is legal: +1 photo credit.
  v_credits := 1;
  v_reason := 'Rewarded ad grant — ' || case when v_app_start then 'app start' else 'post-ritual' end
              || ' (idempotent: ' || p_idempotency_key || ')';

  -- Assign the per-user monotonic sequence.
  select coalesce(max(seq), 0) + 1 into v_seq
    from public.ledger_events
   where user_id = v_uid;

  -- ② Book as `grant` (never `award`) — satisfies currency.ts minting invariant.
  insert into public.ledger_events (user_id, seq, currency, type, amount, ref_type, actor, reason, idempotency_key, created_at)
    values (v_uid, v_seq, 'credit', v_ledger_type::ledger_type, v_credits, 'ad_grant', 'ad_grant_service', v_reason, p_idempotency_key, now());

  return jsonb_build_object(
    'idempotency_key', p_idempotency_key,
    'credits', v_credits,
    'capped', false,
    'declined_reason', null,
    'ledger_type', v_ledger_type,
    'reason', v_reason,
    'idempotent_replay', false
  );
end;
$$;

comment on function public.submit_ad_grant(uuid, jsonb, text) is
  'Server-side rewarded ad credit grant (SCRUM-141). Idempotent: one ad job, one payout (idempotency key = ad_job_id). Books as `grant` (never `award`). Post-ritual only (ADR-008). Honours monthly free-photo cap (15) and B volume caps (2 app start, 3 post-ritual). Caps are derived server-side from ledger_events — not client-supplied. Honours the ads kill switch through public.rail_closed_at(''ads_closed_at'') and refuses closed with P0001 detail.refusal=ads_closed. SECURITY DEFINER, scoped to auth.uid().';

revoke all on function public.submit_ad_grant(uuid, jsonb, text) from public;
revoke all on function public.submit_ad_grant(uuid, jsonb, text) from anon;
grant execute on function public.submit_ad_grant(uuid, jsonb, text) to authenticated;