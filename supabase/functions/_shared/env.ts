/**
 * Edge-Function environment access — SCRUM-54b (doc 19 §4.4).
 *
 * THE ONE RULE THIS FILE EXISTS TO ENFORCE: **the client never sees a secret.**
 * Every value here is read from `Deno.env` inside the Edge runtime and is never
 * returned in a response, logged, or embedded in an error message.
 *
 * Supabase INJECTS the Supabase-owned variables into every Edge Function, and
 * any name starting with `SUPABASE_` is RESERVED — so nothing here is something
 * a human sets (doc 19 §4.4 correction #1). The modern
 * `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` are JSON dicts; the
 * legacy `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` are read as a
 * fallback because they keep working until end-2026.
 *
 * `FAL_KEY` is the ONLY variable a human supplies:
 *   local  → `supabase/functions/.env` (gitignored, auto-loaded)
 *   hosted → `supabase secrets set --env-file supabase/functions/.env`
 */

/** Pull `key` out of a Supabase JSON-dict env var, tolerating junk. */
function dictValue(raw: string | undefined, key: string): string | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value === 'string' && value.length > 0) return value;
    }
  } catch {
    // a malformed dict is not a crash — fall through to the legacy variable
  }
  return null;
}

export function supabaseUrl(): string {
  const value = Deno.env.get('SUPABASE_URL');
  if (!value) throw new Error('SUPABASE_URL is not set — the platform injects it');
  return value;
}

/** The client-safe key (RLS applies). Used only to verify a caller's JWT. */
export function publishableKey(): string {
  const value = dictValue(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'), 'default')
    ?? Deno.env.get('SUPABASE_ANON_KEY');
  if (!value) throw new Error('no publishable key available');
  return value;
}

/**
 * Every full-privilege token a scheduler may legitimately present, deduped: both the
 * `sb_secret_…` keys and the legacy service-role JWT, because a hosted project sets both and
 * they are different strings. Either bypasses RLS, so accepting either widens nothing; refusing
 * the legacy one turned a nightly drain into a silent 403. Removing a key from the environment
 * removes it from this list.
 */
export function secretKeys(): string[] {
  const candidates = [
    dictValue(Deno.env.get('SUPABASE_SECRET_KEYS'), 'default'),
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  ];
  const values = candidates.filter((v): v is string => typeof v === 'string' && v.length > 0);
  // Dedupe: on a project with only the legacy key, the dict lookup yields the same string.
  return [...new Set(values)];
}

/** The server-only key (BYPASSES RLS). Reaches the money-path RPCs and Storage. */
export function secretKey(): string {
  const value = secretKeys()[0];
  if (!value) throw new Error('no secret key available');
  return value;
}

/** SHA-256 digest of a UTF-8 string, as 32 bytes. */
async function sha256Bytes(text: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

/** Fixed-length byte compare with no early exit. */
function digestsEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let differing = 0;
  for (let index = 0; index < a.length; index += 1) differing |= a[index] ^ b[index];
  return differing === 0;
}

/**
 * Does this caller hold a full-privilege key?
 *
 * Compares SHA-256 digests of both values in a fixed-length byte loop.
 */
export async function acceptsSecretKey(presented: string | null): Promise<boolean> {
  if (!presented) return false;
  const presentedDigest = await sha256Bytes(presented);
  for (const key of secretKeys()) {
    if (digestsEqual(presentedDigest, await sha256Bytes(key))) return true;
  }
  return false;
}

/** The Path C API key — the only metered spend in the MVP (ADR-002). */
export function falKey(): string {
  const value = Deno.env.get('FAL_KEY');
  if (!value) {
    throw new Error(
      'FAL_KEY is not set. Local: supabase/functions/.env (gitignored). '
      + 'Hosted: supabase secrets set --env-file supabase/functions/.env',
    );
  }
  return value;
}

/** The Google Play Developer API service-account credential JSON. */
export function playServiceAccountJson(): string {
  const value = Deno.env.get('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON');
  if (!value) {
    throw new Error(
      'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not set. '
      + 'Hosted: supabase secrets set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=@service-account.json',
    );
  }
  return value;
}

/** The OIDC audience + service-account email the RTDN push receiver expects. */
export interface PlayRtdnConfig {
  readonly audience: string;
  readonly serviceAccountEmail: string;
}

/**
 * The `play-rtdn` OIDC expectation from `PLAY_RTDN_AUDIENCE` and
 * `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL`. Returns null when either is unset.
 */
export function playRtdnConfig(): PlayRtdnConfig | null {
  const audience = Deno.env.get('PLAY_RTDN_AUDIENCE')?.trim() ?? '';
  const serviceAccountEmail = Deno.env.get('PLAY_RTDN_SERVICE_ACCOUNT_EMAIL')?.trim() ?? '';
  if (audience.length === 0 || serviceAccountEmail.length === 0) return null;
  return { audience, serviceAccountEmail };
}
