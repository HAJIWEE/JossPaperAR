-- ═══════════════════════════════════════════════════════════════════════════
-- HOME SUMMARY — add the streak's period_end (SCRUM-154)
--
-- The streak reminder scheduler (SCRUM-154) needs the streak's expiry instant
-- so it can schedule three notifications (12h/4h/1h) against the SERVER's clock,
-- not a device-local guess. home_summary previously returned only streak_days;
-- this adds streak_period_end (timestamptz, nullable) — the server's period_end
-- for the caller's streak, or NULL when there is no streak yet.
--
-- Backwards-compatible: callers that ignore the new column are unaffected.
-- ═══════════════════════════════════════════════════════════════════════════

drop function if exists public.home_summary();

create function public.home_summary()
returns table (tribute_total bigint, streak_days integer, streak_period_end timestamptz)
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
      coalesce((select b.balance from public.balances b where b.user_id = v_uid and b.currency = 'tribute'), 0)::bigint,
      coalesce((select s.current_days from public.streaks s where s.user_id = v_uid), 0)::integer,
      (select s.period_end from public.streaks s where s.user_id = v_uid);
end;
$$;

comment on function public.home_summary() is
  'The shrine panels (SCRUM-161) + streak expiry (SCRUM-154): the caller''s own cumulative tribute total, stored streak, and the streak''s period_end (server clock) for reminder scheduling.';

revoke all on function public.home_summary() from public;
revoke all on function public.home_summary() from anon;
grant execute on function public.home_summary() to authenticated;
