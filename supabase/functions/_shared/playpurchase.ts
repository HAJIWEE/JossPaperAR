/**
 * Google Play Developer API helpers — purchase verification, the shared OAuth
 * access token, the RTDN notification classification and the voided-purchases
 * sweep URL/parsing. Pure functions use only `globalThis.crypto` / `fetch`, so
 * the same module runs in the Deno Edge runtime and under Node.
 *
 * Shared by `supabase/functions/verify-play-purchase/index.ts`,
 * `supabase/functions/play-rtdn/index.ts`,
 * `supabase/functions/play-voided-sweep/index.ts` and
 * `supabase/checks/play-rail-check.ts`.
 */

import { playServiceAccountJson } from './env.ts';

/** The Android application id the Developer API path is pinned to. */
export const PLAY_PACKAGE_NAME = 'app.josspaperar';

/** OAuth 2.0 scope required by the Google Play Developer API. */
export const PLAY_API_SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

/** Google OAuth 2.0 token endpoint for the service-account JWT-bearer grant. */
export const PLAY_TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Google Play Developer API v3 base URL. */
export const PLAY_API_BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3';

/** `purchaseState` values returned by `purchases.products.get`. */
export const PURCHASE_STATE = { purchased: 0, canceled: 1, pending: 2 } as const;

/** `acknowledgementState` values returned by `purchases.products.get`. */
export const ACK_STATE = { yetToBeAcknowledged: 0, acknowledged: 1 } as const;

/** `consumptionState` values returned by `purchases.products.get`. */
export const CONSUMPTION_STATE = { yetToBeConsumed: 0, consumed: 1 } as const;

/** Timeout for one Google Play Developer API request. */
export const PROVIDER_TIMEOUT_MS = 15_000;

/** Accepted purchase-token length window. */
export const PURCHASE_TOKEN_MIN_LENGTH = 8;
export const PURCHASE_TOKEN_MAX_LENGTH = 4096;

/** Accepted Play product-id shape. */
export const PRODUCT_ID_PATTERN = /^[a-z0-9_]{1,64}$/;

/** The two service-account fields the JWT-bearer grant needs. */
export interface ServiceAccountCredential {
  readonly clientEmail: string;
  readonly privateKeyPem: string;
}

/** Parse the service-account JSON credential. Returns null when malformed. */
export function parseServiceAccountCredential(raw: string): ServiceAccountCredential | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const clientEmail = record.client_email;
  const privateKey = record.private_key;
  if (typeof clientEmail !== 'string' || clientEmail.length === 0 || clientEmail.length > 320) {
    return null;
  }
  if (!clientEmail.includes('@')) return null;
  if (typeof privateKey !== 'string') return null;
  const pem = privateKey.trim();
  if (!pem.startsWith('-----BEGIN PRIVATE KEY-----')) return null;
  if (!pem.endsWith('-----END PRIVATE KEY-----')) return null;
  return { clientEmail, privateKeyPem: pem };
}

/** Base64url-encode bytes (no padding). */
function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Base64url-encode a UTF-8 string. */
function base64UrlEncodeText(text: string): string {
  return base64UrlEncode(new TextEncoder().encode(text));
}

