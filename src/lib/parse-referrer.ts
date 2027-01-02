/**
 * parseReferrerCode — PURE, no native module, no React, no network.
 *
 * Extracted into its own file so `node src/lib/checks/deep-linking.ts` can
 * exercise it on plain Node 22 without dragging in `expo-application`
 * (whose build imports `expo-modules-core`, which only exists in an Expo
 * runtime, not in a bare Node process).
 */

import { normaliseClanCode } from './invites.ts';

/**
 * The Play referrer prefix this app uses, chosen so a referral is unambiguous:
 * the store URL is `...&referrer=code%3D{CODE}`, and Play hands back the value
 * with ONE layer of URL encoding removed, so it arrives as `code=ABCDEFGH`.
 */
const REFERRER_PREFIX = 'code=';

/**
 * Extract the invite code from a Play install referrer string.
 *
 * The value may arrive in one of these shapes, because Play returns whatever the
 * `referrer` parameter was set to with one layer of decoding:
 *
 *   1. `code=ABCDEFGH` — the canonical shape we emit from `_redirects`
 *   2. `utm_source=...&code=ABCDEFGH` — a richer referrer (parses as query string)
 *   3. A URL-encoded wrapper of any of the above (`code%3DABCDEFGH`) — one layer
 *      of decoding is applied by Play before the app sees it, and again here if
 *      the value still arrives encoded.
 *
 * Returns null rather than guessing. A malformed code is refused, not trimmed.
 */
export function parseReferrerCode(referrer: string): string | null {
  if (typeof referrer !== 'string') return null;
  const trimmed = referrer.trim();
  if (trimmed.length === 0) return null;

  // Direct: `code=ABCDEFGH` or `utm_source=x&code=ABCDEFGH`
  const direct = readCodeFromQuery(trimmed);
  if (direct) return direct;

  // One layer of URL encoding on the whole value (defensive: some paths arrive
  // double-encoded)
  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded !== trimmed) {
      const nested = readCodeFromQuery(decoded);
      if (nested) return nested;
    }
  } catch {
    // not percent-encoded: fall through
  }

  // The value is the bare code with no prefix (defensive — some Play paths)
  const bare = normaliseClanCode(trimmed);
  if (bare) return bare;

  return null;
}

/** Read `code` out of a query string, if it is present and valid. */
function readCodeFromQuery(query: string): string | null {
  const match = new RegExp(`(?:^|[?&])${REFERRER_PREFIX}([A-Za-z0-9]{${8}})(?![A-Za-z0-9_-])`).exec(query);
  if (!match) return null;
  return normaliseClanCode(match[1]);
}