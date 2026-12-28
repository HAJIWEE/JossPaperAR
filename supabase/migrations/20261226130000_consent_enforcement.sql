-- ═══════════════════════════════════════════════════════════════════════════
--  SERVER-SIDE CONSENT ENFORCEMENT — t_900845eb · review 2026-12-26
--
--  Option C, deferred from the UI-only decline path (Option A). The decline path
--  records `granted: false` but the RPCs did not ENFORCE it: `submit_burn` /
--  `request_cartoonize` ran unconditionally, so a declined (or never-consented)
--  user could still burn. This adds the server-side precondition.
--
--  ── WHY FLAG-GATED (Path 2) ────────────────────────────────────────────────
--  "Code shipped" and "enforcement live" are DECOUPLED. The setting
--  (`app_config.consent_enforcement_enabled`) defaults to false, so this migration is a no-op on
--  apply. Flip it to true ONLY after re-consent rates are observed (count of rows recording a
--  grant for the previous notice version (n2) against total users) — enforcing before dormant
--  users have re-consented would lock them out of the core act with no in-app explanation path.
--
--  ── VERSION-SPECIFIC MATCH (option c · user ruling 2026-12-26) ─────────────
--  The precondition checks `granted = true` for `ritual_data` AND that the row's
--  notice_version equals `app_config.current_notice_version` — the policy-version
--  reference seeded below. When the notice copy changes materially, the operator
--  bumps the knob to the new version: with enforcement on, every user must then
--  re-consent under the new wording before their next ritual action — "users stay
--  in the loop". The RPC still never hardcodes the frontend's NOTICE_VERSION
--  constant; the knob IS the single, deliberate coupling point (bump it in
--  lockstep with a frontend NOTICE_VERSION ship). If the knob is unset or
--  malformed (non-string jsonb), the reader returns NULL and the version check
--  DEGRADES to any-version match — a missing knob must not lock everyone out;
--  the enforcement flag already gates whether any of this is active.
--
--  ── PLACEMENT ──────────────────────────────────────────────────────────────
--  The gate sits AFTER the idempotent-replay fetch in each RPC, so a replay of an
--  already-completed burn / job still returns (no new action, no new spend), but
--  every NEW ritual action requires a granted row. Blocked attempts do not consume
--  the rate limit (the gate precedes it).
--
--  ── ERROR CONTRACT ─────────────────────────────────────────────────────────
--  Raises SQLSTATE C0001 (custom, verified to pass through PostgREST). Mapped in
--  _shared/http.ts rpcErrorToHttp -> {status: 403, code: 'consent_required'}, so
--  BOTH edge functions (award-service for submit_burn, cartoonize-orchestrator for
--  request_cartoonize) surface a distinguishable code the client turns into a
--  re-consent prompt — never a generic 500 dead-end.
--
--  ── TRUST MODEL NOTE ───────────────────────────────────────────────────────
--  Both RPCs are service_role-ONLY and take `p_actor` as a parameter (the edge
--  function resolves it from the JWT, never client-supplied). The gate keys on
--  `p_actor`, consistent with the rest of each function. The broader p_actor
--  trust model is pre-existing and out of scope here.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1 · the flag (defaults OFF — applying this migration changes no behaviour) ──
insert into public.app_config (key, value) values ('consent_enforcement_enabled', 'false'::jsonb)
on conflict (key) do nothing;

comment on column public.app_config.value is
  'Server-only config knobs (RLS on, no policies). Read through definer functions, never from the client. Knobs: daily_ai_budget_micros, consent_enforcement_enabled + current_notice_version (t_900845eb; flip enforcement on only after re-consent rates are observed; bump the version knob in lockstep with a frontend NOTICE_VERSION ship).';

-- ── 2 · the reader (fail-closed to OFF; same jsonb-compare pattern as the budget) ──
-- A missing or malformed row reads as false: enforcement must NOT activate on an
-- unset knob. The safe direction here is OFF (do not block users), the mirror of
-- credits_visible where the safe direction was hidden.
create or replace function public.consent_enforcement_enabled()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select public.app_config.value = 'true'::jsonb
       from public.app_config
      where public.app_config.key = 'consent_enforcement_enabled'),
    false
  );
$$;

comment on function public.consent_enforcement_enabled() is
  'Flag-gate for server-side ritual_data consent enforcement (t_900845eb). Fail-closed to false: an unset/malformed knob means enforcement is OFF. Internal only — the guarded RPCs call it as their definer owner; revoked from client roles so the knob state is not client-probeable.';

-- Internal-only surface: the RPCs call this as their definer owner (postgres).
-- Revoke from PUBLIC + client roles so nobody can probe the flag directly.
revoke execute on function public.consent_enforcement_enabled() from public;
revoke execute on function public.consent_enforcement_enabled() from anon;
revoke execute on function public.consent_enforcement_enabled() from authenticated;

