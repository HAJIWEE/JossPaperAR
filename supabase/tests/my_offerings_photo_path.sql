-- ═══════════════════════════════════════════════════════════════════════════
-- MY OFFERINGS — photo path (SCRUM-243)
--
-- Asserts the two new columns added by 20261231120000_my_offerings_photo_path.sql:
--   P1  a photo burn returns its capture_id AND the EXACT styled-bucket object key
--   P2  a catalogue burn returns capture_id NULL and photo_path NULL
--   P3  a photo burn whose styled object is gone (purged / missing) returns
--       capture_id set and photo_path NULL — the honest "photo no longer kept"
--   P4  the lookup is scoped to the caller — another user's styled object is
--       never returned for this user's burn
--   P5  no identity RAISES 42501 (already covered by my_offerings.sql; re-asserted)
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

do $setup$
declare
  v_u1 uuid := 'cccc0001-0000-0000-0000-000000000001';
  v_u2 uuid := 'cccc0002-0000-0000-0000-000000000002';
begin
  delete from public.burns    where user_id in (v_u1, v_u2);
  delete from public.captures where user_id in (v_u1, v_u2);
  delete from public.clans    where created_by in (v_u1, v_u2);
  delete from public.profiles where user_id in (v_u1, v_u2);
  set session_replication_role = replica;
  delete from storage.objects where bucket_id = 'styled'
    and (name like 'cccc0001-%' or name like 'cccc0002-%');
  reset session_replication_role;
  delete from auth.users      where id in (v_u1, v_u2);

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
         u::text || '@example.invalid', '', now(),
         '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now()
  from unnest(array[v_u1, v_u2]) as u;

  raise notice 'setup: two anonymous users';
end
$setup$;

create table pg_temp.fx (k text primary key, v uuid);
grant select, insert, update, delete on pg_temp.fx to authenticated;

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccc0001-0000-0000-0000-000000000001","role":"authenticated"}', false);

do $clan$
begin
  insert into pg_temp.fx (k, v)
  values ('clan', (public.create_clan('Photo Test') ->> 'clan_id')::uuid);
end
$clan$;

reset role;

-- fixtures as superuser: captures, burns, styled objects
do $fixtures$
declare
  v_clan   uuid := (select v from pg_temp.fx where k = 'clan');
  v_cap1   uuid := 'cccc0001-0000-0000-0000-000000000101';  -- has styled object
  v_cap2   uuid := 'cccc0001-0000-0000-0000-000000000102';  -- styled object missing
  v_capu   uuid := 'cccc0002-0000-0000-0000-000000000103';  -- belongs to u2
begin
  insert into public.captures (id, user_id, storage_path, status)
  values
    (v_cap1, 'cccc0001-0000-0000-0000-000000000001', null, 'styled'),
    (v_cap2, 'cccc0001-0000-0000-0000-000000000001', null, 'styled'),
    (v_capu, 'cccc0002-0000-0000-0000-000000000002', null, 'styled');

  -- styled object for u1/cap1 (webp)
  insert into storage.objects (bucket_id, name, owner, created_at, updated_at)
  values ('styled', 'cccc0001-0000-0000-0000-000000000001/' || v_cap1::text || '.webp',
          'cccc0001-0000-0000-0000-000000000001', now(), now());

  -- a styled object for u2/capu (must NOT be returned for u1)
  insert into storage.objects (bucket_id, name, owner, created_at, updated_at)
  values ('styled', 'cccc0002-0000-0000-0000-000000000002/' || v_capu::text || '.webp',
          'cccc0002-0000-0000-0000-000000000002', now(), now());

  insert into public.burns
    (user_id, clan_id, item_code, capture_id, band, accuracy, award_snapshot, idempotency_key, created_at)
  values
    ('cccc0001-0000-0000-0000-000000000001', v_clan, null, v_cap1, 'devout', 12.50, 300, 'photo-k1', now() - interval '1 hour'),
    ('cccc0001-0000-0000-0000-000000000001', v_clan, null, v_cap2, 'graze', 50.00, 480, 'photo-k2', now() - interval '2 hours'),
    ('cccc0001-0000-0000-0000-000000000001', v_clan, 'gold_bar', null, 'bullseye', 1.20, 1650, 'cat-k1', now() - interval '3 hours');
  raise notice 'fixtures: 2 photo burns (1 with styled object, 1 without), 1 catalogue burn';
end
$fixtures$;

set role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccc0001-0000-0000-0000-000000000001","role":"authenticated"}', false);

do $spine$
declare
  v_row record;
  v_n   integer;
  v_path text;
begin
  -- P1 · photo burn with styled object → exact key
  select m.capture_id, m.photo_path into v_row
    from public.my_offerings() m
   where m.item_code is null
     and m.points = 300;
  perform pg_temp.assert_true(v_row.capture_id is not null, 'P1  photo burn returns a capture_id');
  perform pg_temp.assert_true(v_row.photo_path = 'cccc0001-0000-0000-0000-000000000001/' ||
    'cccc0001-0000-0000-0000-000000000101' || '.webp',
    'P1  photo_path is the EXACT styled object key');

  -- P2 · catalogue burn → both null
  select m.capture_id, m.photo_path into v_row
    from public.my_offerings() m
   where m.item_code = 'gold_bar';
  perform pg_temp.assert_true(v_row.capture_id is null, 'P2  catalogue burn has capture_id NULL');
  perform pg_temp.assert_true(v_row.photo_path is null, 'P2  catalogue burn has photo_path NULL');

  -- P3 · photo burn with no styled object → capture_id set, photo_path NULL (honest fallback)
  select m.capture_id, m.photo_path into v_row
    from public.my_offerings() m
   where m.item_code is null
     and m.points = 480;
  perform pg_temp.assert_true(v_row.capture_id is not null, 'P3  missing-styled burn still has capture_id');
  perform pg_temp.assert_true(v_row.photo_path is null, 'P3  missing-styled burn has photo_path NULL (honest fallback)');

  -- P4 · another user's styled object is never attached to this user's burn
  select count(*) into v_n
    from public.my_offerings() m
   where m.photo_path like 'cccc0002-%';
  perform pg_temp.assert_true(v_n = 0, 'P4  no row carries another user''s styled path');

  -- P5 · count
  select count(*) into v_n from public.my_offerings();
  perform pg_temp.assert_true(v_n = 3, 'P5  caller sees their own 3 burns');
end
$spine$;

-- P6 · no identity RAISES
reset role;
do $anon$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  begin
    perform * from public.my_offerings();
    raise exception '✗ FAIL: P6  my_offerings() did NOT raise without an identity';
  exception
    when insufficient_privilege then
      raise notice '  ✓ P6  my_offerings() raises 42501 with no identity';
  end;
end
$anon$;

-- teardown
reset role;
do $teardown$
declare
  v_u1 uuid := 'cccc0001-0000-0000-0000-000000000001';
  v_u2 uuid := 'cccc0002-0000-0000-0000-000000000002';
begin
   delete from public.burns    where user_id in (v_u1, v_u2);
  delete from public.captures where user_id in (v_u1, v_u2);
  delete from public.clans    where created_by in (v_u1, v_u2);
  delete from public.profiles where user_id in (v_u1, v_u2);
  set session_replication_role = replica;
  delete from storage.objects where bucket_id = 'styled'
    and (name like 'cccc0001-%' or name like 'cccc0002-%');
  reset session_replication_role;
  delete from auth.users      where id in (v_u1, v_u2);
  raise notice 'teardown: fixtures removed';
end
$teardown$;
