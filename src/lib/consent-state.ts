/** consent-state.ts — pure consent state predicates. */

export type ConsentAnswerMap = Partial<Record<string, boolean>>;
export type ConsentVersionMap = Partial<Record<string, string | null>>;

/** The recorded answers and the notice version each was recorded under. */
export type ConsentSnapshot = {
  readonly answers: ConsentAnswerMap;
  readonly versions: ConsentVersionMap;
};

/** The status of one consent kind under the current notice version. */
export type ConsentKindStatus = 'granted' | 'refused' | 'not_current';

/** Classifies one consent kind: only an answer recorded under `currentVersion` is current. */
export function consentKindStatus(
  snapshot: ConsentSnapshot,
  kind: string,
  currentVersion: string,
): ConsentKindStatus {
  if (snapshot.versions[kind] !== currentVersion) return 'not_current';
  if (snapshot.answers[kind] === true) return 'granted';
  if (snapshot.answers[kind] === false) return 'refused';
  return 'not_current';
}

/** `true` only when `kind` is an explicit grant recorded under `currentVersion`. */
export function isConsentGrantedFresh(
  snapshot: ConsentSnapshot,
  kind: string,
  currentVersion: string,
): boolean {
  return consentKindStatus(snapshot, kind, currentVersion) === 'granted';
}

/** The i18n key for a consent toggle label. */
export function consentToggleKey(status: ConsentKindStatus): 'consent.on' | 'consent.off' | 'consent.update' {
  if (status === 'not_current') return 'consent.update';
  return status === 'granted' ? 'consent.on' : 'consent.off';
}
