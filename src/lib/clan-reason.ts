/**
 * clan-reason.ts — stable refusal codes for the clan and Home APIs.
 *
 * Exports the closed `CLAN_REFUSAL_CODES` union, `clanReasonOf(error)` — classifies a
 * Supabase/Postgres error into a code, never the server's message — and the i18n-key maps
 * and resolvers (`CLAN_REFUSAL_KEY`, `HOME_SAVE_REFUSAL_KEY`, `clanRefusalKey`,
 * `homeSaveRefusalKey`, `homeReadRefusalKey`, `INSCRIBE_PROBLEM_KEY`, `inscribeProblemKey`).
 * Imports nothing.
 */

/** Every refusal code the clan and Home APIs can return. */
export const CLAN_REFUSAL_CODES = [
  'not_signed_in',
  'invalid_code',
  'already_member',
  'too_many_clans',
  'too_many_joins',
  'not_clan_head',
  'founder_protected',
  'not_member',
  'clan_not_found',
  'tablet_not_in_clan',
  'ancestor_cap',
  'slot_taken',
  'no_free_slot',
  'member_not_found',
  'successor_self',
  'leave_needs_successor',
  'last_head',
  'shrine_busy',
  'decoration_not_owned',
  'decoration_wrong_slot',
  'not_permitted',
  'unknown',
] as const;

export type ClanRefusalCode = (typeof CLAN_REFUSAL_CODES)[number];

interface RefusalRule {
  readonly code: ClanRefusalCode;
  readonly pattern: RegExp;
  /** SQLSTATEs the server raises this message with; absent when the phrase alone identifies the code. */
  readonly sqlstates?: readonly string[];
}

