-- ═══════════════════════════════════════════════════════════════════════════
--  CONSENT_RECORDS GRANTS — UPDATE/DELETE REVOKED FROM CLIENT ROLES
--  SCRUM-281 · finding t_df4bc6e1 · migration 20261227221910
--
--  ASSERTIONS:
--    C1 · `public.consent_records` exists and is postgres-owned
--    C2 · `consent_select_own` SELECT policy survives
--    C3 · public, anon and authenticated hold NO UPDATE/DELETE privilege
--    C4 · SELECT is KEPT for anon and authenticated (read path intact)
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function pg_temp.assert_true(p_ok boolean, p_name text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception '✗ FAIL: %', p_name;
  end if;
  raise notice '  ✓ %', p_name;
end;
$$;

-- C1 · table exists and is postgres-owned
do $c1$
declare v_owner name;
begin
  select relowner::regrole into v_owner
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'consent_records';

  perform pg_temp.assert_true(v_owner = 'postgres', 'C1 consent_records is postgres-owned');
end
$c1$;

-- C2 · consent_select_own SELECT policy survives
do $c2$
declare v_n int;
begin
  select count(*) into v_n from pg_policies
   where schemaname = 'public' and tablename = 'consent_records'
     and policyname = 'consent_select_own' and cmd = 'SELECT';

  perform pg_temp.assert_true(v_n = 1, 'C2 consent_select_own is KEPT (AC4)');
end
$c2$;

-- C3 · public, anon and authenticated hold NO UPDATE/DELETE privilege
do $c3$
begin
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated','public.consent_records','UPDATE'),
    'C3 authenticated has NO UPDATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated','public.consent_records','DELETE'),
    'C3 authenticated has NO DELETE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('anon','public.consent_records','UPDATE'),
    'C3 anon has NO UPDATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('anon','public.consent_records','DELETE'),
    'C3 anon has NO DELETE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('public','public.consent_records','UPDATE'),
    'C3 PUBLIC has NO UPDATE privilege');
  perform pg_temp.assert_true(
    not has_table_privilege('public','public.consent_records','DELETE'),
    'C3 PUBLIC has NO DELETE privilege');
end
$c3$;

-- C4 · SELECT is KEPT for anon and authenticated (read path intact)
do $c4$
begin
  perform pg_temp.assert_true(
    has_table_privilege('authenticated','public.consent_records','SELECT'),
    'C4 authenticated KEEPS the SELECT privilege (read path intact)');
  perform pg_temp.assert_true(
    has_table_privilege('anon','public.consent_records','SELECT'),
    'C4 anon KEEPS the SELECT privilege (read path intact)');
end
$c4$;

\echo '────────────────────────────────────────────────────────────'
\echo 'all consent_records grants checks passed'
