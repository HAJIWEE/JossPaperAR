/**
 * ritual.ts — the DEVICE half of the service layer: the authenticated call.
 *
 * The decisions live in `ritual-map.ts`; this file only fetches and hands the
 * body over. Keeping them apart is what lets `check:lib` prove rule ③ without a
 * session (see that file's header).
 */

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import {
  CAPTURE_BUCKET_MAX_BYTES,
  CAPTURE_MIN_BYTES,
  CAPTURE_SHRINK_ATTEMPTS,
  isUploadableCaptureSize,
  shrinkStep,
} from './capture-size.ts';
import { isValidCell } from '../domain/cell.ts';
import { currentCell } from './cell.ts';
import { nativeLoaderUriFromAnyForm, unescapeFromNativeLoader } from './native-path.ts';
import { eventsFromResponse, outcomeFromHttpFailure, uploadAlreadyPresent, uploadFailureVerdict, type Outcome, type OrchestratorResponse } from './ritual-map.ts';
import { captureStoragePath } from './storage-path.ts';
import { supabase, supabaseConfig } from './supabase.ts';

export { CONSENT_REQUIRED_CODE, eventsFromResponse, httpFailureReason, isConsentRequired, isTransportCode, outcomeFromHttpFailure, probeVerdict, styledPathOf, uploadAlreadyPresent, uploadFailureVerdict, MAX_PROBES, type Outcome, type OrchestratorResponse, type ProbeVerdict, type UploadFailureSignal, type UploadVerdict } from './ritual-map.ts';

/**
 * Ask the orchestrator to prepare the offering under the client-minted id.
 *
 * The id was minted BEFORE the upload (rule ①), so this call and the upload
 * agree on which row they are talking about — there is no server-created row to
 * adopt afterwards.
 */
export async function requestCartoonize(
  captureId: string,
  opts: { signal?: AbortSignal } = {},
): Promise<Outcome> {
  let token: string | undefined;
  let base: string;
  try {
    // ⚠️ `supabaseConfig()`, NOT `supabase().supabaseUrl` — that property is
    // `protected` on SupabaseClient and tsc rejects it. Caught by fault-testing.
    base = supabaseConfig().url;
    const { data } = await supabase().auth.getSession();
    token = data.session?.access_token;
  } catch {
    return { kind: 'transient', reason: 'not_authenticated' };
  }
  if (!token) return { kind: 'transient', reason: 'not_authenticated' };

  let res: Response;
  try {
    res = await fetch(`${base}/functions/v1/cartoonize-orchestrator`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ capture_id: captureId }),
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
  } catch {
    // Offline, DNS, TLS, timeout. Nothing reached the server, so nothing was
    // spent — this must NOT be reported as a failed generation.
    return { kind: 'transient', reason: 'network_error' };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { kind: 'transient', reason: 'bad_response' };
  }

  if (!res.ok) {
    // ⚠️ FIXED 2026-10-06. This branch used to return
    // `{ kind: 'ok', jobId: 'x', events: [{ type: 'GENERATION_FAILED' }] }` —
    // a fake job id plus rule ②'s event, contradicting its own comment that the
    // capture was NOT spent. A 5xx, or a 4xx the server meant (quota complete,
    // capture not found), would therefore have told the player to photograph a
    // new offering. No job is created on a non-2xx, so nothing is spent and the
    // offering is intact: this is transient, carrying the server's own code.
    // The classification is pure and checked — see `check:wire`.
    return outcomeFromHttpFailure(res.status, body);
  }

  const parsed = body as OrchestratorResponse;
  if (!parsed?.job_id) return { kind: 'transient', reason: 'bad_response' };

  return { kind: 'ok', jobId: parsed.job_id, events: eventsFromResponse(parsed) };
}
/**
 * Register the capture row under the id minted on the screen (rule ①).
 *
 * ⚠️ WHY THE CLIENT INSERTS THIS ROW: `captures.id` is the primary key, and the
 * id was minted BEFORE the photo was taken so that a failed generation could be
 * replaced by a genuinely new one. If the server minted the id, that guarantee
 * would be gone — the client would have to adopt whatever the server chose.
 * RLS (`captures_insert_own`, `with check (user_id = auth.uid())`) is what makes
 * this safe: a client can only ever insert its own row, and there is
 * deliberately NO client UPDATE policy — `status` and `moderation` belong to the
 * orchestrator alone.
 *
 * `storage_path` is derived here, not passed in, so it cannot disagree with the
 * key the upload writes to: one source of truth for the path.
 */