/** Decode a PKCS#8 PEM private key to DER bytes. */
function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Build the RS256-signed JWT assertion for the OAuth 2.0 JWT-bearer grant. */
export async function signServiceAccountJwt(
  credential: ServiceAccountCredential,
  nowSeconds: number,
): Promise<string> {
  const header = base64UrlEncodeText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64UrlEncodeText(JSON.stringify({
    iss: credential.clientEmail,
    scope: PLAY_API_SCOPE,
    aud: PLAY_TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  }));
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(credential.privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

/** The `purchases.products.get` URL for one purchase token. */
export function productPurchaseUrl(packageName: string, productId: string, token: string): string {
  return `${PLAY_API_BASE}/applications/${encodeURIComponent(packageName)}`
    + `/purchases/products/${encodeURIComponent(productId)}`
    + `/tokens/${encodeURIComponent(token)}`;
}

/** The `purchases.products.acknowledge` URL for one purchase token. */
export function acknowledgeProductPurchaseUrl(
  packageName: string,
  productId: string,
  token: string,
): string {
  return `${productPurchaseUrl(packageName, productId, token)}:acknowledge`;
}

/** The `purchases.products.consume` URL for one purchase token. */
export function consumeProductPurchaseUrl(
  packageName: string,
  productId: string,
  token: string,
): string {
  return `${productPurchaseUrl(packageName, productId, token)}:consume`;
}

/** One Google Play Developer API answer. */
export interface PlayApiResult {
  readonly ok: boolean;
  readonly status: number;
  readonly body?: unknown;
  readonly detail?: string;
}

/** The fetch signature the Developer API calls use (injectable for tests). */
export type PlayFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Options for one Developer API request. */
export interface PlayRequestOptions {
  readonly fetchImpl?: PlayFetch;
  readonly timeoutMs?: number;
}

function playFetch(options: PlayRequestOptions): PlayFetch {
  return options.fetchImpl ?? ((url, init) => fetch(url, init));
}

/** `purchases.products.get` — the purchase record for one token. */
export async function fetchProductPurchase(
  accessToken: string,
  productId: string,
  purchaseToken: string,
  options: PlayRequestOptions = {},
): Promise<PlayApiResult> {
  const response = await playFetch(options)(
    productPurchaseUrl(PLAY_PACKAGE_NAME, productId, purchaseToken),
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(options.timeoutMs ?? PROVIDER_TIMEOUT_MS),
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

/** `purchases.products.acknowledge` — acknowledges a non-consumable purchase. */
export async function acknowledgeProductPurchase(
  accessToken: string,
  productId: string,
  purchaseToken: string,
  options: PlayRequestOptions = {},
): Promise<PlayApiResult> {
  const response = await playFetch(options)(
    acknowledgeProductPurchaseUrl(PLAY_PACKAGE_NAME, productId, purchaseToken),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(options.timeoutMs ?? PROVIDER_TIMEOUT_MS),
    },
  );
  if (response.ok) return { ok: true, status: response.status };
  const detail = await response.text().catch(() => '');
  return { ok: false, status: response.status, detail: detail.slice(0, 300) };
}

/** `purchases.products.consume` — consumes a consumable purchase (also acknowledges it). */
export async function consumeProductPurchase(
  accessToken: string,
  productId: string,
  purchaseToken: string,
  options: PlayRequestOptions = {},
): Promise<PlayApiResult> {
  const response = await playFetch(options)(
    consumeProductPurchaseUrl(PLAY_PACKAGE_NAME, productId, purchaseToken),
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(options.timeoutMs ?? PROVIDER_TIMEOUT_MS),
    },
  );
  if (response.ok) return { ok: true, status: response.status };
  const detail = await response.text().catch(() => '');
  return { ok: false, status: response.status, detail: detail.slice(0, 300) };
}

/** The verified fields read from a Developer API `ProductPurchase` response. */
export interface PlayPurchase {
  readonly productId: string | null;
  readonly purchaseState: number;
  readonly acknowledgementState: number;
  readonly consumptionState: number;
  readonly orderId: string | null;
  readonly purchaseTimeMillis: number;
  readonly obfuscatedAccountId: string | null;
  readonly obfuscatedProfileId: string | null;
}

function nonEmptyString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Parse a Developer API `ProductPurchase` response. Returns null when malformed. */
export function parsePlayPurchase(raw: unknown): PlayPurchase | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const purchaseState = record.purchaseState;
  const acknowledgementState = record.acknowledgementState ?? ACK_STATE.yetToBeAcknowledged;
  const consumptionState = record.consumptionState ?? CONSUMPTION_STATE.yetToBeConsumed;
  const timeRaw = record.purchaseTimeMillis;
  const purchaseTimeMillis = typeof timeRaw === 'number'
    ? timeRaw
    : typeof timeRaw === 'string' && /^\d{1,16}$/.test(timeRaw.trim())
      ? Number(timeRaw.trim())
      : null;
  if (typeof purchaseState !== 'number' || !Number.isInteger(purchaseState)) return null;
  if (typeof acknowledgementState !== 'number' || !Number.isInteger(acknowledgementState)) return null;
  if (typeof consumptionState !== 'number' || !Number.isInteger(consumptionState)) return null;
  if (purchaseTimeMillis === null || !Number.isSafeInteger(purchaseTimeMillis) || purchaseTimeMillis <= 0) {
    return null;
  }
  return {
    productId: nonEmptyString(record, 'productId'),
    purchaseState,
    acknowledgementState,
    consumptionState,
    orderId: nonEmptyString(record, 'orderId'),
    purchaseTimeMillis,
    obfuscatedAccountId: nonEmptyString(record, 'obfuscatedExternalAccountId'),
    obfuscatedProfileId: nonEmptyString(record, 'obfuscatedExternalProfileId'),
  };
}

/** The outcome of the server-side purchase checks. */
export type PurchaseVerdict =
  | {
    readonly ok: true;
    readonly orderId: string | null;
    readonly purchaseTimeIso: string;
    readonly acknowledged: boolean;
    readonly consumed: boolean;
  }
  | { readonly ok: false; readonly code: string; readonly status: number };

/**
 * Validate a parsed purchase against the caller and the requested product.
 *
 * The token must be in the purchased state, belong to the calling account
 * (`obfuscatedExternalAccountId` must equal the caller's user id; a present
 * `obfuscatedExternalProfileId` must equal it too), and name the requested
 * product when the response carries one.
 */
export function verdictForPurchase(
  purchase: PlayPurchase,
  actorId: string,
  productId: string,
): PurchaseVerdict {
  if (purchase.purchaseState === PURCHASE_STATE.canceled) {
    return { ok: false, code: 'purchase_cancelled', status: 409 };
  }
  if (purchase.purchaseState === PURCHASE_STATE.pending) {
    return { ok: false, code: 'purchase_pending', status: 409 };
  }
  if (purchase.purchaseState !== PURCHASE_STATE.purchased) {
    return { ok: false, code: 'purchase_unverifiable', status: 502 };
  }
  if (purchase.productId !== null && purchase.productId !== productId) {
    return { ok: false, code: 'purchase_unverifiable', status: 502 };
  }
  if (purchase.obfuscatedAccountId !== actorId) {
    return { ok: false, code: 'purchase_account_mismatch', status: 403 };
  }
  if (purchase.obfuscatedProfileId !== null && purchase.obfuscatedProfileId !== actorId) {
    return { ok: false, code: 'purchase_account_mismatch', status: 403 };
  }
  return {
    ok: true,
    orderId: purchase.orderId,
    purchaseTimeIso: new Date(purchase.purchaseTimeMillis).toISOString(),
    acknowledged: purchase.acknowledgementState === ACK_STATE.acknowledged,
    consumed: purchase.consumptionState === CONSUMPTION_STATE.consumed,
  };
}

/** The next post-grant settlement step for one purchase. */
export type SettlementAction =
  | 'consume'
  | 'acknowledge'
  | 'mark_consumed'
  | 'mark_acknowledged'
  | 'none';

/** What is recorded in the database and what the provider reports for one purchase. */
export interface SettlementState {
  readonly consumable: boolean;
  readonly recordedConsumed: boolean;
  readonly recordedAcknowledged: boolean;
  readonly observedConsumed: boolean;
  readonly observedAcknowledged: boolean;
}

/**
 * The next settlement step for one purchase.
 *
 * A consumable purchase is consumed (consuming also acknowledges it) and then
 * recorded through `consume_play_purchase`; a non-consumable purchase is
 * acknowledged and then recorded through `ack_play_purchase`. `none` means the
 * purchase is settled and recorded.
 */
export function nextSettlementAction(state: SettlementState): SettlementAction {
  if (state.consumable) {
    if (state.recordedConsumed) return 'none';
    if (state.observedConsumed) return 'mark_consumed';
    return 'consume';
  }
  if (state.recordedAcknowledged) return 'none';
  if (state.observedAcknowledged) return 'mark_acknowledged';
  return 'acknowledge';
}

/** A validated request body. */
export type VerifyRequestBody =
  | { readonly ok: true; readonly purchaseToken: string; readonly productId: string }
  | { readonly ok: false; readonly code: string; readonly status: number };

/** Validate the POST body — only `purchaseToken` and `productId` are read. */
export function parseVerifyRequestBody(raw: unknown): VerifyRequestBody {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'bad_request', status: 400 };
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.purchaseToken !== 'string') {
    return { ok: false, code: 'purchase_token_required', status: 400 };
  }
  const purchaseToken = record.purchaseToken.trim();
  if (purchaseToken.length < PURCHASE_TOKEN_MIN_LENGTH || purchaseToken.length > PURCHASE_TOKEN_MAX_LENGTH) {
    return { ok: false, code: 'bad_purchase_token', status: 400 };
  }
  if (typeof record.productId !== 'string') {
    return { ok: false, code: 'product_id_required', status: 400 };
  }
  const productId = record.productId.trim();
  if (!PRODUCT_ID_PATTERN.test(productId)) {
    return { ok: false, code: 'unknown_product', status: 400 };
  }
  return { ok: true, purchaseToken, productId };
}

