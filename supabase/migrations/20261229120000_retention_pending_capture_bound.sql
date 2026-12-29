-- ═══════════════════════════════════════════════════════════════════════════
--  RETENTION — an abandoned `pending` capture gets a 7-day upper bound
--  SCRUM-300 · Sprint 6 · 2026-12-29
--
-- ── THE RESIDUAL THIS CLOSES ────────────────────────────────────────────────
-- `purge_raw_captures()` (20261129130500_retention_purges.sql) selected only
-- captures whose status was terminal (`styled` / `rejected`) — deliberately,
-- because a failed generation leaves the capture `pending` so the offering can
-- be retried. Nothing bounded how long a capture could stay `pending`: a capture
-- whose generation failed (`cartoonize_jobs.status = 'failed'`), or one that
-- never had a job created, kept its `storage_path` and its stored bytes for
-- ever. `20261024160000_stale_job_sweep.sql` only touches the stale-job path
-- (`running` → `styled` when the styled object already exists), so it closes
-- none of that gap. The published policy promises bounded retention
-- (`public/privacy.html` §3, doc 13 §2); this migration makes the promise true
-- for the never-ready photo too.
--
-- ── THE RULE ────────────────────────────────────────────────────────────────
-- A `pending` capture is eligible when BOTH hold:
--   · its `created_at` is older than the 7-day window; and
--   · it has NO LIVE JOB.
--
-- A live job is one that can still make progress:
--   · status `queued` AND created within the 7-day window — the stop-rule parks
--     a job `queued` and `request_cartoonize` falls through for a queued row, so
--     the retry path is still open while the request is fresh (one job per
--     capture, doc 07 §4.2). ⚠️ NOT at any age: nothing advances a `queued` row
--     server-side — `cartoonize-orchestrator` runs only when the client calls it
--     — so an exhausted-budget park nobody returned to (or a client that died
--     between request and orchestrator) would otherwise hold the bytes for ever,
--     which is exactly the unbounded pending window SCRUM-300 closes. A `queued`
--     row older than the 7-day window is an abandoned request and NOT live;
--   · status `running` and created within `public.stale_job_grace()` (15 minutes,
--     SCRUM-126) — an in-flight generation.
-- A terminal job (`styled`, `rejected`, `failed`), a stale `running` row (older
-- than the grace) and a `queued` row older than the 7-day window are NOT live.
-- So a fresh `pending` capture is never eligible, and neither is an aged one that
-- still has a fresh queued or an in-flight job.
--
-- ── SHAPE ───────────────────────────────────────────────────────────────────
-- The eligible set is the union of the existing terminal predicate and the new
-- pending predicate in ONE SELECT, so `p_limit` still bounds the whole run and
-- the oldest rows go first. The two writes are unchanged and deliberately in
-- this order (in one transaction):
--   1. ENQUEUE the path into `storage_purge_queue` (the only record that
--      survives the clear);
--   2. THEN null `captures.storage_path`.
-- Done the other way round the path is gone and the bytes can never be found —
-- the purge would report success and erase nothing.
--
-- ── WINDOW ANCHORS ──────────────────────────────────────────────────────────
-- The terminal branch keeps its 7-day clock anchored on the terminal job's
-- `updated_at` (falling back to the capture's `created_at` when no terminal job
-- row is found). The pending branch anchors on `captures.created_at` — the
-- upload time is the only timestamp an abandoned capture has, and it is the
-- anchor the photo's age is measured from. The queued-liveness grace uses the
-- same 7-day window, anchored on the queued job's `created_at` (the request
-- time; a `queued` row is never updated in place).
--
-- ── PRIVILEGES ──────────────────────────────────────────────────────────────
-- `create or replace` keeps the function's existing ACL; the revoke below is
-- repeated so this file is self-contained (only pg_cron / an operator calls it).
-- ═══════════════════════════════════════════════════════════════════════════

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
         and (
               (
                 c.status in ('styled', 'rejected')
                 and coalesce(
                       (select max(j.updated_at)
                          from public.cartoonize_jobs j
                         where j.capture_id = c.id
                           and j.status in ('styled', 'rejected')),
                       c.created_at
                     ) < now() - interval '7 days'
               )
               or (
                 c.status = 'pending'
                 and c.created_at < now() - interval '7 days'
                 and not exists (
                       select 1
                         from public.cartoonize_jobs j
                        where j.capture_id = c.id
                          and (
                                (
                                  j.status = 'queued'
                                  and j.created_at >= now() - interval '7 days'
                                )
                                or (
                                  j.status = 'running'
                                  and j.created_at >= now() - public.stale_job_grace()
                                )
                              )
                     )
               )
             )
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

revoke execute on function public.purge_raw_captures(integer) from public, anon, authenticated;

comment on function public.purge_raw_captures(integer) is
  'Retention purge of raw capture photos: selects captures with a storage_path whose '
  '7-day window has passed — terminal captures (styled/rejected) 7 days after the '
  'terminal job, and pending captures 7 days after upload when no live job (queued '
  'within the last 7 days, or running within stale_job_grace()) remains; enqueues each path into '
  'storage_purge_queue before clearing captures.storage_path; returns the number of '
  'captures cleared. SCRUM-250, SCRUM-300.';
