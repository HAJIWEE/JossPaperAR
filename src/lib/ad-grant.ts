/**
 * ad-grant.ts — the server-side ad credit grant contract (SCRUM-141).
 *
 * Pays the player **+1 photo credit for watching a rewarded ad** through the
 * `submit_ad_grant(p_user_id, p_inputs, p_idempotency_key)` RPC.
 *
 * Rules the RPC enforces:
 *   ① **Idempotent** — replayed callback must not pay twice. The idempotency
 *      key IS the ad job id: `p_idempotency_key` (trimmed, 8..200 characters)
 *      must equal `p_inputs->>'ad_job_id'`, and one ledger row per key is the
 *      memory. A replay returns 0 credits and `idempotent_replay: true`.
 *   ② Booked as ledger type `grant` (never `award`) — satisfies
 *      `src/domain/currency.ts` minting invariant.
 *   ③ **Post-ritual only** — not reachable from inside capture → burn → reward
 *      flow (ADR-008 placement rule). A non-app-start grant needs a `ritual_id`
 *      naming one of the caller's burns.
 *   ④ Caps are derived server-side from `ledger_events` — 15 credits/month,
 *      2 app-start grants and 3 post-ritual grants per rolling 24 h. The RPC
 *      never trusts caller-supplied spend or volume.
 *   ⑤ The ads kill switch (`app_config.ads_closed_at`) raises P0001
 *      `detail.refusal = ads_closed` while closed.
 *
 * ⚠️ Only `submit_ad_grant` persists the result — the Edge Function calls the
 * RPC with `p_user_id` = the signed-in user's id. This module mirrors the
 * request shape and the response keys; it never writes.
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
 * The B volume caps (doc 10 §128/§129), counted over a rolling 24-hour
 * window (SCRUM-316):
 *   · 2 on app start
 *   · 3 in a row post-ritual
 *
 * These are reported by the RPC; the server enforces them.
 */
export const APP_START_B_CAP = 2;
export const POST_RITUAL_B_CAP = 3;

/** The `p_inputs` payload of `submit_ad_grant`. */
export interface AdGrantInputs {
  /** The ad job id — also the idempotency key (one job, one payout). */
  readonly adJobId: string;
  /** True for an app-start grant; false or absent for a post-ritual grant. */
  readonly appStart?: boolean;
  /** The burn id proving ritual completion — required when not app-start. */
  readonly ritualId?: string;
}

/** Refusal codes the RPC reports (`declined_reason` or P0001 `detail.refusal`). */
export type AdGrantRefusal = 'monthly_cap' | 'b_cap' | 'ads_closed';

/** Request-shape failures the client can catch before calling the RPC. */
export type AdGrantPreflightFailure = 'invalid_idempotency_key' | 'ritual_id_required';

/** The camelCase mirror of the RPC's `jsonb` result. */
export interface AdGrantResult {
  /** The idempotency key used for this grant. */
  readonly idempotencyKey: string;
  /** The credit amount granted (0 on a replay, a cap or a refusal). */
  readonly credits: number;
  /** True when the grant was capped (monthly cap or B cap reached). */
  readonly capped: boolean;
  /** The refusal reason, when applicable. */
  readonly declinedReason: AdGrantRefusal | AdGrantPreflightFailure | null;
  /** The ledger type this grant books as. */
  readonly ledgerType: 'grant';
  /** The reason recorded on the ledger row. */
  readonly reason: string;
  /** True when this call replayed an already-recorded ad job. */
  readonly idempotentReplay: boolean;
}

/**
 * The idempotency key for an ad grant: the ad job id itself.
 * The RPC rejects a key that differs from `p_inputs->>'ad_job_id'`.
 */
export function adGrantIdempotencyKey(adJobId: string): string {
  return adJobId;
}

/** The `p_inputs` payload for `submit_ad_grant`. */
export function adGrantPayload(inputs: AdGrantInputs): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ad_job_id: inputs.adJobId,
    app_start: inputs.appStart === true,
  };
  if (inputs.ritualId !== undefined) payload.ritual_id = inputs.ritualId;
  return payload;
}

/**
 * Pre-flight check of a grant request against the RPC's request rules.
 * Caps (monthly 15, B caps) and the ads kill switch are decided by the RPC:
 * a clean pre-flight is not a payout — read the RPC result for the decision.
 */
export function decideGrant(inputs: AdGrantInputs): AdGrantResult {
  const idempotencyKey = adGrantIdempotencyKey(inputs.adJobId);
  const postRitual = inputs.appStart !== true;
  const reason = `Rewarded ad grant — ${postRitual ? 'post-ritual' : 'app start'}`;

  if (!isValidIdempotencyKey(idempotencyKey)) {
    return {
      idempotencyKey,
      credits: 0,
      capped: false,
      declinedReason: 'invalid_idempotency_key',
      ledgerType: 'grant',
      reason,
      idempotentReplay: false,
    };
  }

  if (postRitual && (inputs.ritualId === undefined || inputs.ritualId.length === 0)) {
    return {
      idempotencyKey,
      credits: 0,
      capped: false,
      declinedReason: 'ritual_id_required',
      ledgerType: 'grant',
      reason,
      idempotentReplay: false,
    };
  }

  return {
    idempotencyKey,
    credits: AD_GRANT_CREDITS,
    capped: false,
    declinedReason: null,
    ledgerType: 'grant',
    reason,
    idempotentReplay: false,
  };
}
