-- ═══════════════════════════════════════════════════════════════════════════
--  THE STORAGE PURGE QUEUE — because SQL cannot delete a stored object
--  SCRUM-250 · review 2026-11-29
--
-- ── WHY A QUEUE EXISTS AT ALL ──────────────────────────────────────────────
-- doc 13 §2 promises the raw photo is purged **7 days after the job reaches a
-- terminal state**. The DATABASE half of that is trivial; the BYTES are not.
--
-- ⚠️ MEASURED on the local stack (2026-11-29): the `storage` schema exposes **no
-- delete function** — it lists `protect_delete`, `search`, `foldername`,
-- `get_size_by_bucket`, … and nothing that removes an object. Deleting the ROW
-- from `storage.objects` would drop the METADATA and leave the file in the bucket:
-- the purge would look done and the photo would still be there, which is worse
-- than not doing it.
--
-- So the path is written HERE, before it is cleared from `captures`, and drained by
-- something that holds the service key (an Edge Function — the same shape as
-- `delete_my_data`'s `storage_prefixes`, which is already an admitted gap).
--
-- ⚠️ A ROW HERE IS A PROMISE NOT YET KEPT. This is outstanding work, not an audit
-- log. `supabase/tests/retention_purges.sql` asserts the enqueue happens; the DRAIN
-- is still to be built, and until it is, the honest state of the oldest raw photos
-- is *"listed and reachable"*, not *"deleted"*.
--
-- RLS: enabled with NO policy → deny-all for anon/authenticated, service-role only.
-- The same posture as `app_config`, `rate_counters` and `integrity_flags`.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.storage_purge_queue (
  id          bigserial primary key,
  bucket      text        not null,
  object_path text        not null,
  queued_at   timestamptz not null default now(),
  -- A path enqueued twice is one job, not two: the purge runs nightly and a retry
  -- must not multiply the queue.
  unique (bucket, object_path)
);

alter table public.storage_purge_queue enable row level security;

-- Oldest first is how the drain reads it.
create index if not exists storage_purge_queue_queued_idx
  on public.storage_purge_queue (queued_at);

comment on table public.storage_purge_queue is
  'Object paths whose metadata has been purged and whose BYTES still need deleting. '
  'SQL cannot delete a stored object (the storage schema has no delete function), so '
  'purge_raw_captures() enqueues the path before clearing captures.storage_path. '
  'Service-role only. SCRUM-250.';
