/** ads-consent.ts — the `ads` consent moment and the ad-SDK init gate (SCRUM-301). */

import { adsInitDecision, adsOfferState, type AdsInitDecision, type AdsOfferState } from '../domain/adsConsent';
import { initAdSdk } from './ad-sdk';
import { NOTICE_VERSION, readConsentRecords, recordConsent } from './consent';

export type AdsOfferAnswer =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

/** Reads the consent rows and returns the post-ritual ads offer state. */
export async function readAdsOfferState(): Promise<AdsOfferState> {
  const records = await readConsentRecords();
  return adsOfferState(records, NOTICE_VERSION);
}

/** Records an answer to the rewarded-ad offer under the current notice version. */
export async function recordAdsOfferAnswer(granted: boolean): Promise<AdsOfferAnswer> {
  const result = granted
    ? await recordConsent('ads', true, NOTICE_VERSION)
    : await recordConsent('ads', false, NOTICE_VERSION);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

/** Evaluates the ads gate and initialises the ad SDK only for `INIT_PERSONALIZED`. */
export async function initialiseAdsIfConsented(
  umpCanRequestAds: boolean | null | undefined,
  consentWriteFailed = false,
): Promise<AdsInitDecision> {
  const records = await readConsentRecords();
  const decision = adsInitDecision({
    snapshot: records,
    currentVersion: NOTICE_VERSION,
    consentWriteFailed,
    umpCanRequestAds,
  });
  if (decision === 'INIT_PERSONALIZED') initAdSdk();
  return decision;
}
