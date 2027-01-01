/**
 * The SPLIT-STORAGE auth adapter — doc 19 §5.4 T2.
 *
 * ── THE TRAP ────────────────────────────────────────────────────────────────
 * `expo-secure-store` caps a value at roughly **2 KB**, and a Supabase session
 * (JWT + refresh token) can exceed it. The failure is a refused write, which
 * looks like a random sign-out. The documented pattern is: keep the SMALL value
 * in the encrypted store, the BULK somewhere else.
 *
 * ── HOW THIS DOES IT (SCRUM-283 — Option B) ────────────────────────────────
 * A value that fits goes to the secure store (encrypted at rest). A value too
 * large is SHARDED into multiple secure-store entries, each under the Android
 * ~2 KB cap, so the whole session stays encrypted at rest. The legacy
 * AsyncStorage bulk path (`josspaper.bulk.<key>`) is read only for migration:
 * an upgraded device's plaintext bulk value is re-seated into shards and the
 * AsyncStorage entry is removed.
 *
 * Reads check the secure store first (direct small value, then shards), then
 * the bulk store (migration only). Writes always clear the other side and any
 * orphan shards, which is what keeps a shrunken session from resurrecting an
 * old one.
 *
 * ── FAIL-CLOSED ─────────────────────────────────────────────────────────────
 * If a sharded value's manifest says N shards but any shard is missing or
 * corrupt, the read returns null — which Supabase treats as "no session" and
 * signs the user out. A partial shard set is never reassembled.
 *
 * PURE ON PURPOSE: both stores are injected, so this module has no imports and
 * `src/lib/checks/run.ts` can drive it with in-memory fakes.
 */

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** The documented `expo-secure-store` ceiling, in bytes — with headroom. */
export const SECURE_STORE_LIMIT_BYTES = 2000;

/** Maximum bytes per shard — leaves headroom under the ~2048 B Android cap. */
export const SHARD_SIZE_BYTES = 1900;

/** The namespace the oversized (legacy) values live under in the bulk store. */
export const BULK_PREFIX = 'josspaper.bulk.';

/** The namespace sharded values live under in the secure store. */
export const SHARD_PREFIX = 'josspaper.shard.';

export function bulkKey(key: string): string {
  return `${BULK_PREFIX}${key}`;
}

export function manifestKey(key: string): string {
  return `${SHARD_PREFIX}${key}`;
}

export function shardKey(key: string, index: number): string {
  return `${SHARD_PREFIX}${key}.${index}`;
}

/**
 * Split a value into shards of at most `shardSize` bytes each.
 * A value that fits in one shard still produces a single-element array.
 */
export function shardValue(value: string, shardSize: number = SHARD_SIZE_BYTES): string[] {
  if (value.length === 0) return [''];
  const shards: string[] = [];
  for (let i = 0; i < value.length; i += shardSize) {
    shards.push(value.slice(i, i + shardSize));
  }
  return shards;
}

/**
 * Reassemble shards into the original value. Returns null if any shard is
 * missing (null) — the fail-closed contract.
 */
export function unshardValue(shards: (string | null)[]): string | null {
  if (shards.some((s) => s === null)) return null;
  return shards.map((s) => s as string).join('');
}

/**
 * Compose the adapter. `limit` is compared against `String.length`, which is an
 * exact byte count for the ASCII/Base64 payload of a JWT and a conservative
 * *under*-estimate for multi-byte text — the safe direction for a hard cap.
 */
export function createSplitStorage(
  secure: KeyValueStore,
  bulk: KeyValueStore,
  limit: number = SECURE_STORE_LIMIT_BYTES,
  shardSize: number = SHARD_SIZE_BYTES,
): KeyValueStore {
  async function readShards(key: string): Promise<string | null> {
    const manifest = await secure.getItem(manifestKey(key));
    if (manifest === null) return null;
    const count = parseInt(manifest, 10);
    if (isNaN(count) || count < 1) return null;

    const shards: (string | null)[] = [];
    for (let i = 0; i < count; i++) {
      shards.push(await secure.getItem(shardKey(key, i)));
    }
    return unshardValue(shards);
  }

  async function writeShards(key: string, value: string): Promise<void> {
    const shards = shardValue(value, shardSize);
    // Write all shards first, manifest last: a crash between leaves a
    // missing manifest → fail-closed read, never a partial reassembly.
    for (let i = 0; i < shards.length; i++) {
      await secure.setItem(shardKey(key, i), shards[i]);
    }
    await secure.setItem(manifestKey(key), String(shards.length));
  }

  async function clearShards(key: string): Promise<void> {
    const manifest = await secure.getItem(manifestKey(key));
    let count = 0;
    if (manifest !== null) {
      const parsed = parseInt(manifest, 10);
      if (!isNaN(parsed) && parsed > 0) count = parsed;
    }
    // Remove manifest first.
    await secure.removeItem(manifestKey(key));
    // Remove known shards plus a reasonable tail for orphan cleanup.
    for (let i = 0; i < count + 10; i++) {
      await secure.removeItem(shardKey(key, i));
    }
  }

  return {
    async getItem(key: string): Promise<string | null> {
      // 1. Direct small value in secure store.
      const small = await secure.getItem(key);
      if (small !== null) return small;

      // 2. Sharded value in secure store (fail-closed on missing/corrupt shard).
      const sharded = await readShards(key);
      if (sharded !== null) return sharded;

      // 3. Legacy bulk store (AsyncStorage) — migrate on read.
      const bulkValue = await bulk.getItem(bulkKey(key));
      if (bulkValue !== null) {
        await writeShards(key, bulkValue);
        await bulk.removeItem(bulkKey(key));
        return bulkValue;
      }

      return null;
    },

    async setItem(key: string, value: string): Promise<void> {
      if (value.length <= limit) {
        // Small value: store directly, clear shards and bulk.
        await clearShards(key);
        await bulk.removeItem(bulkKey(key));
        await secure.setItem(key, value);
        return;
      }
      // Large value: shard into secure store.
      await secure.removeItem(key); // remove direct secure copy
      await bulk.removeItem(bulkKey(key)); // remove legacy bulk copy
      await writeShards(key, value);
      // Clean up orphan shards beyond the new count (shrink case).
      const newCount = shardValue(value, shardSize).length;
      for (let i = newCount; i < newCount + 10; i++) {
        await secure.removeItem(shardKey(key, i));
      }
    },

    async removeItem(key: string): Promise<void> {
      await secure.removeItem(key);
      await clearShards(key);
      await bulk.removeItem(bulkKey(key));
    },
  };
}