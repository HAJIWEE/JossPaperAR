/**
 * clan-slots.ts — the pure rules of the purchasable ancestor slots (SCRUM-47).
 *
 * ── MIRRORS OF THE DATABASE ──────────────────────────────────────────────────
 * | here | source of truth |
 * |---|---|
 * | `SLOT_PRODUCT_ID` / `SLOT_PRODUCT_SLOTS` | `public.play_products` seed `slot_1` (migration 20261229220000_play_slots.sql) |
 * | `SLOT_CAP_MAX` | `clans.ancestor_cap` CHECK `between 1 and 100`, `c_slot_cap_max` in `grant_play_purchase` |
 * | buyer rule (`hasHeadPower`) | `grant_play_purchase`: `clan_members.role in ('head','co_head')` |
 * | `FREE_ANCESTOR_CAP` | `clans.ancestor_cap` default 10 (`ANCESTOR_CAP` in `ancestor-sheet.ts`) |
 *
 * `check:play` §4c pins the migration side; `check:lib` §23 pins the pure functions.
 */

import { ANCESTOR_CAP } from './ancestor-sheet.ts';
import { hasHeadPower, type ClanRole } from './clan-roles.ts';

/** The Play one-time product that grants one ancestor slot (`play_products.product_id`). */
export const SLOT_PRODUCT_ID = 'slot_1';
/** How many slots `slot_1` grants (`play_products.slots`). */
export const SLOT_PRODUCT_SLOTS = 1;
/** The ceiling on `clans.ancestor_cap` (`between 1 and 100`). */
export const SLOT_CAP_MAX = 100;

/** Why a head-power member cannot buy a slot right now. `null` = they can. */
export type SlotBuyRefusal = 'not_clan_head' | 'slot_cap_reached' | null;

/**
 * Mirrors the two named refusals in `grant_play_purchase`:
 *   not_clan_head    42501 — the caller is not head or co-head of a clan
 *   slot_cap_reached P0001 — the cap + the product's slots would pass 100
 */
export function slotBuyRefusal(role: ClanRole | null | undefined, cap: number): SlotBuyRefusal {
  if (!hasHeadPower(role)) return 'not_clan_head';
  if (cap + SLOT_PRODUCT_SLOTS > SLOT_CAP_MAX) return 'slot_cap_reached';
  return null;
}

/** The clan cap after a slot purchase — mirrors `ancestor_cap + play_products.slots`. */
export function capAfterSlotPurchase(cap: number, slots: number = SLOT_PRODUCT_SLOTS): number {
  return Math.min(cap + slots, SLOT_CAP_MAX);
}

/** The cap a clan starts with — `clans.ancestor_cap` default 10, the free ceiling. */
export const FREE_ANCESTOR_CAP = ANCESTOR_CAP;
