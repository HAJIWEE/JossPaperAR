/**
 * Failed-attempt throttle and bearer-shape guard for the operator/scheduler
 * Edge Functions (`weekly-roll`, `purge-storage`).
 */

/** Failed attempts per address that exhaust the throttle window. */
export const OPERATOR_FAILURE_LIMIT = 10;

/** Throttle window length in milliseconds. */
export const OPERATOR_FAILURE_WINDOW_MS = 60_000;

/** Upper bound on addresses tracked at once. */
export const OPERATOR_THROTTLE_MAX_ADDRESSES = 1024;

const MIN_VAULT_TOKEN_LENGTH = 16;
const MAX_VAULT_TOKEN_LENGTH = 256;
const PRINTABLE_ASCII = /^[\x21-\x7e]+$/;

/**
 * True when `presented` has the shape of an opaque bearer token:
 * printable ASCII without whitespace, 16–256 characters.
 */
export function looksLikeVaultToken(presented: string | null): boolean {
  if (presented === null) return false;
  if (presented.length < MIN_VAULT_TOKEN_LENGTH || presented.length > MAX_VAULT_TOKEN_LENGTH) {
    return false;
  }
  return PRINTABLE_ASCII.test(presented);
}

export interface OperatorGateThrottle {
  /**
   * True when `address` has reached the failure limit inside the current window.
   * A null or empty address is never throttled.
   */
  isThrottled(address: string | null): boolean;
  /**
   * Records one failed gate attempt for `address`.
   * A null or empty address is not recorded.
   */
  noteFailure(address: string | null): void;
  /** Number of addresses currently tracked. */
  trackedAddresses(): number;
}

/**
 * Create a per-address sliding-window failure throttle. `address` is the
 * platform-observed client address; a null or empty address is not tracked.
 */
export function createOperatorGateThrottle(
  limit: number = OPERATOR_FAILURE_LIMIT,
  windowMs: number = OPERATOR_FAILURE_WINDOW_MS,
  now: () => number = () => Date.now(),
): OperatorGateThrottle {
  const failures = new Map<string, number[]>();

  const keyFor = (address: string | null): string | null =>
    address !== null && address.length > 0 ? address : null;

  const recent = (key: string, at: number): number[] =>
    (failures.get(key) ?? []).filter((timestamp) => at - timestamp < windowMs);

  const evictOldest = (): void => {
    let oldestKey: string | null = null;
    let oldestAt = Number.POSITIVE_INFINITY;
    for (const [key, times] of failures) {
      const last = times[times.length - 1] ?? 0;
      if (last < oldestAt) {
        oldestAt = last;
        oldestKey = key;
      }
    }
    if (oldestKey !== null) failures.delete(oldestKey);
  };

  return {
    isThrottled(address: string | null): boolean {
      const key = keyFor(address);
      if (key === null) return false;
      const at = now();
      const kept = recent(key, at);
      if (kept.length === 0) failures.delete(key);
      else failures.set(key, kept);
      return kept.length >= limit;
    },

    noteFailure(address: string | null): void {
      const key = keyFor(address);
      if (key === null) return;
      const at = now();
      const kept = recent(key, at);
      if (kept.length === 0 && !failures.has(key) && failures.size >= OPERATOR_THROTTLE_MAX_ADDRESSES) {
        evictOldest();
      }
      kept.push(at);
      failures.set(key, kept);
    },

    trackedAddresses(): number {
      return failures.size;
    },
  };
}
