-- ═══════════════════════════════════════════════════════════════════════════
--  YOU MAY ONLY WEAR WHAT YOU OWN — THE INVENTORY RULE MOVES INTO THE POLICY
--  SCRUM-262 · pen test 2026-11-29 · 🟠 monetisation bypass
--
-- ── THE DEFECT ──────────────────────────────────────────────────────────────
-- `equip_decoration(p_slot, p_item_code)` (20261004091500:642) validates the
-- slot, the catalogue, the slot CATEGORY and — crucially —
-- `inventory.qty >= 1`, raising `42501 'decoration % is not owned'`.
--
-- But that function is **SECURITY INVOKER**, so it relies on RLS for its writes,
-- and the policies it relies on checked identity only:
--
--     with check (user_id = auth.uid())
--
-- ⇒ the ownership check was ADVISORY. A client could skip the RPC entirely:
--
--     POST /rest/v1/equipped_decorations
--     { "user_id": "<me>", "slot": "top_left", "item_code": "<any priced code>" }
--
-- The row wears instantly (the client reads this table directly —
-- src/lib/decorations.ts:80), and `decorations_catalog_read USING (true)`
-- hands the attacker every valid code. **A paid cosmetic for free.**
--
-- ── WHY THE RULE GOES IN THE POLICY, NOT BACK INTO THE RPC ─────────────────
-- Dropping the policies would break `equip_decoration` itself (INVOKER needs
-- them). Making the RPC SECURITY DEFINER would work but leaves this table
-- directly writable, which is the hole. So the predicate moves to where the
-- write actually lands — RLS — and the RPC keeps working unchanged.
--
-- ⚠️ `inventory` has RLS ON with `inventory_select_own (user_id = auth.uid())`,
-- so this EXISTS sees only the caller's own rows by construction: it cannot be
-- used to probe somebody else's inventory.
-- ═══════════════════════════════════════════════════════════════════════════

drop policy if exists equipped_insert_own on public.equipped_decorations;
create policy equipped_insert_own on public.equipped_decorations
  for insert to authenticated
  with check (
    user_id = auth.uid()
    -- ⚠️ THE RULE: the decoration must be in the caller's inventory, at qty ≥ 1.
    and exists (
      select 1
        from public.inventory i
       where i.user_id = auth.uid()
         and i.item_code = equipped_decorations.item_code
         and i.qty >= 1
    )
  );

drop policy if exists equipped_update_own on public.equipped_decorations;
create policy equipped_update_own on public.equipped_decorations
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    -- ⚠️ Same rule on the UPDATE path: you cannot SWAP in a decoration you do not
    -- own either. Fixing only the INSERT would move the defect one command over.
    and exists (
      select 1
        from public.inventory i
       where i.user_id = auth.uid()
         and i.item_code = equipped_decorations.item_code
         and i.qty >= 1
    )
  );

comment on policy equipped_insert_own on public.equipped_decorations is
  'Insert requires the decoration to be in the caller''s inventory at qty >= 1, so the equip_decoration RPC''s ownership check cannot be bypassed by writing this table directly (SCRUM-262).';
comment on policy equipped_update_own on public.equipped_decorations is
  'Update requires the NEW item_code to be owned by the caller — the same rule as INSERT, so swapping in an unowned decoration is refused too (SCRUM-262).';
