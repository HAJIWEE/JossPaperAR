-- ═══════════════════════════════════════════════════════════════════════════
--  default_privileges.sql — schema-wide default-privilege revokes
--
--  Precondition: migrations 20261226150000_revoke_client_truncate.sql and
--  20261227221910_revoke_consent_update_delete.sql applied.
--
--  The row asserted is pg_default_acl for (role postgres, schema public,
--  object type r = tables) — the ACL that every future postgres-created table
--  in schema public inherits.
--
--  WHAT THIS SUITE ASSERTS:
--    · D1  · the (postgres, public, tables) default-ACL row exists.
--    · D2–D4 · anon holds NO UPDATE, NO DELETE and NO TRUNCATE.
--    · D5–D7 · authenticated holds NO UPDATE, NO DELETE and NO TRUNCATE.
--    · D8–D10 · PUBLIC (grantee 0) holds NO TRUNCATE, NO UPDATE and NO DELETE.
--    · D11–D12 · anon and authenticated KEEP SELECT and INSERT (the
--      default-grant baseline survives — the revokes are not over-broad).
--    · D13 · service_role KEEPS TRUNCATE (server-side purge paths).
--
--  SCOPE LIMIT: both revokes are `for role postgres` only. Tables created by
--  `supabase_admin` in schema public still inherit `arwdDxtm` for
--  anon/authenticated (pg_default_acl row `supabase_admin | public | r`) —
--  that row belongs to the platform role and is NOT asserted here.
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

-- true when the (postgres, public, tables) default ACL grants p_priv to p_grantee
create or replace function pg_temp.default_priv_held(p_grantee oid, p_priv text)
returns boolean language sql stable as $$
  select exists (
    select 1
      from pg_default_acl d
      cross join lateral aclexplode(d.defaclacl) x
     where d.defaclrole = 'postgres'::regrole
       and d.defaclnamespace = 'public'::regnamespace
       and d.defaclobjtype = 'r'
       and x.grantee = p_grantee
       and x.privilege_type = p_priv
  );
$$;

-- D1 · the default-ACL row exists (assertions below must not pass vacuously)
do $d1$
declare v_n int;
begin
  select count(*) into v_n
    from pg_default_acl d
   where d.defaclrole = 'postgres'::regrole
     and d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype = 'r';
  perform pg_temp.assert_true(v_n = 1,
    'D1 the (postgres, public, tables) default-ACL row exists (got '||v_n||')');
end
$d1$;

-- D2–D4 · anon holds no UPDATE / DELETE / TRUNCATE by default
do $d2$
begin
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held('anon'::regrole, 'UPDATE'),
    'D2 anon holds NO UPDATE by default');
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held('anon'::regrole, 'DELETE'),
    'D3 anon holds NO DELETE by default');
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held('anon'::regrole, 'TRUNCATE'),
    'D4 anon holds NO TRUNCATE by default');
end
$d2$;

-- D5–D7 · authenticated holds no UPDATE / DELETE / TRUNCATE by default
do $d5$
begin
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held('authenticated'::regrole, 'UPDATE'),
    'D5 authenticated holds NO UPDATE by default');
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held('authenticated'::regrole, 'DELETE'),
    'D6 authenticated holds NO DELETE by default');
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held('authenticated'::regrole, 'TRUNCATE'),
    'D7 authenticated holds NO TRUNCATE by default');
end
$d5$;

-- D8–D10 · PUBLIC (grantee 0) holds no TRUNCATE / UPDATE / DELETE by default
do $d8$
begin
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held(0, 'TRUNCATE'),
    'D8 PUBLIC holds NO TRUNCATE by default');
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held(0, 'UPDATE'),
    'D9 PUBLIC holds NO UPDATE by default');
  perform pg_temp.assert_true(
    not pg_temp.default_priv_held(0, 'DELETE'),
    'D10 PUBLIC holds NO DELETE by default');
end
$d8$;

-- D11–D12 · anon and authenticated KEEP SELECT and INSERT by default
do $d11$
begin
  perform pg_temp.assert_true(
    pg_temp.default_priv_held('anon'::regrole, 'SELECT')
      and pg_temp.default_priv_held('anon'::regrole, 'INSERT'),
    'D11 anon KEEPS SELECT and INSERT by default');
  perform pg_temp.assert_true(
    pg_temp.default_priv_held('authenticated'::regrole, 'SELECT')
      and pg_temp.default_priv_held('authenticated'::regrole, 'INSERT'),
    'D12 authenticated KEEPS SELECT and INSERT by default');
end
$d11$;

-- D13 · service_role KEEPS TRUNCATE by default (server-side purge paths)
do $d13$
begin
  perform pg_temp.assert_true(
    pg_temp.default_priv_held('service_role'::regrole, 'TRUNCATE'),
    'D13 service_role KEEPS TRUNCATE by default');
end
$d13$;

\echo '────────────────────────────────────────────────────────────'
\echo 'all default-privileges checks passed'
