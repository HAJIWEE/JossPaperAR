/**
 * ritual-map.ts — the pure half of the service layer: turns server responses into events on the
 * offering state machine (`src/domain/slice.ts` decides what they mean).
 *
 * ⚠️ Pure (imports nothing native), so `check:lib` can assert the whole mapping with no network,
 * key or React Native runtime; `ritual.ts` beside it holds the device half. Merging the two would
 * silently stop the mapping being assertable.
 *
 * The three outcomes:
 *   `styled`  → STYLED. The sprite exists.
 *   `queued`  → BUDGET_PARKED (rule ③): the orchestrator answers HTTP 200 with `code: 'shrine_busy'`
 *               when the day's AI budget is spent (SCRUM-59 / ADR-006).
 *   `failed`  → GENERATION_FAILED (rule ②): the capture is spent (`unique(capture_id)`), so only a
 *               NEW capture can continue.
 *
 * It never decides a band (ADR-005) and never writes money (`award-service` is the only writer).
 */

import type { SliceEvent } from '../domain/slice.ts';

/** What the orchestrator can answer. Anything else is a failure. */
export type JobStatus = 'queued' | 'processing' | 'styled' | 'failed' | 'rejected';

export interface OrchestratorResponse {
  readonly job_id: string;
  readonly status: string;
  /** Rule ③: present and true when the AI-budget stop-rule parked the job. */
  readonly queued?: boolean;
  /** Rule ③: the code the client keys its copy off — 'shrine_busy'. */
  readonly code?: string;
  readonly styled_path?: string;
  readonly already_requested?: boolean;
}

export type Outcome =
  | { readonly kind: 'ok'; readonly events: readonly SliceEvent[]; readonly jobId: string }
  /**
   * The request itself could not be made — offline, a 5xx, an unparseable body.
   * ⚠️ This is NOT rule ②: no generation was attempted, so no capture was spent
   * and the offering is intact. Reporting it as GENERATION_FAILED would tell the
   * player to re-capture for a problem that never reached the server.
   */
  | { readonly kind: 'transient'; readonly reason: string };

/**
 * Map an orchestrator response onto state-machine events.
 *
 * PURE and exported separately from the fetch, so the mapping is assertable
 * without a network or an API key — which is how `check:slice` proves that a
 * `shrine_busy` becomes a PARK rather than a failure.
 */
export function eventsFromResponse(res: OrchestratorResponse): readonly SliceEvent[] {
  // Rule ③ FIRST. `shrine_busy` also carries `status: 'queued'`, so testing the
  // status before the code would file a parked job as a plain queued draft and
  // lose the fact that the budget — not the offer — stopped it.
  if (res.queued === true || res.code === 'shrine_busy') {
    return [{ type: 'BUDGET_PARKED' }];
  }

  const status = String(res.status ?? '').toLowerCase();

  if (status === 'styled' || status === 'completed') {
    return [{ type: 'STYLED', spritePath: res.styled_path ?? `styled/${res.job_id}` }];
  }

  if (status === 'failed' || status === 'rejected' || status === 'error') {
    // Rule ② — the capture is spent. `nextAction` will return 'recapture'.
    return [{ type: 'GENERATION_FAILED' }];
  }

  // 'queued' / 'processing' — a job exists and is legitimately in flight. The
  // offering waits; the UI polls. NOT a park, NOT a failure.
  return [{ type: 'CART_DRAFT' }];
}

/**
 * The sprite key carried by a successful outcome, or `null`.
 *
 * ⚠️ A function, not an inline loop in the screen: the key exists only inside the `STYLED` event,
 * a property of the decision rather than the response body. `null` for anything that is not a
 * `STYLED` outcome (park, failure, transport error) — `/burn` must not sign a key never uploaded.
 */
export function styledPathOf(outcome: Outcome): string | null {
  if (outcome.kind !== 'ok') return null;
  for (const event of outcome.events) {
    if (event.type === 'STYLED') return event.spritePath;
  }
  return null;
}

/**
 * Failure codes that mean "the request never got an answer", as opposed to a
 * refusal the server understood and meant. The two must not be conflated: a
 * transport failure leaves the capture UNSPENT, so the offering is still whole.
 */
const TRANSPORT_CODES = new Set([
  'not_authenticated',
  'network_error',
  'service_unavailable',
  'bad_response',
  'too_many_requests',
  'timeout',
]);

/** True when a server error code is a transport problem, not a real refusal. */
export function isTransportCode(code: string): boolean {
  return TRANSPORT_CODES.has(code);
}

