/** adsConsent.ts — the ad-SDK init gate and the post-ritual ads offer state (SCRUM-301). */

import { consentKindStatus, type ConsentSnapshot } from '../lib/consent-state.ts';

export type AdsInitDecision = 'NO_INIT' | 'INIT_PERSONALIZED';

export type AdsInitInput = {
  readonly snapshot: ConsentSnapshot | null | undefined;
  readonly currentVersion: string;
  readonly consentWriteFailed?: boolean;
  readonly umpCanRequestAds: boolean | null | undefined;
};

export type AdsOfferState = 'ask' | 'declined' | 'granted';

/**
 * `INIT_PERSONALIZED` only for a fresh `ads` grant, a successful consent write, and UMP approval.
 * Any other input — refusal, absent, stale, failed write, unreadable snapshot, UMP refusal or
 * unresolved UMP — is `NO_INIT`.
 */
export function adsInitDecision(input: AdsInitInput): AdsInitDecision {
  if (input.consentWriteFailed === true) return 'NO_INIT';
  if (input.snapshot === null || input.snapshot === undefined) return 'NO_INIT';
  if (consentKindStatus(input.snapshot, 'ads', input.currentVersion) !== 'granted') return 'NO_INIT';
  if (input.umpCanRequestAds !== true) return 'NO_INIT';
  return 'INIT_PERSONALIZED';
}

/** The post-ritual offer state: a fresh recorded answer wins; absent or stale asks. */
export function adsOfferState(
  snapshot: ConsentSnapshot | null | undefined,
  currentVersion: string,
): AdsOfferState {
  if (snapshot === null || snapshot === undefined) return 'ask';
  const status = consentKindStatus(snapshot, 'ads', currentVersion);
  if (status === 'granted') return 'granted';
  if (status === 'refused') return 'declined';
  return 'ask';
}
