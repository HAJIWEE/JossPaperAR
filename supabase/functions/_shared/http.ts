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

export interface ResponseOptions {
  /** `false` omits every `Access-Control-*` header from the response. */
  readonly cors?: boolean;
}

export function json(body: unknown, status = 200, options: ResponseOptions = {}): Response {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.cors !== false) Object.assign(headers, corsHeaders);
  return new Response(JSON.stringify(body), { status, headers });
}

/** The error shape the client switches on. `code` is the contract. */
export interface ErrorBody {
  readonly error: string;
  readonly code: string;
  readonly detail?: string;
}

export function fail(
  code: string,
  status: number,
  detail?: string,
  options: ResponseOptions = {},
): Response {
  const body: ErrorBody = detail ? { error: code, code, detail } : { error: code, code };
  return json(body, status, options);
}

/** JSON answer with no CORS headers — for the operator/scheduler entries. */
export function operatorJson(body: unknown, status = 200): Response {
  return json(body, status, { cors: false });
}

/** Error answer with no CORS headers and no detail — for the operator/scheduler entries. */
export function operatorFail(code: string, status: number): Response {
  return json({ error: code, code }, status, { cors: false });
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
    case 'C0001':
      // t_900845eb: server-side consent enforcement (flag-gated). The RPC raised
      // because the actor has no granted ritual_data consent. The client maps this
      // code to a re-consent prompt — never a generic 500 dead-end. Shared by
      // award-service (submit_burn) and cartoonize-orchestrator (request_cartoonize).
      return { status: 403, code: 'consent_required' };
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
 * The platform-observed client address, or null when the header is absent.
 *
 * Reads ONLY `cf-connecting-ip`; never reads `x-forwarded-for`. The extraction
 * contract is asserted by `check:clientaddr`.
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
