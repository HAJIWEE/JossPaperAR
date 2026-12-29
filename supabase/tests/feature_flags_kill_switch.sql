-- ═══════════════════════════════════════════════════════════════════════════
--  FEATURE-FLAG KILL SWITCHES — cash rail + rewarded ads (SCRUM-299)
--  kanban t_e0fa5f4e · migration 20261229120000_feature_flags_kill_switch.sql
--
--  THE CONTRACT THIS FILE PINS:
--    · `client_feature_flags()` is the ONE authenticated read path; it returns
--      both flags (cash_rail_enabled, rewarded_ads_enabled) in one row.
--    · Seeded ON as JSON booleans; the operator's durable off-state is
--      `value = 'false'::jsonb`.
--    · ⚠️ FAIL CLOSED: a missing row, a false row, a JSON string "true", a
--      number, null, an object, or any malformed value reads false — never an
--      exception, never a phantom ON.
--    · The flags are INDEPENDENT: turning one off leaves the other on.
--    · Grant surface: authenticated may execute; anon may not; no PUBLIC grant.
--    · `app_config` writes stay service_role-only; RLS stays on with no
--      policies; authenticated cannot read, insert, update or delete rows.
--
--  ── HOW TO RUN IT ───────────────────────────────────────────────────────────
--  Local stack (no account / no link needed):
--
--    npx supabase db reset
--    docker exec -i supabase_db_JossPaperAR \
--      psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - \
--      < supabase/tests/feature_flags_kill_switch.sql
--
--  Or the whole suite: `npm run check:db` (needs docker + supabase/.temp).
--  ⚠️ `--network host` is REQUIRED for any docker-run psql client pointed at
--  the local stack's loopback (AGENTS.md).
--
--  ⚠️ Every write to app_config runs inside ONE explicit transaction that is
--  ROLLED BACK — the committed kill switch is never actually changed by this
--  test, and ON_ERROR_STOP kills psql so a failed assertion rolls back too.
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

-- ── K1 · the seeded knobs are JSON booleans, and the RPC reads them ON ──────
do $k1a$
declare
  v_cash_type text;
  v_ads_type  text;
  v_cash      jsonb;
  v_ads       jsonb;
begin
  select value, jsonb_typeof(value) into v_cash, v_cash_type
    from public.app_config where key = 'cash_rail_enabled';
  select value, jsonb_typeof(value) into v_ads, v_ads_type
    from public.app_config where key = 'rewarded_ads_enabled';
  perform pg_temp.assert_true(v_cash_type = 'boolean',
    'K1a cash_rail_enabled is a JSON boolean (jsonb_typeof — a string "true" cannot masquerade)');
  perform pg_temp.assert_true(v_cash = 'true'::jsonb,
    'K1b cash_rail_enabled is seeded true');
  perform pg_temp.assert_true(v_ads_type = 'boolean',
    'K1c rewarded_ads_enabled is a JSON boolean (jsonb_typeof)');
  perform pg_temp.assert_true(v_ads = 'true'::jsonb,
    'K1d rewarded_ads_enabled is seeded true');
end
$k1a$;

-- ── G1 · the function body reads BOTH app_config keys ───────────────────────
do $g1$
declare
  v_src text;
begin
  select prosrc into v_src from pg_proc
   where proname = 'client_feature_flags'
     and pronamespace = 'public'::regnamespace;
  perform pg_temp.assert_true(v_src is not null and v_src <> '',
    'G1a public.client_feature_flags() exists');
  perform pg_temp.assert_true(v_src like '%cash_rail_enabled%'
    and v_src like '%rewarded_ads_enabled%',
    'G1b the body reads BOTH app_config keys');
end
$g1$;

-- ── G2 · grant surface: authenticated only, no PUBLIC entry ─────────────────
do $g2$
declare
  v_acl   aclitem[];
  v_pub   boolean;
