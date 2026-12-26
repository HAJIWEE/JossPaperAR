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
export const NOTICE_VERSION = 'n2-2026-12';

/** The current answer per kind. A kind that was never asked is ABSENT, not `false`. */
export type ConsentState = Partial<Record<ConsentKind, boolean>>;

/** What `readConsent()` returns — the state and the wording version it was given under. */
export type ConsentReadResult = {
  readonly state: ConsentState;
  /** The `notice_version` of the newest `first_run` row, or `undefined` if never asked. */
  readonly version: string | undefined;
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
 * current answer. ⚠️ A read failure degrades to `{ state: {}, version: undefined }`,
 * which the UI must treat as "not asked yet" rather than "refused": the two must never
 * be conflated.
 *
 * ⚠️ Returns `{ state, version }` — the version is the `notice_version` of the newest
 * `first_run` row (the wording that grant was given for). A kind that was never asked
 * is ABSENT from `state`; a stale version means the consent is not current.
 */
export async function readConsent(): Promise<ConsentReadResult> {
  if (!isConfigured()) return { state: {}, version: undefined };
  try {
    const { data, error } = await supabase()
      .from('consent_records')
      .select('kind, granted, at, notice_version')
      .order('at', { ascending: false });
    if (error) return { state: {}, version: undefined };

    const state: Record<string, boolean> = {};
    let version: string | undefined;
    for (const row of (data ?? []) as { kind?: unknown; granted?: unknown; notice_version?: unknown }[]) {
      if (typeof row.kind === 'string' && typeof row.granted === 'boolean' && !(row.kind in state)) {
        state[row.kind] = row.granted;
        if (row.kind === 'first_run' && typeof row.notice_version === 'string') {
          version = row.notice_version;
        }
      }
    }
    return { state: state as ConsentState, version };
  } catch {
    return { state: {}, version: undefined };
  }
}

/** `true` ONLY for an explicit grant — absence is not consent. */
export function hasConsent(state: ConsentState, kind: ConsentKind): boolean {
  return state[kind] === true;
}

/**
 * Is the consent current? `true` only for an explicit `first_run` grant under the
 * CURRENT `NOTICE_VERSION`. A missing version, a stale version, or a refusal are all
 * "not asked yet" — the consent must be re-given before photo upload.
 */
export function isConsentFresh(result: ConsentReadResult, currentVersion: string = NOTICE_VERSION): boolean {
  return result.state.first_run === true && result.version === currentVersion;
}
