-- ═══════════════════════════════════════════════════════════════════════════
--  ANCESTOR ALTAR CAP — the edit-path slot rule enforced in the trigger under
--  the clan-row FOR SHARE lock
--  SCRUM-47 · Sprint 6 · kanban card t_c8c8535b (finding raised by
--  security-engineer at gate t_95c389b4 on PR #179, head ce5282f)
--
--  ── WHY ─────────────────────────────────────────────────────────────────────
--  The finding: `save_ancestor`'s edit-path guard compared `v_slot >= v_cap`
--  against an UNLOCKED `select ancestor_cap from public.clans`. A concurrent
--  `record_play_revocation` (20261229240000_play_revocation_slots.sql, which
--  lowers the cap and locks the clan row `for update`) can commit between that
--  read and the write, so a tablet edit could land at a slot index at or above
--  the lowered cap.
--
--  Why the suggested fix was NOT taken: locking the cap read `for share` inside
--  `save_ancestor` takes the `clans` row lock BEFORE the `ancestors` row write.
--  `delete_my_data` (20261227150000_delete_my_data_couplet_inscriptions.sql:120
--  deletes the founded clans' `ancestors` rows, :135 deletes the `clans` rows)
--  takes those two in the OPPOSITE order — the inversion is a deadlock cycle
--  (one transaction holds the clan row and waits for a tablet row; the other
--  holds that tablet row and waits for the clan row).
--
--  What this migration does instead: the same rule is enforced inside
--  `enforce_ancestor_cap()`, the BEFORE INSERT OR UPDATE trigger on
--  `public.ancestors`, which already reads `clans.ancestor_cap` `for share`
--  (re-declared in full below; merge-lane fix `t_c722744e` left PR #179's
--  20261230120000 declaring only `save_ancestor`). The trigger's FOR SHARE conflicts
--  with `record_play_revocation`'s FOR UPDATE, so an edit blocks until the
--  cap-lowering transaction commits and then reads the NEW cap. The lock order
--  is unchanged — the `ancestors` row lock first, then the `clans` row share
--  lock — so no lock-order inversion is added, and the rule now holds for every
--  writer of `public.ancestors`, not only the RPC.
--
--  ── WHAT ────────────────────────────────────────────────────────────────────
--   · public.enforce_ancestor_cap() — re-declared IN FULL. It is the complete
--     and only latest body of the trigger: the `for share` on the `clans` read
--     is part of this file's own declaration (PR #179's
--     20261230120000 no longer re-declares the trigger, merge-lane fix
--     `t_c722744e`) plus one new rule on the UPDATE path:
--       TG_OP = 'UPDATE' and the slot CHANGED and `new.slot >= cap`
--         → `P0001 altar slot <n> is at or above the clan altar cap (<cap>)`
--     A slot that does NOT change (a rename, `p_slot` null keeps the current
--     slot) still passes at an index above a lowered cap. The insert path, the
--     `live_count >= cap` count check (`23514`) and the `for share` read are
--     unchanged.
--   No table, column, constraint, index, trigger or ACL change.
--
--  ── HOW / sequencing ────────────────────────────────────────────────────────
--   `create or replace function` keeps the function's existing ACL (revoked
--   from public / anon / authenticated / service_role since
--   20261003091500_revoke_trigger_function.sql) and the `ancestors_enforce_cap`
--   trigger binding. Version 20261230130000 sorts after
--   20261230120000_play_slots_hardening.sql (which declares only
--   `save_ancestor`) and after 20261229240000, so it is the latest definition
--   of `enforce_ancestor_cap()` in any apply order.
--   The RPC-level fast-fail guard in 20261230120000 (`p_ancestor_id` set and an
--   explicit `p_slot >= v_cap` → the same message and errcode) is NOT
--   re-declared here; it and this trigger rule raise the identical P0001.
--
--  Verified by supabase/tests/play_slots_edit_cap.sql (E1–E9) and
--  supabase/checks/play-rail-check.ts §14.
-- ═══════════════════════════════════════════════════════════════════════════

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
    return new;
  end if;

  select ancestor_cap into cap
    from public.clans where id = new.clan_id
     for share;
  if cap is null then
    raise exception 'clan % does not exist', new.clan_id;
  end if;

  if tg_op = 'UPDATE' then
    if new.slot is distinct from old.slot and new.slot >= cap then
      raise exception 'altar slot % is at or above the clan altar cap (%)', new.slot, cap
        using errcode = 'P0001';
    end if;
  end if;

  select count(*) into live_count
  from public.ancestors
  where clan_id = new.clan_id
    and archived_at is null
    and id is distinct from new.id;

  if live_count >= cap then
    raise exception 'clan % is at its ancestor cap (%)', new.clan_id, cap
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;
