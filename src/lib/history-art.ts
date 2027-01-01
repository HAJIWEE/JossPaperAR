/**
 * history-art.ts — the History screen's tile mapper (SCRUM-243).
 *
 * Turns a raw `OfferingRow` into a tile kind so `history.tsx` renders the right
 * thing per row without branching on raw data:
 *
 *   · `OfferingArt` — a catalogue burn. The bundled raster for the item code, in a
 *     neutral well. No signed URL, no storage call.
 *   · `photoGone` — a photo burn whose styled object key cannot be resolved
 *     (`photo_path` is null, or the signed URL came back failed). The row still
 *     shows, with a neutral tile and the `hist.photoNoLongerKept` caption.
 *   · `catalogueUnmapped` — a catalogue burn whose item code is not in
 *     `OFFERINGS`. Blank name, neutral tile; the row must not render a letter.
 *
 * ⚠️ `photo_path` alone does NOT prove the sprite still exists — the storage
 * object can be deleted while the `burn` row survives (retention purge). The
 * signed-URL attempt happens at render time and flips a row to `photoGone` on
 * failure. That is why this mapper decides the KIND from the data alone, and
 * `history.tsx` flips the kind when the signed URL fails.
 */

import { OFFERINGS } from '@/domain/catalogue';
import type { OfferingRow } from '@/lib/account-api';

export type TileKind = 'OfferingArt' | 'photoGone' | 'catalogueUnmapped';

export interface TileInput {
  readonly kind: TileKind;
  /** The item code, for catalogue burns. `null` for photo burns. */
  readonly itemCode: string | null;
  /** The styled object key, for photo burns. `null` when gone. */
  readonly photoPath: string | null;
}

/**
 * Map a row to its tile kind.
 *
 * ⚠️ Decision order matters: a catalogue row with a known code is `OfferingArt`;
 * a catalogue row with an UNKOWN code is `catalogueUnmapped` (never `photoGone`);
 * a photo row is `OfferingArt` when it has a path and `photoGone` when it does not.
 */
export function mapTile(row: OfferingRow): TileInput {
  if (row.itemCode !== null && row.itemCode.length > 0) {
    const known = OFFERINGS.some((o) => o.code === row.itemCode);
    return known
      ? { kind: 'OfferingArt', itemCode: row.itemCode, photoPath: null }
      : { kind: 'catalogueUnmapped', itemCode: row.itemCode, photoPath: null };
  }

  if (row.captureId !== null && row.captureId.length > 0 && row.photoPath !== null && row.photoPath.length > 0) {
    return { kind: 'OfferingArt', itemCode: null, photoPath: row.photoPath };
  }

  return { kind: 'photoGone', itemCode: null, photoPath: null };
}
