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

/** The verified fields read from a Developer API `ProductPurchase` response. */
export interface PlayPurchase {
  readonly productId: string | null;
  readonly purchaseState: number;
  readonly acknowledgementState: number;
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
  const timeRaw = record.purchaseTimeMillis;
  const purchaseTimeMillis = typeof timeRaw === 'number'
    ? timeRaw
    : typeof timeRaw === 'string' && /^\d{1,16}$/.test(timeRaw.trim())
      ? Number(timeRaw.trim())
      : null;
  if (typeof purchaseState !== 'number' || !Number.isInteger(purchaseState)) return null;
  if (typeof acknowledgementState !== 'number' || !Number.isInteger(acknowledgementState)) return null;
  if (purchaseTimeMillis === null || !Number.isSafeInteger(purchaseTimeMillis) || purchaseTimeMillis <= 0) {
    return null;
  }
  return {
    productId: nonEmptyString(record, 'productId'),
    purchaseState,
    acknowledgementState,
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
  };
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
