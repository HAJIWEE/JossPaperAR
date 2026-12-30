/**
 * feature-flags-api.ts — the device read of the server kill switches.
 *
 * Calls the authenticated `client_feature_flags()` RPC and resolves every call
 * to a result — a thrown error is a failed read, never an exception at a call
 * site.
 */

import { type FlagsResult, parseFeatureFlags } from './feature-flags.ts';
import { supabase } from './supabase.ts';

export async function fetchFeatureFlags(): Promise<FlagsResult> {
  try {
    const { data, error } = await supabase().rpc('client_feature_flags');
    if (error) return { ok: false, reason: error.message ?? 'feature_flags_failed' };

    const row = Array.isArray(data) ? data[0] : data;
    if (row === null || row === undefined || typeof row !== 'object') {
      return { ok: false, reason: 'feature_flags_empty' };
    }
    return { ok: true, data: parseFeatureFlags(row) };
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}