begin
  select proacl into v_acl from pg_proc
   where proname = 'client_feature_flags'
     and pronamespace = 'public'::regnamespace;
  select exists (
    select 1
      from unnest(coalesce(v_acl, '{}'::aclitem[])) a
      cross join lateral aclexplode(array[a]) x
     where x.grantee = 0
       and x.privilege_type = 'EXECUTE'
  ) into v_pub;
  perform pg_temp.assert_true(not v_pub,
    'G2a NO PUBLIC EXECUTE entry on client_feature_flags() (proacl)');
  perform pg_temp.assert_true(
    has_function_privilege('authenticated', 'public.client_feature_flags()', 'EXECUTE'),
    'G2b authenticated CAN execute client_feature_flags()');
  perform pg_temp.assert_true(
    not has_function_privilege('anon', 'public.client_feature_flags()', 'EXECUTE'),
    'G2c anon CANNOT execute client_feature_flags()');
end
$g2$;

-- ── K1e · authenticated reads both flags ON through the definer RPC ─────────
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"eeee0001-0000-0000-0000-000000000001","role":"authenticated"}', false);

do $k1e$
declare
  v_cash boolean;
  v_ads  boolean;
begin
  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash = true,
    'K1e cash_rail_enabled reads true through client_feature_flags() as authenticated');
  perform pg_temp.assert_true(v_ads = true,
    'K1f rewarded_ads_enabled reads true through client_feature_flags() as authenticated');
end
$k1e$;

reset role;

-- ── A1 · anon is refused EXECUTE (permission denied, not a flag value) ──────
set role anon;
do $a1$
declare
  v_denied boolean := false;
begin
  begin
    perform 1 from public.client_feature_flags();
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform pg_temp.assert_true(v_denied,
    'A1 anon EXECUTE is refused at the privilege layer (permission denied)');
end
$a1$;
reset role;

-- ── W · app_config: RLS on, no policies, writes service_role-only ───────────
do $w1$
declare
  v_rls     boolean;
  v_policy  integer;
  v_pubw    boolean;
begin
  select relrowsecurity into v_rls from pg_class
   where relname = 'app_config' and relnamespace = 'public'::regnamespace;
  select count(*) into v_policy from pg_policies
   where schemaname = 'public' and tablename = 'app_config';
  select exists (
    select 1
      from pg_class c
      cross join lateral aclexplode(c.relacl) x
     where c.relname = 'app_config'
       and c.relnamespace = 'public'::regnamespace
       and x.grantee = 0
       and x.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
  ) into v_pubw;
  perform pg_temp.assert_true(v_rls = true,
    'W1a app_config keeps RLS enabled');
  perform pg_temp.assert_true(v_policy = 0,
    'W1b app_config keeps NO policies (server-only, definer reads only)');
  perform pg_temp.assert_true(not v_pubw,
    'W2a PUBLIC holds NO write privileges on app_config');
  perform pg_temp.assert_true(
    not has_table_privilege('anon', 'public.app_config', 'INSERT')
    and not has_table_privilege('anon', 'public.app_config', 'UPDATE')
    and not has_table_privilege('anon', 'public.app_config', 'DELETE')
    and not has_table_privilege('anon', 'public.app_config', 'TRUNCATE'),
    'W2b anon holds NO write privileges on app_config');
  perform pg_temp.assert_true(
    not has_table_privilege('authenticated', 'public.app_config', 'INSERT')
    and not has_table_privilege('authenticated', 'public.app_config', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.app_config', 'DELETE')
    and not has_table_privilege('authenticated', 'public.app_config', 'TRUNCATE'),
    'W2c authenticated holds NO write privileges on app_config');
  perform pg_temp.assert_true(
    has_table_privilege('service_role', 'public.app_config', 'INSERT')
    and has_table_privilege('service_role', 'public.app_config', 'UPDATE'),
    'W2d service_role KEEPS INSERT and UPDATE (the operator flip path)');
end
$w1$;

-- ── W3 · authenticated sees zero app_config rows and cannot write ───────────
set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"eeee0001-0000-0000-0000-000000000001","role":"authenticated"}', true);

do $w3$
declare
  v_count  integer;
  v_denied boolean := false;
