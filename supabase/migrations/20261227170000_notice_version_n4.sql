-- Sets app_config.current_notice_version to 'n4-2026-12' (t_scrum271_152).
-- check:lib gate 34b asserts the src/lib/consent.ts NOTICE_VERSION constant
-- equals the newest version-setting migration.

update public.app_config
   set value = '"n4-2026-12"'::jsonb, updated_at = now()
 where key = 'current_notice_version';
