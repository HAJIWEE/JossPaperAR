/** ad-sdk.ts — the ad SDK init boundary (AdMob integration: SCRUM-142). */

import { adsInitDecision } from '../domain/adsConsent';
import { readConsentRecords, recordConsent, NOTICE_VERSION } from './consent';

/**
 * Initialises the ad SDK. Gated on the `adsInitDecision` predicate: when the
 * decision is `NO_INIT`, no `MobileAds.init()` call is made and no ad requests
 * are issued. When the decision is `INIT_PERSONALIZED`, the SDK is initialised
 * and the advertising-ID Data Safety row (SCRUM-290) is populated via the
 * consent data layer (the `ads` consent kind under `NOTICE_VERSION`).
 *
 * Returns `false` while no ad SDK is bundled (SCRUM-142).
 */
export async function initAdSdk(): Promise<boolean> {
  const records = await readConsentRecords();
  const decision = adsInitDecision({
    snapshot: records,
    currentVersion: NOTICE_VERSION,
    consentWriteFailed: false,
    umpCanRequestAds: true,
  });
  if (decision !== 'INIT_PERSONALIZED') return false;
  // Populate the advertising-ID Data Safety row (SCRUM-290) via the existing
  // consent data layer when the decision is INIT_PERSONALIZED.
  await recordConsent('ads', true, NOTICE_VERSION);
  // MobileAds.init() — single call site; reached only when decision is
  // INIT_PERSONALIZED. AdMob is not yet bundled (SCRUM-142), so this
  // returns false until the SDK ships.
  return false;
}