/**
 * ⚠️ SCRUM-152 — the server's consent-required code: `submit_burn` and `request_cartoonize` raise
 * SQLSTATE `C0001`, mapped by `rpcErrorToHttp` to `{ status: 403, code: 'consent_required' }`. It
 * is a refusal the server understood and meant — NOT transient and NOT retryable, so it is
 * deliberately not in `TRANSPORT_CODES`. The backend gate reads
 * `app_config.current_notice_version`, so the client matches on this stable code string only.
 */
export const CONSENT_REQUIRED_CODE = 'consent_required';

/** True when a failure is the server demanding ritual_data consent (a refusal, not a retry). */
export function isConsentRequired(reason: string): boolean {
  return reason === CONSENT_REQUIRED_CODE;
}

/**
 * The reason string for a non-2xx answer: the server's own `code` when it sent
 * one, otherwise `http_<status>`. Surfaced (not swallowed) so the screen and the
 * log can tell "the daily quota is spent" from "the network blinked".
 */
export function httpFailureReason(status: number, body: unknown): string {
  const code = (body as { code?: unknown } | null | undefined)?.code;
  if (typeof code === 'string' && code.trim().length > 0) return code.trim();
  return `http_${status}`;
}

/**
 * Map a non-2xx HTTP answer onto an `Outcome`.
 *
 * A refusal (a 4xx the server meant, or a 5xx it did not) never spent a capture, so it returns
 * `transient` with the server's code and leaves the offering whole. Rule ② belongs only to a
 * generation that actually ran and failed, which arrives on the 2xx path (`status: 'failed'`) —
 * reporting a refusal as `GENERATION_FAILED` would tell the player to re-capture for nothing.
 */
export function outcomeFromHttpFailure(status: number, body: unknown): Outcome {
  return { kind: 'transient', reason: httpFailureReason(status, body) };
}

/**
 * ── THE PREPARING SCREEN'S VERDICT: the anti-hang decision ──────────────────
 *
 * `requestCartoonize` answers immediately, but the job may still be in flight (`CART_DRAFT` when
 * `already_requested: true` lands on a `processing`/`running` row). Contract:
 *   · every outcome resolves to something the UI can render, and
 *   · `'again'` is only returned while a bound remains, so the poll loop terminates.
 *
 * The bound lives here (the decision); the poll interval lives in the screen. Re-asking is free:
 * `request_cartoonize` is idempotent per capture (`unique(capture_id)`) and returns the existing
 * row without reaching the provider.
 */

/** How many times the preparing screen may re-ask before it stops waiting. */
export const MAX_PROBES = 20;

export type ProbeVerdict =
  /** A sprite exists — go on to the fire. */
  | 'done'
  /** Rule ③: parked by the budget stop-rule. Free, and worth retrying. */
  | 'parked'
  /** Rule ②: the capture is spent — only a NEW capture can continue. */
  | 'spent'
  /** Nothing to wait for: show the retry affordance. */
  | 'retriable'
  /** Legitimately in flight and the bound has not been reached: poll again. */
  | 'again';

export function probeVerdict(
  outcome: Outcome,
  probesMade: number,
  maxProbes: number = MAX_PROBES,
): ProbeVerdict {
  // The request never got an answer (or was refused): nothing is in flight on
  // this client's behalf, so waiting would be waiting for nothing.
  if (outcome.kind === 'transient') return 'retriable';

  const event = outcome.events[0];
  switch (event?.type) {
    case 'BUDGET_PARKED':
      return 'parked';
    case 'GENERATION_FAILED':
      return 'spent';
    case 'STYLED':
      return 'done';
    case 'CART_DRAFT':
      return probesMade < maxProbes ? 'again' : 'retriable';
    default:
      // ⚠️ An explicit `default`, NOT a fall-through to 'again'. An empty event
      // list, or an event type this build does not know, must RESOLVE. Falling
      // through would hang the spinner on exactly the response nobody
      // anticipated — which is how the original defect survived review.
      return 'retriable';
  }
}