// `captureStoragePath` lives in the PURE `storage-path.ts` (imported above) so the
// dependency-free `check:wire` can assert the key shape without the native client.

/** Insert the capture row. Returns the user id it was written under. */
export async function registerCapture(captureId: string): Promise<{ userId: string }> {
  const { data: userData, error: userError } = await supabase().auth.getUser();
  const userId = userData.user?.id;
  if (userError || !userId) throw new Error('not_authenticated');

  const { error } = await supabase().from('captures').insert({
    id: captureId,
    user_id: userId,
    storage_path: captureStoragePath(userId, captureId),
    status: 'pending',
  });
  if (error && error.code !== '23505') {
    throw new Error(`capture_insert_failed: ${error.message}`);
  }
  /**
   * ⚠️ A DUPLICATE IS SUCCESS, NOT A FAILURE (found 2026-10-17 while fixing the
   * preparing screen's retry). Rule ① mints the id BEFORE the photo, so the id
   * names THIS offering and nothing else — a `23505` can only mean "this same
   * offering was already registered by an earlier attempt", which is exactly the
   * state the caller wanted to reach. Treating it as an error made every retry
   * after a transient failure fail forever: the row already existed, so the second
   * insert was refused, the screen fell back to the retry affordance, and pressing
   * it re-ran the very insert that had just been refused.
   *
   * ⚠️ `upsert: true` is NOT the fix: `captures` deliberately has NO client UPDATE
   * policy (status/moderation belong to the orchestrator), so
   * `INSERT … ON CONFLICT DO UPDATE` is refused by RLS. Tolerating the unique
   * violation is the only idempotent form available.
   */
  return { userId };
}

/**
 * Shrink the captured JPEG until it fits the bucket, then hand back the bytes.
 *
 * ⚠️ SCRUM-124 — the upload used to send the camera's own bytes and *assume*
 * `quality: 0.7` kept them under 300 KB. On a real sensor it did not, Storage
 * answered `413 Payload too large`, and every real offering died at `/preparing`.
 *
 * So this measures and retries rather than hopes: resize to the policy edge,
 * read the actual byte length, and if it is still over, shrink harder (bounded
 * by `CAPTURE_SHRINK_ATTEMPTS`). The size is read from the BLOB, not from a file
 * API, because that is the number Storage will see.
 *
 * The original `fileUri` is never modified — the raw photo keeps its own life.
 */
async function boundedJpegBlob(fileUri: string): Promise<Blob> {
  // ⚠️ THE FORM OF THIS URI IS NOT FIXED, AND ASSUMING IT WAS COST A WHOLE PIPELINE (S64).
  //
  // The comment that used to sit here described ONE case — the route param arriving with
  // `%40`/`%2F` in it — and this function therefore used `escapeForNativeLoader`, which is
  // correct for exactly that form and a NO-OP on any other. Probed on glass, the uri that
  // actually reached this function was the FULLY DECODED form:
  //
  //     [prep-in]  …/ExperienceData/@josspaperar/joss-paper-ar/Camera/eb332db2….jpg
  //     [blob-in]  …/@josspaperar/…  → loader: …/@josspaperar/…   ← unchanged
  //     → Context.renderAsync rejected: Could not load the image: …/@josspaperar/…
  //
  // Three attempts, each re-encoding its own output, all "unusable" — so `/preparing`
  // correctly reported `capture_upload_unusable` and the offering could never be prepared.
  // ⚠️ Note `escapes are a LITERAL part of the on-disk path` and `the uri is passed through
  // untouched` were BOTH true and still led here: they describe form 1, and this hop
  // delivers form 3.
  //
  // ⚠️ WHICH FORM A HOP DELIVERS DEPENDS ON THE HOP, NOT ON THE PHOTO: `/crop` receives the
  // RAW form from the camera screen and `/preparing` receives the DECODED form from `/crop`
  // (both measured this session, with the probe lines above). So nothing here may pick a
  // branch — `nativeLoaderUriFromAnyForm` dispatches on what is actually present and is right
  // for all three (see its header).
  //
  // ⚠️ And do not "simplify" the OUTPUT side either: the manipulator RETURNS a uri escaped
  // one level further than the disk path, and `fetch` does not decode, so `resized.uri` must
  // be unescaped before it is read — that half is measured too (SCRUM-124).
  let uri = nativeLoaderUriFromAnyForm(fileUri);
  let lastSize = -1;

  for (let attempt = 0; attempt < CAPTURE_SHRINK_ATTEMPTS; attempt += 1) {
    const { edge, compress } = shrinkStep(attempt);
    const resized = await manipulateAsync(uri, [{ resize: { width: edge } }], {
      compress,
      format: SaveFormat.JPEG,
    });

    const raw = await (await fetch(unescapeFromNativeLoader(resized.uri))).blob();
    lastSize = raw.size;

    if (isUploadableCaptureSize(lastSize)) {
      // ② still applies: an untyped Blob uploads as `text/plain` and is rejected.
      return raw.type === 'image/jpeg' ? raw : new Blob([raw], { type: 'image/jpeg' });
    }

    // Feed the manipulator ITS OWN uri (it expects the escaped form) and shrink harder.
    uri = resized.uri;
  }

  throw new Error(
    `capture_unusable: last read was ${lastSize} bytes, which is outside the `
      + `${CAPTURE_MIN_BYTES}–${CAPTURE_BUCKET_MAX_BYTES}-byte window after `
      + `${CAPTURE_SHRINK_ATTEMPTS} attempts`,
  );
}

