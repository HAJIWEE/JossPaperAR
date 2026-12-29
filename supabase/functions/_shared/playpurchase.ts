/**
 * Google Play Developer API purchase verification — pure helpers.
 *
 * Shared by `supabase/functions/verify-play-purchase/index.ts` and
 * `supabase/checks/play-rail-check.ts`. Uses only `globalThis.crypto`, so the
 * same module runs in the Deno Edge runtime and under Node.
 */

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
    case 'rate_limited':
      return { status: 429, code: 'purchase_rate_limited' };
    case 'not_signed_in':
      return { status: 403, code: 'forbidden' };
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
