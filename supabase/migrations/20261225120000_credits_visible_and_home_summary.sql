-- ═══════════════════════════════════════════════════════════════════════════
--  THE CREDITS CHIP'S TWO GATES — `credits_visible()` + the boot-time balance
--  Ratified 2026-12-25 (JossPaperAR App Dev Group) · kanban t_6095c40f
--
--  What this migration does: adds `credits_visible()`; seeds `app_config.credits_visible = true`;
--  drops and recreates `home_summary()` with one new `photo_credits` column.
--
--  The photo-credits chip renders at BOOT from ONE call — `home_summary()` —
--  behind ONE gate — `credits_visible()`. The frontend contract (encoded in
--  josspaperar-demo design-tokens.json as four render states) is:
--  omitted/NULL ⇒ render NOTHING, never render 0.
--
--  ── THE CONTRACT, IN THREE LINES ──────────────────────────────────────────
--    · `home_summary().photo_credits` is **NULL when no credit ledger row
--      exists** — deliberately NOT coalesced to 0. Tribute keeps its coalesce
--      ("earned nothing" is a legitimate state for a wallet that has been
--      awarded); credits drop it, so a stale "0" chip before the first write —
--      the SCRUM-150 "Store Points 0" failure class — is structurally
--      impossible: the number simply is not there until a row lands.
--    · `credits_visible()` FAILS CLOSED to `false`: a missing OR malformed
--      knob hides the chip. A misconfigured deploy must never surface a
--      phantom chip, nor an error state.
--    · `app_config.credits_visible` is the GLOBAL KILL SWITCH, seeded `true`:
--      flip it in the Dashboard and the chip disappears everywhere without a
--      deploy — the same posture as `daily_ai_budget_micros` (the table exists
--      precisely so a knob is reviewable and changeable without a deploy).
--
--  ── WHY home_summary() IS DROPPED, NOT JUST REPLACED ──────────────────────
--  `CREATE OR REPLACE FUNCTION` cannot change a function's return type, and
--  adding an OUT column to `RETURNS TABLE` IS one (Postgres answers: "cannot
--  change return type of existing function — use DROP FUNCTION first"). The
--  drop+create is ONE transaction, so a failure rolls both back; the grants
--  are restated below because the DROP drops them (same standalone rule as
--  20261101150000).
--
--  ── NO NEW RLS SURFACE ────────────────────────────────────────────────────
--  `app_config` keeps RLS-on / no-policies (read only through definer
--  functions, never from the client). `home_summary()` is already SECURITY
--  DEFINER, and its `balances` read for `tribute` is live-proven on hosted —
--  the `credit` read is the SAME plumbing with one more `where` value. No
--  policy changes, no client-readable config, no new tables.
--
--  A new migration rather than an edit to 20261101150000 or 20261004096000:
--  both are APPLIED. Same rule as 0002 / 0003 / 0007 / 0008.
--
--  ── WHAT THE KNOB IS, AND IS NOT (ratified 2026-12-25, review round) ─────
--  · ADVISORY, not a boundary: `credits_visible()` gates OUR SHIPPED UI only.
--    The ledger read is unchanged by design — `authenticated` can already sum
--    `ledger_events` (currency='credit') via `ledger_select_own` / the
--    `balances` view with or without the knob, so a modified client reads the
--    balance regardless. `false` hides the chip; it does NOT remove the
--    `photo_credits` field from `home_summary()` — an incident responder must
--    not assume the value stopped flowing. Making it a real boundary (gating
--    `ledger_select_own` on the currency) is a separate ticket.
--  · The DURABLE off-state is `value = 'false'` in the row — set it to false,
--    do not delete it: a fresh apply / `db reset` / new environment re-seeds
--    `true` from this file, so "delete the row" is a non-durable kill.
--  · Isolation inside `home_summary()` is the `b.user_id = auth.uid()`
--    predicate, NOT RLS: the function is SECURITY DEFINER owned by the table
--    owner and `balances` is `security_invoker`, so the base-table RLS
--    evaluates as the definer — the owner — which is exempt from its own
--    policies. Do not remove the predicate; there is no second line of
--    defence beneath it (pinned by the H6 cross-user assertion in
--    supabase/tests/credits_boot_chip.sql).
--  · No provisioning path exists as of this migration: every `ledger_events`
--    insert in the tree writes a hardcoded 'tribute'/'store' literal — no
--    account has a `credit` row yet, so every existing account reads
--    NULL→hidden BY CONSTRUCTION and there is nothing to backfill. The first
--    credit row is written by the (future) grant/shop path.
--  · RULE for that future path: the currency literal stays INSIDE the definer
--    body and is never taken from `p_` input or a catalogue column, with the
--    same pinned `search_path` and authenticated-only grant as this one. The
--    first function that maps a client-supplied code to a currency is the one
--    that turns the advisory knob into a self-serve one.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ THE KNOB — seeded ON; the kill switch works by being switched OFF ═════
-- The feature ships live (chip renders at boot); the knob exists for the
-- emergency off-switch. `on conflict do nothing`: re-running this file can
-- never stomp an operator's later flip.
insert into public.app_config (key, value) values ('credits_visible', 'true'::jsonb)
on conflict (key) do nothing;

-- ═══ THE GATE — a definer read of app_config, FAIL-CLOSED ═══════════════════
-- The same shape as `ai_budget_micros()` (20261004096000): a SQL function,
-- SECURITY DEFINER, pinned search_path, one knob read.
create or replace function public.credits_visible()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- ⚠️ A JSONB COMPARISON, NOT A CAST. `value = 'true'::jsonb` is true ONLY
  -- for the JSON boolean `true`; a missing row, `false`, `null`, or a
  -- malformed value ("yes", 123, …) ALL read `false`, and jsonb comparison
  -- has no exception path — so the fail-closed guarantee is total. (The
  -- `::bigint` cast in `ai_budget_micros()` would RAISE on a malformed row;
  -- here a hidden chip is the safe state and an error is not.)
  select coalesce(
           (select value = 'true'::jsonb
              from public.app_config
             where key = 'credits_visible'),
           false)
$$;

comment on function public.credits_visible() is
  'The photo-credits chip gate (ratified 2026-12-25, kanban t_6095c40f): reads app_config.credits_visible through a SECURITY DEFINER path — app_config itself is RLS-on/no-policies and never client-readable. FAILS CLOSED: a missing or malformed row reads false, so a misconfigured deploy HIDES the chip rather than showing a phantom one or an error state. The knob is seeded true — the global kill switch works by being switched OFF in the Dashboard, no deploy needed.';

-- Restated so the file stands alone (same rule as 20261101150000).
revoke all on function public.credits_visible() from public;
revoke all on function public.credits_visible() from anon;
grant execute on function public.credits_visible() to authenticated;

-- ═══ THE BOOT READ — home_summary() gains photo_credits ════════════════════
-- DROP first: the return type gains a column, which CREATE OR REPLACE
-- refuses (see the header). One transaction — a failure rolls the drop back
-- too, so the shrine panels never sit function-less.
drop function if exists public.home_summary();

create or replace function public.home_summary()
returns table (tribute_total bigint, streak_days integer, photo_credits bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  -- ⚠️ NOT a zero. An unauthenticated caller gets an error, because "you have earned
  -- nothing" and "you are not signed in" must not render identically.
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  return query
    select
      -- ⚠️ THE WALLET — the SAME read `purchase_item` makes before it refuses a
      -- purchase (`20261004094000:86`). A missing row is 0, never NULL: for
      -- tribute, "earned nothing" IS a legitimate state (SCRUM-150 AC 1).
      coalesce((select b.balance from public.balances b
                 where b.user_id = v_uid and b.currency = 'tribute'), 0)::bigint,
      coalesce((select s.current_days from public.streaks s where s.user_id = v_uid), 0)::integer,
      -- ⚠️⚠️ THE CREDITS WALLET — SAME view, SAME definer plumbing, ONE
      -- deliberate difference: **NO coalesce.** No `credit` ledger row ⇒
      -- NULL, never 0. The chip renders NULL/omitted as NOTHING (frontend
      -- contract, ratified 2026-12-25); the "Store Points 0" failure class is
      -- structurally impossible for credits — the number is absent until the
      -- first write lands. Pair with credits_visible() for the chip's two
      -- gates: visible? and how many?
      (select b.balance from public.balances b
        where b.user_id = v_uid and b.currency = 'credit')::bigint;
end;
$$;

comment on function public.home_summary() is
  'The shrine panels (SCRUM-161) + the credits chip (ratified 2026-12-25, kanban t_6095c40f): the caller''s own tribute WALLET, stored streak, and photo-credits balance. ⚠️ tribute_total is `sum(ledger_events.amount)` for currency tribute — the SAME source `purchase_item` spends (the `balances` view) — NOT `sum(tributes.points)`, the lifetime record that caused the "Store Points 0" defect (SCRUM-150 AC 1). ⚠️ photo_credits is the SAME wallet read for currency credit but is NOT coalesced: NULL when no credit ledger row exists, so the boot chip renders NOTHING rather than a stale 0 — gate it with credits_visible() (fail-closed). SECURITY DEFINER so the read returns ONE aggregate row filtered by auth.uid() — no rows, no ids, no names — rather than handing the client a ledger to sum.';

-- The DROP above took the grants with it; restated so the file stands alone.
revoke all on function public.home_summary() from public;
revoke all on function public.home_summary() from anon;
grant execute on function public.home_summary() to authenticated;