/**
 * What `uploadCapture` decided. ⚠️ IT NO LONGER THROWS for the two outcomes it
 * can classify — a bare `throw` forced every caller to guess the cause, and
 * `/preparing` guessed "spent" every time. See `uploadFailureVerdict` for why the
 * two are not the same event.
 */
export type UploadResult =
  | { readonly kind: 'ok'; readonly path: string }
  /** The same photo cannot succeed — a new capture is the only way on. */
  | { readonly kind: 'unusable'; readonly reason: string }
  /** Nothing about the photo is wrong: the whole step may simply be re-run. */
  | { readonly kind: 'transient'; readonly reason: string };

/**
 * Upload the photo bytes into the private `captures` bucket.
 *
 * The object lands at exactly `captureStoragePath(...)` — the same string the row
 * records — because the orchestrator later signs that path and hands it to the
 * provider. If the two ever disagreed, the failure would surface as an opaque
 * provider 404 after the money was already spent, which is why the path is
 * computed by one function rather than written twice.
 */
export async function uploadCapture(
  userId: string,
  captureId: string,
  fileUri: string,
): Promise<UploadResult> {
  const path = captureStoragePath(userId, captureId);

  // ⚠️ FOUND ON GLASS (2026-10-07) — this path had never actually run (the S31
  // attempt died at auth), and it failed twice before it worked:
  //  ① the old code read `fetch(uri).text().split(',')[1]` as if the uri were a
  //     `data:` URI, but `takePictureAsync` returns a `file://` uri — so the
  //     "base64" was garbage and nothing uploaded;
  //  ② RN Blobs carry an EMPTY type, and the `captures` bucket allows only
  //     image/*; an untyped Blob uploads as `text/plain` and is REJECTED
  //     ("mime type text/plain is not supported"). Re-wrap with an explicit type.
  // The bytes go up AS A BLOB (RN fetch's array-buffer form is not reliable
  // across platforms), and they go up SHRUNK — see `boundedJpegBlob`. The bucket
  // still enforces its own 300 KB limit; we now arrive under it instead of
  // discovering it as a 413 after the row was already committed (SCRUM-124).
  let blob: Blob;
  try {
    blob = await boundedJpegBlob(fileUri);
  } catch (error) {
    // The client's own shrink loop gave up: it measured the bytes and they are
    // outside the bucket's window, so this photo cannot be uploaded at any
    // setting we have. `unusable` — NOT a retry, which would re-measure and
    // reach the same conclusion.
    return {
      kind: 'unusable',
      reason: error instanceof Error ? error.message : 'capture_unusable',
    };
  }

  const { error } = await supabase().storage.from('captures').upload(path, blob, {
    contentType: 'image/jpeg',
    /**
     * ⚠️ **NO `upsert` — and that is the fix, not an omission.** It used to be
     * `upsert: true`, "so re-uploading must not 409". But an upsert needs UPDATE
     * permission on `storage.objects`, and the `captures` bucket has only INSERT
     * and SELECT policies — so on every RETRY the upload returned
     * `403 AccessDenied / new row violates row-level security policy` and the
     * offering could never be re-prepared. Measured on the local stack; the
     * matrix is in `uploadAlreadyPresent`'s header.
     *
     * Without it, a first upload is a plain INSERT (200), and a repeat is a clean
     * `409 KeyAlreadyExists` — which is SUCCESS, because the object is present
     * with the same bytes. Handled below.
     */
  });

  if (error) {
    // ⚠️ The verdicts are PURE and checked (`check:wire` §7) so the screen cannot
    // re-learn the wrong lesson: a 413 on these bytes is `unusable` (a new photo
    // is the only way on), while a dropped connection is `transient` (the photo
    // is fine and re-running is free). `StorageError` carries `status` and
    // `statusCode`; `StorageApiError` adds `code` — read structurally so this
    // file needs no import from the client library.
    const signal = error as { status?: number; statusCode?: string; code?: string; message?: string };

    // The object is already there with these bytes — the idempotent outcome, and
    // exactly what a retry should reach. Not an error.
    if (uploadAlreadyPresent(signal)) return { kind: 'ok', path };

    return {
      kind: uploadFailureVerdict(signal) === 'unusable' ? 'unusable' : 'transient',
      reason: error.message,
    };
  }

  return { kind: 'ok', path };
}

