-- ═══════════════════════════════════════════════════════════════════════════
--  THE DRAIN GETS A SCHEDULER — pg_cron → pg_net → purge-storage
--  SCRUM-267 · review 2026-11-29
--
-- ── THE PROMISE HAS THREE HALVES, AND ONLY TWO WERE BUILT ──────────────────
-- doc 13 §2: the raw photo is deleted 7 days after its job reaches a terminal state.
--
--   ① the DATABASE half — `purge_raw_captures()` (20261129130500) moves the object
--     path into `storage_purge_queue` and clears `captures.storage_path`;
--   ② the SCHEDULE for it — `purge-raw-captures`, 03:35 UTC (20261129131000);
--   ③ the BYTES — `purge-storage`, the only caller that can erase a stored object.
--
-- ③ existed but **nothing ever invoked it**: the queue filled nightly and no one
-- drained it. A queue that is written and never read is a list of promises, not a
-- purge — and the photo it names is still in the bucket. This migration adds the
-- missing trigger.
--
-- ── WHY pg_net AND NOT A PLAIN DB FUNCTION ─────────────────────────────────
-- The erasure is an HTTPS call to an Edge Function (the `storage` schema has no
-- delete function — measured, 20261129130000). pg_cron can only run SQL, so the
-- call is made by pg_net. Both extensions are trusted on this project: pg_cron
-- since 20261011140000.
--
-- ── WHY THE CREDENTIALS LIVE IN VAULT, NOT HERE ────────────────────────────
-- ⚠️ THIS FILE IS COMMITTED — never write a key here. A key written here would sit in git
-- history forever, and rotating it would mean rewriting history instead of rotating a key.
-- Read both values from Vault at call time (below).
--
-- The job therefore reads TWO vault rows AT CALL TIME:
--
--     select vault.create_secret('https://<ref>.supabase.co/functions/v1/purge-storage',
--                               'purge_storage_url');
--     select vault.create_secret('<the secret key>', 'purge_storage_key');
--
-- Those are run ONCE, out of band, per environment — deliberately not in a
-- migration, because the values differ between local and hosted and neither
-- belongs in the repository. ⚠️ Unset, the job RAISES A WARNING every night rather
-- than passing quietly; `cron.job_run_details.return_message` is where it shows.
--
-- Deleting the vault row DISABLES the drain without touching the schedule — a kill
-- switch that is a DELETE, not a deploy.
--
-- ⚠️ TIMES ARE UTC (pg_cron runs on the database clock). 03:50 is deliberately
-- AFTER `purge-raw-captures` at 03:35, so the drain sees the night's new work
-- rather than waking it up a day late.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pg_net;

select cron.schedule(
  'purge-storage-drain',
  '50 3 * * *',
  $job$
  do $drain$
  declare
    v_url text := (select decrypted_secret from vault.decrypted_secrets
                    where name = 'purge_storage_url');
    v_key text := (select decrypted_secret from vault.decrypted_secrets
                    where name = 'purge_storage_key');
  begin
    -- ⚠️ LOUD, NOT SILENT. An unconfigured drain must not look like a working one:
    -- a warning lands in `cron.job_run_details`, which is read when a purge is
    -- questioned. Silence here would mean the photo outlives its promise with
    -- every dashboard green.
    if v_url is null then
      raise warning 'purge-storage drain is DISABLED: vault secret purge_storage_url is missing';
      return;
    end if;

    perform net.http_post(
      url     := v_url,
      headers := jsonb_build_object(
                   'Content-Type',  'application/json',
                   -- An unset key sends an empty bearer, which the function
                   -- refuses by design (`acceptsSecretKey(null) === false`) and
                   -- records in `net._http_response` as a 403 — visible, not silent.
                   'Authorization', 'Bearer ' || coalesce(v_key, '')
                 ),
      body    := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  end
  $drain$;
  $job$
);

comment on extension pg_cron is
  'Eight jobs: the league roll (SCRUM-11), the stale-job sweep (SCRUM-126), the five '
  'retention purges promised by doc 13 §2 (SCRUM-250) — rate_counters 24 h · cell_burns '
  '90 d · devices 90 d · integrity_flags 12 m · raw captures 7 d — and the storage drain '
  '(SCRUM-267) that erases the bytes those purges can only queue.';
