-- ═══════════════════════════════════════════════════════════════════════════
--  CAPTURES — a client can only register its OWN storage path, and the drain
--  only enqueues a row's own object
--  SCRUM-300 follow-up · finding t_74de0b12 · 2026-12-29
--
-- ── THE DEFECT ──────────────────────────────────────────────────────────────
-- `captures_insert_own` (20261129120000_captures_status_server_owned.sql)
-- checked `user_id = auth.uid()`, `status = 'pending'` and `moderation is null`
-- — but NOT `storage_path`. That column is client-supplied free text, and
-- nothing on the INSERT path compared it to the row's own uid/id. So an
-- `authenticated` client could insert a row whose `storage_path` names ANOTHER
-- user's raw capture (`<victim-uid>/<victim-capture-id>.jpg`), measured allowed
-- on the local stack as finding t_74de0b12:
--
--   insert into public.captures (id, user_id, storage_path, status)
--   values (gen_random_uuid(),
--           'cafe0300-0000-4000-8000-0000000000bb',
--           'cafe0300-0000-4000-8000-0000000000aa/cafe0300-…-c1.jpg',
--           'pending');                         -- INSERT 0 1 → ALLOWED
--
-- `purge_raw_captures()` (re-declared below) then enqueues `c.storage_path`
-- verbatim into `public.storage_purge_queue` once the row is ≥ 7 days old, and
-- the 03:50 UTC `purge-storage` drain deletes every queued path with the
-- service-role client — no ownership check, by design (the queue is the
-- server's own promise). Result: **cross-user data destruction**, requiring a
-- modified client. No confidentiality exposure; the bucket is `captures` only.
--
-- ── THE FIX — BOTH LAYERS ───────────────────────────────────────────────────
-- 1. RLS PIN (primary). `captures_insert_own` gains
--      storage_path = auth.uid()::text || '/' || id::text || '.jpg'
--    which is EXACTLY the single path the app derives —
--    `captureStoragePath(userId, captureId)` in `src/lib/storage-path.ts`
--    (`registerCapture()`, `src/lib/ritual.ts`), used for the row AND the
--    Storage upload. A modified client can therefore no longer name any object
--    other than `<own uid>/<own capture id>.jpg`. A NULL `storage_path` is now
--    refused for `authenticated` — no legitimate client sends one
--    (`registerCapture` always derives it); the server/owner paths (artifact,
--    operator backfill) bypass RLS.
-- 2. DRAIN-SIDE GUARD (defence in depth, legacy/out-of-band rows). The
--    `purge_raw_captures()` enqueue SELECT adds ONE predicate:
--      and split_part(c.storage_path, '/', 1) = c.user_id::text
--    so a row whose stored path's first segment is not its OWN `user_id` is
--    never enqueued. The row still gets its own `storage_path` nulled (its own
--    column, harmless) — but no foreign object is queued for deletion.
--
-- ── WHEN ────────────────────────────────────────────────────────────────────
-- Pre-existing since 20261129120000; found during the PR #157 sign-off gate
-- (t_decec9ce) and triaged as card `t_74de0b12` → `t_9b41ff48`. Landed after
-- 20261229120000_retention_pending_capture_bound.sql; its body is copied
-- VERBATIM from that file (which is applied and permanent) with the one
-- enqueue predicate added.
-- ═══════════════════════════════════════════════════════════════════════════

drop policy if exists captures_insert_own on public.captures;

create policy captures_insert_own on public.captures
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and moderation is null
    and storage_path = auth.uid()::text || '/' || id::text || '.jpg'
  );

comment on policy captures_insert_own on public.captures is
  'A client owns the row but NOT its status or its object key: INSERT must be status = pending, moderation IS NULL, and storage_path = <auth.uid()>/<capture id>.jpg — the only key the app ever derives (captureStoragePath) — so a forged ''styled'' capture cannot reach submit_burn and a row cannot point at another user''s raw capture for the retention drain to delete (SCRUM-264, finding t_74de0b12). Only the orchestrator (service role) promotes status. No client UPDATE path exists.';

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
     and split_part(c.storage_path, '/', 1) = c.user_id::text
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
  'captures cleared. A path whose first segment is not the row''s own user_id is never '
  'enqueued (finding t_74de0b12). SCRUM-250, SCRUM-300.';
