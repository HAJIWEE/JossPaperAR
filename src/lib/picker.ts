/**
 * The offerings picker's rules — `EN · 2e Offerings picker` (SCRUM-149).
 *
 * Every catalogue item except composed offerings is shown; an item not owned is drawn as
 * unavailable, not hidden. The catalogue wins over the board's item list: `domain/catalogue.ts` is
 * code-owned and the server re-reads it on every burn.
 *
 * ⚠️ The Wealth Bundle (a composed offering) must not appear at all — not as a disabled card.
 */

import { OFFERINGS, type Offering, type OfferingCode } from '../domain/catalogue.ts';
import { baseValueOf } from '../domain/catalogue.ts';
import type { Inventory } from './offerings-api.ts';

/** Geometry, in **board px** (`EN · 2e`, 390×844) — the same 2×3 grid as Collection. */
export const PICKER = {
  /** `note · collection` — 24,96 342×34. The board's own words, which explain the whole screen. */
  note: { y: 96 },
  card: { w: 165, h: 170, radius: 14, xs: [20, 197] as const, ys: [168, 350, 532] as const },
  /** `art · …` sits 12 below the card top (the board's `art · Joss Stack` is at y 180 in a card at 168). */
  art: { w: 110, h: 80, top: 12 },
  name: { dy: 100 },
  meta: { dy: 120 },
  text: { dx: 10, w: 145 },
} as const;

export interface PickerCell {
  readonly code: OfferingCode;
  readonly offering: Offering;
  /** ⚠️ `qty > 0` — the ONE thing that decides whether this card can be chosen. */
  readonly owned: boolean;
  readonly qty: number;
}

/**
 * Every **standard offering ITEM**, with what the caller owns.
 *
 * ⚠️ **The list is the CATALOGUE, not the inventory.** A picker built from the inventory would hide
 * every item the player has not bought — so the screen would show an empty grid to a new player and
 * say nothing about what exists. The board draws the unowned state for exactly this reason.
 *
 * Composed offerings are filtered out: the Wealth Bundle has `composedOf`, the server never writes
 * a `wealth_bundle` inventory row, and migration `20261107120000` set its `burnable = false`.
 * `submit_burn` still refuses a non-burnable code — the server's backstop.
 */
export function pickerGrid(inventory: Inventory): readonly PickerCell[] {
  return OFFERINGS.filter((offering) => offering.composedOf === undefined).map((offering) => {
    const raw = inventory[offering.code];
    const qty = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 0;
    return { code: offering.code, offering, owned: qty > 0, qty: qty > 0 ? qty : 0 };
  });
}

/** ⚠️ The card's meta line: the item's **redemption base**, which is what a burn is worth. */
export function pickerBase(offering: Offering): number {
  return baseValueOf(offering.price);
}

/** ⚠️ True when the caller owns nothing at all — the screen says so rather than showing 5 dead cards. */
export function ownsNothing(inventory: Inventory): boolean {
  return Object.values(inventory).every((q) => !(typeof q === 'number' && q > 0));
}
