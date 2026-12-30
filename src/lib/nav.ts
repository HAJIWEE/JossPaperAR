/**
 * The navigation bar's destinations and its rules — as data, so a gate can assert them against the
 * real routes. The bar derives the active tab from the path, so the "already on this tab" rule
 * holds on every screen.
 *
 * Dependency-free apart from `profile.ts` (both pure), so `check:lib` can import it without React
 * Native.
 */

import { PROFILE_ROUTE } from './profile.ts';

export const LEAGUE_ROUTE = '/league';
/** ⚠️ The shrine is the index route, so its path is the root — not `/shrine`. */
/** ⚠️ The storefront — SCRUM-150. It was `null` (disabled) until this landed. */
export const STORE_ROUTE = '/store';

export const SHRINE_ROUTE = '/';

export interface NavTab {
  readonly key: string;
  readonly icon: string;
  readonly labelKey: string;
  /**
   * ⚠️ `null` = the screen does not exist yet (Store, SCRUM-150). The tab renders visibly
   * unavailable rather than as a link that 404s.
   */
  readonly route: string | null;
  /**
   * The file that serves `route`, so a gate can check the two things a tab owes the user:
   * **the screen exists**, and **the screen renders the bar**.
   *
   * ⚠️ That second one is the owner's ruling of 2026-11-01 — *"nav bar should be accessible for the
   * 4 options it displays"*. A destination you can reach but cannot leave is a **one-way push**,
   * which is what the bar's League and Profile buttons were while the bar rendered on the shrine
   * alone. ⚠️ `null` here must travel with `route: null`: a tab with a screen but no file is a dead
   * link, and a file but no bar is the one-way push.
   */
  readonly screen: string | null;
}

/**
 * ⚠️ **Store is DISABLED, Profile is LIVE.** Store has no screen and a route that 404s is a defect,
 * not a placeholder. ⚠️ **Profile's screen now exists (SCRUM-151)**, so it became tappable the day it
 * landed — which is exactly what this bar promised: the geometry does not change, only the state.
 *
 * ⚠️ The League tab's `#4` subtext is a RANK (`nav · tab League subtext`, `text.gold`); there is no
 * rank read on this screen yet, so it is not drawn — a static "#4" would be a lie about the user's
 * position.
 */
export const NAV_TABS: readonly NavTab[] = [
  { key: 'shrine', icon: '\u{1F3EE}', labelKey: 'nav.shrine', route: SHRINE_ROUTE, screen: 'index.tsx' },
  { key: 'league', icon: '\u{1F3C6}', labelKey: 'nav.league', route: LEAGUE_ROUTE, screen: 'league.tsx' },
  { key: 'store', icon: '\u{1F6CD}', labelKey: 'nav.store', route: STORE_ROUTE, screen: 'store.tsx' },
  // ⚠️ `PROFILE_ROUTE`, not a literal — the tab bar and `check:lib` §26 read the SAME string.
  { key: 'profile', icon: '\u{1F464}', labelKey: 'nav.profile', route: PROFILE_ROUTE, screen: 'profile.tsx' },
];

/** A path without its query, hash, or a trailing slash. `/` stays `/`. */
export function normalizePath(path: string): string {
  const bare = path.split('?')[0].split('#')[0];
  if (bare.length > 1 && bare.endsWith('/')) return bare.slice(0, -1);
  return bare === '' ? SHRINE_ROUTE : bare;
}

/** Do two routes name the same screen? ⚠️ A query or a trailing slash does not make a new screen. */
export function isSamePath(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

/**
 * Tapping the tab you are already on does not navigate (it must not push a second copy of the
 * route, and the screen must not re-mount). A rule about a path, not about a tab: `check:lib` §27
 * walks every `NAV_TABS` entry plus a cross-product of paths.
 */
export function tabPressIsNoop(route: string | null, currentPath: string): boolean {
  // ⚠️ `null` is a tab with no screen yet. The Pressable is `disabled`, so the press cannot happen —
  // and a press that cannot happen must not be reported as one that would navigate.
  if (route === null) return true;
  return isSamePath(route, currentPath);
}

/**
 * Which tab a path belongs to, or `null` when the path is not one of the bar's tabs (Settings,
 * History, a clan screen…) — in which case **no tab is highlighted**, which is the honest answer
 * rather than defaulting to the shrine.
 *
 * ⚠️ Exact match, not a prefix: `/` must not claim `/league`.
 */
export function activeTabKey(
  pathname: string,
  tabs: readonly NavTab[] = NAV_TABS,
): string | null {
  const hit = tabs.find((tab) => tab.route !== null && isSamePath(tab.route, pathname));
  return hit === undefined ? null : hit.key;
}
