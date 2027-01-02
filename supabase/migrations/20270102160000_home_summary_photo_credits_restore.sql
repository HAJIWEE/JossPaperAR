-- ═══════════════════════════════════════════════════════════════════════════
--  home_summary() — restore the photo_credits column (SCRUM-154 follow-up)
--
--  Regressed by 20270101120000_home_summary_period_end.sql, which recreated
--  public.home_summary() with three columns and so dropped `photo_credits`,
--  added by 20261225120000_credits_visible_and_home_summary.sql. The SQL suite
--  went red at that head: supabase/tests/credits_boot_chip.sql reads
--  photo_credits (NULL must stay NULL, never coalesced to 0).
--
--  This migration recreates the function with all FOUR columns, keeping the
--  contract of each predecessor:
--    • tribute_total     — the tribute WALLET (public.balances, currency
--                          'tribute'), coalesced to 0 (SCRUM-150, 20261101150000).
--    • streak_days       — streaks.current_days as stored, coalesced to 0.
--    • photo_credits     — the credit WALLET (public.balances, currency
--                          'credit'), NOT coalesced: NULL when no credit ledger
--                          row exists (20261225120000 contract; gate with
--                          credits_visible()).
--    • streak_period_end — streaks.period_end (timestamptz, nullable), the
--                          server instant the client schedules the streak
--                          reminders against (SCRUM-154, 20270101120000).
--
--  A new version number rather than an edit: 20270101120000 is already applied
--  remotely. DROP first because the return type changes (CREATE OR REPLACE
--  refuses that, SQLSTATE 42P13); one transaction, so a failure rolls the drop
--  back too.
-- ═══════════════════════════════════════════════════════════════════════════

drop function if exists public.home_summary();

create function public.home_summary()
returns table (
  tribute_total bigint,
  streak_days integer,
  photo_credits bigint,
  streak_period_end timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  return query
    select
      coalesce((select b.balance from public.balances b
                 where b.user_id = v_uid and b.currency = 'tribute'), 0)::bigint,
      coalesce((select s.current_days from public.streaks s
                 where s.user_id = v_uid), 0)::integer,
      (select b.balance from public.balances b
        where b.user_id = v_uid and b.currency = 'credit')::bigint,
      (select s.period_end from public.streaks s
        where s.user_id = v_uid);
end;
$$;

comment on function public.home_summary() is
  'The shrine panels (SCRUM-161) + the credits chip (ratified 2026-12-25) + streak expiry (SCRUM-154): the caller''s own tribute WALLET, stored streak, credit WALLET and the streak''s period_end. ⚠️ tribute_total is the `balances` view for currency tribute (the same source purchase_item spends) — NOT sum(tributes.points) (SCRUM-150 AC 1). ⚠️ photo_credits is the `balances` view for currency credit and is NOT coalesced: NULL when no credit ledger row exists, so the boot chip renders NOTHING rather than a stale 0 — gate with credits_visible() (fail-closed). streak_period_end is streaks.period_end — the server instant the client schedules the three reminders (12h/4h/1h) against; NULL when there is no streak. SECURITY DEFINER so the read returns ONE aggregate row filtered by auth.uid().';

revoke all on function public.home_summary() from public;
revoke all on function public.home_summary() from anon;
grant execute on function public.home_summary() to authenticated;