/** An HTTP status + stable code pair. */
export interface HttpMapping {
  readonly status: number;
  readonly code: string;
}

/** Map a refusal carried in a Postgres `detail` JSON object to an HTTP answer. */
export function playRefusalToHttp(details: unknown): HttpMapping | null {
  if (typeof details !== 'string' || details.trim().length === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(details);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const refusal = (parsed as Record<string, unknown>).refusal;
  switch (refusal) {
    case 'unknown_product':
      return { status: 400, code: 'unknown_product' };
    case 'bad_purchase_token':
      return { status: 400, code: 'bad_purchase_token' };
    case 'purchase_token_reused':
      return { status: 409, code: 'purchase_token_reused' };
    case 'purchase_payload_mismatch':
      return { status: 409, code: 'purchase_payload_mismatch' };
    case 'not_consumable':
      return { status: 409, code: 'not_consumable' };
    case 'purchase_revoked':
      return { status: 409, code: 'purchase_revoked' };
    case 'cash_rail_closed':
      return { status: 409, code: 'cash_rail_closed' };
    case 'rate_limited':
      return { status: 429, code: 'purchase_rate_limited' };
    case 'not_signed_in':
      return { status: 403, code: 'forbidden' };
    case 'not_clan_head':
      return { status: 403, code: 'not_clan_head' };
    case 'slot_cap_reached':
      return { status: 409, code: 'slot_cap_reached' };
    default:
      return null;
  }
}

/** Map a Google Play Developer API HTTP status to a stable answer. */
export function playApiStatusToHttp(status: number): HttpMapping {
  if (status === 404) return { status: 404, code: 'purchase_not_found' };
  if (status === 400) return { status: 400, code: 'purchase_not_found' };
  return { status: 502, code: 'play_unavailable' };
}

// ═══ THE SHARED OAUTH ACCESS TOKEN — one implementation, one cache ══════════

/** Raised when the Play service-account credential is missing or malformed. */
export class PlayNotConfiguredError extends Error {}

/** Timeout for a Play endpoint call, in milliseconds. */
export const PLAY_PROVIDER_TIMEOUT_MS = 15_000;

let cachedAccessToken: { value: string; expiresAtMs: number } | null = null;

/** Drop the cached OAuth access token (test seam). */
export function resetPlayAccessTokenCache(): void {
  cachedAccessToken = null;
}

/** Injectable seams for `fetchAccessToken`. */
export interface PlayAccessTokenOptions {
  /** Current time in milliseconds. */
  readonly nowMs?: () => number;
  /** Reader for the service-account JSON (defaults to the Edge env). */
  readonly readCredential?: () => string;
  /** Fetch implementation (tests). */
  readonly fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
}

/**
 * Fetch (or reuse) the OAuth 2.0 access token for the Play Developer API via
 * the service-account JWT-bearer grant. The token is cached in-process until
 * 60 s before its expiry. The credential is never logged or returned.
 */
export async function fetchAccessToken(options: PlayAccessTokenOptions = {}): Promise<string> {
  const nowMs = options.nowMs ?? (() => Date.now());
  const readCredential = options.readCredential ?? playServiceAccountJson;
  const fetchImpl = options.fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));

  let raw: string;
  try {
    raw = readCredential();
  } catch {
    throw new PlayNotConfiguredError('service account credential is not set');
  }
  const credential = parseServiceAccountCredential(raw);
  if (!credential) throw new PlayNotConfiguredError('service account credential is malformed');

  if (cachedAccessToken && cachedAccessToken.expiresAtMs > nowMs() + 60_000) {
    return cachedAccessToken.value;
  }

  const assertion = await signServiceAccountJwt(credential, Math.floor(nowMs() / 1000));
  const response = await fetchImpl(PLAY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(PLAY_PROVIDER_TIMEOUT_MS),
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
    expiresAtMs: nowMs() + expiresIn * 1000,
  };
  return payload.access_token;
}

