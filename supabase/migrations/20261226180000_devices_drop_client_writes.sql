-- ═══════════════════════════════════════════════════════════════════════════
--  DEVICES — REMOVE CLIENT WRITE ACCESS (SCRUM-273)
--
--  WHAT THIS MIGRATION DOES:
--    1. drops the devices_insert_own and devices_update_own policies
--    2. revokes INSERT, UPDATE, DELETE and TRUNCATE on public.devices
--       from public, anon and authenticated
--    3. keeps devices_select_own and the SELECT grant
--
--  Replay-safe: both statements are no-ops when already applied.
--  Rationale: follow-up-items.md · next-ai-context.md.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1 · client write policies dropped
drop policy if exists devices_insert_own on public.devices;
drop policy if exists devices_update_own on public.devices;
-- devices_select_own is kept.

-- 2 · client roles lose INSERT / UPDATE / DELETE / TRUNCATE
revoke insert, update, delete, truncate on public.devices
  from public, anon, authenticated;

comment on table public.devices is
  'Anonymous device identity (ADR-004). SCRUM-273: NO WRITER. The client write '
  'policies (devices_insert_own / devices_update_own) are dropped and INSERT / '
  'UPDATE / DELETE / TRUNCATE are revoked from public, anon, authenticated. The '
  'only writers are SECURITY DEFINER routines owned by postgres (delete_my_data, '
  'purge_devices). Clients keep SELECT on their OWN rows (devices_select_own).';
