/**
 * ═══ purge-storage — THE ONLY THING THAT CAN ERASE A STORED BYTE (SCRUM-267) ══
 *
 * `POST /functions/v1/purge-storage`, optional body `{ limit?, dry_run? }`.
 * Returns `{ examined, removed, failed, dry_run }`.
 *
 * ── WHY THIS FUNCTION HAS TO EXIST ─────────────────────────────────────────
 * doc 13 §2 promises the raw photo is deleted 7 days after the job reaches a
 * terminal state. `purge_raw_captures()` (SCRUM-250) now runs nightly and does the
 * DATABASE half: it enqueues the object path into `storage_purge_queue` and then
 * clears `captures.storage_path`.
 *
 * ⚠️ It cannot delete the BYTES, and that is measured rather than assumed: the
 * `storage` schema exposes **no delete function** (`protect_delete`, `search`,
 * `foldername`, … and nothing that removes an object). Deleting the ROW from
 * `storage.objects` would drop the metadata and orphan the S3 file — the purge
 * would look finished while the photo stayed. Only the Storage API can erase it,
 * and only a caller holding the secret key can call it.
 *
 * ── THE GATE IS A CREDENTIAL, NOT A USER SESSION ────────────────────────────
 * `verify_jwt` is OFF for this function (config.toml) because the caller is a
 * scheduler, and a secret key is not a JWT the gateway could validate — so the check
 * below IS the gate. TWO things open it (SCRUM-267):
 *   · a Supabase secret key — what an operator's `curl` presents;
 *   · `purge_storage_token` — a dedicated token held in Vault, so the nightly job
 *     never has to hold a key that bypasses every RLS policy. It is verified inside
 *     Postgres by `purge_storage_token_ok()`, never compared here.
 * An ordinary user's JWT gets 403 either way.
 *
 * ── A QUEUE ROW IS A PROMISE, NOT A LOG ────────────────────────────────────
 * A row is deleted ONLY when the whole bucket batch came back without an error.
 * A failure leaves the rows so the next run retries — an erasure that silently
 * stopped is exactly the failure `privacy.html` must not have.
 *
 * ⚠️ An object that no longer exists is a SUCCESS, not a retry-forever: the Storage
 * API treats a missing path as removed, so deleting its queue row is correct. A
 * drain that insisted the object must exist would jam the queue the first time
 * anyone deleted a file by hand.
 */

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { acceptsSecretKey, secretKey, supabaseUrl } from '../_shared/env.ts';
import {
  bearerToken,
  logDetail,
  operatorFail,
  operatorJson,
  platformClientAddress,
} from '../_shared/http.ts';
import { createOperatorGateThrottle, looksLikeVaultToken } from '../_shared/operator-gate.ts';

/** Rows examined per run. Bounded: this runs on a schedule, not interactively. */
const BATCH_DEFAULT = 100;
const BATCH_MAX = 500;
const gateThrottle = createOperatorGateThrottle();

interface QueuedRow {
  readonly id: number;
  readonly bucket: string;
  readonly object_path: string;
}

/**
 * Which of these paths are STILL LISTED in the bucket?
 *
 * ⚠️ This is the only honest check available from an Edge Function — both of the
 * obvious signals lie, and both were measured on 2026-11-29 (SCRUM-267):
 *
 *   · `remove()` returning no error means the REQUEST was accepted, not that a byte
 *     went anywhere;
 *   · a `GET` on the object can be answered from a CDN cache — a GET returned **200**
 *     for an object the database already reported gone, while a cache-busted GET of
 *     the same path returned **404**. Believing the first reading is how "the photo is
 *     still in the bucket" gets reported about a photo that is erased.
 *
 * The bucket LISTING reads `storage.objects` and is not cached, so it is the truth.
 *
 * ⚠️ A listing failure means "still there": the row survives and tomorrow retries.
 * Being wrong in that direction costs a second attempt; being wrong the other way
 * loses the only record that a photo must go.
 */
