-- ═══════════════════════════════════════════════════════════════════════════
--  THE DRAIN TOKEN GATE — digest compare, exactness, fail-closed (SCRUM-275)
--
--  Proves the newest `public.purge_storage_token_ok(text)` definition
--  (20261227190000_purge_storage_token_digest.sql):
--    T1 a correct Vault token returns true
--    T2 a same-length wrong token returns false
--    T3 a prefix of the correct token returns false (no prefix matching)
--    T4 an empty string returns false
--    T5 null returns false
--    T6 anon/authenticated cannot execute; service_role can
--    T7 the body compares SHA-256 digests and does not use `p_token = v_expected`
--    T8 with no Vault secret the gate returns false (fail closed)
--
--  Fixtures: one Vault secret named `purge_storage_token`, created at setup and
--  deleted at teardown by its returned id. The setup REFUSES to run if a secret
--  with that name already exists, so it never overwrites a real local credential.
--
--  HOW TO RUN (local only):
--    npx supabase db reset
--    docker run --rm -i --network host postgres:17 \
--      psql "postgresql://postgres:***@127.0.0.1:54322/postgres" \
--      -v ON_ERROR_STOP=1 -q -f - < supabase/tests/purge_storage_token_gate.sql
--
--  hosted: unsafe — writes and deletes in vault.secrets.
-- ═══════════════════════════════════════════════════════════════════════════
-- hosted: unsafe

create or replace function pg_temp.assert_true(p_ok boolean, p_name text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception '✗ FAIL: %', p_name;
  end if;
  raise notice '  ✓ %', p_name;
end;
$$;

create temp table pg_temp.token_fixture (secret_id uuid);

-- ── SETUP ────────────────────────────────────────────────────────────────────
do $setup$
declare
  v_existing integer;
  v_id       uuid;
  c_fixture  constant text :=
    '9f3a6c1d4e8b2a70c5d9f1e3b6a8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2c4';
begin
  select count(*) into v_existing
    from vault.secrets where name = 'purge_storage_token';
  if v_existing > 0 then
    raise exception '✗ fixture collision: a purge_storage_token Vault secret already exists';
  end if;
  v_id := vault.create_secret(c_fixture, 'purge_storage_token', 'SCRUM-275 test fixture');
  insert into pg_temp.token_fixture values (v_id);
end;
$setup$;

-- ── T1–T5 · the gate answers ─────────────────────────────────────────────────
do $assert_gate$
declare
  c_fixture constant text :=
    '9f3a6c1d4e8b2a70c5d9f1e3b6a8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2c4';
begin
  perform pg_temp.assert_true(
    public.purge_storage_token_ok(c_fixture) is true,
    'T1 the exact Vault token passes');

  perform pg_temp.assert_true(
    public.purge_storage_token_ok(
      '9f3a6c1d4e8b2a70c5d9f1e3b6a8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2c5'
    ) is false,
    'T2 a same-length token with one changed character fails');

  perform pg_temp.assert_true(
    public.purge_storage_token_ok(left(c_fixture, 63)) is false,
    'T3 a 63-character prefix of the token fails');

  perform pg_temp.assert_true(
    public.purge_storage_token_ok('') is false,
    'T4 an empty token fails');

  perform pg_temp.assert_true(
    public.purge_storage_token_ok(null) is false,
    'T5 a null token fails');
end;
$assert_gate$;

-- ── T6–T7 · privileges and the comparison in the function body ───────────────
do $assert_definition$
declare
  v_secdef boolean;
  v_body   text;
begin
  perform pg_temp.assert_true(
    has_function_privilege('anon', 'public.purge_storage_token_ok(text)', 'execute') is false,
    'T6a anon cannot execute the token check');
  perform pg_temp.assert_true(
    has_function_privilege('authenticated', 'public.purge_storage_token_ok(text)', 'execute') is false,
    'T6b authenticated cannot execute the token check');
  perform pg_temp.assert_true(
    has_function_privilege('service_role', 'public.purge_storage_token_ok(text)', 'execute') is true,
    'T6c service_role can execute the token check');

  select p.prosecdef, p.prosrc into v_secdef, v_body
    from pg_proc p
   where p.oid = 'public.purge_storage_token_ok(text)'::regprocedure;

  perform pg_temp.assert_true(v_secdef is true, 'T7a the function is SECURITY DEFINER');
  perform pg_temp.assert_true(
    v_body like '%extensions.digest(p_token, ''sha256'') = extensions.digest(v_expected, ''sha256'')%',
    'T7b the body compares SHA-256 digests of both sides');
  perform pg_temp.assert_true(
    v_body not like '%p_token = v_expected%',
    'T7c the body has no plain-text equality against the secret');
end;
$assert_definition$;

-- ── T8 + teardown · unseeded Vault fails closed, then delete the fixture ─────
do $teardown$
declare
  v_id       uuid;
  c_fixture  constant text :=
    '9f3a6c1d4e8b2a70c5d9f1e3b6a8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2c4';
begin
  select secret_id into v_id from pg_temp.token_fixture;
  delete from vault.secrets where id = v_id;

  perform pg_temp.assert_true(
    (select count(*) from vault.secrets
      where name = 'purge_storage_token' and description = 'SCRUM-275 test fixture') = 0,
    'teardown removed the fixture secret');

  perform pg_temp.assert_true(
    public.purge_storage_token_ok(c_fixture) is false,
    'T8 with no Vault secret the gate fails closed');
end;
$teardown$;
