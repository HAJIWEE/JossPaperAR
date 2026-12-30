/**
 * Google OIDC ID-token verification for the `play-rtdn` Cloud Pub/Sub push
 * receiver — RS256 over WebCrypto, no dependency.
 *
 * Verifies a Google-issued ID token (`Authorization: Bearer <token>` of a
 * push delivery) against Google's JWKS.
 *
 * Contract:
 *   · the signature must verify against a Google JWKS key whose `kid` matches
 *     the token header — key set from `GOOGLE_JWKS_URL`, cached for at most
 *     one hour, refetched once on an unknown `kid`;
 *   · `alg` must be RS256 — anything else (including `none`) is refused;
 *   · `iss` is `https://accounts.google.com` or `accounts.google.com`;
 *   · `aud` equals the expected audience;
 *   · `email` equals the expected service-account address and
 *     `email_verified` is `true`;
 *   · `exp` is in the future, with at most 5 minutes of clock skew.
 *
 * Failures are a stable code only — the token itself is never returned, logged
 * or echoed.
 */

/** Google's public signing-key set for ID tokens. */
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

/** The two spellings Google uses for its own issuer. */
export const GOOGLE_OIDC_ISSUERS: readonly string[] = [
  'https://accounts.google.com',
  'accounts.google.com',
];

/** Accepted clock skew when checking `exp`, in seconds. */
export const GOOGLE_OIDC_MAX_SKEW_SECONDS = 300;

/** Upper bound on the JWKS cache lifetime, in milliseconds. */
export const GOOGLE_JWKS_MAX_AGE_MS = 60 * 60 * 1000;

/** Shortest gap between two JWKS fetches, in milliseconds. */
export const GOOGLE_JWKS_MIN_REFRESH_MS = 30 * 1000;

/** Timeout for the JWKS fetch, in milliseconds. */
export const GOOGLE_JWKS_TIMEOUT_MS = 10_000;

/** What the caller expects a Google ID token to assert. */
export interface GoogleOidcExpectation {
  /** The audience the push subscription was registered with. */
  readonly audience: string;
  /** The service account whose OIDC token the subscription sends. */
  readonly serviceAccountEmail: string;
  /** Current time in epoch seconds. */
  readonly nowSeconds: number;
}

/** A Google signing key, reduced to the RSA modulus and exponent. */
export interface GoogleSigningKey {
  readonly kid: string;
  readonly kty: string;
  readonly n: string;
  readonly e: string;
}

/** Resolves a Google signing key by token-header `kid`. */
export type GoogleKeyResolver = (kid: string) => Promise<GoogleSigningKey | null>;

/** Stable failure codes. */
export type GoogleOidcFailure =
  | 'malformed_token'
  | 'unsupported_alg'
  | 'unknown_key'
  | 'bad_signature'
  | 'bad_issuer'
  | 'bad_audience'
  | 'bad_email'
  | 'email_unverified'
  | 'expired';

/** Verification verdict. */
export type GoogleOidcResult =
  | { readonly ok: true; readonly email: string }
  | { readonly ok: false; readonly code: GoogleOidcFailure };

function decodeBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const padded = text.replace(/-/g, '+').replace(/_/g, '/')
    + '='.repeat((4 - (text.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function decodeJsonSegment(segment: string): Record<string, unknown> | null {
  const bytes = decodeBase64Url(segment);
  if (!bytes) return null;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Parse a Google JWKS document into a `kid` → signing-key map. */
export function parseGoogleJwks(raw: unknown): Map<string, GoogleSigningKey> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const keys = (raw as Record<string, unknown>).keys;
  if (!Array.isArray(keys)) return null;

  const resolved = new Map<string, GoogleSigningKey>();
  for (const entry of keys) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    if (record.kty !== 'RSA') continue;
    if (record.alg !== undefined && record.alg !== 'RS256') continue;
    if (record.use !== undefined && record.use !== 'sig') continue;
    const kid = record.kid;
    const n = record.n;
    const e = record.e;
    if (typeof kid !== 'string' || kid.length === 0 || kid.length > 256) continue;
    if (typeof n !== 'string' || n.length === 0 || n.length > 2048) continue;
    if (typeof e !== 'string' || e.length === 0 || e.length > 64) continue;
    resolved.set(kid, { kid, kty: 'RSA', n, e });
  }
  return resolved;
}

/** Default JWKS fetch — the Google certs endpoint, bounded by a timeout. */
async function fetchGoogleJwks(): Promise<unknown> {
  const response = await fetch(GOOGLE_JWKS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(GOOGLE_JWKS_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`google jwks ${response.status}`);
  return await response.json();
}

/** Options for `createGoogleKeyResolver`. */
export interface GoogleKeyResolverOptions {
  /** Override the JWKS source (tests). */
  readonly fetchJwks?: () => Promise<unknown>;
  /** Override the clock in milliseconds (tests). */
  readonly nowMs?: () => number;
  /** Cache lifetime in milliseconds, at most one hour. */
  readonly maxAgeMs?: number;
  /** Shortest gap between two JWKS fetches in milliseconds. */
  readonly minRefreshMs?: number;
}

/**
 * Create a `kid` → key resolver backed by Google's JWKS. Keys are cached for at
 * most `maxAgeMs` (default and ceiling: one hour); an unknown `kid` triggers a
 * refetch, floored to at most one fetch per `minRefreshMs`.
 */
export function createGoogleKeyResolver(options: GoogleKeyResolverOptions = {}): GoogleKeyResolver {
  const fetchJwks = options.fetchJwks ?? fetchGoogleJwks;
  const nowMs = options.nowMs ?? (() => Date.now());
  const maxAgeMs = Math.min(
    Math.max(options.maxAgeMs ?? GOOGLE_JWKS_MAX_AGE_MS, 0),
    GOOGLE_JWKS_MAX_AGE_MS,
  );
  const minRefreshMs = Math.max(options.minRefreshMs ?? GOOGLE_JWKS_MIN_REFRESH_MS, 0);

  let keys = new Map<string, GoogleSigningKey>();
  let fetchedAtMs = Number.NEGATIVE_INFINITY;
  let inflight: Promise<void> | null = null;

  const load = (): Promise<void> => {
    if (!inflight) {
      inflight = (async () => {
        try {
          const parsed = parseGoogleJwks(await fetchJwks());
          if (!parsed) throw new Error('google jwks document is malformed');
          keys = parsed;
          fetchedAtMs = nowMs();
        } finally {
          inflight = null;
        }
      })();
    }
    return inflight;
  };

  return async (kid: string): Promise<GoogleSigningKey | null> => {
    if (keys.size === 0 || nowMs() - fetchedAtMs >= maxAgeMs) await load();
    const cached = keys.get(kid);
    if (cached) return cached;
    if (nowMs() - fetchedAtMs >= minRefreshMs) await load();
    return keys.get(kid) ?? null;
  };
}

async function verifyRs256(
  key: GoogleSigningKey,
  signingInput: string,
  signatureSegment: string,
): Promise<boolean> {
  const signature = decodeBase64Url(signatureSegment);
  if (!signature) return false;
  try {
    const imported = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: key.n, e: key.e, ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      imported,
      signature,
      new TextEncoder().encode(signingInput),
    );
    return verified === true;
  } catch {
    return false;
  }
}

function audienceMatches(claim: unknown, audience: string): boolean {
  if (typeof claim === 'string') return claim === audience;
  if (Array.isArray(claim)) return claim.some((entry) => entry === audience);
  return false;
}

/**
 * Verify a Google OIDC ID token against the expectation and a key resolver.
 * Returns `{ ok: true, email }` only when EVERY check passes.
 */
export async function verifyGoogleIdToken(
  token: string,
  expectation: GoogleOidcExpectation,
  resolveKey: GoogleKeyResolver,
): Promise<GoogleOidcResult> {
  if (token.length === 0 || token.length > 8192) return { ok: false, code: 'malformed_token' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, code: 'malformed_token' };

  const header = decodeJsonSegment(parts[0]);
  const claims = decodeJsonSegment(parts[1]);
  if (!header || !claims) return { ok: false, code: 'malformed_token' };
  if (header.alg !== 'RS256') return { ok: false, code: 'unsupported_alg' };
  if (typeof header.kid !== 'string' || header.kid.length === 0) {
    return { ok: false, code: 'malformed_token' };
  }

  let key: GoogleSigningKey | null = null;
  try {
    key = await resolveKey(header.kid);
  } catch {
    key = null;
  }
  if (!key) return { ok: false, code: 'unknown_key' };

  const signatureOk = await verifyRs256(key, `${parts[0]}.${parts[1]}`, parts[2]);
  if (!signatureOk) return { ok: false, code: 'bad_signature' };

  if (typeof claims.iss !== 'string' || !GOOGLE_OIDC_ISSUERS.includes(claims.iss)) {
    return { ok: false, code: 'bad_issuer' };
  }
  if (!audienceMatches(claims.aud, expectation.audience)) {
    return { ok: false, code: 'bad_audience' };
  }
  if (typeof claims.email !== 'string' || claims.email !== expectation.serviceAccountEmail) {
    return { ok: false, code: 'bad_email' };
  }
  if (claims.email_verified !== true) return { ok: false, code: 'email_unverified' };
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) {
    return { ok: false, code: 'malformed_token' };
  }
  if (expectation.nowSeconds > claims.exp + GOOGLE_OIDC_MAX_SKEW_SECONDS) {
    return { ok: false, code: 'expired' };
  }
  return { ok: true, email: claims.email };
}