/**
 * ── THE UPLOAD'S VERDICT: did the PHOTO fail, or did the NETWORK? ───────────
 *
 * ⚠️ SCRUM-124 AC 3, and it is not cosmetic. `/preparing` used to mark EVERY
 * upload failure `spent` — the branch whose own comment says *"the capture is
 * spent, offering a retry would be a lie"* — and show *"This offering cannot be
 * prepared · Offer a new photo"* for both. So a momentary network blip during the
 * upload threw away a perfectly good offering and told the player to photograph
 * the object again. The two causes are not the same event and must not share copy:
 *
 *   unusable → the SAME photo cannot succeed. Storage refused the bytes on a
 *              ground that does not change between attempts (too large, wrong
 *              MIME), or the client's own shrink loop gave up. A new capture is
 *              genuinely the only way on — which is what `spent` MEANS.
 *   retry    → nothing about the photo is wrong: a dropped connection, a 5xx, or
 *              a session that needs re-adopting. `registerCapture` now tolerates
 *              a duplicate key, so re-running the whole step is safe and free.
 *
 * ⚠️ THE DEFAULT IS `retry`, deliberately. An unrecognised failure must never be
 * allowed to DESTROY an offering: waiting one more round costs nothing, while
 * telling a player their photo is unusable when it is not is unrecoverable (the
 * object has usually been put away by then).
 */

export type UploadVerdict = 'unusable' | 'retry';

/**
 * The parts of a failure that decide the verdict — a message and a status, never
 * the bytes. Shaped to accept Supabase's `StorageError` (`status` · `statusCode`)
 * and `StorageApiError` (`code`) without this module importing either: keeping it
 * structurally typed is what keeps this file loadable under plain Node.
 */
export interface UploadFailureSignal {
  readonly status?: number;
  readonly statusCode?: string;
  readonly code?: string;
  readonly message?: string;
}

/**
 * The service's own error codes for "these bytes can never be accepted"
 * (supabase.com/docs/guides/storage/debugging/error-codes). `capture_unusable` is
 * OURS — it is what the client's shrink loop reports when it gives up.
 */
const UNUSABLE_UPLOAD_CODES = new Set([
  'EntityTooLarge',
  'PayloadTooLarge',
  'InvalidMimeType',
  'invalid_mime_type',
  'capture_unusable',
]);

/**
 * Message fallbacks, lower-cased. ⚠️ These duplicate the codes ON PURPOSE: the
 * 413 the PM hit on glass arrived as *"The object exceeded the maximum allowed
 * size"* with the code absent, so keying only on codes would have classified the
 * one failure we have actually seen as retryable.
 */
const UNUSABLE_UPLOAD_PATTERNS = [
  'payload too large',
  'exceeded the maximum allowed size',
  'entity too large',
  'mime type',
];

export function uploadFailureVerdict(failure: UploadFailureSignal): UploadVerdict {
  // ⚠️ The too-large refusal arrives as HTTP 400 with `statusCode: "413"`, not as an HTTP 413
  // (measured 2026-10-17, local storage API) — `statusCode` carries it; `status` is the fallback.
  if (failure.status === 413 || failure.statusCode === '413') return 'unusable';

  if (failure.code && UNUSABLE_UPLOAD_CODES.has(failure.code)) return 'unusable';
  if (failure.statusCode && UNUSABLE_UPLOAD_CODES.has(failure.statusCode)) return 'unusable';

  const message = (failure.message ?? '').toLowerCase();
  if (UNUSABLE_UPLOAD_PATTERNS.some((pattern) => message.includes(pattern))) return 'unusable';

  // Everything else — offline, DNS, TLS, a 5xx, an expired session — leaves the
  // photo intact. Re-running the step is free and is the honest next action.
  return 'retry';
}

/**
 * ── IS THE OBJECT ALREADY THERE? (the upload's idempotency test) ────────────
 *
 * Treat a 409 on upload as success: the object is present with the same bytes (same source photo,
 * deterministic resize). Send NO `upsert` — the `captures` bucket has only INSERT and SELECT
 * policies, so an upsert on an existing object answers 403 AccessDenied (row-level security).
 * Measured against the local stack: absent/no-upsert → 200; exists/no-upsert → 409
 * KeyAlreadyExists; exists/upsert → 403. Storage permissions are deliberately not widened.
 */
const ALREADY_PRESENT_CODES = new Set(['KeyAlreadyExists', 'Duplicate', 'ResourceAlreadyExists']);

export function uploadAlreadyPresent(failure: UploadFailureSignal): boolean {
  // ⚠️ `statusCode`, NOT `status` — the measured duplicate is HTTP **400** with
  // `statusCode: "409"`, so keying on the numeric status would miss it entirely.
  if (failure.statusCode === '409') return true;
  if (failure.code && ALREADY_PRESENT_CODES.has(failure.code)) return true;
  return (failure.message ?? '').toLowerCase().includes('already exists');
}
