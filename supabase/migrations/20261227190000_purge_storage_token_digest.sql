-- ═══════════════════════════════════════════════════════════════════════════
--  THE DRAIN TOKEN GATE COMPARES FIXED-LENGTH DIGESTS (SCRUM-275)
--
--  `purge_storage_token_ok(text)` (20261129170000) compared with Postgres
--  `text =` — a byte-wise compare that can short-circuit, so the gate's timing
--  carried a prefix signal. This re-declares the function body with a SHA-256
--  digest compare on both sides: two fixed-length 32-byte values, whatever the
--  presented length. This matches the Edge Function half (`acceptsSecretKey()`
--  in `supabase/functions/_shared/env.ts`), which now compares SHA-256 digests
--  of its secret keys the same way.
--
--  `pgcrypto` lives in the `extensions` schema (Supabase default), so `digest`
--  is schema-qualified while the function's `search_path` stays pinned to
--  `public, pg_temp`.
--
--  Unchanged on purpose — every property the SCRUM-267 gate was built on:
--    · SECURITY DEFINER, execute revoked from public/anon/authenticated, granted
--      to service_role only (the token is never client-readable and the routine
--      is not a browser oracle);
--    · FAIL CLOSED when Vault has no `purge_storage_token` secret or the
--      presented token is empty.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.purge_storage_token_ok(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_expected text := (
    select decrypted_secret from vault.decrypted_secrets
     where name = 'purge_storage_token'
  );
begin
  -- FAIL CLOSED when the Vault secret is absent or the presented token is empty.
  if v_expected is null or p_token is null or p_token = '' then
    return false;
  end if;
  return extensions.digest(p_token, 'sha256') = extensions.digest(v_expected, 'sha256');
end;
$$;

comment on function public.purge_storage_token_ok(text) is
  'The drain''s own credential: compares SHA-256 digests of the presented token '
  'and the Vault secret purge_storage_token. SECURITY DEFINER because the token '
  'is never client-readable, and execute is revoked from anon/authenticated so '
  'it cannot be probed from a browser. Fails CLOSED when the secret is unset. '
  'SCRUM-267; digest compare SCRUM-275.';

-- ⚠️ NO CLIENT MAY CALL THIS. The Edge Function calls it with the service role.
revoke all on function public.purge_storage_token_ok(text) from public, anon, authenticated;
grant execute on function public.purge_storage_token_ok(text) to service_role;