/** The `refusal` code carried in a Postgres `detail` JSON object, or null. */
export function refusalCode(details: unknown): string | null {
  if (typeof details !== 'string' || details.trim().length === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(details);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const refusal = (parsed as Record<string, unknown>).refusal;
  return typeof refusal === 'string' && refusal.length > 0 ? refusal : null;
}

/** Epoch milliseconds → ISO timestamp, or null when the value is not usable. */
export function isoFromMillis(millis: number | null): string | null {
  if (millis === null || !Number.isSafeInteger(millis) || millis <= 0) return null;
  return new Date(millis).toISOString();
}

// ═══ RTDN — the Cloud Pub/Sub push envelope + DeveloperNotification ═════════

function optionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function integerOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d{1,16}$/.test(value.trim())) return Number(value.trim());
  return null;
}

/** One Cloud Pub/Sub push message. */
export interface PubSubPushMessage {
  readonly data: string;
  readonly messageId: string | null;
  readonly publishTime: string | null;
}

/** Parsed push envelope. */
export type PubSubPush =
  | { readonly ok: true; readonly message: PubSubPushMessage }
  | { readonly ok: false; readonly code: 'bad_envelope' };

/** Read `{ message: { data, messageId, publishTime }, subscription }`. */
export function parsePubSubPush(raw: unknown): PubSubPush {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'bad_envelope' };
  }
  const message = (raw as Record<string, unknown>).message;
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return { ok: false, code: 'bad_envelope' };
  }
  const record = message as Record<string, unknown>;
  if (typeof record.data !== 'string' || record.data.length === 0) {
    return { ok: false, code: 'bad_envelope' };
  }
  return {
    ok: true,
    message: {
      data: record.data,
      messageId: optionalString(record, 'messageId'),
      publishTime: optionalString(record, 'publishTime'),
    },
  };
}

