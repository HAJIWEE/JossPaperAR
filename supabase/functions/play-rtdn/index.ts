/**
 * ═══ play-rtdn — the Google Play Real-time Developer Notification receiver ═══
 *
 * `POST /functions/v1/play-rtdn` (verify_jwt = false — the caller is Google's
 * Cloud Pub/Sub push subscription, authenticated by its OIDC token, not a
 * Supabase JWT).
 *
 * Body: `{ message: { data: <base64>, messageId, publishTime, attributes? },
 * subscription }` → base64-decoded `DeveloperNotification`.
 *
 * Contract:
 *   · The caller is authenticated by the Google OIDC bearer token: verified
 *     against Google's JWKS (RS256), `iss` ∈ {https://accounts.google.com,
 *     accounts.google.com}, `aud` = `PLAY_RTDN_AUDIENCE`, `email` =
 *     `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL`, `email_verified` true, `exp` with at
 *     most 5 minutes of skew. Missing env → 503 `rtdn_not_configured`; a token
 *     that fails any check → 401 `rtdn_unauthorized`. The token is never
 *     logged and never returned.
 *   · `voidedPurchaseNotification` → `record_play_revocation(source='rtdn')`.
 *   · `oneTimeProductNotification` with `notificationType = 2` (CANCELED) →
 *     the same; 1 (PURCHASED) and 3 (REWARDED) are ignored.
 *   · `testNotification` → 200 `{ test: true }`, no write.
 *   · Another `packageName`, `subscriptionNotification`,
 *     `pendingRefundReviewNotification` → 200 ignored (out of scope).
 *   · A malformed push envelope or `DeveloperNotification` → 200 `{ ignored:
 *     <code> }` (Pub/Sub retries every non-2xx and no retry can fix a payload).
 *   · A refusal raised by the RPC is answered 200 `{ recorded: false, refused:
 *     <code> }`; a database failure is 500.
 *   · No CORS headers: the operator response helpers only.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { playRtdnConfig, secretKey, supabaseUrl } from '../_shared/env.ts';
import { bearerToken, logDetail, operatorFail, operatorJson } from '../_shared/http.ts';
import { createGoogleKeyResolver, verifyGoogleIdToken } from '../_shared/googleoidc.ts';
import {
  classifyDeveloperNotification,
  decodeDeveloperNotification,
  isoFromMillis,
  parsePubSubPush,
  refusalCode,
} from '../_shared/playpurchase.ts';

const keyResolver = createGoogleKeyResolver();

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method !== 'POST') return operatorFail('method_not_allowed', 405);

  // ── 1 · the OIDC gate ───────────────────────────────────────────────────────
  const config = playRtdnConfig();
  if (!config) return operatorFail('rtdn_not_configured', 503);

  const token = bearerToken(request);
  if (!token) return operatorFail('rtdn_unauthorized', 401);

  const verdict = await verifyGoogleIdToken(token, {
    audience: config.audience,
    serviceAccountEmail: config.serviceAccountEmail,
    nowSeconds: Math.floor(Date.now() / 1000),
  }, keyResolver);
  if (!verdict.ok) {
    logDetail('play-rtdn:oidc', { failure: verdict.code });
    return operatorFail('rtdn_unauthorized', 401);
  }

  // ── 2 · the push envelope and the DeveloperNotification ────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return operatorJson({ ignored: 'bad_envelope' });
  }
  const push = parsePubSubPush(body);
  if (!push.ok) return operatorJson({ ignored: push.code });

  const notification = decodeDeveloperNotification(push.message.data);
  if (!notification) {
    logDetail('play-rtdn:decode', { failure: 'malformed_notification' });
    return operatorJson({ ignored: 'bad_notification' });
  }

  const action = classifyDeveloperNotification(notification);
  if (action.kind === 'test') return operatorJson({ test: true });
  if (action.kind === 'ignore') return operatorJson({ ignored: action.reason });

  // ── 3 · the revocation record (service_role only RPC) ──────────────────────
  const admin = createClient(supabaseUrl(), secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const voidedTime = isoFromMillis(action.voidedTimeMillis);
  const { data, error } = await admin.rpc('record_play_revocation', {
    p_purchase_token: action.purchaseToken,
    p_source: 'rtdn',
    p_event_id: push.message.messageId,
    p_order_id: action.kind === 'revoke' ? action.orderId : null,
    p_voided_time: voidedTime,
    p_voided_reason: null,
    p_voided_source: null,
    p_refund_type: action.kind === 'revoke' ? action.refundType : null,
    p_product_type: action.kind === 'revoke' ? action.productType : null,
  });

  if (error) {
    const refusal = refusalCode(error.details);
    if (refusal) {
      logDetail('play-rtdn:record_play_revocation', { code: error.code, refusal });
      return operatorJson({ recorded: false, refused: refusal });
    }
    logDetail('play-rtdn:record_play_revocation', { code: error.code });
    return operatorFail('recording_failed', 500);
  }

  const receipt = data && typeof data === 'object' && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : {};
  return operatorJson({ ...receipt, notification: action.kind });
});
