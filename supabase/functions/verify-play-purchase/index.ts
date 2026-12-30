/**
 * ═══ verify-play-purchase — Play Developer API verification + grant ═════════
 *
 * `POST /functions/v1/verify-play-purchase` (verify_jwt = true), body:
 *
 *   { purchaseToken: string, productId: string }
 *
 * Contract:
 *   · The caller is verified with their own JWT; the actor is the JWT's user id.
 *   · `begin_play_purchase` answers a replayed token (same account + same
 *     product) with the recorded receipt (`replay: true`) before the rate limit
 *     and before any provider call; a token with a `play_revocations` row is
 *     refused before that replay answer. Otherwise it checks the product
 *     against the server catalogue (`play_products`) and the per-user rate
 *     limit.
 *   · `purchases.products.get` (package `app.josspaperar`) must report the
 *     token in the purchased state, carrying the caller's own user id in
 *     `obfuscatedExternalAccountId` (and in `obfuscatedExternalProfileId` when
 *     present).
 *   · `grant_play_purchase` is the one transaction that writes the entitlement.
 *     Only after it returns does the purchase settle with Google:
 *       – consumable product (credits_* / offering_*): `purchases.products.consume`
 *         (consuming also acknowledges the purchase), then `consume_play_purchase`
 *         records the timestamp;
 *       – non-consumable product (decoration_*): `purchases.products.acknowledge`,
 *         then `ack_play_purchase` records the acknowledgement timestamp.
 *   · A failed consume/acknowledge still returns the grant receipt with
 *     `acknowledged: false` / `consumed: false`; re-sending the same token
 *     replays the grant without granting again and resumes the pending step.
 *   · A token that has been refunded or revoked is refused — 409
 *     `purchase_revoked`, raised by `begin_play_purchase` before its replay
 *     answer and by `grant_play_purchase` before its replay branch (SCRUM-309).
 *   · A purchase at or after the closed-at instant is refused — 409
 *     `cash_rail_closed`, raised by `grant_play_purchase` after its replay
 *     branch (SCRUM-299).
 *   · Every error response carries a stable `code` only — provider text goes to
 *     the operator log through `logDetail`.
 *   · A provider call that throws logs the stable label `{ failure: 'network' }`
 *     only; the error object is never passed to `logDetail`.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { publishableKey, secretKey, supabaseUrl } from '../_shared/env.ts';
import { bearerToken, fail, json, logDetail, preflight, rpcErrorToHttp } from '../_shared/http.ts';
import {
  ACK_STATE,
  CONSUMPTION_STATE,
  PlayNotConfiguredError,
  acknowledgeProductPurchase,
  consumeProductPurchase,
  fetchAccessToken,
  fetchProductPurchase,
  nextSettlementAction,
  parsePlayPurchase,
  parseVerifyRequestBody,
  playApiStatusToHttp,
  playRefusalToHttp,
  verdictForPurchase,
  type PlayApiResult,
} from '../_shared/playpurchase.ts';

interface BeginGate {
  readonly allowed?: boolean;
  readonly refusal?: string;
  readonly replay?: boolean;
  readonly consumable?: boolean;
  readonly resume_allowed?: boolean;
  readonly receipt?: Record<string, unknown>;
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return preflight();
  if (request.method !== 'POST') return fail('method_not_allowed', 405);

  const token = bearerToken(request);
  if (!token) return fail('not_authenticated', 401);

  // 1 · the caller
  const asUser = createClient(supabaseUrl(), publishableKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await asUser.auth.getUser(token);
  if (authError || !authData?.user) return fail('not_authenticated', 401);
  const actorId = authData.user.id;

  // 2 · the body — only purchaseToken and productId are read
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  const parsed = parseVerifyRequestBody(body);
  if (!parsed.ok) return fail(parsed.code, parsed.status);
  const { purchaseToken, productId } = parsed;

  const admin = createClient(supabaseUrl(), secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 3 · replay lookup, catalogue check and rate limit, before any provider call
  const { data: begin, error: beginError } = await admin.rpc('begin_play_purchase', {
    p_actor: actorId,
    p_product_id: productId,
    p_purchase_token: purchaseToken,
  });
  if (beginError) {
    logDetail('verify-play-purchase:begin_play_purchase', beginError);
    const mapped = playRefusalToHttp(beginError.details) ?? rpcErrorToHttp(beginError);
    return fail(mapped.code, mapped.status);
  }
  const gate = begin as BeginGate | null;
  if (!gate?.allowed) {
    if (gate?.refusal === 'rate_limited') return fail('purchase_rate_limited', 429);
    return fail('unknown_product', 400);
  }
  const consumable = gate.consumable === true;
  const replay = gate.replay === true && gate.receipt !== null && typeof gate.receipt === 'object';
  const resumeAllowed = gate.resume_allowed !== false;

  let accessToken: string | null = null;
  const playTokenOrNull = async (): Promise<string | null> => {
    if (accessToken) return accessToken;
    try {
      accessToken = await fetchAccessToken();
      return accessToken;
    } catch (error) {
      if (error instanceof PlayNotConfiguredError) {
        logDetail('verify-play-purchase:credential', error);
      } else {
        logDetail('verify-play-purchase:oauth', error);
      }
      return null;
    }
  };

  const observed = { acknowledged: false, consumed: false };
  let receipt: Record<string, unknown>;

  if (replay) {
    receipt = gate.receipt as Record<string, unknown>;
  } else {
    // 4 · the Google Play Developer API
    try {
      accessToken = await fetchAccessToken();
    } catch (error) {
      if (error instanceof PlayNotConfiguredError) {
        logDetail('verify-play-purchase:credential', error);
        return fail('play_not_configured', 503);
      }
      logDetail('verify-play-purchase:oauth', error);
      return fail('play_unavailable', 502);
    }

    let lookup: PlayApiResult;
    try {
      lookup = await fetchProductPurchase(accessToken, productId, purchaseToken);
    } catch {
      logDetail('verify-play-purchase:products.get', { failure: 'network' });
      return fail('play_unavailable', 502);
    }
    if (!lookup.ok) {
      const mapped = playApiStatusToHttp(lookup.status);
      logDetail('verify-play-purchase:products.get', { status: lookup.status, detail: lookup.detail });
      return fail(mapped.code, mapped.status);
    }

    const purchase = parsePlayPurchase(lookup.body);
    if (!purchase) return fail('purchase_unverifiable', 502);

    const verdict = verdictForPurchase(purchase, actorId, productId);
    if (!verdict.ok) return fail(verdict.code, verdict.status);

    observed.acknowledged = verdict.acknowledged;
    observed.consumed = verdict.consumed;

    // 5 · the grant transaction (service_role only)
    const { data: grantData, error: grantError } = await admin.rpc('grant_play_purchase', {
      p_actor: actorId,
      p_product_id: productId,
      p_purchase_token: purchaseToken,
      p_order_id: verdict.orderId,
      p_purchase_time: verdict.purchaseTimeIso,
    });
    if (grantError) {
      logDetail('verify-play-purchase:grant_play_purchase', grantError);
      const mapped = playRefusalToHttp(grantError.details) ?? rpcErrorToHttp(grantError);
      return fail(mapped.code, mapped.status);
    }
    receipt = grantData && typeof grantData === 'object' && !Array.isArray(grantData)
      ? (grantData as Record<string, unknown>)
      : {};
  }

  // 6 · settle with Google after the grant: consume (also acknowledges) a
  //     consumable product, acknowledge a permanent unlock, record the timestamp
  let recordedAcknowledged = receipt.acknowledged === true;
  let recordedConsumed = receipt.consumed === true;

  const settlementState = () => ({
    consumable,
    recordedConsumed,
    recordedAcknowledged,
    observedConsumed: observed.consumed,
    observedAcknowledged: observed.acknowledged,
  });

  let step = nextSettlementAction(settlementState());

  if (replay && step !== 'none' && resumeAllowed) {
    // refresh the observed provider state before a resumed settlement step
    const resumeToken = await playTokenOrNull();
    if (resumeToken) {
      try {
        const lookup = await fetchProductPurchase(resumeToken, productId, purchaseToken);
        if (lookup.ok) {
          const purchase = parsePlayPurchase(lookup.body);
          if (purchase) {
            observed.consumed = purchase.consumptionState === CONSUMPTION_STATE.consumed;
            observed.acknowledged = purchase.acknowledgementState === ACK_STATE.acknowledged;
          }
        } else {
          logDetail('verify-play-purchase:products.get', { status: lookup.status, detail: lookup.detail });
        }
      } catch {
        logDetail('verify-play-purchase:products.get', { failure: 'network' });
      }
    }
    step = nextSettlementAction(settlementState());
  }

  if (resumeAllowed && (step === 'consume' || step === 'acknowledge')) {
    const providerToken = await playTokenOrNull();
    if (providerToken) {
      try {
        if (step === 'consume') {
          const result = await consumeProductPurchase(providerToken, productId, purchaseToken);
          if (result.ok) {
            observed.consumed = true;
            observed.acknowledged = true;
          } else {
            logDetail('verify-play-purchase:consume', { status: result.status, detail: result.detail });
          }
        } else {
          const result = await acknowledgeProductPurchase(providerToken, productId, purchaseToken);
          if (result.ok) {
            observed.acknowledged = true;
          } else {
            logDetail('verify-play-purchase:acknowledge', { status: result.status, detail: result.detail });
          }
        }
      } catch {
        if (step === 'consume') {
          logDetail('verify-play-purchase:consume', { failure: 'network' });
        } else {
          logDetail('verify-play-purchase:acknowledge', { failure: 'network' });
        }
      }
    }
    step = nextSettlementAction(settlementState());
  }

  if (step === 'mark_consumed') {
    const { error: markError } = await admin.rpc('consume_play_purchase', {
      p_actor: actorId,
      p_purchase_token: purchaseToken,
    });
    if (markError) {
      logDetail('verify-play-purchase:consume_play_purchase', markError);
    } else {
      recordedConsumed = true;
      recordedAcknowledged = true;
    }
  } else if (step === 'mark_acknowledged') {
    const { error: markError } = await admin.rpc('ack_play_purchase', {
      p_actor: actorId,
      p_purchase_token: purchaseToken,
    });
    if (markError) {
      logDetail('verify-play-purchase:ack_play_purchase', markError);
    } else {
      recordedAcknowledged = true;
    }
  }

  return json({
    ...receipt,
    consumable,
    acknowledged: recordedAcknowledged || observed.acknowledged,
    consumed: recordedConsumed || observed.consumed,
  });
});
