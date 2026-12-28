/**
 * The offering art — five raster cut-outs, one per standard item, keyed by catalogue code
 * (SCRUM-150). Regenerated in the Path C style (`fal-ai/nano-banana-2`, stage ④ cutout
 * `fal-ai/birefnet/v2`) so they match the low-poly look rather than the flat Penpot vectors.
 *
 * ⚠️ The art cannot be recoloured and does not scale losslessly (~2.4 MB of bundled assets).
 * Boxes and fit live in `lib/offering-art.ts` (pure); `check:lib` §29 reads each PNG's IHDR to
 * prove the sizes still agree.
 */

import { Image, type ImageSourcePropType } from 'react-native';

import type { OfferingCode } from '@/domain/catalogue';
import { artSize, fitArt } from '@/lib/offering-art';

/**
 * ⚠️ **STATIC `require`s, one per code.** Metro resolves these at BUILD time, so a computed path
 * (`require(\`…/${code}.png\`)`) bundles nothing and fails only on a device — which is why this is a
 * literal map and why §29 asserts every catalogue code has an entry.
 */
const ART: Record<OfferingCode, ImageSourcePropType> = {
  joss_paper_stack: require('../../assets/offerings/joss_paper_stack.png'),
  gold_bar: require('../../assets/offerings/gold_bar.png'),
  smartphone: require('../../assets/offerings/smartphone.png'),
  house: require('../../assets/offerings/house.png'),
  wealth_bundle: require('../../assets/offerings/wealth_bundle.png'),
};

/** ⚠️ Every code the catalogue ships — the ONE list, so a sixth item cannot be half-wired. */
export function artCodes(): readonly OfferingCode[] {
  return Object.keys(ART) as OfferingCode[];
}

/**
 * The illustration for a catalogue code, contained in the box the caller gives.
 *
 * ⚠️ `resizeMode="contain"`, never `cover`: the aspects differ (0.50 for the phone against 1.44 for
 * the bundle), so `cover` would crop the tall one and letterbox nothing. ⚠️ And **no
 * `backgroundColor`** — the cut-out's whole value is its transparency, and a background behind it
 * paints the pixels stage ④ just removed (the defect `check:sprite` exists for).
 */
export function OfferingArt({
  code,
  boxW,
  boxH,
}: {
  code: OfferingCode;
  boxW: number;
  boxH: number;
}) {
  const { width, height } = fitArt(code, boxW, boxH);
  return <Image source={ART[code]} style={{ width, height }} resizeMode="contain" accessibilityIgnoresInvertColors />;
}

/** ⚠️ The art's own box, re-exported so callers do not reach into the lib for it. */
export { artSize };
