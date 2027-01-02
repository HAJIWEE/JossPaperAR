/** ad-grant-api.ts — the authenticated client call to `submit_ad_grant` (SCRUM-141). */

import { adGrantIdempotencyKey, adGrantPayload } from './ad-grant.ts';
import { supabase } from './supabase.ts';

/** The outcome of one `submit_ad_grant` call; `ok` means the server recorded the grant. */
export type AdGrantOutcome =
  | { readonly ok: true; readonly credits: number; readonly idempotentReplay: boolean }
  | { readonly ok: false; readonly reason: string };

/** The stable refusal code for a failed RPC call; never the server's message. */
function refusalOf(error: unknown): string {
  const record = error as { code?: unknown; details?: unknown } | null;
  const details = typeof record?.details === 'string' ? record.details : '';
  if (details.includes('ads_closed')) return 'ads_closed';
  if (typeof record?.code === 'string' && record.code.length > 0) return record.code;
  return 'request_failed';
}

/**
 * Records a post-ritual rewarded-ad credit grant for `ritualId`, keyed by `adJobId`.
 * Never throws; `ok` is true only when the grant row exists (a fresh grant or an
 * idempotent replay).
 */
export async function submitAdGrant(ritualId: string, adJobId: string): Promise<AdGrantOutcome> {
  try {
    const { data: userData, error: userError } = await supabase().auth.getUser();
    const userId = userData.user?.id;
    if (userError || typeof userId !== 'string' || userId.length === 0) {
      return { ok: false, reason: 'not_authenticated' };
    }

    const { data, error } = await supabase().rpc('submit_ad_grant', {
      p_user_id: userId,
      p_inputs: adGrantPayload({ adJobId, ritualId, appStart: false }),
      p_idempotency_key: adGrantIdempotencyKey(adJobId),
    });
    if (error) return { ok: false, reason: refusalOf(error) };

    const row = (data ?? {}) as Record<string, unknown>;
    const credits = typeof row.credits === 'number' && Number.isFinite(row.credits) ? row.credits : 0;
    const idempotentReplay = row.idempotent_replay === true;
    if (credits >= 1 || idempotentReplay) return { ok: true, credits, idempotentReplay };

    const declined = typeof row.declined_reason === 'string' && row.declined_reason.length > 0
      ? row.declined_reason
      : 'no_credits';
    return { ok: false, reason: declined };
  } catch {
    return { ok: false, reason: 'request_failed' };
  }
}
