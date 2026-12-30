-- ═══════════════════════════════════════════════════════════════════════════
--  THE RETENTION PURGES — doc 13 §2, finally implemented
--  SCRUM-250 · review 2026-11-29
--
-- ── THE DEFECT THIS CLOSES ─────────────────────────────────────────────────
-- `public/privacy.html` tells every user, in the published policy:
--
--   · original photo       — "Auto-deleted 7 days after offering ready"
--   · per-user location    — "90 days rolling"
--   · device records       — "90 days after last use"
--   · fraud-prevention     — "Up to 12 months"
--
-- doc 13 §2 names five nightly crons to enforce exactly those windows. **None
-- existed.** `grep purge_ supabase/migrations/*.sql` returned ZERO functions, and
-- the only two `pg_cron` jobs in the repo were the league roll and the stale-job
-- sweep. The single reference to retention was a COMMENT asserting a scheduled
-- purge existed (`slice_schema.sql:171`).
--
-- ⚠️ So the product retained everything forever while promising it did not. That
-- is a storage-limitation breach (Singapore PDPA — Personal Data Protection Act — retention
-- limitation; GDPR Art. 5(1)(e))
-- and it makes a live public statement false — the class of mismatch Play's Data
-- Safety review treats as a misdeclaration.
--
-- ── SHAPE OF EVERY FUNCTION HERE ───────────────────────────────────────────
--   · SECURITY DEFINER + pinned `search_path` (the other 42 do; these match);
--   · returns the number of rows removed, so a run is auditable from its result;
--   · EXECUTE revoked from every client role — only the cron (and an operator) runs
--     them. A client that could call a purge could delete its own evidence.
--   · ⚠️ BOUNDED, not "delete everything": each takes a limit and deletes the OLDEST
--     rows first. A purge that tries to remove a year of rows in one transaction is
--     a lock, a WAL spike and a cron that never finishes.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1 · rate_counters — 24 h ────────────────────────────────────────────────
-- doc 13 §2: "24 h (60s windows are the live data)". Nothing reads a counter older
-- than its own minute, so a day is already generous.
create or replace function public.purge_rate_counters(p_limit integer default 10000)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  delete from public.rate_counters
   where (user_id, endpoint, window_start) in (
     select user_id, endpoint, window_start
       from public.rate_counters
      where window_start < now() - interval '24 hours'
      order by window_start
      limit greatest(p_limit, 0)
   );
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ── 2 · cell_burns — 90 days rolling ────────────────────────────────────────
-- doc 13 §2/§3: "90 days rolling (decay input only — SCRUM-12 needs recent history,
-- not a trail)". The decay maths reads recent days; 90 is the promise.
create or replace function public.purge_cell_burns(p_limit integer default 10000)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  delete from public.cell_burns
   where (user_id, cell_id, day) in (
     select user_id, cell_id, day
       from public.cell_burns
      where day < (current_date - interval '90 days')::date
      order by day
      limit greatest(p_limit, 0)
   );
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ── 3 · devices — 90 days after last seen ───────────────────────────────────
-- doc 13 §2: "90 days after last_seen_at".
-- ⚠️ `last_seen_at` is CLIENT-WRITABLE (`devices_insert_own` / `devices_update_own`
-- check only `user_id`). A client can therefore push its own row into the future and
-- survive this purge — recorded on SCRUM-265's same-shape note; the cap belongs with
-- that work. The purge is still correct for every honest client.
create or replace function public.purge_devices(p_limit integer default 1000)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  delete from public.devices
   where device_id in (
     select device_id
       from public.devices
      where last_seen_at < now() - interval '90 days'
      order by last_seen_at
      limit greatest(p_limit, 0)
   );
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ── 4 · integrity_flags — 12 months (and 90 days once the account is gone) ──
-- doc 13 §2: "12 months; survive account deletion 90 days as pseudonymous uuid
-- (fraud evidence — a deliberate §7 exception)". Both halves are here: the ordinary
-- 12-month window, and the shorter one that applies once the profile no longer
-- exists. ⚠️ The 90-day branch can only fire if `integrity_flags` does NOT cascade
-- from `profiles`; if it does, `delete_my_data` already removed the rows and the
-- clause is simply never true. It is written so the promise holds either way.
create or replace function public.purge_integrity_flags(p_limit integer default 5000)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  delete from public.integrity_flags
   where id in (
     select f.id
       from public.integrity_flags f
      where f.created_at < now() - interval '12 months'
         or (
           f.created_at < now() - interval '90 days'
           and not exists (select 1 from public.profiles p where p.user_id = f.user_id)
         )
      order by f.created_at
      limit greatest(p_limit, 0)
   );
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ── 5 · raw captures — 7 days after the job reached a TERMINAL state ────────
-- doc 13 §2: "purged 7 days after the job reaches terminal state (styled/rejected)
-- — retry/appeal window, then gone".
--
-- ⚠️ TWO STATEMENTS, DELIBERATELY, IN THIS ORDER:
--   1. ENQUEUE the path (the only record that survives the clear),
--   2. THEN null `storage_path`.
-- Done the other way round the path is gone and the bytes can never be found — the
-- purge would report success and erase nothing. Both run in one transaction, so a
-- failure leaves the row untouched.
--
-- ⚠️ `failed` is NOT terminal here. A failed generation leaves the capture
-- `pending` so the offering can be retried (that is the recorded behaviour), and the
-- 7-day clock must not start while a retry is still possible.
create or replace function public.purge_raw_captures(p_limit integer default 500)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
  v_n   integer;
begin
  select array_agg(e.id) into v_ids
    from (
      select c.id
        from public.captures c
       where c.storage_path is not null
         and c.status in ('styled', 'rejected')
         and coalesce(
               (select max(j.updated_at)
                  from public.cartoonize_jobs j
                 where j.capture_id = c.id
                   and j.status in ('styled', 'rejected')),
               c.created_at
             ) < now() - interval '7 days'
       order by c.created_at
       limit greatest(p_limit, 0)
    ) e;

  if v_ids is null then
    return 0;
  end if;

  insert into public.storage_purge_queue (bucket, object_path)
  select 'captures', c.storage_path
    from public.captures c
   where c.id = any(v_ids)
     and c.storage_path is not null
  on conflict (bucket, object_path) do nothing;

  update public.captures
     set storage_path = null
   where id = any(v_ids);

  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ⚠️ NONE OF THESE IS CALLABLE BY A CLIENT. A purge deletes rows and clears paths;
-- the only legitimate callers are `pg_cron` (which runs as the owner) and an
-- operator. This matches the trigger functions, revoked for the same reason —
-- "a user could otherwise call it" (20261003091500).
revoke execute on function public.purge_rate_counters(integer)   from public, anon, authenticated;
revoke execute on function public.purge_cell_burns(integer)      from public, anon, authenticated;
revoke execute on function public.purge_devices(integer)         from public, anon, authenticated;
revoke execute on function public.purge_integrity_flags(integer) from public, anon, authenticated;
revoke execute on function public.purge_raw_captures(integer)    from public, anon, authenticated;

