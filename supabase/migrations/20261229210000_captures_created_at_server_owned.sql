-- ═══════════════════════════════════════════════════════════════════════════
--  captures.created_at — SERVER-OWNED (column-level INSERT grants)
--  SCRUM-300 follow-up · 2026-12-29 · security finding t_dc5e616e (P3)
--
-- ── THE RESIDUAL ─────────────────────────────────────────────────────────────
-- `purge_raw_captures()` (20261229120000_retention_pending_capture_bound.sql)
-- bounds an abandoned `pending` capture on `c.created_at < now() - interval '7
-- days'`. `created_at` was client-writable: `authenticated` held table-wide
-- INSERT on `public.captures`, and the INSERT policy `captures_insert_own`
-- (20261129120000_captures_status_server_owned.sql) checks only
-- `user_id = auth.uid() AND status = 'pending' AND moderation IS NULL` — no
-- timestamp guard. A modified client could INSERT its own pending capture with
-- `created_at = now() + interval '10 years'`: `purge_raw_captures()` then
-- selected 0 rows and the raw photo was kept past the published 7-day bound
-- (`public/privacy.html` §3; PDPA s.25 / GDPR Art. 5(1)(e)).
--
-- Self-scoped: only the caller's own capture and its own retention promise are
-- affected — no cross-user personal data, no confidentiality exposure, no
-- privilege gain. Same family as the documented client-writable
-- `devices.last_seen_at` note in 20261129130500_retention_purges.sql.
--
-- ── THE RULE ────────────────────────────────────────────────────────────────
-- `authenticated` keeps INSERT on exactly the four columns the client writes —
-- `id`, `user_id`, `storage_path`, `status` (src/lib/ritual.ts registerCapture
-- sends exactly these). `created_at` and `moderation` are no longer
-- client-insertable:
--   · `created_at` falls back to its column default now() — the SERVER clock,
--     so the pending-capture retention window anchors on server time;
--   · `moderation` stays NULL (captures_insert_own also pins it).
-- No BEFORE INSERT trigger rewrites the column: the table owner (test fixtures
-- in retention_purges.sql, operator backfills) still inserts historical
-- `created_at` values, and a trigger would silently rewrite them.
--
-- ── WHY REVOKE-THEN-GRANT-COLUMNS ───────────────────────────────────────────
-- A column-level REVOKE has no effect while a table-level INSERT grant stands
-- (`has_column_privilege` keeps reporting true), so the table-wide INSERT is
-- revoked from public, anon and authenticated first, then the four
-- client-writable columns are granted back to authenticated only.
--
-- Replay-safe: REVOKE and GRANT are idempotent; the column comments are single
-- literals. SELECT is untouched (captures_select_own still scopes the read).
-- ═══════════════════════════════════════════════════════════════════════════

revoke insert on public.captures from public, anon, authenticated;

grant insert (id, user_id, storage_path, status)
  on public.captures to authenticated;

comment on column public.captures.created_at is
  'Server-owned capture upload time (column default now()), not in the client''s '
  'INSERT column grant. The pending-capture retention window in purge_raw_captures() '
  'anchors on this column (SCRUM-300).';

comment on column public.captures.moderation is
  'Server-owned moderation verdict, not in the client''s INSERT column grant; '
  'captures_insert_own also requires it to be NULL on insert (SCRUM-264).';