async function survivingPaths(
  admin: SupabaseClient,
  bucket: string,
  paths: readonly string[],
): Promise<Set<string>> {
  // One listing per folder, not per object: a purge batch is usually a handful of
  // folders and hundreds of files.
  const byFolder = new Map<string, Set<string>>();
  for (const path of paths) {
    const cut = path.lastIndexOf('/');
    const folder = cut === -1 ? '' : path.slice(0, cut);
    const name = cut === -1 ? path : path.slice(cut + 1);
    const names = byFolder.get(folder) ?? new Set<string>();
    names.add(name);
    byFolder.set(folder, names);
  }

  const alive = new Set<string>();
  for (const [folder, names] of byFolder) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000 });
    if (error) {
      logDetail(`purge-storage:verify:${bucket}`, error.message);
      for (const name of names) alive.add(folder ? `${folder}/${name}` : name);
      continue;
    }
    for (const entry of data ?? []) {
      if (names.has(entry.name)) alive.add(folder ? `${folder}/${entry.name}` : entry.name);
    }
  }
  return alive;
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method !== 'POST') return operatorFail('method_not_allowed', 405);

  // ── 1 · the gate: a Supabase secret key OR the drain's own Vault token ───
  // ⚠️ TWO ways in, and both are full-privilege-or-better-than-nothing:
  //   · a Supabase secret key — what an operator's `curl` presents;
  //   · `purge_storage_token` — a dedicated random token the nightly job sends,
  //     so the scheduler never has to hold a key that bypasses every RLS policy
  //     (SCRUM-267). It is verified SERVER-SIDE by `purge_storage_token_ok()`
  //     inside Postgres, so the token is never readable from here.
  // Failed attempts count per platform address; the throttle answers before any
  // key comparison or database call.
  const presented = bearerToken(request);
  const address = platformClientAddress(request);

  if (gateThrottle.isThrottled(address)) return operatorFail('too_many_attempts', 429);

  const admin = createClient(supabaseUrl(), secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let authorised = await acceptsSecretKey(presented);

  if (!authorised && looksLikeVaultToken(presented)) {
    // ⚠️ FAIL CLOSED. No token, an RPC error, or an unseeded Vault all deny — a
    // gate that fell open on error would let anyone drain the queue.
    const { data, error } = await admin.rpc('purge_storage_token_ok', { p_token: presented });
    const tokenOk = !error && data === true;
    if (error) logDetail('purge-storage:token_check', error.message);
    authorised = tokenOk;
  }

  if (!authorised) {
    gateThrottle.noteFailure(address);
    return operatorFail('forbidden', 403);
  }

  // ── 2 · an optional batch size, and a dry run an operator can trust ──────
  // A bodyless POST is the normal case, so a parse failure is not an error.
  let limit = BATCH_DEFAULT;
  let dryRun = false;
  try {
    const body = await request.json();
    const asked = Number((body as { limit?: unknown } | null)?.limit);
    if (Number.isFinite(asked) && asked > 0) limit = Math.min(Math.floor(asked), BATCH_MAX);
    dryRun = (body as { dry_run?: unknown } | null)?.dry_run === true;
  } catch {
    // no body — the scheduler's shape
  }

  // ── 3 · the oldest work first ────────────────────────────────────────────
  const { data, error } = await admin
    .from('storage_purge_queue')
    .select('id, bucket, object_path')
    .order('queued_at')
    .limit(limit);

  if (error) {
    logDetail('purge-storage:queue_read', error.message);
    return operatorFail('queue_unavailable', 500);
  }

  const rows = (data ?? []) as QueuedRow[];
  if (rows.length === 0) {
    return operatorJson({ examined: 0, removed: 0, failed: 0, dry_run: dryRun });
  }

  if (dryRun) {
    return operatorJson({
      examined: rows.length,
      removed: 0,
      failed: 0,
      dry_run: true,
      would_remove: rows.slice(0, 20).map((r) => `${r.bucket}/${r.object_path}`),
    });
  }

  // ── 4 · group by bucket, because `remove()` is per-bucket ────────────────
  const byBucket = new Map<string, { ids: number[]; paths: string[] }>();
  for (const row of rows) {
    const group = byBucket.get(row.bucket) ?? { ids: [], paths: [] };
    group.ids.push(row.id);
    group.paths.push(row.object_path);
    byBucket.set(row.bucket, group);
  }

  let removed = 0;
  let failed = 0;

  for (const [bucket, group] of byBucket) {
    const { error: removeError } = await admin.storage.from(bucket).remove(group.paths);

    if (removeError) {
      // ⚠️ KEEP THE ROWS. A promise that failed is still outstanding; deleting the
      // queue row here would lose the only record that this object must go.
      logDetail(`purge-storage:remove:${bucket}`, removeError.message);
      failed += group.ids.length;
      continue;
    }

    // ── 5 · VERIFY, DO NOT TRUST THE 200 ────────────────────────────────────
    // ⚠️ `remove()` reports that the REQUEST succeeded, not that the bytes went. A
    // queue row is therefore deleted only for a path the BUCKET LISTING no longer
    // shows — the listing reads `storage.objects`, and unlike a GET it is not served
    // from a CDN cache. See `survivingPaths()` above for the measurements.
    const surviving = await survivingPaths(admin, bucket, group.paths);
    const goneIds: number[] = [];
    for (let index = 0; index < group.paths.length; index += 1) {
      if (surviving.has(group.paths[index])) {
        // Still in the bucket → the promise is NOT kept. Keep the row and retry.
        logDetail(`purge-storage:survived:${bucket}`, group.paths[index]);
        failed += 1;
      } else {
        goneIds.push(group.ids[index]);
      }
    }

    if (goneIds.length === 0) continue;

    // The bytes are verifiably gone, so the promise is kept — now the record may go.
    const { error: dequeueError } = await admin
      .from('storage_purge_queue')
      .delete()
      .in('id', goneIds);

    if (dequeueError) {
      // The objects ARE deleted; only the bookkeeping failed. They will be retried
      // next run against a missing object, which is a success — so this is loud but
      // self-healing, not a stall.
      logDetail(`purge-storage:dequeue:${bucket}`, dequeueError.message);
    }

    removed += goneIds.length;
  }

  return operatorJson({ examined: rows.length, removed, failed, dry_run: false });
});
