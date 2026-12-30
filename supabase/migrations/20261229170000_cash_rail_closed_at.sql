-- ═══════════════════════════════════════════════════════════════════════════
--  THE CASH-RAIL KILL SWITCH — the closed-at timestamp knob: predicate + client read
--  SCRUM-299 · SCRUM-310 spec · kanban t_542fef79 · rebased by t_01c05f38
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  security-engineer's P3 finding on PR #150 (t_6c15e6d4): client_feature_flags()
--  was an advisory UI gate only. That was accurate when raised, but SCRUM-285 then
--  landed the server cash-rail path (20261229140000_play_purchase_grant.sql +
--  verify-play-purchase) which read no flag, so flipping the knob off was cosmetic
--  for a modified or stale client.
--
--  The authoritative knob shape is the PM decision on SCRUM-299 (Jira comments
--  10936, 10940, 11000, recorded in SCRUM-310): a TIMESTAMP, not the booleans
--  PR #150's unmerged draft migration defined. SCRUM-299 comment 10930 AC requires
--  that a token issued BEFORE the flip is still verified and granted while a token
--  bought AT OR AFTER the flip is refused — a boolean cannot express that
--  boundary; `purchase_time >= closed_at` can. The boolean keys cash_rail_enabled /
--  rewarded_ads_enabled are retired here.
--
--  ── WHAT THIS FILE CARRIES AFTER THE REBASE (card t_01c05f38) ──────────────
--  The branch was approved at 20261229170000 with a sixth section that re-declared
--  grant_play_purchase from the 20261229150000 body. Since then PR #156
--  (20261229190000_play_purchase_consume.sql) and PR #164
--  (20261229220000_play_slots.sql) merged first and carry that gate forward —
--  20261229220000 is the complete latest definition (purchase_revoked BEFORE the
--  replay branch, cash_rail_closed AFTER it, consumable/consumed, slots). Re-declaring
--  the grant here would mean an older body that drops 20261229160000's purchase_revoked
--  until 20261229190000 restores it, so that section is dropped on the rebase and the
--  gate stays exactly as 20261229220000 defines it. This file also does NOT
--  re-declare begin_play_purchase (the 20261229190000 body carries the Play API
--  budget gate) and does not touch ack_play_purchase.
--
--  What it does carry — the version gap between 20261229160000 and 20261229190000 is
--  free, and every doc and migration header in the tree already cites 20261229170000:
--    · app_config.cash_rail_closed_at / ads_closed_at — JSON null = open; JSON
--      ISO-8601 string = closed from that instant. Both seeded as JSON null (on
--      conflict (key) do nothing, idempotent with 20261229190000 / 20261229220000).
--      Writes on app_config stay service_role-only (revoked again below).
--    · public.rail_closed_at(p_key text) — the ONE SECURITY DEFINER predicate
--      (service_role-only, never client-callable, never raises). JSON null → NULL
--      (open); a valid ISO-8601 string → that timestamptz; absent row, non-string
--      value or unparseable string → now() (fail closed). Used by
--      client_feature_flags() and grant_play_purchase(). Byte-identical to the
--      20261229190000 / 20261229220000 re-declaration, so whichever file runs last
--      the definition is the same.
--    · public.client_feature_flags() — the ONLY definition of this RPC in the tree
--      (20261229190000 / 20261229220000 re-declare rail_closed_at + the knobs but
--      not this function): SAME signature and field names the approved client reads
--      (returns table (cash_rail_enabled boolean, rewarded_ads_enabled boolean)),
--      derived with DB now(): closed_at is null or now() < closed_at.
--    · the retired boolean keys cash_rail_enabled / rewarded_ads_enabled are deleted;
--      the guard block first converts a present closed boolean into the matching
--      *_closed_at instant so a closed state survives the cutover (no migration in
--      the tree seeds them, so on a clean tree the block is a no-op).
--    · ack_play_purchase is NOT gated (an un-gated ack prevents Play's 3-day
--      auto-refund of an already-granted purchase; the knob stops NEW grants).
--
--  ── TRUTH TABLE (client_feature_flags) ──────────────────────────────────────
--  | knob value                            | result                        |
--  | ------------------------------------- | ----------------------------- |
--  | JSON null (seeded)                    | true (rail open)              |
--  | ISO-8601 string in the future         | true (closes at that instant) |
--  | ISO-8601 string at or before now()    | false                         |
--  | row absent                            | false (rail_closed_at → now())|
--  | malformed ("yes", 1, {}, array, true) | false (fail closed, no raise) |
--  cash_rail_enabled reads cash_rail_closed_at; rewarded_ads_enabled reads
--  ads_closed_at — same predicate, same fail-closed semantics.
--  The grant-side truth table lives with the grant body in 20261229220000 and is
--  asserted by supabase/tests/cash_rail_closed_at.sql (T1-T10) and
--  supabase/tests/play_purchase_consume.sql (section I).
--
--  ── OPERATOR FLIP (Dashboard SQL editor / any service-role connection) ──────
--    close the cash rail:
--      update public.app_config set value = to_jsonb(now()), updated_at = now()
--       where key = 'cash_rail_closed_at';
--    reopen it:
--      update public.app_config set value = 'null'::jsonb, updated_at = now()
--       where key = 'cash_rail_closed_at';
--    rewarded ads use key 'ads_closed_at' with the same two statements.
--  Deleting the row is also a kill (fail closed), but `null` is the durable open
--  state and a timestamp the durable closed state.
--
--  ── REWARDED ADS ────────────────────────────────────────────────────────────
--  No server path grants points/credits for a rewarded ad yet (SCRUM-141/142;
--  REWARDED_AD_ENTRY is null). When that path lands it must call
--  public.rail_closed_at('ads_closed_at') before granting and refuse closed when
--  the resolved instant is at or before the ad grant time (absent/malformed
--  resolves to now() = closed) — recorded in follow-up-items.md row 29 and doc 19
--  §12.69. rail_closed_at is key-generic, so no new helper is needed.
--
--  ── PRIVILEGES ──────────────────────────────────────────────────────────────
--  rail_closed_at: SECURITY DEFINER, EXECUTE revoked from public / anon /
--  authenticated, granted to service_role only. client_feature_flags: granted
--  to authenticated (revoked from public / anon), unchanged from SCRUM-299.
--  app_config client writes revoked again (replay-safe defence in depth).
--
--  Version 20261229170000: the gap between the applied 20261229160000 and
--  20261229190000 is free (supabase_migrations.version is the primary key), and this
--  is the version the docs and migration headers in the tree already cite.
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
