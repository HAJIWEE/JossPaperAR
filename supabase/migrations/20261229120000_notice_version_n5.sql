-- ═══════════════════════════════════════════════════════════════════════════
--  notice version n5 — opt-in crash/ANR telemetry disclosure (SCRUM-298)
--  Ratified 2026-12-29 (SCRUM-304 decision, APPROVE WITH CONDITIONS)
--
--  Bumps app_config.current_notice_version to 'n5-2026-12'. The n5 notice
--  adds Sentry (de.sentry.io, Germany) as an opt-in crash/ANR telemetry
--  processor conditioned on the existing `analytics` consent kind — no new
--  consent kind is introduced. Re-consent is driven by the boot gate
--  (consentNeedsReprompt) comparing the latest consent row per kind against
--  this version.
--
--  check:lib gate 34b asserts src/lib/consent.ts NOTICE_VERSION equals the
--  newest version-setting migration. Never edit this file after it is
--  applied; bump with a new timestamped migration instead.
-- ═══════════════════════════════════════════════════════════════════════════

update public.app_config
   set value = '"n5-2026-12"'::jsonb, updated_at = now()
 where key = 'current_notice_version';
