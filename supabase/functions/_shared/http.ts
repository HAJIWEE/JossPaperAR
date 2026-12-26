/**
 * HTTP plumbing for the Edge Functions — CORS, JSON, and one honest error map.
 *
 * The map matters more than it looks: the client must never render a raw
 * Postgres error (doc 11 §5 — "a rate-limited user should see *shrine busy*
 * language, not *429*"). Each error surface therefore carries a stable
 * `code` the client turns into copy, and an HTTP status for the transport.
 */

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, idempotency-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function preflight(): Response {
  return new Response('ok', { headers: corsHeaders });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** The error shape the client switches on. `code` is the contract. */
export interface ErrorBody {
  readonly error: string;
  readonly code: string;
  readonly detail?: string;
}

export function fail(code: string, status: number, detail?: string): Response {
  const body: ErrorBody = detail ? { error: code, code, detail } : { error: code, code };
  return json(body, status);
}

/**
 * Log a driver/provider message SERVER-SIDE and never return it.
 *
 * ⚠️ doc 12 §A.3 S7: *the client never sees stack traces or provider errors*.
 * `fail(code, status, detail)` puts `detail` straight into the response body, so
 * handing it a Postgres `RAISE` text, a PostgREST message, a Storage error or a
 * fal.ai error string is an information leak (SCRUM-245, review 2026-11-29).
 *
 * The stable `code` is the contract the client switches on; the message belongs
 * in the operator log, where it is still available when a job needs explaining.
 */
export function logDetail(context: string, detail: unknown): void {
  let text: string;
  if (typeof detail === 'string') {
    text = detail;
  } else {
    try {
      text = JSON.stringify(detail);
    } catch {
      text = String(detail);
    }
  }
  console.error(`[${context}] ${text}`);
}

/**
 * Turn a Postgres/RPC error into an HTTP status plus a stable code.
 *
 * The SQLSTATEs come from the RPCs themselves (see the migrations):
 *   42501 not yours / not signed in        → 403 forbidden
 *   23505 already exists (replayed id)     → 409 conflict
 *   22000 payload mismatch                 → 400 bad_request
 *   22023 bad argument                     → 400 bad_request
 *   P0001 raised business rule             → 429 busy / spent, else 400
 */
export function rpcErrorToHttp(error: { code?: string | null; message?: string | null } | null): {
  status: number;
  code: string;
} {
  const sqlstate = (error?.code ?? '').toUpperCase();
  const message = (error?.message ?? '').toLowerCase();

  switch (sqlstate) {
    case '42501':
      return { status: 403, code: 'forbidden' };
    case '23505':
      return { status: 409, code: 'conflict' };
    case '22000':
      return { status: 400, code: 'idempotency_payload_mismatch' };
    case '22023':
      return { status: 400, code: 'bad_request' };
    case 'P0001':
      if (message.includes('busy')) return { status: 429, code: 'shrine_busy' };
      if (message.includes('allowance is complete')) {
        return { status: 429, code: 'allowance_spent' };
      }
      if (message.includes('ceiling') || message.includes('could not be consumed')) {
        return { status: 409, code: 'refused' };
      }
      return { status: 400, code: 'refused' };
    default:
      return { status: 500, code: 'internal' };
  }
}

/**
 * The PLATFORM-observed client address (SCRUM-270 AC4) — or null.
 *
 * ⚠️ ONLY `cf-connecting-ip` is read. Every request to
 * `https://<ref>.supabase.co/functions/v1/…` crosses Cloudflare before it
 * reaches the edge runtime, and Cloudflare sets `cf-connecting-ip` from the
 * real TCP connection — REPLACING any value the client sent. A client-supplied
 * `x-forwarded-for` is the one thing this must never read: Cloudflare APPENDS
 * to it (its first entry is whatever the client typed — forgeable; rotate it
 * per account and a naive limiter hands out a fresh bucket each time), and its
 * last entry can be a proxy IP (one shared bucket for everyone). With Cloudflare
 * in front, `cf-connecting-ip` cannot be forged by rotating headers.
 *
 * Missing (local stack — `supabase functions serve` has no Cloudflare) → null →
 * `request_cartoonize` skips the tripwire for that request: a DOCUMENTED
 * fail-open. The global AI-budget stop-rule still caps the day's spend, so the
 * worst case is the pre-SCRUM-270 behaviour, never unlimited spend.
 */
export function platformClientAddress(req: Request): string | null {
  const value = req.headers.get('cf-connecting-ip')?.trim();
  return value && value.length > 0 ? value : null;
}

/**
 * Read the caller's JWT from the Authorization header. Returns null when the
 * header is missing or is not a bearer token — never a partial value.
 */
export function bearerToken(req: Request): string | null {
  const header = req.headers.get('Authorization') ?? req.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

/** The Idempotency-Key header (doc 19 §3.1 F2). */
export function idempotencyKey(req: Request): string | null {
  return req.headers.get('Idempotency-Key') ?? req.headers.get('idempotency-key');
}
