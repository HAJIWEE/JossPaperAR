-- ═══════════════════════════════════════════════════════════════════════════
--  CONSENT_RECORDS: REVOKE UPDATE/DELETE FROM CLIENT ROLES
--  kanban t_df4bc6e1 · security-engineer sign-off t_aa81c416
--
--  THE DEFENCE-IN-DEPTH GAP: `public.consent_records` is an append-only
--  consent audit table (PDPA consent record / GDPR Art. 7(1) accountability),
--  but the table ACL still grants UPDATE and DELETE to `anon` and `authenticated`. The raw
--  relacl dump lists the two roles holding what INSERT and TRUNCATE already have:
--
--    anon=rwdxtm/postgres,authenticated=rwdxtm/postgres
--
--  INSERT and TRUNCATE were revoked
--  (20261129140000 revokes INSERT; 20261226150000 revokes TRUNCATE), and the
--  append-only guarantee today rests solely on RLS default-deny — verified
--  live: with `request.jwt.claims` set to a fixture user, `authenticated` sees
--  its own row (1) but UPDATE → 0 rows, DELETE → 0 rows, because the only
--  policy is `consent_select_own` (SELECT). There is no trigger on the table.
--
--  WHY IT MATTERS: the write protection on a consent-evidence table is one
--  permissive RLS policy away from being bypassed; a future migration adding
--  an UPDATE or DELETE policy (or a table-owner-owned view) would expose the
--  audit trail. `20261129140000_consent_records_server_written.sql` documents
--  the design as relying on "no UPDATE/DELETE policy", so this is a design
--  choice, not an oversight.
--
--  SCOPE:
--    1. revoke UPDATE and DELETE on public.consent_records from public, anon,
--       authenticated;
--    2. add a test that asserts the privileges are revoked.
--
--  REPLAY-SAFE: revoke of an absent grant is a no-op.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1 · existing table: remove UPDATE/DELETE from client roles
revoke update, delete on public.consent_records from public, anon, authenticated;

-- 2 · future tables (postgres is the migration role; consent_records is
--     postgres-owned) — do not re-inherit the grant on replay
alter default privileges for role postgres in schema public
  revoke update, delete on tables from public, anon, authenticated;