/**
 * The receipt `award-service` returns — the ONLY source of the band and award.
 *
 * ⚠️ The client already graded this throw locally for the preview. It is NOT
 * what is shown as earned: this receipt is. ADR-005 gives the server sole
 * authority over the band, so `submitBurn` returns what the server said and the
 * screen displays that, never the local preview. A disagreement between the two
 * is therefore visible rather than silently papered over.
 */
export interface BurnReceipt {
  readonly band: string;
  readonly multiplier: number;
  readonly award: number;
  readonly new_ground: boolean;
  readonly streak_day: number | null;
  /** True when the integrity clamp bound the award (doc 11 §2). */
  readonly clamped: boolean;
  readonly kind: string;
  readonly tribute_balance: number;
  /** True when this exact `idempotency_key` had already been paid. */
  readonly idempotent_replay: boolean;
  readonly burn_id: string;
}

export type SubmitResult =
  | { readonly kind: 'ok'; readonly receipt: BurnReceipt }
  /**
   * The award was not written. Nothing was banked, so the offering is still
   * whole and the throw may be repeated — with the SAME idempotency key, which
   * is what makes a repeat safe (doc 14 N6: one key, one award, forever).
   */
  | { readonly kind: 'transient'; readonly reason: string };

/**
 * Submit the burn. `accuracy` is the px offset; the band is NEVER sent — the
 * function strips a client-supplied `band` anyway (ADR-005), and this never
 * constructs one.
 *
 * ⚠️ The `idempotency_key` is derived from the capture id and the THROW NUMBER,
 * not generated fresh per attempt. That is what makes a network retry safe: the
 * same throw replayed carries the same key, so the server recognises it and
 * pays once. A fresh key per retry would turn a dropped connection into a second
 * award for one throw.
 *
 * ⚠️ `clanId` is REQUIRED by `submit_burn` (SCRUM-82): the burn is clan-scoped,
 * and the server refuses without it. The caller obtains one via `ensureClan()`.
 */
export async function submitBurn(
  captureId: string,
  accuracyPx: number,
  throwNumber: number,
  clanId: string,
  opts: { signal?: AbortSignal } = {},
): Promise<SubmitResult> {
  if (!Number.isFinite(accuracyPx) || accuracyPx < 0) {
    // aim.ts refuses a negative/NaN offset rather than grading it, and so does
    // the server. Catching it here turns a 500 into a no-op.
    return { kind: 'transient', reason: 'accuracy must be a finite, non-negative px offset' };
  }
  if (typeof clanId !== 'string' || clanId.length === 0) {
    // submit_burn requires a clan_id (SCRUM-82). Failing here costs nothing —
    // no request is sent — and is honest about why.
    return { kind: 'transient', reason: 'clan_required' };
  }

  /**
   * ⚠️ The key is DERIVED, never generated — same arguments, same key, so a retry cannot
   * double-charge. ⚠️ The id is the FIRST component, so a photo and an item can never collide.
   */
  return postBurn(
    { capture_id: captureId, accuracy: accuracyPx, clan_id: clanId },
    `burn:${captureId}:${throwNumber}`,
    opts,
  );
}

