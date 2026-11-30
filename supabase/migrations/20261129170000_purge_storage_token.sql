-- ═══════════════════════════════════════════════════════════════════════════
--  THE DRAIN GETS ITS OWN CREDENTIAL — least privilege, held in Vault
--  SCRUM-267 · review 2026-11-29
--
-- ── WHAT WENT WRONG WITH 20261129160000 ────────────────────────────────────
-- That migration scheduled the drain to present `purge_storage_key` — a SUPABASE
-- secret key. Measured on hosted (2026-11-29), that design fails three ways:
--
--   ① the new-style key (`sb_secret_…`) is **redacted** by every CLI that prints
--      it, so an operator cannot copy it into Vault without the dashboard;
--   ② this project injects `SUPABASE_SECRET_KEYS` but NOT the legacy
--      `SUPABASE_SERVICE_ROLE_KEY` — the legacy `service_role` JWT got **403**
--      from the deployed function while the new-style key is the only one it
--      accepts, so seeding the legacy JWT (the only one readable) does not work;
--   ③ ⚠️ **and it was the wrong privilege anyway.** A nightly job needs to erase
--      queued objects and nothing else. Handing it a key that bypasses every RLS
--      policy in the project means a leaked cron credential is a full database
--      compromise, to do a job that only ever calls one function.
--
-- ── THE FIX: A DEDICATED TOKEN, CHECKED SERVER-SIDE ────────────────────────
-- A random token is minted ONCE per environment and stored in Vault:
--
--     select vault.create_secret(encode(gen_random_bytes(32), 'hex'),
--                               'purge_storage_token');
--
-- The scheduled job sends it; `purge_storage_token_ok()` compares it. The
-- function accepts **this token or a Supabase secret key**, so nothing that
-- worked before stops working.
--
-- ⚠️ THE COMPARISON IS SERVER-SIDE, INSIDE A SECURITY DEFINER ROUTINE, because
-- the token must never be readable by the caller. `execute` is revoked from every
-- client role: an anon caller gets `permission denied`, not a false, so the
-- routine is not an oracle a browser can probe.
--
-- ⚠️ A MISSING TOKEN DENIES — never allows. `v_expected is null` returns false,
-- so a project that has not seeded Vault fails closed (403, recorded in
-- `net._http_response`) rather than open.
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
  -- ⚠️ FAIL CLOSED. An unseeded project must refuse, not accept everything.
  if v_expected is null or p_token is null or p_token = '' then
    return false;
  end if;
  return p_token = v_expected;
end;
$$;

comment on function public.purge_storage_token_ok(text) is
  'The drain''s own credential: compares a presented token to the Vault secret '
  'purge_storage_token. SECURITY DEFINER because the token is never client-readable, '
  'and execute is revoked from anon/authenticated so it cannot be probed from a '
  'browser. Fails CLOSED when the secret is unset. SCRUM-267.';

-- ⚠️ NO CLIENT MAY CALL THIS. The Edge Function calls it with the service role.
revoke all on function public.purge_storage_token_ok(text) from public, anon, authenticated;
grant execute on function public.purge_storage_token_ok(text) to service_role;

-- ── re-point the schedule at the token, not at a Supabase key ───────────────
-- `cron.schedule(name, …)` UPSERTS by name, so this replaces the job that
-- 20261129160000 created without leaving a duplicate behind.
select cron.schedule(
  'purge-storage-drain',
  '50 3 * * *',
  $job$
  do $drain$
  declare
    v_url   text := (select decrypted_secret from vault.decrypted_secrets
                      where name = 'purge_storage_url');
    v_token text := (select decrypted_secret from vault.decrypted_secrets
                      where name = 'purge_storage_token');
  begin
    -- ⚠️ LOUD, NOT SILENT. Either secret missing means the drain cannot run, and a
    -- warning lands in `cron.job_run_details` — which is read when a purge is
    -- questioned. Silence here would let a photo outlive its promise with every
    -- dashboard green.
    if v_url is null or v_token is null then
      raise warning 'purge-storage drain is DISABLED: vault secret % is missing',
        case when v_url is null then 'purge_storage_url' else 'purge_storage_token' end;
      return;
    end if;

    perform net.http_post(
      url     := v_url,
      headers := jsonb_build_object(
                   'Content-Type',  'application/json',
                   'Authorization', 'Bearer ' || v_token
                 ),
      body    := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  end
  $drain$;
  $job$
);
