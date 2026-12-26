-- ═══════════════════════════════════════════════════════════════════════════
--  DEVICES HAS NO WRITER — TAKE THE CLIENT WRITE HALF OFF ENTIRELY
--  SCRUM-273 · P2 · devices-write residual (Sprint 5)
--
--  RECONCILED 2026-12-26 (re-run): rebased onto origin/main @ 5db5537 and the
--  migration timestamp moved 20261226120000 → 20261226180000. The original
--  120000 slot was overtaken by four migrations already applied on hosted
--  (130000 consent_enforcement · 150000 revoke_client_truncate · 160000
--  notice_version_n3 · 170000 consent_tripwire_merge) and collided with
--  SCRUM-270's abandoned 20261226120000_ai_abuse_tripwire (superseded by
--  170000). 180000 is the first free slot after main's applied head. The SQL
--  below is unchanged — only the version number moved.
--
-- ── THE FACT THIS ACTS ON ──────────────────────────────────────────────────
-- `public.devices` (ADR-004 anonymous-device identity) shipped with three client
-- policies — select / insert / update own. Nothing has ever written to it:
--   · no `insert into public.devices` in any migration, edge function or seed;
--   · no client write in `src/` (every `devices` hit there is a comment);
--   · the table is EMPTY (count(*) = 0) on the local stack.
-- So the insert/update policies were pure attack surface. They let any
-- authenticated client forge a device row and push its own `last_seen_at` into
-- the future to dodge `purge_devices()` — the exact abuse the SCRUM-265 note in
-- 20261129130500_retention_purges.sql warns about. With no writer, only the READ
-- path is worth keeping.
--
-- ── WHAT THIS MIGRATION DOES ────────────────────────────────────────────────
--   1. drops `devices_insert_own` + `devices_update_own`            (AC1)
--   2. revokes INSERT, UPDATE, DELETE, TRUNCATE
--      from public, anon, authenticated                             (AC1 + ⚠️ below)
--   3. leaves `devices_select_own` and the SELECT grant untouched   (AC4)
--
-- ⚠️ WHY DELETE + TRUNCATE WHEN AC1 ONLY NAMES INSERT/UPDATE — the ticket's
-- acceptance is "the client CANNOT WRITE directly". A live probe on the local
-- stack showed `authenticated` could still:
--   · TRUNCATE the table — RLS does NOT apply to TRUNCATE; it is a bare
--     privilege check, so the row-level policies never get a say; and
--   · DELETE from it — RLS filtered the rows to 0, but the privilege was there.
-- Leaving either on would leave a client write path open, so they come off with
-- the rest. This is within the ticket's stated goal, not a scope expansion.
--
--  UPDATE (reconciliation): the schema-wide TRUNCATE revocation this probe
--  motivated has since landed on main as 20261226150000_revoke_client_truncate
--  (t_12b38f21) — it revokes TRUNCATE from anon/authenticated on every public
--  table and stops future tables re-inheriting it. The TRUNCATE revoke below is
--  therefore redundant on a current database, but it is kept deliberately:
--  replay-safe no-op, defense-in-depth, and it keeps THIS migration a
--  self-contained permanent gate for `devices` rather than leaning on another
--  migration having run first.
--
-- WHY THIS IS SAFE FOR SERVER WRITERS — every legitimate writer of `devices`
-- (`delete_my_data`, `purge_devices`) is SECURITY DEFINER owned by `postgres`,
-- and `postgres` is the table owner (bypasses RLS, keeps full privileges). A
-- revoke from anon/authenticated/public never touches them. `service_role` is
-- deliberately NOT revoked — a future server-side writer keeps its access.
--
-- WHAT THIS MIGRATION DOES NOT DO — it does not drop the table or
-- `purge_devices()`: the retention schedule still references them and the table
-- is empty; removing dead infrastructure is a separate decision. It does not
-- touch `devices_select_own` (AC4): the client still reads its OWN rows and RLS
-- still scopes that to `user_id = auth.uid()`.
--
-- REPLAY-SAFE: `drop … if exists` + `revoke` are both no-ops when already applied.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1 · the two client write policies come off (AC1) ─────────────────────────
drop policy if exists devices_insert_own on public.devices;
drop policy if exists devices_update_own on public.devices;
-- devices_select_own is deliberately KEPT (AC4) — see header.

-- ── 2 · the client roles lose every write privilege ─────────────────────────
-- INSERT/UPDATE are the AC1 pair. DELETE/TRUNCATE are added because "cannot write
-- directly" requires it — TRUNCATE in particular bypasses RLS entirely (header).
-- `from public` is a no-op today (no PUBLIC grant in relacl) but guards against a
-- future default-privileges change; same shape as the consent_records revoke in
-- 20261129140000_consent_records_server_written.sql.
revoke insert, update, delete, truncate on public.devices
  from public, anon, authenticated;

comment on table public.devices is
  'Anonymous device identity (ADR-004). SCRUM-273: NO WRITER. The client write '
  'policies (devices_insert_own / devices_update_own) are dropped and INSERT / '
  'UPDATE / DELETE / TRUNCATE are revoked from public, anon, authenticated. The '
  'only writers are SECURITY DEFINER routines owned by postgres (delete_my_data, '
  'purge_devices). Clients keep SELECT on their OWN rows (devices_select_own).';