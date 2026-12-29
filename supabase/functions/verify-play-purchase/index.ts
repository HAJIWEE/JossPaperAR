/**
 * ═══ verify-play-purchase — Play Developer API verification + grant ═════════
 *
 * `POST /functions/v1/verify-play-purchase` (verify_jwt = true), body:
 *
 *   { purchaseToken: string, productId: string }
 *
 * Contract:
 *   · The caller is verified with their own JWT; the actor is the JWT's user id.
 *   · `begin_play_purchase` checks the `cash_rail_enabled` kill switch, then
 *     the product against the server catalogue (`play_products`) and the
 *     per-user rate limit, before any provider call; a closed rail answers
 *     `503 cash_rail_disabled`.
 *   · `grant_play_purchase` reads `cash_rail_enabled` again inside the grant
 *     transaction and refuses closed (`503 cash_rail_disabled`).
 *   · `purchases.products.get` (package `app.josspaperar`) must report the
 *     token in the purchased state, carrying the caller's own user id in
 *     `obfuscatedExternalAccountId` (and in `obfuscatedExternalProfileId` when
 *     present).
 *   · `grant_play_purchase` is the one transaction that writes the entitlement.
 *     Only after it returns does the purchase get acknowledged
 *     (`purchases.products.acknowledge`), and only after that does
 *     `ack_play_purchase` record the acknowledgement timestamp.
 *   · A failed acknowledgement still returns the grant receipt with
 *     `acknowledged: false`; re-sending the same token re-attempts the
 *     acknowledgement without granting again.
 *   · Every error response carries a stable `code` only — provider text goes to
 *     the operator log through `logDetail`.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { playServiceAccountJson, publishableKey, secretKey, supabaseUrl } from '../_shared/env.ts';
import { bearerToken, fail, json, logDetail, preflight, rpcErrorToHttp } from '../_shared/http.ts';
import {
  PLAY_PACKAGE_NAME,
  PLAY_TOKEN_URL,
  acknowledgeProductPurchaseUrl,
  parsePlayPurchase,
  parseServiceAccountCredential,
  parseVerifyRequestBody,
  playApiStatusToHttp,
  playRefusalToHttp,
  productPurchaseUrl,
  signServiceAccountJwt,
  verdictForPurchase,
} from '../_shared/playpurchase.ts';

const PROVIDER_TIMEOUT_MS = 15_000;

class PlayNotConfiguredError extends Error {}

let cachedAccessToken: { value: string; expiresAtMs: number } | null = null;

interface PlayApiResult {
  readonly ok: boolean;
  readonly status: number;
  readonly body?: unknown;
  readonly detail?: string;
}

async function fetchAccessToken(): Promise<string> {
  let raw: string;
  try {
    raw = playServiceAccountJson();
  } catch {
    throw new PlayNotConfiguredError('service account credential is not set');
  }
  const credential = parseServiceAccountCredential(raw);
  if (!credential) throw new PlayNotConfiguredError('service account credential is malformed');

  if (cachedAccessToken && cachedAccessToken.expiresAtMs > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }

  const assertion = await signServiceAccountJwt(credential, Math.floor(Date.now() / 1000));
  const response = await fetch(PLAY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`token endpoint ${response.status}: ${detail.slice(0, 300)}`);
  }
  const payload = await response.json() as { access_token?: unknown; expires_in?: unknown };
  if (typeof payload.access_token !== 'string' || payload.access_token.length === 0) {
    throw new Error('token response carried no access_token');
  }
  const expiresIn = typeof payload.expires_in === 'number' && Number.isFinite(payload.expires_in)
    ? payload.expires_in
    : 3600;
  cachedAccessToken = {
    value: payload.access_token,
    expiresAtMs: Date.now() + expiresIn * 1000,
  };
  return payload.access_token;
}

async function fetchProductPurchase(
  accessToken: string,
  productId: string,
  purchaseToken: string,
): Promise<PlayApiResult> {
  const response = await fetch(
    productPurchaseUrl(PLAY_PACKAGE_NAME, productId, purchaseToken),
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    return { ok: false, status: response.status, detail: detail.slice(0, 300) };
  }
  try {
    return { ok: true, status: response.status, body: await response.json() };
  } catch {
    return { ok: false, status: 502, detail: 'purchase response was not JSON' };
  }
}

async function acknowledgePurchase(
  accessToken: string,
  productId: string,
  purchaseToken: string,
): Promise<PlayApiResult> {
  const response = await fetch(
    acknowledgeProductPurchaseUrl(PLAY_PACKAGE_NAME, productId, purchaseToken),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    },
  );
  if (response.ok) return { ok: true, status: response.status };
  const detail = await response.text().catch(() => '');
  return { ok: false, status: response.status, detail: detail.slice(0, 300) };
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

  // 3 · catalogue check + rate limit, before any provider call
  const { data: begin, error: beginError } = await admin.rpc('begin_play_purchase', {
    p_actor: actorId,
    p_product_id: productId,
  });
  if (beginError) {
    logDetail('verify-play-purchase:begin_play_purchase', beginError);
    const mapped = playRefusalToHttp(beginError.details) ?? rpcErrorToHttp(beginError);
    return fail(mapped.code, mapped.status);
  }
  const gate = begin as { allowed?: boolean; refusal?: string } | null;
  if (!gate?.allowed) {
    if (gate?.refusal === 'rate_limited') return fail('purchase_rate_limited', 429);
    if (gate?.refusal === 'cash_rail_disabled') return fail('cash_rail_disabled', 503);
    return fail('unknown_product', 400);
  }

  // 4 · the Google Play Developer API
  let accessToken: string;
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
  } catch (error) {
    logDetail('verify-play-purchase:products.get', error);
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

  // 5 · the grant transaction (service_role only)
  const { data: receipt, error: grantError } = await admin.rpc('grant_play_purchase', {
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

  // 6 · acknowledge after the grant; record the acknowledgement timestamp
  let acknowledged = verdict.acknowledged;
  if (!acknowledged) {
    try {
      const ack = await acknowledgePurchase(accessToken, productId, purchaseToken);
      if (ack.ok) {
        acknowledged = true;
      } else {
        logDetail('verify-play-purchase:acknowledge', { status: ack.status, detail: ack.detail });
      }
    } catch (error) {
      logDetail('verify-play-purchase:acknowledge', error);
    }
  }
  if (acknowledged) {
    const { error: ackMarkError } = await admin.rpc('ack_play_purchase', {
      p_actor: actorId,
      p_purchase_token: purchaseToken,
    });
    if (ackMarkError) logDetail('verify-play-purchase:ack_play_purchase', ackMarkError);
  }

  const base = receipt && typeof receipt === 'object' && !Array.isArray(receipt)
    ? (receipt as Record<string, unknown>)
    : {};
  return json({ ...base, acknowledged });
});
