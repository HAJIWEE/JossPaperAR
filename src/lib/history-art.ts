/** History row → tile kind (SCRUM-243).
 *
 * Pure, framework-free, so the mapping is testable without a render. The three
 *  non-monogram outcomes map to what the row draws:
 *    - catalogue  → the item's artwork (OfferingArt)
 *    - photo      → the burned capture's STYLED image, signed URL from one batched call
 *    - photoGone  → the styled artefact no longer exists: an honest fallback icon
 *    - catalogueUnmapped → a code the client does not know: a neutral well
 *
 *  There is deliberately no placeholder-kind for a monogram: a monogram tile is
 *  exactly the placeholder that reappears when an image fails to load, so the
 *  mapper never produces one. Anything unrecognised degrades to
 *  `catalogueUnmapped` / an empty well, never to a glyph.
 */

import type { OfferingCode } from '../domain/catalogue';

export type HistoryTile =
  | { readonly kind: 'catalogue'; readonly code: OfferingCode }
  | { readonly kind: 'catalogueUnmapped' }
  | { readonly kind: 'photo'; readonly photoPath: string }
  | { readonly kind: 'photoGone' };

export const OFFERING_CODES: readonly OfferingCode[] = [
  'joss_paper_stack',
  'gold_bar',
  'smartphone',
  'house',
  'wealth_bundle',
];

export function isOfferingCode(value: string): value is OfferingCode {
  return (OFFERING_CODES as readonly string[]).includes(value);
}

/**
 * Map a History row's server fields to the tile it draws.
 * A catalogue row has `item_code`; a photo row has `capture_id` and may carry a
 * `photo_path`. `photo_path` is the exact `styled` object key from `my_offerings`.
 */
export function historyTile(
  itemCode: string | null,
  photoPath: string | null,
): HistoryTile {
  if (itemCode !== null) {
    return isOfferingCode(itemCode) ? { kind: 'catalogue', code: itemCode } : { kind: 'catalogueUnmapped' };
  }
  if (photoPath !== null && photoPath.length > 0) {
    return { kind: 'photo', photoPath };
  }
  return { kind: 'photoGone' };
}
