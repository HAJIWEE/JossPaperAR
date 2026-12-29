-- ═══════════════════════════════════════════════════════════════════════════
--  SERVER-READ KILL SWITCHES — cash rail + rewarded ads (SCRUM-299)
--  Sprint 6 · before the first Play release · kanban t_e0fa5f4e
--
--  ── WHY THIS EXISTS ────────────────────────────────────────────────────────
--  Measured at e34d365: no feature-flag table, Remote Config, or flag row
--  existed in supabase/migrations, supabase/functions, or src. If SCRUM-285/286
--  (the cash rail) or SCRUM-141/142 (the rewarded-ad entry) misbehave live, the
--  only off switch was an app update — which a store review can delay by days.
--
--  ── THE MECHANISM IS THE EXISTING ONE: `app_config` ──────────────────────
--  `app_config` is already the kill-switch row (daily_ai_budget_micros,
--  SCRUM-59; credits_visible, ratified 2026-12-25). This migration adds two
--  keys and one reader — it does NOT create a table or a second mechanism:
--
--    · `cash_rail_enabled`    — gates the Store's cash chip, cash price pills
--                               and the confirm's "Buy for cash" action.
--    · `rewarded_ads_enabled` — gates the post-ritual rewarded-ad entry
--                               (SCRUM-141/142).
--
--  Both are seeded `true` (the same kill-switch posture as `credits_visible`):
--  the feature ships live and the knob exists to turn it OFF. `on conflict do
--  nothing` means re-applying this file can never stomp an operator's later
--  flip. ⚠️ The DURABLE off-state is `value = 'false'::jsonb` — setting the row
--  to false, NOT deleting it: a fresh apply / `db reset` / new environment
--  re-seeds `true` from this file, so "delete the row" is a non-durable kill.
--  (Deleting the row still FAILS CLOSED at runtime — see below — it just does
--  not survive a reset.)
--
--  ── THE READ PATH — `client_feature_flags()` ──────────────────────────────
--  `app_config` keeps RLS-on / no-policies (server-only; never client-readable
--  directly). The app calls one SECURITY DEFINER function, authenticated-only,
--  matching `credits_visible()` (20261225120000) and `ai_budget_micros()`
--  (20261004096000). It returns BOTH flags in one row so the client needs one
--  round trip and one cache.
--
--  ⚠️ FAIL CLOSED — THE WHOLE POINT. Each flag is read with the jsonb
--  comparison `value = 'true'::jsonb`, which is true ONLY for the JSON boolean
--  `true`. A missing row, `false`, `null`, a string `"true"`, a number, or any
--  malformed value reads `false`, and jsonb comparison has no exception path.
--  An RPC error is also treated as off by the client (`src/lib/feature-flags.ts`
--  → `flagsFromResult`). So an absent/unreadable flag HIDES the cash rail and
--  the rewarded-ad entry — the same disabled state — never shows a phantom
--  control and never surfaces an error state.
--
--  ── WRITES STAY service_role-ONLY ────────────────────────────────────────
--  No policy or grant is added to `app_config`. As defence-in-depth this
--  migration also revokes INSERT/UPDATE/DELETE/TRUNCATE on `app_config` from
--  `public`/`anon`/`authenticated` (the Supabase default-ACL grant that every
--  postgres-created public table inherited before the 20261226/1227 revokes):
--  today RLS default-deny already blocks those operations, and the explicit
--  revoke makes "writes are service_role-only" a privilege fact as well.
--  `service_role` and `postgres` (the migration role, and the Dashboard SQL
--  editor) keep their write grants — that is the operator's flip path.
--
--  ── OPERATOR FLIP (no app update, no deploy) ─────────────────────────────
--  Dashboard SQL editor or any service-role connection:
--
--    -- turn the cash rail OFF
--    update public.app_config set value = 'false'::jsonb
--     where key = 'cash_rail_enabled', updated_at = now();
--
--    -- turn the rewarded-ad entry OFF
--    update public.app_config set value = 'false'::jsonb
--     where key = 'rewarded_ads_enabled', updated_at = now();
--
--    -- turn either back ON
--    update public.app_config set value = 'true'::jsonb
--     where key = 'cash_rail_enabled', updated_at = now();
--
--  The app reads on launch, on the Store/Reward screen mount, and on returning
--  to the foreground — so a flip-off takes effect within one refresh, no app
--  update. Refresh semantics are documented in
--  `AppDesignConceptBoard/23-play-store-and-device-runbook.md` §E and
--  `src/lib/feature-flags-hook.ts`.
--
--  ── WHY BOTH FLAGS LIVE IN ONE ROW READ, NOT TWO RPCs ────────────────────
--  Two separate gates (`credits_visible()` style) would need two calls and
--  could disagree mid-refresh — one screen showing the cash rail while the
--  other hid the ad entry from the same moment's config. One function reads
--  both keys in one snapshot.
--
--  A new migration rather than an edit to 20261004096000 or 20261225120000:
--  both are APPLIED. Same rule as 0002 / 0003 / 0007 / 0008.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ THE TWO KNOBS — seeded ON; the kill switch works by being switched OFF ═
insert into public.app_config (key, value) values
  ('cash_rail_enabled', 'true'::jsonb),
  ('rewarded_ads_enabled', 'true'::jsonb)
