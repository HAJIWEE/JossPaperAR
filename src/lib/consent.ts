/**
 * consent.ts — the CLIENT half of recorded consent (SCRUM-251).
 *
 * ⚠️ **IT DOES NOT WRITE THE TABLE.** `consent_records` had
 * `consent_insert_own for insert to authenticated with check (user_id = auth.uid())`,
 * so any client could POST `granted: true` for a notice it never showed. A row the
 * client writes proves the client typed it — and GDPR Art. 7(1) puts the burden of
 * *proving* consent on the controller, which is the party whose assertion is in doubt.
 *
 * `20261129140000_consent_records_server_written.sql` revokes that INSERT and adds
 * `record_consent()`, whose actor comes from `auth.uid()` and is never a parameter.
 * So this module can only ASK the server to record an answer, and read back what was
 * recorded. Nothing in `src/` writes that table directly — `check:lib` §34 asserts the
 * absence, and it is an absence check on purpose: the failure mode is someone
 * "simplifying" this API back into a table write.
 *
 * ⚠️ **The server cannot prove the notice was RENDERED**; it proves a server-validated
 * request recorded the answer. What that buys is real: no fabrication for another
 * user, no back-dating, and no editing afterwards (there is no UPDATE/DELETE policy).
 */

import { isConfigured, supabase } from './supabase.ts';

/** ⚠️ MUST match the `public.consent_kind` enum. `check:lib` §34 compares them. */
export const CONSENT_KINDS = ['first_run', 'ritual_data', 'analytics', 'ads'] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

/**
 * Which WORDING was agreed to (doc 13 §5's N1–N6).
 *
 * ⚠️ Bump this whenever the notice copy changes. Without a version, "consent" is a
 * boolean with no referent: a year later nobody can tell which sentence the user
 * agreed to, and a copy edit silently re-labels consent that was given for different
 * words. It is a LABEL, not a security control — a client can send any string.
 */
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
 * Record an answer. Granting AND withdrawing are the same call — the row is
 * append-only, so a withdrawal is a new row with `granted: false`.
 *
 * ⚠️ **IT NEVER THROWS, AND THAT IS LOAD-BEARING HERE.** The first caller is the
 * onboarding notice, and `supabase()` *throws* when the bundle has no URL/key (a
 * worktree with no `.env`, an offline build). Letting that escape would turn a
 * best-effort audit write into a crash on the first screen a user ever sees. The
 * house pattern is the one `account.ts` uses: an unconfigured client is a REASON
 * (`not_configured`), not an exception.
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

/**
 * Read back what was recorded — newest first, so the FIRST row seen per kind is the
 * current answer. ⚠️ A read failure degrades to `{}` (nothing known), which the UI must
 * treat as "not asked yet" rather than "refused": the two must never be conflated.
 */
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
