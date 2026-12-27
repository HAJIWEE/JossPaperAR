-- ═══════════════════════════════════════════════════════════════════════════
-- COUPLET INSCRIPTIONS — the user-written couplet text (SCRUM-227)
--
-- Contract:
--   · public.couplet_inscriptions — ONE row per user, holding the trio's three
--     texts: crown_text (the 横批, top-middle), left_text and right_text (the
--     two side scrolls).
--   · Length limits are CHECK constraints on the stored value: crown 1–4
--     characters, each scroll 1–7 characters (char_length = characters).
--   · Reads: RLS policy couplet_inscriptions_select_own — a user reads their
--     own row only; there is no policy for any other role.
--   · Writes: anon/authenticated hold NO insert/update/delete grant. The only
--     writer is public.save_couplet_inscription(), whose EXECUTE is revoked
--     from public/anon/authenticated and granted to service_role; the
--     moderate-couplet-text Edge Function is its only caller.
--   · delete_my_data() does not enumerate this table: the profiles FK is
--     ON DELETE CASCADE, so erasing the profile erases the row. Explicit
--     enumeration lands with the SCRUM-268 delete_my_data reconciliation.
-- ═══════════════════════════════════════════════════════════════════════════

create table public.couplet_inscriptions (
  user_id    uuid primary key references public.profiles (user_id) on delete cascade,
  crown_text text not null,
  left_text  text not null,
  right_text text not null,
  updated_at timestamptz not null default now(),
  constraint couplet_crown_length check (char_length(crown_text) between 1 and 4),
  constraint couplet_left_length  check (char_length(left_text) between 1 and 7),
  constraint couplet_right_length check (char_length(right_text) between 1 and 7)
);

comment on table public.couplet_inscriptions is
  'the user''s couplet inscription: 横批 + one scroll line per side (SCRUM-227)';
comment on column public.couplet_inscriptions.crown_text is '横批 text, 1–4 characters';
comment on column public.couplet_inscriptions.left_text  is 'left scroll text, 1–7 characters';
comment on column public.couplet_inscriptions.right_text is 'right scroll text, 1–7 characters';

alter table public.couplet_inscriptions enable row level security;

create policy couplet_inscriptions_select_own
  on public.couplet_inscriptions
  for select
  to authenticated
  using (user_id = auth.uid());

revoke insert, update, delete on public.couplet_inscriptions from anon, authenticated;
grant  select on public.couplet_inscriptions to authenticated;

-- ═══ save_couplet_inscription — the ONLY writer (service_role-only) ════════
-- Called by the moderate-couplet-text Edge Function with p_actor resolved from
-- the caller's verified JWT. Trims each text, re-checks the length limits, and
-- upserts the user's row.
create or replace function public.save_couplet_inscription(
  p_actor uuid,
  p_crown text,
  p_left  text,
  p_right text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_crown text := btrim(coalesce(p_crown, ''));
  v_left  text := btrim(coalesce(p_left, ''));
  v_right text := btrim(coalesce(p_right, ''));
begin
  if p_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if char_length(v_crown) < 1 or char_length(v_crown) > 4 then
    raise exception 'crown text must be 1 to 4 characters' using errcode = '22023';
  end if;
  if char_length(v_left) < 1 or char_length(v_left) > 7 then
    raise exception 'left scroll text must be 1 to 7 characters' using errcode = '22023';
  end if;
  if char_length(v_right) < 1 or char_length(v_right) > 7 then
    raise exception 'right scroll text must be 1 to 7 characters' using errcode = '22023';
  end if;

  insert into public.couplet_inscriptions
    (user_id, crown_text, left_text, right_text, updated_at)
  values (p_actor, v_crown, v_left, v_right, now())
  on conflict (user_id) do update
    set crown_text = excluded.crown_text,
        left_text  = excluded.left_text,
        right_text = excluded.right_text,
        updated_at = now();

  return jsonb_build_object(
    'saved', true,
    'crown', v_crown,
    'left',  v_left,
    'right', v_right
  );
end;
$$;

revoke execute on function public.save_couplet_inscription(uuid, text, text, text) from public;
revoke execute on function public.save_couplet_inscription(uuid, text, text, text) from anon;
revoke execute on function public.save_couplet_inscription(uuid, text, text, text) from authenticated;
grant  execute on function public.save_couplet_inscription(uuid, text, text, text) to service_role;