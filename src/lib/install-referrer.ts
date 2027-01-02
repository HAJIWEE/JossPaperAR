/**
 * Install referrer — the deferred deep-linking bridge (SCRUM-289 · doc 23 §A.6).
 *
 * A Play `referrer` carries the invite code from the store page back into the app
 * after install. This module reads that referrer and extracts the invite code.
 *
 * ⚠️ PRIVACY: the invite code is the ONLY thing carried. Nothing else is read,
 * logged or transmitted. The raw referrer is returned to the caller for
 * diagnostics but MUST NOT be logged (SCRUM-88: no code in logs).
 *
 * The pure parsing lives in `parse-referrer.ts` (no native module, testable on
 * plain Node). This file is the ONLY place that touches `expo-application`.
 *
 * The native path: `expo-application`'s `Application.getInstallReferrerAsync()`
 * (Android). Expo Go cannot load a native module, so this only works in a
 * development or EAS build — not Expo Go. That is accepted (the task says so).
 */

import * as Application from 'expo-application';

import { parseReferrerCode } from './parse-referrer.ts';

export { parseReferrerCode } from './parse-referrer.ts';

/** What the referrer carried: the invite code, or null if none is present. */
export interface InstallReferrerResult {
  /** The invite code, canonical uppercase, or null. */
  readonly code: string | null;
  /** The raw referrer string, for diagnostics — NEVER log this (SCRUM-88). */
  readonly raw: string | null;
}

/**
 * Read the Play install referrer once.
 *
 * Returns `{ code: null, raw: null }` — never throws — when:
 *   - the app is not Android (iOS/web/custom scheme only)
 *   - the Play Store does not provide the API (ERR_APPLICATION_INSTALL_REFERRER_UNAVAILABLE)
 *   - the connection fails (ERR_APPLICATION_INSTALL_REFERRER_CONNECTION)
 *   - there is no referrer (organic install)
 *
 * A failed read is NOT an error to surface to the user: a referral is optional
 * attribution, and the app must not break when it is missing.
 */
export async function readInstallReferrerAsync(): Promise<InstallReferrerResult> {
  try {
    const raw = await Application.getInstallReferrerAsync();
    if (!raw) return { code: null, raw: null };
    return { code: parseReferrerCode(raw), raw };
  } catch {
    // No Play Store, unavailable API, connection failure — all the same answer:
    // no referral. The code is null, which is exactly what the caller wants.
    return { code: null, raw: null };
  }
}