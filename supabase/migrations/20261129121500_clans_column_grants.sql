-- ═══════════════════════════════════════════════════════════════════════════
--  A CLAN HEAD EDITS ITS NAME AND CODE — NOT ITS OWN LIMITS
--  SCRUM-265 · pen test 2026-11-29 · 🟡 paid-limit bypass (latent)
--
-- ── THE DEFECT ──────────────────────────────────────────────────────────────
-- `clans.ancestor_cap` is `default 10 check (ancestor_cap between 1 and 100)`
-- and `slice_schema.sql:571` documents it as *"The cap is on the CLAN, default
-- 10 … Raising this is the future monetisation lever (SCRUM-47)"*.
--
-- `clans_update_head` is column-agnostic:
--     for update to authenticated using (is_clan_head(id))
--                                 with check (is_clan_head(id))
--
-- ⇒ a head could simply:
--     PATCH /rest/v1/clans?id=eq.<my clan>   { "ancestor_cap": 100 }
--
-- No RPC, no ladder check, no named error, and nothing logs it. `rename_clan`
-- and `reroll_clan_code` DO go through RPCs that respect this policy — the cap
-- simply never got one.
--
-- ⚠️ Its severity is LATENT, and that is why it is worth closing NOW rather than
-- when SCRUM-47 ships: today the worst case is a clan with 100 tablets instead
-- of 10, but the day the cap is sold, this is a free upgrade for anyone who
-- reads the policy — and it would be found by a player, not by us.
--
-- ── WHY THE GRANT NAMES `code` AS WELL AS `name` ───────────────────────────
-- Both RPCs that legitimately edit a clan are SECURITY INVOKER and rely on this
-- policy, so revoking table-wide UPDATE without re-granting these two columns
-- would break renaming and re-rolling:
--   · `rename_clan`      → `update public.clans set name = …`   (20261008120000:374)
--   · `reroll_clan_code` → `update public.clans set code = …`   (20261004091500:406)
--   · the elder+ invite share → `set code`                      (20261009120000:128)
--
-- ⚠️ `archived_at` is deliberately NOT granted: nothing writes it today
-- (verified: no `archived_at =` assignment anywhere in the migrations), so it is
-- a lifecycle column held by the server.
-- ═══════════════════════════════════════════════════════════════════════════

revoke update on public.clans from public, anon, authenticated;

grant update (name, code) on public.clans to authenticated;

comment on column public.clans.ancestor_cap is
  'The number of LIVE tablets this clan may hold. ⚠️ SERVER-OWNED: not in the client''s UPDATE column grant (SCRUM-265), because raising it is the planned paid lever (SCRUM-47) and a head could otherwise self-grant the maximum of 100.';