begin
  select count(*) into v_count from public.app_config;
  perform pg_temp.assert_true(v_count = 0,
    'W3a authenticated SELECT on app_config returns ZERO rows (RLS default-deny)');
  begin
    insert into public.app_config (key, value) values ('fixture_probe', 'true'::jsonb);
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform pg_temp.assert_true(v_denied,
    'W3b authenticated INSERT into app_config is refused (permission denied)');
end
$w3$;
reset role;

-- ═══ THE FAIL-CLOSED MATRIX — inside ONE rolled-back transaction ════════════
begin;

-- K2 · operator off-state: cash off, ads still on → FALSE / TRUE (independent)
update public.app_config set value = 'false'::jsonb where key = 'cash_rail_enabled';

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"eeee0001-0000-0000-0000-000000000001","role":"authenticated"}', true);

do $k2$
declare
  v_cash boolean;
  v_ads  boolean;
begin
  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash = false,
    'K2a operator off-state (cash_rail_enabled = false) ⇒ cash flag FALSE');
  perform pg_temp.assert_true(v_ads = true,
    'K2b …and the rewarded-ads flag is INDEPENDENT — still TRUE');
end
$k2$;
reset role;

-- K3 · both flags off → FALSE / FALSE
update public.app_config set value = 'false'::jsonb where key = 'rewarded_ads_enabled';

set role authenticated;
do $k3$
declare
  v_cash boolean;
  v_ads  boolean;
begin
  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash = false and v_ads = false,
    'K3 both flags off ⇒ FALSE / FALSE — the disabled state for both entry points');
end
$k3$;
reset role;

-- K4 · wrong TYPES never count as ON: JSON string "true", number 1, null,
--      object, and a deleted row
update public.app_config set value = '"true"'::jsonb where key = 'cash_rail_enabled';
delete from public.app_config where key = 'rewarded_ads_enabled';

set role authenticated;
do $k4$
declare
  v_cash boolean;
  v_ads  boolean;
begin
  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash = false and v_ads = false,
    'K4a JSON string "true" ⇒ FALSE; deleted row ⇒ FALSE (fail closed, no error)');
end
$k4$;
reset role;

update public.app_config set value = 'null'::jsonb where key = 'cash_rail_enabled';
insert into public.app_config (key, value) values ('rewarded_ads_enabled', '1'::jsonb)
  on conflict (key) do update set value = excluded.value;

set role authenticated;
do $k5$
declare
  v_cash boolean;
  v_ads  boolean;
begin
  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash = false and v_ads = false,
    'K4b JSON null ⇒ FALSE; JSON number 1 ⇒ FALSE');
end
$k5$;
reset role;

update public.app_config set value = '{"on":true}'::jsonb where key = 'cash_rail_enabled';
update public.app_config set value = '"yes"'::jsonb where key = 'rewarded_ads_enabled';

set role authenticated;
do $k6$
declare
  v_cash boolean;
  v_ads  boolean;
begin
  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash = false and v_ads = false,
    'K4c malformed values (object, "yes") ⇒ FALSE — jsonb comparison has no exception path');
end
$k6$;
reset role;

-- K5 · BOTH rows missing → FALSE / FALSE, not an error
delete from public.app_config
 where key in ('cash_rail_enabled', 'rewarded_ads_enabled');

set role authenticated;
do $k7$
declare
  v_cash boolean;
  v_ads  boolean;
begin
  select cash_rail_enabled, rewarded_ads_enabled into v_cash, v_ads
    from public.client_feature_flags();
  perform pg_temp.assert_true(v_cash = false and v_ads = false,
    'K5 both rows MISSING ⇒ FALSE / FALSE — fail-closed, not an error');
end
$k7$;
reset role;

rollback;

-- ── K6 · the rollback restored the committed state ──────────────────────────
do $k8$
declare
  v_cash jsonb;
  v_ads  jsonb;
begin
  select value into v_cash from public.app_config where key = 'cash_rail_enabled';
  select value into v_ads  from public.app_config where key = 'rewarded_ads_enabled';
  perform pg_temp.assert_true(v_cash = 'true'::jsonb and v_ads = 'true'::jsonb,
    'K6 the rolled-back transaction left the committed flags ON');
end
$k8$;
