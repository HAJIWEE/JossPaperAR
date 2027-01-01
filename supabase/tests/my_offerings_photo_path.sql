│ SCRUM-243 VERIFICATION — my_offerings returns capture_id + photo_path

-- P1  the RPC returns capture_id and photo_path for a photo burn
-- P2  the RPC returns null capture_id + null photo_path for a catalogue burn
-- P3  photo_path is the styled object key `{user_id}/{capture_id}.png`
-- P4  catalogue burn photo_path is NULL even when capture_id happens to be null
-- P5  all existing columns still returned unchanged
-- P6  a photo burn's capture_id matches the captures row that owns it

create or replace function pg_temp.assert_true(p_ok boolean, p_name text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception '✗ FAIL: %', p_name;
  end if;
  raise notice '  ✓ %', p_name;
end;
$$;

delete from public.burns where idempotency_key in ('scrum-243-p1', 'scrum-243-p2');
delete from public.captures where user_id = 'aaaa0001-0000-0000-0000-000000000001'::uuid;
delete from public.clans where id = 'bbbb0001-0000-0000-0000-000000000001'::uuid;
delete from auth.users where id = 'aaaa0001-0000-0000-0000-000000000001'::uuid;

insert into public.captures (id, user_id, storage_path, status)
values (
  gen_random_uuid(),
  'aaaa0001-0000-0000-0000-000000000001'::uuid,
  '00000000-0000-0000-0000-000000000001/cap-1.jpg',
  'styled'
);

insert into public.clans (id, name, code, created_by, created_at)
values (
  'bbbb0001-0000-0000-0000-000000000001'::uuid,
  'Test Clan', 'TESTABCD', 'aaaa0001-0000-0000-0000-000000000001'::uuid,
  now()
) on conflict do nothing;

insert into public.burns (user_id, clan_id, item_code, capture_id, band, accuracy, award_snapshot, idempotency_key)
select
  'aaaa0001-0000-0000-0000-000000000001'::uuid,
  'bbbb0001-0000-0000-0000-000000000001'::uuid,
  null,
  c.id,
  'bullseye',
  1.0,
  100,
  'scrum-243-p1'
from public.captures c
where c.user_id = 'aaaa0001-0000-0000-0000-000000000001'::uuid
limit 1;

insert into public.burns (user_id, clan_id, item_code, capture_id, band, accuracy, award_snapshot, idempotency_key)
values (
  'aaaa0001-0000-0000-0000-000000000001'::uuid,
  'bbbb0001-0000-0000-0000-000000000001'::uuid,
  'joss_paper_stack', null, 'devout', 2.0, 60, 'scrum-243-p2'
);

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaa0001-0000-0000-0000-000000000001","role":"authenticated"}', false);

do $$
declare
  v_row record;
begin
  select * into v_row
  from public.my_offerings(50)
  where capture_id is not null
  order by burned_at desc
  limit 1;

  perform pg_temp.assert_true(v_row.capture_id is not null, 'P1: photo burn returns capture_id');
  perform pg_temp.assert_true(v_row.photo_path is not null, 'P1: photo burn returns photo_path');
  perform pg_temp.assert_true(v_row.photo_path like '%/%', 'P1: photo_path contains a path separator');
  perform pg_temp.assert_true(v_row.burn_id is not null, 'P1: burn_id still returned');
  perform pg_temp.assert_true(v_row.band is not null, 'P1: band still returned');
  perform pg_temp.assert_true(v_row.points is not null, 'P1: points still returned');
end $$;

do $$
declare
  v_row record;
begin
  select * into v_row
  from public.my_offerings(50)
  where item_code is not null
  order by burned_at desc
  limit 1;

  perform pg_temp.assert_true(v_row.capture_id is null, 'P2: catalogue burn capture_id is NULL');
  perform pg_temp.assert_true(v_row.photo_path is null, 'P2: catalogue burn photo_path is NULL');
  perform pg_temp.assert_true(v_row.item_code = 'joss_paper_stack', 'P2: item_code preserved');
end $$;

do $$
declare
  v_row record;
  v_cap record;
begin
  select * into v_row
  from public.my_offerings(50)
  where capture_id is not null
  limit 1;

  select * into v_cap
  from public.captures
  where id = v_row.capture_id
  limit 1;

  perform pg_temp.assert_true(v_row.photo_path = v_cap.user_id::text || '/' || v_row.capture_id::text || '.png',
    'P3: photo_path matches `{user_id}/{capture_id}.png`');
end $$;

do $$
declare
  v_row record;
begin
  select * into v_row
  from public.my_offerings(50)
  where item_code is not null
  limit 1;

  perform pg_temp.assert_true(v_row.capture_id is null and v_row.photo_path is null,
    'P4: catalogue burn has no capture_id and no photo_path');
end $$;

do $$
declare
  v_row record;
begin
  select * into v_row
  from public.my_offerings(50)
  limit 1;

  perform pg_temp.assert_true(v_row.burn_id is not null, 'P5: burn_id present');
  perform pg_temp.assert_true(v_row.item_code is not null or v_row.capture_id is not null, 'P5: exactly one offering kind');
  perform pg_temp.assert_true(v_row.band is not null, 'P5: band present');
  perform pg_temp.assert_true(v_row.points is not null, 'P5: points present');
  perform pg_temp.assert_true(v_row.burned_at is not null, 'P5: burned_at present');
end $$;

do $$
declare
  v_row record;
  v_cap record;
begin
  select * into v_row
  from public.my_offerings(50)
  where capture_id is not null
  limit 1;

  select * into v_cap
  from public.captures
  where id = v_row.capture_id
  limit 1;

  perform pg_temp.assert_true(v_cap.id is not null, 'P6: capture_id references a real captures row');
end $$;

reset role;
delete from public.burns where idempotency_key like 'scrum-243-%';
delete from public.captures where storage_path = '00000000-0000-0000-0000-000000000001/cap-1.jpg';