/** `voidedPurchaseNotification` fields. */
export interface VoidedPurchaseNotification {
  readonly purchaseToken: string | null;
  readonly orderId: string | null;
  readonly refundType: number | null;
  readonly productType: number | null;
}

/** `oneTimeProductNotification` fields. */
export interface OneTimeProductNotification {
  readonly notificationType: number | null;
  readonly purchaseToken: string | null;
  readonly sku: string | null;
}

/** A decoded `DeveloperNotification`. */
export interface DeveloperNotification {
  readonly packageName: string | null;
  readonly eventTimeMillis: number | null;
  readonly voidedPurchase: VoidedPurchaseNotification | null;
  readonly oneTimeProduct: OneTimeProductNotification | null;
  readonly hasTestNotification: boolean;
  readonly hasSubscriptionNotification: boolean;
  readonly hasPendingRefundReviewNotification: boolean;
}

/** Decode the base64 `message.data` of a Pub/Sub push into a DeveloperNotification. */
export function decodeDeveloperNotification(data: string): DeveloperNotification | null {
  const cleaned = data.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = cleaned + '='.repeat((4 - (cleaned.length % 4)) % 4);
  let text: string;
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    text = new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;

  const voidedRaw = record.voidedPurchaseNotification;
  const voidedPurchase = voidedRaw && typeof voidedRaw === 'object' && !Array.isArray(voidedRaw)
    ? {
      purchaseToken: optionalString(voidedRaw as Record<string, unknown>, 'purchaseToken'),
      orderId: optionalString(voidedRaw as Record<string, unknown>, 'orderId'),
      refundType: integerOrNull((voidedRaw as Record<string, unknown>).refundType),
      productType: integerOrNull((voidedRaw as Record<string, unknown>).productType),
    }
    : null;

  const oneTimeRaw = record.oneTimeProductNotification;
  const oneTimeProduct = oneTimeRaw && typeof oneTimeRaw === 'object' && !Array.isArray(oneTimeRaw)
    ? {
      notificationType: integerOrNull((oneTimeRaw as Record<string, unknown>).notificationType),
      purchaseToken: optionalString(oneTimeRaw as Record<string, unknown>, 'purchaseToken'),
      sku: optionalString(oneTimeRaw as Record<string, unknown>, 'sku'),
    }
    : null;

  return {
    packageName: optionalString(record, 'packageName'),
    eventTimeMillis: integerOrNull(record.eventTimeMillis),
    voidedPurchase,
    oneTimeProduct,
    hasTestNotification: record.testNotification !== undefined && record.testNotification !== null,
    hasSubscriptionNotification: record.subscriptionNotification !== undefined
      && record.subscriptionNotification !== null,
    hasPendingRefundReviewNotification: record.pendingRefundReviewNotification !== undefined
      && record.pendingRefundReviewNotification !== null,
  };
}

