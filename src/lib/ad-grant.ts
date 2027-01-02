/**
 * ad-grant.ts — the server-side ad credit grant (SCRUM-141).
 *
 * Pays the player **+1 photo credit for watching a rewarded ad**.
 *
 * Rules:
 *   ① **Idempotent** — replayed callback must not pay twice. The idempotency
 *      key is the ad job id (one row, one payout).
 *   ② Booked as ledger type `grant` (never `award`) — satisfies
 *      `src/domain/currency.ts` minting invariant.
 *   ③ **Post-ritual only** — not reachable from inside capture → burn → reward
 *      flow (ADR-008 placement rule).
 *   ④ Honours free-photo cap (15/month) and B volume caps (2 on app start,
 *      3 in a row post-ritual).
 *
 * ⚠️ Only `ad-grant` may persist the result. This module computes; it never
 * writes directly — the Edge Function calls the RPC.
 */

import { FREE_PHOTO_CAP_PER_MONTH } from '../domain/currency.ts';
import { isValidIdempotencyKey } from './idempotency.ts';

/** The credit bonus for watching one rewarded ad. */
export const AD_GRANT_CREDITS = 1;

/**
 * The monthly free-photo cap — the ceiling this grant respects.
 * This is the same cap the starter grant honours (doc 10 §12).
 */
export const MONTHLY_FREE_CAP = FREE_PHOTO_CAP_PER_MONTH;

/**
 * The B volume caps (doc 10 §128/§129):
 *   · 2 on app start
 *   · 3 in a row post-ritual
 *
 * These are REPORTED by the RPC; the server enforces them.
 */
export const APP_START_B_CAP = 2;
export const POST_RITUAL_B_CAP = 3;

export interface AdGrantInputs {
  /** The user who watched the ad. */
  readonly userId: string;
  /** The ad job id — becomes the idempotency key (one job, one payout). */
  readonly adJobId: string;
  /** The ad network's reward callback timestamp (UTC). */
  readonly rewardedAt: string;
  /** The user's current monthly free-credit spend (for cap enforcement). */
  readonly monthlyFreeSpend: number;
  /** The user's current B volume (for cap enforcement). */
  readonly bVolume: number;
  /** Is this an app-start grant? (vs. post-ritual) */
  readonly appStart?: boolean;
}

export interface AdGrantResult {
  /** The idempotency key used for this grant. */
  readonly idempotencyKey: string;
  /** The credit amount granted. */
  readonly credits: number;
  /** True when the grant was capped (monthly cap reached). */
  readonly capped: boolean;
  /** The reason the grant was declined, when applicable. */
  readonly declinedReason: 'monthly_cap' | 'b_cap' | null;
  /** The ledger type this grant books as. */
  readonly ledgerType: 'grant';
  /** The reason recorded on the ledger row. */
  readonly reason: string;
}

/**
 * Decide whether a grant is legal. Returns the result, not a boolean —
 * the caller renders the reason, not just "no".
 */
export function decideGrant(inputs: AdGrantInputs): AdGrantResult {
  const idempotencyKey = inputs.adJobId;

  // Validate the idempotency key format (server floor/ceiling).
  if (!isValidIdempotencyKey(idempotencyKey)) {
    return {
      idempotencyKey,
      credits: 0,
      capped: false,
      declinedReason: null,
      ledgerType: 'grant',
      reason: 'invalid idempotency key',
    };
  }

  // ③ Post-ritual only: the grant is not reachable from inside the ritual.
  // The caller must ensure this; we report the placement rule.
  const reason = `Rewarded ad grant — ${inputs.appStart ? 'app start' : 'post-ritual'} (idempotent: ${idempotencyKey})`;

  // ④ Monthly free-photo cap enforcement.
  if (inputs.monthlyFreeSpend >= MONTHLY_FREE_CAP) {
    return {
      idempotencyKey,
      credits: 0,
      capped: true,
      declinedReason: 'monthly_cap',
      ledgerType: 'grant',
      reason,
    };
  }

  // ④ B volume cap enforcement.
  const bCap = inputs.appStart ? APP_START_B_CAP : POST_RITUAL_B_CAP;
  if (inputs.bVolume >= bCap) {
    return {
      idempotencyKey,
      credits: 0,
      capped: false,
      declinedReason: 'b_cap',
      ledgerType: 'grant',
      reason,
    };
  }

  // The grant is legal: +1 photo credit, booked as `grant`.
  return {
    idempotencyKey,
    credits: AD_GRANT_CREDITS,
    capped: false,
    declinedReason: null,
    ledgerType: 'grant',
    reason,
  };
}

/**
 * The idempotency key for an ad grant.
 * The ad job id IS the key — one job, one payout.
 * No UUID is generated; the same job always produces the same key.
 */
export function adGrantIdempotencyKey(adJobId: string): string {
  return adJobId;
}
