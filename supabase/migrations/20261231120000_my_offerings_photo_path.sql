-- ═══════════════════════════════════════════════════════════════════════════
--  MY OFFERINGS — add the photo burn's STYLED image path (SCRUM-243)
--
--  Decision (recorded 2026-12-31, JossPaperAR App Dev Group / pm-coordinator):
--  History shows the STYLED image, NOT the original. The original is purged
--  7 days after the offering is ready (purge_raw_captures in
--  20261129130500_retention_purges.sql); showing it would make every History
--  row lose its picture a week later. The styled sprite is retained (only
--  delete_my_data purges it, and with it the burn). So History is a record of
--  what was actually burned, and it stays readable after the 7-day window.
--
--  When the styled object is no longer available (purged / missing), the RPC
--  returns `photo_path IS NULL` and the client renders an honest "photo no
--  longer kept" state — never a broken image, never a letter, never raw
--  server text. ⚠️ The fallback is the client's, not this function's; the
--  function only reports the fact.
--
--  ⚠️ WHY A DROP + RECREATE. `my_offerings` changes its return type (two new
--  columns), and CREATE OR REPLACE cannot do that — Postgres answers
--  "cannot change return type of existing function". Same precedent as
--  20261225120000 (home_summary) and 20261226170000 (request_cartoonize).
--  One transaction: a failure rolls both back, so the function is never
--  function-less.
--
--  ⚠️ `photo_path` is resolved SERVER-SIDE from storage.objects, not rebuilt
--  by the client. The extension is chosen by the orchestrator (webp since
--  migration 0010, see cartoonize-orchestrator/index.ts:177) and is not
--  stored anywhere, so the client cannot guess it. Looking the object up by
--  prefix keeps the client honest and gives the EXACT key for a signed URL.
-- ═══════════════════════════════════════════════════════════════════════════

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
           so.name
      from public.burns b
      left join lateral (
        select o.name
          from storage.objects o
         where o.bucket_id = 'styled'
           and b.capture_id is not null
           and o.name like v_uid::text || '/' || b.capture_id::text || '.%'
         order by o.created_at desc
         limit 1
      ) so on true
     where b.user_id = v_uid
     order by b.created_at desc
     limit v_limit;
end;
$$;

comment on function public.my_offerings(integer) is
  'The History screen (SCRUM-151 + SCRUM-243): the CALLER''S OWN burns, newest first. SECURITY DEFINER because burns/tributes are server-written with no client policy; scoped to auth.uid() in the WHERE clause, so it cannot be widened by a policy change. Returns the burn''s STORED band/award, never a re-derivation. p_limit is clamped to 1..200. capture_id is the burn''s capture (null for a catalogue item); photo_path is the exact styled-bucket object key for a photo burn, or null when the styled artefact is gone (purged / missing) — the client renders an honest "photo no longer kept" state in that case.';

revoke all on function public.my_offerings(integer) from public;
revoke all on function public.my_offerings(integer) from anon;
grant execute on function public.my_offerings(integer) to authenticated;
