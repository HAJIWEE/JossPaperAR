-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR ALTAR SLOT CAP — the slot-index rule extended to the UNARCHIVE and
--  CLAN-CHANGE transitions of an existing tablet
--  SCRUM-47 · Sprint 6 · kanban card t_302873f3
--  (P4 finding raised by code-reviewer at gate t_074da465 on PR #188, head
--  e828bc5dda7eb420d41c727624567e532d6779ba — source card t_718fc625)
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  `20261230140000_ancestor_slot_cap_guard.sql` (merged as f51a350) closed the
--  single-statement direct INSERT and the changed-slot UPDATE, but two adjacent
--  direct-write paths still placed a LIVE tablet at a slot index at or above
--  `clans.ancestor_cap` with one statement each:
--
--   1. Archived insert → unarchive, slot unchanged.
--        insert into public.ancestors (clan_id, surname, slot, archived_at)
--        values (<clan>, 'ArchHigh', 50, now());          -- admitted (archived)
--        update public.ancestors set archived_at = null
--         where clan_id = <clan> and surname = 'ArchHigh'; -- admitted
--      The unarchive UPDATE has `new.slot is distinct from old.slot` false, so
--      the slot rule was never entered; the count cap saw 1 < 10.
--
--   2. Cross-clan move, slot unchanged. For an authenticated user who is an
--      elder of BOTH clans, a live tablet at slot 50 in a cap-100 clan:
--        update public.ancestors set clan_id = <cap-10 clan>
--         where clan_id = <cap-100 clan> and surname = 'Mover';  -- admitted
--      The slot did not change, so the slot rule was never entered; the count
--      cap read the NEW clan and saw 1 < 10. (RLS `ancestors_update_elder`
--      requires the caller's role in the OLD clan and, WITH CHECK, in the NEW
--      clan — so an elder of both is the caller class measured here.)
--
--  Measured 2026-12-30 on the local stack with `20261230140000` applied inside
--  a rolled-back transaction, `set role authenticated` as an elder, cap 10:
--  probe 1 → `ArchHigh | slot 50 | live t` at cap 10; probe 2 → `Mover |
--  slot 50 | live t` in the cap-10 clan.
--
--  Severity P4, placement / data-quality only (same reasoning as the source
--  finding): the count cap (`live_count >= cap`, `23514`) still holds, no row is
--  destroyed, no paid lever is bypassed, the accepted post-lowering state (a
--  live tablet at an index >= cap) is reachable sequentially after any cap
--  lowering, and the app writes ancestors only through the `save_ancestor` RPC
--  (`src/lib/clan-api.ts`).
--
--  ── WHAT ────────────────────────────────────────────────────────────────────
--   · public.enforce_ancestor_slot_cap() — re-declared IN FULL (same signature,
--     same trigger binding, same `security definer` + `set search_path =
--     public`). The rule now refuses a legal slot index (`0..99`) at or above
--     the NEW clan's cap (`P0001 altar slot <n> is at or above the clan altar
--     cap (<cap>)`) whenever
--       TG_OP = 'INSERT',
--       OR the slot CHANGED,
--       OR the row was ARCHIVED and is becoming live (`old.archived_at is not
--          null`, the unarchive transition),
--       OR the clan CHANGED (`new.clan_id is distinct from old.clan_id`, the
--          cross-clan move).
--     `new.archived_at is not null` still returns early, so archiving a tablet
--     above a lowered cap never trips the rule. A plain rename of a live tablet
--     above a lowered cap (slot, archived_at AND clan_id unchanged) is still
--     admitted — that row is the accepted post-revocation state.
--   · The cap is the `clans.ancestor_cap` of `new.clan_id`, read `for share`
--     (unchanged: serialises against `record_play_revocation`'s `for update` on
--     the clan row — the cap-lowering transaction).
--   · A slot outside `0..99` is still left to `ancestors_slot_check` (`23514`).
--   · The what-only `comment on function` is re-stated to match the new rule.
--   No table, column, constraint, index, RLS policy or trigger NAME is changed;
--   no RPC is re-declared; `enforce_ancestor_cap()` is NOT re-declared.
--
--  ⚠️ WHY `enforce_ancestor_cap()` IS LEFT ALONE: two migrations re-declare that
--  function IN FULL — 20261230120000_play_slots_hardening.sql (PR #179, still
--  open) and 20261230130000_play_slots_edit_cap_lock.sql (PR #182, merged as
--  fcb1793). Its UPDATE-path rule only looks at a changed slot; the extended
--  rule lives in the separate, order-independent trigger function
--  `enforce_ancestor_slot_cap()`, which no `create or replace` of
--  `enforce_ancestor_cap()` can remove. Triggers fire in name order
--  (`ancestors_enforce_cap` before `ancestors_slot_cap_guard`), so both rules
--  apply and the refusals agree (identical message and SQLSTATE).
--
--  ── WHEN / sequencing ───────────────────────────────────────────────────────
--  `20261230140000_ancestor_slot_cap_guard.sql` is merged on main (f51a350) and
--  an applied migration is never edited (AGENTS.md:173), so the extension is a
--  NEW version: `20261230150000` sorts after every migration on main, so a
--  fresh `db reset` applies it last. Lock order is unchanged: the `ancestors`
--  row lock first (BEFORE trigger on the row being written), then the `clans`
--  row share lock.
--
--  Verified by supabase/tests/ancestor_slot_cap.sql (T1–T16).
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.enforce_ancestor_slot_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cap smallint;
begin
  if new.archived_at is not null then
    return new;
  end if;

  select ancestor_cap into cap
    from public.clans where id = new.clan_id
     for share;
  if cap is null then
    raise exception 'clan % does not exist', new.clan_id;
  end if;

  if new.slot between 0 and 99 then
    if tg_op = 'INSERT' then
      if new.slot >= cap then
        raise exception 'altar slot % is at or above the clan altar cap (%)', new.slot, cap
          using errcode = 'P0001';
      end if;
    elsif (new.slot is distinct from old.slot
           or old.archived_at is not null
           or new.clan_id is distinct from old.clan_id)
          and new.slot >= cap then
      raise exception 'altar slot % is at or above the clan altar cap (%)', new.slot, cap
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.enforce_ancestor_slot_cap() is
  'TRIGGER function on public.ancestors — refuses a tablet at a slot index at or above clans.ancestor_cap on INSERT, on an UPDATE that changes slot, on an unarchive (old.archived_at set, new.archived_at null) and on a clan change (P0001). Triggers fire as the table owner, so no EXECUTE grant is needed. Kept revoked so it cannot be invoked as an RPC endpoint.';
