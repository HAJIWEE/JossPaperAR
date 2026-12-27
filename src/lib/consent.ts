/**
 * consent.ts — THE CONSENT GATE (SCRUM-152 · t_80f22dea · Option A).
 *
 * ⚠️ **THE BOOT GATE DECIDES WHEN THIS IS SHOWN** — this file only reads/writes the answer.
 * A first-run that has never been asked is routed to the notice before photo upload; a stale
 * answer under a material notice change is re-asked; a refusal is a refusal.
 *
 * ⚠️ **PER-KIND VERSIONS** — each consent kind tracks the notice version it was last answered
 * under. A kind with no row is "never asked"; a row before `notice_version` existed is `null`
 * ("asked under wording we cannot name"). The isConsentFresh() check uses ritual_data's version
 * because that is the Art. 9 gate that blocks photo upload.
 */

import { supabase, isConfigured } from './supabase';

/** The kinds of consent the app knows. `first_run` is the umbrella notice; the others are
 * domain-specific grants under it. */
export const CONSENT_KINDS = ['first_run', 'ritual_data', 'analytics', 'ads'] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

/** ⚠️ SCRUM-271 (2026-12-26): bumped with the provider disclosure — the notice copy now names
 * fal.ai (United States); rows recorded under `n1-2026-11` reference the old wording.
 * ⚠️ n3-2026-12 (t_ed3d6fc6): bumped with the fal.ai TRAINING clause + the request-history-
 * storage-disable line, mirroring the ratified privacy.html §4 wording ("does not train on it"
 * + the request-history storage line). Rows recorded under `n2-2026-12` reference the
 * pre-training-clause wording. The backend knob app_config.current_notice_version bumps in
 * lockstep via migration 20261226160000 — the check:lib 34b gate ties the two. */
export const NOTICE_VERSION = 'n3-2026-12';

/** The current answer per kind. A kind that was never asked is ABSENT, not `false`. */
export type ConsentState = Partial<Record<ConsentKind, boolean>>;

/**
 * ⚠️ SCRUM-152 re-consent (t_80f22dea) — what the server has on file, not just the booleans.
 * `versions` is the notice version each kind was LAST answered under (newest row per kind wins).
 * A kind with no row at all has no entry; a row recorded before `notice_version` existed reads
 * `null` there. Absence and null are NOT the same fact: absence means "never asked", null means
 * "asked under wording we cannot name".
 */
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
function sanitize(state: Record<string, boolean>): ConsentState {
  const out: Record<string, boolean> = {};
  for (const kind of CONSENT_KINDS) {
    if (kind in state && typeof state[kind] === 'boolean') out[kind] = state[kind];
  }
  return out as ConsentState;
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

/**
 * Record a consent answer — the ONLY writer for `consent_records`. ⚠️ Not exported to
 * the client: the RPC is the only writer, and this function calls it (account.ts's same
 * discipline). A failure is a reason, not an exception: the notice must not strand the
 * user on the first screen they ever see (the house pattern `account.ts` uses).
 */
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

/** The boot gate's read: "is there a first-run grant on file?" — not the full state. */
export async function readConsent(): Promise<ConsentState> {
  if (!isConfigured()) return {};
  const full = await readConsentRecords();
  return full.answers;
}

/**
 * ⚠️ SCRUM-152 re-consent (t_80f22dea) — the FULL read: current answer AND the notice
 * version it was answered under, newest row per kind winning. Same degradation rule as
 * `readConsent()`: a read failure degrades to "nothing known", which the boot gate treats
 * as "not asked yet" — never as "consented".
 *
 * ⚠️ Works for anonymous devices: `consent_select_own` keys on `auth.uid()`, which an
 * anonymous device has (ADR-004). No signed-in assumption anywhere in this path.
 */
export async function readConsentRecords(): Promise<ConsentRecordState> {
  const empty: ConsentRecordState = { answers: {}, versions: {} };
  if (!isConfigured()) return empty;
  try {
    const { data, error } = await supabase()
      .from('consent_records')
      .select('kind, granted, at, notice_version')
      .order('at', { ascending: false });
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

/**
 * ⚠️ SCRUM-152 re-consent — IN-SESSION suppression (t_80f22dea). The boot gate
 * re-prompts while the stored consent is stale; if the fresh grant's write FAILED
 * (offline), routing the user back to the shrine would bounce straight to the
 * notice again — a loop with no escape. This flag suppresses the prompt for the
 * rest of the session. ⚠️ In-memory BY DESIGN: session state, not device state —
 * it resets on the next launch, so a consent that never made it to the server
 * re-prompts then. The compliant direction, without the in-session loop.
 */
let reconsentAnsweredThisSession = false;

export function markReconsentAnswered(): void {
  reconsentAnsweredThisSession = true;
}

export function wasReconsentAnswered(): boolean {
  return reconsentAnsweredThisSession;
}

/**
 * Is the consent current? `true` only for an explicit `ritual_data` grant under the
 * CURRENT `NOTICE_VERSION`. A missing version, a stale version, or a refusal are all
 * "not asked yet" — the consent must be re-given before photo upload.
 *
 * ⚠️ Uses `ritual_data` (not `first_run`) because that is the Art. 9 gate that blocks
 * photo upload. The `versions` map is per-kind, so we check the ritual_data entry.
 */
export function isConsentFresh(state: ConsentRecordState, currentVersion: string = NOTICE_VERSION): boolean {
  return state.answers.ritual_data === true && state.versions.ritual_data === currentVersion;
}
