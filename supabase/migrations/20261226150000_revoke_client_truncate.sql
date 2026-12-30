-- ═══════════════════════════════════════════════════════════════════════════
--  SCHEMA-WIDE TRUNCATE REVOCATION — t_12b38f21 · review 2026-12-26
--
--  THE FACT (hosted audit, read-only, 2026-12-26): 28 tables × 2 roles — 56
--  grants — give `anon` and `authenticated` TRUNCATE on effectively the whole
--  public schema (balances, burns, ledger_events, consent_records, profiles,
--  clans, captures, …). It is Supabase default-privileges behaviour: every
--  table created by a migration inherits the grant.
--
--  WHY IT MATTERS: RLS does NOT gate TRUNCATE — it is a table-level operation,
--  so the row-level policies that protect every SELECT/INSERT/UPDATE/DELETE
--  path do nothing here. PostgREST does not expose TRUNCATE as a REST verb, so
--  this is not a one-call wipe via the normal client path; it is a
--  least-privilege deviation whose risk materialises through any SQL-injection
--  surface, any SECURITY DEFINER function that truncates, or any future change
--  that exposes raw SQL. Least privilege says revoke it; there is no client
--  feature that needs TRUNCATE.
--
--  SCOPE:
--    1. revoke TRUNCATE on all EXISTING tables from anon/authenticated;
--    2. alter default privileges so tables created by FUTURE migrations do not
--       re-inherit the grant (tables are postgres-owned; migrations run as
--       postgres — verified via pg_class.relowner on hosted).
--  AUDITED-CLEAN, deliberately not touched: PUBLIC holds no TRUNCATE grants
--  (the audit filtered for it and found none); `service_role` and `postgres`
--  keep TRUNCATE (server-side paths: retention purges etc.).
--
--  REPLAY-SAFE: both statements are idempotent (revoke of an absent grant is
--  a no-op; default-privileges re-issue is stable).
--
--  ⚠️ Ordering note: this lands BEFORE the SCRUM-270 tripwire migration
--  (`20261226170000_consent_tripwire_merge.sql`) reaches hosted, so ai_abuse_buckets is created
--  with the default-privileges revoke already in force — the new table never inherits the grant.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1 · existing tables
revoke truncate on all tables in schema public from anon, authenticated;

-- 2 · future tables (postgres is the migration role; tables are postgres-owned)
alter default privileges for role postgres in schema public
  revoke truncate on tables from anon, authenticated;
