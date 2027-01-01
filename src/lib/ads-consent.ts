/** ads-consent.ts — the `ads` consent moment and the ad-SDK init gate (SCRUM-301). */

import { adsInitDecision, adsOfferState, type AdsInitDecision, type AdsOfferState } from '../domain/adsConsent';
import { initAdSdk } from './ad-sdk';
import { NOTICE_VERSION, readConsentRecords, recordConsent } from './consent';

/** The UMP privacy-options requirement status, normalised across SDK versions. */
export type UmpPrivacyOptionsRequirementStatus = 'REQUIRED' | 'NOT_REQUIRED' | 'UNKNOWN';

/** Snapshot of the last UMP `requestConsentInfoUpdate` result. */
export type UmpConsentInfo = {
  readonly privacyOptionsRequirementStatus: UmpPrivacyOptionsRequirementStatus;
  readonly canRequestAds: boolean;
  readonly isConsentAvailable: boolean;
  readonly error: string | null;
  readonly updatedAt: number | null;
};

let umpState: UmpConsentInfo = {
  privacyOptionsRequirementStatus: 'UNKNOWN',
  canRequestAds: false,
  isConsentAvailable: false,
  error: null,
  updatedAt: null,
};

/** Returns the most recent UMP consent info (for the Settings row). */
export function getUmpConsentInfo(): UmpConsentInfo {
  return umpState;
}

/** `true` only when UMP says privacy options must be offered. */
export function umpPrivacyOptionsRequired(): boolean {
  return umpState.privacyOptionsRequirementStatus === 'REQUIRED';
}

/**
 * Opens UMP's privacy options dialog (the form shown to the user to manage their
 * ad-consent preferences). Returns `true` when the dialog was shown. Never throws:
 * an unavailable SDK or a failed call is recorded in `getUmpConsentInfo().error`.
 */
export async function openUmpPrivacyOptionsDialog(): Promise<boolean> {
  const moduleName = 'react-native-google-mobile-ads';
  let sdk: any = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sdk = require(moduleName);
  } catch {
    sdk = null;
  }

  if (!sdk) {
    console.warn('[ads-consent] UMP SDK not bundled; openUmpPrivacyOptionsDialog is a no-op (sdk_unavailable)');
    umpState = { ...umpState, error: 'sdk_unavailable', updatedAt: Date.now() };
    return false;
  }

  try {
    const consentManager = sdk.ConsentManager ?? sdk.default?.ConsentManager ?? null;
    if (!consentManager || typeof consentManager.showPrivacyOptionsForm !== 'function') {
      throw new Error('privacy_options_form_unavailable');
    }
    await consentManager.showPrivacyOptionsForm();
    // Refresh the requirement status after the dialog closes.
    await requestConsentInfoUpdate();
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn('[ads-consent] openUmpPrivacyOptionsDialog failed:', reason);
    umpState = { ...umpState, error: reason, updatedAt: Date.now() };
    return false;
  }
}

/**
 * Calls UMP's `requestConsentInfoUpdate`. Runs independently of the app's own `ads`
 * consent answer — a recorded `ads:false` never means UMP was consulted. Never throws:
 * an unavailable SDK or a failed call is recorded in `getUmpConsentInfo().error` and
 * logged, so the failure is not silent.
 */
export async function requestConsentInfoUpdate(): Promise<UmpConsentInfo> {
  const moduleName = 'react-native-google-mobile-ads';
  let sdk: any = null;
  try {
    // Dynamic require via a variable so a missing module does not fail typecheck.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sdk = require(moduleName);
  } catch {
    sdk = null;
  }

  if (!sdk) {
    // ⚠️ No silent success: record + log the unavailability so it is observable.
    console.warn('[ads-consent] UMP SDK not bundled; requestConsentInfoUpdate is a no-op (sdk_unavailable)');
    umpState = {
      privacyOptionsRequirementStatus: 'UNKNOWN',
      canRequestAds: false,
      isConsentAvailable: false,
      error: 'sdk_unavailable',
      updatedAt: Date.now(),
    };
    return umpState;
  }

  try {
    const consentManager = sdk.ConsentManager ?? sdk.default?.ConsentManager ?? null;
    if (!consentManager || typeof consentManager.requestConsentInfoUpdate !== 'function') {
      throw new Error('consent_manager_unavailable');
    }
    const result = await consentManager.requestConsentInfoUpdate();
    const privacyOptionsRequirementStatus: UmpPrivacyOptionsRequirementStatus =
      result?.privacyOptionsRequirementStatus === 'REQUIRED'
        ? 'REQUIRED'
        : result?.privacyOptionsRequirementStatus === 'NOT_REQUIRED'
          ? 'NOT_REQUIRED'
          : 'UNKNOWN';
    umpState = {
      privacyOptionsRequirementStatus,
      canRequestAds: result?.canRequestAds === true,
      isConsentAvailable: result?.isConsentAvailable === true,
      error: null,
      updatedAt: Date.now(),
    };
    return umpState;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn('[ads-consent] requestConsentInfoUpdate failed:', reason);
    umpState = {
      ...umpState,
      error: reason,
      updatedAt: Date.now(),
    };
    return umpState;
  }
}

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
