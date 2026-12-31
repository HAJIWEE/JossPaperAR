/** consent.ts — the consent gate (SCRUM-152). */

import { supabase, isConfigured } from './supabase';
import { isConsentGrantedFresh } from './consent-state';

/** The kinds of consent the app knows. `first_run` is the umbrella notice; the others are
 * domain-specific grants under it. */
export const CONSENT_KINDS = ['first_run', 'ritual_data', 'analytics', 'ads'] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

/** The current notice version. Bump when the notice copy changes. */
export const NOTICE_VERSION = 'n5-2026-12';

/** The current answer per kind. A kind that was never asked is ABSENT, not `false`. */
export type ConsentState = Partial<Record<ConsentKind, boolean>>;

/** What the server has on file: answers and the notice version each was answered under. */
export type ConsentRecordState = {
  readonly answers: ConsentState;
  readonly versions: Partial<Record<ConsentKind, string | null>>;
};

export type RecordConsentResult =
  | { readonly ok: true; readonly state: ConsentState }
  | { readonly ok: false; readonly reason: string };

function reasonOf(error: { message?: string } | null): string {
  return error?.message ?? 'unknown';
}

/** Keep only known kinds with boolean answers, so a shape change cannot leak through. */
function toState(raw: unknown): ConsentState {
  const state: Record<string, boolean> = {};
  if (raw !== null && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if ((CONSENT_KINDS as readonly string[]).includes(key) && typeof value === 'boolean') {
        state[key] = value;
      }
    }
  }
  return state as ConsentState;
}

/** Record a consent answer — the only writer for `consent_records`. */
export async function recordConsent(
  kind: ConsentKind,
  granted: boolean,
  version: string = NOTICE_VERSION,
): Promise<RecordConsentResult> {
  if (!isConfigured()) return { ok: false, reason: 'not_configured' };
  try {
    const { data, error } = await supabase().rpc('record_consent', {
      p_kind: kind,
      p_granted: granted,
      p_notice_version: version,
    });
    if (error) return { ok: false, reason: reasonOf(error) };

    const payload = (data ?? {}) as { state?: unknown };
    return { ok: true, state: toState(payload.state) };
  } catch {
    return { ok: false, reason: 'request_failed' };
  }
}

/** Read the current consent answers. */
export async function readConsent(): Promise<ConsentState> {
  if (!isConfigured()) return {};
  const full = await readConsentRecords();
  return full.answers;
}

/** Read the full consent state: answers and notice versions. */
export async function readConsentRecords(): Promise<ConsentRecordState> {
  const empty: ConsentRecordState = { answers: {}, versions: {} };
  if (!isConfigured()) return empty;
  try {
    const { data, error } = await supabase()
      .from('consent_records')
      .select('kind, granted, at, notice_version, seq')
      .order('at', { ascending: false })
      .order('seq', { ascending: false });
    if (error) return empty;

    const answers: Record<string, boolean> = {};
    const versions: Record<string, string | null> = {};
    for (const row of (data ?? []) as { kind?: unknown; granted?: unknown; notice_version?: unknown }[]) {
      if (typeof row.kind !== 'string' || !(CONSENT_KINDS as readonly string[]).includes(row.kind)) continue;
      if (!(row.kind in answers) && typeof row.granted === 'boolean') {
        answers[row.kind] = row.granted;
        versions[row.kind] = typeof row.notice_version === 'string' ? row.notice_version : null;
      }
    }
    return { answers: answers as ConsentState, versions: versions as Partial<Record<ConsentKind, string | null>> };
  } catch {
    return empty;
  }
}

/** `true` ONLY for an explicit grant — absence is not consent. */
export function hasConsent(state: ConsentState, kind: ConsentKind): boolean {
  return state[kind] === true;
}

/** In-session suppression flag for re-consent prompts. */
let reconsentAnsweredThisSession = false;

export function markReconsentAnswered(): void {
  reconsentAnsweredThisSession = true;
}

export function wasReconsentAnswered(): boolean {
  return reconsentAnsweredThisSession;
}

/** Is the consent current? `true` only for an explicit `ritual_data` grant under the current notice version. */
export function isConsentFresh(state: ConsentRecordState, currentVersion: string = NOTICE_VERSION): boolean {
  return isConsentGrantedFresh(state, 'ritual_data', currentVersion);
}
