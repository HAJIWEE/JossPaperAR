-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR ALTAR SLOT CAP — the slot-index rule enforced on direct writes by
--  its own BEFORE INSERT OR UPDATE trigger
--  SCRUM-47 · Sprint 6 · kanban card t_9ed332e2 (P4 finding raised by
--  security-engineer at gate t_a11df579 on PR #182, head 7a36f2e)
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  `public.ancestors` is directly writable by an authenticated elder / head /
--  co_head (RLS policies `ancestors_insert_elder` and
--  `ancestors_update_elder`, 20261004091500_rpc_app_surface.sql). On main the
--  only database rule that looks at the slot INDEX is the `live_count >= cap`
--  count check in `enforce_ancestor_cap()`: a direct
--    insert into public.ancestors (clan_id, surname, slot)
--    values (<clan>, 'DirectHigh', 50)
--  with cap 10 and one live row passes it (9 < 10) and places a tablet at slot
--  50 while the clan cap is 10. Measured 2026-12-30 on an isolated stack reset
--  to main's migrations: ADMITTED — while the same insert through
--  `save_ancestor` is refused `P0001 no altar slot is free in this clan`. A
--  direct UPDATE that moves a tablet to a slot at or above the cap is admitted
--  for the same reason.
--
--  Severity P4, placement / data-quality only: the count cap (`live_count >=
--  cap`, 23514) still holds, no row is destroyed, no paid lever is bypassed,
--  the accepted post-lowering state (a live tablet at an index >= cap) is
--  reachable sequentially after any cap lowering, and the app writes ancestors
--  only through the `save_ancestor` RPC (src/lib/clan-api.ts) — so this needs a
--  hand-crafted PostgREST call by an authenticated elder of the clan.
--
--  ⚠️ WHY ITS OWN FUNCTION AND NOT ANOTHER `create or replace` OF
--  `enforce_ancestor_cap()`: two migrations re-declare that function
--  IN FULL — 20261230120000_play_slots_hardening.sql (PR #179, still open, the
--  `for share` cap read) and 20261230130000_play_slots_edit_cap_lock.sql
--  (PR #182, merged as fcb1793, the UPDATE-path slot rule). A definition
--  written here would be overwritten the moment either of those files is
--  applied AFTER this one — and `supabase db push` applies pending migrations
--  in version order, so an older pending prefix lands after a newer applied
--  one. That is not hypothetical: with 20261230130000 already applied, applying
--  20261230120000 strips the UPDATE-path slot rule back out of
--  `enforce_ancestor_cap()` (measured 2026-12-30 — PR #182's own suite
--  supabase/tests/play_slots_edit_cap.sql goes red at E1b, while
--  supabase/tests/ancestor_slot_cap.sql stays green on the separate trigger).
--  A separate function and trigger is order-independent: no `create or replace`
--  of `enforce_ancestor_cap()` can remove it. While 20261230130000 is the
--  latest body the UPDATE half is also enforced there with the identical
--  message and SQLSTATE; triggers fire in name order
--  (`ancestors_enforce_cap` before `ancestors_slot_cap_guard`), so the two
--  agree rather than conflict.
--
--  ── WHAT ────────────────────────────────────────────────────────────────────
--   · public.enforce_ancestor_slot_cap() — BEFORE INSERT OR UPDATE trigger fn
--     · `new.archived_at is not null` → return new (archiving never trips)
--     · reads `clans.ancestor_cap` `for share` — serialises against
--       `record_play_revocation`'s `for update` on the clan row, the cap-lowering
--       transaction
--     · missing clan → `clan <id> does not exist`
--     · a legal slot index (`0..99`) at or above the cap → `P0001`
--       `altar slot <n> is at or above the clan altar cap (<cap>)`
--       on INSERT, and on an UPDATE that CHANGES `slot`. An UPDATE that keeps
--       the slot (a rename, `p_slot` null) still passes at an index above a
--       lowered cap; a move to a slot below the cap passes.
--     · a slot outside `0..99` is left to `ancestors_slot_check` (23514) — the
--       column CHECK still owns the range, unchanged
--   · trigger `ancestors_slot_cap_guard` on public.ancestors
--   · EXECUTE revoked from anon / authenticated / service_role / public, as for
--     every trigger function in `public` (20261003091500_revoke_trigger_function.sql)
--   The `live_count >= cap` count check (23514), `ancestors_slot_check`, the
--   `ancestors_live_slot_uniq` index and every existing trigger, table, column
--   and policy are unchanged. No RPC is re-declared.
--
--  ── WHEN / sequencing ───────────────────────────────────────────────────────
--  Version 20261230140000 sorts after every migration on main
--  (20261230130000) and after the pending 20261230120000 (PR #179), so a fresh
--  `db reset` lands it last. Lock order is
--  unchanged: the `ancestors` row lock first (BEFORE trigger on the row being
--  written), then the `clans` row share lock — the order `enforce_ancestor_cap()`
--  takes since 20261230120000.
--
--  Verified by supabase/tests/ancestor_slot_cap.sql (T1–T12, 43 assertions).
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
    elsif new.slot is distinct from old.slot and new.slot >= cap then
      raise exception 'altar slot % is at or above the clan altar cap (%)', new.slot, cap
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_ancestor_slot_cap() from anon;
revoke execute on function public.enforce_ancestor_slot_cap() from authenticated;
revoke execute on function public.enforce_ancestor_slot_cap() from service_role;
revoke execute on function public.enforce_ancestor_slot_cap() from public;

comment on function public.enforce_ancestor_slot_cap() is
  'TRIGGER function on public.ancestors — refuses a tablet at a slot index at or above clans.ancestor_cap on INSERT or on an UPDATE that changes slot (P0001). Triggers fire as the table owner, so no EXECUTE grant is needed. Kept revoked so it cannot be invoked as an RPC endpoint.';

drop trigger if exists ancestors_slot_cap_guard on public.ancestors;

create trigger ancestors_slot_cap_guard
  before insert or update on public.ancestors
  for each row execute function public.enforce_ancestor_slot_cap();
