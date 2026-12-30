/**
 * ═══ purge-storage — the only thing that can erase a stored byte (SCRUM-267) ══
 *
 * `POST /functions/v1/purge-storage`, optional body `{ limit?, dry_run? }`.
 * Returns `{ examined, removed, failed, dry_run }`.
 *
 * The nightly `purge_raw_captures()` (SCRUM-250) enqueues object paths into
 * `storage_purge_queue` and clears `captures.storage_path`; the `storage` schema exposes no
 * delete function, so only the Storage API (called with a secret key) can erase the bytes.
 * A queue row is deleted only when the whole bucket batch came back without an error; a
 * missing object counts as removed.
 *
 * ⚠️ The gate is a credential: `verify_jwt` is OFF for this function (config.toml). Two things
 * open it — a Supabase secret key, or `purge_storage_token` held in Vault and verified inside
 * Postgres by `purge_storage_token_ok()`. An ordinary user's JWT gets 403.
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
 * Returns the paths from `paths` that are STILL LISTED in the bucket; a listing failure returns
 * every path, so the queue row survives and retries. Reads the bucket listing (not `remove()` or
 * `GET`, which can be answered from a CDN cache), which is not cached.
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
  // ⚠️ Two ways in: a Supabase secret key, or `purge_storage_token` (a dedicated random token
  // the nightly job sends, verified server-side by `purge_storage_token_ok()` in Postgres —
  // SCRUM-267). Failed attempts count per platform address; the throttle answers before any
  // key comparison or database call.
  const presented = bearerToken(request);
  const address = platformClientAddress(request);

  if (gateThrottle.isThrottled(address)) return operatorFail('too_many_attempts', 429);

  const admin = createClient(supabaseUrl(), secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let authorised = await acceptsSecretKey(presented);

  if (!authorised && looksLikeVaultToken(presented)) {
    // ⚠️ Fail closed: no token, an RPC error, or an unseeded Vault all deny.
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
      // ⚠️ Keep the rows: a failed promise is still outstanding, and deleting the queue row
      // would lose the only record that this object must go.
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