on conflict (key) do nothing;

-- ═══ WRITES ARE service_role-ONLY — close the default-ACL write grants ═════
-- Replay-safe: revoking an absent grant is a no-op.
revoke insert, update, delete, truncate on public.app_config from public, anon, authenticated;

-- ═══ THE READ PATH — one definer function, FAIL-CLOSED on both flags ═══════
create or replace function public.client_feature_flags()
returns table (cash_rail_enabled boolean, rewarded_ads_enabled boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- ⚠️ A JSONB COMPARISON, NOT A CAST. `value = 'true'::jsonb` is true ONLY
  -- for the JSON boolean `true`; a missing row, `false`, `null`, or a
  -- malformed value ("yes", 1, "true", …) ALL read false, and jsonb comparison
  -- has no exception path — so the fail-closed guarantee is total. A cast
  -- would RAISE on a malformed row, which is exactly the error state the
  -- fail-closed contract forbids for a hidden control.
  select
    coalesce(
      (select value = 'true'::jsonb
         from public.app_config
        where key = 'cash_rail_enabled'),
      false),
    coalesce(
      (select value = 'true'::jsonb
         from public.app_config
        where key = 'rewarded_ads_enabled'),
      false)
$$;

comment on function public.client_feature_flags() is
  'The server-read kill switches (SCRUM-299, kanban t_e0fa5f4e): reads app_config.cash_rail_enabled and app_config.rewarded_ads_enabled through a SECURITY DEFINER path — app_config itself is RLS-on/no-policies and never client-readable. FAILS CLOSED: a missing or malformed row reads false, so a misconfigured deploy HIDES the cash rail and the rewarded-ad entry rather than showing a phantom control or an error state. Both knobs are seeded true — the global kill switch works by being switched OFF in the Dashboard, no deploy and no app update needed. Authenticated-only EXECUTE; writes to app_config stay service_role-only.';

-- Restated so the file stands alone (same rule as 20261225120000).
revoke all on function public.client_feature_flags() from public;
revoke all on function public.client_feature_flags() from anon;
grant execute on function public.client_feature_flags() to authenticated;

comment on table public.app_config is
  'Server-only config knobs (RLS on, no policies). Read through definer functions, never from the client: daily_ai_budget_micros, credits_visible, consent_enforcement_enabled, current_notice_version, cash_rail_enabled, rewarded_ads_enabled. Writes are service_role-only (privileges revoked from public/anon/authenticated, SCRUM-299).';