const REFUSAL_RULES: readonly RefusalRule[] = [
  { code: 'not_signed_in', sqlstates: ['42501'], pattern: /\bnot signed in\b/ },
  { code: 'invalid_code', sqlstates: ['22023'], pattern: /that invite code is not valid/ },
  { code: 'already_member', sqlstates: ['23505'], pattern: /already a member of this clan/ },
  { code: 'too_many_clans', sqlstates: ['23514'], pattern: /a devotee may belong to at most \d+ clans/ },
  { code: 'too_many_joins', sqlstates: ['23514'], pattern: /too many clan joins in the last hour/ },
  { code: 'not_clan_head', sqlstates: ['42501'], pattern: /only a clan head may / },
  { code: 'not_clan_head', sqlstates: ['42501'], pattern: /only an elder or above may share the invite code/ },
  { code: 'not_clan_head', sqlstates: ['42501'], pattern: /the buyer is not a head or co-head of a clan/ },
  { code: 'founder_protected', sqlstates: ['42501'], pattern: /the founding head cannot be removed/ },
  { code: 'founder_protected', sqlstates: ['42501'], pattern: /the founding head's role cannot be changed/ },
  {
    code: 'not_permitted',
    sqlstates: ['42501'],
    pattern: /(members may not add or edit tablets|head is not assignable|the clan could not be deleted|the clan could not be renamed)/,
  },
  { code: 'not_permitted', sqlstates: ['22023'], pattern: /a head cannot remove themselves/ },
  {
    code: 'not_member',
    sqlstates: ['42501'],
    pattern: /(the caller is not a member of this clan|the caller is not a member of clan |actor is not a member of clan )/,
  },
  {
    code: 'clan_not_found',
    sqlstates: ['42501', 'P0001', '22023'],
    pattern: /(clan .+ does not exist|no such clan)/,
  },
  {
    code: 'tablet_not_in_clan',
    sqlstates: ['42501'],
    pattern: /(tablet .+ is not in clan |ancestor .+ does not belong to clan )/,
  },
  { code: 'ancestor_cap', sqlstates: ['23514'], pattern: /clan .+ is at its ancestor cap/ },
  { code: 'ancestor_cap', sqlstates: ['P0001'], pattern: /the clan is at the ancestor cap maximum/ },
  { code: 'ancestor_cap', sqlstates: ['P0001'], pattern: /altar slot .+ is at or above the clan altar cap/ },
  { code: 'slot_taken', sqlstates: ['23505'], pattern: /altar slot .+ is already taken/ },
  { code: 'no_free_slot', sqlstates: ['P0001'], pattern: /no altar slot is free in this clan/ },
  {
    code: 'member_not_found',
    sqlstates: ['22023'],
    pattern: /(that user is not a member of this clan|the named successor is not a member of this clan)/,
  },
  { code: 'successor_self', sqlstates: ['22023'], pattern: /a head cannot name themselves as successor/ },
  {
    code: 'leave_needs_successor',
    sqlstates: ['42501'],
    pattern: /(promote a co-head before you leave|there is nobody to succeed you)/,
  },
  { code: 'last_head', sqlstates: ['23514'], pattern: /a clan must keep at least one head/ },
  { code: 'shrine_busy', sqlstates: ['P0001'], pattern: /the shrine is busy/ },
  { code: 'decoration_not_owned', sqlstates: ['42501'], pattern: /decoration .+ is not owned/ },
  {
    code: 'decoration_wrong_slot',
    sqlstates: ['22023', '23514'],
    pattern: /decoration .+ is a .+ piece/,
  },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** The stable refusal code for a Supabase/Postgres error; `unknown` for anything unrecognised. */
export function clanReasonOf(error: unknown): ClanRefusalCode {
  const record = asRecord(error);
  const message = record !== null && typeof record.message === 'string' ? record.message : '';
  const sqlstate = record !== null && typeof record.code === 'string' ? record.code : '';
  if (message.length === 0) return 'unknown';
  const text = message.toLowerCase();
  for (const rule of REFUSAL_RULES) {
    if (rule.sqlstates !== undefined && !rule.sqlstates.includes(sqlstate)) continue;
    if (rule.pattern.test(text)) return rule.code;
  }
  return 'unknown';
}

/** Whether a reason string is one of `CLAN_REFUSAL_CODES`. */
export function isClanRefusalCode(value: string): value is ClanRefusalCode {
  return (CLAN_REFUSAL_CODES as readonly string[]).includes(value);
}

/** The fallback i18n key for the clan screens. */
export const CLAN_FALLBACK_KEY = 'clan.fallback';

/** The fallback i18n key for the Home ancestor and decoration sheets. */
export const HOME_SAVE_FALLBACK_KEY = 'home.saveFailed';

/** i18n keys for each refusal code on the clan screens. */
export const CLAN_REFUSAL_KEY: Readonly<Record<ClanRefusalCode, string>> = {
  not_signed_in: 'clan.signInNeeded',
  invalid_code: 'clan.invalidCode',
  already_member: 'clan.alreadyMember',
  too_many_clans: 'clan.tooManyClans',
  too_many_joins: 'clan.tooManyJoins',
  not_clan_head: 'clan.notClanHead',
  founder_protected: 'clan.founderProtected',
  not_member: 'clan.leaveNotMember',
  clan_not_found: 'clan.notFound',
  tablet_not_in_clan: 'ancestor.tabletNotOnAltar',
  ancestor_cap: 'clan.ancestorCapReached',
  slot_taken: 'clan.slotTaken',
  no_free_slot: 'ancestor.noFreeSlot',
  member_not_found: 'clan.leaveStrangerSuccessor',
  successor_self: 'clan.leaveSelfSuccessor',
  leave_needs_successor: 'clan.leaveNoSuccessor',
  last_head: 'clan.leaveNoSuccessor',
  shrine_busy: 'clan.shrineBusy',
  decoration_not_owned: 'decor.problemNotOwned',
  decoration_wrong_slot: 'decor.problemWrongSlot',
  not_permitted: 'clan.notPermitted',
  unknown: 'clan.fallback',
};

/** i18n keys for each refusal code on the Home ancestor and decoration sheets. */
export const HOME_SAVE_REFUSAL_KEY: Readonly<Record<ClanRefusalCode, string>> = {
  not_signed_in: 'clan.signInNeeded',
  invalid_code: 'home.saveFailed',
  already_member: 'home.saveFailed',
  too_many_clans: 'home.saveFailed',
  too_many_joins: 'home.saveFailed',
  not_clan_head: 'home.saveFailed',
  founder_protected: 'home.saveFailed',
  not_member: 'clan.leaveNotMember',
  clan_not_found: 'clan.notFound',
  tablet_not_in_clan: 'ancestor.tabletNotOnAltar',
  ancestor_cap: 'ancestor.capReached',
  slot_taken: 'ancestor.slotJustTaken',
  no_free_slot: 'ancestor.noFreeSlot',
  member_not_found: 'home.saveFailed',
  successor_self: 'home.saveFailed',
  leave_needs_successor: 'home.saveFailed',
  last_head: 'home.saveFailed',
  shrine_busy: 'clan.shrineBusy',
  decoration_not_owned: 'decor.problemNotOwned',
  decoration_wrong_slot: 'decor.problemWrongSlot',
  not_permitted: 'ancestor.problemNotPermitted',
  unknown: 'home.saveFailed',
};

/** i18n keys for the local (non-server) reasons `clan-api.ts` returns. */
const CLAN_LOCAL_KEY: Readonly<Record<string, string>> = {
  clan_name_invalid: 'clan.nameRule',
  clan_code_malformed: 'clan.invalidCode',
  not_authenticated: 'clan.signInNeeded',
  clan_book_unknown_clan: 'clan.notFound',
  clan_none: 'clan.noClan',
};

/** The i18n key for a clan-API reason; `clan.fallback` for anything not mapped. */
export function clanRefusalKey(reason: string): string {
  if (isClanRefusalCode(reason)) return CLAN_REFUSAL_KEY[reason];
  return Object.hasOwn(CLAN_LOCAL_KEY, reason) ? CLAN_LOCAL_KEY[reason] : CLAN_FALLBACK_KEY;
}

/** The i18n key for a Home-sheet refusal reason; `home.saveFailed` for anything not mapped. */
export function homeSaveRefusalKey(reason: string): string {
  if (isClanRefusalCode(reason)) return HOME_SAVE_REFUSAL_KEY[reason];
  return HOME_SAVE_FALLBACK_KEY;
}

/** i18n keys for the local reasons a decoration or inscription read can fail with. */
const HOME_READ_KEY: Readonly<Record<string, string>> = {
  not_authenticated: 'clan.signInNeeded',
  network_error: 'home.readFailed',
  bad_response: 'home.readFailed',
  request_failed: 'home.readFailed',
};

/** The i18n key for a failed decoration read; `home.readFailed` for anything not mapped. */
export function homeReadRefusalKey(reason: string): string {
  return Object.hasOwn(HOME_READ_KEY, reason) ? HOME_READ_KEY[reason] : 'home.readFailed';
}

/** The inscription Edge Function's refusal codes and the i18n key each one renders. */
export const INSCRIBE_PROBLEM_KEY: Readonly<Record<string, string>> = {
  inscription_required: 'inscribe.required',
  inscription_rejected: 'inscribe.rejected',
  inscription_too_long: 'inscribe.tooLong',
  inscription_unsupported_characters: 'inscribe.unsupported',
};

const INSCRIBE_PROBLEM_KEYS: ReadonlySet<string> = new Set(Object.values(INSCRIBE_PROBLEM_KEY));

/** The i18n key for an inscription refusal; `inscribe.failed` for anything not mapped. */
export function inscribeProblemKey(reason: string): string {
  if (Object.hasOwn(INSCRIBE_PROBLEM_KEY, reason)) return INSCRIBE_PROBLEM_KEY[reason];
  if (INSCRIBE_PROBLEM_KEYS.has(reason)) return reason;
  return 'inscribe.failed';
}
