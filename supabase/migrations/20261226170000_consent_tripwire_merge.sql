-- ═══════════════════════════════════════════════════════════════════════════
--  SCRUM-270 TRIPWIRE + CONSENT-GATE MERGE — the single authoritative
--  request_cartoonize (user ruling 2026-12-26 · t_74cde6aa / t_900845eb)
--
--  What this file does: (1) merges the consent gate into `request_cartoonize`; (2) creates the
--  AI-abuse tripwire — table, throttle, signal, cron. It supersedes 20261226120000.
--
--  WHY THIS MIGRATION EXISTS: SCRUM-270 (cline/scr-270-tripwire @ 37ca0c4) and
--  the consent enforcement (main @ 20261226130000) BOTH define
--  request_cartoonize(p_actor, p_capture_id, p_client_address) — identical
--  signature, different bodies. Pushing both migrations would have them
--  overwrite each other (whichever ran last won). This migration is the
--  deliberate reconciliation: it takes SCRUM-270's tripwire logic and folds the
--  consent-gate precondition into it, producing ONE authoritative function.
--
--  MERGE ORDERING: the consent gate runs BEFORE the tripwire (consent is the
--  precondition for the feature; a non-consented actor is refused C0001 and never
--  reaches the tripwire, so never writes ai_abuse_buckets). Both sit AFTER the
--  idempotent-replay fetch (a completed-action replay still returns).
--
--  This file is SCRUM-270's migration (table, throttle, signal, purge, cron)
--  with the consent gate folded into request_cartoonize. It SUPERSEDES pushing
--  SCRUM-270's 20261226120000 separately. The consent functions it calls
--  (consent_enforcement_enabled, current_notice_version) are created by main's
--  20261226130000, which is already applied.
--
-- ═══════════════════════════════════════════════════════════════════════════
--  THE AI-ABUSE TRIPWIRE THROTTLE — SCRUM-270 · P1 (security-critical)
--
-- ── THE THREAT (the ticket's own arithmetic) ───────────────────────────────
-- The $5/day AI-budget stop-rule (SCRUM-59) caps the DAY, not the PATTERN:
-- budget 5,000,000 USD micros ($5.00; 1 USD = 1,000,000 micros), floor 100,000 micros ($0.10),
-- ~91,000 micros per picture ⇒ 54 jobs/day,
-- and the per-account allowance is 10/day ⇒ **54 ÷ 10 = 6 accounts drain the
-- whole budget in one day**. Six scripted anonymous sign-ups (ADR-004 makes
-- them free) eat the $5 that real users were meant to get, and every real
-- offering after the 54th is parked. The stop-rule works — it just stops the
-- bleeding AFTER the drain already succeeded.
--
-- ── THE THROTTLE ───────────────────────────────────────────────────────────
-- `ai_abuse_buckets` counts DISTINCT accounts per PLATFORM-observed client
-- address per burn day. The first 5 distinct accounts from one address proceed;
-- the **6th is refused** (AC2) — and 5 accounts × 10 jobs × 91K = 4.55M micros
-- < the 4.9M the budget can actually spend (5.0M − 0.1M floor), so the capped
-- set can NEVER exhaust the day. The refusal happens BEFORE the budget is
-- touched: it is a tripwire on the account-count pattern, not another spend
-- check.
--
-- ── Acceptance criterion 4 (AC4) · THE KEY CANNOT BE FORGED ──────────────
-- `p_client_address` comes from the orchestrator, which reads it from
-- `cf-connecting-ip` — the header Cloudflare (in front of every hosted request)
-- sets from the real TCP connection, REPLACING whatever the client sent. The
-- orchestrator never reads `x-forwarded-for`: its first entry is whatever the
-- client typed (forgeable — rotate it and a naive limiter hands out a fresh
-- bucket per account), and its last entry can be a proxy IP (one shared bucket
-- for everyone). Missing header (local stack — no Cloudflare) ⇒ NULL ⇒ the
-- tripwire is SKIPPED for that request: a DOCUMENTED fail-open. The stop-rule
-- still caps the day's spend, so the worst case is the pre-SCRUM-270 behaviour,
-- never unlimited spend.
--
-- ── WHY THE REFUSAL IS A RECEIPT, NOT A RAISE ──────────────────────────────
-- AC1 requires the aggregate signal to SURVIVE the refusal. A raised exception
-- rolls the whole call — and any row written inside it — back, so the signal
-- row would vanish exactly when it matters. The tripwire therefore RETURNS a
-- receipt (`refused: true`) instead of raising; the aggregate row commits with
-- it. (The allowance and burst refusals keep raising — they write no signal
-- that must outlive them.)
--
-- ── THE AGGREGATE SIGNAL (AC1) ─────────────────────────────────────────────
-- On the first refusal of a burn day, an `integrity_flags` row with
-- `user_id = NULL` (AC5 — it is an aggregate, not one user's anomaly) and
-- signal `ai_budget_drain_tripwire` records the day, the account count, and the
-- spend/budget numbers. ⚠️ NO raw client address in the evidence: doc 11 §9
-- item 5 — anomaly signals carry "no PII beyond user_id". The address lives in
-- `ai_abuse_buckets` (2-day retention) for same-day investigation; the flag is
-- the 12-month record that SOMETHING tripped, and `reviewed_at` is the
-- acknowledgement the hourly cron checks.
--
-- ── THE HOURLY SCHEDULER (AC1) ─────────────────────────────────────────────
-- `ai-tripwire-signal` runs every hour and, when the aggregate row is FRESH
-- (created on the current UTC burn day — "while the day is still burning") and
-- UNACKNOWLEDGED (`reviewed_at is null`), RAISES A WARNING that lands in
-- `cron.job_run_details.return_message` — the exact pattern
-- `purge-storage-drain` uses for a missing Vault secret. Hourly, not nightly,
-- so the warning fires while the drain is still happening, not after. The tick
-- RETURNS the warning text (instead of raising) so the SQL suite can assert it
-- in both directions; the cron body raises it.
--
-- ── AC6 · ATTESTATION — NOT CHOSEN (decision for compliance to ratify) ─────
-- Play Integrity device attestation is NOT adopted: ADR-005 defers it to beta
-- ("revisit if §6 shows spoofed devices" — this is a budget-drain signal, not
-- a device-fake signal), it adds native-module + dev-build complexity for a
-- problem the address-keyed throttle already caps, and the ticket's ACs are all
-- satisfied without it. NO ADR-005 amendment is made (the AC is conditional on
-- choosing attestation). ⚠️ The ticket marks this design as requiring
-- @security-reviewer + @compliance approval — the privacy shape of the bucket
-- table (address↔account pairing, 2-day retention) is part of what they
-- ratify. Until then this ships code + proof, not a production deploy.
--
-- ── FAULT-TEST IT ──────────────────────────────────────────────────────────
-- Set `c_tripwire_max_accounts` to 999 and confirm supabase/tests/
-- ai_abuse_tripwire.sql goes RED at the 6th-account refusal; delete the flag
-- insert and confirm the signal assertions go red. A gate that cannot fail is
-- not a check.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pg_cron;

-- ═══ THE BUCKET — one row per (platform address, account, burn day) ════════
-- RLS on, NO policies: the same server-only posture as `rate_counters` and
-- `app_config` — only the definer gate (and the service path) can read or write
-- it. The user FK cascades, so `delete_my_data` (ADR-007's one-tap delete)
-- takes the address↔account pairing with the account.
create table if not exists public.ai_abuse_buckets (
  client_address text not null check (char_length(client_address) between 1 and 64),
  user_id        uuid not null references public.profiles (user_id) on delete cascade,
  burn_day       date not null,
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  primary key (client_address, user_id, burn_day)
);
create index if not exists ai_abuse_buckets_day_idx on public.ai_abuse_buckets (burn_day);
alter table public.ai_abuse_buckets enable row level security;

comment on table public.ai_abuse_buckets is
  'AI-abuse tripwire throttle state (SCRUM-270): one row per distinct (platform-observed client address, account, burn day). The gate in request_cartoonize counts rows per (address, day) and refuses the 6th distinct account. client_address is cf-connecting-ip as set by Cloudflare — NEVER a client-supplied header. RLS on, no policies: server-only. 2-day retention (purge_ai_abuse_buckets).';

-- ═══ THE GATE — request_cartoonize gains p_client_address ═══════════════════
-- ⚠️ SIGNATURE CHANGE: CREATE OR REPLACE cannot add a parameter, so the old
-- function is dropped and recreated with `p_client_address text default null` —
-- the DEFAULT keeps every existing 2-arg caller working (the deployed
-- orchestrator included) until the new function is deployed, so migration-first
-- and function-deploy order cannot break the app. Grants are RESTATED after the
-- drop: the drop kills them, and Postgres grants EXECUTE to PUBLIC by default.
drop function if exists public.request_cartoonize(uuid, uuid);
drop function if exists public.request_cartoonize(uuid, uuid, text);

create or replace function public.request_cartoonize(p_actor uuid, p_capture_id uuid, p_client_address text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
  --
  -- ⚠️ MERGE ORDERING (SCRUM-270 tripwire + consent gate, user ruling 2026-12-26):
  -- the consent gate runs BEFORE the tripwire throttle further down. Consent is
  -- the precondition for using the feature at all — a non-consented actor is
  -- refused here (C0001) and never reaches the tripwire, so it never writes a row
  -- into ai_abuse_buckets. Placed AFTER the idempotent-replay fetch so a
  -- completed-action replay still returns, but every NEW ritual action requires a
  -- granted ritual_data row. Error C0001 is mapped in _shared/http.ts
  -- rpcErrorToHttp -> {status:403, code:'consent_required'}.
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
$$;

-- ═══ GRANTS — restated after the drop (the drop killed them; a fresh function
-- would otherwise hand EXECUTE to PUBLIC) ════════════════════════════════════
revoke execute on function public.request_cartoonize(uuid, uuid, text) from public, anon, authenticated;
grant  execute on function public.request_cartoonize(uuid, uuid, text) to service_role;

comment on function public.request_cartoonize(uuid, uuid, text) is
  'The quota gate (doc 07 §4.2 step 3) WITH the global AI-budget stop-rule (SCRUM-59, doc 10 §4), the AI-abuse tripwire throttle (SCRUM-270), AND the flag-gated ritual_data consent precondition (t_900845eb — the single authoritative merge, user ruling 2026-12-26). Order: idempotent-replay → CONSENT GATE (C0001 when consent_enforcement_enabled and no granted ritual_data row for the current notice_version) → pending-capture → rate-limit → TRIPWIRE (counts distinct accounts per platform address per burn day, REFUSES the 6th with a {refused: true} receipt so the aggregate integrity_flags signal survives) → allowance → stop-rule. Consent runs BEFORE the tripwire: a non-consented actor is refused and never writes ai_abuse_buckets. p_client_address is the PLATFORM-observed address (cf-connecting-ip via the orchestrator — never client-supplied); NULL skips the tripwire (documented fail-open — the stop-rule still caps the day). SECURITY DEFINER, EXECUTE to service_role ONLY.';

-- ═══ THE AGGREGATE SIGNAL — the hourly cron's read side (AC1) ═══════════════
-- The most recent FRESH (created on the current UTC burn day — "while the day
-- is still burning") and UNACKNOWLEDGED (reviewed_at is null) tripwire row.
-- Returns no rows on a healthy day — silence is the healthy state, unlike the
-- purge-storage drain (whose healthy state is a configured Vault secret).
create or replace function public.ai_tripwire_unacknowledged()
returns table (flag_id uuid, created_at timestamptz, age interval, evidence jsonb)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select f.id, f.created_at, (now() - f.created_at) as age, f.evidence
    from public.integrity_flags f
   where f.signal = 'ai_budget_drain_tripwire'
     and f.user_id is null
     and f.reviewed_at is null
     and f.created_at >= (public.burn_day()::timestamp at time zone 'utc')
     and f.created_at <  ((public.burn_day() + 1)::timestamp at time zone 'utc')
   order by f.created_at desc
   limit 1
$$;

comment on function public.ai_tripwire_unacknowledged() is
  'The fresh + unacknowledged AI-budget-drain tripwire aggregate row (SCRUM-270 AC1), or nothing. Internal — read by ai_tripwire_cron_tick() only; no client grant.';

-- The tick RETURNS the warning text instead of raising it, so the SQL suite can
-- assert the surfacing path in both directions (row present → text; absent /
-- acknowledged / stale → null). The cron body below raises it — the
-- purge-storage-drain pattern: the warning lands in cron.job_run_details.
create or replace function public.ai_tripwire_cron_tick()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_flag_id  uuid;
  v_created  timestamptz;
  v_age      interval;
  v_evidence jsonb;
begin
  select u.flag_id, u.created_at, u.age, u.evidence
    into v_flag_id, v_created, v_age, v_evidence
    from public.ai_tripwire_unacknowledged() u;

  if v_flag_id is null then
    return null;
  end if;

  return format(
    'ai budget drain tripwire: aggregate signal %s is %s old and unacknowledged (burn day %s, %s distinct accounts, spend %s of %s micros)',
    v_flag_id, v_age, v_evidence->>'burn_day',
    v_evidence->>'distinct_accounts', v_evidence->>'spend_micros_today',
    v_evidence->>'budget_micros');
end;
$$;

comment on function public.ai_tripwire_cron_tick() is
  'The hourly ai-tripwire-signal body (SCRUM-270 AC1): returns the warning text when the aggregate row is fresh and unacknowledged, NULL otherwise. The cron job raises it into cron.job_run_details. Internal — no client grant.';

-- ═══ THE BUCKET PURGE — 2-day retention (doc 13 §2 shape) ═══════════════════
-- The gate only ever reads the CURRENT burn day; yesterday's rows exist for
-- same-day investigation of a tripwire that fired near UTC midnight. Nothing
-- older is read by anything.
create or replace function public.purge_ai_abuse_buckets()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  delete from public.ai_abuse_buckets
   where burn_day < public.burn_day() - 1;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

comment on function public.purge_ai_abuse_buckets() is
  'Deletes ai_abuse_buckets rows older than yesterday (SCRUM-270). Scheduled nightly as purge-ai-abuse-buckets. Internal — no client grant.';

-- ═══ GRANTS — the new functions are internal, like ai_spend_today ═══════════
revoke execute on function public.ai_tripwire_unacknowledged() from public, anon, authenticated, service_role;
revoke execute on function public.ai_tripwire_cron_tick()      from public, anon, authenticated, service_role;
revoke execute on function public.purge_ai_abuse_buckets()     from public, anon, authenticated;

-- ═══ THE SCHEDULERS ═════════════════════════════════════════════════════════
-- HOURLY, not nightly (AC1): the warning must fire WHILE the day is still
-- burning, not after. cron.schedule UPSERTS by name — re-applying this
-- migration updates the schedule instead of creating a duplicate.
select cron.schedule(
  'ai-tripwire-signal',
  '0 * * * *',
  $job$
  do $tick$
  declare v_msg text;
  begin
    -- ⚠️ LOUD, NOT SILENT — same contract as purge-storage-drain: an
    -- unacknowledged tripwire must not look like a quiet day. The warning
    -- lands in cron.job_run_details.return_message, where it is read when the
    -- drain is questioned.
    v_msg := public.ai_tripwire_cron_tick();
    if v_msg is not null then
      raise warning '%', v_msg;
    end if;
  end
  $tick$;
  $job$
);

select cron.schedule(
  'purge-ai-abuse-buckets',
  '40 3 * * *',
  $$select public.purge_ai_abuse_buckets()$$
);

comment on extension pg_cron is
  'Ten jobs: the league roll (SCRUM-11), the stale-job sweep (SCRUM-126), the five '
  'retention purges promised by doc 13 §2 (SCRUM-250) — rate_counters 24 h · cell_burns '
  '90 d · devices 90 d · integrity_flags 12 m · raw captures 7 d — the storage drain '
  '(SCRUM-267) that erases the bytes those purges can only queue, the hourly '
  'ai-tripwire signal (SCRUM-270) that surfaces an unacknowledged AI-budget-drain '
  'aggregate while the day is still burning, and its 2-day bucket purge.';