/** `oneTimeProductNotification.notificationType` values. */
export const ONE_TIME_NOTIFICATION = { purchased: 1, canceled: 2, rewarded: 3 } as const;

/** Why a DeveloperNotification needs no write. */
export type RtdnIgnoreReason =
  | 'package_mismatch'
  | 'one_time_purchased'
  | 'one_time_rewarded'
  | 'one_time_unknown_type'
  | 'subscription_notification'
  | 'pending_refund_review'
  | 'no_actionable_notification'
  | 'missing_purchase_token';

/** What the RTDN receiver should do with one DeveloperNotification. */
export type RtdnAction =
  | { readonly kind: 'test' }
  | {
    readonly kind: 'revoke';
    readonly purchaseToken: string;
    readonly orderId: string | null;
    readonly refundType: number | null;
    readonly productType: number | null;
    readonly voidedTimeMillis: number | null;
  }
  | { readonly kind: 'cancel'; readonly purchaseToken: string; readonly voidedTimeMillis: number | null }
  | { readonly kind: 'ignore'; readonly reason: RtdnIgnoreReason };

/** Classify a DeveloperNotification into the receiver's action. */
export function classifyDeveloperNotification(notification: DeveloperNotification): RtdnAction {
  if (notification.hasTestNotification) return { kind: 'test' };
  if (notification.packageName !== PLAY_PACKAGE_NAME) {
    return { kind: 'ignore', reason: 'package_mismatch' };
  }
  if (notification.voidedPurchase) {
    const token = notification.voidedPurchase.purchaseToken;
    if (!token) return { kind: 'ignore', reason: 'missing_purchase_token' };
    return {
      kind: 'revoke',
      purchaseToken: token,
      orderId: notification.voidedPurchase.orderId,
      refundType: notification.voidedPurchase.refundType,
      productType: notification.voidedPurchase.productType,
      voidedTimeMillis: notification.eventTimeMillis,
    };
  }
  if (notification.oneTimeProduct) {
    const token = notification.oneTimeProduct.purchaseToken;
    const type = notification.oneTimeProduct.notificationType;
    if (type === ONE_TIME_NOTIFICATION.canceled) {
      if (!token) return { kind: 'ignore', reason: 'missing_purchase_token' };
      return { kind: 'cancel', purchaseToken: token, voidedTimeMillis: notification.eventTimeMillis };
    }
    if (type === ONE_TIME_NOTIFICATION.purchased) {
      return { kind: 'ignore', reason: 'one_time_purchased' };
    }
    if (type === ONE_TIME_NOTIFICATION.rewarded) {
      return { kind: 'ignore', reason: 'one_time_rewarded' };
    }
    return { kind: 'ignore', reason: 'one_time_unknown_type' };
  }
  if (notification.hasSubscriptionNotification) {
    return { kind: 'ignore', reason: 'subscription_notification' };
  }
  if (notification.hasPendingRefundReviewNotification) {
    return { kind: 'ignore', reason: 'pending_refund_review' };
  }
  return { kind: 'ignore', reason: 'no_actionable_notification' };
}