-- ── 2b · the policy-version reference (option c) ──────────────────────────────
-- Seeded with the notice version the client currently ships (NOTICE_VERSION
-- n2-2026-12, bumped in t_06cc531f). Bump this knob whenever the notice copy
-- changes materially, IN LOCKSTEP with the frontend NOTICE_VERSION ship: with
-- enforcement on, that requires every user to re-consent under the new wording
-- before their next ritual action. Stored as a jsonb string, read through a
-- definer function so the raw knob is not client-probeable.
insert into public.app_config (key, value) values ('current_notice_version', '"n2-2026-12"'::jsonb)
on conflict (key) do nothing;

-- The reader. A missing row, or non-string jsonb (malformed), reads as NULL: the
-- gate then degrades to any-version match (graceful — see the header note). The
-- frontend constant is NEVER hardcoded here; this knob is the coupling point.
create or replace function public.current_notice_version()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case jsonb_typeof(public.app_config.value)
           when 'string' then nullif(btrim(public.app_config.value #>> '{}'), '')
           else null
         end
  from public.app_config
  where public.app_config.key = 'current_notice_version';
$$;

comment on function public.current_notice_version() is
  'Policy-version reference for consent enforcement (t_900845eb option c). NULL when the knob is missing/malformed — the gate then degrades to any-version match. Internal only — the guarded RPCs call it as their definer owner; revoked from client roles.';

revoke execute on function public.current_notice_version() from public;
revoke execute on function public.current_notice_version() from anon;
revoke execute on function public.current_notice_version() from authenticated;

-- ── 3 · the guarded RPCs (CREATE OR REPLACE preserves the service_role-only ACLs) ──

CREATE OR REPLACE FUNCTION public.submit_burn(p_actor uuid, p_payload jsonb, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  -- caps + constants — the SQL twin of src/domain/award.ts & quota.ts
  c_base          constant integer := 400;
  c_new_ground    constant numeric := 2.0;    -- ⚠️ the n = 1 ceiling (SCRUM-237)
  c_ground_decay  constant numeric := 0.75;   -- the bonus above 1x × this each burn
  c_ground_eps    constant numeric := 0.005;  -- below this the bonus IS 0 → fixed at 1x
  c_streak_bonus  constant integer := 50;
  c_max_award     constant integer := 1650;
  c_max_day_award constant integer := 49500;   -- 30 burns × 1,650
  c_photo_day     constant integer := 10;
  c_store_day     constant integer := 20;
  c_burn_per_min  constant integer := 6;

  v_key         text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_tz            text := public.streak_tz(p_actor);
  -- ⚠️ SCRUM-113: the USER'S LOCAL DAY, not the server UTC day. It keys
  -- the quota, the new-ground decay tick and the derived ceiling.
  v_day           date := (now() at time zone public.streak_tz(p_actor))::date;
  v_capture_id  uuid;
  v_item_code   text;
  v_clan_id     uuid;
  v_ancestor_id uuid;
  v_accuracy    numeric;
  v_cell        text;
  v_client_time timestamptz;
  v_kind        text;
  v_band        public.aim_band;
  v_mult        numeric;
  v_new_ground  boolean := false;
  -- ⚠️ SCRUM-237 — the LIFETIME burn count in v_cell, INCLUDING this burn, and
  -- the multiplier derived from it. 1.0 when no cell was sent.
  v_cell_burns   integer := 0;
  v_ground_bonus numeric := 0;
  v_ground_mult  numeric := 1.0;
  v_streak_day  smallint := 0;
  v_streak_active boolean := false;
  v_cur_days    integer;
  v_prev_end      timestamptz;
  v_period_start  timestamptz;
  v_period_end    timestamptz;
  v_fresh         boolean := false;
  v_same_window   boolean := false;
  v_base        numeric;
  v_raw         numeric;
  v_award       integer := 0;
  v_clamped     boolean := false;
  v_day_award   bigint;
  v_room        integer;
  v_burn_id     uuid;
  v_seq         bigint;
  v_balance     bigint;
  v_photo_used  integer;
  v_store_used  integer;
  v_existing    public.burns;
  v_consumed    integer;
begin
  -- ── 0 · identity ──────────────────────────────────────────────────────────
  if p_actor is null then
    raise exception 'submit_burn requires an authenticated actor' using errcode = '42501';
  end if;
  -- Every table below FKs to profiles, so a missing bootstrap row is a real
  -- error, not a silent no-op (the auth trigger creates it — migration 0006).
  if not exists (select 1 from public.profiles where user_id = p_actor) then
    raise exception 'no profile for actor % — sign-in bootstrap has not run', p_actor
      using errcode = '23503';
  end if;

  -- ── 1 · the key must be present, or replay-safety is impossible ───────────
  if v_key is null or char_length(v_key) < 8 or char_length(v_key) > 200 then
    raise exception 'idempotency_key must be 8..200 characters' using errcode = '22023';
  end if;

  -- ── 2 · REPLAY FIRST (before the rate limit, doc 11 §5) ───────────────────
  -- One key → one burn → one award, forever. The same key from another account,
  -- or the same key with a materially different payload, is an abuse signal,
  -- not a replay (doc 11 §6.7): reject and flag, never silently re-award.
  select * into v_existing from public.burns where idempotency_key = v_key;
  if found then
    if v_existing.user_id <> p_actor then
      insert into public.integrity_flags (user_id, signal, severity, evidence)
      values (p_actor, 'idempotency_key_reuse', 3,
              jsonb_build_object('key', v_key, 'owner', v_existing.user_id));
      raise exception 'idempotency key already used by another account' using errcode = '23505';
    end if;

    if v_existing.capture_id is distinct from nullif(p_payload->>'capture_id', '')::uuid
       or v_existing.item_code is distinct from nullif(btrim(coalesce(p_payload->>'item_code', '')), '')
       or v_existing.clan_id   is distinct from nullif(p_payload->>'clan_id', '')::uuid
       or (p_payload->>'accuracy') is null
       or v_existing.accuracy  is distinct from least(round((p_payload->>'accuracy')::numeric, 2), 99999.99)
    then
      insert into public.integrity_flags (user_id, signal, severity, evidence)
      values (p_actor, 'idempotency_key_payload_mismatch', 3,
              jsonb_build_object('key', v_key, 'burn_id', v_existing.id));
      raise exception 'idempotency key replayed with a different payload' using errcode = '22000';
    end if;

    select balance into v_balance from public.balances
      where user_id = p_actor and currency = 'tribute';
    return jsonb_build_object(
      'band',              v_existing.band,
      'award',             v_existing.award_snapshot,
      'new_ground',        v_existing.new_ground,
      'streak_day',        coalesce(v_existing.streak_day, 0),
      'tribute_balance',   coalesce(v_balance, 0),
      'idempotent_replay', true,
      'burn_id',           v_existing.id
    );
  end if;

  -- ── CONSENT ENFORCEMENT (t_900845eb · flag-gated, default OFF) ─────────────
  -- Server-side enforcement of ritual_data consent (Option C, deferred from the
  -- UI-only decline path). Flag-gated so "code shipped" and "enforcement live"
  -- stay decoupled (Path 2): flip app_config.consent_enforcement_enabled to true
  -- only after re-consent rates are observed, else dormant users lock out on the
  -- next burn. Version-specific match (option c · user ruling 2026-12-26): the
  -- row's notice_version must equal app_config.current_notice_version, so bumping
  -- the knob (in lockstep with a frontend NOTICE_VERSION ship) forces re-consent
  -- under the new wording; a missing/malformed knob degrades to any-version match.
  -- Placed AFTER the idempotent-replay fetch so a completed-action replay still
  -- returns, but every NEW ritual action requires a granted ritual_data row.
  -- Error C0001 is mapped in _shared/http.ts rpcErrorToHttp -> {status:403, code:'consent_required'}.
  if public.consent_enforcement_enabled() then
    if not exists (
      select 1 from public.consent_records
      where user_id = p_actor
        and kind = 'ritual_data'::public.consent_kind
        and granted = true
        and (public.current_notice_version() is null
             or public.consent_records.notice_version
                = public.current_notice_version())
    ) then
      raise exception 'consent required: ritual_data not granted for the current notice'
        using errcode = 'C0001',
              hint = 'Re-confirm the privacy notice to continue';
    end if;
  end if;
  -- ── 3 · parse + shape the payload ────────────────────────────────────────
  v_capture_id  := nullif(p_payload->>'capture_id', '')::uuid;
  v_item_code   := nullif(btrim(coalesce(p_payload->>'item_code', '')), '');
  v_clan_id     := nullif(p_payload->>'clan_id', '')::uuid;
  v_ancestor_id := nullif(p_payload->>'ancestor_id', '')::uuid;
  v_cell        := nullif(btrim(coalesce(p_payload->>'cell_hash', '')), '');
  v_client_time := nullif(p_payload->>'client_time', '')::timestamptz;

  if (p_payload->>'accuracy') is not null then
    v_accuracy := (p_payload->>'accuracy')::numeric;
  else
    raise exception 'accuracy is required — the client asserts the offset, never the band'
      using errcode = '22023';
  end if;
  -- Clip the STORED value to what numeric(8,2) can hold. The band is derived
  -- from the real value first, so a huge offset still grades as a miss.
  v_accuracy := least(v_accuracy, 99999.99);

  if v_clan_id is null then
    raise exception 'clan_id is required — a burn is clan-scoped (doc 15 §6)'
      using errcode = '22023';
  end if;
  if (v_capture_id is not null) = (v_item_code is not null) then
    raise exception 'exactly one of capture_id / item_code is required' using errcode = '22023';
  end if;
  if char_length(coalesce(v_cell, '')) > 16 then
    raise exception 'cell_hash is too long (max 16 — a coarse ~4-block cell)' using errcode = '22023';
  end if;

  v_kind := case when v_capture_id is not null then 'photo' else 'store' end;

  -- ── 4 · one writer per user at a time, then the 6/min window ──────────────
  -- The advisory lock makes the quota count, the seq assignment and the streak
  -- update race-free without serialisable isolation (cheap at alpha scale).
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text, 0));

  if not public.rate_limit_allow(p_actor, 'submit_burn', c_burn_per_min) then
    insert into public.integrity_flags (user_id, signal, severity, evidence)
    values (p_actor, 'rate_limit_submit_burn', 1,
            jsonb_build_object('limit_per_min', c_burn_per_min));
    -- The client maps this to the "shrine is busy" copy, never a raw 429 (doc 11 §5).
    raise exception 'the shrine is busy — try again in a moment' using errcode = 'P0001';
  end if;

  -- ── 5 · clan membership (the burn is clan-scoped) ────────────────────────
  if not exists (
    select 1 from public.clan_members where clan_id = v_clan_id and user_id = p_actor
  ) then
    raise exception 'actor is not a member of clan %', v_clan_id using errcode = '42501';
  end if;

  -- ── 6 · the offering must be real, owned and burnable ────────────────────
  -- NOTHING here is trusted from the client: existence, ownership and the store
  -- price all come from the server's own tables (doc 07 §5.1.6).
  if v_capture_id is not null then
    if not exists (
      select 1 from public.captures
      where id = v_capture_id and user_id = p_actor and status = 'styled'
    ) then
      raise exception 'capture % is not a styled capture owned by the actor', v_capture_id
        using errcode = '42501';
    end if;
  else
    if not exists (
      select 1 from public.offerings_catalog where code = v_item_code and burnable
    ) then
      raise exception 'unknown or non-burnable offering: %', v_item_code using errcode = '22023';
    end if;
    -- ⚠️ S9 — CHECK ownership only. The offering is NOT consumed here: it is
    -- consumed in the transaction section below, and only when the throw
    -- actually burned something. A MISS RETURNS IT (S9).
    if not exists (
      select 1 from public.inventory
      where user_id = p_actor and item_code = v_item_code and qty >= 1
    ) then
      raise exception 'offering % is not in the actor''s inventory', v_item_code
        using errcode = '42501';
    end if;
  end if;

  if v_ancestor_id is not null and not exists (
    select 1 from public.ancestors
    where id = v_ancestor_id and clan_id = v_clan_id and archived_at is null
  ) then
    raise exception 'ancestor % does not belong to clan %', v_ancestor_id, v_clan_id
      using errcode = '42501';
  end if;

  -- ── 6b · THE LOCAL PERIOD (SCRUM-113) ────────────────
  -- Resolved ONCE, BEFORE the quota read, because the quota, the ceiling and
  -- the streak all key off the same window. `v_day` stays the local DATE for
  -- the display rollups; the window is an INSTANT pair, stored in UTC.
  select current_days, period_end, period_start
    into v_cur_days, v_prev_end, v_period_start
    from public.streaks where user_id = p_actor;

  if not found then
    v_fresh := true;
    v_period_start := (v_day::timestamp at time zone v_tz);  -- their local midnight
    v_period_end   := public.first_streak_period_end(v_tz, now());
  elsif now() < v_prev_end then
    v_same_window := true;                 -- already burned inside this window
    v_period_end := v_prev_end;
  else
    v_period_end := public.streak_period_end(v_tz, v_prev_end);
    while v_period_end <= now() loop
      v_cur_days := 0;                     -- a whole window or more was missed
      v_period_end := public.streak_period_end(v_tz, v_period_end);
    end loop;
    -- CONTIGUOUS: the window starts where the last one ended, so the travel
    -- gap belongs to the NEXT period (doc 22 §4.3, option (ii)).
    v_period_start := v_prev_end;
  end if;

  -- ── 7 · daily quota, PER USER (shared across every clan — doc 15 §5.2) ────
  -- The slice's `quotas` table carries ONE counter (doc 10 §7 promised per-kind
  -- columns that were never applied), so the per-kind counts are derived from
  -- `burns` — which is the authoritative record anyway. See the PR findings.
  select count(*) filter (where capture_id is not null),
         count(*) filter (where item_code  is not null)
    into v_photo_used, v_store_used
    from public.burns
   where user_id = p_actor
     and created_at >= v_period_start;

  if v_kind = 'photo' and v_photo_used >= c_photo_day then
    raise exception 'daily photo allowance is complete' using errcode = 'P0001';
  end if;
  if v_kind = 'store' and v_store_used >= c_store_day then
    raise exception 'daily store allowance is complete' using errcode = 'P0001';
  end if;

  -- ── 8 · band · new ground · streak — all SERVER-derived ───────────────────
  v_band := public.aim_band_for(v_accuracy);

  -- ── THE RETHROW CAP, ENFORCED HERE (SCRUM-79 · doc 16 Q4 · ADR-005) ──────
  -- ⚠️ DERIVED, never accepted from the caller. A MISS still writes a `burns`
  -- row (S9 — see the note on the miss branch below), so "a prior burn exists
  -- for this capture by this actor" IS "this is a rethrow". That is why the
  -- attempt count is counted HERE rather than passed in: an attempt count from
  -- the client would be bypassable by construction, which is the whole defect.
  -- ⚠️ Capped BEFORE the multiplier is read, so the award, the streak and the
  -- Book all see the capped band — the cap cannot be half-applied.
  -- ⚠️ Scoped to (p_actor, v_capture_id): another member burning the same
  -- capture in the clan must not cap YOUR first throw. v_capture_id is NULL for
  -- a store burn, and the guard skips it — store burns have no capture to
  -- rethrow against.
  if v_capture_id is not null and v_band = 'bullseye' then
    if exists (
      select 1 from public.burns
      where user_id = p_actor
        and capture_id = v_capture_id
    ) then
      v_band := 'devout';             -- 虔誠 ×1.5 — 正中 is first-throw only
    end if;
  end if;

  v_mult := public.aim_band_multiplier(v_band);

  if v_mult = 0 then
    -- A miss returns the offering (S9). It still writes a `burns` row so the
    -- rethrow is a NEW burn, never an edit (doc 07 §6) — but it mints nothing,
    -- advances no streak and creates no Book entry.
    v_new_ground := false;
    v_streak_day := 0;
    v_award      := 0;
  else
    if v_cell is not null then
      -- ⚠️ SCRUM-237 — THE LIFETIME BURN COUNT, *INCLUDING THIS ONE*.
      -- `cell_burns` is keyed (user, cell, DAY), so the lifetime total is the SUM
      -- of the per-day counts — no new table. ⚠️ A DAILY reset is not acceptable:
      -- it would let a user re-earn ×2.0 in one spot every day (see the header).
      -- ⚠️ `grid_cells` is aggregate-only and holds NO identity; it is NOT read
      -- here, and it still receives the aggregate below (doc 11 §1).
      select coalesce(sum(burn_count), 0) into v_cell_burns
        from public.cell_burns
       where user_id = p_actor and cell_id = v_cell;

      v_cell_burns := v_cell_burns + 1;         -- this burn IS the nth
      v_new_ground := (v_cell_burns = 1);       -- ⚠️ truthful: n = 1, not "paid"

      -- The bonus ABOVE ×1.0 decays per burn: 2.000 · 1.750 · 1.563 · 1.422 …
      -- ⚠️ `least(c_new_ground - 1, …)` keeps the ×2.0 ceiling LOAD-BEARING
      -- rather than a comment; `c_ground_eps` is what "fixed at ×1.0" means.
      v_ground_bonus := least(c_new_ground - 1,
                              power(c_ground_decay, v_cell_burns - 1));
      if v_ground_bonus < c_ground_eps then
        v_ground_bonus := 0;                    -- fixed at ×1.0
      end if;
      v_ground_mult := 1.0 + v_ground_bonus;
    end if;

    -- The bounds were resolved in 6b; this only reads the streak COUNTER.
    if v_fresh then
      v_streak_day := 1;
      v_streak_active := false;          -- day 1 of a chain is not yet a streak
    elsif v_same_window then
      v_streak_day := greatest(1, v_cur_days);
      v_streak_active := v_streak_day >= 2;
    else
      v_streak_day := v_cur_days + 1;    -- the NEXT window (0 + 1 after a gap)
      v_streak_active := v_cur_days >= 1;  -- needs a live PREVIOUS window
    end if;

    if v_streak_day < 1 then v_streak_day := 1; end if;   -- 0 is reserved for a miss

    v_base := c_base * v_mult;
    -- ⚠️ SCRUM-237: the GROUND MULTIPLIER scales the band base, so n = 1 is
    -- ×2.0 and later burns decay toward ×1.0 (never below). When no cell was
    -- sent, `v_ground_mult` is 1.0 and this is exactly the old maths.
    v_raw  := v_base * v_ground_mult
            + (case when v_streak_active then c_streak_bonus else 0 end);
    -- ⚠️ clamped is decided BEFORE rounding — a fraction must not read as a clamp.
    v_clamped := least(c_max_award, v_raw) < v_raw;
    v_award   := least(c_max_award, v_raw)::integer;      -- 0 … 1,650 / burn
  end if;

  -- ── 9 · the DERIVED daily ceiling (49,500) — the second belt ─────────────
  -- Impossible by construction once the caps above hold; if it ever binds, a
  -- code path has broken, so CLAMP and LOG rather than trust it (doc 11 §4/§6.1).
  select coalesce(sum(amount), 0) into v_day_award
    from public.ledger_events
   where user_id = p_actor and currency = 'tribute' and type = 'award'
     and created_at >= v_period_start;
  v_room := greatest(0, c_max_day_award - v_day_award::integer);
  if v_award > v_room then
    insert into public.integrity_flags (user_id, signal, severity, evidence)
    values (p_actor, 'daily_award_ceiling', 4,
            jsonb_build_object('day', v_day, 'tz', v_tz, 'period_start', v_period_start,
              'already', v_day_award, 'proposed', v_award));
    v_award   := v_room;
    v_clamped := true;
  end if;

  -- ── 10 · write, in ONE transaction ───────────────────────────────────────
  insert into public.burns (
    user_id, clan_id, ancestor_id, item_code, capture_id,
    band, accuracy, cell_id, new_ground, streak_day,
    award_snapshot, client_time, idempotency_key
  ) values (
    p_actor, v_clan_id, v_ancestor_id, v_item_code, v_capture_id,
    v_band, v_accuracy, v_cell, v_new_ground, nullif(v_streak_day, 0),
    v_award, v_client_time, v_key
  ) returning id into v_burn_id;

  if v_award > 0 then
    -- per-user monotonic sequence; the advisory lock above makes this safe
    select coalesce(max(seq), 0) + 1 into v_seq
      from public.ledger_events where user_id = p_actor;

    insert into public.ledger_events (
      user_id, seq, currency, type, amount, ref_type, ref_id, actor, idempotency_key
    ) values (
      p_actor, v_seq, 'tribute', 'award', v_award, 'burn', v_burn_id, 'award-service', v_key
    );

    -- The Book of Tributes records offerings that were actually MADE
    -- (doc 15 §7.1 — no image, and no per-ancestor attribution required).
    insert into public.tributes (burn_id, user_id, clan_id, ancestor_id, item_code, points)
    values (v_burn_id, p_actor, v_clan_id, v_ancestor_id, v_item_code, v_award);
  end if;

  -- ⚠️ S9 — the offering is consumed ONLY when it actually burned. A MISS
  -- RETURNS IT, so a miss must not decrement. That is the whole point of the
  -- 0007 migration; putting the decrement here (after the band is known) is
  -- the fix. `get diagnostics` makes a silent drift a loud failure.
  if v_item_code is not null and v_mult <> 0 then
    update public.inventory set qty = qty - 1
     where user_id = p_actor and item_code = v_item_code and qty >= 1;
    get diagnostics v_consumed = row_count;
    if v_consumed <> 1 then
      raise exception 'offering % could not be consumed', v_item_code using errcode = 'P0001';
    end if;
  end if;

  -- Quota rollup for display; the per-kind caps above are the authority.
  -- ⚠️ `v_day` is the USER'S LOCAL date (SCRUM-113): two users' rows can
  -- carry the same day for different real windows — fine, keyed by user.
  insert into public.quotas (user_id, day, burns_used)
  values (p_actor, v_day, 1)
  on conflict (user_id, day) do update set burns_used = public.quotas.burns_used + 1;

  -- The decay tick — a coarse cell only, NEVER a coordinate, NEVER a trail.
  if v_cell is not null then
    insert into public.cell_burns (user_id, cell_id, day, burn_count)
    values (p_actor, v_cell, v_day, 1)
    on conflict (user_id, cell_id, day)
      do update set burn_count = public.cell_burns.burn_count + 1;

    insert into public.grid_cells (cell_id, value, last_burn_at)
    values (v_cell, v_award, now())
    on conflict (cell_id)
      do update set value = public.grid_cells.value + v_award, last_burn_at = now();
  end if;

  if v_award > 0 then
    insert into public.streaks
      (user_id, current_days, last_burn_date, period_start, period_end)
    values (p_actor, v_streak_day, v_day, v_period_start, v_period_end)
    on conflict (user_id) do update
      set current_days   = excluded.current_days,
          last_burn_date = excluded.last_burn_date,
          period_start   = excluded.period_start,
          period_end     = excluded.period_end;
  end if;

  select balance into v_balance from public.balances
    where user_id = p_actor and currency = 'tribute';

  return jsonb_build_object(
    'band',              v_band,
    'multiplier',        v_mult,
    'award',             v_award,
    'new_ground',        v_new_ground,
    'streak_day',        v_streak_day,
    'clamped',           v_clamped,
    'kind',              v_kind,
    'tribute_balance',   coalesce(v_balance, 0),
    'idempotent_replay', false,
    'burn_id',           v_burn_id
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_cartoonize(p_actor uuid, p_capture_id uuid, p_client_address text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  c_photo_jobs_day constant integer := 10;   -- doc 10 §1 (photo burns / day)
  c_req_per_min    constant integer := 3;    -- doc 11 §5
  -- ⚠️ The SPEC'S FLOOR, not an accident: doc 10 §4 asserts
  -- `global.ai_budget_today_usd >= 0.10`, i.e. the question is "can the shrine
  -- still afford one more photo?" ($0.09 + headroom). Keeping the floor is what
  -- makes the budget a HARD ceiling — a job that starts can never push the day
  -- past it — and it fails closed when the knob is missing (0 budget → queue).
  c_min_remaining_micros constant bigint := 100000;   -- $0.10
  -- SCRUM-270: the most distinct accounts from one platform address in one burn
  -- day that the budget can absorb WITHOUT being drained: 5 × 10 jobs ×
  -- 91,000 micros = 4,550,000 < the 4,900,000 the budget can actually spend
  -- (5,000,000 − 100,000 floor). The 6th distinct account is the one that would
  -- push the day past the ceiling, so it is refused — before any budget is
  -- touched (AC2).
  c_tripwire_max_accounts constant integer := 5;
  v_day    date := public.burn_day();
  v_job    public.cartoonize_jobs;
  v_exists boolean := false;
  v_used   integer;
  v_spend  bigint;
  v_budget bigint;
  v_addr     text;
  v_mine     boolean;
  v_accounts integer;
begin
  if p_actor is null then
    raise exception 'request_cartoonize requires an authenticated actor' using errcode = '42501';
  end if;
  perform public.ensure_profile(p_actor);

  perform pg_advisory_xact_lock(hashtextextended(p_actor::text, 0));

  -- ONE JOB PER CAPTURE (unique(capture_id)) — a retry cannot pay twice
  select * into v_job from public.cartoonize_jobs where capture_id = p_capture_id;
  v_exists := found;

  if v_exists then
    if not exists (
      select 1 from public.captures where id = p_capture_id and user_id = p_actor
    ) then
      raise exception 'capture % does not belong to the actor', p_capture_id
        using errcode = '42501';
    end if;

    -- A job that is no longer `queued` has RUN (or been refused): the request is
    -- a replay, and it must not spend again. ⚠️ The same rule is why a FAILED
    -- generation cannot be retried for THIS capture — one job per capture is the
    -- cost guarantee (doc 07 §4.2); a retry is a NEW capture.
    if v_job.status <> 'queued' then
      return jsonb_build_object(
        'job_id', v_job.id, 'status', v_job.status,
        'idempotent_replay', true, 'already_requested', true,
        'budget_exhausted', false
      );
    end if;
    -- …and a job that IS `queued` falls through: it is either brand new, or it
    -- was parked by the stop-rule, and the budget must be re-checked either way.
  end if;

  -- ── CONSENT ENFORCEMENT (t_900845eb · flag-gated, default OFF) ─────────────
  -- Server-side enforcement of ritual_data consent (Option C, deferred from the
  -- UI-only decline path). Flag-gated so "code shipped" and "enforcement live"
  -- stay decoupled (Path 2): flip app_config.consent_enforcement_enabled to true
  -- only after re-consent rates are observed, else dormant users lock out on the
  -- next burn. Version-specific match (option c · user ruling 2026-12-26): the
  -- row's notice_version must equal app_config.current_notice_version, so bumping
  -- the knob (in lockstep with a frontend NOTICE_VERSION ship) forces re-consent
  -- under the new wording; a missing/malformed knob degrades to any-version match.
  -- Placed AFTER the idempotent-replay fetch so a completed-action replay still
  -- returns, but every NEW ritual action requires a granted ritual_data row.
  -- Error C0001 is mapped in _shared/http.ts rpcErrorToHttp -> {status:403, code:'consent_required'}.
  if public.consent_enforcement_enabled() then
    if not exists (
      select 1 from public.consent_records
      where user_id = p_actor
        and kind = 'ritual_data'::public.consent_kind
        and granted = true
        and (public.current_notice_version() is null
             or public.consent_records.notice_version
                = public.current_notice_version())
    ) then
      raise exception 'consent required: ritual_data not granted for the current notice'
        using errcode = 'C0001',
              hint = 'Re-confirm the privacy notice to continue';
    end if;
  end if;
  if not exists (
    select 1 from public.captures
    where id = p_capture_id and user_id = p_actor and status = 'pending'
  ) then
    raise exception 'capture % is not a pending capture owned by the actor', p_capture_id
      using errcode = '42501';
  end if;

  if not public.rate_limit_allow(p_actor, 'request_cartoonize', c_req_per_min) then
    raise exception 'the shrine is busy — try again in a moment' using errcode = 'P0001';
  end if;

  -- ── THE TRIPWIRE THROTTLE (SCRUM-270 · AC2/AC4/AC5) ───────────────────────
  -- Distinct accounts per PLATFORM-observed address per burn day. The address
  -- lock serialises concurrent accounts from one address so the count cannot be
  -- raced (the actor lock above only serialises one account). NULL / blank
  -- address ⇒ skip: documented fail-open — the stop-rule below still caps the
  -- day (local stack has no Cloudflare, so no cf-connecting-ip exists there).
  if p_client_address is not null and btrim(p_client_address) <> '' then
    v_addr := left(btrim(p_client_address), 64);
    perform pg_advisory_xact_lock(hashtextextended(v_addr, 1));

    v_mine := exists (
      select 1 from public.ai_abuse_buckets
       where client_address = v_addr and user_id = p_actor and burn_day = v_day
    );

    if not v_mine then
      select count(*) into v_accounts
        from public.ai_abuse_buckets
       where client_address = v_addr and burn_day = v_day;

      if v_accounts >= c_tripwire_max_accounts then
        -- TRIPWIRE FIRED (AC2): this would be the 6th distinct account from one
        -- address today — the pattern that drains the day's budget. Refuse, and
        -- leave the aggregate signal behind (AC1). ⚠️ A RECEIPT, NOT A RAISE: a
        -- raised exception would roll the flag row back with the whole call.
        -- One aggregate row per burn day: later refusals the same day find the
        -- unacknowledged row and do not duplicate it; once an operator
        -- acknowledges it (reviewed_at), a continued attack raises a NEW one.
        if not exists (
          select 1 from public.integrity_flags
           where signal = 'ai_budget_drain_tripwire'
             and user_id is null
             and reviewed_at is null
             and created_at >= (v_day::timestamp at time zone 'utc')
             and created_at <  ((v_day + 1)::timestamp at time zone 'utc')
        ) then
          insert into public.integrity_flags (user_id, signal, severity, evidence)
          values (null, 'ai_budget_drain_tripwire', 4,
                  jsonb_build_object('burn_day', v_day,
                                     'distinct_accounts', v_accounts,
                                     'spend_micros_today', public.ai_spend_today(v_day),
                                     'budget_micros', public.ai_budget_micros()));
        end if;

        return jsonb_build_object(
          'job_id', null, 'status', 'refused',
          'refused', true, 'code', 'abuse_throttled', 'queued', false,
          'spend_micros_today', public.ai_spend_today(v_day),
          'budget_micros', public.ai_budget_micros()
        );
      end if;

      insert into public.ai_abuse_buckets (client_address, user_id, burn_day)
      values (v_addr, p_actor, v_day)
      on conflict (client_address, user_id, burn_day)
        do update set last_seen_at = now();
    else
      update public.ai_abuse_buckets set last_seen_at = now()
       where client_address = v_addr and user_id = p_actor and burn_day = v_day;
    end if;
  end if;

  -- ── THE DAILY ALLOWANCE counts only jobs that actually RAN ───────────────
  -- A job parked by the stop-rule must not consume one of the user's ten
  -- attempts for work that never happened (SCRUM-59's refinement).
  select count(*) into v_used
    from public.cartoonize_jobs j
   where j.capture_id in (select c.id from public.captures c where c.user_id = p_actor)
     and j.created_at >= (v_day::timestamp at time zone 'utc')
     and j.status <> 'queued';

  if v_used >= c_photo_jobs_day then
    raise exception 'daily photo allowance is complete' using errcode = 'P0001';
  end if;

  -- ── THE STOP-RULE (doc 10 §4). Queue, never fail. ────────────────────────
  -- No integrity flag here on purpose: an exhausted budget is a DESIGNED state,
  -- not an anomaly (doc 11 §6's signals are for things that should not happen).
  -- The queued job row plus the returned numbers are the record.
  v_spend  := public.ai_spend_today(v_day);
  v_budget := public.ai_budget_micros();

  if v_spend + c_min_remaining_micros > v_budget then
    if not v_exists then
      insert into public.cartoonize_jobs (capture_id, provider, style, status)
      values (p_capture_id, 'fal', 'D', 'queued')
      returning * into v_job;
    end if;

    return jsonb_build_object(
      'job_id', v_job.id, 'status', 'queued',
      'idempotent_replay', false, 'already_requested', v_exists,
      'budget_exhausted', true, 'queued', true,
      'spend_micros_today', v_spend, 'budget_micros', v_budget
    );
  end if;

  if not v_exists then
    insert into public.cartoonize_jobs (capture_id, provider, style, status)
    values (p_capture_id, 'fal', 'D', 'queued')
    returning * into v_job;
  end if;

  return jsonb_build_object(
    'job_id', v_job.id, 'status', v_job.status,
    'idempotent_replay', false, 'already_requested', v_exists,
    'budget_exhausted', false, 'queued', false,
    'spend_micros_today', v_spend, 'budget_micros', v_budget
  );
end;
$function$;
