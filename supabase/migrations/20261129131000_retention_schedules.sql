-- ═══════════════════════════════════════════════════════════════════════════
--  THE RETENTION SCHEDULES — five nightly jobs, one per window
--  SCRUM-250 · review 2026-11-29
--
-- ⚠️ FIVE NAMED JOBS, NOT ONE COMBINED JOB. A single `do everything` job reports
-- "failed" without saying which window broke, and one slow purge delays the other
-- four. Named jobs are also idempotent: `cron.schedule(name, …)` UPSERTS by name, so
-- re-applying this migration updates the schedule instead of creating a duplicate —
-- the same property `weekly-roll` and `stale-cartoonize-sweep` rely on.
--
-- Staggered 5 minutes apart inside one nightly hour, so the purges never contend for
-- the same locks and the log reads in a fixed order.
--
-- ⚠️ TIMES ARE UTC (pg_cron runs on the database clock). That is correct here: these
-- windows are durations — "90 days old", "7 days after the job finished" — not a
-- user's local calendar day, so a Singapore-midnight boundary would be meaningless.
-- (Contrast the streak and quota, which DO key off the user's local day — SCRUM-113.)
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pg_cron;

select cron.schedule(
  'purge-rate-counters',
  '15 3 * * *',
  $$select public.purge_rate_counters()$$
);

select cron.schedule(
  'purge-cell-burns',
  '20 3 * * *',
  $$select public.purge_cell_burns()$$
);

select cron.schedule(
  'purge-devices',
  '25 3 * * *',
  $$select public.purge_devices()$$
);

select cron.schedule(
  'purge-integrity-flags',
  '30 3 * * *',
  $$select public.purge_integrity_flags()$$
);

select cron.schedule(
  'purge-raw-captures',
  '35 3 * * *',
  $$select public.purge_raw_captures()$$
);

comment on extension pg_cron is
  'Seven jobs: the league roll (SCRUM-11), the stale-job sweep (SCRUM-126), and the '
  'five retention purges promised by doc 13 §2 (SCRUM-250) — rate_counters 24 h · '
  'cell_burns 90 d · devices 90 d · integrity_flags 12 m · raw captures 7 d.';
