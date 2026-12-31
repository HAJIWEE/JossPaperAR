<<<<<<< HEAD
-- ═══════════════════════════════════════════════════════════════════════════
-- MY OFFERINGS — photo_path + capture_id for history thumbnails (SCRUM-243)
--
-- ⚠️ THE GAP THIS CLOSES. `EN · 8c History` draws letter tiles ("J"/"P") because
-- the RPC returned only `item_code` — a photo burn (`capture_id`) had no way to
-- resolve its styled sprite. The client needs the styled object key to draw the
-- ink-wash thumbnail instead of a letter.
--
-- ⚠️ `photo_path` is RESOLVED SERVER-SIDE. The styled bucket object key is
-- `{user_id}/{capture_id}.png` (the orchestrator writes it there — see
-- `supabase/functions/cartoonize-orchestrator/index.ts`). Returning it from the
-- RPC keeps the client from assembling paths itself, which would be a security
-- hole (the client must never guess another user's path).
--
-- ⚠️ `capture_id` is returned alongside so the client can correlate with the
-- `OfferingArt` component and decide the tile kind (`OfferingArt` · `photoGone`
-- · `catalogueUnmapped`).
--
-- ⚠️ `photo_path` is NULL for catalogue burns — they carry an `item_code`, not
-- a capture, and draw the bundled `OfferingArt` raster instead.
-- ═══════════════════════════════════════════════════════════════════════════

-- Drop first so the column order can be reset (CREATE OR REPLACE cannot change
-- the order of OUT parameters).
drop function if exists public.my_offerings(integer);

create or replace function public.my_offerings(p_limit integer default 50)
returns table (
  burn_id     uuid,
  item_code   text,
  band        text,
  points      integer,
  burned_at   timestamptz,
  capture_id  uuid,
  photo_path  text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  return query
    select b.id,
           b.item_code,
           b.band::text,
           b.award_snapshot,
           b.created_at,
           b.capture_id,
           case when b.capture_id is not null
                then v_uid::text || '/' || b.capture_id::text || '.png'
                else null
           end
      from public.burns b
     where b.user_id = v_uid
     order by b.created_at desc
     limit v_limit;
end;
$$;

comment on function public.my_offerings(integer) is
  'The History screen (SCRUM-151 + SCRUM-243): the CALLER''S OWN burns, newest first. Returns capture_id + photo_path (styled object key, resolved server-side) so photo burns draw their ink-wash thumbnail. SECURITY DEFINER, scoped to auth.uid(). p_limit clamped to 1..200.';

revoke all on function public.my_offerings(integer) from public;
revoke all on function public.my_offerings(integer) from anon;
grant execute on function public.my_offerings(integer) to authenticated;
