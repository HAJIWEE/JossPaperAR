/**
 * couplet-inscription.ts — the rules and the geometry of a user-written couplet
 * inscription (SCRUM-227).
 *
 * The trio: `crown` (the 横批, drawn top-middle), `left` and `right` (the two
 * side scrolls). Length limits: crown 1–4 characters, each scroll 1–7 — the SQL
 * twins are the CHECK constraints of migration 20261227140000 and the
 * moderate-couplet-text Edge Function; `check:lib` §36 ties the three sources.
 *
 * No React Native import — the module is pure data and pure functions.
 */

import { toSimplified } from './zh-script.ts';

/** Maximum characters per piece. */
export const COUPLET_LIMITS = { crown: 4, left: 7, right: 7 } as const;

/** The characters an inscription may contain: CJK ideographs, CJK + fullwidth
 * punctuation, Latin letters and digits, the two quote pairs, the ellipsis and
 * the space. The Edge Function carries the identical pattern. */
export const INSCRIPTION_CHAR_PATTERN =
  /^[\u0020\u0041-\u005A\u0061-\u007A\u0030-\u0039\u2018-\u201D\u2026\u3000-\u303F\u4E00-\u9FFF\uFF01-\uFF60]+$/;

/** One user's inscription: the trio's three texts. */
export interface CoupletInscription {
  readonly crown: string;
  readonly left: string;
  readonly right: string;
}

/** Which piece of the trio a slot draws. */
export type InscriptionRole = keyof CoupletInscription;

/** The role a couplet piece plays in its slot; `undefined` for any other slot. */
export function inscriptionRoleForSlot(slot: string): InscriptionRole | undefined {
  if (slot === 'top_middle') return 'crown';
  if (slot === 'side_left') return 'left';
  if (slot === 'side_right') return 'right';
  return undefined;
}

/** Trim, then map traditional forms to simplified (the SCRUM-95 direction). */
export function normalizeInscription(text: string): string {
  return toSimplified(text.trim());
}

/**
 * True when `text` holds at least one character and every character is within
 * `INSCRIPTION_CHAR_PATTERN`. Per-piece length limits are `COUPLET_LIMITS`,
 * enforced by the Edge Function and the migration's CHECK constraints.
 */
export function isInscriptionCharsetValid(text: string): boolean {
  return text.length >= 1 && INSCRIPTION_CHAR_PATTERN.test(text);
}

/** One character cell of the text layer, in the motif's own box units. */
export interface InscriptionCell {
  readonly char: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fontSize: number;
  /** Token key chosen for the cell's local background: `ink` over a gold panel,
   * `paper` over the cinnabar body. */
  readonly color: 'ink' | 'paper';
}

/** The panel geometry of one couplet piece, for the text layer. */
export interface InscriptionLayoutSpec {
  /** The piece's gold panels — the characters snap onto them when the count matches. */
  readonly panels: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[];
  /** The region the characters divide when the count does not match the panels. */
  readonly region: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  /** The largest font size a cell may use. */
  readonly fontCap: number;
}

/** `decor · couplet (side-left)` — the four gold panels of `COUPLET_SCROLL` (41 × 160). */
export const SCROLL_INSCRIPTION_LAYOUT: InscriptionLayoutSpec = {
  panels: [
    { x: 12.3, y: 22.6, w: 16.4, h: 20.5 },
    { x: 12.3, y: 53.3, w: 16.4, h: 20.5 },
    { x: 12.3, y: 84.1, w: 16.4, h: 20.5 },
    { x: 12.3, y: 114.9, w: 16.4, h: 20.5 },
  ],
  region: { x: 12.3, y: 22.6, w: 16.4, h: 112.8 },
  fontCap: 14,
};

/** `decor · 横批 (top-middle)` — the three gold panels of `COUPLET_CROWN` (141 × 40). */
export const CROWN_INSCRIPTION_LAYOUT: InscriptionLayoutSpec = {
  panels: [
    { x: 28.2, y: 12.9, w: 23.5, h: 14.1 },
    { x: 58.8, y: 12.9, w: 23.5, h: 14.1 },
    { x: 89.3, y: 12.9, w: 23.5, h: 14.1 },
  ],
  region: { x: 4.7, y: 4.7, w: 131.6, h: 30.6 },
  fontCap: 14,
};

function colorFor(centerY: number, spec: InscriptionLayoutSpec): 'ink' | 'paper' {
  const onPanel = spec.panels.some((p) => centerY >= p.y && centerY <= p.y + p.h);
  return onPanel ? 'ink' : 'paper';
}

/**
 * The character cells of `text` over one couplet piece.
 *
 * A count equal to the panel count snaps one character per panel; any other
 * count divides the region evenly (vertically for the tall scroll, horizontally
 * for the wide crown). Each cell's color follows its local background.
 */
export function inscriptionCells(
  text: string,
  spec: InscriptionLayoutSpec,
): readonly InscriptionCell[] {
  const chars = [...text];
  const n = chars.length;
  if (n === 0) return [];

  if (n === spec.panels.length) {
    return chars.map((char, i) => {
      const p = spec.panels[i];
      const centerY = p.y + p.h / 2;
      return {
        char,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        fontSize: Math.min(p.w, p.h) * 0.78,
        color: colorFor(centerY, spec),
      };
    });
  }

  if (spec.region.h > spec.region.w) {
    const cellH = spec.region.h / n;
    return chars.map((char, i) => {
      const y = spec.region.y + cellH * i;
      const centerY = y + cellH / 2;
      return {
        char,
        x: spec.region.x,
        y,
        w: spec.region.w,
        h: cellH,
        fontSize: Math.min(spec.region.w * 0.78, cellH * 0.78, spec.fontCap),
        color: colorFor(centerY, spec),
      };
    });
  }

  const cellW = spec.region.w / n;
  return chars.map((char, i) => {
    const x = spec.region.x + cellW * i;
    const centerY = spec.region.y + spec.region.h / 2;
    return {
      char,
      x,
      y: spec.region.y,
      w: cellW,
      h: spec.region.h,
      fontSize: Math.min(cellW * 0.78, spec.region.h * 0.78, spec.fontCap),
      color: colorFor(centerY, spec),
    };
  });
}