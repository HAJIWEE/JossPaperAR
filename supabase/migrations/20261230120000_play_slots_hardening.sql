-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR SLOTS HARDENING — the edit-path slot cap and the clan-row lock
--  SCRUM-47 · Sprint 6 · kanban card t_b956d13f (PR #164 findings batch)
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  Two low-severity notes the security-engineer raised on PR #164:
--
--  1 · `save_ancestor` (20261229220000_play_slots.sql) refused `v_slot >= v_cap`
--      ONLY inside `if p_ancestor_id is null` (the insert path). With the widened
--      0..99 slot range an elder+ could call the RPC directly with `p_ancestor_id`
--      set and `p_slot` above the clan cap (e.g. slot 99 at cap 10), moving a
--      live tablet to a slot index outside the paid range. The count cap still
--      held through `ancestors_enforce_cap`, so this is placement / data
--      quality, not a paid-lever bypass. Fixed: the cap range guard also covers
--      an explicit `p_slot` on edit.
--
--  2 · `enforce_ancestor_cap()` (20261003085500_slice_schema.sql) read
--      `clans.ancestor_cap` without a row lock. Until SCRUM-47 the cap only
--      rose, so the race was harmless; `record_play_revocation` now LOWERS it
--      (20261229240000_play_revocation_slots.sql) and already locks the clan
--      row `for update`. A concurrent insert that had read the old cap could
--      commit after the revocation lowered it (live 12 > cap 11 for that clan
--      until a tablet is archived; no row is destroyed, the next add is refused
--      until the clan is back under the cap). Fixed: the trigger reads the cap
--      `for share`, which conflicts with the revocation's UPDATE row lock, so
--      the two serialise on the clan row.
--
--  ── WHAT ────────────────────────────────────────────────────────────────────
--   · public.save_ancestor — re-declared IN FULL from the 20261229220000 body
--     with the explicit-slot cap guard on the edit path too:
--       insert: the first free slot in 0..99 is used; `v_slot >= v_cap` or no
--               free slot → `P0001 no altar slot is free in this clan`
--       edit:   a supplied `p_slot` at or above `v_cap` → `P0001 altar slot
--               <n> is at or above the clan altar cap (<cap>)`; `p_slot` null
--               keeps the current slot (a tablet already at an index above a
--               lowered cap can still be renamed)
--   · public.enforce_ancestor_cap() — re-declared IN FULL from the
--     20261003085500 body with `for share` on the `clans` row read.
--
--  ── HOW / sequencing ────────────────────────────────────────────────────────
--  `create or replace function` keeps each function's existing ACL, comment and
--  the `ancestors_enforce_cap` trigger binding (the trigger names the function):
--  `enforce_ancestor_cap` stays revoked from anon / authenticated / service_role
--  / public (20261003091500_revoke_trigger_function.sql) and `save_ancestor`
--  keeps authenticated EXECUTE (20261004091500_rpc_app_surface.sql). No table,
--  column, constraint, index or row changes. Version 20261230120000 sorts after
--  20261229240000_play_revocation_slots.sql, so it is the latest body of both
--  functions.
--
--  Verified by supabase/tests/play_slots.sql S14 and
--  supabase/checks/play-rail-check.ts §4d.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══ 1 · save_ancestor — the slot cap applies to edit as well as create ════
create or replace function public.save_ancestor(
  p_clan_id      uuid,
  p_surname      text,
  p_given_name   text     default null,
  p_relationship text     default null,
  p_slot         smallint default null,
  p_ancestor_id  uuid     default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := auth.uid();
  v_role public.clan_role;
  v_slot smallint := p_slot;
  v_cap  smallint;
  v_row  public.ancestors;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_clan_id is null then
    raise exception 'clan_id is required' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_surname, ''))) not between 1 and 20 then
    raise exception 'surname must be 1..20 characters' using errcode = '22023';
  end if;

  v_role := public.clan_role_of(p_clan_id);
  if v_role is null then
    raise exception 'the caller is not a member of clan %', p_clan_id using errcode = '42501';
  end if;
  if v_role not in ('head', 'co_head', 'elder') then
    raise exception 'members may not add or edit tablets' using errcode = '42501';
  end if;

  select ancestor_cap into v_cap from public.clans where id = p_clan_id;

  if p_ancestor_id is null and v_slot is null then
    select s into v_slot
      from generate_series(0, 99) s
     where not exists (
             select 1 from public.ancestors a
              where a.clan_id = p_clan_id and a.slot = s and a.archived_at is null
           )
     order by s
     limit 1;
  end if;

  if p_ancestor_id is null and (v_slot is null or v_slot >= v_cap) then
    raise exception 'no altar slot is free in this clan' using errcode = 'P0001';
  end if;

  if p_ancestor_id is not null and v_slot is not null and v_slot >= v_cap then
    raise exception 'altar slot % is at or above the clan altar cap (%)', v_slot, v_cap
      using errcode = 'P0001';
  end if;

  if v_slot is not null and exists (
    select 1 from public.ancestors
     where clan_id = p_clan_id and slot = v_slot and archived_at is null
       and (p_ancestor_id is null or id <> p_ancestor_id)
  ) then
    raise exception 'altar slot % is already taken', v_slot using errcode = '23505';
  end if;

  if p_ancestor_id is null then
    insert into public.ancestors (clan_id, surname, given_name, relationship, slot)
    values (
      p_clan_id, btrim(p_surname),
      nullif(btrim(coalesce(p_given_name, '')), ''),
      nullif(btrim(coalesce(p_relationship, '')), ''),
      v_slot
    )
    returning * into v_row;
  else
    update public.ancestors
       set surname      = btrim(p_surname),
           given_name   = nullif(btrim(coalesce(p_given_name, '')), ''),
           relationship = nullif(btrim(coalesce(p_relationship, '')), ''),
           slot         = coalesce(v_slot, slot)
     where id = p_ancestor_id and clan_id = p_clan_id
     returning * into v_row;
    if not found then
      raise exception 'tablet % is not in clan %', p_ancestor_id, p_clan_id
        using errcode = '42501';
    end if;
  end if;

  return jsonb_build_object(
    'ancestor_id', v_row.id, 'clan_id', v_row.clan_id,
    'surname', v_row.surname, 'given_name', v_row.given_name,
    'relationship', v_row.relationship, 'slot', v_row.slot
  );
end;
$$;

-- ═══ 2 · enforce_ancestor_cap — lock the clan row against a cap change ══════
create or replace function public.enforce_ancestor_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  live_count int;
  cap        smallint;
begin
  if new.archived_at is not null then
    return new;                      -- archiving never trips the cap
  end if;

  select ancestor_cap into cap
    from public.clans where id = new.clan_id
     for share;
  if cap is null then
    raise exception 'clan % does not exist', new.clan_id;
  end if;

  select count(*) into live_count
  from public.ancestors
  where clan_id = new.clan_id
    and archived_at is null
    and id is distinct from new.id;   -- ignore the row being updated

  if live_count >= cap then
    raise exception 'clan % is at its ancestor cap (%)', new.clan_id, cap
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;
