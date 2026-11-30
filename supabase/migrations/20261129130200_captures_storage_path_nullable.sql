-- ═══════════════════════════════════════════════════════════════════════════
--  `captures.storage_path` BECOMES NULLABLE — the 7-day purge requires it
--  SCRUM-250 · review 2026-11-29
--
-- ── WHY THIS IS ITS OWN MIGRATION ──────────────────────────────────────────
-- doc 13 §2 defines the raw-photo purge as *"nulls `storage_path`, deletes
-- object"*. ⚠️ That was **impossible as the schema stood**: the column was
-- `text not null`, so `purge_raw_captures()` failed with
--
--     null value in column "storage_path" of relation "captures" violates
--     not-null constraint
--
-- — caught by `retention_purges.sql` R5 on the first run, not by reading. A plan
-- can be written down for months and still not survive contact with the DDL.
--
-- ── WHY NULL, RATHER THAN DELETING THE CAPTURE ROW ─────────────────────────
-- The capture row must SURVIVE: `cartoonize_jobs.capture_id` and `burns.capture_id`
-- reference it, and the ledger/burn history is append-only. Deleting the row would
-- either cascade away an audit trail or fail outright. Clearing the POINTER is the
-- operation the retention rule actually describes — the row stays as history, the
-- photo stops existing.
--
-- ── WHAT A NULL PATH MEANS, AND WHO MUST EXPECT IT ─────────────────────────
-- `storage_path is null` = **this capture's raw photo has been purged**. Two
-- consequences, both already safe:
--   · `cartoonize-orchestrator` signs `capture.storage_path`; a null path makes
--     `createSignedUrl` fail, which the function already answers as
--     `capture_unavailable` (500). It can only be reached for a TERMINAL capture,
--     because `request_cartoonize` will not open a new job on one.
--   · nothing else reads the column.
--
-- ⚠️ It cannot be empty-string instead of NULL: `''` would be a path that looks
-- present and fails later, which is the "a stub is worse than an absence" trap this
-- project has already paid for once (AGENTS.md, the `.env` stub).
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.captures alter column storage_path drop not null;

comment on column public.captures.storage_path is
  'Object key in the private `captures` bucket — `{user_id}/{capture_id}.jpg`. '
  '⚠️ NULL means the raw photo was PURGED 7 days after the job reached a terminal '
  'state (SCRUM-250): the row survives as history and the pointer is gone. Never write '
  'empty-string for this — see 20261129130200.';