// ═══ voidedpurchases.list — the sweep's URL, window and page parsing ════════

/** Sliding sweep window, in milliseconds (30 days). */
export const VOIDED_SWEEP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** Inset from the 30-day floor, in milliseconds. */
export const VOIDED_SWEEP_WINDOW_INSET_MS = 60 * 1000;

/** Page size requested from `voidedpurchases.list`. */
export const VOIDED_SWEEP_MAX_RESULTS = 1000;

/** `voidedpurchases.list` `type` filter: in-app products only. */
export const VOIDED_SWEEP_TYPE_IN_APP = 0;

/** The sweep window, in epoch milliseconds. */
export interface SweepWindow {
  readonly startTimeMillis: number;
  readonly endTimeMillis: number;
}

/** The window a sweep run asks for: the last 30 days, minus a one-minute floor inset. */
export function sweepWindow(nowMs: number): SweepWindow {
  const endTimeMillis = Math.floor(nowMs);
  return {
    startTimeMillis: endTimeMillis - VOIDED_SWEEP_WINDOW_MS + VOIDED_SWEEP_WINDOW_INSET_MS,
    endTimeMillis,
  };
}

/** The `voidedpurchases.list` URL. Times are epoch MILLISECONDS. */
export function voidedPurchasesUrl(
  packageName: string,
  startTimeMillis: number,
  endTimeMillis: number,
  pageToken: string | null = null,
): string {
  const base = `${PLAY_API_BASE}/applications/${encodeURIComponent(packageName)}/purchases/voidedpurchases`;
  const query = [
    `startTime=${startTimeMillis}`,
    `endTime=${endTimeMillis}`,
    `type=${VOIDED_SWEEP_TYPE_IN_APP}`,
    `maxResults=${VOIDED_SWEEP_MAX_RESULTS}`,
  ];
  if (pageToken !== null && pageToken.length > 0) query.push(`token=${encodeURIComponent(pageToken)}`);
  return `${base}?${query.join('&')}`;
}

/** One `VoidedPurchase` row. */
export interface VoidedPurchase {
  readonly purchaseToken: string | null;
  readonly orderId: string | null;
  readonly voidedTimeMillis: number | null;
  readonly voidedReason: number | null;
  readonly voidedSource: number | null;
  readonly refundType: number | null;
  readonly productType: number | null;
}

/** One `voidedpurchases.list` page. */
export interface VoidedPurchasesPage {
  readonly items: VoidedPurchase[];
  readonly nextPageToken: string | null;
}

/** Parse a `voidedpurchases.list` response. Returns null when malformed. */
export function parseVoidedPurchasesPage(raw: unknown): VoidedPurchasesPage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const rawItems = record.voidedPurchases;
  if (rawItems !== undefined && !Array.isArray(rawItems)) return null;

  const items: VoidedPurchase[] = [];
  for (const entry of (rawItems ?? []) as unknown[]) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    items.push({
      purchaseToken: optionalString(row, 'purchaseToken'),
      orderId: optionalString(row, 'orderId'),
      voidedTimeMillis: integerOrNull(row.voidedTimeMillis),
      voidedReason: integerOrNull(row.voidedReason),
      voidedSource: integerOrNull(row.voidedSource),
      refundType: integerOrNull(row.refundType),
      productType: integerOrNull(row.productType),
    });
  }

  let nextPageToken: string | null = null;
  const pagination = record.tokenPagination;
  if (pagination && typeof pagination === 'object' && !Array.isArray(pagination)) {
    nextPageToken = optionalString(pagination as Record<string, unknown>, 'nextPageToken');
  }
  return { items, nextPageToken };
}
