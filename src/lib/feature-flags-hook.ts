/**
 * feature-flags-hook.ts — the shared client snapshot of the server kill switches.
 *
 * `useFeatureFlags()` subscribes a component to the current flags and refreshes
 * them on mount and whenever the app returns to the foreground.
 * `refreshFeatureFlags()` performs the authenticated read; a failed read sets
 * the snapshot to the disabled state.
 */

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { FLAGS_OFF, type FeatureFlags } from './feature-flags.ts';
import { fetchFeatureFlags } from './feature-flags-api.ts';

let snapshot: FeatureFlags = FLAGS_OFF;
let inFlight: Promise<FeatureFlags> | null = null;
const listeners = new Set<(flags: FeatureFlags) => void>();

function publish(next: FeatureFlags): void {
  snapshot = next;
  for (const listener of listeners) listener(next);
}

/** Reads `client_feature_flags()` and publishes the result; errors publish the disabled state. */
export async function refreshFeatureFlags(): Promise<FeatureFlags> {
  if (inFlight !== null) return inFlight;
  inFlight = (async () => {
    try {
      const result = await fetchFeatureFlags();
      publish(result.ok ? result.data : FLAGS_OFF);
    } catch {
      publish(FLAGS_OFF);
    }
    return snapshot;
  })();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

/** The current flags, refreshed on mount and on foreground resume. */
export function useFeatureFlags(): FeatureFlags {
  const [flags, setFlags] = useState<FeatureFlags>(snapshot);
  useEffect(() => {
    const listener = (next: FeatureFlags): void => setFlags(next);
    listeners.add(listener);
    setFlags(snapshot);
    void refreshFeatureFlags();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshFeatureFlags();
    });
    return () => {
      listeners.delete(listener);
      subscription.remove();
    };
  }, []);
  return flags;
}