/**
 * ═══ SCRUM-149 · THE ITEM BURN ═══════════════════════════════════════════════════
 *
 * ⚠️⚠️ **THE HALF THE CLIENT NEVER HAD.** `submit_burn` has accepted `item_code` since it was
 * written and `award-service` forwards the payload untouched, but the only caller sent a
 * `capture_id` — so an item burn was reachable by no screen at all.
 *
 * ⚠️ **It sends `item_code` and NOT `capture_id`, and the two are MUTUALLY EXCLUSIVE.**
 * `submit_burn` refuses a payload with both or neither (*"exactly one of capture_id / item_code is
 * required"*), so this is not a variant that *may* also carry a capture — it must not.
 *
 * ⚠️ **The idempotency key is `burn:item:<code>:<throw>`.** The `item:` segment is what keeps an
 * item burn from colliding with a capture whose uuid happens to be the code — impossible today, and
 * free to make impossible.
 */
export async function submitBurnItem(
  itemCode: string,
  accuracyPx: number,
  throwNumber: number,
  clanId: string,
  opts: { signal?: AbortSignal } = {},
): Promise<SubmitResult> {
  if (typeof itemCode !== 'string' || itemCode.trim().length === 0) {
    return { kind: 'transient', reason: 'item_code_required' };
  }
  if (!Number.isFinite(accuracyPx) || accuracyPx < 0) {
    return { kind: 'transient', reason: 'accuracy must be a finite, non-negative px offset' };
  }
  if (typeof clanId !== 'string' || clanId.length === 0) {
    return { kind: 'transient', reason: 'clan_required' };
  }
  return postBurn(
    { item_code: itemCode.trim(), accuracy: accuracyPx, clan_id: clanId },
    `burn:item:${itemCode.trim()}:${throwNumber}`,
    opts,
  );
}

/**
 * The one POST both burn paths make.
 *
 * ⚠️ Extracted so the two paths cannot drift on the things that matter: the auth header, the
 * `Idempotency-Key` header, the `bad_response` guard, and the refusal to report a receipt without an
 * award. ⚠️ **The payload is the only thing that differs.**
 */
async function postBurn(
  payload: Record<string, unknown>,
  idempotencyKey: string,
  opts: { signal?: AbortSignal },
): Promise<SubmitResult> {
  let token: string | undefined;
  let base: string;
  try {
    base = supabaseConfig().url;
    const { data } = await supabase().auth.getSession();
    token = data.session?.access_token;
  } catch {
    return { kind: 'transient', reason: 'not_authenticated' };
  }
  if (!token) return { kind: 'transient', reason: 'not_authenticated' };

  /**
   * ═══ SCRUM-12 · THE COARSE CELL ══════════════════════════════════════════
   *
   * ⚠️⚠️ **`currentCell()` IS SYNCHRONOUS, AND THAT IS THE WHOLE DESIGN.** It reads a cache that
   * `primeCell()` filled when the burn screen mounted. The award path therefore cannot await the
   * GPS, cannot time out, and cannot prompt — **a burn must never fail or stall because location
   * did.** `null` means "no cell, no bonus", which is the state every build so far has shipped
   * in, so the degraded path is proven rather than new.
   *
   * ⚠️ **`isValidCell` GUARDS THE SEND, NOT JUST THE CACHE.** `submit_burn` grades a malformed
   * `cell_hash` by rejecting the ENTIRE burn (`22023`), so an invalid token must be dropped here
   * rather than trusted: a bonus lost is recoverable, a refused offering is not.
   *
   * ⚠️ `cell_hash` is omitted entirely when unknown. `submit_burn` reads it with
   * `nullif(..., '')`, so an empty string and an absent key both mean "no cell" — but only the
   * absent key keeps the payload honest about what the client actually knew.
   */
  const cell = currentCell();
  const outgoing: Record<string, unknown> =
    isValidCell(cell) ? { ...payload, cell_hash: cell } : payload;

  let res: Response;
  try {
    res = await fetch(`${base}/functions/v1/award-service`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // The award path takes its idempotency key in this header, not the body.
        'Idempotency-Key': idempotencyKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(outgoing),
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
  } catch {
    return { kind: 'transient', reason: 'network_error' };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { kind: 'transient', reason: 'bad_response' };
  }

  if (!res.ok) return { kind: 'transient', reason: (body as { code?: string })?.code ?? 'bad_response' };

  const receipt = body as BurnReceipt;
  // A receipt without an award is not a receipt. Better a retry than a screen
  // that reads "0" and sends the player away thinking they earned nothing.
  if (typeof receipt?.award !== 'number' || typeof receipt.burn_id !== 'string') {
    return { kind: 'transient', reason: 'bad_response' };
  }
  return { kind: 'ok', receipt };
}
