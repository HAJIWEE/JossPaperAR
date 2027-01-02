/**
 * CLIENT-LIBRARY CHECKS — `node src/lib/checks/run.ts`
 *
 * Zero dependencies, no framework: Node 22 strips the types (the project's
 * habit — doc 18 §7.1). It exercises ONLY the pure parts, which is why the
 * client libs are split the way they are: `queue.ts` takes an injected driver,
 * `split-storage.ts` takes injected stores, `invites.ts`/`idempotency.ts`/
 * `i18n.ts` import nothing native. The device wiring (`queue-sqlite.ts`,
 * `supabase.ts`) is covered by `tsc` and by the device run in PR-4.
 *
 * ⚠️ FAULT-TEST IT: change an expected string and confirm it goes RED.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isValidClanName } from '../clan-rules.ts';
import {
  TABLET_SCALE,
  NEIGHBOUR_SCALE,
  NEIGHBOUR_OFFSET,
  carouselStage,
  peerSlot,
  stageBounds,
  tabletBox,
  swipeStep,
  pageAfterSwipe,} from '../altar.ts';
import { PREPARING_PHASES, pipelineFailed } from '../../domain/slice.ts';
import { NAV_TABS, activeTabKey, isSamePath, tabPressIsNoop } from '../nav.ts';
import { COLLECTION, COLLECTION_SLOTS, collectionGrid, collectionOverflows, collectedItemName, displayBurnCount } from '../collection.ts';
import {
  DECOR_BOARD,
  SLOT_ART,
  SLOT_HIT,
  BANNER_GROWTH,
  BOARD_ART,
  BOARD_HIT,
  BACKGROUND_OVERSHOOT,
  BACKGROUND_TOP_OFFSET,
  artVariantFor,
  chipBandClear,
  drawPlan,
  notOwnedStateKey,
  optionsForSlot,
  rectsOverlap,
  sheetLayout,
} from '../decorate.ts';
import {
  COUPLET_LIMITS,
  CROWN_INSCRIPTION_LAYOUT,
  SCROLL_INSCRIPTION_LAYOUT,
  inscriptionCells,
  inscriptionRoleForSlot,
  isInscriptionCharsetValid,
  normalizeInscription,
} from '../couplet-inscription.ts';
import { scrubCrashBreadcrumb, scrubCrashEvent, telemetryAllowed } from '../telemetry-scrub.ts';
import { CASH_IS_READABLE, FEATURED_CODE, STORE, STORE_SWITCHER, STORE_TABS, baseMetaValue, cashText, pointsPrice, refusalCopy, storeList } from '../store.ts';
import { FLAGS_OFF, FLAG_KEYS, cashRailVisible, flagOn, flagsFromResult, parseFeatureFlags, rewardedAdsVisible } from '../feature-flags.ts';
import { consentKindStatus, consentToggleKey } from '../consent-state.ts';
/**
 * ⚠️ From `purchase-refusal.ts`, NOT `offerings-api.ts` — that file loads the Supabase client and importing
 * it here **crashes this runner** (measured 2026-11-21: `react-native-url-polyfill` under plain Node).
 */
import { parseRefusal, type PurchaseRefusal } from '../purchase-refusal.ts';
import { ART_BOX, artCodes, artSize, fitArt } from '../offering-art.ts';
import { pickerGrid } from '../picker.ts';
import {
  ACCOUNT_CODE_LENGTH,
  ACCOUNT_GATE,
  ACCOUNT_MODES,
  ACCOUNT_ROUTE,
  AFTER_ACCOUNT_ROUTE,
  EMAIL_TAKEN_MEANS_SIGN_IN,
  emailProblem,
  isCompleteCode,
  issueKeyFor,
  meansSignInInstead,
  nextAccountStep,
  normaliseEmail,
  NO_ANONYMOUS_SESSION,
  routeAfterAccount,
} from '../account-flow.ts';
import { planBootstrap } from '../session-map.ts';
import { chosenNameProblem, normaliseChosenName, nameChangeCooldown, DAY_MS, NAME_CHANGE_INTERVAL_DAYS, NAME_CHANGE_INTERVAL_MS } from '../user-name.ts';
import { readBurnParams, readItemBurnParams, readItemRewardParams, readRewardParams } from '../route-params.ts';
import { getOffering } from '../../domain/catalogue.ts';
import { bookView, showsBookSectionTitle } from '../clan-roles.ts';
import {
  CONFIRM_SPEC,
  CONFIRM_TEXT_PAIRS,
  SCRIM,
  contrastRatio,
  scrimRgba,
} from '../confirm-card.ts';
import { type UuidFactory, isValidIdempotencyKey, newIdempotencyKey } from '../idempotency.ts';
import { CLAN_FORK_ROUTE, INTRO_PANELS, consentNeedsReprompt, isLastPanel, nextPanel, shouldShowIntro } from '../intro.ts';
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  CODE_PATTERN,
  inviteDeepLink,
  inviteLink,
  normaliseClanCode,
  parseInviteUrl,
  qrPayload,
} from '../invites.ts';
import {
  HELD_INVITE_KEY,
  HELD_INVITE_KEY_BY_REASON,
  HELD_INVITE_MAX_AGE_MS,
  RESOLVE_MESSAGE_KEY,
  canJoin,
  isHeldInviteStale,
  isInvitePayloadSafe,
  makeHeldInvite,
  parseHeldInvite,
  parseInviteCandidate,
  resolveState,
  scanDecision,
  shouldHoldInvite,
} from '../invite-flow.ts';
import { LOCALES, MESSAGES, activeLocale, detectLocale, localized, messageKeys, setLocale, t } from '../i18n.ts';
import { receiptOutcome, receiptPhotosState, receiptRowsState } from '../delete-receipt.ts';
import {
  REMINDER_OFFSETS_HOURS,
  scheduleReminders,
  reminderId,
  reminderIdsFor,
  reminderKeyFor,
  remindersEnabled,
  OFFSET_TO_KEY,
} from '../streak-reminders.ts';
import {
  CLAN_FALLBACK_KEY,
  CLAN_REFUSAL_CODES,
  CLAN_REFUSAL_KEY,
  HOME_SAVE_FALLBACK_KEY,
  HOME_SAVE_REFUSAL_KEY,
  clanReasonOf,
  clanRefusalKey,
  homeReadRefusalKey,
  homeSaveRefusalKey,
  inscribeProblemKey,
  isClanRefusalCode,
  type ClanRefusalCode,
} from '../clan-reason.ts';
import {
  LOCALE_KEY,
  LOCALE_LABELS,
  detectLocaleFromTags,
  isLocale,
  normaliseLocale,
  resolveInitialLocale,
} from '../locale.ts';
import {
  HISTORY_SPEC,
  HUD,
  HUD_TONES,
  LOCALE_PILL,
  HUD_BAND_HEIGHT,
  PROFILE_ROUTE,
  PROFILE_ROUTES,
  PROFILE_ROWS,
  burnedAtLabel,
  offeringGlyph,
  rowIsLive,
  streakDayKey,
} from '../profile.ts';
import { TABLET_NAME_MAX, nameOrientation, rotatedNameSize, tabletName } from '../tablet-name.ts';
import {
  ANCESTOR_CAP,
  EDIT_ROLES,
  GIVEN_NAME_MAX,
  RELATIONSHIP_CHIPS,
  RELATIONSHIP_CHIP_ROW_BREAK,
  RELATIONSHIP_MAX,
  RELATIONSHIP_NONE_CHIP,
  SURNAME_MAX,
  canEditTablets,
  capReached,
  chipSelected,
  chipValue,
  normaliseAncestorForm,
  sheetProblem,
  slotsRemaining,
} from '../ancestor-sheet.ts';
import {
  FREE_ANCESTOR_CAP,
  SLOT_CAP_MAX,
  SLOT_PRODUCT_ID,
  SLOT_PRODUCT_SLOTS,
  capAfterSlotPurchase,
  slotBuyRefusal,
} from '../clan-slots.ts';
import {
  HOME_BANDS,
  HOME_REGION_ORDER,
  HOME_REGION_TOPS,
  REFERENCE_HEIGHT,
  REFERENCE_WIDTH,
  TAB_BAR,
  bandAbove,
  bandFits,
  bandRect,
  bandsOverlap,
  homeFitScale,
  regionsStackDown,
  shrineBleedDp,
} from '../home-layout.ts';
import {
  OFFERINGS_VIEWBOX,
  OFFERING_DOTS,
  OFFERING_DOT_RADIUS,
  OFFERING_TRAYS,
  dotSitsOnTray,
} from '../offerings-layout.ts';
import { formatPoints, homePanels } from '../home-panels.ts';
import { altarCaption, altarView, pageStep } from '../altar.ts';
import { BULK_PREFIX, createSplitStorage, bulkKey, manifestKey } from '../split-storage.ts';
import {
  MAX_ATTEMPTS,
  type QueueDriver,
  type QueuedItem,
  ageInDays,
  createQueue,
  isExpired,
  isSendable,
  replayOrder,
} from '../queue.ts';
import { QUOTA_SPENT_COPY } from '../../domain/quota.ts';
import { AIM_BANDS } from '../../domain/aim.ts';
import { LEAGUE_TIERS } from '../../domain/league.ts';
import { DECORATIONS, OFFERINGS, SLOT_CATEGORY } from '../../domain/catalogue.ts';
import { INITIAL_OFFERING, applyAll, isWaiting, nextAction } from '../../domain/slice.ts';
import { eventsFromResponse } from '../ritual-map.ts';
import {
  ASSIGNABLE_ROLES,
  CLAN_ROLES,
  BOOK_WINDOW_DAYS,
  CLANS_PER_USER,
  HEAD_POWER_ROLES,
  JOINS_PER_HOUR,
  MS_PER_DAY,
  bookProjection,
  bookWindowStart,
  canDeleteClan,
  canEditAncestors,
  canInvite,
  canLeaveClan,
  canOffer,
  canRemoveMember,
  canRenameClan,
  hasHeadPower,
  isClanRole,
  isHeadless,
  isInBookWindow,
  joinRefusal,
  oldestElder,
  planLeave,
  roleChangeRefusal,
  type ClanRole,
  type LeaveMember,
} from '../clan-roles.ts';
import {
  CREATE_STEPS,
  FORK,
  PREVIEW_MESSAGE_KEY,
  PREVIEW_SHOWS_ANCESTOR_NAMES,
  ROLE_LABEL_KEY,
  actionsFor,
  actionsForOutsider,
  canSubmitCode,
  canSubmitName,
  createStepIndex,
  isSkippable,
  leaveHintKey,
  nextCreateStep,
  previewArgs,
  previousCreateStep,
  promoteLabelKey,
} from '../clan-flow.ts';
import {
  AFFORDANCE_GLYPH,
  CONTENT_PAD_H,
  HEADER_SPEC,
  NAME_WIDTH,
  PILL_SPEC,
  PILL_X_ON_REFERENCE,
  pillRoute,
  pillView,
} from '../clan-pill.ts';
import { CHINESE_SCRIPT_PAIRS, toSimplified, traditionalCharsIn } from '../zh-script.ts';
import { DESIGN_REFERENCE_WIDTH, TOUCH_TARGET, radius } from '../../theme/tokens.ts';
import {
  AFTER_TUTORIAL_ROUTE,
  DEMO_ITEM_CODE,
  TUTORIAL_CONSEQUENCES,
  TUTORIAL_WAIT_MS,
  demoReceipt,
  isDemo,
  needsTutorial,
} from '../tutorial.ts';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
}

/**
 * ⚠️ Does BOTH locales define this message?
 *
 * A module-level twin of `main()`'s local `keyExists`, for the section functions that assert a
 * pure rule OWNS its copy. ⚠️ Section 3 already compares the two key SETS, so this is not a
 * parity check — it is "the string this rule needs actually exists", which is the gap that let
 * `t('clan_preview')` ship `[MISSING …]` to a player.
 */
function keyInBothLocales(key: string): boolean {
  const en = MESSAGES.en as unknown as Record<string, string>;
  const zh = MESSAGES.zh as unknown as Record<string, string>;
  return typeof en[key] === 'string' && typeof zh[key] === 'string';
}

/** Removes block comments and `//` comments (full-line and trailing); quoted literals are kept verbatim. */
function stripComments(src: string): string {
  return scanSource(src, false);
}

/** Removes the same comments and blanks the contents of quoted literals; every offset is preserved. */
function codeOnly(src: string): string {
  return scanSource(src, true);
}

/** Raw source text of each match of `pattern` against `code` (the `codeOnly` view of `raw`). */
function callSites(raw: string, code: string, pattern: RegExp): string[] {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const sites: string[] = [];
  for (const match of code.matchAll(new RegExp(pattern.source, flags))) {
    const at = match.index ?? 0;
    sites.push(raw.slice(at, at + match[0].length));
  }
  return sites;
}

/** Character scanner behind `stripComments` and `codeOnly`: comments become spaces, literals optionally do too. */
function scanSource(src: string, blankLiterals: boolean): string {
  const n = src.length;
  const out: string[] = [];
  let i = 0;
  let prev = '';
  let word = '';
  const REGEX_AFTER_CHAR = '(,=:[!&|?;+-*%^~';
  const REGEX_AFTER_WORD = /^(return|typeof|case|in|of|new|delete|void|instanceof|throw|yield|await|else|do)$/;

  const blanks = (text: string): string => text.replace(/[^\n]/g, ' ');
  const note = (ch: string): void => {
    if (/\s/.test(ch)) return;
    prev = ch;
    word = /[A-Za-z0-9_$]/.test(ch) ? word + ch : '';
  };

  const stringBody = (quote: string): void => {
    out.push(quote);
    i += 1;
    let body = '';
    const flush = (): void => {
      out.push(blankLiterals ? blanks(body) : body);
      body = '';
    };
    while (i < n) {
      const ch = src[i];
      const next = src[i + 1];
      if (ch === '\\') { body += src.slice(i, i + 2); i += 2; continue; }
      if (ch === quote) { flush(); out.push(quote); i += 1; return; }
      if (quote === '`' && ch === '$' && next === '{') {
        flush();
        out.push('${');
        i += 2;
        code(true);
        out.push('}');
        i += 1;
        continue;
      }
      if (quote !== '`' && ch === '\n') { flush(); return; }
      body += ch;
      i += 1;
    }
    flush();
  };

  const regexLiteral = (): void => {
    let j = i + 1;
    let inClass = false;
    while (j < n) {
      const ch = src[j];
      if (ch === '\\') { j += 2; continue; }
      if (ch === '[') inClass = true;
      else if (ch === ']') inClass = false;
      else if (ch === '/' && !inClass) { j += 1; break; }
      else if (ch === '\n') break;
      j += 1;
    }
    while (j < n && /[A-Za-z]/.test(src[j])) j += 1;
    out.push(src.slice(i, j));
    note('/');
    i = j;
  };

  const code = (inTemplateExpr: boolean): void => {
    let depth = 0;
    while (i < n) {
      const ch = src[i];
      const next = src[i + 1];
      if (ch === '{') { depth += 1; out.push(ch); note(ch); i += 1; continue; }
      if (ch === '}') {
        if (inTemplateExpr) {
          if (depth === 0) return;
          depth -= 1;
        }
        out.push(ch); note(ch); i += 1; continue;
      }
      if (ch === '/' && next === '/') {
        let j = i;
        while (j < n && src[j] !== '\n') j += 1;
        out.push(blanks(src.slice(i, j)));
        i = j;
        continue;
      }
      if (ch === '/' && next === '*') {
        let j = i + 2;
        while (j < n && !(src[j] === '*' && src[j + 1] === '/')) j += 1;
        const stop = Math.min(n, j + 2);
        out.push(blanks(src.slice(i, stop)));
        i = stop;
        continue;
      }
      if (ch === '/' && (prev === '' || REGEX_AFTER_CHAR.includes(prev) || REGEX_AFTER_WORD.test(word))) {
        regexLiteral();
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { stringBody(ch); note(ch); continue; }
      out.push(ch);
      note(ch);
      i += 1;
    }
  };

  code(false);
  return out.join('');
}

const stubUuid: UuidFactory = () => '00000000-1111-2222-3333-444444444444';

// ── 1 · idempotency keys — the reason an offline replay is safe (doc 14 N6) ──
section('1 · Idempotency keys (doc 14 N6 · doc 11 §4)');

const burnKey = newIdempotencyKey('burn', stubUuid);
check('a burn key carries its prefix', burnKey.startsWith('burn-'), burnKey);
check('the same uuid gives the same key (deterministic)', burnKey === newIdempotencyKey('burn', stubUuid));
check('a fresh uuid gives a different key', burnKey !== newIdempotencyKey('burn', () => 'ffffffff-1111-2222-3333-444444444444'));
check('the key satisfies the server window (8..200)', isValidIdempotencyKey(burnKey));
check('a 7-character key is rejected (below the server floor)', !isValidIdempotencyKey('burn-12'));
check('a 201-character key is rejected', !isValidIdempotencyKey('x'.repeat(201)));
check('a non-string is rejected', !isValidIdempotencyKey(42));
check(
  'an exotic uuid cannot push the key over 200 characters',
  isValidIdempotencyKey(newIdempotencyKey('purchase', () => 'z'.repeat(400))),
);
check(
  'the key is lower-cased (stable in a log)',
  newIdempotencyKey('join', () => 'ABCDEF00-1111-2222-3333-444444444444').startsWith('join-abcdef00'),
);

// ── 2 · invites — one secret, three presentations (doc 07 §4.6) ─────────────
section('2 · Invite links, deep links and the QR payload (doc 07 §4.6)');

check('the code alphabet excludes 0/O and 1/I/L', CODE_ALPHABET === 'ABCDEFGHJKMNPQRSTUVWXYZ23456789');
check('the alphabet matches the DB CHECK regex', CODE_PATTERN.test('ABCDEFGH'));
check('a 7-character code is not a code', !CODE_PATTERN.test('ABCDEFG'));
check('an ambiguous character is not a code', !CODE_PATTERN.test('ABCDEFG0'));
check('lower case is normalised up', normaliseClanCode('abcdefgh') === 'ABCDEFGH');
check('spaces and hyphens are tolerated (people read these aloud)', normaliseClanCode('ABCD EF-GH') === 'ABCDEFGH');
check('a malformed length returns null', normaliseClanCode('ABCDEFG') === null);
check('a missing value returns null', normaliseClanCode(undefined) === null);

check('the link uses the universal-link host', inviteLink('abcdefgh') === 'https://josspaperar.app/join/ABCDEFGH');
check('the deep link uses the custom scheme', inviteDeepLink('ABCDEFGH') === 'josspaperar://join?code=ABCDEFGH');
check('⚠️ the QR payload IS the invite link (one payload, three presentations)', qrPayload('ABCDEFGH') === inviteLink('ABCDEFGH'));
check('an invalid code raises rather than building a broken link', (() => {
  try { inviteLink('nope'); return false; } catch { return true; }
})());

check('parse: the universal link', parseInviteUrl('https://josspaperar.app/join/ABCDEFGH') === 'ABCDEFGH');
check('parse: the custom scheme', parseInviteUrl('josspaperar://join?code=ABCDEFGH') === 'ABCDEFGH');
check('parse: a bare code, lower case', parseInviteUrl('abcdefgh') === 'ABCDEFGH');
check('parse: a percent-encoded link', parseInviteUrl('https%3A%2F%2Fjosspaperar.app%2Fjoin%2FABCDEFGH') === 'ABCDEFGH');
check('parse: junk is refused, not guessed', parseInviteUrl('https://example.com/hello') === null);
check('parse: a non-string is refused', parseInviteUrl(7) === null);
check('the payload carries the code and nothing else', !inviteLink('ABCDEFGH').includes('name'));

// ── 3 · i18n — EN / 中文, complete in both ──────────────────────────────────
section('3 · i18n (doc 15 §8 — both locales are signed off, so both are complete)');

const en = messageKeys('en');
const zh = messageKeys('zh');
check('the two locales have the SAME key count', en.length === zh.length, `${en.length} vs ${zh.length}`);
check('no key exists in EN but not 中文', en.every((k) => zh.includes(k)), en.filter((k) => !zh.includes(k)).join(','));
check('no key exists in 中文 but not EN', zh.every((k) => en.includes(k)), zh.filter((k) => !en.includes(k)).join(','));
check('there are at least 35 messages', en.length >= 35, String(en.length));

const blanks: string[] = [];
for (const locale of LOCALES) {
  for (const [key, value] of Object.entries(MESSAGES[locale])) {
    if (typeof value !== 'string' || value.trim().length === 0) blanks.push(`${locale}:${key}`);
  }
}
check('no message is empty', blanks.length === 0, blanks.join(', '));

setLocale('zh');
check('the Chinese quota copy is the domain module\u2019s copy (one source of truth)', t('quota_spent') === QUOTA_SPENT_COPY.zh);
setLocale('en');
check('the English quota copy matches the domain module', t('quota_spent') === QUOTA_SPENT_COPY.en);
check('interpolation works', t('clan_welcome', { name: '陈氏' }).includes('陈氏'));

/*
 * ⚠️ RESOLVABILITY — NOT parity, and the gap between the two is the whole point.
 *
 * The parity checks above compare key SETS, so all of them stayed green while
 * EVERY dotted key in the table was unreachable on the device: `i18n-js` reads
 * `.` as a scope separator, so `t('ritual.cannotPrepare')` resolved to
 * `[missing "en.ritual.cannotPrepare" translation]`. Found on glass 2026-10-06,
 * on the slice's failure screen — precisely where a player needs the words.
 *
 * A key that cannot be looked up is not a translation, so assert each one
 * RESOLVES. The marker is matched precisely: `[missing "…" translation]` is the
 * missing-TRANSLATION string, whereas an unfilled placeholder renders
 * `[missing "%{name}" value]` — a different thing, and not a failure here.
 */
const unresolved: string[] = [];
for (const locale of LOCALES) {
  setLocale(locale);
  for (const key of messageKeys(locale)) {
    if (/\[missing .* translation\]/.test(t(key))) unresolved.push(`${locale}:${key}`);
  }
}
setLocale('en');
check(
  'every message RESOLVES in both locales (a key that cannot be looked up is not a translation)',
  unresolved.length === 0,
  unresolved.slice(0, 6).join(', ') + (unresolved.length > 6 ? ` (+${unresolved.length - 6} more)` : ''),
);

/*
 * Resolving is not the same as resolving to the RIGHT copy, so assert the
 * stronger property for every message without placeholders: the lookup must
 * return that key's own copy, VERBATIM. (`%{…}` values are skipped — an unfilled
 * placeholder legitimately renders differently — and interpolation itself is
 * covered by the check above.)
 *
 * This is the assertion that names the 2026-10-06 regression: `ritual.cannotPrepare`
 * and its 15 dotted siblings appear here by name if they ever go unreachable again.
 */
const mismatched: string[] = [];
for (const locale of LOCALES) {
  setLocale(locale);
  for (const [key, value] of Object.entries(MESSAGES[locale])) {
    if (typeof value === 'string' && !value.includes('%{') && t(key) !== value) {
      mismatched.push(`${locale}:${key}`);
    }
  }
}
setLocale('en');
check(
  'every placeholder-free message returns its OWN copy verbatim',
  mismatched.length === 0,
  mismatched.slice(0, 6).join(', ') + (mismatched.length > 6 ? ` (+${mismatched.length - 6} more)` : ''),
);

check('a zh-Hans device tag detects 中文', detectLocale(['zh-Hans-SG', 'en-SG']) === 'zh');
check('an en device tag detects English', detectLocale(['en-GB']) === 'en');
check('an unknown tag falls back to English', detectLocale(['fr-FR']) === 'en');
check('an empty tag list falls back to English', detectLocale([]) === 'en');

// ── 4 · the split-storage adapter — the ~2 KB SecureStore trap (doc 19 T2) ──
section('4 · Split storage (doc 19 §5.4 T2 — SecureStore caps a value at ~2 KB)');

interface MemoryStore {
  readonly store: Map<string, string>;
  readonly kv: {
    getItem(k: string): Promise<string | null>;
    setItem(k: string, v: string): Promise<void>;
    removeItem(k: string): Promise<void>;
  };
}

function memoryStore(): MemoryStore {
  const store = new Map<string, string>();
  return {
    store,
    kv: {
      getItem: async (k) => store.get(k) ?? null,
      setItem: async (k, v) => { store.set(k, v); },
      removeItem: async (k) => { store.delete(k); },
    },
  };
}

async function storageChecks(): Promise<void> {
  const secure = memoryStore();
  const bulk = memoryStore();
  const adapter = createSplitStorage(secure.kv, bulk.kv);

  // a small value stays encrypted in place
  await adapter.setItem('sb-session', 'small');
  check('a small value lands in the SECURE store', secure.store.get('sb-session') === 'small');
  check('…and NOT in the bulk store', bulk.store.size === 0);
  check('a small value reads back', await adapter.getItem('sb-session') === 'small');

  // an oversized value (a session past the cap) is SHARDED into the secure store
  const big = 'j'.repeat(2500);
  await adapter.setItem('sb-session', big);
  check('an oversized value lands in the SECURE store (sharded)', secure.store.get(manifestKey('sb-session')) === '2');
  check('…and NOT in the bulk store', bulk.store.size === 0);
  check('an oversized value reads back', await adapter.getItem('sb-session') === big);

  // …and back again
  await adapter.setItem('sb-session', 'small-again');
  check('shrinking back clears the bulk copy', bulk.store.size === 0);
  check('the secure copy is authoritative again', secure.store.get('sb-session') === 'small-again');

  check('an absent key reads as null', await adapter.getItem('never-written') === null);
  await adapter.removeItem('sb-session');
  check('removeItem clears the secure side', !secure.store.has('sb-session'));
  check('removeItem clears the bulk side too', !bulk.store.has(bulkKey('sb-session')));
  check('the bulk namespace is prefixed', BULK_PREFIX.length > 0 && bulkKey('k') !== 'k');
}

// ── 5 · the offline queue's POLICY ─────────────────────────────────────────
section('5 · The offline queue — cross-day durability (doc 14 N6)');

const DAY = 86_400_000;
const item = (id: number, createdAt: number, attempts = 0): QueuedItem => ({
  id,
  kind: 'burn',
  idempotencyKey: `burn-${id}`,
  payload: '{}',
  createdAt,
  attempts,
  lastError: null,
});

check('MAX_ATTEMPTS is a real cap', MAX_ATTEMPTS === 5);
check('an item queued 48h ago is still sendable (the cross-day requirement)', isSendable(item(1, 0, 3)));
check('age is measured in whole days', ageInDays(item(1, 0), 2 * DAY) === 2);
check('a 2-day-old item is inside the provisional replay window', !isExpired(item(1, 0), 2 * DAY));
check('a 31-day-old item IS past it (flagged, not dropped)', isExpired(item(1, 0), 31 * DAY));
check('an item at MAX_ATTEMPTS is no longer auto-retried', !isSendable(item(1, 0, MAX_ATTEMPTS)));
check(
  'replay is OLDEST FIRST (a ritual is in time order)',
  replayOrder([item(3, 300), item(1, 100), item(2, 200)]).map((i) => i.id).join(',') === '1,2,3',
);
check(
  'exhausted items are skipped by the replay order',
  replayOrder([item(1, 100), item(2, 200, MAX_ATTEMPTS)]).map((i) => i.id).join(',') === '1',
);
check(
  'equal timestamps are broken deterministically by id',
  replayOrder([item(9, 100), item(4, 100)]).map((i) => i.id).join(',') === '4,9',
);

// ── 6 · a full drain against an in-memory driver ───────────────────────────
section('6 · The queue drain — sent / dropped / retryable / stuck accounting');

async function drainChecks(): Promise<void> {
  const rows: QueuedItem[] = [];
  let nextId = 1;
  const driver: QueueDriver = {
    init: async () => {},
    insert: async (queued) => {
      if (rows.some((r) => r.idempotencyKey === queued.idempotencyKey)) return; // UNIQUE, as in SQLite
      nextId += 1;
      rows.push({ ...queued, id: nextId, attempts: 0 });
    },
    pending: async (limit) => [...rows].sort((a, b) => a.createdAt - b.createdAt).slice(0, limit),
    ack: async (id) => {
      const at = rows.findIndex((r) => r.id === id);
      if (at >= 0) rows.splice(at, 1);
    },
    fail: async (id, error) => {
      const row = rows.find((r) => r.id === id);
      if (row) {
        (row as { attempts: number }).attempts += 1;
        (row as { lastError: string | null }).lastError = error;
      }
    },
    size: async () => rows.length,
    clear: async () => { rows.length = 0; },
  };

  const queue = createQueue(driver);
  await queue.enqueue('burn', 'burn-aaa', '{"a":1}');
  await queue.enqueue('burn', 'burn-aaa', '{"a":1}'); // a double-tap
  check('a duplicate idempotency key is not queued twice', (await queue.size()) === 1);

  await queue.enqueue('burn', 'burn-bbb', '{"b":2}');
  check('a distinct key IS queued', (await queue.size()) === 2);

  const report = await queue.drain(async (queued) =>
    queued.idempotencyKey === 'burn-aaa' ? 'sent' : 'drop');
  check('a sent item is acknowledged and removed', report.sent === 1, JSON.stringify(report));
  check('a refused item is dropped, not retried forever', report.dropped === 1);
  check('the outbox is empty when the drain ends', report.remaining === 0);

  await queue.enqueue('burn', 'burn-ccc', '{}');
  const retryReport = await queue.drain(async () => {
    throw new Error('offline');
  });
  check('a THROWN error counts as transient, never as success', retryReport.sent === 0 && retryReport.retryable === 1);
  check('the failed item stays in the outbox', (await queue.size()) === 1);

  for (let i = 1; i < MAX_ATTEMPTS; i += 1) await queue.drain(async () => 'retry');
  const stuckReport = await queue.drain(async () => 'retry');
  check('an exhausted item is reported STUCK, never lost', stuckReport.stuck === 1, JSON.stringify(stuckReport));
  check('…and it is still in the outbox for the user', (await queue.size()) === 1);

  await queue.clear();
  check('clear() empties the outbox (the one-tap delete path)', (await queue.size()) === 0);
}

// ── 7 · guard — the harness is alive ───────────────────────────────────────
section('7 · Guard — the harness is alive');

function serviceChecks(): void {
  section('8 · Service layer — the server response becomes a state-machine event');

  // This is where the slice's three rules are DECIDED, so it gets its own gate
  // even though the mapping is pure. The temptation this suite exists to kill:
  // treating every non-200 as a failure, and every `queued` as a job in flight.

  const styled = eventsFromResponse({ job_id: 'j1', status: 'styled', styled_path: 'styled/j1' });
  check('a styled response is STYLED with its path', styled[0]?.type === 'STYLED');
  check('the sprite path is carried through, not re-derived', (styled[0] as { spritePath: string }).spritePath === 'styled/j1');

  const failed = eventsFromResponse({ job_id: 'j2', status: 'failed' });
  check('a failed response is GENERATION_FAILED', failed[0]?.type === 'GENERATION_FAILED');

  // ⚠️ RULE ③ — the response that has no `error` in it. HTTP 200, status
  // 'queued', code 'shrine_busy'. This is the AI-budget stop-rule doing exactly
  // what it was built to do (SCRUM-59 / ADR-006), and it must file as a PARK.
  const parked = eventsFromResponse({ job_id: 'j3', status: 'queued', queued: true, code: 'shrine_busy' });
  check('a shrine_busy 200 is BUDGET_PARKED, NOT a failure', parked[0]?.type === 'BUDGET_PARKED');

  // The same park with the flag omitted but the code present: the two arrive
  // together, and a server that dropped one must not turn a park into a job.
  check('shrine_busy parks even without the queued flag', eventsFromResponse({ job_id: 'j3', status: 'queued', code: 'shrine_busy' })[0]?.type === 'BUDGET_PARKED');
  // …and with the code absent but the flag present.
  check('the queued flag alone also parks', eventsFromResponse({ job_id: 'j3', status: 'queued', queued: true })[0]?.type === 'BUDGET_PARKED');

  const inFlight = eventsFromResponse({ job_id: 'j4', status: 'processing' });
  check('a processing job is a DRAFT the UI waits on, not a park', inFlight[0]?.type === 'CART_DRAFT');
  check('a processing job is definitely NOT parked', inFlight[0]?.type !== 'BUDGET_PARKED');

  // Rejection is a provider refusal (moderation) — the offering is spent, so it
  // takes the same road as a failure, NOT the polling road.
  check('a provider rejection is GENERATION_FAILED', eventsFromResponse({ job_id: 'j5', status: 'rejected' })[0]?.type === 'GENERATION_FAILED');
  check('an already_requested re-run is a DRAFT, never a second charge', eventsFromResponse({ job_id: 'j6', status: 'queued', already_requested: true })[0]?.type === 'CART_DRAFT');

  /**
   * THE PROOF THAT MATTERS: take the real `shrine_busy` body, run the mapping, and
   * then run the STATE MACHINE on it. A unit check that only inspects the event's
   * name would pass even if the machine filed the park as a failure.
   *
   * ⚠️ It replays the WHOLE sequence — capture, then draft, then the outcome —
   * because `BUDGET_PARKED` is only legal from `preparing`. Feeding it a park
   * from `INITIAL_OFFERING` is an illegal transition the machine correctly
   * ignores, which would make the check pass for the wrong reason.
   */
  const capturing = applyAll(INITIAL_OFFERING, [{ type: 'CAPTURE_TAKEN', captureId: 'cap-1' }]);
  check('a capture mints the id and reaches `ready`', capturing.state === 'ready' && capturing.captureId === 'cap-1');

  const park = applyAll(applyAll(capturing, [{ type: 'CART_DRAFT' }]), parked);
  check('the machine ACCEPTS a park (BUDGET_PARKED is legal from `preparing`)', park.state === 'queued');
  check('a parked offering is WAITING, not lost', isWaiting(park.state));
  check('a parked offering waits rather than demanding a new capture', nextAction(park) === 'wait');
  check('a park does NOT demand a re-capture — nothing was spent', park.needsRecapture === false);
  check('a park KEEPS the capture id, so the job can still find it', park.captureId === 'cap-1');

  // The asymmetry that would strand a player. A failed generation has SPENT the
  // capture, so the machine must demand a new one; a park has not.
  const spent = applyAll(applyAll(capturing, [{ type: 'CART_DRAFT' }]), failed);
  check('a failed generation leaves the offering needing a NEW capture', nextAction(spent) === 'recapture');
  check('a failure clears the capture id — that id is spent forever', spent.captureId === null);
  check('a failure does NOT leave the offering waiting (nothing is in flight)', !isWaiting(spent.state));
  check(
    '⚠️ a PARK waits and a FAILURE recaptures — they are NOT the same road',
    nextAction(park) === 'wait' && nextAction(spent) === 'recapture',
  );

  // The styled road, for contrast: a job that ran is a sprite and a throw.
  const done = applyAll(applyAll(capturing, [{ type: 'CART_DRAFT' }]), styled);
  check('a styled response reaches `styled` and can be thrown', done.state === 'styled' && nextAction(done) === 'throw');
  check('the sprite path survives the machine unchanged', done.spritePath === 'styled/j1');

  // ── 9 · the clan NAME rule (the slice's clan auto-create was retired, SCRUM-83) ──
  // The name rule survives — create and rename need it: a name is trimmed, then 2..20 characters.
  section('9 · The clan NAME rule (the SCRUM-82 shortcut is retired)');
  check('a 2-character name is accepted', isValidClanName('陈氏'));
  check('a 20-character name is accepted', isValidClanName('x'.repeat(20)));
  check('a 1-character name is rejected', !isValidClanName('a'));
  check('a 21-character name is rejected', !isValidClanName('x'.repeat(21)));
  check('surrounding whitespace does not defeat the check', isValidClanName('  Tan Family  '));
  check('an all-whitespace name is rejected', !isValidClanName('     '));
  // ⚠️ SCRUM-102.3 (PM, 2026-10-10) — A CLAN NAME IS NOT LOCALISED, AND IT IS NOT TRANSLATED.
  // The PM's rule, in their words: *"if the clan wants a chinese character clan name, they can
  // input it in Chinese and we shall accept it. if they input english clan name while the app
  // language is chinese do not translate, same for the opposite scenario."* So the name rule must
  // be SCRIPT-AGNOSTIC: it measures LENGTH and must never require, convert or transliterate a
  // script. ⚠️ Asserted here because the trim is the app's ONLY transform on a name — there is no
  // name localiser to test, and `check:copy` cannot see a value that arrives through a variable.
  check('a 中文 clan name is accepted AS TYPED', isValidClanName('陈氏'));
  check('an English clan name is accepted AS TYPED', isValidClanName('Tan Family'));
  check('a MIXED-script clan name is accepted', isValidClanName('陈氏 Tan'));
  check('…中文 is measured by CHARACTER, not by any transliteration',
    isValidClanName('陈'.repeat(20)) && !isValidClanName('陈'.repeat(21)));
  check('…so the rule is SCRIPT-BLIND: equal lengths judge identically across scripts',
    isValidClanName('陈氏家族祠堂') === isValidClanName('abcdef'));

  // ── 10 · the clan ladder (SCRUM-46 · doc 15 §3/§5/§7) ───────────────────
  // The role matrix, the ≥1-head invariant, the anti-abuse numbers and the
  // Book window — the rules `0012_clan_management_api.sql` enforces, asserted
  // where they can be asserted without a database.
  section('10 · The clan ladder (SCRUM-46 · doc 15 §3 · §5.2 · §7)');

  // the two role sets — the distinction every head test depends on
  check('head power is exactly head + co_head (doc 15 §3)', HEAD_POWER_ROLES.length === 2 &&
    hasHeadPower('head') && hasHeadPower('co_head') && !hasHeadPower('elder') && !hasHeadPower('member'));
  check('head is NOT an assignable role — succession runs via co_head', !ASSIGNABLE_ROLES.includes('head'));
  check('co_head, elder and member ARE assignable', ASSIGNABLE_ROLES.length === 3);
  check('junk is not a clan role', !isClanRole('owner'));

  // the matrix, row by row (doc 15 §3)
  check('every role may make an offering', (['head', 'co_head', 'elder', 'member'] as const).every(canOffer));
  check('an elder may add/remove ancestors', canEditAncestors('elder'));
  check('⚠️ a member may NOT add/remove ancestors', !canEditAncestors('member'));
  check('a head may invite', canInvite('head'));
  check('a co-head may invite (full Head column)', canInvite('co_head'));
  // ⚠️ FIXED BY SCRUM-86 (PM, 2026-10-09: "limit link sharing to elder and above
  // seniority"). This line used to read `!canInvite('elder')`, justified by a
  // comment claiming doc 15 §3 said "Elder ❌" — ⚠️ **IT DID NOT.** The matrix has
  // always read `| Invite new members (link · code · QR) | ✅ | ✅ | ❌ |`. So this
  // assertion was ENFORCING A MISQUOTE OF THE SPEC. It is kept as an assertion
  // rather than deleted, because a rule stated in two places is exactly what lets
  // one of them drift — a change here now has to argue with the document.
  check('⚠️ an elder MAY invite — doc 15 §3, confirmed by SCRUM-86', canInvite('elder'));
  check('⚠️ a member may NOT invite — the boundary the PM drew', !canInvite('member'));
  check('an outsider may not invite', !canInvite(null) && !canInvite(undefined));

  check('a head may rename the clan', canRenameClan('head'));
  check('an elder may NOT rename the clan', !canRenameClan('elder'));
  check('a head may remove a member', canRemoveMember('head'));
  check('a member may NOT remove a member', !canRemoveMember('member'));
  check('a co-head may delete the clan (full Head column)', canDeleteClan('co_head'));
  check('an elder may NOT delete the clan', !canDeleteClan('elder'));

  // the role-change rules (mirrors set_member_role)
  check('a head may promote a member to elder', roleChangeRefusal('head', 'member', 'elder') === null);
  check('a head may lift an elder to co-head', roleChangeRefusal('head', 'elder', 'co_head') === null);
  check('a co-head may promote (full Head column)', roleChangeRefusal('co_head', 'member', 'elder') === null);
  check('⚠️ an elder may NOT promote', roleChangeRefusal('elder', 'member', 'elder') === 'actor_lacks_head_power');
  check('a member may NOT promote', roleChangeRefusal('member', 'member', 'elder') === 'actor_lacks_head_power');
  check('⚠️ head is refused as a new role', roleChangeRefusal('head', 'member', 'head') === 'role_not_assignable');
  check('the founder’s role cannot be changed', roleChangeRefusal('head', 'head', 'elder') === 'target_is_founder');
  check('a demotion back down is allowed', roleChangeRefusal('head', 'co_head', 'elder') === null);

  // the ≥ 1 head invariant (doc 15 §3)
  check('a clan of members only IS headless', isHeadless(['member', 'elder']));
  check('a lone co-head is NOT headless — co-head carries head power', !isHeadless(['co_head']));
  check('an empty clan is headless', isHeadless([]));

  // leaving — THE SCRUM-84 RAMP (PM-answered 2026-10-08). Its MEANING changed:
  // a sole head is no longer refused, they leave BY PROMOTING. These assertions
  // replaced five that encoded the old promote-first-only reading.
  const lm = (userId: string, role: ClanRole, joinedAt: string): LeaveMember => ({ userId, role, joinedAt });
  const base = [lm('u-head', 'head', '2026-01-01'), lm('u-b', 'member', '2026-02-01')];
  const withElder = [...base, lm('u-e', 'elder', '2026-02-01')];

  check('a member leaves freely', planLeave(base, 'u-b').action === 'leave');
  check('an elder leaves freely', planLeave(withElder, 'u-e').action === 'leave');
  check('a non-member cannot leave',
    planLeave(base, 'u-nobody').action === 'refuse');
  check('a head with a co-head simply leaves — nothing to inherit',
    planLeave([...base, lm('u-c', 'co_head', '2026-03-01')], 'u-head').action === 'leave');

  // ⚠️ SCRUM-84 CLARIFIED 2026-10-08: "if there is a cohead and another cohead
  // leaves without nominating the cohead becomes the only cohead." So a co-head
  // leaving needs NO nomination while another head-power holder remains — and the
  // ramp must NOT fire, even when an elder is available to promote.
  const twoCoHeads = [
    lm('u-c1', 'co_head', '2026-01-01'),
    lm('u-c2', 'co_head', '2026-02-01'),
    lm('u-e', 'elder', '2026-03-01'),
  ];
  check('⚠️ a CO-HEAD leaving with another co-head present just leaves',
    planLeave(twoCoHeads, 'u-c1').action === 'leave');
  check('⚠️ …and the ramp does NOT fire, even though an elder is available',
    planLeave(twoCoHeads, 'u-c1').action !== 'auto_promote_then_leave');
  const headPlusCoHead = [lm('u-h', 'head', '2026-01-01'), lm('u-c', 'co_head', '2026-02-01')];
  check('a co-head leaving while the founder remains just leaves',
    planLeave(headPlusCoHead, 'u-c').action === 'leave');
  check('…and the founder leaving while a co-head remains just leaves',
    planLeave(headPlusCoHead, 'u-h').action === 'leave');
  check('⚠️ the ramp only fires when NO other head-power holder is left',
    planLeave([lm('u-c1', 'co_head', '2026-01-01'), lm('u-e', 'elder', '2026-02-01')], 'u-c1')
      .action === 'auto_promote_then_leave');

  // the case the PM's instruction does not cover: no co-head, no elder, nobody named
  const noSuccessor = planLeave(base, 'u-head');
  check('⚠️ a sole head with nobody to inherit is REFUSED',
    noSuccessor.action === 'refuse' && noSuccessor.reason === 'no_successor');
  check('⚠️ …and a plain MEMBER is never auto-promoted — the fallback is elders only',
    planLeave(base, 'u-head').action === 'refuse');

  // STEP 1 · the head NAMES a successor
  const named = planLeave(withElder, 'u-head', 'u-b');
  check('a NAMED successor is promoted, then the head leaves',
    named.action === 'promote_then_leave' && named.successorId === 'u-b');
  const selfNamed = planLeave(withElder, 'u-head', 'u-head');
  check('naming yourself is refused',
    selfNamed.action === 'refuse' && selfNamed.reason === 'successor_is_self');
  const strangerNamed = planLeave(withElder, 'u-head', 'u-nobody');
  check('naming a non-member is refused',
    strangerNamed.action === 'refuse' && strangerNamed.reason === 'successor_not_member');

  // STEP 2 · nobody named → the OLDEST ELDER by time of joining
  const auto = planLeave(withElder, 'u-head');
  check('⚠️ no successor named → the oldest elder is AUTO-promoted',
    auto.action === 'auto_promote_then_leave' && auto.successorId === 'u-e');

  const twoElders = [...base, lm('u-late', 'elder', '2026-06-01'), lm('u-early', 'elder', '2026-02-01')];
  const older = planLeave(twoElders, 'u-head');
  check('⚠️ with two elders the OLDER one wins, whatever the row order',
    older.action === 'auto_promote_then_leave' && older.successorId === 'u-early');

  const tied = [...base, lm('u-zzz', 'elder', '2026-02-01'), lm('u-aaa', 'elder', '2026-02-01')];
  const tie = planLeave(tied, 'u-head');
  check('⚠️ a tie on joined_at breaks on user_id — the rule is deterministic',
    tie.action === 'auto_promote_then_leave' && tie.successorId === 'u-aaa');
  check('oldestElder excludes the departing head',
    oldestElder(withElder, 'u-e') === null && oldestElder(withElder, 'u-head')?.userId === 'u-e');

  // ⚠️ THE SUCCESSOR'S RANK — SCRUM-84, ANSWERED BY THE PM 2026-10-08:
  //
  //   "hand over to a new head if no co-head, co-head if co-head already exists."
  //
  // The successor INHERITS the departing rank. These checks are the reason the rank
  // is carried on the plan at all instead of living inside an `UPDATE`: a fixed
  // value would pass every other assertion in this file.
  check('⚠️ a departing HEAD hands over to a new HEAD — not a co-head',
    named.action === 'promote_then_leave' && named.promoteTo === 'head');
  check('⚠️ …and the AUTO-promoted oldest elder becomes the HEAD too',
    auto.action === 'auto_promote_then_leave' && auto.promoteTo === 'head');
  check('⚠️ …and the OLDER of two elders as well — the rank is not path-dependent',
    older.action === 'auto_promote_then_leave' && older.promoteTo === 'head');

  // The SOLE-co_head branch — ⚠️ this is the check that stops anyone "simplifying"
  // promoteTo back to a hard-coded `head`. There is NO `head` row here (reachable
  // once a founder has gone), so the departing co-head's successor stays a co-head.
  const soleCoHead = [lm('u-c1', 'co_head', '2026-01-01'), lm('u-e', 'elder', '2026-02-01')];
  const coNamed = planLeave(soleCoHead, 'u-c1', 'u-e');
  check('⚠️ a departing SOLE CO-HEAD hands over to a CO-HEAD — never a head',
    coNamed.action === 'promote_then_leave' && coNamed.promoteTo === 'co_head');
  const coAuto = planLeave(soleCoHead, 'u-c1');
  check('⚠️ …and auto-promoting there stays a CO-HEAD as well',
    coAuto.action === 'auto_promote_then_leave' && coAuto.promoteTo === 'co_head');

  // "co-head if co-head already exists" — the handover goes TO the existing
  // co-head, so a head who leaves one behind promotes NOBODY.
  check('⚠️ a head leaving a CO-HEAD behind promotes NOBODY — that co-head carries on',
    planLeave(headPlusCoHead, 'u-h').action === 'leave');

  // the invariant, stated once: the rank is ALWAYS the departing role
  check('⚠️ the promoted rank is always the DEPARTING role — never a fixed value',
    named.promoteTo === 'head' && coNamed.promoteTo === 'co_head');
  check('…and both candidate ranks are head power, so the clan is never left headless',
    hasHeadPower('head') && hasHeadPower('co_head'));

  check('canLeaveClan: a sole head CAN leave once an elder exists', canLeaveClan(withElder, 'u-head'));
  check('canLeaveClan: …and cannot when there is no successor',
    !canLeaveClan(base, 'u-head'));

  // anti-abuse (doc 15 §5.2)
  check('the clans-per-user limit is 10', CLANS_PER_USER === 10);
  check('the joins-per-hour limit is 3', JOINS_PER_HOUR === 3);
  check('⚠️ the joins-per-hour limit is BELOW the clan cap — or the limb is dead logic',
    JOINS_PER_HOUR < CLANS_PER_USER);
  check('9 clans is allowed', joinRefusal(CLANS_PER_USER - 1, 0) === null);
  check('⚠️ the 10th clan is refused', joinRefusal(CLANS_PER_USER, 0) === 'too_many_clans');
  check('9 joins in an hour is allowed', joinRefusal(0, JOINS_PER_HOUR - 1) === null);
  check('⚠️ the 10th join in an hour is refused', joinRefusal(0, JOINS_PER_HOUR) === 'too_many_joins');
  check('the clan count is refused before the join burst', joinRefusal(CLANS_PER_USER, JOINS_PER_HOUR) === 'too_many_clans');

  // the Book window — HIDE, not purge (doc 15 §7 · §10.5)
  check('the Book window is 30 days', BOOK_WINDOW_DAYS === 30);
  const nowMs = Date.UTC(2026, 9, 8);
  check('the window start is 30 days back', bookWindowStart(nowMs) === nowMs - 30 * MS_PER_DAY);
  check('an entry from 5 days ago is shown', isInBookWindow(nowMs - 5 * MS_PER_DAY, nowMs));
  check('⚠️ an entry from 45 days ago is HIDDEN (not deleted)', !isInBookWindow(nowMs - 45 * MS_PER_DAY, nowMs));
  check('a future-dated entry is shown', isInBookWindow(nowMs + MS_PER_DAY, nowMs));

  // the two Book projections (doc 15 §7.2)
  check('a member sees the full entry', bookProjection(true) === 'full');
  check('⚠️ a non-member gets the anonymised entry', bookProjection(false) === 'anonymous');

  // ── 11 · the clan SCREENS (SCRUM-46 · doc 15 §4/§8) ────────────────────
  // The wizard order, the button gates, the preview card and the RENDERED
  // action list. ⚠️ The keys the pure module RETURNS are asserted to EXIST in
  // both locales — the guard that would have caught the dotted-key bug (a key
  // the code asks for but the table never defined renders `[missing]`).
  section('11 · The clan screens — fork · create · join · manage (SCRUM-46)');

  const enKeys = new Set(messageKeys('en'));
  const zhKeys = new Set(messageKeys('zh'));
  const keyExists = (k: string): boolean => enKeys.has(k) && zhKeys.has(k);

  // the fork — one screen, two cards (doc 15 §4.1)
  check('the fork is exactly two cards', Object.keys(FORK).length === 2);
  check('the join card has a title and a hint',
    FORK.join.titleKey === 'clan.forkJoin' && FORK.join.hintKey === 'clan.forkJoinHint');
  check('the create card has a title and a hint',
    FORK.create.titleKey === 'clan.forkCreate' && FORK.create.hintKey === 'clan.forkCreateHint');
  check('⚠️ all four fork strings exist in BOTH locales',
    [FORK.join.titleKey, FORK.join.hintKey, FORK.create.titleKey, FORK.create.hintKey].every(keyExists));

  // the wizard — four taps to head (doc 15 §4.2)
  check('four taps to head', CREATE_STEPS.length === 4);
  check('⚠️ the invite card comes BEFORE the ancestor sheet (the amended order)',
    createStepIndex('invite') < createStepIndex('ancestors'));
  check('the first tap is naming', CREATE_STEPS[0] === 'name');
  check('the wizard walks forward',
    nextCreateStep('name') === 'confirm' && nextCreateStep('confirm') === 'invite' &&
    nextCreateStep('invite') === 'ancestors');
  check('the wizard ends — the last tap has no successor', nextCreateStep('ancestors') === null);
  check('the wizard walks BACK',
    previousCreateStep('ancestors') === 'invite' && previousCreateStep('confirm') === 'name');
  check('the wizard cannot walk back past the first tap', previousCreateStep('name') === null);
  check('⚠️ the invite card is skippable (doc 15 §4.2)', isSkippable('invite'));
  check('the ancestor sheet is skippable too — Skip and Continue both lead into it',
    isSkippable('ancestors'));
  check('naming and confirming are NOT skippable', !isSkippable('name') && !isSkippable('confirm'));

  // the two primary buttons
  check('Create is enabled for a valid name', canSubmitName('Tan Family'));
  check('Create is DISABLED for a 1-character name', !canSubmitName('a'));
  check('Create is DISABLED for a 21-character name', !canSubmitName('x'.repeat(21)));
  check('Create tolerates a padded name', canSubmitName('  Tan Family  '));
  check('Join is enabled once the code is canonical', canSubmitCode('ABCDEFGH'));
  check('⚠️ Join normalises lower case — people read these aloud', canSubmitCode('abcdefgh'));
  check('Join tolerates spaces and hyphens', canSubmitCode('ABCD-EFGH'));
  check('Join is DISABLED for a 7-character code', !canSubmitCode('ABCDEFG'));
  check('⚠️ Join is DISABLED for a code with I/L/O/0/1 — not in the alphabet',
    !canSubmitCode('ABCDEFGI') && !canSubmitCode('ABCDEFG0'));

  // the preview card — counts only, never a name (doc 15 §8 C8 · doc 13 §4)
  check('previewArgs floors a fractional count', previewArgs('Tan', 2.9, 3.1).ancestors === 2);
  check('previewArgs clamps a negative count to 0', previewArgs('Tan', -5, 3).ancestors === 0);
  check('previewArgs clamps NaN to 0',
    previewArgs('Tan', Number.NaN, 3).ancestors === 0 && previewArgs('Tan', Number.NaN, 3).members === 3);
  check('the preview copy is owned by i18n, not the module', keyExists(PREVIEW_MESSAGE_KEY));
  check('⚠️ a preview never shows ancestor names before joining (doc 13 §4)',
    PREVIEW_SHOWS_ANCESTOR_NAMES === false);

  // role + promote labels (doc 15 §8 C11/C12)
  check('all four roles have a label', Object.keys(ROLE_LABEL_KEY).length === 4);
  check('⚠️ every role label is translated in BOTH locales',
    Object.values(ROLE_LABEL_KEY).every(keyExists));
  check('promoting to co-head is labelled', promoteLabelKey('co_head') === 'clan.makeCoHead');
  check('promoting to elder is labelled', promoteLabelKey('elder') === 'clan.makeElder');
  check('⚠️ head is NOT offered as a promotion — succession runs through co-head',
    promoteLabelKey('head') === null);
  check('a member target offers nothing', promoteLabelKey('member') === null);
  check('both promote labels are translated',
    keyExists('clan.makeCoHead') && keyExists('clan.makeElder'));
  check('the leave refusal has copy to show', keyExists(leaveHintKey()));

  // the action list — the matrix AS RENDERED (doc 15 §3)
  const headActions = actionsFor('head');
  const headNeeds = ['offer', 'book', 'ancestors', 'invite', 'manage', 'rename', 'delete', 'leave'] as const;
  check('a head gets offer · book · ancestors · invite · manage · rename · delete · leave',
    headNeeds.every((a) => headActions.includes(a)));
  const elderActions = actionsFor('elder');
  check('an elder can add ancestors', elderActions.includes('ancestors'));
  check('⚠️ an elder CAN invite — doc 15 §3, confirmed by SCRUM-86',
    elderActions.includes('invite'));
  check('an elder cannot manage, rename or delete',
    !elderActions.includes('manage') && !elderActions.includes('rename') &&
    !elderActions.includes('delete'));
  const memberActions = actionsFor('member');
  check('a member may offer and read the Book',
    memberActions.includes('offer') && memberActions.includes('book'));
  check('⚠️ a member may NOT add ancestors', !memberActions.includes('ancestors'));
  check('a member may leave', memberActions.includes('leave'));
  check('a co-head carries the full Head column',
    actionsFor('co_head').includes('delete') && actionsFor('co_head').includes('invite'));
  check('⚠️ a NON-member gets the Book ONLY — no Offer, no Leave', actionsFor(null).join() === 'book');
  check('the outsider helper agrees with it', actionsForOutsider().join() === 'book');
  check('an unknown role is treated as an outsider', actionsFor(undefined).join() === 'book');

  // ── 12 · the FIRST-RUN TUTORIAL (SCRUM-85 · the SCRUM-83 answer) ────────
  // ⚠️ THE FIRST ASSERTION IS THE IMPORTANT ONE. If a future change wires the demo
  // into the server or the AI, it has to delete an assertion that says why — a
  // per-user ≈US$0.09 cost that would otherwise land silently, before any quota
  // or clan exists to bound it.
  section('12 · The first-run tutorial — no clan, no points, no spend (SCRUM-85)');

  check('⚠️ a tutorial creates NO clan', TUTORIAL_CONSEQUENCES.createsClan === false);
  check('⚠️ a tutorial awards NO points', TUTORIAL_CONSEQUENCES.awardsPoints === false);
  check('⚠️ a tutorial writes NOTHING to the ledger', TUTORIAL_CONSEQUENCES.writesLedger === false);
  check('⚠️ a tutorial makes NO server call', TUTORIAL_CONSEQUENCES.callsServer === false);
  check('⚠️ a tutorial makes NO AI call — this is the ≈US$0.09/user one',
    TUTORIAL_CONSEQUENCES.callsAi === false);
  check('every consequence is asserted, not just the convenient ones',
    Object.values(TUTORIAL_CONSEQUENCES).every((v) => v === false));

  /**
   * ⚠️⚠️ **THE DEMO NEVER OPENS THE CAMERA (SCRUM-216, owner's ruling 2026-11-01).** Until this landed the
   * demo still photographed the room — free only because four screens each ALSO skipped the upload on
   * `demo`. ⚠️ **A chain of four guards is not a wall:** one falling through is the ≈US$0.09-per-user Path
   * C bill, spent on users who **never sign up**. So the camera is GONE, and this flag is what says so.
   */
  check('⚠️ a tutorial OPENS NO CAMERA — the demo never photographs (SCRUM-216)',
    TUTORIAL_CONSEQUENCES.capturesPhoto === false);
  // ⚠️ …and the demo OFFERS a standard catalogue offering (the same `OfferingArt` the Store, the picker
  // and `/burn` draw) — and it must NOT be a bundle, because a bundle is not an item.
  const demoOffering = OFFERINGS.find((o) => o.code === DEMO_ITEM_CODE);
  check('⚠️ …and the demo offers a real STANDARD offering, never a bundle (SCRUM-216)',
    demoOffering !== undefined && demoOffering.composedOf === undefined);
  /**
   * ⚠️ **THE COPY NAMES IT** — the acceptance's *"the same one is named in the demo's own copy (no
   * invented item)"*. The copy interpolates `%{item}` from `collectedItemName(DEMO_ITEM_CODE)`, so the
   * name can only ever be the CATALOGUE's. Asserted in BOTH locales (parity is enforced).
   */
  const enIntro = (MESSAGES.en as unknown as Record<string, string>)['tutorial.intro'] ?? '';
  const zhIntro = (MESSAGES.zh as unknown as Record<string, string>)['tutorial.intro'] ?? '';
  check('⚠️ …and the demo copy NAMES the item through the catalogue, in BOTH locales',
    enIntro.includes('%{item}') && zhIntro.includes('%{item}'));

  /**
   * ⚠️⚠️ **AND THE CODE, NOT JUST THE FLAG.** ⚠️ `capturesPhoto: false` is a **STATEMENT** — a flag that
   * could read `false` while the camera is still mounted, which is the exact trap the ticket names
   * (*"a gate that passes while the code does the opposite"*). ⚠️ So the SOURCE is asserted too:
   * **`capture.tsx` must RETURN EARLY on `demo`, before the camera is mounted**, and the demo branch must
   * draw the catalogue offering. ⚠️ Putting the camera back on the demo's path turns THIS red.
   */
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const captureSrc = readFileSync(join(ROOT, 'src/app/capture.tsx'), 'utf8');
  const demoGuardAt = captureSrc.indexOf('if (demo)');
  const cameraAt = captureSrc.indexOf('<FullBleedCamera');
  check('⚠️⚠️ capture.tsx returns EARLY on `demo` — the camera is NEVER reached in a demo (SCRUM-216)',
    demoGuardAt > 0 && cameraAt > demoGuardAt);
  check('⚠️ …and the demo branch draws the catalogue offering, not a photo',
    /if \(demo\)[\s\S]{0,900}?<OfferingArt/.test(captureSrc));

  // the first-run decision
  check('a missing record means the tutorial is still owed', needsTutorial(null));
  check('an empty record means the tutorial is still owed', needsTutorial({ tutorialDone: false }));
  check('a completed record means it is NOT', !needsTutorial({ tutorialDone: true }));
  check('⚠️ anything other than an explicit true replays the tutorial',
    needsTutorial({ tutorialDone: undefined as unknown as boolean }));

  // ⚠️ **THE HANDOFF MOVED (SCRUM-215 · ADR-004 Amendment 1).** It used to run straight to the clan
  // FORK. The amendment made an account REQUIRED to create or join a clan, so the demo's last beat is
  // the ACCOUNT screen, which then hands off to the fork. ⚠️ Both hops are asserted, because the chain
  // is only coherent as a chain: **demo → account → fork**.
  check('⚠️ the tutorial hands off to the ACCOUNT, not straight to the fork (SCRUM-215)',
    AFTER_TUTORIAL_ROUTE === '/account');
  check('⚠️ …and the ACCOUNT hands off to the FORK — the next required step (SCRUM-215)',
    AFTER_ACCOUNT_ROUTE === '/clan');

  // the demo receipt
  const devoutDemo = demoReceipt(20);
  check('the demo receipt is flagged as a demo', devoutDemo.demo === true);
  check('⚠️ the demo receipt moves NO balance', devoutDemo.balanceDelta === 0);
  check('the demo uses the REAL award maths, so the number is truthful',
    devoutDemo.band === 'devout' && devoutDemo.award === 600);
  check('a bullseye demo reads 800 — 400 base × 2.0, and no bonuses in a demo',
    demoReceipt(0).award === 800);
  check('a graze demo reads 400', demoReceipt(70).award === 400);
  check('a miss demo reads 0', demoReceipt(200).award === 0);
  check('⚠️ a demo receipt has no balance field to render as real money',
    !('tribute_balance' in devoutDemo) && !('idempotency_key' in devoutDemo));

  // the flag itself
  check('the demo marker is read positively', isDemo('1'));
  check('⚠️ anything else is NOT a demo — an unreadable flag runs the REAL ritual',
    !isDemo('0') && !isDemo('true') && !isDemo(undefined) && !isDemo('') && !isDemo(' 1'));
  check('the tutorial’s wait is a real beat, not zero', TUTORIAL_WAIT_MS > 0);

  section('13 · Invites on glass — the scanner, the deep link and the held invite (SCRUM-50)');

  // ── the scan decision: the camera fires CONTINUOUSLY while a code is in frame ──
  const linkPayload = qrPayload('ABCD2345');
  const first = scanDecision({ payload: linkPayload, lastAccepted: null, busy: false });
  check('a first scan of the invite QR is ACCEPTED', first.accept === true);
  check('…and yields the canonical code', first.accept === true && first.code === 'ABCD2345');

  const repeat = scanDecision({ payload: linkPayload, lastAccepted: 'ABCD2345', busy: false });
  check('⚠️ the SAME payload again is a DUPLICATE, not a second join',
    repeat.accept === false && repeat.reason === 'duplicate');

  // ⚠️ THE ONE THAT MATTERS: the same code arrives as a LINK from the QR and as a
  // BARE CODE from a paste box. Comparing raw strings would let both through.
  const reshaped = scanDecision({ payload: 'ABCD2345', lastAccepted: linkPayload, busy: false });
  check('⚠️ the same code in a DIFFERENT shape is STILL a duplicate (canonical compare)',
    reshaped.accept === false && reshaped.reason === 'duplicate');

  const other = scanDecision({ payload: qrPayload('WXYZ6789'), lastAccepted: 'ABCD2345', busy: false });
  check('a different code is accepted', other.accept === true && other.code === 'WXYZ6789');

  const whileBusy = scanDecision({ payload: linkPayload, lastAccepted: null, busy: true });
  check('⚠️ busy wins — nothing is accepted while a join is in flight',
    whileBusy.accept === false && whileBusy.reason === 'busy');

  const junkScan = scanDecision({ payload: 'https://example.com/hello', lastAccepted: null, busy: false });
  check('⚠️ an unreadable QR is refused, never guessed at', junkScan.accept === false && junkScan.reason === 'unreadable');
  check('a null / undefined / empty payload is unreadable',
    !scanDecision({ payload: null, lastAccepted: null, busy: false }).accept &&
      !scanDecision({ payload: undefined, lastAccepted: null, busy: false }).accept &&
      !scanDecision({ payload: '', lastAccepted: null, busy: false }).accept);
  check('a near-miss code (9 chars) is unreadable, not truncated to 8',
    parseInviteCandidate(inviteLink('ABCD2345') + '9') === null);

  // ── the QR payload carries ONLY the code (doc 13 §4) ──────────────────────
  check('a real code produces a SAFE payload', isInvitePayloadSafe('ABCD2345'));
  check('⚠️ the payload is the LINK, not the bare code', qrPayload('ABCD2345') !== 'ABCD2345');
  check('⚠️ the payload is exactly inviteLink — one payload serves QR · link · share',
    qrPayload('ABCD2345') === inviteLink('ABCD2345'));
  check('⚠️ a payload mentioning ancestors or members is refused',
    !isInvitePayloadSafe('ancestor') && !isInvitePayloadSafe('member!!') && !isInvitePayloadSafe('clan_id'));
  check('a malformed code produces no payload', !isInvitePayloadSafe('nope'));

  // ── resolve → preview → join (doc 07 §4.6) ────────────────────────────────
  check('no canonical code yet → empty (nothing was asked of the server)',
    resolveState({ code: null, looking: false, found: null, transportFailed: false }) === 'empty');
  check('a request in flight → looking, whatever else is known',
    resolveState({ code: 'ABCD2345', looking: true, found: true, transportFailed: true }) === 'looking');
  check('the server said "no such clan" → notFound',
    resolveState({ code: 'ABCD2345', looking: false, found: false, transportFailed: false }) === 'notFound');
  check('the server returned a clan → found',
    resolveState({ code: 'ABCD2345', looking: false, found: true, transportFailed: false }) === 'found');

  // ⚠️ THE REGRESSION THIS SECTION EXISTS FOR. The first implementation collapsed
  // "bad code" and "could not reach the shrine" into one flag, so going offline
  // told the user their family's code was wrong — and the invite was never
  // retried. These two assertions fail together if the states are merged again.
  const offlineState = resolveState({ code: 'ABCD2345', looking: false, found: null, transportFailed: true });
  check('⚠️ a transport failure → unreachable, NOT notFound', offlineState === 'unreachable');
  check('⚠️ …so it does not reuse the invalid-code message',
    RESOLVE_MESSAGE_KEY.unreachable !== RESOLVE_MESSAGE_KEY.notFound);

  // every non-null message key must actually resolve in BOTH locales
  for (const state of ['notFound', 'unreachable'] as const) {
    const key = RESOLVE_MESSAGE_KEY[state];
    check(`the ${state} message resolves in EN and 中文`,
      key !== null && messageKeys('en').includes(key) && messageKeys('zh').includes(key));
  }

  // ── the Join button's enablement ──────────────────────────────────────────
  check('Join is offered on a real preview', canJoin({ state: 'found', isMember: false, joining: false }));
  check('⚠️ Join is NOT offered to someone already in the clan',
    !canJoin({ state: 'found', isMember: true, joining: false }));
  check('Join is not offered while already joining',
    !canJoin({ state: 'found', isMember: false, joining: true }));
  check('⚠️ Join is NOT offered offline — the preview never arrived',
    !canJoin({ state: 'unreachable', isMember: false, joining: false }));
  check('Join is not offered for a code that does not resolve',
    !canJoin({ state: 'notFound', isMember: false, joining: false }));
  check('Join is not offered before a code is entered',
    !canJoin({ state: 'empty', isMember: false, joining: false }));

  // ── the HELD invite — doc 07 §4.6: opened before first-run completes ───────
  check('nothing to hold without a code',
    shouldHoldInvite({ sessionOk: false, reached: false, code: null }) === null);
  check('⚠️ no identity yet → HOLD (do not error: the user did nothing wrong)',
    shouldHoldInvite({ sessionOk: false, reached: true, code: 'ABCD2345' }) === 'no_identity');
  check('a reachable shrine with a session → proceed, no hold',
    shouldHoldInvite({ sessionOk: true, reached: true, code: 'ABCD2345' }) === null);
  check('an unreachable shrine → HOLD, so the invite survives (the queued join)',
    shouldHoldInvite({ sessionOk: true, reached: false, code: 'ABCD2345' }) === 'offline');

  check('a malformed code cannot be held at all', makeHeldInvite('nope', 'offline', 1) === null);

  const parkedAt = 1_800_000_000_000;
  const heldRecord = makeHeldInvite('abcd2345', 'no_identity', parkedAt);
  check('a held invite is stored CANONICAL, not as typed',
    heldRecord !== null && heldRecord.code === 'ABCD2345');
  check('a held invite keeps its reason', heldRecord !== null && heldRecord.reason === 'no_identity');

  const roundTrip = parseHeldInvite(JSON.stringify(heldRecord), parkedAt + 1000);
  check('a held invite survives a storage round-trip',
    roundTrip !== null && roundTrip.code === 'ABCD2345' && roundTrip.heldAt === parkedAt);

  // ⚠️ AsyncStorage returns whatever a previous build wrote — junk must read as
  // "nothing held", never as a half-built record that paints a screen with no code.
  check('⚠️ unparseable junk reads as nothing held',
    parseHeldInvite('{not json', parkedAt) === null && parseHeldInvite('', parkedAt) === null);
  check('⚠️ a JSON array or a bare number reads as nothing held',
    parseHeldInvite('[]', parkedAt) === null && parseHeldInvite('42', parkedAt) === null);
  check('⚠️ a missing or unknown reason reads as nothing held',
    parseHeldInvite(JSON.stringify({ code: 'ABCD2345', heldAt: parkedAt }), parkedAt) === null &&
      parseHeldInvite(JSON.stringify({ code: 'ABCD2345', reason: 'because', heldAt: parkedAt }), parkedAt) === null);
  check('⚠️ a corrupted code reads as nothing held',
    parseHeldInvite(JSON.stringify({ code: 'nope', reason: 'offline', heldAt: parkedAt }), parkedAt) === null);
  check('a missing heldAt reads as held-at-zero, which is stale → nothing held',
    parseHeldInvite(JSON.stringify({ code: 'ABCD2345', reason: 'offline' }), parkedAt) === null);

  check('an invite held a week ago is honoured',
    !isHeldInviteStale({ code: 'ABCD2345', reason: 'offline', heldAt: parkedAt }, parkedAt + HELD_INVITE_MAX_AGE_MS));
  check('⚠️ a hold past the window is NOT honoured (the code may be re-rolled)',
    isHeldInviteStale({ code: 'ABCD2345', reason: 'offline', heldAt: parkedAt }, parkedAt + HELD_INVITE_MAX_AGE_MS + 1));
  check('a future heldAt is never treated as stale',
    !isHeldInviteStale({ code: 'ABCD2345', reason: 'offline', heldAt: parkedAt + 1000 }, parkedAt));
  check('⚠️ an aged-out hold is refused at READ time, not only at write time',
    parseHeldInvite(JSON.stringify(heldRecord), parkedAt + HELD_INVITE_MAX_AGE_MS + 1) === null);

  check('the hold slot has a real key', HELD_INVITE_KEY.length > 0);
  for (const reason of ['no_identity', 'offline'] as const) {
    const key = HELD_INVITE_KEY_BY_REASON[reason];
    check(`the ${reason} hold copy resolves in EN and 中文`,
      messageKeys('en').includes(key) && messageKeys('zh').includes(key));
    check(`…and its %{code} placeholder interpolates`,
      t(key, { code: 'ABCD2345' }).includes('ABCD2345'));
  }
}

/**
 * 14 · The Home clan pill (SCRUM-92 · SCRUM-91 option A).
 *
 * ⚠️ The numbers below are the **SIGNED-OFF design**, read off Penpot on
 * 2026-10-10 — frozen here so a later edit cannot drift from the approved board,
 * and so a "tidy-up" that rounds 14 to `radius.lg` (16) fails loudly instead of
 * silently moving the pill 2 px within a layout whose whole point is that it moves
 * **nothing** that was signed off.
 */
function clanPillChecks(): void {
  section('14 · The Home clan pill — the signed-off geometry (SCRUM-92 · SCRUM-91 option A)');

  // ── the measured geometry ──────────────────────────────────────────────────
  check('the pill is 236×44 — the header rectangle SCRUM-91 measured',
    PILL_SPEC.width === 236 && PILL_SPEC.height === 44);
  check('the radius is 14, NOT `radius.lg` (16)', PILL_SPEC.radius === 14 && PILL_SPEC.radius !== radius.lg);
  check('the stroke is 2.5 and inner, so it does not add to the 44', PILL_SPEC.borderWidth === 2.5);
  check('the pill clears the 44 px touch floor', PILL_SPEC.height >= TOUCH_TARGET);

  // ── the header arithmetic: inside the empty rectangle, overlapping neither neighbour
  check('the pill starts at x 80 on the 390 px reference', PILL_X_ON_REFERENCE === 80, String(PILL_X_ON_REFERENCE));
  check('…which is RIGHT of `icon · app mark` ending at 68.5 (AC 4)',
    PILL_X_ON_REFERENCE > HEADER_SPEC.markRight);
  check('…and ends at 316, clear of `btn · settings` starting at 326 (AC 4)',
    PILL_X_ON_REFERENCE + PILL_SPEC.width === 316);
  check('the pill + gap + settings slot + right margin re-add to the reference',
    HEADER_SPEC.rightPad + HEADER_SPEC.settingsSlot + HEADER_SPEC.settingsGap + PILL_SPEC.width
      + PILL_X_ON_REFERENCE === DESIGN_REFERENCE_WIDTH);

  // ── the two derived values that could silently move the pill ───────────────
  check('RN padding is 11.5, not 14 — RN draws the border INSIDE the box',
    CONTENT_PAD_H === 11.5, String(CONTENT_PAD_H));
  check('the name box (chip.dx − name.dx) equals the board\'s own 92',
    NAME_WIDTH === PILL_SPEC.name.width && NAME_WIDTH === 92);

  // ── ⚠️ ONE glyph, TWO states (the S36b lesson) ─────────────────────────────
  check('the affordance is U+203A, the angle-quote family',
    AFFORDANCE_GLYPH.codePointAt(0) === 0x203a && AFFORDANCE_GLYPH.length === 1);
  const oneClan = pillView([{ name: 'Tan Family', role: 'head' }]);
  const twoClans = pillView([
    { name: 'Tan Family', role: 'head' },
    { name: 'Lim Household', role: 'member' },
  ]);
  check('one clan is NOT rotated', oneClan.glyphRotated === false);
  check('2+ clans rotates — the SAME glyph, never a second character',
    twoClans.glyphRotated === true && twoClans.glyph === oneClan.glyph);
  check('…and the open rotation is 90°', PILL_SPEC.affordance.rotationOpenDeg === 90);

  // ── real data, and the routes ──────────────────────────────────────────────
  check('no clan shows NO pill — the design has no clan-less pill', pillView([]).show === false);
  check('the name comes from the data, not a literal', oneClan.name === 'Tan Family');
  check('the pill routes to the switcher, not the fork', pillRoute(oneClan.target) === '/clan/manage');
  check('the no-clan target is the fork', pillRoute(pillView([]).target) === '/clan');

  // ── the vocabulary guard — the pill must NOT fork the ZH table ──────────────
  // The pill returns an i18n KEY, never a literal. That mattered while the table was
  // traditional and this AC asked for the board's simplified `族长`; SCRUM-95 has since
  // flipped the whole table (PM, 2026-10-10), so the key now resolves to 族长 and the
  // pill matches its board with no hardcoded string. Asserted role by role so a future
  // edit cannot silently fork the vocabulary; section 15 proves the strings are all
  // simplified.
  for (const role of CLAN_ROLES) {
    const view = pillView([{ name: 'X', role }]);
    check(`the ${role} chip reuses the shipped label key`, view.roleLabelKey === ROLE_LABEL_KEY[role]);
    check(`…and that key resolves in EN and 中文`,
      view.roleLabelKey !== null
        && messageKeys('en').includes(view.roleLabelKey)
        && messageKeys('zh').includes(view.roleLabelKey));
  }
  check('the a11y key exists in BOTH locales', 
    messageKeys('en').includes('clan.pillA11y') && messageKeys('zh').includes('clan.pillA11y'));
  check('the a11y label interpolates the clan name',
    t('clan.pillA11y', { name: 'Tan Family' }).includes('Tan Family'));
}

/**
 * 15 · The ZH copy is SIMPLIFIED (SCRUM-95).
 *
 * ⚠️ The decision — PM, 2026-10-10: *"Simplified Chinese. Has a significant larger
 * market."* — is enforced here rather than trusted to a comment, because the table was
 * traditional for months while doc 15 §8 and all four ZH design boards were simplified,
 * and nothing failed.
 *
 * ⚠️ **What this CANNOT check, stated rather than implied:** it is character-level. A
 * WORD-level difference is not a character substitution — `連結` must become `链接` (a
 * character pass yields the wrong-looking `连结`) and `身分` must become `身份`. Those two
 * are asserted individually below, from doc 15 §8 (C2/C10) and the `ZH · 0e9` board;
 * everything else remains a review step against doc 15 §8.
 */
function zhScriptChecks(): void {
  section('15 · The ZH copy is SIMPLIFIED — and stays that way (SCRUM-95)');

  check('the guard carries a real dictionary', CHINESE_SCRIPT_PAIRS > 2500, String(CHINESE_SCRIPT_PAIRS));
  check('toSimplified maps a traditional form', toSimplified('族長') === '族长');
  check('…leaves simplified text alone', toSimplified('族长') === '族长');
  check('…and leaves EN alone', toSimplified('Clan Head') === 'Clan Head');

  const zh = MESSAGES.zh as unknown as Record<string, string>;
  const keys = Object.keys(zh);
  const offenders = keys.filter((k) => traditionalCharsIn(zh[k]).length > 0);
  check(`${keys.length} zh messages carry no traditional character`,
    offenders.length === 0,
    offenders.slice(0, 4).map((k) => `${k}="${zh[k]}"`).join(' · '));

  for (const band of AIM_BANDS) {
    check(`the ${band.id} band label is simplified`, traditionalCharsIn(band.label.zh).length === 0, band.label.zh);
  }
  check('the quota copy is simplified', traditionalCharsIn(QUOTA_SPENT_COPY.zh).length === 0, QUOTA_SPENT_COPY.zh);
  const tradOfferings = OFFERINGS.filter((o) => traditionalCharsIn(o.name.zh ?? '').length > 0);
  check(`${OFFERINGS.length} catalogue zh names are simplified`, tradOfferings.length === 0,
    tradOfferings.map((o) => o.name.zh).join(' · '));

  // ⚠️ ADDED WITH SCRUM-11 STEP 6, and it closed a real hole rather than widening
  //    coverage for its own sake: the league ladder shipped `銅` · `鐵` · `鑽石` and
  //    nothing failed, because this section scanned the message table, the aim bands,
  //    the quota copy and the catalogue — but never a constant living in `domain/`.
  //    The PM's 2026-10-10 answer applies to every shipping ZH string, not only the
  //    ones that happen to sit in `i18n.ts`.
  const tradTiers = LEAGUE_TIERS.filter((t) => traditionalCharsIn(t.name_zh).length > 0);
  check(`${LEAGUE_TIERS.length} league tier names are simplified`, tradTiers.length === 0,
    tradTiers.map((t) => `${t.name_en}=${t.name_zh}`).join(' · '));

  // ⚠️ the two word-level cases a character pass gets wrong
  check('the link copy is 链接, not 连结 (doc 15 §8 C10)', zh['clan.shareCode'].includes('链接'));
  check('the role label is 身份, not 身分 (the ZH · 0e9 board)', zh['clan.yourRole'].includes('身份'));

  // ✅ SCRUM-92 AC 5, now satisfiable: the pill's key resolves to its board's string
  check('the pill chip label is 族长 — matching its ZH board (SCRUM-92 AC 5)', zh['role_head'] === '族长', zh['role_head']);

  check('EN and 中文 still define the same key set', messageKeys('en').length === messageKeys('zh').length);

  // ⚠️ The domain's bilingual values are DATA, not messages, so the parity check above
  // cannot see them. A missing `zh` would fall back to English on a 中文 panel — which is
  // the exact defect this whole area was fixed for — so it is asserted here.
  const bilingual = [...AIM_BANDS.map((b) => b.label), ...OFFERINGS.map((o) => o.name)];
  const missingZh = bilingual.filter((v) => v.zh === undefined || v.zh === '');
  check(`every bilingual domain value carries 中文 (${bilingual.length} checked)`,
    missingZh.length === 0, `${missingZh.length} fall back to English`);
}

/**
 * 16 · The ritual screens' copy is LOCALISED (SCRUM-97).
 *
 * ⚠️ A reviewer opened a screen marked 中文 and found **English labels on its buttons and
 * titles**. Two causes, both invisible to every existing gate:
 *   · `burn.tsx` and `capture.tsx` never imported `t` at all — 18 literals, several of
 *     them bilingual (`开始 · Begin`), so 中文 showed English and EN showed Chinese;
 *   · four sites rendered `{value.zh} {value.en}` — BOTH languages, in EVERY locale.
 *
 * `check:copy` proves no literal escapes. THIS proves the replacements are actually
 * Chinese — which is the thing the screenshot showed, and the part `tsc` cannot see.
 */
function screenCopyChecks(): void {
  section('16 · The ritual screens\' copy — 中文 is actually Chinese (SCRUM-97)');

  /** The copy that was hardcoded, now keyed. Each `zh` must carry no Latin text. */
  const KEYS = [
    'common.begin', 'common.confirm', 'home.begin', 'home.clanEntry',
    'capture.cameraNeeded', 'capture.cameraWhy', 'capture.photoHint', 'capture.failed', 'capture.tryAgain',
    'burn.aimHint', 'burn.dragHint', 'burn.lostPlace', 'burn.returns', 'burn.capped',
    'burn.exhausted', 'burn.rethrow',
    'reward.safe', 'reward.tributeUnit', 'reward.alreadyRecorded', 'reward.capped', 'reward.balance',
    // ⚠️ SCRUM-127 — the `/preparing` screen's copy, which is now selected by a PURE table
    // (`PREPARING_COPY` in `domain/slice.ts`) rather than written into JSX. This asserts each
    // key EXISTS in both locales and that its 中文 carries no Latin text; ⚠️ that no two
    // phases COLLIDE is `check:slice` §4, because a collision is a fact about the mapping.
    'ritual_preparing', 'ritual_busy', 'ritual.cannotPrepare',
    'ritual.spentBody', 'ritual.offlineTitle', 'ritual.offlineBody',
    // ⚠️ SCRUM-122 — the Book's empty state. ✅ **SIGNED OFF (SCRUM-144 option A): doc 15 §8's
    // row C18 IS the copy.** ⚠️ It shipped as a marked PROPOSAL while §8 had no empty-state row;
    // `check:copy` rule 4 now asserts the table and this key agree, both locales.
    'book_empty',
    // ⚠️ SCRUM-161 — the shrine's two panels. Both strings are the BOARD's copy
    // (`EN · 1 Home / Shrine`, `ZH · 1 Home / 首页`), so they are held to the same
    // both-locales + no-Latin-in-中文 rule as everything else here.
    'home.tributeLabel', 'home.streakLabel',
    // ⚠️ SCRUM-164 — the tab bar's four labels and the three Home lines the owner found
    // MISSING against the board (`EN · 1 Home / Shrine`).
    'nav.shrine', 'nav.league', 'nav.store', 'nav.profile',
    'home.altarEmpty', 'home.ctaHint', 'home.templeChip',
    // ⚠️ SCRUM-47 — the purchased-slot copy (doc 15 §8 C19–C22). C23 (slotsNotOpen) names
    // Google Play and is therefore NOT in this list — the same reason store.cashNotOpen is not.
    'clan.slotsTitle', 'clan.slotsCount', 'clan.slotsAdd', 'clan.slotsMaxed',
  ];
  const zh = MESSAGES.zh as unknown as Record<string, string>;
  const en = MESSAGES.en as unknown as Record<string, string>;
  /** `%{points}` is a placeholder, not prose — strip it before looking for Latin text. */
  const latinIn = (s: string): string[] => s.replace(/%\{[a-z]+\}/g, '').match(/[A-Za-z]+/g) ?? [];

  for (const key of KEYS) {
    check(`${key} is defined in both locales`, typeof zh[key] === 'string' && typeof en[key] === 'string');
    const latin = latinIn(zh[key] ?? '');
    check(`…its 中文 carries no Latin text`, latin.length === 0, `${latin.join(', ')} in "${zh[key]}"`);
  }

  // ── ⚠️ LOCALE-PROOF ALIGNMENT (owner, 2026-10-31) ─────────────────────────────
  // "族长 is now too far left." The board anchors the role chip at dx 106 in BOTH locales but
  // draws it 94 wide in EN and 58 in ZH — so a left-anchored chip leaves a 40 px hole in 中文.
  const chip = PILL_SPEC.chip;
  check("the role chip slot is the board EN chip width (94)", chip.slotWidth === 94);
  check('…and the slot still clears the affordance (106 + 94 <= 204)',
    chip.dx + chip.slotWidth <= PILL_SPEC.affordance.dx,
    `${chip.dx} + ${chip.slotWidth} vs ${PILL_SPEC.affordance.dx}`);
  // ⚠️ the defect, as arithmetic: the ZH label is 58, so left-anchored it ends 40 px short.
  const holePx = PILL_SPEC.affordance.dx - (chip.dx + chip.narrowestLabelWidth);
  check('⚠️ a left-anchored 中文 chip leaves a visible hole before the ›',
    holePx >= 30, `${holePx} px of dead space`);
  // …and centring it in the slot reclaims exactly half of it, in the RIGHT direction.
  const centredDx = chip.dx + (chip.slotWidth - chip.narrowestLabelWidth) / 2;
  check('…and the chip CENTRES in the slot, so the narrow locale moves right',
    centredDx > chip.dx && centredDx === 124, `centred dx ${centredDx}`);
  check('…while the widest locale is pixel-identical to the board (no shift in EN)',
    chip.dx + (chip.slotWidth - chip.slotWidth) / 2 === 106);

  // the shared picker the four bilingual sites now use
  setLocale('en');
  check('localized() answers EN under the en locale', localized({ en: 'Devout', zh: '虔诚' }) === 'Devout');
  setLocale('zh');
  check('…and 中文 under the zh locale', localized({ en: 'Devout', zh: '虔诚' }) === '虔诚');
  check('…and NEVER both at once', localized({ en: 'Devout', zh: '虔诚' }).length === 2);
  check('…and degrades to EN when a 中文 field is missing',
    localized({ en: 'Devout', zh: undefined }) === 'Devout');

  // ⚠️ SCRUM-122 — the Book of Tributes' TWO glass defects, as assertions. The empty state
  // used to reuse `book_window` (so the same line rendered twice in one frame) under a
  // section title that rendered unconditionally (a heading over nothing). `bookView` is
  // pure, so both facts are checkable rather than visible only to a reviewer's eye.
  const emptyView = bookView(0, false);
  const listView = bookView(3, false);
  check(
    'an empty Book has its OWN body key — not the window line',
    emptyView.bodyKey === 'book_empty' && emptyView.bodyKey !== 'book_window',
  );
  check(
    '…and the check can fail: reusing the window line IS detectable (positive control)',
    (emptyView.bodyKey as string) === 'book_window' ? false : 'book_window' === 'book_window',
  );
  check(
    'an empty Book renders NO section title (a heading over nothing is the defect)',
    !showsBookSectionTitle(emptyView),
  );
  check('…and a Book with entries DOES render it', showsBookSectionTitle(listView));
  check(
    'a problem renders no book copy at all — the server reason is the screen\'s',
    bookView(0, true).kind === 'problem' && bookView(0, true).bodyKey === null,
  );

  setLocale('en');
}

/**
 * 18 · The shrine scales proportionally: every band fits at 320/360/390 dp viewports
 * (SCRUM-162, the owner's proportional ruling — the shrine scales uniformly, type included, so
 * a 320 dp screen gets smaller text rather than a reflowed layout; `check:copy` §5 forbids
 * holding type at `fluidSize` on the shrine).
 */
function homeShrineScaleChecks(): void {
  section('18 · The shrine scales PROPORTIONALLY — the owner\'s ruling (SCRUM-162)');

  const phone = homeFitScale(360, 800);
  const wide = homeFitScale(540, 800);
  const small = homeFitScale(320, 568);

  check('a 360 × 800 phone is width-limited (360/390)', Math.abs(phone - 360 / 390) < 1e-9,
    `got ${phone}`);
  check('a 540 × 800 viewport is HEIGHT-limited (800/844), not width',
    Math.abs(wide - 800 / 844) < 1e-9, `got ${wide}`);
  check('…and that is smaller than the width rule would give (the tablet bug: 1732 dp tall)',
    wide < 540 / 390, `width rule gives ${540 / 390}`);
  check('a 320 × 568 small phone is height-limited too', Math.abs(small - 568 / 844) < 1e-9,
    `got ${small}`);

  // ── every band fits the window at every size ────────────────────────────────
  const VIEWPORTS = [['360 × 800', 360, phone], ['540 × 800', 540, wide], ['320 × 568', 320, small]] as const;
  const bands = Object.entries(HOME_BANDS);
  for (const [label, windowWidth, scale] of VIEWPORTS) {
    const spilled = bands.filter(([, band]) => !bandFits(band, scale, windowWidth)).map(([name]) => name);
    check(`no band spills off a ${label} viewport (${bands.length} bands)`, spilled.length === 0,
      `${spilled.join(', ')}`);
  }

  // ⚠️ POSITIVE CONTROL — the detector must FIRE on the defect that actually shipped.
  check('…and the fit rule FAILS at scale 1 on a 360 dp screen (the clipped-art defect)',
    !bandFits(HOME_BANDS.shrineBase, 1, 360),
    'bandFits says the unscaled base fits a 360 dp screen — it does not (16 + 358 = 374)');

  // ── bandRect is the ONE conversion, and it is absolute ─────────────────────
  const rect = bandRect(HOME_BANDS.cta, 0.5);
  check('bandRect scales x/y/w/h from the band', rect.left === 10 && rect.top === 338
    && rect.width === 175 && rect.height === 33,
    JSON.stringify(rect));
  check('…and it is absolutely positioned (a flow child would re-order the shrine)',
    rect.position === 'absolute');
  check('…and at scale 1 it is the board\'s own numbers (no silent drift)',
    bandRect(HOME_BANDS.cta, 1).top === 676 && bandRect(HOME_BANDS.cta, 1).left === 20);

  // ── ⚠️ THE EDGE-TO-EDGE RULING (owner, 2026-10-31) ────────────────────────
  // The shrine was contain-fitted into the WINDOW RN reports (345 × 745 on a 360 × 800 device),
  // which letterboxes it on all four sides. It is now fitted to the SCREEN and anchored at its
  // top-left, so the width rule is exact and there is no side gap when width-limited.
  const screenScale = homeFitScale(360, 800);
  check('on a 360 × 800 screen the canvas fills the width EXACTLY (no side letterbox)',
    Math.abs(390 * screenScale - 360) < 1e-9, `fills ${(390 * screenScale).toFixed(2)} of 360`);
  // ⚠️ POSITIVE CONTROL — the defect that actually shipped: fitting the WINDOW inset leaves gaps.
  const windowScale = homeFitScale(345, 745);
  const windowFill = 390 * windowScale;
  check('…and fitting the WINDOW instead leaves a visible side gap (the defect that shipped)',
    windowFill < 360 - 10, `window-fit fills ${windowFill.toFixed(1)} of 360 — ${((360 - windowFill) / 2).toFixed(1)} dp lost per side`);

  // ⚠️ The strip under the bar is a SECOND COLOUR, so the bar must reach the physical edge.
  check('the tab bar bleeds to the screen bottom (800 − 844×s)',
    Math.abs(shrineBleedDp(800, screenScale) - (800 - 844 * screenScale)) < 1e-9,
    `${shrineBleedDp(800, screenScale).toFixed(2)} dp`);
  check('…and the bleed is POSITIVE on a screen taller than the board',
    shrineBleedDp(800, screenScale) > 15, `${shrineBleedDp(800, screenScale).toFixed(2)} dp`);
  check('…and ZERO when the board already reaches the bottom (no phantom strip)',
    shrineBleedDp(844, 1) === 0);

  // ── the canvas keeps the board's aspect ratio ──────────────────────────────
  check('the canvas ratio is the board\'s 844 : 390 (so nothing can squash it)',
    Math.abs(844 / 390 - 2.1641) < 0.001);
}

/**
 * §25 · The shrine's bands stack in the right ORDER (SCRUM-163).
 *
 * ── ⚠️ WHY §18 WAS NOT ENOUGH ────────────────────────────────────────────────
 * §18 asserts every band **fits the canvas** and that `bandRect` converts correctly. ⚠️ Neither can
 * see the failure this section exists for: **a band dragged into the wrong place still fits.**
 * Move the CTA up into the header band and §18 stays green — the button is inside the canvas, its
 * numbers are the board's own, and the composition is wrong.
 *
 * ⚠️ So these assertions are about **PAIRS**, not bands: `a` is above `b`, or the two regions do
 * not overlap. That is the class this project has already shipped four times (the tabs at board
 * `top: 774` inside a band already at 764; the shrine base 14 dp off the side), and every one of
 * them was found by an eye rather than by a gate.
 *
 * ⚠️ **`bandsOverlap` is deliberately NOT applied inside the altar.** `halo` (160→580) and
 * `offerings` (434→604) overlap because the offerings are painted IN FRONT of the halo. A gate that
 * demanded no overlap there would fight the design; it is used between REGIONS instead.
 */
function shrineGeometryChecks(): void {
  section("25 · The shrine's bands stack in the right order — and the altar shows THREE, paging by one (SCRUM-163 · 231)");

  // ── ⚠️ THE READER CONTROL, FIRST ───────────────────────────────────────────
  // ⚠️ A renamed or dropped band reads as `undefined`, and `undefined <= undefined` is FALSE — so
  // every assertion below would go red for the WRONG reason, and a reader would "fix" the gate by
  // loosening it. Assert the names exist BEFORE asserting anything about their values.
  const REQUIRED_BANDS = [
    'headerMark', 'settings', 'tribute', 'streak', 'caption', 'hintCta', 'halo', 'addSlot',
    'templeChip', 'offerings', 'shrineBase', 'cta', 'tabbar',
    'sheetPanel', 'sheetPreview',
  ] as const;
  const missingBands = REQUIRED_BANDS.filter((name) => !(name in HOME_BANDS));
  check(
    `the gate found the REAL constants (${REQUIRED_BANDS.length} bands by name)`,
    missingBands.length === 0,
    `missing: ${missingBands.join(', ')}`,
  );
  // ⚠️ …and the control is not a tautology: a name that is NOT there must report absent.
  check('…and that control is not a tautology (a wrong name reads absent)',
    !('ctaButton' in HOME_BANDS));

  // ── the five regions stack DOWNWARD, in the render order ───────────────────
  check('the five regions stack downward, in HOME_REGION_ORDER',
    regionsStackDown(HOME_REGION_ORDER),
    HOME_REGION_ORDER.map((r) => `${r}@${HOME_REGION_TOPS[r]}`).join(' → '));

  // ⚠️ THE TICKET'S NAMED RELATIONSHIPS, each its own assertion so a failure names the PAIR.
  check('the CTA band is BELOW the header band',
    bandAbove(HOME_BANDS.settings, HOME_BANDS.cta),
    `settings ends ${HOME_BANDS.settings.y + HOME_BANDS.settings.h}, cta starts ${HOME_BANDS.cta.y}`);
  check('⚠️ the totals band does NOT overlap the CTA',
    !bandsOverlap(HOME_BANDS.tribute, HOME_BANDS.cta)
      && !bandsOverlap(HOME_BANDS.streak, HOME_BANDS.cta));
  check('the footer sits BELOW the CTA',
    bandAbove(HOME_BANDS.cta, HOME_BANDS.tabbar),
    `cta ends ${HOME_BANDS.cta.y + HOME_BANDS.cta.h}, tabbar starts ${HOME_BANDS.tabbar.y}`);

  // ── and the seams between the regions ─────────────────────────────────────
  check('the header sits above the totals',
    bandAbove(HOME_BANDS.settings, HOME_BANDS.tribute));
  check('the totals sit above the altar (whose topmost band is the caption)',
    bandAbove(HOME_BANDS.streak, HOME_BANDS.caption));
  check("the altar's LAST band sits above the CTA (the art does not run under the button)",
    bandAbove(HOME_BANDS.shrineBase, HOME_BANDS.cta),
    `shrineBase ends ${HOME_BANDS.shrineBase.y + HOME_BANDS.shrineBase.h}, cta starts ${HOME_BANDS.cta.y}`);

  // ── every altar band lives INSIDE the altar region ────────────────────────
  const altarTop = HOME_BANDS.caption.y;
  const altarBottom = HOME_BANDS.shrineBase.y + HOME_BANDS.shrineBase.h;
  const ALTAR_BANDS = ['caption', 'hintCta', 'halo', 'templeChip', 'addSlot', 'offerings', 'shrineBase'] as const;
  const strayed = ALTAR_BANDS.filter((name) => {
    const band = HOME_BANDS[name];
    return band.y < altarTop || band.y + band.h > altarBottom;
  });
  check(`every altar band is inside the altar region (${altarTop}→${altarBottom})`,
    strayed.length === 0, `strayed: ${strayed.join(', ')}`);

  // ── ⚠️ THE ALTAR SHOWS THREE AND PAGES BY ONE — there is no page size of four ──
  // ⚠️ These three checks used to guard `ALTAR_DISPLAY_SLOTS === 4` — **a constant NO SCREEN IMPORTED**. The stage draws
  // three (`carouselStage`) and a swipe moves ONE tablet (`pageStep`), so the checks asserted a number nothing rendered while
  // the real behaviour went unasserted here. They now read the functions the screen actually calls.
  // (owner, 2026-11-09: *"i believe its already correct at 3"* — the 4 came from a board's NAME, not a request.)
  const stageThree = carouselStage(HOME_BANDS.addSlot, 1, 3);
  check('the altar stage is THREE tablets — centre + left + right (`EN · 1b`), not a page of four',
    [stageThree.centre, stageThree.left, stageThree.right].filter((b) => b !== null).length === 3);
  check('…and a page moves ONE tablet, not a page of four',
    pageStep(0, 10, 1) === 1 && pageStep(9, 10, 1) === 9);
  check('⚠️ …and the cap of 10 is REACHABLE by paging — the carousel pages to the tenth, it never refuses it',
    pageStep(8, ANCESTOR_CAP, 1) === ANCESTOR_CAP - 1 && pageStep(0, ANCESTOR_CAP, -1) === 0);

  // ── ⚠️ THE ARROWS ARE GONE (owner, 2026-11-09) — the carousel is a SWIPE ──
  // ⚠️ These four checks used to assert that `carouselPrev`/`carouselNext` flanked the tablet slot. They are replaced by
  // the swipe's own guarantees (a real, three-slot-wide surface — see the carousel section), because a band that no longer
  // exists cannot be flanking anything, and keeping the assertions would have been keeping the bands alive by accident.
  check('⚠️ …and the arrow bands are GONE — the carousel is a swipe, not two buttons',
    !('carouselPrev' in HOME_BANDS) && !('carouselNext' in HOME_BANDS));

  // ── ⚠️ POSITIVE CONTROLS — the predicates must FIRE on the defect they exist for ──
  // ⚠️ THIS IS THE SHIPPED CLASS, REPRODUCED: the CTA dragged up into the header band.
  // ⚠️ §18 stays GREEN under this corruption — the button still fits the canvas — which is the
  // entire reason §25 exists. The third control asserts exactly that, so the gap cannot be
  // forgotten if someone later folds §25 back into §18.
  const CORRUPT_TOPS = { ...HOME_REGION_TOPS, cta: HOME_BANDS.headerMark.y };
  check('⚠️ guard: the CTA moved into the header band makes the ORDER check FAIL',
    !regionsStackDown(HOME_REGION_ORDER, CORRUPT_TOPS),
    'regionsStackDown passed on a shrine whose CTA is at the top — the gate is blind');
  check('⚠️ guard: …and `bandAbove` FAILS for the same corruption',
    !bandAbove({ ...HOME_BANDS.cta, y: HOME_BANDS.headerMark.y }, HOME_BANDS.tribute));
  check('⚠️ guard: …and the FIT check does NOT — which is why §18 could not catch it',
    bandFits({ ...HOME_BANDS.cta, y: HOME_BANDS.headerMark.y }, 1, REFERENCE_WIDTH));
  check('⚠️ guard: `bandsOverlap` reports the totals against a CTA moved onto them',
    bandsOverlap(HOME_BANDS.tribute, { ...HOME_BANDS.cta, y: HOME_BANDS.tribute.y }));
  check('⚠️ guard: …and it reports NO overlap for the real pair (not a always-true)',
    !bandsOverlap(HOME_BANDS.tribute, HOME_BANDS.cta));
}

/**
 * §26 · The language switcher (SCRUM-151 · SCRUM-34).
 *
 * ⚠️ **Measured 2026-11-01: `setLocale` was called from no screen and no component**, so the app was
 * permanently English while every string was translated and §15/§16 held both tables. ⚠️ A reviewer
 * could not reach 中文. These assertions hold the rules that fix it — the RULES, because the control
 * itself is a device fact and the ORDER of precedence is a fact about data.
 */
function localeChecks(): void {
  section('26 · The language switcher — untrusted input, the device only as a guess (SCRUM-151)');

  // ⚠️ READER CONTROL FIRST: a renamed key or a missing label reads `undefined`, and every
  // assertion below would then pass or fail for the wrong reason.
  check('every locale has a label (an option with no label is invisible)',
    LOCALES.every((l) => typeof LOCALE_LABELS[l] === 'string' && LOCALE_LABELS[l].length > 0),
    JSON.stringify(LOCALE_LABELS));
  check('⚠️ the labels are ENDONYMS — 中文 is not hidden behind an English word',
    LOCALE_LABELS.zh === '中文' && LOCALE_LABELS.en === 'EN');
  check('the storage key is namespaced', LOCALE_KEY.startsWith('josspaperar.'), LOCALE_KEY);

  // ── normaliseLocale — a stored value is UNTRUSTED ─────────────────────────
  check('a valid tag passes through', normaliseLocale('zh') === 'zh');
  check('…case-insensitively, and trimmed', normaliseLocale('ZH') === 'zh' && normaliseLocale('  en  ') === 'en');
  check('⚠️ a full device tag falls back to its LANGUAGE (zh-Hans-SG → zh)',
    normaliseLocale('zh-Hans-SG') === 'zh', normaliseLocale('zh-Hans-SG'));
  check('⚠️ an unknown tag does NOT pass through — it becomes the default',
    normaliseLocale('fr') === 'en' && normaliseLocale('klingon') === 'en');
  check('…and so do null / undefined / empty / whitespace',
    normaliseLocale(null) === 'en' && normaliseLocale(undefined) === 'en'
      && normaliseLocale('') === 'en' && normaliseLocale('   ') === 'en');
  // ⚠️ POSITIVE CONTROL — the guard must FIRE, not merely return the default by luck.
  check('⚠️ guard: `isLocale` rejects exactly what `normaliseLocale` had to correct',
    !isLocale('fr') && !isLocale('zh-Hans-SG') && isLocale('zh') && isLocale('en'));

  // ── resolveInitialLocale — the ORDER is the rule ──────────────────────────
  check('a stored choice WINS over the device', resolveInitialLocale('en', ['zh-Hans-SG']) === 'en');
  check('⚠️ …even when it disagrees — an English speaker on a Chinese phone asked for English',
    resolveInitialLocale('en', ['zh']) === 'en');
  check('no stored value → the DEVICE decides', resolveInitialLocale(null, ['zh-Hans-SG']) === 'zh');
  check('…and an EMPTY stored value counts as no choice', resolveInitialLocale('', ['zh']) === 'zh');
  check('…and a whitespace one does too', resolveInitialLocale('   ', ['zh']) === 'zh');
  check('a device with no opinion → the default', resolveInitialLocale(null, []) === 'en');
  check('…and an unrecognised device tag does too', resolveInitialLocale(null, ['fr-CA']) === 'en');

  // ⚠️ THE LOCAL TAG WALK MUST AGREE WITH i18n's — a second opinion is a drift waiting to happen.
  const TAGS: readonly (readonly string[])[] = [['zh-Hans-SG'], ['en-SG'], ['fr-CA'], [], ['zh'], ['en-GB']];
  const disagreed = TAGS.filter((tags) => detectLocaleFromTags(tags) !== detectLocale(tags));
  check('⚠️ the local tag walk agrees with `i18n.detectLocale` on every sample',
    disagreed.length === 0, JSON.stringify(disagreed));

  // ── the switcher's geometry — the board's `set · lang pill` ───────────────
  check('the pill is the board\'s 118×32, r16',
    LOCALE_PILL.w === 118 && LOCALE_PILL.h === 32 && LOCALE_PILL.radius === 16);
  check('⚠️ the active segment is INSET, so it sits INSIDE the track rather than on it',
    LOCALE_PILL.inset > 0 && LOCALE_PILL.inset < LOCALE_PILL.h / 2);

  // ── the Settings rows: wired, or visibly disabled — never a dead link ─────
  check('no Settings row links to a route that does not exist',
    PROFILE_ROWS.filter((r) => r.route !== null).every((r) => PROFILE_ROUTES.includes(r.route as string)),
    PROFILE_ROWS.map((r) => `${r.id}→${r.route}`).join(' '));
  // ⚠️ POSITIVE CONTROL — and it must be a route that really is NOT on the list. ⚠️ This used to be
  // `/collection`, back when Collection was unbuilt; SCRUM-151 wired it, so the control had to move
  // to a path nothing serves. A control pointing at a route that HAS landed is no control at all.
  check('⚠️ …and a route NOT on the list would fail that check (not a tautology)',
    !PROFILE_ROUTES.includes('/not-a-route'));
  check('…and `rowIsLive` is the ONE place "is it wired" is decided',
    rowIsLive('/settings') && !rowIsLive(null));

  // ⚠️ The ROUTE ITSELF — the tab bar and this assertion read the SAME string, so a typo in one
  // cannot become a dead link that only a device would find.
  check("the tab bar's Profile tab points at the screen that exists",
    PROFILE_ROUTES.includes(PROFILE_ROUTE) && PROFILE_ROUTE === '/profile');

  // ── the History helpers (SCRUM-151) ───────────────────────────────────────
  // ⚠️ "1 days" is not copy. The board draws only the 12-day case, so the singular is ours.
  check('⚠️ a ONE-day streak gets its own key (never "1 days")',
    streakDayKey(1) === 'hist.weekStreakOne');
  check('…and 0 · 2 · 12 take the plural',
    [0, 2, 12].every((d) => streakDayKey(d) === 'hist.weekStreak'));
  check('every streak key exists in BOTH locales',
    ['hist.weekStreak', 'hist.weekStreakOne'].every(keyInBothLocales));

  // ⚠️ The date line is HAND-formatted (Hermes' ICU is partial), so both shapes are assertable.
  const burnAt = new Date('2026-11-01T20:42:00');
  const nowAt = new Date('2026-11-01T21:00:00');
  check('a burn TODAY reads "Today · …"',
    burnedAtLabel(burnAt.toISOString(), nowAt, 'en').startsWith('Today · '),
    burnedAtLabel(burnAt.toISOString(), nowAt, 'en'));
  check('…and in 中文 it reads 今天',
    burnedAtLabel(burnAt.toISOString(), nowAt, 'zh').startsWith('今天 · '));
  check('⚠️ EN is 12-hour and 中文 is 24-hour (the board draws 8:42 PM; 中文 reads 20:42)',
    burnedAtLabel(burnAt.toISOString(), nowAt, 'en').includes('8:42 PM')
      && burnedAtLabel(burnAt.toISOString(), nowAt, 'zh').includes('20:42'));
  check('yesterday is named, not dated',
    burnedAtLabel(new Date('2026-10-31T09:03:00').toISOString(), nowAt, 'en').startsWith('Yesterday · '));
  check('⚠️ an unparseable timestamp returns EMPTY — never "Invalid Date" on a plaque',
    burnedAtLabel('not-a-date', nowAt, 'en') === '');

  // ⚠️ The thumb glyph is DERIVED, because the catalogue carries none.
  check("the thumb glyph is the name's first character",
    offeringGlyph('Gold Bar') === 'G' && offeringGlyph('金条') === '金');
  check('⚠️ …and it does not split a surrogate pair',
    Array.from(offeringGlyph('𠀀x')).length === 1, JSON.stringify(offeringGlyph('𠀀x')));
  check('an empty name yields an empty glyph (no crash on a blank plaque)',
    offeringGlyph('   ') === '');

  // ── the screen HUD (Profile · Settings · History) ─────────────────────────
  /**
   * ⚠️⚠️ **THE RING MUST NOT TOUCH THE TITLE.** The board puts a 42 circle at x18 with a 2.5 stroke
   * and starts `hud · screen title` at x60 — so the ring ends exactly where the text begins, and on
   * glass it reads as covering the `S`. Measured 2026-11-01, filed for the board.
   */
  const circleLeft = HUD.touch.x + (HUD.touch.size - HUD.back.size) / 2;
  const circleRight = circleLeft + HUD.back.size;
  check('⚠️ the back circle does NOT touch the title (the on-glass defect)',
    HUD.title.x > circleRight,
    `circle ends at ${circleRight}, title starts at ${HUD.title.x}`);
  /**
   * ⚠️⚠️ **THE BOARD'S OWN NUMBERS ARE PINNED TOO** — the §22 rule: when the board is wrong, assert
   * BOTH numbers, so neither "copy the board" nor "nudge it back" can pass silently.
   * `btn · back (ink)` is at x18 and 42 wide, so its ring ends at **60** — exactly where
   * `hud · screen title` begins. That is the defect, stated as arithmetic.
   */
  const BOARD_RING_RIGHT = 18 + 42;
  check('⚠️ …and the BOARD\'s own numbers WOULD touch (this is why the build deviates)',
    BOARD_RING_RIGHT >= 60,
    `board ring ends ${BOARD_RING_RIGHT}, board title starts 60`);
  // ⚠️ POSITIVE CONTROL — the detector must FIRE when the title is moved back onto the ring.
  check('⚠️ guard: moving the title onto the ring makes the check FAIL',
    !(53 > circleRight), `title at 53 vs ring at ${circleRight}`);
  check('⚠️ …and the TOUCH target is still ≥ 44 — the CIRCLE shrank, not the target',
    HUD.touch.size >= 44, `${HUD.touch.size}`);
  check('⚠️ …and the visible circle is SMALLER than the board\'s 42 (a filed deviation)',
    HUD.back.size < 42, `${HUD.back.size}`);
  check('…and it is drawn INSIDE the touch target, not beside it',
    HUD.touch.size > HUD.back.size && circleLeft >= HUD.touch.x);
  check('…and the title clears the touch target too (not just the circle)',
    HUD.title.x >= HUD.touch.x + HUD.touch.size);

  /**
   * ── ⚠️⚠️ THE HUD'S Z-ORDER, ASSERTED IN EVERY SCREEN THAT USES IT ─────────
   * **A `ScreenHud` declared BEFORE the `ScrollView` DRAWS AND NEVER RECEIVES A TAP.** The scroll
   * view fills the viewport and is painted last; the HUD's own background is transparent, so it stays
   * VISIBLE through it — which is exactly why the defect reads as *"the back button is not wired"*
   * rather than as a layout problem. Measured on `HN…5386`, 2026-11-01.
   *
   * ⚠️ **No pure assertion can see this** — it is a fact about the SOURCE ORDER of two siblings — so
   * this reads the files, the same way `check:copy` does. ⚠️ And it is worth a gate precisely because
   * the failure is invisible: the button looks perfect.
   */
  const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const HUD_SCREENS = [
    'src/app/league.tsx',
    'src/app/settings.tsx',
    'src/app/history.tsx',
    'src/app/profile.tsx',
    // ⚠️ Capture has NO ScrollView (it is a full-bleed camera) — only the "is it there" half applies.
    'src/app/capture.tsx',
  ];
  const hudBeforeScroll: string[] = [];
  const hudMissing: string[] = [];
  for (const rel of HUD_SCREENS) {
    const file = join(PROJECT_ROOT, rel);
    if (!existsSync(file)) {
      hudMissing.push(rel);
      continue;
    }
    const source = readFileSync(file, 'utf8');
    const hudAt = source.indexOf('<ScreenHud');
    if (hudAt < 0) {
      hudMissing.push(rel);
      continue;
    }
    /**
     * ⚠️ Only meaningful when the screen HAS a scroll view. A full-bleed screen (Capture) has no
     * sibling to be painted over, so the order question does not arise — and asserting it there would
     * be a check that cannot fail.
     */
    const scrollEndsAt = source.lastIndexOf('</ScrollView>');
    if (scrollEndsAt >= 0 && hudAt < scrollEndsAt) hudBeforeScroll.push(rel);
  }
  check(`⚠️ every screen renders <ScreenHud /> AFTER its </ScrollView> (${HUD_SCREENS.length} screens)`,
    hudBeforeScroll.length === 0,
    `rendered before the scroll view: ${hudBeforeScroll.join(', ')}`);
  check('…and every screen in that list still renders a <ScreenHud /> (so the gate is not vacuous)',
    hudMissing.length === 0, `no HUD: ${hudMissing.join(', ')}`);
  // ⚠️ POSITIVE CONTROL — the detector must FIRE on the source order that shipped the defect.
  check('⚠️ guard: a HUD declared before the scroll view WOULD fail that check',
    '<ScreenHud x />\n<ScrollView></ScrollView>'.indexOf('<ScreenHud')
      < '<ScreenHud x />\n<ScrollView></ScrollView>'.lastIndexOf('</ScrollView>'));

  /**
   * ⚠️⚠️ **THE HUD OWNS AN OPAQUE BAND — the header must HIDE what scrolls under it.**
   *
   * Owner on glass, 2026-11-09: *"when i scroll up the Title bar is not opaque so the Store title overlaps with
   * the content."* ⚠️ **It was never a Store bug.** The HUD has to paint ABOVE the scroll view (see the order
   * rule above — that is what makes it tappable), and it had no ground of its own, so on **every** screen that
   * scrolls the cards ran straight through the title and the back button.
   *
   * ⚠️ **So the rule is DERIVED from each screen's ROOT style, not from a list**: if the screen's own ground is
   * `surface.paper`, it must pass `band`. A hand-maintained list is exactly what let the HUD order drift across
   * five screens; this one covers the next screen automatically. ⚠️ It reads the ROOT (`screen:`/`root:`) and
   * not any `surface.paper` in the file — `capture.tsx` has a paper `gate` panel inside a camera screen, and
   * demanding a band there would paint a cream strip across the viewfinder.
   * ⚠️ `preparing.tsx` is excluded by the same rule and deliberately: it is `surface.camera` with a LIGHT hud,
   * which is why the band is opt-in and not derived from `tone`.
   */
  const hudTagOf = (src: string): string => /<ScreenHud\b[^>]*>/.exec(src)?.[0] ?? '';
  /** ⚠️ Re-derived here, not shared: `PROJECT_ROOT` is scoped to this function, and so is this. */
  const APP_DIR = join(PROJECT_ROOT, 'src', 'app');
  /**
   * ⚠️⚠️ **BRACE-BALANCED ON PURPOSE — the first version of this regex only matched MULTI-LINE style objects,
   * and every paper ground here is written `screen: { flex: 1, backgroundColor: surface.paper },` on ONE line.**
   * ⚠️ So it found no paper screens at all and the check below passed **vacuously** — the exact class this file
   * keeps warning about. The positive control caught it; the `=== 7` denominator below is what keeps it caught.
   */
  const rootIsPaper = (src: string): boolean => {
    const at = /(?:^|\n)\s*(?:screen|root): \{/.exec(src);
    if (at === null) return false;
    const start = at.index + at[0].length;
    let depth = 1;
    let i = start;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth += 1;
      else if (src[i] === '}') depth -= 1;
      i += 1;
    }
    return src.slice(start, i).includes('backgroundColor: surface.paper');
  };
  const hudScreenFiles = readdirSync(APP_DIR)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => ({ rel: `src/app/${f}`, src: readFileSync(join(APP_DIR, f), 'utf8') }))
    .filter((s) => s.src.includes('<ScreenHud'));
  const paperHudScreens = hudScreenFiles.filter((s) => rootIsPaper(s.src));
  const bandMissing = paperHudScreens.filter((s) => !/\bband\b/.test(hudTagOf(s.src)));
  /**
   * ⚠️ **THE `=== 7` IS THE POINT.** A detector that silently stops recognising paper grounds would make
   * "no screen is missing a band" true for ever — so the count is asserted alongside the emptiness.
   */
  check(`⚠️⚠️ every paper-ground screen gives the HUD an opaque band (${paperHudScreens.length}/7 of ${hudScreenFiles.length} HUD screens)`,
    paperHudScreens.length === 7 && bandMissing.length === 0,
    `no band: ${bandMissing.map((s) => s.rel).join(', ') || 'none'}`);
  // ⚠️ POSITIVE CONTROL — the SOURCE THAT SHIPPED must fail the predicate, or it cannot catch a regression.
  check('⚠️ guard: a paper screen WITHOUT `band` WOULD fail that rule',
    rootIsPaper('const styles = {\n  screen: { flex: 1, backgroundColor: surface.paper },\n};')
      && !/\bband\b/.test(hudTagOf('<ScreenHud titleKey="x" backTestID="b" />')));
  check('⚠️ …and the camera screen is still correctly EXEMPT — its root is not paper',
    !rootIsPaper(readFileSync(join(APP_DIR, 'capture.tsx'), 'utf8')));

  const HUD_SRC = readFileSync(join(PROJECT_ROOT, 'src', 'components', 'screen-hud.tsx'), 'utf8');
  check('⚠️⚠️ the band is CONDITIONAL — a camera screen must not get a paper strip across the viewfinder',
    /band \? \(/.test(HUD_SRC) && HUD_SRC.includes('testID="hud-band"'));
  check('⚠️ …and it is declared BEFORE the back circle, so it paints UNDER it rather than over it',
    HUD_SRC.indexOf('hud-band') < HUD_SRC.indexOf('accessibilityLabel'));
  check('⚠️ …and it is exactly the strip the screens reserve, so it never clips the first line at rest',
    HUD_BAND_HEIGHT === HUD.touch.y + HUD.touch.size + 15
      && hudScreenFiles.filter((s) => rootIsPaper(s.src))
        .every((s) => s.src.includes('paddingTop: HUD.touch.y + HUD.touch.size + 15')),
    `${HUD_BAND_HEIGHT}px`);

  /**
   * ⚠️ **THE TWO TONES ARE NOT INTERCHANGEABLE.** A light HUD on the camera is an ink ring on a dark
   * frame — invisible. `EN · 2 Capture` and `EN · 4 Burn` draw `hud · back circle` (dark); everything
   * on paper draws `btn · back (ink)` (light).
   */
  check('⚠️ the HUD has BOTH board tones, and they differ',
    HUD_TONES.light.fill !== HUD_TONES.dark.fill
      && HUD_TONES.light.stroke !== HUD_TONES.dark.stroke);
  check('⚠️ …and the DARK tone rings in the paper colour, which is what makes it read on a dark frame',
    HUD_TONES.dark.stroke === '#F5F0E8');
  // ⚠️ POSITIVE CONTROL — the "they differ" assertion is not a tautology.
  check('⚠️ guard: identical tones WOULD fail the differ check',
    !(HUD_TONES.light.fill === HUD_TONES.dark.fill));

  /**
   * ── ⚠️ THE PIPELINE'S WAY OUT — ONLY ON FAILURE (owner's ruling, 2026-11-01) ──
   * > *"After the user lassos or trims the picture and sends it into the pipeline, do not have a back
   * > function unless it fails the pipeline."*
   *
   * ⚠️ While `working` or `parked` the offering is **already PAID FOR**, so a back button abandons it
   * silently. ⚠️ `spent` and `offline` are the two states where nothing more happens without the user.
   */
  check('⚠️ a FAILED pipeline offers a way out (spent · offline)',
    pipelineFailed('spent') && pipelineFailed('offline'));
  check('⚠️ …and one still IN FLIGHT does NOT (working · parked) — it holds a paid offering',
    !pipelineFailed('working') && !pipelineFailed('parked'));
  check('…and `done` does not either (it routes away and renders nothing)',
    !pipelineFailed('done'));
  check('⚠️ every preparing phase is classified (none is forgotten)',
    PREPARING_PHASES.every((phase) => typeof pipelineFailed(phase) === 'boolean'));
  // ⚠️ POSITIVE CONTROL — the predicate must not answer the same for every phase.
  check('⚠️ guard: the predicate is not a constant',
    PREPARING_PHASES.some((phase) => pipelineFailed(phase))
      && PREPARING_PHASES.some((phase) => !pipelineFailed(phase)));

  /**
   * ⚠️ **AND THE SCREENS, because the ruling is about WHERE the button is.** ⚠️ `EN · 4 Burn` DRAWS a
   * back circle and the owner ruled it must not have one — so this is a deliberate board deviation,
   * and a source scan is the only thing that can hold a rule about absence.
   */
  const burnSource = readFileSync(join(PROJECT_ROOT, 'src/app/burn.tsx'), 'utf8');
  check("⚠️ the BURN screen has NO back button (the owner's ruling; the board draws one)",
    !burnSource.includes('<ScreenHud'));
  // ⚠️ …and Transform's IS conditional — an unconditional one would trap a paid offering.
  const preparingSource = readFileSync(join(PROJECT_ROOT, 'src/app/preparing.tsx'), 'utf8');
  check('⚠️ the TRANSFORM screen renders its HUD ONLY behind `pipelineFailed`',
    preparingSource.includes('<ScreenHud') && preparingSource.includes('pipelineFailed('));
  // ⚠️ POSITIVE CONTROL — the absence check must FIRE where a HUD IS present.
  check('⚠️ guard: the same absence check FINDS the HUD on a screen that has one',
    readFileSync(join(PROJECT_ROOT, 'src/app/settings.tsx'), 'utf8').includes('<ScreenHud'));

  /**
   * ── ⚠️ THE NAV BAR'S ONE RULE — GLOBAL, NOT SHRINE-SPECIFIC (owner's ruling, 2026-11-01) ──
   * > *"Tapping the tab you are already on should not re-render the page. This is common sense how
   * > the nav bar should work for all pages."*
   *
   * ⚠️ Asserted against **`NAV_TABS` — the real destinations** — so a fifth tab extends the gate
   * instead of escaping it, and against a **cross-product** of paths so "League on League" is covered
   * by the same expression as "Shrine on Shrine".
   */
  const routedTabs = NAV_TABS.filter((tab) => tab.route !== null);
  const routedList = routedTabs.map((tab) => `${tab.key}@${tab.route}`).join(' ');

  check('⚠️ EVERY tab that has a screen is a no-op on its OWN path',
    routedTabs.every((tab) => tabPressIsNoop(tab.route, tab.route as string)),
    routedList);
  check('⚠️ …and no tab is a no-op on a DIFFERENT tab\'s path (not a blanket no-op)',
    routedTabs.every((tab) => routedTabs
      .filter((other) => other.key !== tab.key)
      .every((other) => !tabPressIsNoop(tab.route, other.route as string))),
    routedList);
  check('⚠️ a tab with NO screen is a no-op from anywhere (Store)',
    NAV_TABS.filter((tab) => tab.route === null).every((tab) => tabPressIsNoop(null, '/league')));
  check('…and a trailing slash or a query is the SAME screen, not a new one',
    tabPressIsNoop('/league', '/league/') && tabPressIsNoop('/league', '/league?ref=1')
      && isSamePath('/', ''));
  // ⚠️ POSITIVE CONTROL — the rule must not answer `true` for everything.
  check('⚠️ guard: the rule is not a constant',
    tabPressIsNoop('/', '/') && !tabPressIsNoop('/league', '/'));

  check('the active tab is DERIVED from the path — every routed tab names itself',
    routedTabs.every((tab) => activeTabKey(tab.route as string) === tab.key), routedList);
  // ⚠️ POSITIVE CONTROL, and it had to be rewritten when SCRUM-150 landed: this used to read
  // *"Store is never active"*, which stopped being true the moment the storefront existed. ⚠️ A
  // control that outlives the fact it controls is worse than none, so it now uses a SYNTHETIC
  // un-routed tab — which is what `route: null` means, whatever the real tabs happen to be.
  check('⚠️ …and a tab with NO screen is never the active one',
    activeTabKey('/store', [{ key: 'ghost', icon: '', labelKey: '', route: null, screen: null }]) === null
      && activeTabKey('/store') === 'store');
  check('…and a path that is NOT a tab highlights NOTHING, rather than defaulting to the shrine',
    activeTabKey('/settings') === null && activeTabKey('/history') === null);
  // ⚠️ POSITIVE CONTROL — `activeTabKey` must not answer `null` for everything.
  check('⚠️ guard: `activeTabKey` DOES return a key for a real tab',
    routedTabs.some((tab) => activeTabKey(tab.route as string) !== null));

  /**
   * ⚠️ **AND THE BAR MUST DERIVE IT, because a prop is an answer the CALLER gives.** It was
   * `<TabBar active="shrine" …>` — correct on the one screen that rendered it, and wrong the moment
   * the bar appeared anywhere else, which is precisely how a "global" rule stays shrine-specific.
   */
  const tabBarSource = readFileSync(join(PROJECT_ROOT, 'src/components/home/tab-bar.tsx'), 'utf8');
  check('⚠️ the bar reads the CURRENT PATH and takes NO `active` prop',
    tabBarSource.includes('usePathname()')
      && tabBarSource.includes('export function TabBar({ scale }')
      && !tabBarSource.includes('active: string'));
  check('⚠️ …and its press goes through the shared rule, not a local comparison',
    tabBarSource.includes('tabPressIsNoop(') && !tabBarSource.includes('if (isActive ||'));
  check('the week card is the board\'s 350×64 r14',
    HISTORY_SPEC.week.w === 350 && HISTORY_SPEC.week.h === 64 && HISTORY_SPEC.week.radius === 14);
  check('the entry row is 350×88 r12, with a 60 thumb',
    HISTORY_SPEC.row.w === 350 && HISTORY_SPEC.row.h === 88
      && HISTORY_SPEC.row.radius === 12 && HISTORY_SPEC.row.thumb === 60);
  check('the thumb sits INSIDE the row (dx + width < the row width)',
    HISTORY_SPEC.row.thumbDx + HISTORY_SPEC.row.thumb < HISTORY_SPEC.row.w);

  // ── the copy the switcher needs exists in BOTH locales ───────────────────
  const SETTINGS_KEYS = [
    'settings.title', 'settings.general', 'settings.privacy', 'settings.language', 'settings.notBuilt',
    'settings.deleteAll', 'settings.deleteTitle', 'settings.deleteBody', 'settings.deleteConfirm',
    'settings.deleting', 'settings.deleteFailed', 'settings.retentionSub',
    // ⚠️ SCRUM-215 — the sign-out row's own copy. ⚠️ It is in this list because the row is now LIVE: a
    // missing 中文 string here would render the English key on a Chinese device.
    'settings.signOut', 'settings.signOutSub', 'settings.signOutTitle', 'settings.signOutBody',
    'settings.signOutConfirm', 'settings.signingOut', 'settings.signOutFailed',
    // ⚠️ The analytics row's consent disclosure, asserted in §38.
    'settings.analytics', 'settings.analyticsSub',
  ];
  const missingCopy = SETTINGS_KEYS.filter((k) => !keyInBothLocales(k));
  check(`every Settings string exists in BOTH locales (${SETTINGS_KEYS.length})`,
    missingCopy.length === 0, missingCopy.join(', '));
}

/**
 * 19 · The altar's offerings sit on their trays (SCRUM-162).
 *
 * ⚠️ WHY THIS EXISTS, in the owner's words: *"the placement of the decorations on the
 * altar is misaligned."* The four offering dots had kept the **group-space** y (76 / 78)
 * while every path beside them had the inner group's `+68` folded in — so they floated
 * **68 units above their trays**.
 *
 * ⚠️NOTHING EXISTING COULD SEE IT. `tsc` cannot read SVG coordinates; a **bounds** check
 * passes because 76 and 144 are both legal inside a 170-tall viewBox; and a snapshot would
 * only have made the mistake look approved. ⚠️ **The only catchable form is the
 * RELATIONSHIP**: a dot rests on a tray. That is what this asserts.
 */
function offeringsPlacementChecks(): void {
  section('19 · The altar\'s offerings sit on their trays (SCRUM-162)');

  const detached = OFFERING_DOTS.filter((dot) => !dotSitsOnTray(dot));
  check(`every offering dot rests on a tray (${OFFERING_DOTS.length} dots · ${OFFERING_TRAYS.length} trays)`,
    detached.length === 0,
    `detached: ${detached.map((d) => `(${d.cx},${d.cy})`).join(', ')}`);

  // ⚠️ POSITIVE CONTROL — the detector must FIRE on the exact defect that shipped.
  check('…and the rule REJECTS a group-space dot, which is the bug that shipped',
    !dotSitsOnTray({ cx: 10, cy: 76 }),
    'dotSitsOnTray accepted cy 76 — the offset bug would pass this gate');

  // A dot must be inside the viewBox, dot and all.
  const outOfBox = OFFERING_DOTS.filter(
    (dot) =>
      dot.cx - OFFERING_DOT_RADIUS < 0 ||
      dot.cx + OFFERING_DOT_RADIUS > OFFERINGS_VIEWBOX.w ||
      dot.cy - OFFERING_DOT_RADIUS < 0 ||
      dot.cy + OFFERING_DOT_RADIUS > OFFERINGS_VIEWBOX.h,
  );
  check('…and every dot is whole inside the 330 × 170 viewBox', outOfBox.length === 0,
    outOfBox.map((d) => `(${d.cx},${d.cy})`).join(', '));

  const traysOut = OFFERING_TRAYS.filter(
    (t) => t.x < 0 || t.y < 0 || t.x + t.w > OFFERINGS_VIEWBOX.w || t.y + t.h > OFFERINGS_VIEWBOX.h,
  );
  check('…and every tray is inside it too', traysOut.length === 0, JSON.stringify(traysOut));

  // ⚠️ The pairs are drawn at slightly different heights on the board (144 / 146) — if a
  // future edit "tidies" them onto one line, say so rather than silently accepting it.
  const heights = new Set(OFFERING_DOTS.map((d) => d.cy));
  check('…and the board\'s deliberate 2-unit stagger is preserved (144 / 146, not one line)',
    heights.size === 2, `heights: ${[...heights].join(', ')}`);
}

/**
 * 20 · The shrine's panels never lie (SCRUM-161).
 *
 * ⚠️ THE RULE: **a failed read must never render as `0`.** "0 tribute points" is a claim
 * about the user's history; a failed read is a claim about the network. Showing the second
 * as the first is a lie the user cannot detect — the same class as `bookView` showing an
 * empty Book when the server had a problem.
 *
 * ⚠️ And a second, smaller one: the panels ink `brand.cinnabarDeep` as TEXT, which the
 * token role rule forbids (`brand.*` is decorative). That exception is taken because the
 * board does it — so the ratio is asserted here rather than trusted.
 */
function homePanelChecks(): void {
  section('20 · The shrine\'s panels — a failure is never a zero (SCRUM-161)');

  check('before the read, the state is `loading` — not `ready` with zeros',
    homePanels(null).kind === 'loading');

  const failed = homePanels({ ok: false, reason: 'network_error' });
  check('a failed read is `failed` and carries its reason',
    failed.kind === 'failed' && failed.reason === 'network_error');
  // ⚠️ POSITIVE CONTROL — the shape that would be a lie.
  check('…and it is NOT `ready` (a zero here would claim the user earned nothing)',
    failed.kind !== 'ready');

  const ready = homePanels({ ok: true, data: { tribute: 12480, streakDays: 12, streakPeriodEndMs: 1_000_000_000_000 } });
  check('a successful read formats the total the way the board inks it (12,480)',
    ready.kind === 'ready' && ready.tribute === '12,480', JSON.stringify(ready));
  check('…and keeps the streak as the server gave it', ready.kind === 'ready' && ready.streakDays === 12);

  check('a non-finite total is a broken payload, not a zero',
    homePanels({ ok: true, data: { tribute: Number.NaN, streakDays: 1, streakPeriodEndMs: null } }).kind === 'failed');
  check('…and so is a non-finite streak',
    homePanels({ ok: true, data: { tribute: 1, streakDays: Number.POSITIVE_INFINITY, streakPeriodEndMs: null } }).kind === 'failed');

  const negative = homePanels({ ok: true, data: { tribute: -5, streakDays: -2, streakPeriodEndMs: null } });
  check('a negative is clamped to 0 rather than printed with a minus',
    negative.kind === 'ready' && negative.tribute === '0' && negative.streakDays === 0);

  check('formatPoints groups thousands by hand (not toLocaleString)',
    formatPoints(0) === '0' && formatPoints(999) === '999'
      && formatPoints(1000) === '1,000' && formatPoints(1234567) === '1,234,567');
  check('…and truncates a fractional total', formatPoints(12.9) === '12');

  // ⚠️ The token-role exception, measured.
  const ink = contrastRatio('#9A2B18', '#F5F0E8');
  check(`the streak's cinnabarDeep ink on paper passes AA (${ink.toFixed(2)}:1)`, ink >= 4.5,
    `${ink.toFixed(2)}:1 — use text.cinnabar instead`);
}

/**
 * 21 · The altar's carousel (SCRUM-146).
 *
 * ⚠️ TWO FAILURES THIS PREVENTS, both silent:
 *   · **the index is clamped.** Archiving the tablet the carousel is sitting on would leave the
 *     index past the end of the list and the altar rendering nothing — with `count` still > 0,
 *     so nothing looks empty, it just vanishes;
 *   · **the ends are ends.** `pageStep` does not wrap, because a carousel that silently loops is
 *     a carousel a user cannot tell they have finished.
 *
 * ⚠️ And the band is shared: `slot · ＋ add a tablet` and the centre tablet are BOTH
 * 131,285 129×307 on the board, so the ＋ and the first tablet swap in place. If they ever stop
 * sharing a band, the whole shrine shifts when the first tablet is added — that is asserted by
 * `HOME_BANDS.addSlot` being the band both branches use, and §18's fit check covering it.
 */
function altarChecks(): void {
  section('21 · The altar\'s carousel — clamped, and the ends are ends (SCRUM-146)');

  check('no tablets → the altar offers the ＋ slot', altarView(0, 0).kind === 'empty');
  check('…and a stale page index cannot resurrect one', altarView(0, 7).kind === 'empty');

  const first = altarView(3, 0);
  check('the first of three has no prev, only next',
    first.kind === 'tablet' && !first.hasPrev && first.hasNext && first.index === 0);
  const last = altarView(3, 2);
  check('the last of three has no next, only prev',
    last.kind === 'tablet' && last.hasPrev && !last.hasNext && last.index === 2);
  check('one tablet shows no arrows at all',
    altarView(1, 0).kind === 'tablet' && !altarView(1, 0).hasPrev && !altarView(1, 0).hasNext);

  // ⚠️ THE CLAMP — the archived-tablet case.
  const stranded = altarView(3, 9);
  check('an index past the end is CLAMPED to the last tablet, never "nothing"',
    stranded.kind === 'tablet' && stranded.index === 2, JSON.stringify(stranded));

  check('pageStep does not wrap at the start', pageStep(0, 3, -1) === 0);
  check('pageStep does not wrap at the end', pageStep(2, 3, 1) === 2);
  check('pageStep moves one', pageStep(1, 3, -1) === 0 && pageStep(1, 3, 1) === 2);
  check('pageStep on an empty altar stays at 0', pageStep(0, 0, 1) === 0);

  // ── ⚠️ THE CAPTION — the defect the owner saw: the EMPTY line over a full altar ───────
  check('no tablets → the EMPTY caption', altarCaption(0).key === 'home.altarEmpty');
  check('⚠️ a negative count does NOT fall through to "−1 ancestors"', altarCaption(-3).key === 'home.altarEmpty');
  check('one tablet → the SINGULAR (the board only draws the 3 case)', altarCaption(1).key === 'home.altarFilledOne');
  check('…and it carries no placeholder to leave unsubstituted', altarCaption(1).options === undefined);
  const three = altarCaption(3);
  check('three tablets → the board\'s filled line', three.key === 'home.altarFilled');
  check('…with the count interpolated as a STRING (i18n-js `%{count}`)', three.options?.count === '3');
  check('every caption key exists in BOTH locales',
    ['home.altarEmpty', 'home.altarFilledOne', 'home.altarFilled'].every(keyInBothLocales));
}

/**
 * §22 · The tab bar (SCRUM-164).
 *
 * ⚠️ This section exists because the bar is the first surface whose **board itself is wrong**:
 * `nav · tab Shrine` inks `#9A2B18` on a `#C23B22` pill. That is **1.44:1** — the text is barely
 * distinguishable from its own background, and no amount of careful porting would have fixed it.
 * The build renders `onColorCream` (**4.90:1**) instead, and the assertion below pins BOTH numbers
 * so that neither "copy the board" nor "nudge it back" can pass silently.
 */
function tabBarChecks(): void {
  section('22 · The tab bar — geometry, dead links, and the board\'s contrast defect (SCRUM-164)');

  // ⚠️ Re-derived here, not shared: `PROJECT_ROOT` in §26 is scoped to that function.
  const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

  check('tabs start at x = 12 (board)', TAB_BAR.xs[0] === 12);
  check('there are four tabs, each 86 wide', TAB_BAR.xs.length === 4 && TAB_BAR.tab.w === 86);

  const lastRight = TAB_BAR.xs[3] + TAB_BAR.tab.w;
  check('the last tab ends inside the 390 canvas', lastRight === 379 && lastRight <= 390, `${lastRight}`);

  // ⚠️ The board's spacing is NOT even (94 · 93 · 94), so "four 86-wide tabs fit in 390" does not
  // imply "they do not overlap". Assert the relationship, not the bound.
  let overlapping = '';
  for (let i = 0; i < TAB_BAR.xs.length - 1; i += 1) {
    if (TAB_BAR.xs[i] + TAB_BAR.tab.w > TAB_BAR.xs[i + 1]) {
      overlapping = `${TAB_BAR.xs[i]} runs into ${TAB_BAR.xs[i + 1]}`;
    }
  }
  check('…and no two tabs overlap', overlapping === '', overlapping);

  const bar = HOME_BANDS.tabbar;
  // ⚠️ The relationship that failed on glass: a child of the band applies topInBar, and it must
  // be the tab's board y MINUS the band's.
  check(
    "topInBar is the tab board-y minus the band y (the glass bug)",
    TAB_BAR.tab.topInBar === TAB_BAR.tab.y - bar.y,
    `${TAB_BAR.tab.topInBar} vs ${TAB_BAR.tab.y - bar.y}`,
  );
  check(
    'the tab row sits inside the bar band',
    TAB_BAR.tab.y >= bar.y && TAB_BAR.tab.y + TAB_BAR.tab.h <= bar.y + bar.h,
  );

  // ⚠️ THE DEFECT, pinned. Both numbers, so a future "fix" to the board has to change this.
  const boardInk = contrastRatio('#9a2b18', '#c23b22');
  check(
    "⚠️ the board's active-tab ink FAILS AA — this is WHY the build deviates",
    boardInk < 4.5,
    `${boardInk.toFixed(2)}:1`,
  );
  const builtInk = contrastRatio('#fff8e8', '#c23b22');
  check('…and the ink the build actually uses passes AA', builtInk >= 4.5, `${builtInk.toFixed(2)}:1`);

  /**
   * ⚠️⚠️ **DEAD LINKS *AND* ONE-WAY PUSHES.** Every tab owes the user two things, and this walks
   * `NAV_TABS` — the real destinations — so a fifth tab is covered the day it is added.
   *
   * 1. **The screen exists.** A tab wired to a route someone assumed was there is a dead link;
   *    `Store` is disabled for exactly this reason (`SCRUM-150`).
   * 2. **The screen RENDERS the bar** (owner's ruling, 2026-11-01: *"nav bar should be accessible
   *    for the 4 options it displays"*). ⚠️ A destination you can reach but cannot leave is a
   *    **one-way push** — which is what the bar's League and Profile buttons were while the bar
   *    rendered on the shrine alone.
   */
  for (const tab of NAV_TABS) {
    if (tab.screen === null) {
      // ⚠️ The two nulls must travel together, or "disabled" and "no screen" stop meaning the same
      // thing and a tab can end up pointing at a file that is not there.
      check(`⚠️ "${tab.key}" has NO screen, so it is disabled rather than a dead link`,
        tab.route === null, tab.key);
      continue;
    }
    const file = join(PROJECT_ROOT, `src/app/${tab.screen}`);
    // ⚠️ `existsSync` first, so a missing file reports a missing file rather than throwing and
    // taking the whole section down with it.
    const exists = existsSync(file);
    check(`the "${tab.route}" tab points at a screen that exists (${tab.screen})`, exists, tab.key);
    check(`⚠️ …and that screen RENDERS the bar, so the tab is not a one-way push (${tab.screen})`,
      exists && readFileSync(file, 'utf8').includes('<TabBarBand'), tab.key);
  }
  // ⚠️ POSITIVE CONTROL — the scan above must be able to MISS a band as well as find one.
  check('⚠️ guard: the band scan finds the bar on a destination and misses it on a deeper screen',
    readFileSync(join(PROJECT_ROOT, 'src/app/league.tsx'), 'utf8').includes('<TabBarBand')
      && !readFileSync(join(PROJECT_ROOT, 'src/app/settings.tsx'), 'utf8').includes('<TabBarBand'));

  /**
   * ── ⚠️ THE SHRINE CARRIES NO BOOK ENTRY — A DECISION, NOT AN OMISSION ──
   * (SCRUM-209 **Option 4**, owner's ruling 2026-11-01.)
   *
   * ⚠️ `SCRUM-164`'s original acceptance said *"tapping Book reaches `/clan/book`"*. **No Home board
   * draws a Book entry** — every Home board was searched for `book` / `簿` / `ledger` / `tribute` /
   * `entry`, and the only hits are `panel · tribute`. The owner declined to change a signed-off board
   * and accepted that the Book stays **three taps deep** on the clan-pill path.
   *
   * ⚠️ The assertion is here because the decision is about a thing that is **ABSENT**, and absence is
   * exactly what a future session would helpfully fill in. Same class as §26's *Burn has no back
   * button* — a rule about a component that must not be rendered.
   */
  const shrineSource = readFileSync(join(PROJECT_ROOT, 'src/app/index.tsx'), 'utf8');
  check('⚠️ the shrine has NO Book entry — the clan pill is the accepted path (SCRUM-209 Option 4)',
    !shrineSource.includes('/clan/book'));
  check('…and the Book is still REACHABLE — `/clan/manage` is the one place that pushes it',
    readFileSync(join(PROJECT_ROOT, 'src/app/clan/manage.tsx'), 'utf8').includes("'/clan/book'"));
  // ⚠️ POSITIVE CONTROL — the same absence scan must FIND a route where one really is present.
  check('⚠️ guard: the same scan finds a route link on a screen that has one',
    shrineSource.includes("'/clan'") && shrineSource.includes("'/capture'"));
}

/**
 * §23 · The tablet sheet's rules (SCRUM-146 · SCRUM-168).
 *
 * ⚠️ Every number here is a **MIRROR** of the database, and a mirror that drifts is worse than
 * none: the client would offer a save the server refuses with a raw Postgres code. So each one is
 * asserted against the thing that actually decides — the RPC's ladder, the RLS policies, the
 * `CHECK` constraints and `clans.ancestor_cap`.
 */
/**
 * §28 · The Collection screen's rules (SCRUM-151).
 *
 * ⚠️ These are the facts `EN · 8 Collection` / `8d` decide and a render cannot assert: **which slot
 * the items fill, which empty slot carries words, and which words**. The board draws six dashed slots
 * and puts copy on exactly ONE of them — and the copy CHANGES when the grid is entirely empty. A JSX
 * branch cannot be read by a gate, so the mapping lives in `lib/collection.ts` and is asserted here.
 */
function collectionChecks(): void {
  section('28 · Collection — the grid, the empty state, and the count (SCRUM-151)');

  // ── the board's geometry ──────────────────────────────────────────────────
  check('the grid is SIX slots — two columns, three rows (board)',
    COLLECTION_SLOTS === 6 && COLLECTION.card.xs.length === 2 && COLLECTION.card.ys.length === 3);
  check('the columns are at x 20 · 197 (board)', COLLECTION.card.xs[0] === 20 && COLLECTION.card.xs[1] === 197);
  check('…and the rows at y 168 · 350 · 532 (board)',
    COLLECTION.card.ys[0] === 168 && COLLECTION.card.ys[1] === 350 && COLLECTION.card.ys[2] === 532);
  check('the card is 165×170, r14 (board)',
    COLLECTION.card.w === 165 && COLLECTION.card.h === 170 && COLLECTION.card.radius === 14);
  check('the two stat cards are at x 20 · 205, 165×40 (board)',
    COLLECTION.stat.xs[0] === 20 && COLLECTION.stat.xs[1] === 205
      && COLLECTION.stat.w === 165 && COLLECTION.stat.h === 40);
  // ⚠️ The grid must FIT the 390 canvas: two 165 cards + the 20 gutters + the 12 gap.
  const gridRight = COLLECTION.card.xs[1] + COLLECTION.card.w;
  check('⚠️ the second column ends inside the 390 canvas', gridRight === 362 && gridRight <= 390, `${gridRight}`);

  // ── the fill order ────────────────────────────────────────────────────────
  const three = collectionGrid([
    { itemCode: 'gold_bar', burned: 5 },
    { itemCode: 'house', burned: 1 },
    { itemCode: 'joss_paper_stack', burned: 4 },
  ]);
  check('items fill the slots in READING ORDER',
    three[0]?.itemCode === 'gold_bar' && three[1]?.itemCode === 'house' && three[2]?.itemCode === 'joss_paper_stack',
    three.slice(0, 3).map((c) => String(c.itemCode)).join(' '));
  check('…and the rest of the grid is EMPTY slots', three.slice(3).every((c) => c.kind === 'empty'));

  // ── ⚠️ WHICH empty slot speaks, and what it says ──────────────────────────
  check('⚠️ on a partly-filled grid the FIRST empty slot offers the next one',
    three[3]?.emptyCopy === 'nextOne');
  check('⚠️ …and every other empty slot is a bare ＋ (the board words only one)',
    three.slice(4).every((c) => c.emptyCopy === 'none'),
    three.slice(4).map((c) => c.emptyCopy).join(' '));

  const none = collectionGrid([]);
  check('⚠️ on an EMPTY grid all six are slots', none.every((c) => c.kind === 'empty'));
  check('⚠️ …and the first says "nothing here yet", NOT "offer something new"',
    none[0]?.emptyCopy === 'firstEver',
    none[0]?.emptyCopy);
  check('…with the other five bare', none.slice(1).every((c) => c.emptyCopy === 'none'));

  const full = collectionGrid(
    ['a', 'b', 'c', 'd', 'e', 'f'].map((code) => ({ itemCode: code, burned: 1 })),
  );
  check('a full grid has NO empty slot at all', full.every((c) => c.kind === 'item'));
  // ⚠️ POSITIVE CONTROL — the two empty-copy words must not be the same value.
  check('⚠️ guard: "firstEver" and "nextOne" are different, so the check above can fail',
    none[0]?.emptyCopy !== three[3]?.emptyCopy);

  check('⚠️ SEVEN collected items overflow the six slots (a real limit, not silent)',
    !collectionOverflows(6) && collectionOverflows(7));

  // ── ⚠️ the count is never ×0 ──────────────────────────────────────────────
  check('⚠️ a count of 0 renders as 1 — a cell exists because a burn happened',
    displayBurnCount(0) === 1 && displayBurnCount(-3) === 1);
  check('a real count passes through, floored', displayBurnCount(5) === 5 && displayBurnCount(2.7) === 2);
  check('⚠️ a non-number cannot render as NaN', displayBurnCount(Number.NaN) === 1);
  // ⚠️ POSITIVE CONTROL — the clamp must not flatten every value to 1.
  check('⚠️ guard: the count is not a constant', displayBurnCount(9) !== displayBurnCount(1));

  // ── the name, never a raw code ────────────────────────────────────────────
  check('a catalogue code resolves to a NAME, not the code',
    collectedItemName('gold_bar') === 'Gold Bar', String(collectedItemName('gold_bar')));
  check('⚠️ …and an unknown code resolves to null, so the screen shows a gap not "nope"',
    collectedItemName('nope') === null && collectedItemName(null) === null);
  // ⚠️ POSITIVE CONTROL — the resolver must FIND a name for every catalogue entry.
  check('⚠️ guard: every catalogue offering resolves (none falls through)',
    OFFERINGS.every((o) => (collectedItemName(o.code) ?? '').length > 0));
}

/**
 * §29 · The Store and the PORTED ART (SCRUM-150).
 *
 * ⚠️ The art is a **transcription**, so the gate that matters is that every catalogue code has
 * some: a new offering would otherwise ship as a blank card, and ⚠️ nothing in `tsc` connects the
 * catalogue to the illustrations.
 */
/**
 * §30 · The ITEM burn's route contract (SCRUM-149).
 *
 * ⚠️⚠️ **THE RULE THE WHOLE TICKET TURNS ON: an item burn carries `item_code` and NOT
 * `capture_id`.** `submit_burn` refuses a payload with both or neither (*"exactly one of capture_id /
 * item_code is required"*), so a route that could carry both would be a route that can express a
 * state the server rejects — and it would make `captureId` OPTIONAL on the photo path, which is the
 * exact defect `toRewardParams`' doc records. ⚠️ These two readers must never both succeed.
 */
function itemBurnChecks(): void {
  section('30 · The item burn — the route contract (SCRUM-149)');
  // ⚠️ Re-derived here, not shared: `PROJECT_ROOT` is scoped to the function that makes it.
  const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

  const item = readItemBurnParams({ itemCode: 'gold_bar' });
  check('an item burn parses from `itemCode` alone (no uri, no sprite)',
    item.ok && item.itemCode === 'gold_bar');
  check('⚠️ …and a MISSING item code is refused by name',
    !readItemBurnParams({}).ok && !readItemBurnParams({ itemCode: '   ' }).ok);

  /**
   * ⚠️ **THE CROSS-CHECKS — each reader requires ITS OWN id, and neither accepts the other's.**
   * This is the property that makes the two paths separable, and it is what the first version of this
   * section got WRONG: it asserted that a payload carrying BOTH would be refused by the photo reader,
   * and the suite said otherwise — `readBurnParams` has never heard of `itemCode` and accepts a
   * capture whenever one is there. ⚠️ That is not a bug in the reader; it is a fact about it, and
   * asserting the opposite would have been a gate that lies.
   */
  check('⚠️ the ITEM reader refuses a photo-only payload (no item_code)',
    !readItemBurnParams({ captureId: 'abc', uri: 'file://x' }).ok);
  check('⚠️ …and the PHOTO reader refuses an item-only payload (no capture_id)',
    !readBurnParams({ itemCode: 'gold_bar' }).ok);
  const neither = {};
  check('…and with NEITHER, both readers refuse',
    !readItemBurnParams(neither).ok && !readBurnParams(neither).ok);
  /**
   * ⚠️ **A PAYLOAD CARRYING BOTH IS REFUSED BY THE SERVER, NOT BY THE READERS** —
   * `submit_burn`: *"exactly one of capture_id / item_code is required"*, and `burns` carries the same
   * XOR as a constraint. ⚠️ So the CLIENT's job is to never SEND both, and the screen's rule is to
   * prefer the item when both arrive — which is a fact about `burn.tsx`, so it is scanned, not assumed.
   */
  const burnSrc = readFileSync(join(PROJECT_ROOT, 'src/app/burn.tsx'), 'utf8');
  check('⚠️ `burn.tsx` reads the ITEM params and prefers the item when both are present',
    burnSrc.includes('readItemBurnParams(') && burnSrc.includes('toItemRewardParams(')
      && burnSrc.includes('itemCode !== null'));
  check('⚠️ …and it sends the item code on the ITEM path, never a capture',
    readFileSync(join(PROJECT_ROOT, 'src/lib/ritual.ts'), 'utf8')
      .includes("{ item_code: itemCode.trim(), accuracy: accuracyPx, clan_id: clanId }"));

  // ── SCRUM-12 · THE COARSE CELL IS WIRED — AND STAYS OFF THE CRITICAL PATH ───
  /**
   * ⚠️⚠️ **THE FOURTH GUARD.** The ×2.0 had never fired because nothing ever sent `cell_hash`
   * (measured 2026-11-15). Switching it on adds a DEVICE dependency to the award path, so these
   * assert the wiring exists **and** that it cannot make a burn fail, wait or prompt — the ruling
   * in SCRUM-233 option A.
   */
  const ritualCellSrc = readFileSync(join(PROJECT_ROOT, 'src/lib/ritual.ts'), 'utf8');
  check('⚠️ SCRUM-12: the burn payload carries `cell_hash`', ritualCellSrc.includes('cell_hash: cell'));
  check('⚠️ …read from the SYNCHRONOUS cache, never awaited on the send path',
    ritualCellSrc.includes('currentCell()'));
  // ⚠️⚠️ THE DECISIVE ONE. `postBurn` must not be able to reach the GPS library: if it could, a
  // device with no location service would have a throw path that can throw.
  check('⚠️⚠️ ritual.ts never imports expo-location — the award path cannot touch the GPS',
    !ritualCellSrc.includes('expo-location'));

  const cellLibSrc = readFileSync(join(PROJECT_ROOT, 'src/lib/cell.ts'), 'utf8');
  check('⚠️ lib/cell.ts exposes currentCell() SYNCHRONOUSLY, so nothing downstream can await it',
    /export function currentCell\(\): string \| null/.test(cellLibSrc));
  check('⚠️ …every failure answers null rather than throwing',
    cellLibSrc.includes('catch') && cellLibSrc.includes('return null'));
  // ⚠️ A cell on disk would be a LOCATION TRAIL — the one thing the schema forbids outright.
  check('⚠️ …and it never persists the cell (no storage import)',
    !cellLibSrc.includes('AsyncStorage') && !cellLibSrc.includes('SecureStore'));

  const burnPrimeSrc = readFileSync(join(PROJECT_ROOT, 'src/app/burn.tsx'), 'utf8');
  check('⚠️ burn.tsx primes the cell on MOUNT, so the permission dialog is never mid-ritual',
    burnPrimeSrc.includes('void primeCell()'));

  // ── SCRUM-170 · A PERMANENTLY-DENIED CAMERA IS NOT A DEAD END ───────────────
  /**
   * ⚠️⚠️ **THE DEFECT WAS INVISIBLE TO ANY GATE THAT CHECKED THE BUTTON EXISTED.** The gate's only
   * control called `requestPermission()` unconditionally; once a user had denied twice, the OS
   * stopped showing a dialog and the button became a **silent no-op**. So these assert the SIGNAL
   * and the ROUTE OUT, not the presence of a `Pressable`.
   */
  const captureGateSrc = readFileSync(join(PROJECT_ROOT, 'src/app/capture.tsx'), 'utf8');
  check('⚠️ SCRUM-170: the camera gate reads canAskAgain — a permanent denial is its own fact',
    captureGateSrc.includes('permission.canAskAgain'));
  check('⚠️ …a permanent denial OPENS SETTINGS instead of a button that does nothing',
    captureGateSrc.includes('Linking.openSettings()'));
  check('⚠️ …and the CTA copy changes with the job, so the button never lies',
    captureGateSrc.includes('capture.cameraBlockedCta')
      && captureGateSrc.includes('capture.cameraBlockedWhy'));
  // ⚠️ ORDER: the Settings branch must SHORT-CIRCUIT. A request placed before it would fire a
  // no-op first and make the branch unreachable — present-but-useless, which is the failure mode.
  const blockedAt = captureGateSrc.indexOf('if (cannotAsk)');
  const requestAt = captureGateSrc.indexOf('void requestPermission()');
  check('⚠️ …the Settings branch short-circuits BEFORE the request',
    blockedAt > -1 && requestAt > -1 && blockedAt < requestAt);

  // ── SCRUM-172 · THE SPLASH COVERS THE FIRST FRAME, AND IS NOT A GATE ────────
  /**
   * ⚠️⚠️ **THE TICKET'S WHOLE RISK IS ONE WORD: "gate".** A splash that waits for the anonymous
   * bootstrap would hold the screen through a slow network and hold it FOREVER on a failed one —
   * and `ensureAnonymousSession()` is deliberately un-awaited by the identity gate for exactly that
   * reason (ADR-004). So these assert placement and NON-coupling, not that a call exists.
   */
  const layoutSrc = readFileSync(join(PROJECT_ROOT, 'src/app/_layout.tsx'), 'utf8');
  const preventAt = layoutSrc.indexOf('preventAutoHideAsync');
  const rootFnAt = layoutSrc.indexOf('function RootLayout');
  check('⚠️ SCRUM-172: the splash is held at MODULE SCOPE, before RootLayout is even declared',
    preventAt > -1 && rootFnAt > -1 && preventAt < rootFnAt);
  // ⚠️ The docs: call it in global scope WITHOUT awaiting, or it lands after the splash already hid.
  check('⚠️ …and it is NOT awaited, so it cannot be skipped when the splash has already hidden',
    !layoutSrc.includes('await SplashScreen.preventAutoHideAsync'));
  check('…and the root layout actually installs the cover', layoutSrc.includes('useSplashCover()'));

  // ⚠️ THE DECISIVE ONE — a slice, because a comment cannot be enforced.
  const coverAt = layoutSrc.indexOf('function useSplashCover');
  const coverEnd = coverAt > -1 ? layoutSrc.indexOf('\n}', coverAt) : -1;
  const coverBody = coverAt > -1 && coverEnd > coverAt ? layoutSrc.slice(coverAt, coverEnd) : '';
  check('⚠️ guard: the cover slice is non-empty, or the assertion below proves nothing',
    coverBody.includes('hideAsync'));
  check('⚠️⚠️ …the cover NEVER waits on the session — it hides on a frame, not on a bootstrap',
    coverBody.length > 0 && !coverBody.includes('ensureAnonymousSession'));

  // ── SCRUM-171 · THE THREE INTRO PANELS ─────────────────────────────────────
  /**
   * ⚠️ **THE COPY IS THE BOARDS'. These assert the SHAPE the boards actually have**, not a tidy
   * three-of-everything: panel 1 carries a THREE-step eyebrow row and panels 2–3 carry TWO. A gate
   * that demanded symmetry would be wrong about the design.
   */
  check('⚠️ SCRUM-171: three panels, in story order', INTRO_PANELS.length === 3);
  check('⚠️ …panel 1 has THREE eyebrows (BURIED · BURNED · NOW) — the boards are not symmetrical',
    INTRO_PANELS[0].eyebrows.length === 3);
  check('…panels 2 and 3 have TWO each',
    INTRO_PANELS[1].eyebrows.length === 2 && INTRO_PANELS[2].eyebrows.length === 2);
  check("⚠️ …the last panel's CTA is `Get started`, and the earlier ones are `Next`",
    INTRO_PANELS[0].ctaKey === 'intro.next'
      && INTRO_PANELS[1].ctaKey === 'intro.next'
      && INTRO_PANELS[2].ctaKey === 'intro.start');
  // ⚠️ No wrap: the last panel must not step back to the first, or `Get started` re-shows the intro.
  check('⚠️ …and the flow CLAMPS at the last panel rather than wrapping',
    isLastPanel(nextPanel(2)) && nextPanel(2) === 2);
  // ⚠️ Option A — BOTH exits go to the clan fork, never the shrine.
  check('⚠️ SCRUM-171: both exits hand to the CLAN FORK (owner, option A)',
    CLAN_FORK_ROUTE === '/clan');

  // ⚠️ Every panel key must exist in BOTH locales. The keys live in src/lib/i18n.ts.
  const i18nSrc = readFileSync(join(PROJECT_ROOT, 'src/lib/i18n.ts'), 'utf8');
  const panelKeys = INTRO_PANELS.flatMap((p) => [...p.eyebrows, p.titleKey, p.bodyKey, p.ctaKey]);
  const everyKeyTwice = panelKeys.every((k) => i18nSrc.split(`'${k}'`).length - 1 === 2);
  check('⚠️⚠️ …every panel key exists in exactly TWO locales (EN + ZH)', everyKeyTwice);
  check('…and the shared chrome keys do too',
    ['intro.skip'].every((k) => i18nSrc.split(`'${k}'`).length - 1 === 2));

  // ⚠️ The screen must OFFER the skip on every panel, and record before it leaves.
  // ⚠️ STRIPPED, not raw: the first cut asserted on the raw text and my own docblock — which names
  // `readIntroSeen` while explaining that SCRUM-169 owns it — tripped the check. A gate must read
  // CODE, not prose, or it punishes documentation. Literal-pinned gates read `introScreenJs`;
  // call/identifier gates read the literal-blanked `introScreenCode`.
  const introScreenRaw = readFileSync(join(PROJECT_ROOT, 'src/app/onboarding.tsx'), 'utf8');
  const introScreenJs = stripComments(introScreenRaw);
  const introScreenCode = codeOnly(introScreenRaw);
  check('⚠️ …the screen renders a Skip control', introScreenJs.includes('testID="intro-skip"'));
  check('⚠️ …and it records the fact on the way out', introScreenCode.includes('markIntroSeen()'));
  check('⚠️⚠️ …and it does NOT decide when it is shown — that is SCRUM-169',
    !introScreenCode.includes('readIntroSeen'));
  check('⚠️ SCRUM-152 …and the screen honours the re-consent param — notice phase first, never the panels',
    introScreenCode.includes('params.reconsent') && introScreenJs.includes("isReconsent ? 'consent' : 'intro'"));
  check('⚠️ SCRUM-152 …and a fresh re-consent grant suppresses the boot re-prompt in-session',
    introScreenCode.includes('markReconsentAnswered()'));

  /**
   * ⚠️ SCRUM-152 DECLINE PATH (Option A, @compliance ruling). The notice is no longer
   * a one-way gate: declining must append `granted: false` per asked kind under the
   * CURRENT notice version, and the record is the whole point — a decline that writes
   * nothing is not a recorded refusal. Assert the false-branch calls and the button.
   */
  const declineCalls = callSites(introScreenRaw, introScreenCode,
    /recordConsent\(\s*'[^']*'\s*,\s*false\s*,\s*NOTICE_VERSION\s*\)/);
  const declinesKind = (kind: string): boolean => declineCalls.some((site) => site.includes(`'${kind}'`));
  check('⚠️⚠️ SCRUM-152: declining records `granted: false` for all three asked kinds, with the version',
    declinesKind('first_run') && declinesKind('ritual_data') && declinesKind('analytics'),
    'the decline path no longer records a false row for one of the kinds it asks about');
  check('⚠️ SCRUM-152: the notice renders a decline control',
    introScreenJs.includes('testID="consent-decline"'));

  /**
   * ⚠️⚠️ **SCRUM-169 — "SHOWN EXACTLY ONCE" IS NOW A TESTED FACT.**
   *
   * The decision is a PURE function, so the table below is the specification:
   * unseen at the root → shown; seen → never; **a deep link or the sign-in wall is
   * never interrupted**. ⚠️ A boot that redirected from every route would drag a
   * player who opened `/clan` back through three panels.
   */
  check('⚠️ intro: unseen at the ROOT is shown', shouldShowIntro('/', false));
  check('⚠️ intro: ONCE seen, never again', shouldShowIntro('/', true) === false);
  check('⚠️ intro: a deep link (/clan) is NEVER interrupted', shouldShowIntro('/clan', false) === false);
  check('⚠️ intro: the sign-in wall is NEVER interrupted',
    shouldShowIntro('/account', false) === false);

  // ⚠️ And the BOOT must actually use it — a pure function nobody calls is the
  // exact failure this ticket exists to prevent. Comments are STRIPPED so the
  // docblock naming `readIntroSeen` cannot satisfy the check by itself. Literal-pinned gates
  // read `layoutJs`; call/identifier gates read the literal-blanked `layoutCode`.
  const layoutRaw = readFileSync(join(PROJECT_ROOT, 'src/app/_layout.tsx'), 'utf8');
  const layoutJs = stripComments(layoutRaw);
  const layoutCode = codeOnly(layoutRaw);
  check('⚠️⚠️ …and the BOOT reads the flag, decides, and routes to the panels',
    layoutCode.includes('readIntroSeen()')
      && layoutCode.includes('shouldShowIntro(pathname, introSeen)')
      && layoutCode.includes('router.replace(INTRO_ROUTE)'));
  check('⚠️ …and the flag is read AFTER the sign-in decision, never before it',
    layoutCode.indexOf('SIGN_IN_REQUIRED') >= 0
      && layoutCode.indexOf('SIGN_IN_REQUIRED') < layoutCode.indexOf('readIntroSeen()'));

  /**
   * ⚠️⚠️ SCRUM-152 RE-CONSENT (t_80f22dea — @compliance ruled Option A, PDPA §20/§13).
   * "Re-prompt exactly when stale" is a tested fact, same discipline as the intro
   * gate. The table below IS the specification: only an EXACT version match is
   * fresh; absence, null and any older version all re-prompt; the never-asked
   * `ads` kind is EXCLUDED so a device is not re-prompted forever for a consent
   * no UI ever asks.
   */
  check('⚠️ re-consent: all three asked kinds current → no re-prompt',
    consentNeedsReprompt({ first_run: 'n2-2026-12', ritual_data: 'n2-2026-12', analytics: 'n2-2026-12' }, 'n2-2026-12') === false);
  check('⚠️ re-consent: one stale kind (n1) → re-prompt',
    consentNeedsReprompt({ first_run: 'n1-2026-11', ritual_data: 'n2-2026-12', analytics: 'n2-2026-12' }, 'n2-2026-12') === true);
  check('⚠️ re-consent: a kind never asked (absent) → re-prompt',
    consentNeedsReprompt({ first_run: 'n2-2026-12', ritual_data: 'n2-2026-12' }, 'n2-2026-12') === true);
  check('⚠️ re-consent: a versionless row (null) → re-prompt',
    consentNeedsReprompt({ first_run: null, ritual_data: 'n2-2026-12', analytics: 'n2-2026-12' }, 'n2-2026-12') === true);
  check('⚠️ re-consent: nothing on file (failed read) → re-prompt — never proceed unproven',
    consentNeedsReprompt({}, 'n2-2026-12') === true);
  check('⚠️ re-consent: the never-asked `ads` kind does NOT drive re-prompts',
    consentNeedsReprompt({ first_run: 'n2-2026-12', ritual_data: 'n2-2026-12', analytics: 'n2-2026-12', ads: 'n1-2026-11' }, 'n2-2026-12') === false);

  check('⚠️⚠️ …and the BOOT runs the re-consent gate — reads records, decides, routes with the param',
    layoutCode.includes('readConsentRecords()')
      && layoutCode.includes('consentNeedsReprompt(records.versions, NOTICE_VERSION)')
      && layoutJs.includes("params: { reconsent: '1' }"));
  check('⚠️ SCRUM-152 …and the re-consent gate is session-suppressed once answered (no offline loop)',
    layoutCode.includes('wasReconsentAnswered()'));

  const reward = readItemRewardParams({ itemCode: 'house', offsetPx: '41.5', throwNumber: '2' });
  check('the item reward hop carries the code and the SAME accuracy/throw rules',
    reward.ok && reward.itemCode === 'house' && reward.accuracyPx === 41.5 && reward.throwNumber === 2);
  check('⚠️ …and a bad accuracy is refused, not rounded to a bullseye',
    !readItemRewardParams({ itemCode: 'house', offsetPx: '' }).ok
      && !readItemRewardParams({ itemCode: 'house', offsetPx: '-1' }).ok
      && !readItemRewardParams({ itemCode: 'house', offsetPx: 'abc' }).ok);
  check('…and a missing throw number defaults to the FIRST throw',
    (() => { const r = readItemRewardParams({ itemCode: 'house', offsetPx: '10' });
      return r.ok && r.throwNumber === 1; })());
  // ⚠️ POSITIVE CONTROL — the two reward readers must not both accept one param set.
  check('⚠️ guard: the photo reward reader REJECTS an item-only param set',
    !readRewardParams({ itemCode: 'house', offsetPx: '10' }).ok);
}

function pickerChecks(): void {
  section('31 · The offerings picker — a BUNDLE is not an item, so it is NOT offered (SCRUM-221)');
  /**
   * ⚠️ **AN EMPTY INVENTORY, so `owned`/`qty` are all zero and ONLY the LIST is under test.** The
   * owner's rule (2026-11-07): the Wealth Bundle must not appear in the picker **at all** — ⚠️ not
   * even as a disabled card — because buying it grants one of each of its parts and the SERVER never
   * writes a `wealth_bundle` row, so it could only ever render permanently unavailable.
   */
  const cells = pickerGrid({});
  check('⚠️ the picker offers every STANDARD item — the four, in catalogue order',
    cells.map((c) => c.code).join(',') === 'joss_paper_stack,gold_bar,smartphone,house');
  check('⚠️⚠️ …and NEVER the Wealth Bundle — not even disabled (owner, 2026-11-07)',
    !cells.some((c) => c.code === 'wealth_bundle'));
  check('⚠️ …and the exclusion is the COMPOSED rule, not a hard-coded name',
    cells.length === OFFERINGS.filter((o) => o.composedOf === undefined).length
      && OFFERINGS.filter((o) => o.composedOf !== undefined).every((o) => !cells.some((c) => c.code === o.code)));
  // ⚠️ POSITIVE CONTROL — a filter that returned NOTHING would "pass" the exclusion above.
  check('⚠️ guard: the picker is NOT empty — it renders the four items, each unowned',
    cells.length === 4 && cells.every((c) => !c.owned && c.qty === 0));
  // ⚠️ And the bundle is STILL in the catalogue — the exclusion is the PICKER's, not a deletion of the
  // item: the Store must keep featuring + selling it.
  check('⚠️ guard: the bundle is still IN the catalogue — only excluded from the picker',
    OFFERINGS.some((o) => o.code === 'wealth_bundle' && o.composedOf !== undefined));
}

function accountChecks(): void {
  section('32 · The account — the UPGRADE is a LINK, not a second user (SCRUM-215 · ADR-004)');
  /**
   * ⚠️⚠️ **THE ASSERTION THIS SECTION EXISTS FOR.** ADR-004 rule 4: converting an anonymous session must
   * carry the ledger, the ancestors and the streak with it — so it must **keep the `auth.users` id**.
   * ⚠️ A second user is a **failure** of the ticket, and the difference is one line: `updateUser` vs
   * `signInWithOtp`. That is a fact about which call is made, so it is asserted, not commented.
   */
  check('⚠️⚠️ SIGN UP keeps the user id — it is the in-place UPGRADE (ADR-004 rule 4)',
    ACCOUNT_MODES.signUp.keepsUserId === true);
  check('⚠️ …confirmed with `email_change`, the type that verifies an ATTACHED email',
    ACCOUNT_MODES.signUp.verifyType === 'email_change');
  check('⚠️ …and SIGN IN does NOT claim to keep it — it is a different user, and that is correct',
    ACCOUNT_MODES.signIn.keepsUserId === false && ACCOUNT_MODES.signIn.verifyType === 'email');
  check('⚠️ …and the two flows never share a verify type (sharing one is how they would collapse)',
    ACCOUNT_MODES.signUp.verifyType !== ACCOUNT_MODES.signIn.verifyType);
  // ⚠️ THE SOURCE — the table above is a STATEMENT; `account.ts` is the CALL. A `signInWithOtp` on the
  // sign-up road is the second-user bug, so the METHOD CHOICE is asserted too.
  const accountSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'account.ts'), 'utf8');
  check('⚠️ …and the DEVICE half makes the upgrade call with `updateUser`, not `signInWithOtp`',
    accountSrc.includes('auth.updateUser({ email })')
      && accountSrc.includes('auth.signInWithOtp({ email })'));
  check('⚠️ …and it reads the verify type from the TABLE, never hard-coding one',
    accountSrc.includes('ACCOUNT_MODES[mode].verifyType'));

  // ⚠️ THE WALL RULE (ADR-004 · SCRUM-147 · its Amendment 1): never before the first burn, offered after.
  check('⚠️ the account is NEVER reachable before the first burn — and IS offered after it',
    ACCOUNT_GATE.reachableBeforeFirstBurn === false && ACCOUNT_GATE.offeredAfterFirstBurn === true);

  /**
   * ⚠️⚠️ **THE PRIVACY PROMISE MUST SAY THE SAME THING IN BOTH LANGUAGES** (owner, 2026-11-08 · SCRUM-217.2:
   * *"we can generalize the ZH to 信息 instead"*).
   *
   * The signed-off phone copy was 短信推送 (SMS push). Carried to email it became 邮件推送 — ⚠️ which
   * **narrowed the promise**: only *email* pushes were excluded, so an SMS, a notification, or any future
   * channel fell outside what the user was told. The EN sentence says *"ads or messages"*, deliberately broad.
   * 信息推送 is the ZH that means the same thing.
   * ⚠️ A privacy claim getting **weaker in one language** is not a copy nit — it is the promise the product
   * makes, so it is asserted, on the RENDERED string.
   */
  const privacy = (loc: 'en' | 'zh') => MESSAGES[loc]['account.privacy'] ?? '';
  check('⚠️⚠️ the ZH privacy promise is GENERAL (信息), not narrowed to email — it matches the EN sentence',
    privacy('zh').includes('信息推送') && !privacy('zh').includes('邮件推送')
      && privacy('en').includes('ads or messages'),
    `zh="${privacy('zh')}" en="${privacy('en')}"`);
  // ⚠️ POSITIVE CONTROL — the wording that shipped before the decision must FAIL that check.
  check('⚠️ guard: the narrowed 邮件推送 string WOULD fail the general-promise check',
    !'邮箱仅用于登录验证，不会用于广告或邮件推送。'.includes('信息推送'));
  // ⚠️ And the one case the upgrade cannot do: an email that is already an account means SIGN IN, never
  // the documented data-reassignment workaround — that would be the second user ADR-004 forbids.
  check('⚠️ an email that already has an account means SIGN IN, never a data reassignment',
    EMAIL_TAKEN_MEANS_SIGN_IN === true);
  // ⚠️ **AND THE DECISION IS APPLIED, NOT JUST DECLARED.** Measured on glass 2026-11-07: a failed
  // `verifyOtp` printed the RAW `sign_in_failed` in the issue line — so an unmapped reason IS what a
  // player would have read. `issueKeyFor` is the mapping that stands between the two.
  check('⚠️ a raw provider reason is NEVER the copy a player reads (issueKeyFor)',
    issueKeyFor('sign_in_failed', 'code') === 'account.codeWrong' &&
      issueKeyFor('no_at') === 'account.emailInvalid' &&
      issueKeyFor('weird_unknown_thing') === 'account.genericIssue');
  check('…and every key it can return is one the table actually defines, in BOTH locales',
    [
      issueKeyFor('invalid token'),
      issueKeyFor('no_dot'),
      issueKeyFor('?'),
      issueKeyFor('sign_in_failed', 'code'),
      issueKeyFor('otp_expired', 'code'),
      // ⚠️ A 429 is a TEMPORARY refusal, not a broken sign-in — and it is a key, so it must exist twice.
      issueKeyFor('rate_limited'),
    ].every((k) => MESSAGES.en[k] !== undefined && MESSAGES.zh[k] !== undefined));
  check('⚠️ EMAIL-ALREADY-TAKEN means SIGN IN — and ONLY on the sign-up road',
    meansSignInInstead('signUp', 'A user with this email address has already been registered') === true &&
      meansSignInInstead('signIn', 'already registered') === false &&
      meansSignInInstead('signUp', 'network timeout') === false);

  check('⚠️ the code is SIX digits, and only digits (a partial code must not be sent)',
    ACCOUNT_CODE_LENGTH === 6 && isCompleteCode('123456') && !isCompleteCode('12345')
      && !isCompleteCode('1234567') && !isCompleteCode('12345a'));
  check('an empty or malformed email is refused by name',
    emailProblem('') === 'empty' && emailProblem('nope') === 'no_at'
      && emailProblem('a@b') === 'no_dot' && emailProblem('a b@c.d') === 'spaces');
  // ⚠️ POSITIVE CONTROL — the validator must NOT refuse addresses the server would accept.
  check('⚠️ guard: a legitimate address is not refused by a clever client regex',
    emailProblem('a+tag@sub.domain.example') === null && emailProblem('x@y.co') === null);
  check('⚠️ the email is normalised (trim + lower), so one address is one key',
    normaliseEmail('  A@B.COM ') === 'a@b.com');
  check('the form steps are email → code, and the code is last',
    nextAccountStep('email') === 'code' && nextAccountStep('code') === null);

  /**
   * ── ⚠️ SIGN OUT (built 2026-11-08) ──────────────────────────────────────────
   * The row has sat on Settings since **SCRUM-151**, rendered `disabled` with `settings.notBuilt`. ⚠️ The
   * failure mode the build must not introduce is subtler than an inert row: a bare `signOut()` leaves the
   * device holding **no session**, and `ensureAnonymousSession()` only signs in when there is none — so the
   * next authenticated read answers `42501` while the shrine renders empty. That is why the pairing is
   * asserted rather than trusted to a comment.
   */
  const SETTINGS_SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'settings.tsx');
  const settingsSrc = readFileSync(SETTINGS_SRC, 'utf8');

  /**
   * ⚠️ Two slicers, because two DIFFERENT files hold the two halves: the SCREEN decides what the tap does
   * (`runSignOut`), the LIBRARY decides what the call does (`signOutAccount`). ⚠️ Asking *"does it erase?"*
   * of a whole file answers for the DELETE handler too — a check that cannot fail.
   */
  const handlerOf = (source: string, name: string): string => {
    const at = source.indexOf(`const ${name} = useCallback`);
    if (at < 0) return '';
    const end = source.indexOf('}, []);', at);
    return end < 0 ? '' : source.slice(at, end + '}, []);'.length);
  };
  const fnOf = (source: string, name: string): string => {
    const at = source.indexOf(`export async function ${name}(`);
    if (at < 0) return '';
    const end = source.indexOf('\n}', at);
    return end < 0 ? '' : source.slice(at, end + 2);
  };
  const signOutSrc = handlerOf(settingsSrc, 'runSignOut');
  const deleteSrc = handlerOf(settingsSrc, 'runDelete');
  const signOutFn = fnOf(accountSrc, 'signOutAccount');

  check('⚠️ the sign-out ROW is wired to a real call and names its consequence (not `settings.notBuilt`)',
    signOutSrc.includes('signOutAccount()')
      && settingsSrc.includes('subKey="settings.signOutSub"'));

  check('⚠️ the DEVICE half signs out, with an EXPLICIT scope',
    signOutFn.includes("auth.signOut({ scope: 'global' })"));

  /**
   * ⚠️⚠️ **THE ASSERTION THIS BLOCK EXISTS FOR** (ADR-004 **Amendment 2**, 2026-11-08): an anonymous session
   * is minted **only while the device is still owed its demo**. ⚠️ Past that, a missing session means
   * SIGNED OUT and the answer is the sign-in wall — **never a new identity**. Before the amendment a
   * session-less device always got one, so signing out silently produced a fresh anonymous shrine and the
   * account was never actually left.
   */
  const plan = (over: Partial<Parameters<typeof planBootstrap>[0]> = {}) =>
    planBootstrap({ configured: true, hasSession: false, userId: null, onboarded: false, ...over });

  check('⚠️⚠️ past onboarding with NO session, the device is told to SIGN IN — it is never minted',
    plan({ onboarded: true }).action === 'require_sign_in');
  check('⚠️ …but a device NOT yet past onboarding gets the anonymous session first run needs',
    plan({ onboarded: false }).action === 'mint_anonymous');
  check('…and a real session is REUSED, whether or not the device is past onboarding',
    plan({ hasSession: true, userId: 'u1' }).action === 'reuse'
      && plan({ hasSession: true, userId: 'u1', onboarded: true }).action === 'reuse');
  check('…and an unconfigured app decides nothing at all',
    plan({ configured: false }).action === 'skip');
  // ⚠️ POSITIVE CONTROL — `planSession`'s own rule must still hold underneath: a session with no user id is
  // NOT reusable (reusing it is the `not_authenticated` failure the bootstrap exists to prevent).
  check('⚠️ guard: a session WITHOUT a user id is not reused — it falls through to the onboarding rule',
    plan({ hasSession: true, userId: null, onboarded: true }).action === 'require_sign_in');

  /**
   * ⚠️⚠️ **THE FACT IS RECORDED WHERE IT BECOMES TRUE, AND CLEARED IN EXACTLY ONE PLACE.** ⚠️ An
   * anonymous device can sign out too, so `signOutAccount` must set it — otherwise its next launch mints a
   * replacement and the user is back in a demo shrine, which is the behaviour the amendment removes.
   */
  check('⚠️ …`onboarded` is set on BOTH roads that make it true (sign-in confirmed · signed out)',
    accountSrc.includes('await markOnboarded();')
      && (accountSrc.match(/await markOnboarded\(\);/g) ?? []).length === 2);
  check('⚠️ …and it is CLEARED only by the delete, BEFORE the re-mint',
    deleteSrc.includes('await clearOnboarded()')
      && deleteSrc.indexOf('await clearOnboarded()') < deleteSrc.indexOf('await resetIdentity()'));
  // ⚠️ POSITIVE CONTROL — `signOutAccount` must not be the ONLY setter: an account link is the other.
  check('⚠️ guard: the two `markOnboarded` calls are not both in the sign-out',
    (signOutFn.match(/markOnboarded/g) ?? []).length === 1);

  check('⚠️⚠️ SIGN OUT does NOT mint a replacement anonymous identity (Amendment 2)',
    !signOutFn.includes('ensureAnonymousSession')
      && !signOutFn.includes('signInAnonymously'));

  /**
   * ⚠️ **And the SIGN-OUT ROUTE is the WALL, not the shrine.** Sending a signed-out device to `/` renders a
   * shrine whose every panel is empty over reads that answer `42501` — the screen looks fine and is a lie.
   */
  check('⚠️ …and the screen lands on the SIGN-IN WALL, not the shrine',
    signOutSrc.includes('router.replace(ACCOUNT_ROUTE)'));

  check('⚠️ the BOOTSTRAP is the one place the rule lives, and it reads the ONBOARDED record',
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'session.ts'), 'utf8')
      .includes('planBootstrap(') &&
      readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'session.ts'), 'utf8')
        .includes('readOnboarded()'));

  check('⚠️ the ROOT GATE redirects on `sign_in_required` ALONE and exempts the account screen',
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', '_layout.tsx'), 'utf8')
      .match(/result\.reason === SIGN_IN_REQUIRED/g)?.length === 1
      && readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', '_layout.tsx'), 'utf8')
        .includes('pathname !== ACCOUNT_ROUTE'));

  /**
   * ⚠️ **THE DELETE PATH IS NOW ORDER-DEPENDENT, and nothing else can see it.** `resetIdentity()` ends by
   * ensuring a session, and under Amendment 2 that only MINTS while the device is not yet past onboarding —
   * so the record must be cleared BEFORE it, or "delete everything" would sign out and then demand a sign-in
   * instead of returning the device to its demo. The order is a fact about the source, so it is asserted here.
   * ⚠️ **It compares the `await` CALLS, not the words** — the first version of this check was defeated by its
   * own explanatory comment, which named `resetIdentity()` a few lines above the call and made `indexOf`
   * answer with the comment's position. A gate that a comment can satisfy is not a gate.
   */
  check('⚠️⚠️ the DELETE clears BOTH device records BEFORE re-minting — or it dead-ends at the wall',
    deleteSrc.indexOf('await clearFirstRun()') >= 0
      && deleteSrc.indexOf('await clearOnboarded()') >= 0
      && deleteSrc.indexOf('await clearFirstRun()') < deleteSrc.indexOf('await resetIdentity()')
      && deleteSrc.indexOf('await clearOnboarded()') < deleteSrc.indexOf('await resetIdentity()'));

  check('⚠️ a failed sign-out is REPORTED, never swallowed — and the screen says so',
    signOutFn.includes('if (error) return { ok: false')
      && signOutSrc.includes("t('settings.signOutFailed')"));

  check('⚠️⚠️ …and SIGNING OUT ERASES NOTHING — no delete, and no reopening of the anonymous window',
    signOutSrc.length > 0
      && !signOutSrc.includes('clearFirstRun')
      && !signOutSrc.includes('clearOnboarded')
      && !signOutSrc.includes('deleteMyData'));

  /**
   * ⚠️ POSITIVE CONTROLS — every assertion above is an exact `includes`/`!includes`, so each is vacuous if its
   * slicer matched NOTHING. These prove the slicers bite: `runDelete` IS found and DOES contain the
   * `clearFirstRun` the sign-out is checked for not having, and `signOutAccount` is the SIGN-OUT — not the
   * upgrade, so it must not call `updateUser`.
   */
  check('⚠️ guard: the slicers find runDelete + its clearFirstRun, and signOutAccount + its scope',
    deleteSrc.length > 0 && deleteSrc.includes('clearFirstRun')
      && signOutFn.length > 0 && !signOutFn.includes('updateUser'));

  /**
   * ⚠️ **The two `/account` constants must agree.** `tutorial.ts` keeps its own copy so the pure tutorial
   * module stays import-free; the wall uses `account-flow.ts`'s. If they drift, the demo would hand off to
   * one path while the gate exempted another — and the gate would loop.
   */
  check('⚠️ the wall\'s ACCOUNT_ROUTE and the tutorial\'s hand-off name the SAME screen',
    ACCOUNT_ROUTE === '/account' && ACCOUNT_ROUTE === AFTER_TUTORIAL_ROUTE);

  /**
   * ⚠️⚠️ **THE WALL'S SECOND DEFECT, found on glass minutes after the first** (2026-11-08). Signing out
   * landed correctly on `/account` — and the screen opened on **"Create your account"**, whose road is the
   * in-place UPGRADE (`updateUser`) and therefore needs an **anonymous session a signed-out device does not
   * have**. ⚠️ The tap would have failed with the provider's *"not authenticated"*. So the ROAD is now chosen
   * by the SESSION, and the refusal is turned into "sign in" rather than printed.
   */
  check('⚠️ sign-up is REFUSED by name when there is no anonymous session to upgrade',
    meansSignInInstead('signUp', NO_ANONYMOUS_SESSION) === true
      && meansSignInInstead('signIn', NO_ANONYMOUS_SESSION) === false);
  check('⚠️ …and the DEVICE half refuses it before the provider can answer "not authenticated"',
    accountSrc.includes('if (mode === \'signUp\' && !(await isAnonymousSession()))'));
  const accountScreenSrc = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'account.tsx'), 'utf8');
  check('⚠️ …and the WALL opens on sign IN, and does not offer "create" it cannot complete',
    accountScreenSrc.includes('if (!yes) setMode(\'signIn\')')
      && accountScreenSrc.includes("mode === 'signUp' || anonymous !== false"));
  // ⚠️ POSITIVE CONTROL — the mode default must still be `signUp` for the FIRST-RUN road, or the upgrade
  // (ADR-004 rule 4) would never be offered where it is the right answer.
  /**
   * ⚠️⚠️ **THE EMAIL MUST OFFER WHAT WORKS, AND ONLY THAT** (2026-11-08). Both templates used to carry
   * `<a href="{{ .ConfirmationURL }}">…one tap…</a>`, and **a player tapped it and hit the Site URL in a
   * browser.** ⚠️ Three things are missing and all three are needed: no `emailRedirectTo` in
   * `sendAccountCode`, no handler for the returned `#access_token=…`, and no hosted Redirect-URL allowlist.
   * ⚠️ **A link that cannot do what it promises is worse than an absent one** — the rule this project
   * already applies to dead rows and dead toggles. The code is what works, so the code is what ships.
   */
  const TEMPLATE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'supabase', 'templates');
  /**
   * ⚠️ **HTML COMMENTS ARE STRIPPED FIRST, and that is not tidiness.** The note that explains WHY the link is
   * gone has to name `{{ .ConfirmationURL }}` — so a raw `includes` would fail on the very file that fixed it.
   * ⚠️ This is the second time in two sessions that a gate read the *prose* instead of the *code*; the rule is
   * now: **assert on what renders, not on what explains.**
   */
  const bodyOf = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, '');
  const templates = ['magic_link.html', 'email_change.html'].map((f) => ({
    name: f,
    body: bodyOf(readFileSync(join(TEMPLATE_DIR, f), 'utf8')),
  }));
  check('⚠️⚠️ both email templates carry the SIX-DIGIT CODE (`{{ .Token }}`)',
    templates.every((t) => t.body.includes('{{ .Token }}')));
  check('⚠️⚠️ …and NEITHER carries a one-tap link the app cannot receive',
    templates.every((t) => !t.body.includes('{{ .ConfirmationURL }}')),
    'the app has no emailRedirectTo, no callback handler and no hosted allowlist — doc 24 §6');
  /**
   * ⚠️ **BOTH LANGUAGES IN EVERY EMAIL** (owner, 2026-11-08): *"supabase can't change it per recipient just
   * include both in the email templates."* ⚠️ GoTrue renders ONE template for every recipient — there is no
   * per-user locale — so a single-language email guesses, and gets it wrong for half the audience. ⚠️ And the
   * **code appears ONCE**: two code blocks would make a reader wonder which one is theirs.
   */
  check('⚠️⚠️ both templates carry BOTH languages (GoTrue cannot switch per recipient)',
    templates.every((t) => /[\u4e00-\u9fff]/.test(t.body) && /[A-Za-z]{4,}/.test(t.body)));
  check('⚠️ …and the CODE appears exactly once, described twice — never two codes',
    templates.every((t) => (t.body.match(/\{\{ \.Token \}\}/g) ?? []).length === 1));
  // ⚠️ POSITIVE CONTROL — a monolingual body must FAIL the both-languages check, or it passes on any text.
  check('⚠️ guard: an English-only body WOULD fail the both-languages check',
    !(/[\u4e00-\u9fff]/.test('<p>The code expires in 1 hour</p>')));
  // ⚠️ POSITIVE CONTROL — the detector must be able to SEE a link, or "no link" passes for the wrong reason.
  check('⚠️ guard: the same detector DOES find a link when one is present in the body',
    bodyOf('<a href="{{ .ConfirmationURL }}">x</a>').includes('{{ .ConfirmationURL }}'));
  check('…and `emailRedirectTo` is not wired anywhere, which is WHY the link is withheld',
    !accountSrc.includes('emailRedirectTo'));

  /**
   * ⚠️⚠️ **TWO BUGS THE OWNER FOUND ON GLASS, 2026-11-08 — both in the SIGN-IN road, both invisible to every
   * gate that existed.**
   *
   * 1. *"when i used the 'resend the code' then 'wrong email? edit' it prevents me from logging in with the
   *    same email again."* — ⚠️ `signInWithOtp` answers **429** when the address was mailed moments ago. That
   *    reason fell through to `account.genericIssue`, so a **temporary** refusal read as a broken sign-in.
   * 2. *"After i re-login, it asked me to create or join a clan again, so i created the same clan, then the
   *    tablet i create was still there."* — ⚠️ the account data was PERFECT and the **handoff** was wrong:
   *    `confirm()` sent **everyone** to the first-run fork.
   */
  check('⚠️⚠️ a 429 on the EMAIL step says WAIT — it does not read as a broken sign-in',
    issueKeyFor('rate_limited') === 'account.tooMany');
  // ⚠️ POSITIVE CONTROL — on the CODE step a 429 comes from a different limiter, so it must NOT borrow the
  // "we just mailed you" sentence. This is the same step-based discipline `codeWrong` relies on.
  check('⚠️ …and a 429 on the CODE step does NOT claim a code was just sent',
    issueKeyFor('rate_limited', 'code') === 'account.codeWrong');
  check('⚠️⚠️ a RETURNING user with a clan goes to the SHRINE, not the first-run fork',
    routeAfterAccount(true) === '/');
  check('⚠️ …but a clan-less user still gets the fork, and so does an UNCHECKED one',
    routeAfterAccount(false) === AFTER_ACCOUNT_ROUTE
      && routeAfterAccount(null) === AFTER_ACCOUNT_ROUTE);
  // ⚠️ POSITIVE CONTROL — the two branches must actually differ, or the function is a constant.
  check('⚠️ guard: `routeAfterAccount` is not a constant',
    routeAfterAccount(true) !== routeAfterAccount(false));
  check('⚠️ …and the SCREEN makes the clan check rather than routing blind',
    accountScreenSrc.includes('await myClans()')
      && accountScreenSrc.includes('routeAfterAccount(')
      && !accountScreenSrc.includes("router.replace(AFTER_ACCOUNT_ROUTE)"));
  check('⚠️ …and a 429 RE-ARMS the resend countdown instead of re-offering a button that will fail',
    accountScreenSrc.includes("if (res.reason === 'rate_limited')")
      && accountScreenSrc.includes('setSecondsLeft(RESEND_SECONDS);\n        setIssue(issueKeyFor(res.reason));'));

  /**
   * ⚠️⚠️ **THE CLAN MODEL IS A PRODUCT RULE, AND THE SCHEMA IS WHERE IT CAN BE BROKEN IN SILENCE**
   * (PM, 2026-11-08): *"Clans and accounts are allowed to have duplicate names… the Clans we should have a
   * UUID… It is ok for someone to be part of multiple clans."*
   * ⚠️ Nothing would have caught a later `unique (name)` or `unique (user_id)`: the app would simply stop
   * allowing what doc 15 §2.1 and §5.2 promise, and every screen would keep rendering. So the **SHAPE** is
   * asserted — a migration that narrows it now has to delete a check, deliberately.
   */
  const SCHEMA_SQL = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'supabase', 'migrations', '20261003085500_slice_schema.sql'),
    'utf8');
  const tableDdl = (sql: string, name: string): string => {
    const at = sql.indexOf(`create table public.${name} (`);
    if (at < 0) return '';
    const end = sql.indexOf('\n);', at);
    return end < 0 ? '' : sql.slice(at, end);
  };
  const clansDdl = tableDdl(SCHEMA_SQL, 'clans');
  const membersDdl = tableDdl(SCHEMA_SQL, 'clan_members');
  const UNIQUE_NAME = /unique\s*\(\s*(?:lower\(\s*)?name\s*\)?/i;
  const UNIQUE_USER = /unique\s*\(\s*user_id\s*\)/i;

  check('⚠️ a CLAN is identified by a UUID — not by its name',
    clansDdl.includes('id') && /id\s+uuid\s+primary key/i.test(clansDdl));
  check('⚠️⚠️ …and its NAME may duplicate: no `unique` on the name, at column or table level',
    clansDdl.length > 0
      && !clansDdl.split('\n').filter((l) => /\bname\b/.test(l)).join(' ').match(/unique/i)
      && !UNIQUE_NAME.test(SCHEMA_SQL));
  check('⚠️⚠️ …and one person may belong to SEVERAL clans: membership is keyed by (clan_id, user_id)',
    /primary key \(clan_id, user_id\)/i.test(membersDdl) && !UNIQUE_USER.test(SCHEMA_SQL));
  // ⚠️ POSITIVE CONTROLS — the two detectors must be able to SEE the constraint they forbid, or "no unique"
  // passes for the wrong reason. This is the same discipline as every other absence-check here.
  check('⚠️ guard: the detectors DO fire on the constraints they forbid',
    UNIQUE_NAME.test('constraint x unique (name)') && UNIQUE_USER.test('unique (user_id)')
      && !UNIQUE_USER.test('unique (user_id, seq)'));

  /**
   * ⚠️⚠️ **`.easignore` REPLACES `.gitignore` FOR EAS UPLOADS** (S79g, 2026-11-08). ⚠️ So every secret the
   * `.gitignore` was quietly protecting becomes **uploadable** the moment that file exists — and **nothing
   * fails**: the build succeeds and the key has been posted to a build server. ⚠️ Measured: the file took the
   * archive from **178 MB → 5.5 MB** while keeping every secret out, verified with
   * `rsync --exclude-from=.easignore` in both directions.
   */
  const EASIGNORE_RULES = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.easignore'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
  check('⚠️⚠️ `.easignore` still excludes `.env` — the rule that replaced `.gitignore`',
    EASIGNORE_RULES.includes('.env'));
  check('⚠️ …and the other two secret vectors: `supabase/.temp/` (pooler URL) and `node_modules/`',
    EASIGNORE_RULES.includes('supabase/.temp/') && EASIGNORE_RULES.includes('node_modules/'));
  // ⚠️ A `!` rule can put a secret BACK. The one legitimate un-ignore is `.env.example`, which holds no key.
  check('⚠️ …and no `!` rule re-includes a real `.env`',
    !EASIGNORE_RULES.some((l) => l.startsWith('!') && /\.env(?!\.example)/.test(l)));
  /**
   * ⚠️⚠️ **AN UNANCHORED `android/` MATCHES AT ANY DEPTH — AND THIS REPO HAS A LOCAL EXPO MODULE.**
   * Measured 2026-11-08: `.easignore` carried bare `android/` and `ios/`, which silently stripped
   * `modules/zoom-range/android` and `/ios` — the NATIVE SOURCE of a real module — out of every build
   * archive. ⚠️ **`git` never saw it** (`.gitignore` has no such rule), so the tree looked clean; the only
   * thing that noticed was **`expo-doctor`'s "common project setup issues" check**, which failed CI.
   * ⚠️ So the rule must be `/android/` and `/ios/`: the generated ROOT trees only.
   */
  const BARE_NATIVE = EASIGNORE_RULES.filter((l) => /^(android|ios)\/?$/.test(l));
  check('⚠️⚠️ `.easignore` anchors `/android/` and `/ios/` — a bare one strips a local module\'s native source',
    BARE_NATIVE.length === 0
      && EASIGNORE_RULES.includes('/android/')
      && EASIGNORE_RULES.includes('/ios/'),
    `unanchored: ${BARE_NATIVE.join(', ')}`);
  // ⚠️ POSITIVE CONTROL — the detector must fire on the unanchored form, or "none found" is vacuous.
  check('⚠️ guard: the unanchored-native detector WOULD fire on a bare `android/`',
    ['android/', 'ios', '/android/'].filter((l) => /^(android|ios)\/?$/.test(l)).length === 2);
  // ⚠️ And the check is about something REAL: this repo does carry a local module with native dirs.
  check('⚠️ …and that matters because a local Expo module with native dirs is present',
    existsSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'modules', 'zoom-range', 'android'))
      && existsSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'modules', 'zoom-range', 'ios')));
  // ⚠️ POSITIVE CONTROL — that detector must fire on an un-ignore of `.env`, or "no bad rule" is vacuous.
  check('⚠️ guard: the un-ignore detector WOULD fire on `!.env`',
    /\.env(?!\.example)/.test('!.env'));

  /**
   * ⚠️ **SCRUM-214(A) IS DECIDED, NOT OMITTED** (owner, 2026-11-08): *"Profile should be a User Profile as we
   * already have a Clan page where the Clan details are shown."* ⚠️ So the sign-up asks for **no family name** —
   * a family name is a **clan** concept, named on the Clan page — and `profiles.display_label` is **not** the
   * place for it: it is the auto-generated **league pseudonym**, *"NEVER the ancestor name"* (doc 13 §4).
   * ⚠️ The check exists so the board's field cannot reappear **silently**, and so the reason stays attached.
   */
  check('⚠️ SCRUM-214(A) — sign-up asks for NO family name, and the screen records why',
    !accountScreenSrc.includes('account-name')
      && accountScreenSrc.includes('DECIDED 2026-11-08 (SCRUM-214(A))'));

  /**
   * ⚠️⚠️ **THE USER'S OWN NAME** (SCRUM-214(A) **option B**, owner 2026-11-08). ⚠️ The point of the feature is
   * that a person's name is **theirs** — so it gets its OWN column and `display_label` (the league pseudonym,
   * doc 13 §4) is **never written by the client**. ⚠️ And it must never be `unique`: duplicate account names are
   * allowed, because the identity is `user_id`.
   */
  check('⚠️ a name is required and bounded — 1..24 after trimming, and a blank is not a name',
    chosenNameProblem('') === 'empty'
      && chosenNameProblem('    ') === 'empty'
      && chosenNameProblem('A') === null
      && chosenNameProblem('A'.repeat(24)) === null
      && chosenNameProblem('A'.repeat(25)) === 'too_long');
  // ⚠️ POSITIVE CONTROL — trimming is what makes `"  Gwee  "` legal at the limit; without it, padding decides.
  check('⚠️ guard: padding does not push a legal name over the limit',
    chosenNameProblem(`  ${'A'.repeat(24)}  `) === null && normaliseChosenName('  Gwee  ') === 'Gwee');

  /**
   * ⚠️⚠️ **THE ONCE-A-WEEK LIMIT — THE DISPLAY HALF** (owner, 2026-11-08 · SCRUM-223).
   *
   * ⚠️ The DATABASE is the authority (`enforce_name_change_limit`); this rule only decides whether the row
   * reads as editable, so the screen never offers a control the database will refuse. ⚠️ The cases that matter
   * are the BOUNDARIES, and the one that would strand somebody: a malformed timestamp must FAIL OPEN, because
   * a display bug must never lock a person out.
   */
  const DAY = DAY_MS;
  const T0 = Date.parse('2026-11-08T00:00:00.000Z');
  const iso = (ms: number) => new Date(ms).toISOString();
  check('⚠️ a name never changed is editable, and a fresh change is not',
    nameChangeCooldown(null, T0).allowed
      && nameChangeCooldown(iso(T0), T0).allowed === false);
  check('⚠️ the window is 7 days — allowed one millisecond after it, refused one millisecond before',
    nameChangeCooldown(iso(T0), T0 + 7 * DAY - 1).allowed === false
      && nameChangeCooldown(iso(T0), T0 + 7 * DAY).allowed === true
      && nameChangeCooldown(iso(T0), T0 + 7 * DAY + 1).allowed === true);
  // ⚠️ Rounded UP: "in 0 days" would read as allowed, which is exactly wrong at 6 days 1 hour.
  check('⚠️ the wait is reported in whole days, ROUNDED UP (never "0 days" while still locked)',
    nameChangeCooldown(iso(T0), T0 + 6 * DAY + 23 * 60 * 60 * 1000).daysRemaining === 1
      && nameChangeCooldown(iso(T0), T0 + 1 * DAY).daysRemaining === 6
      && nameChangeCooldown(iso(T0), T0 + 7 * DAY).daysRemaining === 0);
  check('⚠️⚠️ a malformed timestamp FAILS OPEN — a display bug must not lock anyone out',
    nameChangeCooldown('not-a-date', T0).allowed && nameChangeCooldown('', T0).allowed);
  // ⚠️ POSITIVE CONTROL — the boundary check above is only meaningful if the window is not trivially large/small.
  check('⚠️ guard: the interval is exactly 7 days, not a week-ish guess',
    NAME_CHANGE_INTERVAL_DAYS === 7 && NAME_CHANGE_INTERVAL_MS === 7 * DAY_MS);

  /**
   * ⚠️⚠️ **A BARE `{placeholder}` RENDERS LITERALLY, AND THE OWNER FOUND IT** (2026-11-08: *"i dont see one when
   * i go to change the name"* — the sheet read *"once every {days} days"*).
   *
   * The app uses **`i18n-js`**, whose interpolation syntax is `%{name}` — so my `{days}` was never substituted.
   * ⚠️ **Nothing could see it**: `tsc` is happy, the key existed in both locales, and the string WAS rendered —
   * it just read as braces. ⚠️ So this asserts the syntax across EVERY message in BOTH locales, not just the ones
   * in this feature, because the next author will make the same mistake.
   */
  const barePlaceholders = (locale: Record<string, string>, name: string): string[] =>
    Object.entries(locale)
      .filter(([, v]) => typeof v === 'string' && /(?<!%)\{[A-Za-z_]/.test(v))
      .map(([k]) => `${name}:${k}`);
  const bare = [...barePlaceholders(MESSAGES.en, 'en'), ...barePlaceholders(MESSAGES.zh, 'zh')];
  check('⚠️⚠️ no message uses a bare `{placeholder}` — i18n-js only substitutes `%{name}`',
    bare.length === 0, bare.join(', '));
  // ⚠️ POSITIVE CONTROL — the detector must fire on the exact mistake that shipped, or "none found" is vacuous.
  check('⚠️ guard: the placeholder detector WOULD catch the `{days}` that shipped',
    barePlaceholders({ probe: 'once every {days} days' }, 'probe').length === 1
      && barePlaceholders({ probe: 'once every %{days} days' }, 'probe').length === 0);

  /**
   * ⚠️⚠️ **AND THE SYNTAX IS NOT THE BEHAVIOUR — THIS RENDERS EVERY `%{…}` MESSAGE THROUGH THE APP'S OWN
   * INSTANCE.** ⚠️ The syntax check above would pass on a table that the instance cannot resolve, and a dotted key
   * used to do exactly that (`[missing "en.ritual.cannotPrepare" translation]`, SCRUM-53/64 — the reason
   * `defaultSeparator` is `\u0000`). ⚠️ So this asks the library, not the source: substitute every declared
   * placeholder with a number and fail if any `{…}` survives or a key does not resolve.
   */
  const localeBefore = activeLocale();
  const unresolved: string[] = [];
  for (const loc of ['en', 'zh'] as const) {
    setLocale(loc);
    for (const [key, value] of Object.entries(MESSAGES[loc])) {
      if (typeof value !== 'string' || !value.includes('%{')) continue;
      const vars: Record<string, string> = {};
      for (const m of value.matchAll(/%\{([A-Za-z_]\w*)\}/g)) vars[m[1]] = '7';
      const rendered = t(key, vars);
      if (rendered.includes('[missing') || /\{[A-Za-z_]/.test(rendered)) unresolved.push(`${loc}:${key}`);
    }
  }
  setLocale(localeBefore);
  check('⚠️⚠️ every `%{…}` message really interpolates through the app instance — no raw braces, no missing key',
    unresolved.length === 0, unresolved.join(', '));
  // ⚠️ POSITIVE CONTROL — the sweep must be able to fail; `7` days is the copy under test.
  check('⚠️ guard: the interpolation sweep finds the limit copy and it reads as a sentence',
    (() => {
      const before = activeLocale();
      setLocale('en');
      const out = t('profile.nameLimitNote', { days: '7' });
      setLocale(before);
      return out === 'You can change your name once every 7 days.';
    })());

  /**
   * ⚠️ **AND THE LIMIT MUST BE VISIBLE IN THE SHEET, NOT JUST TRANSLATED.** ⚠️ The first version put the notice
   * inside the hint paragraph, where it read as boilerplate. This reads the RENDERED element (the same lesson as
   * `AppMark`: assert on what draws, not on what is declared).
   */
  const PROFILE_SCREEN_SRC = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'profile.tsx'),
    'utf8',
  );
  check('⚠️⚠️ the weekly limit is RENDERED as its own notice in the name sheet',
    PROFILE_SCREEN_SRC.includes('testID="profile-name-limit"')
      && /t\('profile\.nameLimitNote',\s*\{\s*days:/.test(PROFILE_SCREEN_SRC));
  check('⚠️ …and both locales carry it with the `%{days}` placeholder',
    MESSAGES.en['profile.nameLimitNote']?.includes('%{days}') === true
      && MESSAGES.zh['profile.nameLimitNote']?.includes('%{days}') === true);
  // ⚠️ POSITIVE CONTROL — a hardcoded sentence would pass a "does it exist" check but drift from the constant.
  check('⚠️ guard: the notice takes the interval as a PARAMETER, so the copy cannot disagree with the rule',
    !/'profile\.nameLimitNote': '[^']*\b7\b/.test(readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'i18n.ts'), 'utf8')));


  const NAME_MIGRATION = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'supabase', 'migrations', '20261108120000_profile_chosen_name.sql'),
    'utf8');
  check('⚠️ the column is NULLABLE (every existing account has no name yet) and bounded 1..24',
    /chosen_name\s+text/i.test(NAME_MIGRATION) && /between 1 and 24/i.test(NAME_MIGRATION));
  check('⚠️⚠️ …and it is NOT unique — duplicate account names are allowed (identity is user_id)',
    !/unique/i.test(NAME_MIGRATION.replace(/--.*$/gm, '')));

  /**
   * ⚠️⚠️ **THE MIGRATION THAT MAKES THE NAME AUTOMATIC** (SCRUM-223). Three things in it are load-bearing and
   * invisible at runtime when wrong, so each gets its own assertion:
   *   1. the derivation function exists and clamps to the SAME 24 the column checks;
   *   2. ⚠️ the backfill runs BEFORE the limit trigger is created — after it, every existing account would be
   *      locked out of changing a name it never chose;
   *   3. ⚠️ there is a trigger on **auth.users UPDATE**, not just the insert path: this app signs people in
   *      anonymously and attaches the email LATER, so `handle_new_user` never sees it (ADR-004).
   */
  const LIMIT_MIGRATION = readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '..', '..', '..',
      'supabase', 'migrations', '20261108130000_profile_name_default_and_weekly_limit.sql',
    ),
    'utf8',
  );
  const SQL_ONLY = LIMIT_MIGRATION.replace(/--.*$/gm, '');
  check('⚠️ the derivation exists and clamps to the same 24 the column enforces',
    /create or replace function public\.simplified_name_from_email/i.test(SQL_ONLY)
      && /left\(candidate, 24\)/i.test(SQL_ONLY));
  check('⚠️⚠️ the BACKFILL runs before the limit trigger — else a name nobody chose costs a week',
    SQL_ONLY.indexOf('update public.profiles p') < SQL_ONLY.indexOf('create trigger enforce_name_change_limit')
      && SQL_ONLY.indexOf('update public.profiles p') > -1);
  check('⚠️⚠️ the limit refuses an early change and OWNS the timestamp (a client PATCH cannot reset it)',
    /raise exception 'name_change_too_soon'/i.test(SQL_ONLY)
      && /new\.name_changed_at := old\.name_changed_at/i.test(SQL_ONLY)
      && /interval '7 days'/i.test(SQL_ONLY));
  check('⚠️⚠️ the default is applied when the EMAIL ARRIVES, not only at sign-up (the anonymous upgrade)',
    /after update of email on auth\.users/i.test(SQL_ONLY)
      && /joss\.name_defaulted/i.test(SQL_ONLY)
      && /and chosen_name is null/i.test(SQL_ONLY));
  // ⚠️ POSITIVE CONTROL — a derived name is not a choice, so the default must not start the 7-day clock.
  check('⚠️ guard: a SERVER-SET default is excluded from the cooldown, an INSERT starts no clock',
    /if tg_op = 'INSERT' then\s*\n\s*new\.name_changed_at := null/i.test(SQL_ONLY)
      && /coalesce\(current_setting\('joss\.name_defaulted', true\), 'off'\) = 'on'/i.test(SQL_ONLY));
  /**
   * ⚠️ **THE PRIVACY LINE.** `display_label` is auto-generated by `pseudonym_for()` on sign-in and its own table
   * comment says *"NEVER the ancestor name"* (doc 13 §4). ⚠️ So no client file may write it — a single
   * `.update({ display_label })` would put a real identity into a privacy device, and nothing else would notice.
   */
  const CLIENT_FILES = ['app/account.tsx', 'app/profile.tsx', 'lib/account.ts', 'lib/user-profile.ts', 'lib/account-api.ts'];
  check('⚠️⚠️ …and NO client file writes `display_label` — it is the league pseudonym, never a name',
    CLIENT_FILES.every((f) => {
      const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', f), 'utf8');
      return !/display_label\s*:/.test(codeOnly(src));
    }));
  check('guard: the display_label gate reads code, so a URL literal on the line cannot hide a write',
    /display_label\s*:/.test(codeOnly("const _u = 'https://x'; const _bad = { display_label: 'real name' };"))
      && !/display_label\s*:/.test(codeOnly("const _u = 'https://x'; const _ok = { display_name: 'x' };")));
  check('⚠️ …and the PROFILE screen is user-scoped: the clan name/role block is gone from its header',
    !accountScreenSrc.includes('profile-clan')
      && !readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'profile.tsx'), 'utf8')
        .includes('testID="profile-clan"'));
  check('…and every new name string exists in BOTH locales',
    ['profile.namePrompt', 'profile.nameRow', 'profile.nameNotSet', 'profile.nameHint', 'profile.namePlaceholder',
      'profile.nameSave', 'profile.nameSaving', 'profile.nameEmpty', 'profile.nameTooLong', 'profile.nameFailed']
      .every((k) => MESSAGES.en[k] !== undefined && MESSAGES.zh[k] !== undefined));

  /**
   * ⚠️⚠️ **THE LAUNCHER ICON AND SPLASH WERE EXPO'S DEFAULTS UNTIL 2026-11-08.** `app.json` pointed at the
   * template's assets and its `adaptiveIcon.backgroundColor` was **`#E6F4FE`** — Expo's starter blue — so the
   * installed APK showed a generic icon while the design sat in Penpot (`ICON · app mark + tile`,
   * `EN · 0 ZH · 0 Splash`). ⚠️ A default is not a decision: nothing failed, which is why it survived to an
   * APK. These checks read the PNG headers (no image library needed) and the wiring that points at them.
   */
  const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'assets');
  const pngInfo = (file: string): { w: number; h: number; colourType: number } | null => {
    try {
      const d = readFileSync(join(ASSETS, file)).subarray(0, 33);
      return { w: d.readUInt32BE(16), h: d.readUInt32BE(20), colourType: d[25] };
    } catch {
      return null;
    }
  };
  const iconPng = pngInfo('icon.png');
  const fgPng = pngInfo('android-icon-foreground.png');
  const monoPng = pngInfo('android-icon-monochrome.png');
  const splashPng = pngInfo('splash-icon.png');

  check('⚠️ the launcher icon is 1024×1024 and OPAQUE (colour type 2 — Play rejects an alpha source)',
    iconPng !== null && iconPng.w === 1024 && iconPng.h === 1024 && iconPng.colourType === 2);
  check('⚠️ the adaptive foreground is 1024² with ALPHA, and the monochrome layer exists too',
    fgPng !== null && fgPng.w === 1024 && fgPng.colourType === 6
      && monoPng !== null && monoPng.w === 1024 && monoPng.colourType === 6);
  check('⚠️ the splash art is present and small enough to sit at the board\'s 190 px',
    splashPng !== null && splashPng.w >= 190);

  const APP_JSON = JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'app.json'), 'utf8')).expo;
  const adaptive = APP_JSON.android?.adaptiveIcon ?? {};
  const splashPlugin = (APP_JSON.plugins ?? []).find(
    (p: unknown) => Array.isArray(p) && p[0] === 'expo-splash-screen') as [string, Record<string, unknown>] | undefined;

  // ⚠️ THE LINE THAT CATCHES THE REVERT: #E6F4FE is Expo's starter blue, not this product's paper.
  check('⚠️⚠️ the adaptive background is the app\'s PAPER (#F5F0E8), not Expo\'s default #E6F4FE',
    String(adaptive.backgroundColor).toUpperCase() === '#F5F0E8');
  check('⚠️ …and the icon/foreground/monochrome paths are the generated ones, not the template\'s names left over',
    APP_JSON.icon === './assets/icon.png'
      && adaptive.foregroundImage === './assets/android-icon-foreground.png'
      && adaptive.monochromeImage === './assets/android-icon-monochrome.png');
  // ⚠️ The splash colours are the BOARD's: #1b1613 ground, a 190 px mark — not invented values.
  check('⚠️⚠️ the splash is configured from the boards — #1b1613 ground, a 190 px mark',
    splashPlugin !== undefined
      && String(splashPlugin[1].backgroundColor).toLowerCase() === '#1b1613'
      && splashPlugin[1].imageWidth === 190
      && splashPlugin[1].image === './assets/splash-icon.png');
  // ⚠️ The source art is kept in the repo, so a future size can be regenerated instead of re-traced.
  check('⚠️ the mark is kept as SVG — the icon was generated from it, not hand-drawn',
    ['app-mark.svg', 'app-mark-on-dark.svg'].every((f) => existsSync(join(ASSETS, f))));

  /**
   * ⚠️⚠️ **THE IN-APP MARK MUST KEEP THE BOARD'S STROKE-TO-EDGE RATIO — the ratio is the invariant, the
   * raw numbers are not.** Measured 2026-11-08: `AppMark` in `header-art.tsx` used the board's
   * `strokeWidth` **8 · 9 · 5** verbatim inside a **53.012** box, while the board draws them in **170** —
   * so at any shared rendered size the tablet's border was **22.9%** of its own edge instead of **9.0%**.
   * ⚠️ It rendered as a **black slab** (the gold was swallowed), and it survived because nothing compared
   * the two coordinate systems: the x/y/width/height had been scaled correctly, so the file *looked* right.
   *
   * ✅ So this evaluates the **expressions** `AppMark` actually renders (not the comment prose) and compares
   * each stroke to its own shape's edge, then to the board's ratio. ⚠️ Reverting to a literal `8` fails here
   * even though it is numerically the board's own number — that is the whole point.
   */
  const BOARD_MARK_SVG = readFileSync(join(ASSETS, 'app-mark.svg'), 'utf8');
  // ⚠️ Resolved the same way `ASSETS` is, never through a path constant that only some functions scope.
  const HEADER_ART_TSX = readFileSync(
    join(ASSETS, '..', 'src', 'components', 'home', 'header-art.tsx'),
    'utf8',
  );
  // The board's three stroked shapes, as [shape edge, stroke width] — the diamond's edge from its own path.
  const boardPairs = [
    (() => {
      const m = /<rect x="40\.8"[^>]*width="([\d.]+)"[^>]*stroke-width="([\d.]+)"/.exec(BOARD_MARK_SVG);
      return m ? [Number(m[1]), Number(m[2])] : null;
    })(),
    (() => {
      const m = /<rect x="62\.9"[^>]*width="([\d.]+)"[^>]*stroke-width="([\d.]+)"/.exec(BOARD_MARK_SVG);
      return m ? [Number(m[1]), Number(m[2])] : null;
    })(),
    (() => {
      const m = /d="M73\.1,85L85,73\.1L([\d.]+),85[^"]*" fill="#f0c75e" stroke="#1a1a1a" stroke-width="([\d.]+)"/.exec(
        BOARD_MARK_SVG,
      );
      // the diamond's edge = its x span: 73.1 -> the captured far corner (96.9) = 23.8
      return m ? [Number(m[1]) - 73.1, Number(m[2])] : null;
    })(),
  ];
  check('⚠️ the board mark parses into 3 stroked shapes — the ratio comparison has a real reference',
    boardPairs.every((p) => p !== null && p[0] > 0 && p[1] > 0), JSON.stringify(boardPairs));

  // ⚠️ Evaluate what the component RENDERS: the `strokeWidth={…}` on each element, plus the constants it
  // may reference. ⚠️ Reading only the `const` declarations was the first attempt and it was **wrong** —
  // a fault test that replaced `strokeWidth={TABLET_STROKE}` with the literal `8` left the constants
  // pristine and the gate green while the app drew a slab. Assert on the element, never on the declaration.
  const MARK_ENV = [...HEADER_ART_TSX.matchAll(/const ([A-Z][A-Z_]+) = ([^;]+);/g)]
    .map(([, name, expr]) => `const ${name} = ${expr};`)
    .join('\n')
    // MARK_SCALE references both of its operands as bare numbers already, so the definitions evaluate in order.
    .replace(/const MARK_SCALE = ([\d.]+) \/ ([\d.]+);/, (_m, a, b) => `const MARK_SCALE = ${Number(a) / Number(b)};`);
  const evalInEnv = (expr: string): number => {
    try {
      return Number(new Function(`${MARK_ENV}; return (${expr});`)());
    } catch {
      return NaN;
    }
  };
  const SCALE = evalInEnv('MARK_SCALE');
  // Split `AppMark`'s body into its rendered elements, then pair each stroke with its own shape's edge.
  const appMarkBody = /export function AppMark\(\)[\s\S]*?\n\}/.exec(HEADER_ART_TSX)?.[0] ?? '';
  const rendered = appMarkBody
    .split(/<(?:Rect|Path)/)
    .slice(1)
    .map((el) => {
      const sw = /strokeWidth=\{([^}]+)\}/.exec(el)?.[1];
      if (!sw) return null;
      const w = /width=\{([\d.]+)\}/.exec(el)?.[1];
      let edge = w ? Number(w) : NaN;
      if (!w) {
        // the diamond: its edge is the x span of its own path
        const xs = [...(/d="([^"]+)"/.exec(el)?.[1] ?? '').matchAll(/([\d.]+),([\d.]+)/g)].map((m) => Number(m[1]));
        if (xs.length) edge = Math.max(...xs) - Math.min(...xs);
      }
      return { sw: sw.trim(), stroke: evalInEnv(sw), edge };
    })
    .filter((e): e is { sw: string; stroke: number; edge: number } => e !== null);

  check('⚠️ `AppMark` renders 3 stroked shapes — the check reads the ELEMENTS, not the constants',
    rendered.length === 3 && rendered.every((r) => Number.isFinite(r.stroke) && r.edge > 0),
    JSON.stringify(rendered));

  const mismatch = rendered
    .map((r, i) => {
      const board = boardPairs[i];
      if (!board) return `pair${i}:nopair`;
      const want = board[1] / board[0];
      const got = r.stroke / r.edge;
      return Math.abs(want - got) / want > 0.01
        ? `pair${i} (${r.sw}): ${(got * 100).toFixed(1)}% of its edge vs board ${(want * 100).toFixed(1)}%`
        : null;
    })
    .filter(Boolean);
  check('⚠️⚠️ the in-app mark keeps the BOARD\'s stroke-to-edge ratio — a black slab is a ratio bug',
    mismatch.length === 0, mismatch.join(' · '));

  // ⚠️ POSITIVE CONTROL — the numbers that actually shipped must FAIL the comparison, or it proves nothing.
  const slabStrokes = [8, 9, 5]; // the unscaled literals, in the 53.012 box
  const slabViolations = slabStrokes.filter((s, i) => {
    const board = boardPairs[i];
    return board ? Math.abs(board[1] / board[0] - s / rendered[i].edge) / (board[1] / board[0]) > 0.01 : false;
  });
  check('⚠️ guard: the pre-fix slab (8 · 9 · 5 unscaled) WOULD fail the ratio check',
    slabViolations.length === 3, `violations=${slabViolations.length}/3`);
}

function featureFlagChecks(): void {
  section('44 · Client feature-flag read — cash rail + rewarded ads (SCRUM-299)');
  const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

  // ── the pure fail-closed parser ────────────────────────────────────────────
  const BOTH_ON = parseFeatureFlags({ cash_rail_enabled: true, rewarded_ads_enabled: true });
  const BOTH_OFF = parseFeatureFlags({ cash_rail_enabled: false, rewarded_ads_enabled: false });
  check('flagOn accepts only the boolean true',
    flagOn(true) === true && flagOn(false) === false && flagOn('true') === false
      && flagOn(1) === false && flagOn(null) === false && flagOn(undefined) === false);
  check('both JSON booleans true ⇒ both flags on', BOTH_ON.cashRail === true && BOTH_ON.rewardedAds === true);
  check('a single-row array payload parses the same as a row',
    (() => {
      const arr = parseFeatureFlags([{ cash_rail_enabled: true, rewarded_ads_enabled: true }]);
      return arr.cashRail === true && arr.rewardedAds === true;
    })());
  check('both false ⇒ both flags off', BOTH_OFF.cashRail === false && BOTH_OFF.rewardedAds === false);
  check('⚠️ an ABSENT row / empty array / non-object payload ⇒ both flags off (fail closed)',
    [null, undefined, [], [null], {}, 'garbage', 42].every((payload) => {
      const f = parseFeatureFlags(payload);
      return f.cashRail === false && f.rewardedAds === false;
    }));
  check('⚠️ malformed values (string "true", 1, null, object) never read on',
    parseFeatureFlags({ cash_rail_enabled: 'true', rewarded_ads_enabled: 'true' }).cashRail === false
      && parseFeatureFlags({ cash_rail_enabled: 'true', rewarded_ads_enabled: 'true' }).rewardedAds === false
      && parseFeatureFlags({ cash_rail_enabled: 1, rewarded_ads_enabled: null }).cashRail === false
      && parseFeatureFlags({ cash_rail_enabled: 1, rewarded_ads_enabled: null }).rewardedAds === false
      && parseFeatureFlags({ cash_rail_enabled: { on: true }, rewarded_ads_enabled: 'yes' }).cashRail === false
      && parseFeatureFlags({ cash_rail_enabled: { on: true }, rewarded_ads_enabled: 'yes' }).rewardedAds === false);
  check('the two flags are INDEPENDENT',
    parseFeatureFlags({ cash_rail_enabled: true, rewarded_ads_enabled: false }).cashRail === true
      && parseFeatureFlags({ cash_rail_enabled: true, rewarded_ads_enabled: false }).rewardedAds === false
      && parseFeatureFlags({ cash_rail_enabled: false, rewarded_ads_enabled: true }).rewardedAds === true
      && parseFeatureFlags({ cash_rail_enabled: false, rewarded_ads_enabled: true }).cashRail === false);

  // ── the result / gate helpers ──────────────────────────────────────────────
  check('⚠️ loading or a failed RPC read resolves to the disabled state',
    flagsFromResult(null) === FLAGS_OFF
      && flagsFromResult(undefined) === FLAGS_OFF
      && flagsFromResult({ ok: false, reason: 'network_error' }) === FLAGS_OFF);
  const ON = { cashRail: true, rewardedAds: true };
  check('an ok result resolves to its data',
    flagsFromResult({ ok: true, data: ON }) === ON);
  check('the gates are false unless the matching flag is boolean true',
    cashRailVisible(FLAGS_OFF) === false && rewardedAdsVisible(FLAGS_OFF) === false
      && cashRailVisible(null) === false && rewardedAdsVisible(undefined) === false
      && cashRailVisible({ cashRail: true, rewardedAds: false }) === true
      && rewardedAdsVisible({ cashRail: false, rewardedAds: true }) === true);

  // ── the RPC call and the response field names ──────────────────────────────
  const API = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'lib', 'feature-flags-api.ts'), 'utf8'));
  const HOOK = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'lib', 'feature-flags-hook.ts'), 'utf8'));
  check('the client calls the SQL function by its exact name and declares its two fields',
    API.includes("rpc('client_feature_flags')")
      && FLAG_KEYS.length === 2
      && FLAG_KEYS.includes('cash_rail_enabled')
      && FLAG_KEYS.includes('rewarded_ads_enabled'));

  // ── the device wiring ──────────────────────────────────────────────────────
  check('a failed read publishes the disabled state and a foreground resume refreshes',
    HOOK.includes('publish(result.ok ? result.data : FLAGS_OFF)')
      && HOOK.includes('AppState.addEventListener')
      && HOOK.includes("state === 'active'")
      && HOOK.includes('useEffect'));
  const LAYOUT = codeOnly(readFileSync(join(PROJECT_ROOT, 'src', 'app', '_layout.tsx'), 'utf8'));
  check('the app reads the flags at launch', LAYOUT.includes('useFeatureFlags()'));

  const STORE = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'app', 'store.tsx'), 'utf8'));
  const cashRailGateIntact = (src: string): boolean =>
    src.includes('useFeatureFlags()')
      && src.includes('cashRailVisible(flags)')
      && (src.match(/!cashRail \|\|/g) ?? []).length === 4
      && /\{cashRail \? \([\s\S]{0,400}?testID="store-cash-chip"/.test(src)
      && src.includes('secondaryLabel={cashRail ? buyCashLabel : undefined}')
      && src.includes('secondaryNote={cashRail ? t(\'store.cashNotOpen\') : undefined}')
      && src.includes('const buyingCash = cashRail ? cashText(')
      && src.includes('<DecorationsBlock onBuy={openBuy} cashRail={cashRail} />');
  check('⚠️ the cash rail is gated — chip, both price-pill rows, confirm action',
    cashRailGateIntact(STORE));
  check('⚠️ guard: an UNGATED cash rail source fails the same predicate',
    !cashRailGateIntact(STORE.replaceAll('!cashRail || ', '')));

  // ── the points-only copy surfaces (findings t_dd56219b · t_28b0eabc) ─────────
  const EN_MSG = MESSAGES.en as unknown as Record<string, string>;
  const ZH_MSG = MESSAGES.zh as unknown as Record<string, string>;
  check('flag off ⇒ the picker state line selects the points-only key',
    notOwnedStateKey(false) === 'decor.stateNotOwnedPoints');
  check('flag on ⇒ the picker state line keeps the cash-and-points key',
    notOwnedStateKey(true) === 'decor.stateNotOwned');
  check('decor.stateNotOwnedPoints exists in both locales and declares %{points} only',
    [EN_MSG['decor.stateNotOwnedPoints'], ZH_MSG['decor.stateNotOwnedPoints']].every(
      (m) => typeof m === 'string' && m.includes('%{points}') && !m.includes('%{cash}') && !m.includes('$'),
    ));
  const DECOR_SHEET = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'components', 'home', 'decor-sheet.tsx'), 'utf8'));
  const stateLineGated = (src: string): boolean =>
    src.includes('useFeatureFlags()')
      && src.includes('cashRailVisible(flags)')
      && src.includes('notOwnedStateKey(cashRail)')
      && src.includes("t('decor.stateNotOwnedPoints', { points })")
      && src.includes("t('decor.stateNotOwned', { cash, points })");
  check('⚠️ the picker state line is gated on the cash rail', stateLineGated(DECOR_SHEET));
  check('⚠️ guard: an UNGATED state line fails the same predicate',
    !stateLineGated(DECOR_SHEET.replace('notOwnedStateKey(cashRail)', "'decor.stateNotOwned'")));
  const INTRO_NAMES_CASH = /\$|cash|现金/i;
  check('the Store decorations intro names no cash in either locale',
    !INTRO_NAMES_CASH.test(EN_MSG['store.decorIntro'] ?? '') && !INTRO_NAMES_CASH.test(ZH_MSG['store.decorIntro'] ?? ''));
  check('⚠️ guard: the cash-and-points intro copy WOULD fail that predicate',
    INTRO_NAMES_CASH.test('Decorations stay on your altar. Pay with cash or Store Points.'));
  check('the Store decorations intro renders the message both locales carry',
    /testID="store-decor-intro"[\s\S]{0,120}?t\('store\.decorIntro'\)/.test(STORE));

  const AD_GATE = codeOnly(readFileSync(join(PROJECT_ROOT, 'src', 'components', 'rewarded-ad-gate.tsx'), 'utf8'));
  const adGateIntact = (src: string): boolean =>
    src.includes('useFeatureFlags()')
      && src.includes('rewardedAdsVisible(flags)')
      && /rewardedAdsVisible\(flags\) \? <>\{children\}<\/> : null/.test(src);
  check('⚠️ the rewarded-ad gate renders children only when the server flag is on',
    adGateIntact(AD_GATE));
  check('⚠️ guard: a gate that ignored the flag fails the same predicate',
    !adGateIntact(AD_GATE.replace('rewardedAdsVisible(flags)', 'true')));

  const REWARD = codeOnly(readFileSync(join(PROJECT_ROOT, 'src', 'app', 'reward.tsx'), 'utf8'));
  check('the reward screen mounts the rewarded-ad entry inside the gate',
    /<RewardedAdGate>[\s\S]{0,200}?REWARDED_AD_ENTRY[\s\S]{0,200}?<\/RewardedAdGate>/.test(REWARD));
}

function storeChecks(): void {
  section('29 · Store — the catalogue, the featured item, and the ported art (SCRUM-150)');
  // ⚠️ Re-derived here, not shared: `PROJECT_ROOT` is scoped to the function that makes it.
  const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

  const { featured, more } = storeList();
  check('the FEATURED item is the one the board features (Wealth Bundle)', featured.code === 'wealth_bundle');
  check('…and "More bundles" is every OTHER catalogue item, once each',
    more.length === OFFERINGS.length - 1 && !more.some((o) => o.code === featured.code));
  // ⚠️ POSITIVE CONTROL — the two lists must not both be the whole catalogue.
  check('⚠️ guard: the featured item is NOT also in the list beneath it',
    !more.some((o) => o.code === FEATURED_CODE));
  /**
   * Cash rail rendered, payment not wired: required — the cash balance chip, the cash price beside
   * the points price, and `Buy for cash`; forbidden — any Play Billing call, or any claim that a
   * purchase completed. Tapping `Buy for cash` says cash is not open yet. Asserted on the shared
   * comment-stripped view (`stripComments`) and, for call/identifier gates, the literal-blanked
   * view (`codeOnly`).
   */
  /**
   * ⚠️️ **SHRINE CUSTOMISATION — THE HALF `tsc` CANNOT SEE** (SCRUM-204).
   *
   * ⚠️ The client has NO generated DB types, so nothing static checks that an RPC's ARGUMENT NAMES match the
   * database: `rpc('equip_decoration', { p_slot, p_item_code })` would compile and then fail only on a device if
   * either name drifted. The migration is the authority, so the two are asserted together here.
   *
   * ⚠⚠ And the rule is asserted to live SERVER-SIDE ONLY — the client must not re-implement the
   * slot-category check, or the day they disagree the screen refuses what the server allows.
   */
  const DECOR_LIB = readFileSync(join(PROJECT_ROOT, 'src', 'lib', 'decorations.ts'), 'utf8');
  const EQUIP_SQL = readFileSync(
    join(PROJECT_ROOT, 'supabase', 'migrations', '20261004091500_rpc_app_surface.sql'), 'utf8');
  check('⚠️️ the client calls `equip_decoration` with the argument names the SQL declares',
    DECOR_LIB.includes("rpc('equip_decoration', { p_slot: slot, p_item_code: code })")
      && /function public\.equip_decoration\(p_slot text, p_item_code text\)/.test(EQUIP_SQL));
  check('⚠️⚠️ …and does NOT re-implement the slot/category rule client-side — the server owns it',
    /**
     * ⚠️ This is about the RULE (`equip_decoration` refusing a category mismatch), not about the word "category".
     * Since 2026-11-09 the read also carries each owned item's category **for DISPLAY grouping**, taken from the
     * catalogue — the same mirror `decor-sheet` already groups by. That is not a second opinion about what may be
     * equipped; the client still asks the server and reports its answer.
     */
    !/slot_category/.test(stripComments(DECOR_LIB)));
  check('⚠️ reads are RLS reads of the caller’s own rows, not a privileged RPC',
    DECOR_LIB.includes("from('inventory')") && DECOR_LIB.includes("from('equipped_decorations')"));
  // ⚠️ POSITIVE CONTROL — the prices that unblock the whole flow are really in the DB migration.
  const PRICE_SQL = readFileSync(
    join(PROJECT_ROOT, 'supabase', 'migrations', '20261108160000_decoration_prices.sql'), 'utf8');
  check('⚠️⚠️ all FIVE decorations are priced server-side — without it nothing can be owned',
    ['festive_set', 'spring_couplets', 'zhong_kui', 'door_gods', 'lanterns']
      .every((c) => new RegExp(`code = '${c}'`).test(PRICE_SQL)));

  /**
   * ⚠️⚠️ **SCRUM-204's OWN ACCEPTANCE CRITERION: "a read of owned decorations returns quantity and category per
   * item."** ⚠️ The quantity was **selected and then thrown away** — the old code mapped `item_code` alone — and
   * the category was never carried at all. That is the half-done read that leaves a picker unable to tell a side
   * piece from a background one, and ⚠️ **no static type can see it**: `owned: readonly DecorationCode[]`
   * compiles perfectly while discarding what it just fetched.
   *
   * ⚠️ And the category must come from the CATALOGUE: `inventory` is `(user_id, item_code, qty)`, so selecting a
   * `category` from it would fail at runtime on a column that does not exist.
   */
  const DECOR_LIB_CODE = stripComments(DECOR_LIB);
  /** ⚠️ The shape, as one predicate, so the positive control below exercises the SAME test. */
  const exposesQtyAndCategory = (src: string): boolean =>
    /readonly items: readonly OwnedDecoration\[\]/.test(src)
      && /readonly qty: number/.test(src)
      && /readonly category: DecorationSlotCategory/.test(src);
  check('⚠️⚠️ the owned read SELECTS qty — not just the code', DECOR_LIB_CODE.includes("select('item_code, qty')"));
  check('⚠️⚠️ …and EXPOSES both per item — `code · qty · category` (SCRUM-204)', exposesQtyAndCategory(DECOR_LIB_CODE));
  check('⚠️⚠️ …and the CATEGORY comes from the catalogue, never from a column that does not exist',
    DECOR_LIB_CODE.includes('CATEGORY_BY_CODE')
      && /DECORATIONS[\s\S]{0,80}composedOf === undefined/.test(DECOR_LIB_CODE)
      /** ⚠️ The select must not ask `inventory` for a `category`. */
      && !/select\('item_code[^']*category/.test(DECOR_LIB_CODE));
  check('⚠️ …and a COMPOSED SKU never reads as an owned altarpiece (`festive_set` is a SKU, all four pieces are it)',
    DECOR_LIB_CODE.includes('d.composedOf === undefined'));
  // ⚠️ POSITIVE CONTROL — the interface that SHIPPED must fail the shape test, or it proves nothing.
  check('⚠️ guard: a read exposing only codes WOULD fail the qty/category check',
    !exposesQtyAndCategory('export interface MyDecorations { readonly owned: readonly DecorationCode[]; }'));

  const STORE_SCREEN_JS = stripComments(
    readFileSync(join(PROJECT_ROOT, 'src', 'app', 'store.tsx'), 'utf8'),
  );
  check('~ the cash LAYOUT is rendered — chip, price and Buy for cash (the owner reversed my first reading)',
    STORE_SCREEN_JS.includes('store-cash-chip')
      && STORE_SCREEN_JS.includes('store-buy-cash')
      && /\$\s?\d|\.toFixed\(2\)/.test(STORE_SCREEN_JS),
    'cash chip / buy-for-cash / a dollar amount must all be in the rendered JSX');
  check('⚠️⚠️ the cash rail is now WIRED — store.tsx calls the Play Billing flow (SCRUM-286)',
    STORE_SCREEN_JS.includes("from '@/lib/cash-purchase'")
      && STORE_SCREEN_JS.includes('confirmCash')
      && STORE_SCREEN_JS.includes('launchBillingSheet')
      && STORE_SCREEN_JS.includes('sendPurchaseToken')
      && STORE_SCREEN_JS.includes("t('store.playNotConfigured')")
      && STORE_SCREEN_JS.includes('productForCode'));
  check('⚠️ guard: an UNWIRED store screen (no cash-purchase import) fails the same predicate',
    !STORE_SCREEN_JS.replace("from '@/lib/cash-purchase'", "from '@/lib/nope'").includes("from '@/lib/cash-purchase'"));
  // ⚠️ POSITIVE CONTROL — the stripper must keep executable JSX, or "nothing found" is vacuous.
  check('⚠️ guard: the comment-stripper keeps executable JSX, so the checks above can bite',
    stripComments('/* cash $1 */ <Btn label="Buy for cash" />').includes('Buy for cash')
      && !stripComments('/* cash $1 */ <Btn />').includes('cash'));


  // ⚠️ THE BUNDLE IS A BUNDLE, NOT AN ITEM (device report, 2026-11-07). `purchase_item` now reads
  /**
   * ⚠️⚠️ **THE DECORATION ART IS PORTED FROM PENPOT, AND ONLY WHERE A DRAWING EXISTS** (SCRUM-212, owner
   * 2026-11-08: *"I meant DIFFERENT art — the Decorations … leave the five offering items as rasters."*).
   *
   * ⚠️ **READ AS TEXT, NOT IMPORTED** — `decoration-art.tsx` imports `react-native-svg`, and a `.tsx` that
   * reaches `react-native` crashes `check:lib` under plain Node (the `ERR_MODULE_NOT_FOUND` lesson). So the
   * invariants are asserted on the source, and the arithmetic ones live in the file's own data.
   *
   * ⚠️⚠️ **TWO OF THE FIVE ARE DELIBERATELY UNPORTED**, and that is the honest state, not an omission: the board's
   * `option · couplets (icon)` and `option · zhongkui (icon)` are **byte-identical to `option · lanterns (icon)`**
   * (copy-paste placeholders), and `festive_set` has no drawing at all. ⚠️ A gate that demanded five ported motifs
   * would push the next session into inventing three.
   */
  const DECOR_SRC = readFileSync(
    join(PROJECT_ROOT, 'src', 'components', 'decoration-art.tsx'),
    'utf8',
  );
  const DECOR_CODE = stripComments(DECOR_SRC);
  check('⚠️ the decoration art exists as SVG and uses TOKEN KEYS, never hex',
    DECOR_CODE.includes("from 'react-native-svg'")
      && !/#[0-9a-fA-F]{6}/.test(DECOR_CODE));
  check('⚠️ every motif is transcribed with the board\'s own box — a viewBox per motif, not one shared',
    (DECOR_CODE.match(/box: \[85\.1, 72\]/g) ?? []).length >= 2);
  check('⚠️⚠️ an UNPORTED decoration renders a placeholder, never a stand-in motif',
    /if \(motif === null\)/.test(DECOR_CODE) && DECOR_CODE.includes('viewBox="0 0 40 40"'));
  // ⚠️ The honest count: exactly two of five ported, and the registry names all five.
  const registered = ['lanterns', 'spring_couplets', 'zhong_kui', 'door_gods', 'festive_set'];
  check('⚠️ …and the registry covers all FIVE catalogue codes, with three still null',
    registered.every((c) => new RegExp(`\\b${c}:`).test(DECOR_CODE))
      && (DECOR_CODE.match(/:\s*null,/g) ?? []).length === 1);
  /**
   * ⚠️️ **THE FESTIVE SET RENDERS THE FOUR IT CONTAINS** (owner, 2026-11-08: *"just put all the other
   * decorations's art together"*). ⚠️ It is `null` in MOTIFS on purpose — the composition branch returns
   * BEFORE the motif lookup — so the null-count check above is not describing a gap.
   * ⚠️ And the list is asserted to be EXACTLY the other four catalogue codes: a set that silently stopped
   * containing one of its pieces would still look finished.
   */
  const composedLine = /festive_set: \[([^\]]*)\]/.exec(DECOR_CODE)?.[1] ?? '';
  const composedCodes = composedLine.split(',').map((c) => c.trim().replace(/'/g, '')).filter(Boolean);
  check('⚠️️ the FESTIVE SET is composed of the other FOUR decorations, not a placeholder',
    composedCodes.length === 4
      && ['lanterns', 'spring_couplets', 'zhong_kui', 'door_gods'].every((c) => composedCodes.includes(c)),
    composedCodes.join(' '));
  // ⚠️ POSITIVE CONTROL — the four parts must each have real art, or the set composes placeholders.
  check('⚠️ guard: every part of the set has a ported motif',
    ['lanterns:', 'spring_couplets:', 'zhong_kui:', 'door_gods:'].every((k) => DECOR_CODE.includes(k)));
  // ⚠️ POSITIVE CONTROL — the DECORATIONS list this registry must mirror really is five long.
  check('⚠️ guard: the catalogue still carries five decorations, so the registry cannot drift silently',
    DECORATIONS.length === 5);

  /**
   * ⚠️⚠️ **THE DOOR GODS ARE TWO LEAVES, NOT THREE** (owner, 2026-11-09: *"The door gods object has 3 objects it
   * should only have 2, the 2 from the left. the 3rd should be removed."*).
   *
   * ⚠️ The motif carried a THIRD panel's robe (`x 70.5 w 14.6`) and gold torso (`x 67.7 w 12.3`) — at the trio's
   * 32.5 pitch that is a third leaf, and its FRAME falls outside the 85.1 box, so it drew as a red-and-gold block
   * **floating beside the pair**. It was the last ghost of the trio assumption SCRUM-228 reversed.
   * ⚠️ **Asserted on the ART DATA, not on the comment**: every ink in `DOORGODS` must end inside the second leaf
   * (which ends at 60.5). A shape creeping right is exactly the defect, and no type can see it.
   */
  const doorgodsBlock = /const DOORGODS[\s\S]*?\n\};/.exec(DECOR_CODE)?.[0] ?? '';
  const inkRightEdges = [...doorgodsBlock.matchAll(/x: ([\d.]+), y: [\d.]+, w: ([\d.]+)/g)]
    .map((m) => Number(m[1]) + Number(m[2]));
  check('⚠️⚠️ the DOOR GODS motif is TWO leaves — nothing is drawn past the second panel (SCRUM-228)',
    /** ⚠️ The length guard is what stops `Math.max([])` (−Infinity) from passing vacuously. */
    inkRightEdges.length >= 8 && Math.max(...inkRightEdges) <= 60.6,
    `${inkRightEdges.length} shapes · furthest right edge ${Math.max(...inkRightEdges).toFixed(1)} (second leaf ends 60.5)`);
  // ⚠️ POSITIVE CONTROL — the shape that shipped must FAIL the bound, or the check proves nothing.
  check('⚠️ guard: the third leaf that shipped (x 70.5 + w 14.6 = 85.1) WOULD fail that bound',
    70.5 + 14.6 > 60.6 && inkRightEdges.every((e) => e <= 60.6));
  /**
   * ⚠️ **AND THE ALTAR'S ONE LEAF IS ONE LEAF** — `DOORGOD_LEAF` must carry the single leaf's own **22.4 × 56.3** box,
   * not the pair's 85.1 × 72. ⚠️ A variant that quietly reused the pair's box would stretch the same defect back in.
   */
  check("⚠️⚠️ the side-slot door god is ONE leaf — its own 22.4 × 56.3 box, not the pair's 85.1 × 72",
    /const DOORGOD_LEAF[\s\S]{0,160}?box: \[22\.4, 56\.3\]/.test(DECOR_CODE));
  // ⚠️ POSITIVE CONTROL — the pair's box must not satisfy that pattern.
  check('⚠️ guard: the pair motif\'s `box: [85.1, 72]` is NOT what the leaf check accepts',
    !/const DOORGOD_LEAF[\s\S]{0,160}?box: \[85\.1, 72\]/.test(DECOR_CODE));


  // `offerings_catalog.composed_of` — the SQL twin of this code field — and grants one of each
  // component, never the bundle itself. The SERVER behaviour is asserted in
  // `supabase/tests/purchase_bundle.sql`; THIS holds the code mirror the server was copied from, so a
  // change here that is not mirrored there is at least visible.
  check('⚠️ the Wealth Bundle COMPOSES the other four — it is not an item by itself',
    (() => {
      const bundle = getOffering('wealth_bundle');
      const others = OFFERINGS.filter((o) => o.code !== 'wealth_bundle').map((o) => o.code);
      return bundle.composedOf !== undefined
        && bundle.composedOf.length === others.length
        && others.every((c) => bundle.composedOf?.includes(c));
    })());
  check('…and it does NOT list itself — a bundle of one is not a bundle',
    !(getOffering('wealth_bundle').composedOf ?? []).includes('wealth_bundle'));
  check('⚠️ …and no PLAIN offering carries a composition (only the bundle does)',
    OFFERINGS.filter((o) => o.code !== 'wealth_bundle').every((o) => o.composedOf === undefined));

  /**
   * ⚠️ **THE FEATURED CARD MUST STAY PURCHASABLE** (SCRUM-221, owner 2026-11-07). It was a plain
   * `<View>`, so the Wealth Bundle **could not be bought at all** — only the four "More bundles"
   * cards were `Pressable` (found on the SCRUM-220 device run). ⚠️ Asserted STRUCTURALLY — *the
   * nearest opener before the featured `testID` must be a `<Pressable`* — so a tidy-up back to a
   * `<View>` goes red, and re-tuning the card's style cannot break the check.
   */
  const storeSrc = readFileSync(join(PROJECT_ROOT, 'src/app/store.tsx'), 'utf8');
  const featAt = storeSrc.indexOf('testID="store-featured"');
  const openerAt = Math.max(
    storeSrc.lastIndexOf('<Pressable', featAt),
    storeSrc.lastIndexOf('<View', featAt),
  );
  check('⚠️ the FEATURED card is PURCHASABLE — a `<Pressable`, not a bare `<View` (SCRUM-221)',
    featAt > 0 && openerAt > 0 && storeSrc.startsWith('<Pressable', openerAt));
  check('⚠️ …and a COMPOSED buy gets its OWN confirm body — never one that promises a bundle OBJECT',
    storeSrc.includes('store.buyBodyBundle') && /buyingOffering\?\.composedOf/.test(storeSrc));

  /**
   * ⚠️⚠️ **NO DECORATION CARD MAY BE INERT** (SCRUM-241; owner, 2026-11-21: *"the decorations page items do not
   * trigger the buy workflow like the offerings page items do"*).
   *
   * ⚠️ The SERVER was never the problem — `purchase_item` reads `decorations_catalog.price` **first** and sets
   * `v_kind := 'decoration'` — so the tab looked built while selling nothing at all. ⚠️ Asserted STRUCTURALLY over the
   * DECORATIONS BLOCK only: the offerings half carries no inert card, so scoping it here keeps this check about the
   * defect rather than about the whole screen.
   */
  const decorAt = storeSrc.indexOf('function DecorationsBlock');
  const decorEnd = storeSrc.indexOf('export default function StoreScreen');
  const decorSrc = decorAt >= 0 && decorEnd > decorAt ? storeSrc.slice(decorAt, decorEnd) : '';
  const onBuyAt = (decorSrc.match(/onBuy\(/g) ?? []).length;
  check('⚠️⚠️ no decoration card is INERT — `onPress={() => undefined}` must not come back (SCRUM-241)',
    decorSrc.length > 0 && !/onPress=\{\s*\(\)\s*=>\s*undefined\s*\}/.test(decorSrc),
    decorSrc.length === 0 ? 'the DecorationsBlock source was not found — the check is blind' : '');
  check('…and BOTH card shapes route through the shared opener — the featured one and the grid',
    onBuyAt >= 2, `${onBuyAt} call site(s)`);

  /**
   * ⚠️ **THE CONFIRM MUST NOT HIDE A PRICE THE CARD SHOWED** (SCRUM-241; owner: *"the confirmation dialog only
   * mentions the points costs not the cash cost"*).
   *
   * ⚠️ The RAIL is still Google Play Billing (SCRUM-212) and this adds no payment path — the dialog simply stops
   * contradicting the cash pill that opened it, while `store.cashNotOpen` keeps saying the rail is closed.
   */
  check('⚠️ the buy confirm names the CASH price in every class whose card draws one (SCRUM-241)',
    storeSrc.includes('store.buyBodyCash')
      && storeSrc.includes('store.buyBodyBundleCash')
      && storeSrc.includes('store.buyBodyDecorationCash'));
  check("…and it reads the ITEM's OWN cashPrice — the House has none, so it keeps a Points-only body",
    /cashText\(/.test(storeSrc) && storeSrc.includes('buyingCash') && cashText(399) === '3.99' && cashText(null) === null);

  /**
   * ⚠️⚠️ **A REFUSAL IS TYPED BY THE SERVER AND WORDED BY US** (SCRUM-242).
   *
   * The defect was not that the message was ugly — it was that the CLIENT had no idea what happened, so it
   * printed the database's sentence. These hold both halves of option B: the reason arrives as JSON in
   * `DETAIL` (parsed, never prose-matched, so a reworded `raise` cannot silently degrade the copy), and the
   * screen renders LOCALISED copy for it.
   */
  const refusalAt = parseRefusal('{"refusal":"insufficient_funds","needed":2000,"available":0,"short_by":2000}');
  check('⚠️⚠️ a refusal is PARSED from DETAIL, with its numbers — no sentence is string-matched (SCRUM-242)',
    refusalAt !== null && refusalAt.kind === 'insufficient_funds'
      && refusalAt.needed === 2000 && refusalAt.available === 0 && refusalAt.shortBy === 2000);
  check('⚠️ …and anything unexpected is `null`, so the UI falls back instead of inventing a cause',
    parseRefusal(null) === null
      && parseRefusal('') === null
      && parseRefusal('not json') === null
      && parseRefusal('{"refusal":"launch_codes"}') === null
      && parseRefusal('{"refusal":"insufficient_funds"}') === null);
  const refusalKinds: PurchaseRefusal[] = [
    { kind: 'insufficient_funds', needed: 2000, available: 0, shortBy: 2000 },
    { kind: 'rate_limited' },
    { kind: 'unknown_item', itemCode: 'gold_bar' },
    { kind: 'unpriced_item', itemCode: 'gold_bar' },
    { kind: 'idempotency_key_reused' },
    { kind: 'bad_idempotency_key' },
    { kind: 'not_signed_in' },
  ];
  check('⚠️⚠️ every refusal kind renders COPY — and none of it is the database sentence (SCRUM-242)',
    refusalKinds.every((r) => {
      const copy = refusalCopy(r);
      return copy.trim().length > 5 && !/not enough tribute|P0001|errcode/i.test(copy);
    })
      /** ⚠️ The UNEXPLAINED case is copy too — never an empty node, never a raw reason. */
      && refusalCopy(null).trim().length > 5 && !/tribute/i.test(refusalCopy(null)));
  check('…and the insufficient-funds copy quotes the number it was given',
    refusalCopy(refusalKinds[0]).includes('2000'));
  check('⚠️ the screen renders refusalCopy(res.refusal) — it never sets res.reason (SCRUM-242)',
    /refusalCopy\(res\.refusal\)/.test(storeSrc) && !/setBuyIssue\(res\.reason\)/.test(storeSrc));
  check('⚠️⚠️ …and the refusal renders ABOVE the switcher — on screen without scrolling (SCRUM-242)',
    storeSrc.indexOf('testID="store-issue"') > 0
      && storeSrc.indexOf('testID="store-issue"') < storeSrc.indexOf('testID="store-switcher"'));

  check('⚠️ the meta line is the REDEMPTION BASE (1.2×), not the price — see the board: `base 480`',
    baseMetaValue(getOffering('joss_paper_stack')) === 480,
    String(baseMetaValue(getOffering('joss_paper_stack'))));
  check('…and it is the 20% rule, not a hard-coded 480',
    OFFERINGS.every((o) => baseMetaValue(o) === Math.round(o.price * 1.2)));
  check('⚠️ a price renders with a unit, and an UNPRICED item renders null (never "0 pts")',
    pointsPrice(getOffering('gold_bar')) === '800'
      && pointsPrice({ ...getOffering('gold_bar'), price: Number.NaN }) === null);

  /**
   * ⚠️⚠️ **BOTH TABS ARE LIVE NOW, AND THIS CHECK IS THE OPPOSITE OF WHAT IT SAID THIS MORNING.**
   *
   * It used to assert *"Decorations is DISABLED — its prices are NULL until the economy pass"*. ⚠️ That was wrong
   * twice over: the board `EN · 7b` had **all five prices designed** (owner: *"there is already pricing for the
   * decorations in En-7b"*) and I had never read it, so the app hid a finished design behind a TODO of mine.
   *
   * ⚠️ **Every price is asserted against the board here**, because these numbers came off a drawing rather than
   * out of code and a typo in one of them would be invisible until someone was charged.
   */
  check('⚠️⚠️ both store tabs are LIVE — Decorations is no longer dark',
    STORE_TABS.every((tab) => tab.enabled));

  /**
   * ⚠️⚠️ **THE SWITCHER'S CAPS NEST, AND THE ROW FITS** (owner on glass, 2026-11-09: *"the corner radius
   * of the border and the buttons do not align well, please use the padding value to properly adjust the
   * corner radius of the inner buttons"*).
   *
   * ⚠️ TWO defects in ONE geometry, and neither is visible to `tsc`:
   * - the segments were hard-coded **r16.5** — `19 − the 2.5 stroke`, i.e. nested for a **2.5** inset —
   *   while the row carried its own `paddingHorizontal: 2.5`, so RN drew them at a **5** px inset and each
   *   cap left a crescent of track between itself and the stroke;
   * - `171 + 171 = 342` in a **340** content box, so the right segment ran **2 px over the track's stroke**.
   *
   * ⚠️ **Asserted as the RULE, not as the numbers** (`segmentRadius === radius − inset`, and
   * `inset === stroke + pad`), so re-tuning the padding re-rounds the segments and this still holds —
   * a gate pinned to `14` would pass a screen that had hard-coded it back.
   */
  check('⚠️⚠️ the switcher segment radius is DERIVED — the outer radius minus the WHOLE inset',
    STORE_SWITCHER.segmentRadius === STORE_SWITCHER.radius - STORE_SWITCHER.inset
      && STORE_SWITCHER.inset === STORE_SWITCHER.stroke + STORE_SWITCHER.pad,
    `r${STORE_SWITCHER.segmentRadius} = r${STORE_SWITCHER.radius} − ${STORE_SWITCHER.inset}`);
  check("…and a segment is a PILL inside that inset — never taller than the track's content box",
    STORE_SWITCHER.segmentH === STORE_SWITCHER.segmentRadius * 2
      && STORE_SWITCHER.segmentH === STORE_SWITCHER.h - STORE_SWITCHER.inset * 2,
    `h${STORE_SWITCHER.segmentH} · r${STORE_SWITCHER.segmentRadius}`);
  check('⚠️ …and two segments PLUS the gap fill the content box EXACTLY — no float, no overflow',
    Math.abs(STORE_SWITCHER.segmentW * 2 + STORE_SWITCHER.gap - (STORE_SWITCHER.w - STORE_SWITCHER.inset * 2)) < 1e-9,
    `${STORE_SWITCHER.segmentW}×2 + ${STORE_SWITCHER.gap} vs ${STORE_SWITCHER.w - STORE_SWITCHER.inset * 2}`);
  /**
   * ⚠️ POSITIVE CONTROL — the geometry that actually shipped must FAIL these, or the three checks above
   * are arithmetic about nothing. The pre-fix numbers are re-stated here (r16.5 · 171 · a 5 px inset) and
   * asserted to break BOTH the nesting rule and the width budget.
   */
  check('⚠️ guard: the pre-fix geometry (r16.5 beside a 2.5 padding, 171×33) FAILS both rules',
    Math.abs(16.5 - STORE_SWITCHER.segmentRadius) > 1e-9
      && 171 * 2 > STORE_SWITCHER.w - STORE_SWITCHER.inset * 2);
  /**
   * ⚠️ **AND THE SCREEN MUST RENDER THE SPEC** — the numbers are only derived if `store.tsx` reads them.
   * A literal `borderRadius: 16.5` typed back into the switcher would pass every check above.
   */
  check('⚠️⚠️ the screen renders the DERIVED spec — the segment radius is not typed back in',
    /borderRadius: STORE_SWITCHER\.segmentRadius/.test(storeSrc)
      && /padding: STORE_SWITCHER\.pad/.test(storeSrc)
      && !/borderRadius: 16\.5/.test(storeSrc)
      && !/paddingHorizontal: 2\.5 \* s/.test(storeSrc));

  /**
   * ⚠️⚠️ **THE LISTINGS' CASH RAIL** (owner on glass, 2026-11-09: *"In the offerings store, the Cash option is
   * missing for the items on offer"*).
   *
   * ⚠️ It was absent because `catalogue.ts` said the cash prices *"are the next read"* — and an unread price
   * looks exactly like an undecided one. `EN · 7 Store` and `ZH · 7 商店` both draw **two pills on every card**
   * and **name the item in the layer** (`card · Gold Bar cash` = `$1.99`), which is the pairing that can be
   * trusted. That is the decoration price transposition's lesson (Door Gods ↔ Lanterns, fixed under SCRUM-204),
   * already paid for once: pair by LAYER NAME, never by grid position.
   *
   * ⚠️ **No two offerings may share a cash price** — with four distinct values a transposition changes which
   * CODE carries which number; with a duplicate this table would stop discriminating and agree with itself.
   */
  const BOARD_OFFERING_CASH: Record<string, number | null> = {
    joss_paper_stack: 99,
    gold_bar: 199,
    smartphone: 149,
    wealth_bundle: 299,
    /** ⚠️ DERIVED, not read — see the block below. */
    house: 298,
  };
  check('⚠️⚠️ every offering carries the cash price `EN · 7 Store` draws — in cents (the House is the one DERIVED)',
    OFFERINGS.every((o) => o.cashPrice === BOARD_OFFERING_CASH[o.code]),
    OFFERINGS.map((o) => `${o.code}=${o.cashPrice}`).join(' '));
  check('⚠️ …and NO two offerings share one — a transposition would otherwise be invisible',
    (() => {
      const priced = OFFERINGS.map((o) => o.cashPrice).filter((c): c is number => c !== null);
      return priced.length === 5 && new Set(priced).size === 5;
    })(),
    OFFERINGS.map((o) => `${o.code}=${o.cashPrice}`).join(' '));
  check('⚠️⚠️ …and exactly ONE cash price is `derived` — the House, and nothing else may claim that provenance',
    OFFERINGS.filter((o) => o.cashSource === 'derived').map((o) => o.code).join(',') === 'house');
  check('⚠️ …and every cash price is WHOLE cents — no float may ever reach money',
    OFFERINGS.every((o) => o.cashPrice === null || (Number.isInteger(o.cashPrice) && o.cashPrice > 0)));
  check('…and `cashText` gives the copy key two decimals, and refuses a null or a float rather than a `$`',
    cashText(99) === '0.99' && cashText(149) === '1.49' && cashText(298) === '2.98'
      && cashText(null) === null && cashText(99.5) === null);

  /**
   * House cash price is 298¢, recomputed from the three board-priced singles (800/$1.99, 600/$1.49,
   * 400/$0.99 → 402.9117 pts/$); the bundle (668.9 pts/$) is excluded. The catalogue's rates
   * converged on 298¢ with SCRUM-230, so this assertion now expects zero drift.
   */
  const BOARD_OFFERING_POINTS: Record<string, number> = {
    joss_paper_stack: 400,
    gold_bar: 800,
    smartphone: 600,
    wealth_bundle: 2000,
  };
  /**
   * ⚠️⚠️ **THE TRANSPOSITION IS CLOSED (SCRUM-230, 2026-11-09) — this now asserts ZERO drift.**
   *
   * ⚠️ While the defect was live this check accepted *"0 mismatches or exactly the gold_bar/smartphone pair"*,
   * because a gate that is red on `main` gets disabled. ✅ **That tolerance is gone on purpose**: the two
   * now match the board, so a re-transposition — or any third drift — fails here immediately.
   * ⚠️ The HOUSE is not in the board table at all: its card is drawn OWNED, so the board states neither its
   * cash nor its points; only its `priceSource: 'derived'` points are the catalogue's own.
   */
  const pointMismatches = OFFERINGS
    .filter((o) => o.code in BOARD_OFFERING_POINTS && o.price !== BOARD_OFFERING_POINTS[o.code])
    .map((o) => o.code)
    .sort();
  check("⚠️⚠️ every offering's POINTS match the board — the SCRUM-230 swap is closed, and no drift may return",
    pointMismatches.length === 0,
    pointMismatches.join(',') || 'none');

  const boardSingles = ['joss_paper_stack', 'gold_bar', 'smartphone'];
  const rateFrom = (points: (code: string) => number): number =>
    boardSingles.reduce((sum, code) => sum + points(code) / ((getOffering(code as never).cashPrice as number) / 100), 0) / boardSingles.length;
  const boardRate = rateFrom((code) => BOARD_OFFERING_POINTS[code]);
  const catalogueRate = rateFrom((code) => getOffering(code as never).price);
  const houseFromBoard = Math.round((getOffering('house').price / boardRate) * 100);
  const houseFromCatalogue = Math.round((getOffering('house').price / catalogueRate) * 100);
  check("⚠️⚠️ the House's cash price is the BOARD-priced siblings' rate, recomputed at check time",
    getOffering('house').cashPrice === houseFromBoard,
    `board ${boardRate.toFixed(4)} pts/$ → ${houseFromBoard}¢ vs stored ${getOffering('house').cashPrice}¢`);
  check("⚠️⚠️ …and the catalogue's own rate now AGREES with the board's — the 8¢ SCRUM-230 gap is closed",
    houseFromBoard === houseFromCatalogue && boardRate === catalogueRate,
    `board ${houseFromBoard}¢ · catalogue ${houseFromCatalogue}¢ · delta ${houseFromBoard - houseFromCatalogue}¢`);
  // ⚠️ POSITIVE CONTROL — a cent either way must FAIL, or the recomputation is decoration.
  check("⚠️ guard: $2.97 and $2.99 are NOT what the siblings' rate gives",
    houseFromBoard === 298 && Math.abs(Math.round((1200 / boardRate) * 100) - 299) === 1);

  /**
   * ⚠️⚠️ **THE PRICE-PILL BUDGET — the switcher's 171s in a different disguise.**
   *
   * `EN · 7b` and `EN · 7` put the two pills at **dx 12** and **dx 85** inside a 165-wide card, i.e.
   * `12 + 68 + 5 + 68 + 12`. ⚠️ `styles.chips` carries `gap: 8` (sized for the two balance chips at the top of
   * the page), so reusing that row here puts the pair **3 px over the card's content box** — which is why the
   * pills got their own gap rather than being dropped into the existing row.
   */
  check("⚠️⚠️ two price pills fit a small card EXACTLY — the BORDER-BOX sum, 165, not the board's 12+68+5+68+12",
    /** ⚠️ `2·stroke + 2·padH + 2·pill + gap`: RN draws the stroke INSIDE the 165, which the board's own sum ignores. */
    2 * STORE.cardFrame.stroke + 2 * STORE.card.padH + 2 * STORE.pricePill.w + STORE.pricePill.gap === STORE.cardFrame.w
      /** ⚠️ …and `padH` IS `pad − stroke`, so the two can never drift apart. */
      && STORE.card.padH === STORE.card.pad - STORE.cardFrame.stroke,
    `2×${STORE.cardFrame.stroke} + 2×${STORE.card.padH} + 2×${STORE.pricePill.w} + ${STORE.pricePill.gap} vs ${STORE.cardFrame.w}`);
  check("⚠️ …and the featured pair fits its card, and is BIGGER than a small card's",
    STORE.featuredPill.cashW + STORE.featuredPill.gap + STORE.featuredPill.pointsW <= STORE.featuredFrame.w - 2 * 12
      && STORE.featuredPill.h > STORE.pricePill.h
      && STORE.featuredPill.radius > STORE.pricePill.radius,
    `featured ${STORE.featuredPill.cashW}+${STORE.featuredPill.gap}+${STORE.featuredPill.pointsW}×${STORE.featuredPill.h}`);

  /**
   * ⚠️⚠️ **BOTH FEATURED CARDS LEAVE ROOM UNDER THE PILL ROW** (owner: *"the wealth Bundle's points value
   * button is also too close to the bottom border"*).
   *
   * ⚠️ The featured card is **content-sized** (no `height`), so the only thing between its last child and its
   * own stroke is this padding — and it was simply **absent**, on both tabs. `card · featured` leaves 14 px
   * under the pill row (row ends 518, card ends 532).
   * ⚠️ Asserted on the SOURCE as well as the constant: `STORE.featuredFrame.padBottom` being 14 while no card
   * passes it is exactly the state this check has to fail in.
   */
  const padBottomUses = (stripComments(storeSrc).match(/paddingBottom: STORE\.featuredFrame\.padBottom/g) ?? []).length;
  check('⚠️⚠️ both featured cards pass a BOTTOM inset — the property that was missing entirely',
    STORE.featuredFrame.padBottom > 0 && padBottomUses === 2,
    `padBottom ${STORE.featuredFrame.padBottom} · ${padBottomUses} call sites`);

  /**
   * ⚠️ **AND THE PILLS ARE ACTUALLY DRAWN, FROM DATA.** All three defects behind this block are the same shape
   * — *the price exists in the catalogue but not on the screen* — which no type and no unit check can see: a
   * card compiles perfectly while printing a bare `<Text>` where a pill belongs.
   */
  const storeCode = stripComments(storeSrc);
  check('⚠️⚠️ BOTH tabs draw a CASH pill AND a points pill on every card — bare price text is the defect',
    (storeCode.match(/store-(?:item|decor)-\$\{item\.code\}-cash/g) ?? []).length === 2
      && (storeCode.match(/store-(?:item|decor)-\$\{item\.code\}-points/g) ?? []).length === 2,
    `cash ${(storeCode.match(/-\$\{item\.code\}-cash/g) ?? []).length} · points ${(storeCode.match(/-\$\{item\.code\}-points/g) ?? []).length}`);
  check('⚠️ …and every pill goes through ONE component, so a card cannot lose its background again',
    (storeCode.match(/<PricePill /g) ?? []).length >= 8,
    `${(storeCode.match(/<PricePill /g) ?? []).length} pills`);
  check('⚠️ …and NO cash figure is typed into the screen — it comes from the catalogue via `cashText`',
    /cashText\(/.test(storeCode) && !/\$\d+\.\d\d/.test(storeCode));
  /**
   * ⚠️⚠️ **TRANSCRIBED FROM THE BOARD'S LAYER NAMES, NOT FROM THE CARD LAYOUT** — and the first version of
   * this table was wrong because it did the opposite. `EN · 7b` draws the four cards in a 2 × 2 grid, so the
   * two that sit on the LEFT (`Spring Couplets`, `Door Gods`) and the two on the RIGHT (`Zhong Kui Print`,
   * `Lanterns`) are trivially easy to pair by position — and Door Gods / Lanterns got swapped. ⚠️ **Because
   * this table was written from the same wrong pass as the catalogue, it PASSED**: it asserted the defect
   * back to itself. The authority is the layer NAME, which states its own item:
   *   `card · Door Gods cash = $1.49` · `card · Door Gods points = 1,200 pts`
   *   `card · Lanterns cash  = $1.99` · `card · Lanterns points  = 1,600 pts`
   * and `ZH · 7b` carries the same pairing (门神 $1.49 / 1,200 · 灯笼 $1.99 / 1,600).
   *
   * ⚠️ The real tripwire is that **no two decorations may share a price pair** — a transposition is then a
   * change of which CODE carries which number, and this table is the only thing that notices.
   */
  const BOARD_DECOR_PRICES: Record<string, readonly [number, number]> = {
    festive_set: [3000, 399], spring_couplets: [800, 99], zhong_kui: [1000, 129],
    door_gods: [1200, 149], lanterns: [1600, 199],
  };
  check('⚠️⚠️ every decoration is priced EXACTLY as `EN · 7b` draws it — points AND cash, in cents',
    DECORATIONS.length === 5
      && DECORATIONS.every((d) => {
        const want = BOARD_DECOR_PRICES[d.code];
        return want !== undefined && d.price === want[0] && d.cashPrice === want[1];
      }),
    DECORATIONS.map((d) => `${d.code}=${d.price}/${d.cashPrice}`).join(' '));
  // ⚠️ POSITIVE CONTROL — cash is INTEGER CENTS, so no float can ever reach a price.
  check('⚠️ guard: cash prices are whole cents, never a decimal',
    DECORATIONS.every((d) => Number.isInteger(d.cashPrice)));
  /**
   * ⚠️⚠️ **NO TWO DECORATIONS MAY SHARE A PRICE PAIR — this is the check that would have caught the
   * Door Gods / Lanterns transposition.** With five distinct pairs, a swapped row changes which CODE
   * carries which number; with a duplicated pair the swap would be a no-op and the table above could
   * silently stop discriminating. ⚠️ Asserted as a CONTROL on the table, not on the catalogue, so a
   * typo in `BOARD_DECOR_PRICES` cannot make it vacuous.
   */
  const pairs = Object.values(BOARD_DECOR_PRICES).map((p) => `${p[0]}/${p[1]}`);
  check('⚠️ guard: every board price PAIR is unique, so a transposition cannot hide',
    new Set(pairs).size === pairs.length && pairs.length === 5,
    pairs.join(' '));
  check('⚠️⚠️ the CASH rail is now DRAWN — the old "omit the chip" rule is retired',
    readFileSync(join(PROJECT_ROOT, 'src', 'app', 'store.tsx'), 'utf8').includes('store-cash-chip'));

  /**
   * ⚠️⚠️ **THE ALTAR'S DECORATIONS — SCRUM-205's acceptance, as arithmetic.**
   *
   * None of this is visible to `tsc`: a slot rect that runs off the board, an art rect bigger than the zone that
   * holds it, a picker that offers the wrong category, or a sheet height that matches one board and not the other.
   * ⚠️ Every number was measured off `EN · 1f`/`1d`/`1e` on 2026-11-09 (the table is in `lib/decorate.ts`), so this
   * block is what keeps the code and the board agreeing after the next edit.
   */
  const SLOTS = Object.keys(SLOT_HIT) as (keyof typeof SLOT_HIT)[];
  check('⚠️⚠️ every one of the SIX slots has a tap zone AND an art rect',
    SLOTS.length === 6 && SLOTS.every((s) => SLOT_ART[s] !== undefined));
  check('⚠️ …and both fit INSIDE the 390 × 844 board — a rect that runs off it is a piece you cannot see',
    SLOTS.every((s) => {
      const inside = (r: { x: number; y: number; w: number; h: number }) =>
        r.x >= 0 && r.y >= 0 && r.x + r.w <= DECOR_BOARD.w && r.y + r.h <= DECOR_BOARD.h;
      return inside(SLOT_HIT[s]) && inside(SLOT_ART[s]);
    }));
  /**
   * ⚠️⚠️ **THE ZONE MUST CONTAIN THE ART.** `1f` draws the tap targets larger than the pieces; the day one is
   * smaller, the piece is drawn outside the thing that selects it — the defect class the owner's eye keeps finding
   * first. ⚠️ Asserted per slot, so re-measuring one cannot quietly break another.
   */
  /**
   * ⚠️⚠️ **EVERY ZONE CONTAINS ITS ART — and the one departure is BOUNDED, not exempted.** `1f` draws the tap targets
   * larger than the pieces; the day one is smaller, the piece is drawn outside the thing that selects it.
   * ⚠️ The background print hangs `BACKGROUND_TOP_OFFSET` above its zone's top edge (the edge the owner aligned), so a bare
   * containment test would fail it. ⚠️ **It is allowed exactly that much and no more:** a declared allowance keeps the rule
   * universal — the print cannot grow past its zone sideways, and cannot climb above its allowance — where skipping the
   * slot behind a `=== 'background'` carve-out (the first cut) would have let any background change through unexamined.
   */
  const topAllowance: Partial<Record<DecorationSlot, number>> = {
    background: SLOT_HIT.background.h * BACKGROUND_TOP_OFFSET,
  };
  /**
   * ⚠️⚠️ **THE BANNERS GREW BY THE ASKED FACTOR, ANCHORED TOP-CENTRE** (owner, 2026-11-09: *"Make the Side banners 20%
   * bigger. Top banner 15% bigger. maintain the top center alignment."*).
   * ⚠️ Asserted as **size × the named factor AND top edge unmoved AND centre-x unmoved** — the three things that sentence
   * says. ⚠️ A resize that grew about the centre would pass a size check and fail this one, which is the point: the drift was
   * the hidden half of the previous background change.
   */
  const grewRight = (slot: DecorationSlot, factor: number) => {
    const base = BOARD_ART[slot];
    const art = SLOT_ART[slot];
    return Math.abs(art.w - base.w * factor) < 1e-9
      && Math.abs(art.h - base.h * factor) < 1e-9
      && art.y === base.y
      && Math.abs((art.x + art.w / 2) - (base.x + base.w / 2)) < 1e-9;
  };
  check('⚠️⚠️ the side banners are 20 % bigger and the top banner 15 %, both with their TOP edge held',
    BANNER_GROWTH.side === 1.2 && BANNER_GROWTH.top === 1.15
      && grewRight('side_left', BANNER_GROWTH.side) && grewRight('side_right', BANNER_GROWTH.side)
      && grewRight('top_middle', BANNER_GROWTH.top),
    `side ${SLOT_ART.side_left.w.toFixed(1)}×${SLOT_ART.side_left.h.toFixed(1)} · top ${SLOT_ART.top_middle.w.toFixed(1)}×${SLOT_ART.top_middle.h.toFixed(1)}`);

  /**
   * ⚠️⚠️ **NO ZONE SHRANK BELOW THE BOARD'S OWN RECT.** Zones are derived from `BOARD_HIT` now, so this is the assertion that
   * keeps the derivation honest: widening to follow a grown banner is allowed, narrowing one is not — a zone smaller than
   * `1f`'s own rect removes a control the board draws.
   */
  const shrunk = SLOTS.filter((s) => {
    const b = BOARD_HIT[s];
    const z = SLOT_HIT[s];
    return z.x > b.x || z.y > b.y || z.x + z.w < b.x + b.w || z.y + z.h < b.y + b.h;
  });
  check('⚠️⚠️ no tap zone is smaller than the board\'s own (zones may grow to follow art, never shrink)',
    shrunk.length === 0, shrunk.join(', '));

  /** ⚠️ The screen's source, read ONCE for every assertion below — declared before its first use, because a late `const` here
   * throws `Cannot access … before initialization`, which is a CRASH, not a red. */
  const homeSrc = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'app', 'index.tsx'), 'utf8'));
  const flatHome = homeSrc.replace(/\s+/g, ' ');

  /**
   * ⚠️⚠️ **A GHOST IN EVERY EMPTY SLOT — AND THE SWIPE'S DIRECTION IS A PURE FUNCTION** (owner, 2026-11-09: *"there is still a bug
   * where i am toggling thru the same 2 sets. differentiate the swipe if its from left to right or right to left … also i noticed
   * if i swipe to the left there is no + Ancestor UI on the left"*).
   *
   * ⚠️ **The toggle bug, reproduced as a test rather than described:** the first cut read `g.dx` inside a `setPage` updater, which
   * React runs later, after RN had reset the reused `gestureState` — so `dx` read 0, the direction was always "previous", forward
   * swipes clamped at the first tablet, and the carousel appeared to swap two tablets forever. ⚠️ `swipeStep` is pure now, and these
   * assertions walk the sequence the owner described.
   */
  check('⚠️⚠️ a LEFT swipe advances and a RIGHT swipe goes back — and repeated left swipes keep advancing, never toggle',
    swipeStep(-120, 40) === 1
      && swipeStep(120, 40) === -1
      && swipeStep(-10, 40) === 0
      /** ⚠️ THE REGRESSION: four left swipes from the first tablet must reach 4, not bounce between 0 and 1. */
      && pageAfterSwipe(0, 6, -120, 40) === 1
      && [0, 1, 2, 3].reduce((p) => pageAfterSwipe(p, 6, -120, 40), 0) === 4
      /** ⚠️ And backwards the same way, clamped at both ends (the ends are ends). */
      && [4, 3, 2, 1].reduce((p) => pageAfterSwipe(p, 6, 120, 40), 5) === 1
      && pageAfterSwipe(0, 6, 120, 40) === 0
      && pageAfterSwipe(5, 6, -120, 40) === 5);

  /**
   * ⚠️⚠️ **AND THE SCREEN MUST NOT RE-READ `g.dx` LATE.** The source is asserted directly: the decision goes through
   * `pageAfterSwipe(page, …)` with the release's own `g.dx`, and no updater form (`setPage((p) => …`) appears in the handler — that
   * form is exactly what made the direction a constant.
   */
  check('⚠️⚠️ the swipe handler decides from the release’s dx — never inside a state updater',
    flatHome.includes('pageAfterSwipe(page, ancestors.length, g.dx, SWIPE_COMMIT)')
      && !flatHome.includes('setPage((p) =>'));

  /**
   * ⚠️⚠️ **THE GHOST SITS IN WHICHEVER SLOT IS EMPTY.** ⚠️ The first cut put it only in the third slot, so at the FIRST tablet — the
   * state reached by swiping right — the left slot had nothing in it (the owner found it). ⚠️ Left is gated on `count > 1` because
   * with one tablet BOTH sides are empty and two identical controls would be a puzzle rather than a choice.
   */
  const plusL = peerSlot(HOME_BANDS.addSlot, 'left');
  const plusR = peerSlot(HOME_BANDS.addSlot, 'right');
  const stC = carouselStage(HOME_BANDS.addSlot, 1, 3).centre;
  const mid = (r: { x: number; w: number }) => r.x + r.w / 2;
  check('⚠️⚠️ a ghost tablet fills each EMPTY slot, slot-sized and on the floor, clear of the current tablet’s mark',
    flatHome.includes('testID="home-add-tablet-left"')
      && flatHome.includes("!view.hasPrev && view.count > 1")
      && flatHome.includes('!view.hasNext ?')
      && Math.abs(plusL.y + plusL.h - (stC.y + stC.h)) < 1e-9
      && Math.abs(plusR.y + plusR.h - (stC.y + stC.h)) < 1e-9
      && mid(plusL) < stC.x && mid(plusR) > stC.x + stC.w
      && plusL.x >= 0 && plusR.x + plusR.w <= DECOR_BOARD.w,
    `left ${plusL.w.toFixed(1)}×${plusL.h.toFixed(1)} · right ${plusR.w.toFixed(1)}×${plusR.h.toFixed(1)}`);

  /**
   * ⚠️⚠️ **THE ＋ IS DRAWN, NOT TYPED** (owner, 2026-11-09: *"The center alignment of the + is off"*). ⚠️ A `Text` glyph is
   * centred by its FONT metrics, and a fullwidth `＋` plus Android's font padding disagree — the mark sat up and left however the
   * box was aligned. ⚠️ It moved into `TabletGhost` when the control became tablet-shaped, so the assertion follows it: inside
   * that component there must be **no `fontSize`** and the mark must be `Path` strokes. Turning it back into a glyph fails here
   * rather than on the owner's screen.
   */
  const ghostSrc = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'components', 'home', 'tablet.tsx'), 'utf8'))
    .replace(/\s+/g, ' ');
  const ghostAt = ghostSrc.indexOf('export function TabletGhost');
  const ghostBlock = ghostAt < 0 ? '' : ghostSrc.slice(ghostAt, ghostSrc.indexOf('export function Tablet(', ghostAt));
  check('⚠️⚠️ the ＋ inside the ghost tablet is DRAWN from two stroked paths — no font metrics to mis-centre it',
    ghostBlock.length > 0 && !ghostBlock.includes('fontSize') && ghostBlock.includes('strokeLinecap'),
    ghostBlock.length === 0 ? 'TabletGhost not found' : `${ghostBlock.length} chars`);

  /**
   * ⚠️⚠️ **SWIPE REPLACED THE ARROWS** (owner, 2026-11-09: *"remove the < and > buttons and instead design a swiping motion to
   * scroll thru the tablets. Note to make a hint to user on this mechanism"*).
   * ⚠️ **A DELIBERATE DEVIATION FROM `1b`**, which draws `nav · carousel prev/next` and a `touch · carousel next` layer — both
   * removed at the owner's instruction, and `HOME_BANDS.carouselNext/PrevTouch` deleted with them so no dead bands survive.
   * ⚠️ What must remain true of the replacement: the arrows are ABSENT, the swipe surface is an ANCESTOR of the tablets (so a tap
   * still reaches the sheet and the ＋), it claims only on a MOVEMENT that is horizontal and dominant, it commits on RELEASE at the
   * larger threshold, and it pages through `pageStep` so the ends clamp instead of wrapping.
   */
  /** ⚠️ Both locales, by KEY, for the hint below — a copy that exists in one language teaches a gesture only to half the users. */
  const EN_KEYS = Object.keys(MESSAGES.en as unknown as Record<string, string>);
  const ZH_KEYS = Object.keys(MESSAGES.zh as unknown as Record<string, string>);
  check('⚠️⚠️ the arrows are GONE and a swipe surface wraps the tablets — claim on move, commit on release, ends clamp',
    !homeSrc.includes('home-tablet-next')
      && !homeSrc.includes('home-tablet-prev')
      && !homeSrc.includes('carouselNextTouch')
      && flatHome.includes('testID="home-tablet-stage"')
      && flatHome.includes('{...swipe.panHandlers}')
      && flatHome.includes('onMoveShouldSetPanResponder')
      && flatHome.includes('onPanResponderRelease')
      /** Claimed only for a horizontal, dominant movement — otherwise a diagonal drag on a scrolling screen turns a page. */
      && flatHome.includes('Math.abs(g.dx) > SWIPE_CLAIM && Math.abs(g.dx) > Math.abs(g.dy) * 1.4')
      && flatHome.includes('onMoveShouldSetPanResponderCapture')
      /** ⚠️ The commit + clamp live in `pageAfterSwipe` now — asserted by the direction check below. */
      && flatHome.includes('pageAfterSwipe(page, ancestors.length'),
    `arrows=${homeSrc.includes('home-tablet-next')} stage=${flatHome.includes('testID="home-tablet-stage"')}`);

  /**
   * ⚠️⚠️ **THE SWIPE SURFACE MUST COVER ALL THREE SLOTS AND HAVE REAL AREA.** ⚠️ Every child of the stage is absolutely
   * positioned, so a zero-size wrapper would receive no touch at all — the failure would look like "swipe does nothing".
   * ⚠️ And it is measured over the slots that ALWAYS exist, not the neighbours that happen to: on the first and last tablet a
   * peer is missing, yet the finger still lands where that slot is.
   */
  const sb = stageBounds(HOME_BANDS.addSlot);
  const slotL = peerSlot(HOME_BANDS.addSlot, 'left');
  const slotR = peerSlot(HOME_BANDS.addSlot, 'right');
  const slotC = carouselStage(HOME_BANDS.addSlot, 1, 3).centre;
  check('⚠️⚠️ the swipe surface spans the three-tablet stage with real area, not a zero-size box',
    sb.w > 0 && sb.h > 0
      && sb.x <= Math.min(slotL.x, slotC.x, slotR.x) + 1e-9
      && sb.x + sb.w >= Math.max(slotL.x + slotL.w, slotC.x + slotC.w, slotR.x + slotR.w) - 1e-9
      && sb.y <= slotC.y + 1e-9 && sb.y + sb.h >= slotC.y + slotC.h - 1e-9,
    `${sb.w.toFixed(1)}×${sb.h.toFixed(1)} at ${sb.x.toFixed(1)},${sb.y.toFixed(1)}`);

  /**
   * ⚠️⚠️ **THE HINT IS THE BOARD'S OWN COPY, AND ONLY WHEN THERE IS SOMETHING TO SWIPE.**
   * `EN · 1b` sets `hint · cta` to *"Swipe to bring a tablet forward"* exactly where `1a` sets *"Offer something meaningful, once a
   * day"* — so this is a board string, not invented copy. ⚠️ With ONE tablet a swipe instruction would be a lie, which is why the
   * count guard exists; and both locales must carry the key, or one language teaches a gesture the other does not.
   */
  check('⚠️⚠️ the swipe hint shows for 2+ tablets, uses the board\'s copy, and exists in both locales',
    flatHome.includes("view.kind === 'tablet' && view.count > 1 ? 'home.swipeHint' : 'home.ctaHint'")
      && EN_KEYS.includes('home.swipeHint') && ZH_KEYS.includes('home.swipeHint'),
    `${EN_KEYS.includes('home.swipeHint')}/${ZH_KEYS.includes('home.swipeHint')}`);

  /**
   * ⚠️⚠️ **THE CTA'S SHAPE IS THE BOARD'S, NOT A PILL** (owner, 2026-11-09: *"the \"Begin an offering\" button style doesn't match the
   * penpot design. the corner radius and the border"*).
   *
   * ⚠️ `EN · 1b`'s `btn · Make an Offering · 献供` is `20,676 350×66` with **radius 18**, fill `#c23b22`, **stroke `#1a1a1a` 2.5
   * INNER**, plus a separate `btn · Make an Offering (shadow)` at `20,680` filled `#9a2b18` — a **solid lip 4 board px lower**.
   * ⚠️ The app had `radius.pill` (999) and **no border**: exactly the two things the owner named. ⚠️ Asserted against the token AND
   * the source, because the failure was a *style value*, which nothing else in the suite looks at.
   */
  const tokenSrc = readFileSync(join(PROJECT_ROOT, 'src', 'theme', 'tokens.ts'), 'utf8');
  check('⚠️⚠️ the CTA is the board\'s shape: radius 18, a 2.5 inner ink stroke, and a solid lip 4 px below',
    radius.xl === 18
      && /\n  xl: 18,/.test(tokenSrc)
      && flatHome.includes('const CTA_STROKE = 2.5')
      && flatHome.includes('const CTA_LIP = 4')
      && flatHome.includes('borderColor: brand.ink')
      && flatHome.includes('ctaShape(s)')
      /** ⚠️ The pill radius must be GONE from the CTA — that was the mismatch. */
      && !flatHome.includes('radius.pill * s')
      && flatHome.includes('styles.ctaLip')
      /** ⚠️ The lip is the board's own `+4`, not an eyeballed offset. */
      && flatHome.includes('HOME_BANDS.cta.y + CTA_LIP'),
    `xl=${radius.xl} stroke=${flatHome.includes('const CTA_STROKE = 2.5')} lip=${flatHome.includes('const CTA_LIP = 4')} pillGone=${!flatHome.includes('radius.pill * s')}`);

  /**
   * ⚠️⚠️ **THE THREE-TABLET STAGE IS `EN · 1b`'s, CHECKED AGAINST THE BOARD'S OWN RECTS** (owner: *"Refer to En-1b i should
   * see 3 tablets"*). ⚠️ The board draws `tablet · centre` `129×307`, `tablet · left/right` `93×221`, at centres `±92` apart.
   * ⚠️ Those become ratios here — `93/129`, `221/307`, `92/129` — because this app's centre is drawn at `TABLET_SCALE` (the
   * owner shrank it separately), so copying the board's absolute pixels would draw three tablets the SAME size and lose the
   * hierarchy. ⚠️ Asserted against the board's numbers so the ratios cannot drift away from the source.
   */
  check('⚠️⚠️ the neighbour ratios ARE the board\'s (93/129 · 221/307 · 92/129)',
    Math.abs(NEIGHBOUR_SCALE - 93 / 129) < 0.002
      && Math.abs(NEIGHBOUR_SCALE - 221 / 307) < 0.002
      && Math.abs(NEIGHBOUR_OFFSET - 92 / 129) < 0.002,
    `${NEIGHBOUR_SCALE} vs ${(93 / 129).toFixed(4)}/${(221 / 307).toFixed(4)} · offset ${NEIGHBOUR_OFFSET} vs ${(92 / 129).toFixed(4)}`);

  /**
   * ⚠️ **THREE IN THE MIDDLE, TWO AT THE ENDS** — and never a ghost: a neighbour exists only where an ancestor exists.
   */
  const st0 = carouselStage(HOME_BANDS.addSlot, 0, 3);
  const st1 = carouselStage(HOME_BANDS.addSlot, 1, 3);
  const st2 = carouselStage(HOME_BANDS.addSlot, 2, 3);
  const stOnly = carouselStage(HOME_BANDS.addSlot, 0, 1);
  check('⚠️⚠️ the stage shows THREE tablets in the middle, TWO at the first and last, ONE when alone',
    st0.left === null && st0.right !== null
      && st1.left !== null && st1.right !== null
      && st2.left !== null && st2.right === null
      && stOnly.left === null && stOnly.right === null);

  /**
   * ⚠️ **THE PEERS ARE SMALLER, SIT ON THE SAME FLOOR, AND MIRROR** — the three facts the board draws. A peer that floated,
   * or matched the centre's size, would not be `1b`.
   */
  const floorOf = (b: { y: number; h: number }) => b.y + b.h;
  const midOfBox = (b: { x: number; w: number }) => b.x + b.w / 2;
  check('⚠️⚠️ each peer is 0.72 of the centre, stands on the same floor, and mirrors its twin',
    st1.left !== null && st1.right !== null
      && Math.abs(st1.left.w - st1.centre.w * NEIGHBOUR_SCALE) < 1e-9
      && Math.abs(st1.left.h - st1.centre.h * NEIGHBOUR_SCALE) < 1e-9
      && Math.abs(floorOf(st1.left) - floorOf(st1.centre)) < 1e-9
      && Math.abs(floorOf(st1.right) - floorOf(st1.centre)) < 1e-9
      && Math.abs((midOfBox(st1.centre) - midOfBox(st1.left)) - (midOfBox(st1.right) - midOfBox(st1.centre))) < 1e-9
      && st1.left.x >= 0 && st1.right !== null && st1.right.x + st1.right.w <= DECOR_BOARD.w,
    `left ${st1.left?.x.toFixed(1)} · centre ${midOfBox(st1.centre).toFixed(1)} · right ${(st1.right?.x ?? 0).toFixed(1)}`);

  const outsideZone = SLOTS.filter((s) => {
    const z = SLOT_HIT[s];
    const a = SLOT_ART[s];
    const up = topAllowance[s] ?? 0;
    return !(a.x >= z.x && a.y >= z.y - up && a.x + a.w <= z.x + z.w && a.y + a.h <= z.y + z.h);
  });
  check('⚠️⚠️ each ART rect sits INSIDE its own tap zone — a piece outside its zone cannot be tapped',
    outsideZone.length === 0, outsideZone.join(' '));
  /**
   * ⚠️⚠️ **THE BACKGROUND PRINT HANGS FROM THE ZONE'S TOP-CENTRE AT `BACKGROUND_OVERSHOOT`** (owner, 2026-11-09:
   * *"maintain top center alignment but reduce the background decoration another 20%"*).
   * ⚠️ **The TOP EDGE is asserted as the held value, not as a number** — that is what "maintain top center alignment"
   * means, and it is the assertion that would have caught the drift the centred shrink caused (it dropped the top ~13 px
   * while the body rose). ⚠️ The horizontal centre is asserted the same way, as an equality, so a future size change
   * cannot walk the print sideways either.
   */
  const bgArt = SLOT_ART.background;
  const bgW = SLOT_HIT.background.w * BACKGROUND_OVERSHOOT;
  const bgH = SLOT_HIT.background.h * BACKGROUND_OVERSHOOT;
  const bgX = SLOT_HIT.background.x + (SLOT_HIT.background.w - bgW) / 2;
  const bgTop = SLOT_HIT.background.y - SLOT_HIT.background.h * BACKGROUND_TOP_OFFSET;
  // ⚠️ The constants lead the failure text on purpose: when only a knob moved, the rect follows it, so `want === got`
  // below would read like a pass. Measured by moving each knob — see the fault test.
  check('⚠️⚠️ the background print is aligned top-centre at 68.8 %, with no lift above its edge',
    BACKGROUND_OVERSHOOT === 0.68816 && BACKGROUND_TOP_OFFSET === 0.028
      && Math.abs(bgArt.w - bgW) < 1e-9 && Math.abs(bgArt.h - bgH) < 1e-9
      && Math.abs(bgArt.x - bgX) < 1e-9 && Math.abs(bgArt.y - bgTop) < 1e-9
      // ⚠️ Top-CENTRE, so the two side margins are equal — a left anchor would pass the width check and walk sideways.
      && Math.abs((bgArt.x - SLOT_HIT.background.x)
        - (SLOT_HIT.background.x + SLOT_HIT.background.w - (bgArt.x + bgArt.w))) < 1e-9,
    `overshoot ${BACKGROUND_OVERSHOOT} · top ${BACKGROUND_TOP_OFFSET} · `
      + `${bgArt.w.toFixed(1)}×${bgArt.h.toFixed(1)} at (${bgArt.x.toFixed(1)}, ${bgArt.y.toFixed(1)}) (want ${bgW.toFixed(1)}×${bgH.toFixed(1)} at (${bgX.toFixed(1)}, ${bgTop.toFixed(1)}))`);
  /**
   * ⚠️ **THE TABLET DRAWS AT 72 % OF ITS BAND** — 20 % then a further 10 % (owner). ⚠️ Bottom-anchored: it gives up the
   * height from the TOP so its plinth stays on the table. ⚠️ The band itself must NOT shrink — it is also the ＋ slot's
   * tap target and the carousel's anchor.
   */
  const tab = tabletBox(HOME_BANDS.addSlot);
  check('⚠️⚠️ the tablet is 72 % of its band, centred, and still resting on the band floor',
    Math.abs(tab.w - HOME_BANDS.addSlot.w * TABLET_SCALE) < 1e-9
      && Math.abs(tab.h - HOME_BANDS.addSlot.h * TABLET_SCALE) < 1e-9
      && Math.abs(tab.x * 2 + tab.w - HOME_BANDS.addSlot.w) < 1e-9
      && Math.abs(tab.y + tab.h - HOME_BANDS.addSlot.h) < 1e-9
      && TABLET_SCALE === 0.72,
    `${tab.w.toFixed(1)}×${tab.h.toFixed(1)} in ${HOME_BANDS.addSlot.w}×${HOME_BANDS.addSlot.h}`);

  /**
   * ⚠️⚠️ **ONLY THE SLOT'S OWN CATEGORY IS OFFERED** — the acceptance line SCRUM-205 exists for. ⚠️ Asserted by
   * CATEGORY, not by a list of codes, so a new decoration cannot silently escape it: a new BACKGROUND print still
   * may not appear in a side slot.
   */
  const everyCode = DECORATIONS.map((d) => d.code);
  check('⚠️⚠️ a slot offers ONLY its own category — a side slot never offers the background print',
    SLOTS.every((s) => {
      const opts = optionsForSlot(s, everyCode, null);
      return opts.length > 0 && opts.every((o) => o.decoration.category === SLOT_CATEGORY[s]);
    }));
  // ⚠️ POSITIVE CONTROL — the filter is not empty-by-accident: the SIDE slots really do offer two (S14).
  check('⚠️⚠️ the side slots offer the TWO placeable sets — and NEVER the Festive Set, which is a bundle',
    optionsForSlot('side_left', everyCode, null).length === 2
      && optionsForSlot('side_left', everyCode, null).every((o) => o.code !== 'festive_set')
      && optionsForSlot('background', everyCode, null).every((o) => o.code === 'zhong_kui'));
  /**
   * ⚠️⚠️ **A COMPOSED DECORATION IS A SKU, NOT A CHOICE** (owner, 2026-11-09). Asserted by `composedOf` rather than by
   * the code, so a future bundle cannot sneak into a picker: whatever the catalogue marks composed must never appear in
   * ANY slot's options, and must draw in no slot at all.
   */
  const composed = DECORATIONS.filter((d) => d.composedOf !== undefined);
  check('⚠️⚠️ every COMPOSED decoration is absent from every slot\'s options',
    composed.length === 1 && composed[0].code === 'festive_set'
      && SLOTS.every((s) => optionsForSlot(s, everyCode, null).every((o) => o.decoration.composedOf === undefined)));
  check('⚠️ …and it is made of the other four — the same set `decorations_catalog.composed_of` names',
    composed[0].composedOf?.slice().sort().join(',') === 'door_gods,lanterns,spring_couplets,zhong_kui');
  check('⚠️ an UNOWNED item is listed but NOT selectable, and an equipped one is not re-equipable',
    (() => {
      const o = optionsForSlot('side_left', ['spring_couplets'], 'spring_couplets');
      const equipped = o.find((x) => x.code === 'spring_couplets');
      const unowned = o.find((x) => x.code === 'door_gods');
      return equipped !== undefined && equipped.state === 'equipped' && !equipped.selectable
        && unowned !== undefined && unowned.state === 'unowned' && !unowned.selectable;
    })());

  /**
   * ⚠️⚠️ **THE SHEET HAS TWO HEIGHTS BECAUSE TWO BOARDS DRAW IT.** `1f2` (two options) is panel 520 with rows
   * 598/682; `1f3`/`1f4` (three) are panel 440 with rows 518/602/686. A frozen height is wrong on the other, and a
   * panel that stops short of 844 leaves a strip of shrine showing under the sheet.
   */
  const twoOpts = sheetLayout(2);
  const threeOpts = sheetLayout(3);
  check('⚠️⚠️ the picker sheet reproduces BOTH boards: 2 options → 520, 3 options → 440',
    twoOpts.panel.y === 520 && threeOpts.panel.y === 440
      && twoOpts.rows.map((r) => r.y).join(',') === '598,682'
      && threeOpts.rows.map((r) => r.y).join(',') === '518,602,686');
  check('⚠️ …and the panel always reaches the board bottom, with the button at the board\'s 774…826',
    twoOpts.panel.y + twoOpts.panel.h === DECOR_BOARD.h
      && threeOpts.panel.y + threeOpts.panel.h === DECOR_BOARD.h
      && threeOpts.button.y === 774 && threeOpts.button.y + threeOpts.button.h === 826);

  /**
   * ⚠️⚠️ **THE DRAW PLAN** — what the shrine paints, from what the server said is equipped. ⚠️ The Festive Set is an
   * AMALGAMATION (`EN · 1e` draws all four pieces), so equipping it must light five slots rather than squeeze four
   * motifs into one — and an explicitly equipped piece must keep its own slot.
   */
  const noDecor: Record<string, null> = {
    top_left: null, top_middle: null, top_right: null, side_left: null, side_right: null, background: null,
  };
  check('⚠️ nothing equipped draws NOTHING — the shrine is not decorated by default',
    drawPlan(noDecor as never).length === 0);
  const lanternOnly = drawPlan({ ...noDecor, top_left: 'lanterns' } as never);
  check('⚠️⚠️ a TOP set lights BOTH corners — `1d` draws a lantern in each, from ONE equip',
    lanternOnly.length === 2
      && lanternOnly.map((p) => p.slot).join(',') === 'top_left,top_right'
      && lanternOnly.every((p) => p.behind === false),
    lanternOnly.map((p) => `${p.slot}:${p.code}`).join(' '));
  const coupletsOnly = drawPlan({ ...noDecor, side_right: 'spring_couplets' } as never);
  check('⚠️⚠️ a COUPLET SET is a TRIO — 横批 across the top-middle plus a scroll down each side',
    coupletsOnly.length === 3
      && coupletsOnly.map((p) => p.slot).join(',') === 'top_middle,side_left,side_right',
    coupletsOnly.map((p) => p.slot).join(','));
  /**
   * ⚠️⚠️ **DOOR GODS ARE A PAIR — left and right, NO top piece** (owner, 2026-11-09, answering SCRUM-228:
   * *"No door god is a left right only, no top"*). ⚠️ They had carried the couplets' `top_middle` **by inference** from
   * an earlier *"the door Gods is also a trio one"*, and drew two PORTRAIT panels stretched into a 162 × 46 band.
   * ⚠️ This is a deliberate reversal of that line, so the assertion is the record: a future reader who "restores" the
   * trio is contradicted here rather than silently obeyed.
   */
  const doorGodsOnly = drawPlan({ ...noDecor, side_left: 'door_gods' } as never);
  check('⚠️⚠️ DOOR GODS are a PAIR — a leaf each side and NO top-middle piece (SCRUM-228)',
    doorGodsOnly.length === 2
      && doorGodsOnly.map((p) => p.slot).join(',') === 'side_left,side_right',
    doorGodsOnly.map((p) => p.slot).join(','));
  /**
   * ⚠️ **THE CONSEQUENCE THE RULING BUYS:** `top_middle` is now the **couplets' 横批 and nothing else**, so a
   * door-gods altar leaves that band CLEAR and the chip still shows. ⚠️ Before the ruling the door gods hid the chip —
   * a set with no business in that band was removing the only way in.
   */
  check("⚠️ …and they leave the 横批 band CLEAR, so the chip still shows — top-middle is the couplets' alone",
    chipBandClear(doorGodsOnly, HOME_BANDS.templeChip));
  /**
   * ⚠️⚠️ **ONE DOOR LEAF PER SIDE — never the card's pair** (owner, 2026-11-09: *"door gods should be 1 per side not 2
   * per side"*).
   *
   * ⚠️ A side slot's art rect is **41 × 160** and `DOORGODS` is **85.1 × 72 with TWO leaves**, so without a variant the
   * altar stretched the pair into the strip and drew **FOUR door gods with their spears crossing** — caught on glass,
   * not by a gate. The couplets and lanterns already had their per-slot split; door gods were the one set missing it.
   */
  check('⚠️⚠️ every DOOR GOD piece draws a DISTINCT leaf variant (leaf-left / leaf-right), never the pair motif',
    doorGodsOnly.length === 2
      && doorGodsOnly.find((p) => p.slot === 'side_left')?.art === 'leaf-left'
      && doorGodsOnly.find((p) => p.slot === 'side_right')?.art === 'leaf-right',
    doorGodsOnly.map((p) => `${p.slot}:${p.art ?? 'pair-motif'}`).join(' '));
  /**
   * ⚠️⚠️ **THE RIGHT ONE IS MIRRORED** (owner, 2026-11-09 — the two sides were drawn identically: *"The right one is
   * mirrored"*). ⚠️ A 門神 pair is **matching but opposite**, so the same leaf twice is wrong even when each side holds
   * one leaf. ⚠️ `side_right` is the only slot with a partner; the lanterns are symmetric and the corners do not flip.
   */
  check('⚠️⚠️ the door gods are TWO DISTINCT drawings — neither is mirrored (SCRUM-226: distinct leaves, not a flip)',
    doorGodsOnly.find((p) => p.slot === 'side_right')?.mirror === false
      && doorGodsOnly.find((p) => p.slot === 'side_left')?.mirror === false,
    doorGodsOnly.map((p) => `${p.slot}:mirror=${String(p.mirror)}`).join(' '));
  // ⚠️ POSITIVE CONTROL — a symmetric pair must NOT flip, or "mirror everything" would pass this.
  check('⚠️ guard: the lanterns are symmetric, so their corners are not mirrored',
    lanternOnly.every((p) => p.mirror === false),
    lanternOnly.map((p) => `${p.slot}:mirror=${String(p.mirror)}`).join(' '));
  // ⚠️ POSITIVE CONTROL — the variant must be the reason, not a coincidence of some other field.
  check('⚠️ guard: without the variant the pair motif is what a side would get — the defect that shipped',
    artVariantFor('door_gods', 'side_left') === 'leaf-left'
      && artVariantFor('door_gods', 'side_right') === 'leaf-right'
      && artVariantFor('lanterns', 'top_left') === 'single'
      && artVariantFor('zhong_kui', 'background') === undefined);
  const backgroundOnly = drawPlan({ ...noDecor, background: 'zhong_kui' } as never);
  check('⚠️ the BACKGROUND print draws BEHIND the tablet — the z-order `1e` depends on',
    backgroundOnly.length === 1 && backgroundOnly[0].behind === true);
  const setPlan = drawPlan({ ...noDecor, side_left: 'festive_set' } as never);
  check('⚠️⚠️ the FESTIVE SET draws NOTHING — it is a bundle, not an altarpiece (owner, 2026-11-09)',
    setPlan.length === 0, String(setPlan.length));

  /**
   * ⚠️⚠️ **THE CHIP IS THE EMPTY-STATE AFFORDANCE** — `SCRUM-225`, answered by the owner 2026-11-09: *"If that position
   * is empty then show the Chip, else clicking on the decoration enters the customizing workflow too."*
   *
   * ⚠️ Asserted as a RULE (`chipBandClear`), not as a style flag: the chip is shown when nothing is drawn through its
   * band, and the piece that IS there becomes the button. ⚠️ The overlap itself is asserted too — if a future decoration
   * stops intersecting the band, this decision becomes pointless and the check should say so rather than pass quietly.
   */
  check('⚠️ the chip\'s band really does sit inside the top decoration band (why SCRUM-225 existed)',
    rectsOverlap(SLOT_ART.top_left, HOME_BANDS.templeChip)
      && rectsOverlap(SLOT_ART.top_middle, HOME_BANDS.templeChip));
  check('⚠️⚠️ an EMPTY altar keeps the chip — it is the only way in when nothing is drawn there',
    chipBandClear([], HOME_BANDS.templeChip) && chipBandClear(backgroundOnly, HOME_BANDS.templeChip));
  check('⚠️⚠️ a TOP decoration HIDES the chip — the piece becomes the way in (the owner\'s rule)',
    !chipBandClear(lanternOnly, HOME_BANDS.templeChip)
      && !chipBandClear(coupletsOnly, HOME_BANDS.templeChip));
  check('⚠️ …and the screen follows the rule rather than always drawing the chip or always hiding it',
    (() => {
      const src = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'app', 'index.tsx'), 'utf8'));
      return src.includes('chipBandClear(plan, HOME_BANDS.templeChip)')
        && /showChip \? \(/.test(src)
        && src.includes('onEnter={customize ? undefined : enterCustomize}');
    })());
  /**
   * ⚠️⚠️ **EVERY decoration is the way in, not only the one under the chip** (owner, 2026-11-09: *"the mode change needs
   * to work on all components of decorations"*). ⚠️ The first cut made only the piece overlapping the chip's band
   * tappable, so the LEFT lantern opened customising and the RIGHT one (301,210 — outside the band at 28–252) did nothing.
   * ⚠️ Asserted on the layer's SOURCE: `piecesIn` must hand `onEnter` to every piece and must not test the band, and the
   * testID must be unconditional — a band filter creeping back in would make this fail rather than quietly return.
   */
  check('⚠️⚠️ every drawn piece is pressable — the layer does not filter by the chip\'s band',
    (() => {
      const src = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'components', 'home', 'decor-layer.tsx'), 'utf8'));
      return !src.includes('rectsOverlap')
        && !src.includes('inBand')
        && src.includes('onPress={onEnter}')
        && src.includes('testID={onEnter === undefined ? undefined : `decor-piece-${p.slot}`}');
    })());

  /**
   * ⚠️⚠️ **TWO MODES, ONE RECTANGLE** (owner, 2026-11-09): *"the shrine customization for the Background and the Add new
   * tablet UI now overlaps and this is an issue… in customization mode, the add tablet interface should be hidden."*
   *
   * ⚠️ The background zone (`101,288 190×320`) sits ON TOP of the ＋ slot (`131,285 129×307`) — asserted here, because
   * that overlap is the reason the split exists and a future re-measure should not silently un-justify it. ⚠️ The rest
   * is source-level: the ＋ is not rendered while customising, the tablet stays visible but INERT (hiding the art would
   * empty the shrine), and the carousel goes with the ＋.
   */
  check('⚠️ the background zone really does cover the ＋ slot (why the two modes were needed)',
    rectsOverlap(SLOT_HIT.background, HOME_BANDS.addSlot));
  check('⚠️⚠️ customising HIDES the add-tablet ＋ and makes the tablet inert',
    (() => {
      const src = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'app', 'index.tsx'), 'utf8'));
      /** ⚠️ Whitespace-flattened so the shape is what is asserted, not the indentation. */
      const flat = src.replace(/\s+/g, ' ');
      /**
       * ⚠️⚠️ **THE GUARD GOES INSIDE THE EMPTY BRANCH, AND GLASS FOUND OUT WHY.** The first cut wrote
       * `{customize ? null : view.kind === 'empty' ? (＋) : (tablet)}` — an OUTER guard that short-circuits BOTH
       * branches, so entering customising **deleted the tablet** instead of making it inert. ⚠️ This check passed anyway
       * because it only matched source strings; it now pins the STRUCTURE and forbids the broken shape by name.
       */
      return flat.includes("{view.kind === 'empty' ? ( customize ? null : (")
        && !flat.includes('customize ? null : view.kind === ')
        && flat.includes('disabled={!mayEdit || customize}')
        && flat.includes('testID="home-tablet"')
        /**
         * ⚠️ **Three controls must hide while customising, asserted BY SHAPE, not by a count.** This used to count the
         * occurrences of `!customize && view.kind === 'tablet'` and expect exactly 2 (the arrows) — a number that broke the
         * moment the add-tablet ＋ arrived, without saying anything about whether the new control was guarded. Pinning each
         * control's own clause says *what* must be hidden and fails only if one of them loses its guard.
         */
        && flat.includes("!customize && view.kind === 'tablet' && mayEdit && !capReached(view.count, ancestorCap)");
    })());

  /**
   * ⚠️⚠️ **TAP OUTSIDE TO LEAVE** (owner, 2026-11-09): *"Tapping outside of the customization options should return me to
   * normal mode with the tablets and tablet controls."*
   *
   * ⚠️ Order is the whole correctness argument: the catcher must be painted BEFORE the six zones (or a slot tap would exit
   * instead of opening its picker), and the chip and the sheet are painted after the overlay so they stay on top. ⚠️ And
   * leaving the SCREEN has to leave the mode too, because the CTA and the tab bar paint above the catcher — asserted here
   * so a refactor cannot quietly drop either half.
   */
  check('⚠️⚠️ the tap-outside catcher exists, sits UNDER the zones, and exits customising',
    (() => {
      const src = stripComments(readFileSync(join(PROJECT_ROOT, 'src', 'components', 'home', 'decor-layer.tsx'), 'utf8'));
      const catcher = src.indexOf('decor-scrim-outside');
      const firstZone = src.indexOf('decor-slot-${slot}');
      return catcher > 0 && firstZone > catcher && src.includes('onPress={onExit}');
    })());
  check('⚠️ …and leaving the screen resets the mode (the CTA and tab bar paint above the catcher)',
    codeOnly(readFileSync(join(PROJECT_ROOT, 'src', 'app', 'index.tsx'), 'utf8')).includes('setCustomize(false)'));

  /**
   * ⚠️⚠️ **A SET'S PIECE IS NOT ALWAYS THE SET'S FACE.** The couplets' top-middle piece is the **横批 banner**, not the
   * pair of scrolls — the owner's correction, and `1e` draws it at 141 × 40 (a squat banner, not a scroll). ⚠️ So the
   * drawing is chosen by SLOT, and the banner has art of its own rather than the pair stretched into a wide box —
   * which is exactly how it looked on glass before this.
   */
  check('⚠️⚠️ the COUPLETS\' pieces each use their OWN drawing: 横批 on top, ONE scroll per side',
    artVariantFor('spring_couplets', 'top_middle') === 'crown'
      && artVariantFor('spring_couplets', 'side_left') === 'scroll'
      && artVariantFor('spring_couplets', 'side_right') === 'scroll');
  check('⚠️⚠️ a LANTERN on the altar is ONE lantern — the pair motif is the store card\'s',
    artVariantFor('lanterns', 'top_left') === 'single' && artVariantFor('lanterns', 'top_right') === 'single');
  const ART_SRC_TXT = readFileSync(join(PROJECT_ROOT, 'src', 'components', 'decoration-art.tsx'), 'utf8');
  /**
   * ⚠️ **Re-pointed at `BOARD_ART` when the banners grew.** This asserted `SLOT_ART === the ported box`, which held only
   * while the altar drew every piece at the board's size; the owner's +20 %/+15 % broke that equality **on purpose**, and a
   * stretched piece is now the expected state (`preserveAspectRatio="none"`). What the check is really protecting is that
   * the ported drawing was traced at the **board's** measurement rather than invented — so it compares against `BOARD_ART`,
   * and the growth check above carries the rect from there.
   */
  check('⚠️ …and every second drawing is ported at the board\'s own box (the altar then scales it)',
    ART_SRC_TXT.includes('box: [141, 40]') && ART_SRC_TXT.includes('box: [52, 66]')
      && ART_SRC_TXT.includes('box: [41, 160]')
      && BOARD_ART.top_middle.w === 141 && BOARD_ART.top_middle.h === 40
      && BOARD_ART.top_left.w === 52 && BOARD_ART.top_left.h === 66
      && BOARD_ART.side_left.w === 41 && BOARD_ART.side_left.h === 160,
    `${BOARD_ART.top_middle.w}×${BOARD_ART.top_middle.h} · ${BOARD_ART.top_left.w}×${BOARD_ART.top_left.h} · ${BOARD_ART.side_left.w}×${BOARD_ART.side_left.h}`);
  check('⚠️ …and the altar passes the variant through, so the banner is not silently replaced',
    readFileSync(join(PROJECT_ROOT, 'src', 'components', 'home', 'decor-layer.tsx'), 'utf8').includes('art={p.art}'));
  /**
   * ⚠️⚠️ **THE SLOT→CATEGORY RULE IS NOT COPIED.** `domain/catalogue.ts` owns `SLOT_CATEGORY` (S14j/S14k) and
   * `equip_decoration` enforces it; a second table in `decorate.ts` would be the "two implementations of one rule"
   * this project keeps deleting — and the day they disagree, a slot offers what the server will refuse.
   */
  const DECORATE_SRC = readFileSync(join(PROJECT_ROOT, 'src', 'lib', 'decorate.ts'), 'utf8');
  check('⚠️⚠️ `decorate.ts` IMPORTS SLOT_CATEGORY — it does not restate the slot→category map',
    /import\s*\{[\s\S]*?SLOT_CATEGORY[\s\S]*?\}\s*from\s*'\.\.\/domain\/catalogue\.ts'/.test(DECORATE_SRC)
      && !/SLOT_CATEGORY\s*[:=]/.test(codeOnly(DECORATE_SRC)));
  check('⚠️ …and the altar hands the art a RECT, so a piece fills its measured box',
    readFileSync(join(PROJECT_ROOT, 'src', 'components', 'home', 'decor-layer.tsx'), 'utf8').includes('box={{')
      && readFileSync(join(PROJECT_ROOT, 'src', 'components', 'decoration-art.tsx'), 'utf8')
        .includes("preserveAspectRatio={box === undefined ? undefined : 'none'}"));



  /**
   * ⚠️⚠️ **THE SIZES MUST MATCH THE FILES ON DISK.** Since 2026-11-01 the art is five raster
   * cut-outs, and `ART_BOX` in `lib/offering-art.ts` MIRRORS each PNG's pixel size so the fitting can
   * happen in a pure module. ⚠️ **A mirror that drifts is worse than no mirror**: re-crop an image
   * and the box would silently letterbox or overflow it, with `tsc` perfectly happy — both numbers
   * are legal.
   *
   * ⚠️ So this reads each file's **IHDR** — bytes 16–23 of a PNG are width and height, big-endian —
   * and asserts the mirror agrees. It is the same posture as the HUD's two sets of numbers and the
   * tab bar's board values: the build's copy and the authority are compared, never assumed equal.
   */
  for (const code of artCodes()) {
    const file = join(PROJECT_ROOT, `assets/offerings/${code}.png`);
    if (!existsSync(file)) {
      check(`the art file for "${code}" exists`, false, file);
      continue;
    }
    const png = readFileSync(file);
    const isPng = png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    check(`⚠️ "${code}" is a real PNG (magic bytes, not a saved error page)`, isPng, file);
    const w = png.readUInt32BE(16);
    const h = png.readUInt32BE(20);
    const box = artSize(code);
    check(`⚠️ …and \`ART_BOX\` MATCHES it on disk (${w}×${h})`,
      box.w === w && box.h === h, `mirror says ${box.w}×${box.h}, file says ${w}×${h}`);
    // ⚠️ A cropped cut-out must not be square-by-accident: the padding was removed on purpose.
    check(`…and it is a CROPPED cut-out, not the 1024×1024 original`,
      !(w === 1024 && h === 1024), `${w}×${h}`);
  }

  // ── ⚠️ THE ART — every catalogue code must have an illustration ─────────────
  check('⚠️ EVERY catalogue offering has art (none ships as a blank card)',
    artCodes().every((c) => { const b = artSize(c); return b.w > 0 && b.h > 0; }),
    artCodes().map((c) => `${c}:${artSize(c).w}x${artSize(c).h}`).join(' '));
  check('⚠️ the art aspects DIFFER — so a single fixed box would distort them',
    new Set(artCodes().map((c) => artSize(c).w / artSize(c).h)).size > 1);
  check('⚠️ `fitArt` CONTAINS — one scale for both axes, so nothing is stretched',
    (() => { const f = fitArt('wealth_bundle', 100, 100);
      return Math.abs(f.width / f.height - artSize('wealth_bundle').w / artSize('wealth_bundle').h) < 1e-9; })());
  check('…and it never overflows the box it is given',
    artCodes().every((c) => { const f = fitArt(c, 110, 80); return f.width <= 110.001 && f.height <= 80.001; }));
  // ⚠️ POSITIVE CONTROL — the fit must actually USE the box, not collapse to zero.
  check('⚠️ guard: the fit is not degenerate — it TOUCHES the box on the limiting axis',
    artCodes().every((c) => {
      const b = artSize(c);
      const f = fitArt(c, 220, 106);
      return Math.abs(Math.max(f.width / 220, f.height / 106) - 1) < 1e-9
        && f.width <= 220.001 && f.height <= 106.001
        && Math.abs(f.width / f.height - b.w / b.h) < 1e-9;
    }));
}

function ancestorSheetChecks(): void {
  section('23 · The tablet sheet — the ladder, the cap, and btrim (SCRUM-168)');

  // ── the ladder, exactly as `save_ancestor` and both policies spell it ──────
  check('the ladder is exactly head · co_head · elder',
    [...EDIT_ROLES].join(',') === 'head,co_head,elder');
  for (const r of ['head', 'co_head', 'elder']) check(`  ${r} may edit tablets`, canEditTablets(r));
  check('⚠️ a plain MEMBER may not (the RPC raises 42501, the policy filters SILENTLY)',
    !canEditTablets('member'));
  check('…and not-signed-in is not a role', !canEditTablets(null) && !canEditTablets(undefined));

  // ── the limits, from the CHECK constraints ────────────────────────────────
  check('surname max is the CHECK cr 20', SURNAME_MAX === 20);
  check('given name max is the CHECK cr 40', GIVEN_NAME_MAX === 40);
  check('relationship max is the CHECK cr 20', RELATIONSHIP_MAX === 20);

  // ── ⚠️ btrim FIRST — a surname of spaces is empty on the server too ──────
  check('a blank surname is refused', sheetProblem({ surname: '', givenName: '', relationship: '' }) === 'surname_required');
  check('⚠️ and so is a surname of THREE SPACES (the server btrims, so must this)',
    sheetProblem({ surname: '   ', givenName: '', relationship: '' }) === 'surname_required');
  check('20 characters is accepted', sheetProblem({ surname: 'x'.repeat(20), givenName: '', relationship: '' }) === null);
  check('21 is not', sheetProblem({ surname: 'x'.repeat(21), givenName: '', relationship: '' }) === 'surname_too_long');
  check('a 41-character given name is too long',
    sheetProblem({ surname: 'Tan', givenName: 'y'.repeat(41), relationship: '' }) === 'given_name_too_long');
  check('a 21-character relationship is too long',
    sheetProblem({ surname: 'Tan', givenName: '', relationship: 'z'.repeat(21) }) === 'relationship_too_long');

  // ── normalise mirrors nullif(btrim(...), '') ─────────────────────────────
  const clean = normaliseAncestorForm({ surname: '  Tan  ', givenName: '  ', relationship: ' Father ' });
  check('the form is trimmed', clean.surname === 'Tan' && clean.relationship === 'Father', JSON.stringify(clean));
  check('⚠️ a blank optional field becomes NULL, not an empty string (nullif)', clean.givenName === null);

  // ── the cap, from clans.ancestor_cap ─────────────────────────────────────
  check('the cap is 10 (clans.ancestor_cap default)', ANCESTOR_CAP === 10);
  check("⚠️ …and NOT the altar display cap of 4: the board pages, it does not refuse",
    ANCESTOR_CAP !== 4);
  check('9 live tablets is not full', !capReached(9));
  check('⚠️ 10 IS full — `>=`, not `>` (the 11th insert is what the trigger refuses)', capReached(10));
  check('…and 2 slots remain at 8', slotsRemaining(8) === 2);
  check('…and a legacy over-cap clan does not underflow', slotsRemaining(14) === 0);

  // ── the PURCHASABLE slots (SCRUM-47) — the cap is the clan's, not a constant ──
  check('⚠️ capReached follows the clan cap, not the 10 constant (10 live at cap 12 is not full)',
    capReached(10, 12) === false && capReached(12, 12) === true && capReached(13, 12) === true);
  check('…and slotsRemaining follows the cap too', slotsRemaining(10, 12) === 2 && slotsRemaining(12, 12) === 0);
  check('the slot product mirror is slot_1 granting 1 slot', SLOT_PRODUCT_ID === 'slot_1' && SLOT_PRODUCT_SLOTS === 1);
  check('the cap ceiling mirror is 100 (clans.ancestor_cap CHECK)', SLOT_CAP_MAX === 100 && FREE_ANCESTOR_CAP === 10);
  check('the buyer rule: head · co_head only — elder · member · none are refused not_clan_head',
    slotBuyRefusal('head', 10) === null && slotBuyRefusal('co_head', 10) === null
      && slotBuyRefusal('elder', 10) === 'not_clan_head' && slotBuyRefusal('member', 10) === 'not_clan_head'
      && slotBuyRefusal(null, 10) === 'not_clan_head');
  check('…a clan at 100 (or 99 with a 1-slot product) is refused slot_cap_reached',
    slotBuyRefusal('head', 100) === 'slot_cap_reached' && slotBuyRefusal('head', 99) === null);
  check('…and a purchase raises the cap by the product slots', capAfterSlotPurchase(10) === 11 && capAfterSlotPurchase(98, 2) === 100);
  check('the free cap has ONE mirror constant — FREE_ANCESTOR_CAP aliases ANCESTOR_CAP', FREE_ANCESTOR_CAP === ANCESTOR_CAP && ANCESTOR_CAP === 10);

  // ── the slots readout reads the count that arrives WITH the cap — never a local 0 ──
  const manageSrc = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'clan', 'manage.tsx'),
    'utf8',
  );
  const slotsReadoutAt = manageSrc.indexOf("'clan.slotsCount'");
  const slotsReadoutBlock = slotsReadoutAt < 0 ? '' : manageSrc.slice(slotsReadoutAt, slotsReadoutAt + 200);
  check('the slots readout uses clan.ancestorCount (same read as ancestorCap) — no local 0 state',
    slotsReadoutBlock.includes('clan.ancestorCount') && slotsReadoutBlock.includes('clan.ancestorCap')
      && !slotsReadoutBlock.includes('??'));
  check('⚠️ the settings screen keeps no zero-initialised liveCount and does not fold a failed tablet read into 0',
    !manageSrc.includes('setLiveCount') && !manageSrc.includes('liveCount') && !manageSrc.includes('tablets.ok ?'));
  check('the add-slot seam is a GhostButton and its notice uses the neutral note style, not the failure tone',
    /<GhostButton\s+testID="clan-add-slot"/.test(manageSrc)
      && manageSrc.includes('<Text style={styles.note}>{slotIssue}</Text>')
      && manageSrc.includes('note: { color: text.inkSoft'));

  // ── myClans() count reads answer an error like its other reads — never a silent 0 ──
  const clanApiSrc = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', 'clan-api.ts'),
    'utf8',
  );
  const countsAt = clanApiSrc.indexOf('// counts — two grouped reads');
  const countsBlock = countsAt < 0 ? '' : clanApiSrc.slice(countsAt, clanApiSrc.indexOf('const out: ClanSummary[]'));
  check('⚠️ myClans propagates a failed member/ancestor count read instead of folding it to 0',
    /const \{ data: members, error: memberError \} =/.test(countsBlock)
      && /^\s*if \(memberError\) return \{ ok: false, reason: reasonOf\(memberError\) \};/m.test(countsBlock)
      && /const \{ data: ancestors, error: ancestorError \} =/.test(countsBlock)
      && /^\s*if \(ancestorError\) return \{ ok: false, reason: reasonOf\(ancestorError\) \};/m.test(countsBlock));

  // ⚠️ THE DOC IS THE TABLE OF RECORD — the new slot copy must agree with doc 15 §8, both locales.
  const doc15 = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'AppDesignConceptBoard', '15-clan-model-and-book-of-tributes.md'),
    'utf8',
  ).split('\n');
  const docRow = (id: string): string[] => {
    const line = doc15.find((l) => l.startsWith(`| ${id} |`)) ?? '';
    return line.split('|').map((c) => c.trim().replace(/^\*+|\*+$/g, '').replace(/`/g, ''));
  };
  /** The doc writes placeholders as `{x}`; the message table writes them as `%{x}`. */
  const plain = (s: string | undefined): string => (s ?? '').replace(/%\{/g, '{');
  const msgEn = MESSAGES.en as unknown as Record<string, string>;
  const msgZh = MESSAGES.zh as unknown as Record<string, string>;
  for (const [rowId, key] of [
    ['C19', 'clan.slotsTitle'],
    ['C20', 'clan.slotsCount'],
    ['C21', 'clan.slotsAdd'],
    ['C22', 'clan.slotsMaxed'],
    ['C23', 'clan.slotsNotOpen'],
  ] as const) {
    const cells = docRow(rowId);
    check(`doc 15 §8 ${rowId} exists and its EN is ${key}`, cells.length >= 5 && plain(cells[3]) === plain(msgEn[key]),
      `doc: ${cells[3] ?? '(row missing)'} · code: ${msgEn[key]}`);
    check(`…and its 中文 is ${key}`, cells.length >= 5 && plain(cells[4]) === plain(msgZh[key]),
      `doc: ${cells[4] ?? '(row missing)'} · code: ${msgZh[key]}`);
  }

  // ── ⚠️ THE RELATIONSHIP CHIPS (the board port, 2026-11-01) ─────────────────────────────
  check('there are five chips, as the board draws', RELATIONSHIP_CHIPS.length === 5);
  check('⚠️ the FIRST chip is the "none" chip — it clears the field', RELATIONSHIP_CHIPS[0] === RELATIONSHIP_NONE_CHIP);
  /**
   * ⚠️ THE ROW SPLIT IS A LAYOUT CONSTRAINT, NOT COSMETIC. The preview tablet starts at x 288,
   * so a single wrapping row runs `Father` underneath it — measured on glass 2026-11-01. The
   * board splits 3 then 2, and this is that number.
   */
  check('⚠️ the board splits the chips 3 then 2 — the preview sits at x 288',
    RELATIONSHIP_CHIP_ROW_BREAK === 3 && RELATIONSHIP_CHIP_ROW_BREAK < RELATIONSHIP_CHIPS.length,
    `break at ${RELATIONSHIP_CHIP_ROW_BREAK} of ${RELATIONSHIP_CHIPS.length}`);
  check('every chip key exists in BOTH locales', RELATIONSHIP_CHIPS.every(keyInBothLocales));

  check('the "none" chip matches an EMPTY relationship', chipSelected(RELATIONSHIP_NONE_CHIP, '—', ''));
  check('…and whitespace counts as empty (the server btrims)', chipSelected(RELATIONSHIP_NONE_CHIP, '—', '   '));
  check('…but NOT a real relationship', !chipSelected(RELATIONSHIP_NONE_CHIP, '—', 'Father'));

  check('a label chip matches its own label', chipSelected('ancestor.rel.father', 'Father', 'Father'));
  check('…and ignores surrounding space (btrim, both sides)', chipSelected('ancestor.rel.father', 'Father', '  Father '));
  /**
   * ⚠️ THE HONEST CASE. `ancestors.relationship` is free text, so a value typed by hand matches
   * no chip — and that is correct, not a bug to paper over with a "closest match".
   */
  check('⚠️ a HAND-TYPED relationship lights up NO chip', RELATIONSHIP_CHIPS.every(
    (k) => !chipSelected(k, k === RELATIONSHIP_NONE_CHIP ? '—' : 'Father', 'Grand-uncle')));

  check('the "none" chip WRITES null (not an empty string)', chipValue(RELATIONSHIP_NONE_CHIP, '—') === null);
  check('a label chip writes its own label', chipValue('ancestor.rel.father', 'Father') === 'Father');

  // ── ⚠️ THE PANEL'S GEOMETRY — the sheet covers the tab bar, and stops at the board's edge ──
  const panel = HOME_BANDS.sheetPanel;
  const bar = HOME_BANDS.tabbar;
  check('the panel reaches the board\'s BOTTOM exactly (400 + 444 = 844)',
    panel.y + panel.h === REFERENCE_HEIGHT, `${panel.y + panel.h} vs ${REFERENCE_HEIGHT}`);
  check('⚠️ …so the panel COVERS the tab bar, as the board paints it',
    panel.y <= bar.y && panel.y + panel.h >= bar.y + bar.h);
  check('the panel spans the full board width', panel.x === 0 && panel.w === REFERENCE_WIDTH);

  const prev = HOME_BANDS.sheetPreview;
  check('the preview sits INSIDE the panel', prev.y >= panel.y && prev.y + prev.h <= panel.y + panel.h);
  check('…and inside its x-range', prev.x >= panel.x && prev.x + prev.w <= panel.x + panel.w);
  /**
   * ⚠️ The preview and the altar's centre tablet are the SAME drawing at two scales — the whole
   * reason `preview · tablet (96)` may reuse `Tablet`. If the aspect ratios ever disagree, one of
   * them has been redrawn by hand.
   */
  const altarRatio = HOME_BANDS.addSlot.w / HOME_BANDS.addSlot.h;
  const previewRatio = prev.w / prev.h;
  check('⚠️ the preview is the altar tablet\'s SAME shape, scaled (aspect within 0.5%)',
    Math.abs(altarRatio - previewRatio) / altarRatio < 0.005,
    `${altarRatio.toFixed(4)} vs ${previewRatio.toFixed(4)}`);
}

/**
 * §24 · How a name is set on a tablet (SCRUM-146).
 *
 * ⚠️ A 牌位 is written top-to-bottom — correct for 陈秀英, wrong for `Chen`, which stacked gives
 * four lines of one letter on a plaque. Seen on glass 2026-10-31.
 */
function tabletNameChecks(): void {
  section("24 · Tablet names — vertical for CJK, rotated for Latin (SCRUM-146)");

  check('陈秀英 is set vertically (the column IS the convention)',
    nameOrientation('陈秀英') === 'vertical');
  check('⚠️ Chen is NOT — stacked it is four lines of one letter',
    nameOrientation('Chen') === 'rotated');
  check('Tan Wei is rotated on ONE line (a space does not make it a column)',
    nameOrientation('Tan Wei') === 'rotated');
  check('⚠️ a MIXED name is vertical — a stele does not rotate half a name',
    nameOrientation('陈 Chen') === 'vertical');
  check('and 陳 (traditional) is vertical too', nameOrientation('陳') === 'vertical');
  check('an empty name falls to vertical, so nothing rotates a zero-length line',
    nameOrientation('') === 'vertical' && nameOrientation('   ') === 'vertical');

  // ⚠️ The size shrinks as the name grows: the line must fit ALONG the frame, not just across it.
  const box = { width: 71.4, height: 235.8 };
  const short = rotatedNameSize(box, 4);
  const long = rotatedNameSize(box, 11);
  check('a short Latin name is bounded by the frame WIDTH, not the length',
    Math.abs(short - box.width * 0.62) < 1e-9, `${short.toFixed(2)}`);
  check('⚠️ a long one shrinks so it cannot run out of the frame ends',
    long < short, `11 chars ${long.toFixed(2)} < 4 chars ${short.toFixed(2)}`);
  check('…and never below zero for a degenerate length',
    rotatedNameSize(box, 0) > 0 && Number.isFinite(rotatedNameSize(box, 400)));

  // ── ⚠️ WHAT IS PAINTED — the board's own rule, and the altar and the preview share it ───
  check('the limit is the board\'s 3 characters', TABLET_NAME_MAX === 3);
  check('surname alone → 姓 + 氏, the traditional short form (the board draws 陈氏)',
    tabletName('陈', null) === '陈氏', tabletName('陈', null));
  check('…and an EMPTY given name is the same case, not a second rule',
    tabletName('陈', '') === '陈氏' && tabletName('陈', '   ') === '陈氏');
  check('surname + given → the first three characters (the board draws 陈大文)',
    tabletName('陈', '大文') === '陈大文', tabletName('陈', '大文'));
  check('⚠️ a longer name is TRUNCATED, not refused — the DB caps the surname at 20',
    tabletName('陈', '大文长') === '陈大文', tabletName('陈', '大文长'));
  /**
   * ⚠️ The 姓+氏 clause is its OWN rule, so it is NOT cut to three — the board states the limit
   * for "surname + given name" and then gives 姓 + 氏 as a separate case.
   */
  check('a two-character surname takes 氏 and is NOT cut to three',
    tabletName('欧阳', null) === '欧阳氏', tabletName('欧阳', null));
  /**
   * ⚠️ A LATIN surname takes no 氏. Beyond meaning nothing, 氏 is CJK — appending it would flip
   * `nameOrientation` to `vertical` and stack `C h e n` one glyph per line, the exact defect the
   * rotation exists to prevent.
   */
  check('⚠️ a LATIN surname with no given name stays bare (氏 would force it VERTICAL)',
    tabletName('Chen', null) === 'Chen' && nameOrientation(tabletName('Chen', null)) === 'rotated',
    `${tabletName('Chen', null)} / ${nameOrientation(tabletName('Chen', null))}`);
  check('no surname → nothing to paint (the caller supplies its own placeholder)',
    tabletName('', '大文') === '' && tabletName('   ', null) === '');
  check('the stored name is trimmed before it is painted', tabletName('  陈 ', ' 大文 ') === '陈大文');
  /**
   * ⚠️ SURROGATE SAFETY. `Array.from`, not `slice`: a 3-character cut by UTF-16 unit would split
   * an emoji or a rare ideograph in half and render a replacement glyph on the plaque.
   */
  check('⚠️ a 3-character cut never splits a surrogate pair',
    Array.from(tabletName('陈', '𠀀𠀁')).every((c) => c.codePointAt(0)! > 0xffff || c.length === 1)
    && Array.from(tabletName('陈', '𠀀𠀁')).length === 3,
    JSON.stringify(tabletName('陈', '𠀀𠀁')));
}

/**
 * 33 · NO HARDCODED CJK IN `app/` OR `components/` (SCRUM-256).
 *
 * ⚠️ WHY §15 COULD NOT CATCH THIS. The reward screen carried a local `BAND_LABELS` table
 * duplicating `band_bullseye` … `band_miss`, with two of its four ZH strings in
 * TRADITIONAL (`虔誠` · `擦邊`) against the message table's simplified `虔诚` · `擦边`.
 * That broke the PM's SCRUM-95 decision on the most-seen screen in the app, and nothing
 * failed: §15 scans `i18n.ts` and constants in `domain/`, never a constant in `app/`.
 *
 * ⚠️ AND IT WAS WRITTEN AS ESCAPES (`'\u8654\u8aa0'`), so a plain grep for CJK
 * characters missed it as well. This section DECODES `\uXXXX` before testing — the
 * escapes are the whole reason a text search was not enough.
 *
 * ⚠️ Scope, stated rather than implied:
 *   · STRING LITERALS only, with comments stripped — these screens legitimately discuss
 *     中文 in their documentation (`burn.tsx`, `index.tsx`, `history.tsx` all do), and
 *     flagging prose would make the gate cry wolf;
 *   · JSX text nodes are out of scope: `check:copy` already asserts that no UI copy
 *     escapes `t()`, which covers them.
 */
function zhLiteralChecks(): void {
  section('33 · No hardcoded CJK in app/ + components/ (SCRUM-256)');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

  /**
   * The CJK ranges that mean "this is Chinese text": ideographs, extension A,
   * compatibility ideographs, and CJK symbols/punctuation (。、「」…).
   *
   * ⚠️ DELIBERATELY EXCLUDES `FF00–FFEF` (halfwidth/fullwidth forms). Measured on this
   * tree, the only matches there are `＋` (U+FF0B) in `collection.tsx` and `＊` (U+FF0A)
   * in `ancestor-sheet.tsx` — both DESIGN GLYPHS, not Chinese. Any real Chinese sentence
   * contains an ideograph, so excluding the block cannot hide one; including it only
   * makes the gate fire on a plus sign.
   */
  const CJK = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

  /** The bodies of '…', "…" and `…`; comments and bare code are skipped. */
  function stringLiterals(src: string): string[] {
    const out: string[] = [];
    let i = 0;
    let current = '';
    let quote: string | null = null;

    while (i < src.length) {
      const ch = src[i];

      if (quote === null) {
        if (ch === '/' && src[i + 1] === '/') {
          while (i < src.length && src[i] !== '\n') i += 1;
          continue;
        }
        if (ch === '/' && src[i + 1] === '*') {
          i += 2;
          while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
          i += 2;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') {
          quote = ch;
          current = '';
          i += 1;
          continue;
        }
        i += 1;
        continue;
      }

      if (ch === '\\') {
        current += src.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === quote) {
        out.push(current);
        quote = null;
        i += 1;
        continue;
      }
      current += ch;
      i += 1;
    }
    return out;
  }

  /** Decode `\uXXXX`, then look for CJK. */
  function hasCjk(body: string): boolean {
    const decoded = body.replace(
      /\\u([0-9a-fA-F]{4})/g,
      (_m: string, hex: string) => String.fromCharCode(parseInt(hex, 16)),
    );
    return CJK.test(decoded);
  }

  function walk(dir: string, out: string[] = []): string[] {
    if (!existsSync(dir)) return out;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full);
    }
    return out;
  }

  const files = [...walk(join(ROOT, 'src', 'app')), ...walk(join(ROOT, 'src', 'components'))];

  const offenders: string[] = [];
  for (const file of files) {
    const literal = stringLiterals(readFileSync(file, 'utf8')).find(hasCjk);
    if (literal !== undefined) {
      offenders.push(`${file.slice(ROOT.length + 1)} → "${literal.slice(0, 40)}"`);
    }
  }

  check(
    `${files.length} app/component files carry no hardcoded CJK string`,
    offenders.length === 0,
    offenders.slice(0, 5).join(' · '),
  );

  // ⚠️ FAULT-TESTED 2026-11-29: adding `const probe = '\u8aa0';` to a component turns
  // this red, and removing it returns green. A check that cannot fail is not a check.
}

/**
 * 34 · CONSENT IS RECORDED BY THE SERVER (SCRUM-251).
 *
 * The table existed, `delete_my_data` counted it, and nothing wrote to it — while
 * doc 13 §5 claimed withdrawal was as auditable as granting. ⚠️ And the obvious fix
 * would not have worked: `consent_insert_own` let any client POST `granted: true` for a
 * notice it never showed. A self-signed consent row is a note that says "trust me".
 *
 * So the INSERT is revoked and `record_consent()` is the only writer. This section
 * asserts BOTH halves: that the client asks the RPC, and that **no client path writes
 * the table directly** — an absence check, because the failure mode is someone
 * "simplifying" the API back to a table insert.
 */
function consentChecks(): void {
  section('34 · Consent is server-written, not self-asserted (SCRUM-251)');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

  const consentSrc = read('src/lib/consent.ts');
  check("consent.ts records through the RPC", consentSrc.includes("rpc('record_consent'") || consentSrc.includes('rpc("record_consent"'));

  // ⚠️ THE ABSENCE IS THE ASSERTION: no client may write this table.
  function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'checks') walk(full, out);
      } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        out.push(full);
      }
    }
    return out;
  }

  const offenders = walk(join(ROOT, 'src')).filter((file) =>
    /from\('consent_records'\)[\s\S]{0,120}?\.insert/.test(readFileSync(file, 'utf8')),
  );
  check(
    'no client file INSERTs into consent_records (the RPC is the only writer)',
    offenders.length === 0,
    offenders.map((f) => f.slice(ROOT.length + 1)).join(' · '),
  );

  /**
   * Presence check: asserts a real screen calls `recordConsent()` with `NOTICE_VERSION`, for
   * `first_run` and `ritual_data`, and that a withdrawal (`granted: false`) is reachable from the
   * UI. Comments are stripped; each entry carries the literal-kept `src` view (literal-pinned
   * gates) and the literal-blanked `code` view (call/identifier gates, via `callSites`).
   */
  const screenCode = walk(join(ROOT, 'src'))
    .filter((file) => !file.endsWith('consent.ts'))
    .map((file) => {
      const raw = readFileSync(file, 'utf8');
      return { file, raw, src: stripComments(raw), code: codeOnly(raw) };
    });

  const callers = screenCode.filter(({ code }) => /\brecordConsent\s*\(/.test(code));
  check(
    '⚠️⚠️ a REAL SCREEN calls recordConsent() — the consent module is not dead code',
    callers.length > 0,
    'no caller found: the service exists and the app would still record no consent',
  );

  const EMPTY_SCREEN = { file: '', raw: '', src: '', code: '' };
  const sliceOf = (suffix: string): { file: string; raw: string; src: string; code: string } =>
    screenCode.find(({ file }) => file.endsWith(suffix)) ?? EMPTY_SCREEN;
  const onboardingScreen = sliceOf('src/app/onboarding.tsx');
  const settingsScreen = sliceOf('src/app/settings.tsx');
  check(
    '⚠️ guard: the screen slices are non-empty, or the assertions below prove nothing',
    onboardingScreen.src.length > 500 && settingsScreen.src.length > 500,
    `onboarding=${onboardingScreen.src.length} settings=${settingsScreen.src.length}`,
  );

  const grantedCalls = callSites(onboardingScreen.raw, onboardingScreen.code,
    /recordConsent\(\s*'[^']*'\s*,\s*true\s*,\s*NOTICE_VERSION\s*\)/);
  const grantedKind = (kind: string): boolean => grantedCalls.some((site) => site.includes(`'${kind}'`));
  check(
    "⚠️ …the first-run notice records `first_run` and `ritual_data`, WITH the notice version",
    grantedKind('first_run') && grantedKind('ritual_data'),
    'the onboarding notice no longer records one of the two kinds it asks about',
  );
  const withdrawalCalls = callSites(settingsScreen.raw, settingsScreen.code,
    /recordConsent\(\s*'[^']*'\s*,\s*false\s*,\s*NOTICE_VERSION\s*\)/);
  check(
    '⚠️⚠️ …and a WITHDRAWAL is recordable (`analytics` and `ads`, `false`) — doc 13 §5',
    withdrawalCalls.some((site) => site.includes("'analytics'"))
      && withdrawalCalls.some((site) => site.includes("'ads'")),
    'the UI can grant but not withdraw — withdrawal must be as auditable as granting',
  );

  /**
   * ⚠️ SCRUM-152 — OBSERVABLE: the screen must READ the state back, not just write it.
   * A toggle that always renders OFF regardless of what is on file is a control that lies
   * (the SCRUM-145 class); the read is what makes consent observable to the user. The
   * regex pins a CALL (`readConsent(`), so an import alone cannot satisfy it.
   */
  check(
    '⚠️ …and consent is OBSERVABLE — a real screen reads the records back (readConsentRecords)',
    /\breadConsentRecords\s*\(/.test(settingsScreen.code),
    'no screen reads consent state back — a consent the user cannot see is not observable',
  );

  /**
   * ⚠️ SCRUM-152 re-consent (t_80f22dea) — the read that FEEDS the boot gate. The
   * gate compares `notice_version` per kind; if the select drops that column the
   * versions all read null and every device re-prompts forever. Pin the select and
   * the session-suppression flag the boot gate relies on to avoid an offline loop.
   */
  check(
    '⚠️ SCRUM-152: the records read selects notice_version — the gate compares it',
    /select\('kind, granted, at, notice_version/.test(consentSrc),
    'dropping notice_version from the select silently breaks the re-consent gate',
  );
  check(
    '⚠️ SCRUM-152: the re-consent session-suppression flag exists (mark + was)',
    consentSrc.includes('markReconsentAnswered') && consentSrc.includes('wasReconsentAnswered'),
    'without them an offline grant failure loops root → notice → root with no escape',
  );
  check(
    '⚠️ SCRUM-152/281: the records read selects seq and orders by seq desc (tiebreak)',
    consentSrc.includes("select('kind, granted, at, notice_version, seq')")
      && consentSrc.includes(".order('seq', { ascending: false })"),
    'without seq ordering the client and server can pick different newest rows when at ties',
  );

  /**
   * ⚠️ SCRUM-271 (PDPA transparency, 2026-12-26): the first-run notice must NAME the
   * stylization provider and its country in BOTH locales. A disclosure that lives only in
   * privacy.html is not a disclosure made at the moment of consent — and a copy edit that
   * drops the provider name silently re-labels consent (consent.ts's own NOTICE_VERSION
   * rule). READ AS TEXT, NOT IMPORTED: importing i18n.ts would drag the message table's
   * dependencies into this zero-dependency harness (same rule as CONSENT_KINDS above).
   */
  const i18nSrc = read('src/lib/i18n.ts');
  const enNotice = /'privacy\.firstRun':\s*\n?\s*"((?:[^"\\]|\\.)*)"/.exec(i18nSrc)?.[1] ?? '';
  const zhNotice = /'privacy\.firstRun':\s*\n?\s*'((?:[^'\\]|\\.)*)'/.exec(i18nSrc)?.[1] ?? '';
  check(
    'guard: both locale notices were extracted, or the assertions below prove nothing',
    enNotice.length > 40 && zhNotice.length > 20,
    `en=${enNotice.length} zh=${zhNotice.length}`,
  );
  check(
    '⚠️⚠️ SCRUM-271: the EN first-run notice names the provider + country (fal.ai · United States)',
    enNotice.includes('fal.ai') && enNotice.includes('United States'),
    `EN: "${enNotice.slice(0, 90)}…"`,
  );
  check(
    '⚠️⚠️ SCRUM-271: the ZH first-run notice names the provider + country (fal.ai · 美国)',
    zhNotice.includes('fal.ai') && zhNotice.includes('美国'),
    `ZH: "${zhNotice.slice(0, 40)}…"`,
  );

  /**
   * ⚠️ SCRUM-142: first-run notice ad-disclosure pins, EN + ZH.
   *
   * The UMP app-start contact statement must stand on its own (unconditional),
   * separate from the "If you turn on ads" sentence.
   */
  const firstRunAdDisclosure = (en: string, zhText: string): boolean =>
    !/use it in ads/i.test(en)
    && /never used in ads/i.test(en)
    && en.includes('Google AdMob')
    && /advertising identifier/i.test(en)
    && en.includes('Google\'s consent check (UMP) contacts Google at every app start with the app ID, device and IP address, whether or not ads are on.')
    && zhText.includes('也绝不会用于广告')
    && zhText.includes('Google AdMob')
    && zhText.includes('广告标识符')
    && zhText.includes('Google 的同意检查（UMP）会在每次应用启动时收到应用 ID、设备与 IP 地址，无论是否开启广告。');

  check(
    '⚠️⚠️ SCRUM-142: EN + ZH first-run notices scope the ad negative, name Google AdMob + the advertising identifier, and state the UMP app-start contact unconditionally',
    firstRunAdDisclosure(enNotice, zhNotice),
    `EN tail: "${enNotice.slice(-160)}"`,
  );
  check(
    '⚠️ guard: the old blanket "use it in ads" wording fails the same predicate',
    !firstRunAdDisclosure(enNotice.replace('never used in ads', 'use it in ads'), zhNotice),
  );
  check(
    '⚠️ guard: dropping Google AdMob from the EN notice fails the same predicate',
    !firstRunAdDisclosure(enNotice.replace('Google AdMob', 'a partner'), zhNotice),
  );
  check(
    '⚠️ guard: the conditional UMP wording (inside the ads sentence, no standalone clause) fails the same predicate',
    !firstRunAdDisclosure(
      enNotice.replace(
        'Google\'s consent check (UMP) contacts Google at every app start with the app ID, device and IP address, whether or not ads are on.',
        '',
      ),
      zhNotice.replace('Google 的同意检查（UMP）会在每次应用启动时收到应用 ID、设备与 IP 地址，无论是否开启广告。', ''),
    ),
  );

  /**
   * ⚠️ SCRUM-152: the policies row must be LIVE — it opens the hosted policy, not a dead
   * `settings.notBuilt` label. A consent UI that cannot reach the policy it describes is not
   * "observable and revocable" in any meaningful sense.
   */
  check(
    '⚠️ SCRUM-152: the policies row opens the hosted privacy policy (not `settings.notBuilt`)',
    settingsScreen.src.includes('josspaperar.app/privacy') &&
      !/labelKey="settings\.policies"[\s\S]{0,240}?settings\.notBuilt/.test(settingsScreen.src),
    'the policies row is dead or does not name the hosted policy',
  );

  const sql = read('supabase/migrations/20261129140000_consent_records_server_written.sql');
  check(
    'the migration REVOKES insert from every client role',
    /revoke\s+insert\s+on\s+public\.consent_records\s+from\s+public,\s*anon,\s*authenticated/i.test(sql),
  );
  check('the migration drops the client insert policy', /drop policy if exists consent_insert_own/i.test(sql));

  // ⚠️ CLIENT/SERVER ENUM DRIFT. `CONSENT_KINDS` mirrors `public.consent_kind`; if one
  // gains a value and the other does not, `record_consent` either rejects a valid kind
  // or accepts one the UI cannot render.
  //
  // ⚠️ READ AS TEXT, NOT IMPORTED — and that is not laziness. `consent.ts` imports
  // `supabase.ts`, which imports `react-native-url-polyfill/auto`; importing it here
  // crashes this zero-dependency harness with ERR_MODULE_NOT_FOUND. It is the project's
  // own rule (see this file's header): only PURE libs may be imported by the checks.
  const kindsMatch = /CONSENT_KINDS\s*=\s*\[([^\]]*)\]/.exec(consentSrc);
  const tsKinds = (kindsMatch?.[1] ?? '')
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter((s) => s.length > 0);

  const schema = read('supabase/migrations/20261003085500_slice_schema.sql');
  const enumMatch = /consent_kind\s+as enum \(([^)]*)\)/i.exec(schema);
  const sqlKinds = (enumMatch?.[1] ?? '')
    .split(',')
    .map((s) => s.trim().replace(/^'|'$/g, ''))
    .filter((s) => s.length > 0);

  check(
    'CONSENT_KINDS matches the public.consent_kind enum',
    tsKinds.length > 0
      && sqlKinds.length === tsKinds.length
      && sqlKinds.every((k) => tsKinds.includes(k)),
    `sql=[${sqlKinds.join(',')}] ts=[${tsKinds.join(',')}]`,
  );

  /**
   * ⚠️ SCRUM-152 / t_900845eb — ENFORCEMENT ERROR-PATH PRESENCE. The
   * `consent_required` predicate (ritual-map.ts) is only useful if a REAL screen
   * routes on it; a predicate no caller uses is dead code — the SCRUM-251 lesson:
   * an absence check passed on a feature that did not exist. ⚠️ Both ritual
   * surfaces must divert the refusal to the re-consent notice rather than
   * dead-end retry. Comments are STRIPPED so a docblock naming the pattern cannot
   * satisfy the check by itself. ⚠️ DORMANT until the backend flag flips, but the
   * wiring must be present and pinned now.
   */
  const rewardJs = codeOnly(read('src/app/reward.tsx'));
  const preparingJs = codeOnly(read('src/app/preparing.tsx'));
  check(
    '⚠️ SCRUM-152: the burn screen (/reward) routes consent_required to the re-consent notice, not a retry',
    rewardJs.includes('isConsentRequired') && rewardJs.includes('reconsent'),
    'reward.tsx no longer diverts the consent refusal — the dead-end retry would return',
  );
  check(
    '⚠️ SCRUM-152: the cartoonize screen (/preparing) routes consent_required to the re-consent notice, not a retry',
    preparingJs.includes('isConsentRequired') && preparingJs.includes('reconsent'),
    'preparing.tsx no longer diverts the consent refusal — the probe loop would retry forever',
  );

  /**
   * ⚠️⚠️ SCRUM-301 — the NOTICE-VERSION gate on the Settings toggles. A stale-version grant
   * must never render an ON toggle; the row renders `consent.update` and routes to the
   * re-consent notice. The truth table below is the specification.
   */
  const V = 'n5-2026-12';
  check('⚠️ SCRUM-301: a fresh grant under the current version is granted',
    consentKindStatus({ answers: { analytics: true }, versions: { analytics: V } }, 'analytics', V) === 'granted');
  check('⚠️ SCRUM-301: a fresh refusal is refused',
    consentKindStatus({ answers: { analytics: false }, versions: { analytics: V } }, 'analytics', V) === 'refused');
  check('⚠️⚠️ SCRUM-301: a STALE-version grant is not-current, never granted',
    consentKindStatus({ answers: { analytics: true }, versions: { analytics: 'n4-2026-12' } }, 'analytics', V) === 'not_current');
  check('⚠️ SCRUM-301: a versionless grant is not-current',
    consentKindStatus({ answers: { analytics: true }, versions: { analytics: null } }, 'analytics', V) === 'not_current');
  check('⚠️ SCRUM-301: an absent kind is not-current',
    consentKindStatus({ answers: {}, versions: {} }, 'analytics', V) === 'not_current');
  check('⚠️ SCRUM-301: an empty snapshot (failed read) is not-current',
    consentKindStatus({ answers: {}, versions: {} }, 'ads', V) === 'not_current');
  check('⚠️ SCRUM-301: the same answer is judged against the CURRENT notice version',
    consentKindStatus({ answers: { ads: true }, versions: { ads: 'n4-2026-12' } }, 'ads', V) === 'not_current'
      && consentKindStatus({ answers: { ads: true }, versions: { ads: 'n4-2026-12' } }, 'ads', 'n4-2026-12') === 'granted');
  check('⚠️⚠️ SCRUM-301: only a current grant labels the toggle ON; not-current labels it Update',
    consentToggleKey('granted') === 'consent.on'
      && consentToggleKey('refused') === 'consent.off'
      && consentToggleKey('not_current') === 'consent.update'
      && consentToggleKey(consentKindStatus({ answers: { analytics: true }, versions: { analytics: 'n4-2026-12' } }, 'analytics', V)) === 'consent.update');

  const settingsVersionGateIntact = (src: string): boolean =>
    /\breadConsentRecords\s*\(/.test(src)
      && /consentKindStatus\s*\(\s*records\s*,\s*'analytics'\s*,\s*NOTICE_VERSION\s*\)/.test(src)
      && /consentKindStatus\s*\(\s*records\s*,\s*'ads'\s*,\s*NOTICE_VERSION\s*\)/.test(src)
      && src.includes('consentToggleKey(analyticsStatus)')
      && src.includes('consentToggleKey(adsStatus)')
      && src.includes("router.push({ pathname: '/onboarding', params: { reconsent: '1' } })");
  check('⚠️⚠️ SCRUM-301: Settings reads notice versions and gates BOTH toggles on NOTICE_VERSION',
    settingsVersionGateIntact(settingsScreen.src));
  check('⚠️ guard: the pre-301 unversioned toggle fails the same predicate',
    !settingsVersionGateIntact("const state = await readConsent(); setAnalytics(state.analytics === true); t(analytics ? 'consent.on' : 'consent.off');"));
  check('⚠️ SCRUM-301: the unversioned `state.analytics === true` read is gone from Settings',
    !/state\.analytics\s*===\s*true/.test(settingsScreen.src));

  /**
   * ⚠️⚠️ SCRUM-301 — the `ads` consent moment and the ad-SDK init gate. The offer records both
   * answers with the notice version; the ad SDK initialises only on the INIT_PERSONALIZED
   * decision (fresh grant + successful write + UMP approval).
   */
  const adsFlowSrc = stripComments(read('src/lib/ads-consent.ts'));
  const adsFlowCode = codeOnly(adsFlowSrc);
  const adsGrantCalls = callSites(adsFlowSrc, adsFlowCode,
    /recordConsent\(\s*'[^']*'\s*,\s*true\s*,\s*NOTICE_VERSION\s*\)/);
  const adsDeclineCalls = callSites(adsFlowSrc, adsFlowCode,
    /recordConsent\(\s*'[^']*'\s*,\s*false\s*,\s*NOTICE_VERSION\s*\)/);
  check('⚠️⚠️ SCRUM-301: the ads consent moment records BOTH answers (`ads`, true/false) with NOTICE_VERSION',
    adsGrantCalls.some((site) => site.includes("'ads'"))
      && adsDeclineCalls.some((site) => site.includes("'ads'")),
    'the ads offer no longer records the grant or the refusal under the current notice version');

  const adsEntrySrc = stripComments(read('src/components/rewarded-ad-entry.tsx'));
  const adsEntryCode = codeOnly(adsEntrySrc);
  check('⚠️ SCRUM-301: the post-ritual entry calls the ads consent flow and renders both answers',
    adsEntryCode.includes('readAdsOfferState()')
      && adsEntryCode.includes('recordAdsOfferAnswer(')
      && adsEntrySrc.includes('testID="rewarded-ad-watch"')
      && adsEntrySrc.includes('testID="rewarded-ad-decline"'));
  check('⚠️ SCRUM-301: a recorded refusal renders the quiet off line (offer stops re-asking)',
    adsEntrySrc.includes("t('reward.adsOffLine')")
      && adsEntrySrc.includes("'declined'")
      && adsEntrySrc.includes('testID="rewarded-ad-off"'));

  const resultTextTags = (src: string): string[] =>
    [...src.matchAll(/<Text\b[^>]*\btestID="rewarded-ad-(?:off|problem|unavailable|granted|not-credited)"[^>]*>/g)]
      .map((match) => match[0]);
  const resultTagsAccessible = (src: string): boolean => {
    const tags = resultTextTags(src);
    return tags.length === 6
      && tags.every((tag) =>
        /role="(?:status|alert)"/.test(tag) && tag.includes('accessibilityLiveRegion="polite"'));
  };
  const outcomeAnnounceEffect = (src: string): boolean =>
    [...src.matchAll(/useEffect\(\(\) => \{([\s\S]*?)\n  \}, \[[^\]]*\]\);/g)]
      .some((match) => match[1].includes('AccessibilityInfo.announceForAccessibility(resultCopy)'));
  const resultOutcomeAnnounced = (src: string): boolean =>
    resultTagsAccessible(src)
      && /function resultOutcome\([^)]*\): string \| null \{[\s\S]*?notCreditedCopy\(notCreditedReason\)[\s\S]*?\n\}/.test(src)
      && src.includes('const resultCopy = resultOutcome(phase, notCreditedReason);')
      && outcomeAnnounceEffect(src);
  check('⚠️ SCRUM-142: every rewarded-ad result line is a polite live region with a role and announces on phase change',
    resultOutcomeAnnounced(adsEntrySrc),
    'a result line lost its accessibilityLiveRegion/role or the phase-change announcement');
  check('⚠️ guard: a result line without accessibilityLiveRegion fails the same predicate',
    !resultOutcomeAnnounced(adsEntrySrc.replace('accessibilityLiveRegion="polite"', '')));
  check('⚠️ guard: a result line without a role fails the same predicate',
    !resultOutcomeAnnounced(adsEntrySrc.replace('role="status"', '')));
  check('⚠️ guard: a missing phase-change announcement fails the same predicate',
    !resultOutcomeAnnounced(adsEntrySrc.replace('AccessibilityInfo.announceForAccessibility(resultCopy);', '')));
  check('⚠️ SCRUM-301: the offer card copy comes from i18n in both locales',
    keyInBothLocales('reward.oneMoreTitle')
      && keyInBothLocales('reward.oneMoreBody')
      && keyInBothLocales('reward.oneMoreWatch')
      && keyInBothLocales('reward.oneMoreDecline')
      && keyInBothLocales('reward.adsOffLine')
      && keyInBothLocales('reward.adsUnavailable')
      && keyInBothLocales('reward.adsConsentFailed')
      && keyInBothLocales('settings.ads')
      && keyInBothLocales('settings.adsSub')
      && keyInBothLocales('settings.adsFailed')
      && keyInBothLocales('settings.consentStale')
      && keyInBothLocales('consent.update'));

  /**
   * ⚠️ SCRUM-142: ads consent moment copy pins — offer card + Settings ads row, EN + ZH.
   */
  const adsConsentCopyNames = (en: Record<string, string>, zhText: Record<string, string>): boolean => {
    const enOffer = `${en['reward.oneMoreTitle'] ?? ''} ${en['reward.oneMoreBody'] ?? ''}`;
    const enRow = `${en['settings.ads'] ?? ''} ${en['settings.adsSub'] ?? ''}`;
    const zhOffer = `${zhText['reward.oneMoreTitle'] ?? ''} ${zhText['reward.oneMoreBody'] ?? ''}`;
    const zhRow = `${zhText['settings.ads'] ?? ''} ${zhText['settings.adsSub'] ?? ''}`;
    return /Google AdMob/.test(enOffer) && /advertising identifier/i.test(enOffer)
      && /Google AdMob/.test(enRow) && /advertising identifier/i.test(enRow)
      && zhOffer.includes('Google AdMob') && zhOffer.includes('广告标识符')
      && zhRow.includes('Google AdMob') && zhRow.includes('广告标识符');
  };
  check(
    '⚠️⚠️ SCRUM-142: the ads consent moment (offer card + Settings row) names Google AdMob and the advertising identifier in EN + ZH',
    adsConsentCopyNames(
      MESSAGES.en as unknown as Record<string, string>,
      MESSAGES.zh as unknown as Record<string, string>,
    ),
    'the ads offer or Settings row no longer names Google AdMob and the advertising-identifier sharing',
  );
  check(
    '⚠️ guard: a Settings ads row without Google AdMob fails the same predicate',
    !adsConsentCopyNames(
      { ...(MESSAGES.en as unknown as Record<string, string>), 'settings.adsSub': 'Optional · only after you agree' },
      MESSAGES.zh as unknown as Record<string, string>,
    ),
  );

  const adsInitGateIntact = (src: string): boolean =>
    src.includes('adsInitDecision(')
      && /if\s*\(\s*decision\s*===\s*'INIT_PERSONALIZED'\s*\)\s*initAdSdk\(\s*\)/.test(src);
  check('⚠️⚠️ SCRUM-301: the ad SDK initialises ONLY on the INIT_PERSONALIZED decision',
    adsInitGateIntact(adsFlowSrc));
  check('⚠️ guard: an unconditional ad SDK init fails the same predicate',
    !adsInitGateIntact(adsFlowSrc.replace("decision === 'INIT_PERSONALIZED'", 'true')));

  const rewardScreenSrc = stripComments(read('src/app/reward.tsx'));
  const rewardScreenCode = codeOnly(read('src/app/reward.tsx'));
  check('⚠️ SCRUM-301: the reward screen wires the rewarded-ad entry component',
    /const REWARDED_AD_ENTRY[^=]*=\s*RewardedAdEntry\s*;/.test(rewardScreenCode));

  /**
   * ⚠️⚠️ SCRUM-142 — the reward-grant gate pins: the granted line renders only after
   * `submit_ad_grant` recorded the credit, a persisted `ads` grant re-shows the offer card,
   * the ad SDK init stays behind INIT_PERSONALIZED, the entry is passed the receipt's burn id,
   * and the client RPC call carries the user id, the derived key and the post-ritual payload.
   */
  check('⚠️⚠️ SCRUM-142: the granted reward copy exists in both locales (reward.adsGranted)',
    keyInBothLocales('reward.adsGranted'));

  const adsGrantGateIntact = (src: string): boolean =>
    /setPhase\(\s*state\s*===\s*'granted'\s*\?\s*'consented'\s*:\s*state\s*\)/.test(src)
      && /decision\s*!==\s*'INIT_PERSONALIZED'/.test(src)
      && /const\s+grant\s*=\s*await\s+submitAdGrant\(\s*ritualId\s*,\s*newIdempotencyKey\(\s*'ad'\s*,/.test(src)
      && /if\s*\(\s*grant\.ok\s*\)\s*\{\s*setPhase\('granted'\)/.test(src)
      && /setPhase\('reward_not_credited'\)/.test(src);
  check('⚠️⚠️ SCRUM-142: the granted phase renders only after submitAdGrant succeeds, and a persisted grant re-shows the offer card',
    adsGrantGateIntact(adsEntrySrc),
    'the granted copy can render without a recorded ad grant, or a persisted consent skips the offer card');
  check('⚠️ guard: a persisted grant mapped straight to the granted phase fails the same predicate',
    !adsGrantGateIntact(adsEntrySrc.replace("state === 'granted' ? 'consented' : state", 'state')));
  check('⚠️ guard: an ungated ad SDK init fails the same predicate',
    !adsGrantGateIntact(adsEntrySrc.replace("decision !== 'INIT_PERSONALIZED'", 'false')));
  check('⚠️ guard: a grant call without the burn id fails the same predicate',
    !adsGrantGateIntact(adsEntrySrc.replace('submitAdGrant(ritualId,', "submitAdGrant('',")));
  check('⚠️ guard: a granted phase entered without grant.ok fails the same predicate',
    !adsGrantGateIntact(adsEntrySrc.replace('if (grant.ok) {', 'if (true) {')));
  check('⚠️ guard: a refused grant routed to unavailable instead of reward_not_credited fails the same predicate',
    !adsGrantGateIntact(adsEntrySrc.replace("setPhase('reward_not_credited')", "setPhase('unavailable')")));

  const adGrantApiSrc = stripComments(read('src/lib/ad-grant-api.ts'));
  const adGrantApiCallIntact = (src: string): boolean =>
    /auth\.getUser\(\)/.test(src)
      && /rpc\(\s*'submit_ad_grant'\s*,\s*\{/.test(src)
      && /p_user_id\s*:\s*userId/.test(src)
      && /p_inputs\s*:\s*adGrantPayload\(\s*\{\s*adJobId\s*,\s*ritualId\s*,\s*appStart\s*:\s*false\s*\}\s*\)/.test(src)
      && /p_idempotency_key\s*:\s*adGrantIdempotencyKey\(\s*adJobId\s*\)/.test(src);
  check('⚠️⚠️ SCRUM-142: the client submits the ad grant with the user id, the derived key and the post-ritual payload',
    adGrantApiCallIntact(adGrantApiSrc),
    'the submit_ad_grant call shape lost its user id, derived key or post-ritual payload');
  check('⚠️ guard: a grant without the post-ritual payload fails the same predicate',
    !adGrantApiCallIntact(adGrantApiSrc.replace('appStart: false', 'appStart: true')));
  check('⚠️ guard: a grant without the derived idempotency key fails the same predicate',
    !adGrantApiCallIntact(adGrantApiSrc.replace('adGrantIdempotencyKey(adJobId)', 'adJobId')));
  check('⚠️ guard: a grant addressed to another RPC fails the same predicate',
    !adGrantApiCallIntact(adGrantApiSrc.replace("'submit_ad_grant'", "'submit_burn'")));

  const rewardEntryWiredToBurn = (src: string): boolean =>
    /<\s*REWARDED_AD_ENTRY\s+ritualId=\{\s*receipt\.burn_id\s*\}\s*\/>/.test(src);
  check('⚠️⚠️ SCRUM-142: the reward screen passes the receipt burn id to the rewarded-ad entry',
    rewardEntryWiredToBurn(rewardScreenSrc),
    'the rewarded-ad entry is rendered without ritualId={receipt.burn_id}');
  check('⚠️ guard: a rewarded-ad entry rendered without the burn id fails the same predicate',
    !rewardEntryWiredToBurn(rewardScreenSrc.replace('ritualId={receipt.burn_id}', '')));
}

/**
 * 34b · Client NOTICE_VERSION (`src/lib/consent.ts`) must equal the newest migration that sets
 * `app_config.current_notice_version` (INSERT seed or UPDATE bump). Both are read as text — no
 * imports, no DB.
 *
 * ⚠️ PRESENCE IS THE ASSERTION: if no migration carries a version, this fails rather than passing
 * on absence. ⚠️ LATEST-WINS: several version-setting migrations → the newest timestamp governs.
 */
function noticeVersionLockstepChecks(): void {
  section('34b · Notice-version lockstep: NOTICE_VERSION constant ↔ newest version-setting migration');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

  // 1 · the frontend constant
  const consentSrc = read('src/lib/consent.ts');
  const constMatch = consentSrc.match(/export const NOTICE_VERSION\s*=\s*'([^']+)'/);
  check('consent.ts exports a NOTICE_VERSION constant', constMatch !== null,
    'NOTICE_VERSION not found in src/lib/consent.ts — the client has no version to record');
  if (!constMatch) return;
  const constantVersion = constMatch[1];

  // 2 · every migration that SETS current_notice_version (INSERT seed or UPDATE bump), in filename order
  const migDir = join(ROOT, 'supabase', 'migrations');
  const migFiles = readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
  // version in a jsonb-string literal: '"n2-2026-12"'::jsonb  →  capture n2-2026-12.
  // Two orderings: key-then-value (INSERT values) and value-then-key (UPDATE … where key=…).
  const VER = '(n\\d{1,2}-\\d{4}-\\d{2})';
  const setters: { file: string; version: string }[] = [];
  for (const f of migFiles) {
    const sql = readFileSync(join(migDir, f), 'utf8');
    if (!/current_notice_version/.test(sql)) continue;
    const m = sql.match(new RegExp(`current_notice_version[\\s\\S]{0,200}?${VER}`))
           || sql.match(new RegExp(`${VER}[\\s\\S]{0,200}?current_notice_version`));
    if (m) setters.push({ file: f, version: m[1] });
  }

  // 3 · PRESENCE — absence is a failure, not a silent pass
  check('⚠️ a migration carries the notice version (no live-UPDATE shortcut)',
    setters.length > 0,
    'no migration sets current_notice_version — the version was moved via a live UPDATE, which is invisible to the repo and reintroduces the split-brain. Bump it through a migration file.');
  if (setters.length === 0) return;

  // 4 · LATEST-WINS — newest timestamp governs (setters are in sorted-filename order)
  const newest = setters[setters.length - 1];
  check(`newest version-setting migration: ${newest.file} → ${newest.version} (${setters.length} setter(s) total)`, true);

  // 5 · THE TIE — constant equals the newest migration's version
  check(
    `⚠️ NOTICE_VERSION (${constantVersion}) === newest migration version (${newest.version})`,
    constantVersion === newest.version,
    `SPLIT-BRAIN: consent.ts says '${constantVersion}' but ${newest.file} sets '${newest.version}' — the server consent gate would compare against a version the client never records. Land both halves in the same release window.`,
  );
}

/**
 * 35 · EDGE FUNCTIONS ARE DECLARED, AND THE DRAIN KEEPS ITS PROMISES (SCRUM-267).
 *
 * `deno` is not installed here and `tsconfig.json` excludes `supabase`, so these files
 * are typechecked NOWHERE (SCRUM-258). Until that is fixed, this section asserts the
 * things that actually failed in review, from the text:
 *
 *   · every function directory has a `[functions.<name>]` block — a function with no
 *     block silently keeps the default `verify_jwt = true`, which would make a
 *     secret-key caller impossible to serve (the `weekly-roll` trap);
 *   · `purge-storage` and `weekly-roll` gate on a full-privilege key and nothing else —
 *     and accept EITHER secret key, because refusing the legacy JWT made the nightly
 *     drain a silent 403 while every gate stayed green (measured, SCRUM-267);
 *   · ⚠️ it DELETES QUEUE ROWS ONLY AFTER A SUCCESSFUL `remove()` — the failure mode
 *     is an erasure that reports success and stops, leaving the photo in the bucket.
 */
function edgeFunctionChecks(): void {
  section('35 · Edge Functions declared + the storage drain keeps its promises (SCRUM-267)');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
  const config = read('supabase/config.toml');

  const fnRoot = join(ROOT, 'supabase/functions');
  const names = readdirSync(fnRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
    .map((e) => e.name);

  const undeclared = names.filter((n) => !new RegExp(`\\[functions\\.${n}\\]`).test(config));
  check(
    `${names.length} Edge Functions each have a [functions.*] block in config.toml`,
    undeclared.length === 0,
    undeclared.join(' · '),
  );

  const drain = read('supabase/functions/purge-storage/index.ts');
  const roll = read('supabase/functions/weekly-roll/index.ts');
  const env = read('supabase/functions/_shared/env.ts');

  // ⚠️ THESE ASSERTIONS READ CODE, NOT PROSE (measured 2026-11-29).
  // A plain `.includes('acceptsSecretKey(')` was satisfied by the DOC COMMENT above the
  // gate: reverting the real gate to `presented !== secretKey()` left the check GREEN
  // because the comment still named the helper. That is the exact failure class this
  // suite exists to catch — a check that cannot fail. Strip comments, then assert.
  const drainCode = codeOnly(drain);
  const drainClean = stripComments(drain);
  const rollCode = codeOnly(roll);
  const envCode = codeOnly(env);
  const envClean = stripComments(env);

  // ⚠️ BOTH scheduler gates. A gate written as `presented !== secretKey()` refuses a
  // caller holding the OTHER secret key, and on a hosted project both are set and
  // differ. Measured 2026-11-29 on the local stack: the legacy `service_role` JWT got
  // **403** while `sb_secret_…` got **200** — a nightly drain that never runs, with
  // every check green. `weekly-roll` had the identical gate and was never asserted.
  // ⚠️ EITHER FORM: `acceptsSecretKey(bearerToken(request))` inline, or the same call
  // on a variable the function needs anyway (the drain reads the header once so the
  // token fallback can reuse it). Both are the same gate; what must NOT appear is a
  // comparison against a single key.
  const gate = /await acceptsSecretKey\((bearerToken\(request\)|presented)\)/;
  const narrow = [
    ['purge-storage', drainCode],
    ['weekly-roll', rollCode],
  ].filter(([, src]) => !gate.test(src) || /presented !== secretKey\(\)/.test(src))
    .map(([name]) => name);
  check(
    '2 scheduler gates accept EITHER secret key (purge-storage · weekly-roll)',
    narrow.length === 0,
    narrow.map((n) => `${n} does not call acceptsSecretKey(bearerToken(...))`).join(' · '),
  );
  check(
    'guard: the acceptsSecretKey gate does not see a quoted literal as a call',
    !gate.test(codeOnly("let authorised = false; const _s = 'await acceptsSecretKey(presented)';"))
      && gate.test(codeOnly('let authorised = await acceptsSecretKey(presented);')),
  );

  check(
    'acceptsSecretKey() reads the new-style dict AND the legacy service-role key',
    envClean.includes("dictValue(Deno.env.get('SUPABASE_SECRET_KEYS'), 'default')")
      && envClean.includes("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')")
      && /export async function acceptsSecretKey\(presented: string \| null\): Promise<boolean>/.test(envCode),
  );

  // ⚠️ THE DRAIN'S OWN TOKEN (SCRUM-267). The nightly job must NOT have to hold a key
  // that bypasses every RLS policy to do one job — and on this project the only key
  // readable outside the dashboard is the legacy JWT, which the function does not
  // accept. So the scheduler presents a dedicated token, verified inside Postgres.
  check(
    'the drain also accepts its own Vault token, verified server-side',
    drainClean.includes("rpc('purge_storage_token_ok'") && drainCode.includes('if (!authorised)'),
  );

  // Reads the newest migration that defines public.purge_storage_token_ok(text).
  const migRoot = join(ROOT, 'supabase/migrations');
  const tokenDefs = readdirSync(migRoot)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .filter((f) => /create or replace function public\.purge_storage_token_ok\(p_token text\)/i.test(read(`supabase/migrations/${f}`)));
  const tokenSql = tokenDefs.length > 0
    ? read(`supabase/migrations/${tokenDefs[tokenDefs.length - 1]}`)
    : '';
  check(
    '⚠️ the token RPC is SECURITY DEFINER and NOT executable by a client',
    tokenDefs.length > 0
      && /security definer/i.test(tokenSql)
      && /revoke all on function public\.purge_storage_token_ok\(text\) from public, anon, authenticated/i.test(tokenSql),
    tokenDefs.length === 0
      ? 'no migration defines public.purge_storage_token_ok(text)'
      : 'a client-callable token check is an oracle a browser can probe',
  );
  check(
    '⚠️ the token check FAILS CLOSED when Vault is unseeded',
    /if v_expected is null or p_token is null or p_token = ''\s*then\s*return false;/i.test(tokenSql),
  );
  check(
    '⚠️ the token check compares SHA-256 digests on both sides (SCRUM-275)',
    /extensions\.digest\(p_token, 'sha256'\) = extensions\.digest\(v_expected, 'sha256'\)/i.test(tokenSql)
      && !/return\s+p_token\s*=\s*v_expected/i.test(tokenSql),
    'a plain text = compare can short-circuit',
  );

  // Asserts SHA-256 digest compare on both sides; no string equality, no prefix test.
  check(
    '⚠️ the secret-key gate compares SHA-256 digests — no string equality, no prefix test',
    /crypto\.subtle\.digest\('SHA-256'/.test(envClean)
      && /differing \|= a\[index\] \^ b\[index\]/.test(envCode)
      && !/key === presented/.test(envCode)
      && !/(startsWith|indexOf)\(presented/.test(envCode),
    'a plain === or a prefix test turns the gate into a timing or length hint',
  );

  // Asserts the failed-attempt throttle runs before the key compare on both entries.
  const gateWiring = [
    ['purge-storage', drainCode],
    ['weekly-roll', rollCode],
  ] as const;
  const unthrottled = gateWiring
    .filter(([, src]) =>
      !src.includes('createOperatorGateThrottle()')
      || !src.includes('gateThrottle.isThrottled(')
      || !src.includes('gateThrottle.noteFailure(')
      || src.indexOf('gateThrottle.isThrottled(') > src.indexOf('await acceptsSecretKey('))
    .map(([name]) => name);
  check(
    'both operator gates throttle failed attempts before the key compare (SCRUM-275)',
    unthrottled.length === 0,
    unthrottled.join(' · '),
  );
  check(
    'the drain gates the Vault-token RPC on a token-shaped bearer (SCRUM-275)',
    drainCode.includes('looksLikeVaultToken(presented)')
      && drainCode.indexOf('looksLikeVaultToken(presented)') < drainClean.indexOf("rpc('purge_storage_token_ok'"),
  );

  // Asserts the operator entries answer only through operatorJson/operatorFail.
  const corsLeaks = gateWiring
    .filter(([, src]) =>
      /\bpreflight\(/.test(src) || /(^|[^.\w])json\(/.test(src) || /(^|[^.\w])fail\(/.test(src))
    .map(([name]) => name);
  check(
    'both operator entries answer only through operatorJson/operatorFail (no wildcard CORS)',
    corsLeaks.length === 0,
    corsLeaks.join(' · '),
  );
  const httpCode = codeOnly(read('supabase/functions/_shared/http.ts'));
  check(
    'operatorJson()/operatorFail() emit no CORS headers',
    /export function operatorJson[\s\S]*?json\(body, status, \{ cors: false \}\)/.test(httpCode)
      && /export function operatorFail[\s\S]*?json\(\{ error: code, code \}, status, \{ cors: false \}\)/.test(httpCode),
  );
  check(
    'purge-storage is declared verify_jwt = false (a secret key is not a JWT)',
    /\[functions\.purge-storage\]\s*\n\s*verify_jwt\s*=\s*false/.test(config),
  );
  check(
    'purge-storage actually calls storage .remove() — the only call that erases bytes',
    drainCode.includes('.storage.from(') && drainCode.includes('.remove('),
  );

  // ⚠️ ORDER IS THE ASSERTION. `if (removeError) … continue` must come BEFORE the
  // queue DELETE, or a failed removal still loses the only record that the object
  // must go — a drain that forgets instead of retries.
  const guardAt = drainCode.indexOf('if (removeError)');
  // ⚠️ `lastIndexOf`, not `indexOf`: the FIRST reference to the queue is the SELECT
  // that reads the work list, which is deliberately before the guard. The DELETE is
  // the LAST one — comparing the wrong one makes this assertion pass for the wrong
  // reason, or fail on correct code.
  const dequeueAt = drainClean.lastIndexOf(".from('storage_purge_queue')");
  check(
    '⚠️ queue rows are deleted only AFTER a successful remove() (a promise is kept, not forgotten)',
    guardAt >= 0 && dequeueAt > guardAt,
    guardAt < 0 ? 'no `if (removeError)` guard found' : `guard@${guardAt} dequeue@${dequeueAt}`,
  );

  // ⚠️ AND THE REMOVAL IS VERIFIED, NOT TRUSTED (SCRUM-267, measured 2026-11-29).
  // A 200 from the delete path does not mean a byte went, and a GET on the object can
  // be answered from a CDN cache — a GET returned 200 for an object the database
  // already said was gone. The bucket LISTING is the truth, so it must sit between
  // the removal and the dequeue: `verify` after the guard, before the DELETE.
  const verifyAt = drainCode.indexOf('await survivingPaths(');
  check(
    '⚠️ erasure is VERIFIED against the bucket listing before any row is deleted',
    verifyAt > guardAt && verifyAt < dequeueAt,
    `verify@${verifyAt} guard@${guardAt} dequeue@${dequeueAt}`,
  );
}

/**
 * §36 · Edge-function error surfaces never carry provider text.
 *
 * Scans every `fail(...)` call site in the Edge Functions and `_shared` for
 * error-derived detail. `fail(code, status, detail)` puts `detail` into the
 * response body; the safe shape is `fail(code, status)` +
 * `logDetail(context, message)`. Scope is response bodies only — the
 * orchestrator's job-row write is operator state under RLS, not a response.
 */
function edgeErrorSurfaceChecks(): void {
  section('36 · Edge-function errors are logged, never returned (SCRUM-245 · doc 12 S7)');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

  // Source views for the gates below: comments stripped, literal contents blanked.
  const http = codeOnly(read('supabase/functions/_shared/http.ts'));
  check(
    'logDetail() exists — the server-side-only logger the whole pattern depends on',
    /export function logDetail\(context: string, detail: unknown\): void/.test(http),
  );

  const fnRoot = join(ROOT, 'supabase/functions');
  const names = readdirSync(fnRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
    .map((e) => e.name);
  // Reader control: a missing or renamed functions directory fails loudly here.
  check(`the scanner found the real Edge Functions (${names.length})`, names.length >= 4, names.join(', '));

  /**
   * Every `fail(...)` call's argument list, extracted by balanced parens
   * (string- and escape-aware) across multiple lines.
   */
  function failCalls(src: string): string[] {
    const calls: string[] = [];
    const re = /\b(?:operator)?fail\s*\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      let i = m.index + m[0].length;
      let depth = 1;
      let args = '';
      let inStr: string | null = null;
      while (i < src.length && depth > 0) {
        const c = src[i];
        if (inStr !== null) {
          if (c === '\\') { args += c + (src[i + 1] ?? ''); i += 2; continue; }
          if (c === inStr) inStr = null;
          args += c;
        } else if (c === '"' || c === "'" || c === '`') {
          inStr = c;
          args += c;
        } else if (c === '(') {
          depth += 1;
          args += c;
        } else if (c === ')') {
          depth -= 1;
          if (depth === 0) break;
          args += c;
        } else {
          args += c;
        }
        i += 1;
      }
      calls.push(args);
    }
    return calls;
  }

  // A fail() argument list leaks when it carries error-derived text: any
  // `.message` property access, `String(error…)`, or a bare `error`/`err`
  // argument. Static string details stay allowed — they are not provider text.
  const LEAK = /\.message\b|\bString\s*\(\s*(?:error|err)\b|(?:^|,)\s*(?:error|err)\s*(?:,|$)/;

  const offenders: string[] = [];
  let scanned = 0;
  const sources: [string, string][] = names.map((n) => [n, codeOnly(read(`supabase/functions/${n}/index.ts`))]);
  for (const shared of readdirSync(join(fnRoot, '_shared')).filter((f) => f.endsWith('.ts'))) {
    sources.push([`_shared/${shared}`, codeOnly(read(`supabase/functions/_shared/${shared}`))]);
  }
  for (const [name, src] of sources) {
    for (const args of failCalls(src)) {
      scanned += 1;
      if (LEAK.test(args)) offenders.push(`${name}: fail(${args.replace(/\s+/g, ' ').trim().slice(0, 70)})`);
    }
  }
  check(
    `no fail(...) in the ${names.length} functions (+ _shared) carries error-derived text — ${scanned} calls scanned`,
    offenders.length === 0,
    offenders.join(' · '),
  );

  // Positive controls — the detector must fire on known leak shapes:
  // (1) single-line:
  const singleLineLeak = "if (error) return fail('roll_failed', 500, error.message);";
  check('guard: the detector FIRES on the SCRUM-245 leak shape (positive control)',
    failCalls(codeOnly(singleLineLeak)).some((a) => LEAK.test(a)));
  // (2) multi-line:
  const multiLineLeak = "return fail(\n  'generation_failed',\n  502,\n  error.message,\n);";
  check('guard: …and on the MULTI-LINE shape the line-grep missed',
    failCalls(codeOnly(multiLineLeak)).some((a) => LEAK.test(a)));
  // (3) the safe shape must NOT fire:
  const safeShape = "logDetail('weekly-roll', error.message);\nreturn fail('roll_failed', 500);";
  check('guard: the safe shape (logDetail + stable code, no detail) does NOT fire',
    !failCalls(codeOnly(safeShape)).some((a) => LEAK.test(a)));
  // (4) a fail(...) written only as text inside a quoted literal is not a call:
  check('guard: a fail(...) inside a quoted literal is not scanned',
    !failCalls(codeOnly("const _s = \"fail('roll_failed', 500, error.message)\";")).some((a) => LEAK.test(a)));

  // weekly-roll: the `logDetail(` call precedes the `operatorFail('roll_failed'` answer.
  const rollRaw = read('supabase/functions/weekly-roll/index.ts');
  const roll = codeOnly(rollRaw);
  const logAt = roll.indexOf('logDetail(');
  const failAt = [...rollRaw.matchAll(/operatorFail\(\s*'roll_failed'/g)]
    .map((m) => m.index ?? -1)
    .filter((at) => roll.startsWith('operatorFail(', at))[0] ?? -1;
  check('weekly-roll logs the RPC message server-side before answering roll_failed',
    logAt >= 0 && failAt > logAt,
    logAt < 0 ? 'no logDetail( call in weekly-roll' : `log@${logAt} fail@${failAt}`);

  // The orchestrator's job-row provider-message log must remain.
  const orch = codeOnly(read('supabase/functions/cartoonize-orchestrator/index.ts'));
  check('the orchestrator still logs the provider message for the job row (doc 07 §5.3)',
    orch.includes('logDetail('));
}

/**
 * 36 · THE COUPLET INSCRIPTION — the user-written couplet text (SCRUM-227).
 *
 * The limits live in THREE places (the client lib, the Edge Function, the
 * migration's CHECK constraints) and the charset pattern in TWO (the client
 * lib, the Edge Function) — a contract constant duplicated across runtimes
 * drifts when the halves land separately, so this section TIES them: every
 * limit and the pattern literal are extracted from each source and compared.
 *
 * It also asserts the wiring is PRESENT (a feature nothing renders is an
 * absence-only gate's blind spot), the refusal codes exist, the RPC is
 * service_role-only, and the copy exists in both locales.
 */
function coupletInscriptionChecks(): void {
  section('36 · The couplet inscription — the trio\'s limits, charset and refusal path (SCRUM-227)');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

  const migration = read('supabase/migrations/20261227140000_couplet_inscriptions.sql');
  const edgeFn = read('supabase/functions/moderate-couplet-text/index.ts');
  const clientLib = read('src/lib/couplet-inscription.ts');
  const config = read('supabase/config.toml');

  // ── A · the limits tie across the three sources ──
  const crownMax = migration.match(/char_length\(crown_text\) between 1 and (\d+)/)?.[1];
  const leftMax = migration.match(/char_length\(left_text\) between 1 and (\d+)/)?.[1];
  const rightMax = migration.match(/char_length\(right_text\) between 1 and (\d+)/)?.[1];
  check(
    'the migration CHECK caps the crown at COUPLET_LIMITS.crown',
    Number(crownMax) === COUPLET_LIMITS.crown,
    `migration=${crownMax ?? 'none'} client=${COUPLET_LIMITS.crown}`,
  );
  check(
    'the migration CHECK caps each scroll at COUPLET_LIMITS.left/right',
    Number(leftMax) === COUPLET_LIMITS.left && Number(rightMax) === COUPLET_LIMITS.right,
    `migration=${leftMax ?? 'none'}/${rightMax ?? 'none'} client=${COUPLET_LIMITS.left}/${COUPLET_LIMITS.right}`,
  );
  const edgeLimits = edgeFn.match(/const LIMITS = \{ crown: (\d+), left: (\d+), right: (\d+) \}/);
  check(
    'the Edge Function carries the SAME limits',
    edgeLimits !== null
      && Number(edgeLimits[1]) === COUPLET_LIMITS.crown
      && Number(edgeLimits[2]) === COUPLET_LIMITS.left
      && Number(edgeLimits[3]) === COUPLET_LIMITS.right,
    edgeLimits?.[0] ?? 'no LIMITS literal found',
  );
  const rpcCrownGuard = migration.match(/char_length\(v_crown\) < 1 or char_length\(v_crown\) > (\d+)/)?.[1];
  check('the RPC re-checks the crown limit server-side', Number(rpcCrownGuard) === COUPLET_LIMITS.crown, `rpc=${rpcCrownGuard ?? 'none'}`);

  // ── B · the charset pattern ties across the two runtime sources ──
  const patternRe = /\/\^\[[^\]]+\]\+\$\//;
  const clientPattern = clientLib.match(patternRe)?.[0];
  const edgePattern = edgeFn.match(patternRe)?.[0];
  check(
    'the client and the Edge Function carry the IDENTICAL charset pattern',
    clientPattern !== undefined && clientPattern === edgePattern,
    `client=${clientPattern ?? 'none'} edge=${edgePattern ?? 'none'}`,
  );
  check(
    'the charset covers CJK ideographs, CJK punctuation and fullwidth forms',
    clientPattern !== undefined
      && clientPattern.includes('\\u4E00-\\u9FFF')
      && clientPattern.includes('\\u3000-\\u303F')
      && clientPattern.includes('\\uFF01-\\uFF60'),
  );

  // ── C · the pure rules ──
  check('normalizeInscription trims and maps traditional to simplified', normalizeInscription(' 族長 ') === '族长');
  check('a single CJK character passes the charset', isInscriptionCharsetValid('福'));
  check('Latin letters and the space pass the charset', isInscriptionCharsetValid('good fortune'));
  check('CJK punctuation passes the charset', isInscriptionCharsetValid('福，寿'));
  check('an empty text does NOT pass the charset', !isInscriptionCharsetValid(''));
  check('an emoji does NOT pass the charset', !isInscriptionCharsetValid('\u{1F600}'));
  check('an @ does NOT pass the charset — no contact info fits it', !isInscriptionCharsetValid('abc@def'));
  check('a control character does NOT pass the charset', !isInscriptionCharsetValid('福\u0000'));

  // ── D · the geometry: every cell stays inside the motif's own box ──
  const scrollBox = SCROLL_INSCRIPTION_LAYOUT;
  for (const n of [1, 2, 3, 4, 5, 6, 7]) {
    const cells = inscriptionCells('天'.repeat(n), scrollBox);
    check(`the scroll lays out ${n} character${n === 1 ? '' : 's'}`, cells.length === n);
    check(
      '…every scroll cell stays inside the 41×160 box',
      cells.every((c) => c.x >= 0 && c.y >= 0 && c.x + c.w <= 41.01 && c.y + c.h <= 160.01),
    );
    check(
      '…every scroll font size is positive and capped',
      cells.every((c) => c.fontSize > 0 && c.fontSize <= scrollBox.fontCap),
    );
  }
  const snapScroll = inscriptionCells('天增岁月', scrollBox);
  check(
    'a 4-character scroll snaps one character per gold panel',
    snapScroll.every((c, i) => c.y === scrollBox.panels[i].y && c.x === scrollBox.panels[i].x),
  );
  check('…and every snapped character is ink on gold', snapScroll.every((c) => c.color === 'ink'));
  const fiveScroll = inscriptionCells('天增岁月人', scrollBox);
  check(
    'a 5-character scroll divides the panel column and colours the gap character for cinnabar',
    fiveScroll.length === 5 && fiveScroll.some((c) => c.color === 'paper'),
  );
  const crownSnap = inscriptionCells('福寿康', CROWN_INSCRIPTION_LAYOUT);
  check(
    'a 3-character crown snaps one character per gold panel',
    crownSnap.every((c, i) => c.x === CROWN_INSCRIPTION_LAYOUT.panels[i].x),
  );
  const crownFour = inscriptionCells('福寿康宁', CROWN_INSCRIPTION_LAYOUT);
  check(
    'the 4-character crown (the convention) divides the banner inside its box',
    crownFour.length === 4 && crownFour.every((c) => c.x + c.w <= 141.01 && c.y + c.h <= 40.01),
  );
  check('an empty inscription lays out NO cells', inscriptionCells('', scrollBox).length === 0);

  // ── E · the role mapping ──
  check(
    'the slot→role mapping is the trio and nothing else',
    inscriptionRoleForSlot('top_middle') === 'crown'
      && inscriptionRoleForSlot('side_left') === 'left'
      && inscriptionRoleForSlot('side_right') === 'right'
      && inscriptionRoleForSlot('top_left') === undefined,
  );

  // ── F · drawPlan carries the text and never mirrors a couplet ──
  const noneEquipped = {
    top_left: null, top_middle: null, top_right: null,
    side_left: null, side_right: null, background: null,
  } as const;
  const trio = drawPlan(
    { ...noneEquipped, side_left: 'spring_couplets' },
    { crown: '福', left: '天增岁月人增寿', right: '春满乾坤福满门' },
  );
  check(
    'the equipped trio carries its inscription per slot',
    trio.find((p) => p.slot === 'top_middle')?.inscription === '福'
      && trio.find((p) => p.slot === 'side_left')?.inscription === '天增岁月人增寿'
      && trio.find((p) => p.slot === 'side_right')?.inscription === '春满乾坤福满门',
  );
  check('a couplet piece is NEVER mirrored — the inscription must read', trio.every((p) => p.mirror === false));
  const plainTrio = drawPlan({ ...noneEquipped, side_left: 'spring_couplets' });
  check('with no inscription saved, no piece carries text', plainTrio.every((p) => p.inscription === undefined));
  const gods = drawPlan({ ...noneEquipped, side_left: 'door_gods' });
  check(
    'guard: the door gods do NOT mirror either leaf — they are two distinct drawings (SCRUM-226)',
    gods.find((p) => p.slot === 'side_right')?.mirror === false
      && gods.find((p) => p.slot === 'side_left')?.mirror === false,
  );
  const zhong = drawPlan(
    { ...noneEquipped, background: 'zhong_kui' },
    { crown: '福', left: 'a', right: 'b' },
  );
  check('guard: a non-couplet piece never receives the inscription', zhong.every((p) => p.inscription === undefined));

  // ── G · the wiring is present ──
  const layer = read('src/components/home/decor-layer.tsx');
  const layerCalls = layer.match(/drawPlan\(props\.equipped, props\.inscription\)/g) ?? [];
  check(
    'BOTH decor layers hand the inscription to drawPlan, and the pieces to the art',
    layerCalls.length === 2 && layer.includes('inscription={p.inscription}'),
    `drawPlan-with-inscription calls: ${layerCalls.length}`,
  );
  const art = read('src/components/decoration-art.tsx');
  check(
    'the art component paints the character layer over the motif',
    art.includes('inscriptionCells(')
      && art.includes('SCROLL_INSCRIPTION_LAYOUT')
      && art.includes('CROWN_INSCRIPTION_LAYOUT')
      && art.includes('inscriptionLayer'),
  );
  const home = read('src/app/index.tsx');
  check(
    'the home screen reads, saves and mounts the editor',
    home.includes('readCoupletInscription')
      && home.includes('saveCoupletInscription')
      && home.includes('CoupletInscriptionSheet')
      && home.includes('inscription={inscription}'),
  );
  const sheet = read('src/components/home/decor-sheet.tsx');
  const editor = read('src/components/home/couplet-inscription-sheet.tsx');
  check(
    'the picker offers the way in, and the editor has its save control',
    sheet.includes("t('decor.writeOwn')")
      && sheet.includes('decor-write-own')
      && editor.includes('inscribe-save'),
  );
  const clanReasonSrc = read('src/lib/clan-reason.ts');
  check(
    'the inscription refusal map lives in clan-reason.ts and the editor maps through inscribeProblemKey',
    clanReasonSrc.includes("inscription_required: 'inscribe.required'")
      && clanReasonSrc.includes("inscription_rejected: 'inscribe.rejected'")
      && clanReasonSrc.includes("inscription_too_long: 'inscribe.tooLong'")
      && clanReasonSrc.includes("inscription_unsupported_characters: 'inscribe.unsupported'")
      && editor.includes('inscribeProblemKey('),
  );

  // ── H · the Edge Function, the RPC and the grants ──
  check(
    'moderate-couplet-text is declared verify_jwt = true',
    /\[functions\.moderate-couplet-text\]\s*\n\s*verify_jwt\s*=\s*true/.test(config),
  );
  check('the function verifies the caller JWT before anything else', edgeFn.includes('auth.getUser(token)'));
  check(
    'the function is the RPC caller and maps its errors',
    edgeFn.includes("rpc('save_couplet_inscription'") && edgeFn.includes('rpcErrorToHttp(error)'),
  );
  check(
    'the refusal paths exist: required 400, rejected 403, too long 400, unsupported 400',
    edgeFn.includes("fail('inscription_required', 400")
      && edgeFn.includes("fail('inscription_rejected', 403")
      && edgeFn.includes("fail('inscription_too_long', 400")
      && edgeFn.includes("fail('inscription_unsupported_characters', 400"),
  );
  // ── H2 · the blocklist match form: script + whitespace cannot evade it ──
  const clientZh = read('src/lib/zh-script.ts');
  const sharedZh = read('supabase/functions/_shared/zh-script.ts');
  const TWIN_MARKER = '/** Traditional-only forms';
  const clientTail = clientZh.slice(clientZh.indexOf(TWIN_MARKER));
  const sharedTail = sharedZh.indexOf(TWIN_MARKER) >= 0 ? sharedZh.slice(sharedZh.indexOf(TWIN_MARKER)) : '';
  check(
    "the Edge Function's script table is byte-identical to the client's",
    sharedTail.length > 0 && clientTail === sharedTail,
    'supabase/functions/_shared/zh-script.ts must match src/lib/zh-script.ts from the data table onward',
  );
  const formBody = edgeFn.match(/function moderationForm[\s\S]*?\n}/)?.[0] ?? '';
  const blockedBody = edgeFn.match(/function isBlocked[\s\S]*?\n}/)?.[0] ?? '';
  check(
    'the Edge Function imports the shared table and normalises before matching',
    edgeFn.includes("from '../_shared/zh-script.ts'")
      && formBody.includes('toSimplified(')
      && formBody.includes("replace(/\\s+/g, '')"),
  );
  check(
    'the blocklist matches the moderation form, not the raw text',
    blockedBody.includes('moderationForm('),
  );
  check(
    '⚠️ the RPC is SECURITY DEFINER and NOT executable by a client',
    /security definer/i.test(migration)
      && /revoke execute on function public\.save_couplet_inscription\(uuid, text, text, text\) from public;/i.test(migration)
      && /revoke execute on function public\.save_couplet_inscription\(uuid, text, text, text\) from anon;/i.test(migration)
      && /revoke execute on function public\.save_couplet_inscription\(uuid, text, text, text\) from authenticated;/i.test(migration)
      && /grant  execute on function public\.save_couplet_inscription\(uuid, text, text, text\) to service_role;/i.test(migration),
  );
  check(
    '⚠️ the table is RLS-enabled, own-read only, and client writes are revoked',
    /enable row level security/i.test(migration)
      && /couplet_inscriptions_select_own/i.test(migration)
      && /revoke insert, update, delete on public\.couplet_inscriptions from anon, authenticated;/i.test(migration),
  );

  // ── I · the copy exists in both locales ──
  for (const key of [
    'decor.writeOwn', 'inscribe.title', 'inscribe.crown', 'inscribe.left', 'inscribe.right',
    'inscribe.hint', 'inscribe.save', 'inscribe.required', 'inscribe.rejected', 'inscribe.tooLong',
    'inscribe.unsupported', 'inscribe.failed',
  ]) {
    check(`the inscription copy exists in both locales: ${key}`, keyInBothLocales(key));
  }
}

/**
 * 47 · CLAN AND HOME REFUSALS — stable codes, localised copy, no server prose (SCRUM-306).
 *
 * `clanReasonOf` must return a code from the closed union for every input, and the copy
 * table must never carry a Postgres raise sentence. The screens map a code to an i18n key
 * and render only localised text.
 */
function clanRefusalChecks(): void {
  section('47 · Clan and Home refusals — stable codes and localised copy (SCRUM-306)');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readSrc = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
  const EN = MESSAGES.en as unknown as Record<string, string>;
  const ZH = MESSAGES.zh as unknown as Record<string, string>;

  // ── A · the classifier covers every code the card names ──
  const REQUIRED_CODES = [
    'not_signed_in',
    'invalid_code',
    'already_member',
    'too_many_clans',
    'too_many_joins',
    'not_clan_head',
    'not_member',
    'clan_not_found',
    'ancestor_cap',
    'slot_taken',
    'no_free_slot',
    'member_not_found',
    'successor_self',
    'leave_needs_successor',
    'last_head',
    'shrine_busy',
    'unknown',
  ];
  check(
    'the closed union covers every refusal code the card names',
    REQUIRED_CODES.every((c) => (CLAN_REFUSAL_CODES as readonly string[]).includes(c)),
    `missing: ${REQUIRED_CODES.filter((c) => !(CLAN_REFUSAL_CODES as readonly string[]).includes(c)).join(', ')}`,
  );

  const CASES: readonly [unknown, ClanRefusalCode][] = [
    [{ message: 'not signed in', code: '42501' }, 'not_signed_in'],
    [{ message: 'that invite code is not valid', code: '22023' }, 'invalid_code'],
    [{ message: 'already a member of this clan', code: '23505' }, 'already_member'],
    [{ message: 'a devotee may belong to at most 3 clans', code: '23514' }, 'too_many_clans'],
    [{ message: 'too many clan joins in the last hour — try again later', code: '23514' }, 'too_many_joins'],
    [{ message: 'only a clan head may re-roll the invite code', code: '42501' }, 'not_clan_head'],
    [{ message: 'only an elder or above may share the invite code', code: '42501' }, 'not_clan_head'],
    [{ message: 'the founding head cannot be removed', code: '42501' }, 'founder_protected'],
    [{ message: "the founding head's role cannot be changed", code: '42501' }, 'founder_protected'],
    [{ message: 'the caller is not a member of this clan', code: '42501' }, 'not_member'],
    [{ message: 'the caller is not a member of clan 3f2a1b', code: '42501' }, 'not_member'],
    [{ message: 'actor is not a member of clan 3f2a1b', code: '42501' }, 'not_member'],
    [{ message: 'clan 3f2a1b does not exist', code: 'P0001' }, 'clan_not_found'],
    [{ message: 'no such clan', code: '22023' }, 'clan_not_found'],
    [{ message: 'tablet 9a is not in clan 3f2a', code: '42501' }, 'tablet_not_in_clan'],
    [{ message: 'ancestor 9a does not belong to clan 3f2a', code: '42501' }, 'tablet_not_in_clan'],
    [{ message: 'clan 3f2a is at its ancestor cap (10)', code: '23514' }, 'ancestor_cap'],
    [{ message: 'altar slot 3 is already taken', code: '23505' }, 'slot_taken'],
    [{ message: 'no altar slot is free in this clan', code: 'P0001' }, 'no_free_slot'],
    [{ message: 'that user is not a member of this clan', code: '22023' }, 'member_not_found'],
    [{ message: 'the named successor is not a member of this clan', code: '22023' }, 'member_not_found'],
    [{ message: 'a head cannot name themselves as successor', code: '22023' }, 'successor_self'],
    [{ message: 'promote a co-head before you leave — a clan must keep a head', code: '42501' }, 'leave_needs_successor'],
    [{ message: 'there is nobody to succeed you — name a successor, promote a co-head, or delete the clan', code: '42501' }, 'leave_needs_successor'],
    [{ message: 'a clan must keep at least one head — promote a co-head first', code: '23514' }, 'last_head'],
    [{ message: 'the shrine is busy — try again in a moment', code: 'P0001' }, 'shrine_busy'],
    [{ message: 'decoration lanterns is not owned', code: '42501' }, 'decoration_not_owned'],
    [{ message: 'decoration spring_couplets is a side piece — it cannot go in the top slot', code: '22023' }, 'decoration_wrong_slot'],
    [{ message: 'members may not add or edit tablets', code: '42501' }, 'not_permitted'],
    [{ message: 'a head cannot remove themselves — use leave_clan', code: '22023' }, 'not_permitted'],
    [{ message: 'a head cannot remove themselves — use leave_clan', code: '42501' }, 'unknown'],
  ];
  for (const [error, expected] of CASES) {
    const got = clanReasonOf(error);
    check(
      `clanReasonOf → ${expected}`,
      got === expected && isClanRefusalCode(got),
      `got ${got} for ${JSON.stringify(error)}`,
    );
  }

  // ── B · unexpected objects and unreadable errors get a stable code, never a message ──
  const UNREADABLE: readonly unknown[] = [
    { message: 'ERROR: something unexpected', code: 'XX000' },
    { message: 'not signed in' },
    { message: 42, code: '42501' },
    {},
    null,
    undefined,
    'plain string',
    17,
    [],
  ];
  for (const error of UNREADABLE) {
    const got = clanReasonOf(error);
    check(
      `an unreadable/unexpected error yields a closed code (${JSON.stringify(error)})`,
      got === 'unknown' && (CLAN_REFUSAL_CODES as readonly string[]).includes(got),
      `got ${got}`,
    );
  }
  const rawMessage = 'the caller is not a member of this clan';
  const classified = clanReasonOf({ message: rawMessage, code: '42501' });
  check('⚠️ the classifier never returns the server message', classified !== rawMessage && (CLAN_REFUSAL_CODES as readonly string[]).includes(classified));
  check('guard: the classifier can be told apart from a message pass-through', clanReasonOf({ message: 'not signed in', code: '42501' }) === 'not_signed_in');

  // ── C · the maps and the copy keys ──
  check(
    'CLAN_REFUSAL_KEY maps every code and nothing else',
    CLAN_REFUSAL_CODES.every((c) => CLAN_REFUSAL_KEY[c] !== undefined)
      && Object.keys(CLAN_REFUSAL_KEY).length === CLAN_REFUSAL_CODES.length,
  );
  check('every CLAN_REFUSAL_KEY value exists in both locales', Object.values(CLAN_REFUSAL_KEY).every(keyInBothLocales));
  check(
    'HOME_SAVE_REFUSAL_KEY maps every code and nothing else',
    CLAN_REFUSAL_CODES.every((c) => HOME_SAVE_REFUSAL_KEY[c] !== undefined)
      && Object.keys(HOME_SAVE_REFUSAL_KEY).length === CLAN_REFUSAL_CODES.length,
  );
  check('every HOME_SAVE_REFUSAL_KEY value exists in both locales', Object.values(HOME_SAVE_REFUSAL_KEY).every(keyInBothLocales));
  check('the fallback keys exist in both locales', keyInBothLocales(CLAN_FALLBACK_KEY) && keyInBothLocales(HOME_SAVE_FALLBACK_KEY));

  check(
    'the clan fallback copy is the card text (EN + 中文)',
    EN[CLAN_FALLBACK_KEY] === 'That did not go through — nothing was changed. Please try again.'
      && ZH[CLAN_FALLBACK_KEY] === '操作未完成——没有任何改动，请再试一次。',
  );
  check(
    'the Home fallback copy is the card text (EN + 中文)',
    EN[HOME_SAVE_FALLBACK_KEY] === 'That could not be saved — nothing was changed. Please try again.'
      && ZH[HOME_SAVE_FALLBACK_KEY] === '未能保存——没有任何改动，请再试一次。',
  );

  check(
    'clanRefusalKey maps codes, local reasons, and falls back to clan.fallback',
    clanRefusalKey('shrine_busy') === 'clan.shrineBusy'
      && clanRefusalKey('clan_name_invalid') === 'clan.nameRule'
      && clanRefusalKey('not_authenticated') === 'clan.signInNeeded'
      && clanRefusalKey('a future unknown reason') === 'clan.fallback',
  );
  check(
    'homeSaveRefusalKey maps codes and falls back to home.saveFailed',
    homeSaveRefusalKey('ancestor_cap') === 'ancestor.capReached'
      && homeSaveRefusalKey('not_permitted') === 'ancestor.problemNotPermitted'
      && homeSaveRefusalKey('tablet_not_in_clan') === 'ancestor.tabletNotOnAltar'
      && homeSaveRefusalKey('a future unknown reason') === 'home.saveFailed',
  );
  check(
    'clanRefusalKey maps tablet_not_in_clan to the tablet-left-altar copy',
    clanRefusalKey('tablet_not_in_clan') === 'ancestor.tabletNotOnAltar'
      && clanRefusalKey('clan_not_found') === 'clan.notFound',
  );
  check(
    'the tablet-not-on-altar copy is the agreed sentence (EN + 中文)',
    EN['ancestor.tabletNotOnAltar'] === 'That tablet is no longer on this altar — nothing was changed.'
      && ZH['ancestor.tabletNotOnAltar'] === '这座牌位已不在神龛上——没有任何改动。',
  );
  check(
    'clan.tooManyClans is door-neutral for create and join (EN + 中文)',
    EN['clan.tooManyClans'] === 'You have reached the most clans you can belong to — leave one to create or join another.'
      && ZH['clan.tooManyClans'] === '你所在的宗族已达上限——请先退出一个宗族，再创建或加入另一个。',
  );

  // ── C2 · slot_taken (23505 race) and no_free_slot (P0001 altar full) render different copy ──
  check(
    'the slot split: 23505 race and P0001 altar-full map to different copy keys',
    homeSaveRefusalKey('slot_taken') === 'ancestor.slotJustTaken'
      && homeSaveRefusalKey('no_free_slot') === 'ancestor.noFreeSlot'
      && clanRefusalKey('no_free_slot') === 'ancestor.noFreeSlot'
      && clanRefusalKey('slot_taken') === 'clan.slotTaken',
  );
  check(
    'the split slot copy is the card text (EN + 中文)',
    EN['ancestor.noFreeSlot'] === 'There is no free altar slot — archive a tablet first.'
      && ZH['ancestor.noFreeSlot'] === '神龛没有空位——请先归档一座牌位。'
      && EN['ancestor.slotJustTaken'] === 'That altar slot was just taken by another member — nothing was changed. Please try again.'
      && ZH['ancestor.slotJustTaken'] === '这个牌位位置刚被其他成员占用——没有任何改动，请再试一次。',
  );
  check(
    'the retired ancestor.slotTaken key is gone from both locales',
    EN['ancestor.slotTaken'] === undefined && ZH['ancestor.slotTaken'] === undefined,
  );
  check(
    'only the full-altar copy points at archiving (positive control)',
    !EN['ancestor.slotJustTaken'].includes('archive') && EN['ancestor.noFreeSlot'].includes('archive'),
  );

  // ── C3 · resolvers read own properties only ──
  check(
    'clanRefusalKey resolves own map keys only (no prototype-chain hits)',
    clanRefusalKey('constructor') === 'clan.fallback'
      && clanRefusalKey('toString') === 'clan.fallback'
      && clanRefusalKey('__proto__') === 'clan.fallback'
      && clanRefusalKey('clan_name_invalid') === 'clan.nameRule',
  );
  check(
    'homeSaveRefusalKey ignores prototype-chain names',
    homeSaveRefusalKey('constructor') === 'home.saveFailed',
  );

  // ── C4 · inscription refusal resolver ──
  check(
    'inscribeProblemKey maps the four function codes and falls back to inscribe.failed',
    inscribeProblemKey('inscription_required') === 'inscribe.required'
      && inscribeProblemKey('inscription_rejected') === 'inscribe.rejected'
      && inscribeProblemKey('inscription_too_long') === 'inscribe.tooLong'
      && inscribeProblemKey('inscription_unsupported_characters') === 'inscribe.unsupported'
      && inscribeProblemKey('network_error') === 'inscribe.failed'
      && inscribeProblemKey('constructor') === 'inscribe.failed'
      && inscribeProblemKey('inscribe.rejected') === 'inscribe.rejected',
  );
  check(
    'every inscribeProblemKey result exists in both locales',
    ['inscription_required', 'inscription_rejected', 'inscription_too_long', 'inscription_unsupported_characters', 'nope']
      .every((code) => keyInBothLocales(inscribeProblemKey(code))),
  );

  // ── C5 · read-failure resolver ──
  check(
    'homeReadRefusalKey maps read failures, sign-in for not_authenticated',
    homeReadRefusalKey('network_error') === 'home.readFailed'
      && homeReadRefusalKey('bad_response') === 'home.readFailed'
      && homeReadRefusalKey('request_failed') === 'home.readFailed'
      && homeReadRefusalKey('not_authenticated') === 'clan.signInNeeded'
      && homeReadRefusalKey('constructor') === 'home.readFailed'
      && homeReadRefusalKey('toString') === 'home.readFailed'
      && homeReadRefusalKey('anything else') === 'home.readFailed',
  );
  check(
    'the read-failure copy is the card text (EN + 中文)',
    EN['home.readFailed'] === 'That could not be loaded. Please try again.'
      && ZH['home.readFailed'] === '无法加载，请再试一次。',
  );
  check(
    'the read-failure copy is distinct from the save-failure copy (positive control)',
    EN['home.readFailed'] !== EN['home.saveFailed'] && ZH['home.readFailed'] !== ZH['home.saveFailed'],
  );

  // ── D · no MESSAGES value carries a server raise sentence ──
  const SERVER_RAISE_SENTENCES = [
    'not signed in',
    'that invite code is not valid',
    'a devotee may belong to at most',
    'too many clan joins in the last hour',
    'only a clan head may',
    'only an elder or above may share the invite code',
    'the founding head cannot be removed',
    "the founding head's role cannot be changed",
    'the caller is not a member of',
    'actor is not a member of clan',
    'clan % does not exist',
    'no such clan',
    'tablet % is not in clan %',
    'ancestor % does not belong to clan %',
    'clan % is at its ancestor cap',
    'altar slot % is already taken',
    'altar slot % is at or above the clan altar cap',
    'no altar slot is free in this clan',
    'that user is not a member of this clan',
    'the named successor is not a member of this clan',
    'a head cannot name themselves as successor',
    'promote a co-head before you leave',
    'there is nobody to succeed you',
    'a clan must keep at least one head',
    'the shrine is busy — try again in a moment',
    'decoration % is not owned',
    'decoration % is a % piece',
    'members may not add or edit tablets',
    'the buyer is not a head or co-head of a clan',
    'the clan could not be deleted',
    'the clan could not be renamed',
    'head is not assignable',
    'a head cannot remove themselves',
    'clan name must be 2..20 characters',
    'surname must be 1..20 characters',
  ];
  const raiseInMessages = [...Object.entries(EN), ...Object.entries(ZH)]
    .filter(([, value]) => SERVER_RAISE_SENTENCES.some((sentence) => value.includes(sentence)))
    .map(([key]) => key);
  check(
    'no MESSAGES value (EN or 中文) contains a server raise sentence',
    raiseInMessages.length === 0,
    raiseInMessages.slice(0, 8).join(', '),
  );
  check(
    'guard: the raise-sentence detector fires on a raw Postgres sentence (positive control)',
    SERVER_RAISE_SENTENCES.some((sentence) => `Error: ${sentence}`.includes(sentence)),
  );

  // ── E · the API layers never return error.message ──
  const reasonOfReadsMessage = (src: string): boolean => {
    const code = codeOnly(src);
    const body = /function reasonOf\(error: unknown\): ClanRefusalCode \{[\s\S]*?\n\}/.exec(code);
    return body === null || /\.message\b/.test(body[0]);
  };
  check(
    '⚠️ clan-api.ts reasonOf returns ClanRefusalCode and reads no error.message',
    !reasonOfReadsMessage(readSrc('src/lib/clan-api.ts')),
  );
  check(
    '⚠️ decorations.ts reasonOf returns ClanRefusalCode and reads no error.message',
    !reasonOfReadsMessage(readSrc('src/lib/decorations.ts')),
  );
  check(
    'guard: the old message-returning reasonOf WOULD fail that check (positive control)',
    reasonOfReadsMessage("function reasonOf(error: unknown): ClanRefusalCode {\n  return str(asRecord(error)?.message) ?? 'unknown';\n}"),
  );
  check('clan-api.ts has no `clan_request_failed` server-message fallback', !readSrc('src/lib/clan-api.ts').includes('clan_request_failed'));

  // ── F · no screen renders a raw reason or module message ──
  const UI_FILES = [
    'src/app/clan/create.tsx',
    'src/app/clan/manage.tsx',
    'src/app/clan/book.tsx',
    'src/components/clan-join.tsx',
    'src/app/clan/scan.tsx',
    'src/app/index.tsx',
    'src/components/home/ancestor-sheet.tsx',
    'src/components/home/decor-sheet.tsx',
    'src/components/home/couplet-inscription-sheet.tsx',
  ];
  const RAW_REASON_SETTER = /set(?:Problem|SheetIssue|DecorIssue|JoinError|InscribeProblem)\(\s*(?:result|mine|error|e)\.reason\s*\)/;
  const MESSAGE_ACCESS = /\.message\b/;
  const offenders = UI_FILES.filter((rel) => {
    const code = codeOnly(readSrc(rel));
    return RAW_REASON_SETTER.test(code) || MESSAGE_ACCESS.test(code);
  });
  check(
    '⚠️ no clan or Home screen renders a raw result.reason or error.message',
    offenders.length === 0,
    offenders.join(', '),
  );
  check(
    'guard: the raw-screen detector fires on the old shapes (positive control)',
    RAW_REASON_SETTER.test('setProblem(result.reason);')
      && RAW_REASON_SETTER.test('setInscribeProblem(result.reason);')
      && MESSAGE_ACCESS.test('onMountError={(e) => setProblem(e.message)}'),
  );
  check(
    'every clan render site maps its reason through clanRefusalKey',
    ['src/app/clan/create.tsx', 'src/app/clan/manage.tsx', 'src/app/clan/book.tsx', 'src/components/clan-join.tsx']
      .every((rel) => readSrc(rel).includes('clanRefusalKey(')),
  );
  const homeSrc = readSrc('src/app/index.tsx');
  check(
    'the Home screen maps ancestor and decor refusal reasons through homeSaveRefusalKey',
    homeSrc.includes('homeSaveRefusalKey(') && (homeSrc.match(/home(?:Save|Read)Problem\(/g)?.length ?? 0) >= 4,
  );
  check(
    'the Home screen maps the decoration read failure through homeReadRefusalKey',
    homeSrc.includes('homeReadRefusalKey(') && homeSrc.includes('setDecorIssue(homeReadProblem(mine.reason))'),
  );
  check(
    'the Home screen maps the inscription refusal at the call site and the sheet maps through inscribeProblemKey',
    homeSrc.includes('setInscribeProblem(inscribeProblemKey(result.reason))')
      && readSrc('src/components/home/couplet-inscription-sheet.tsx').includes('inscribeProblemKey('),
  );
  check(
    'the scanner shows the localised camera-unavailable copy',
    readSrc('src/app/clan/scan.tsx').includes("t('invite.cameraUnavailable')"),
  );
}

/**
 * 37 · STORAGE BUCKET CONFIG MATCHES THE APPLIED MIGRATIONS.
 *
 * `supabase/config.toml` declares the local-stack buckets and the applied
 * migrations declare the hosted buckets. This section reads both and ties
 * them together: the `allowed_mime_types` set and the `file_size_limit` byte
 * value of `[storage.buckets.styled]` and `[storage.buckets.captures]`.
 *
 * Size-string derivation: 1KB = 1024 bytes, so "150KB" → 153600 and
 * "300KB" → 307200, matching the migrations' literal byte limits.
 *
 * `allowed_mime_types` in `config.toml` is parsed as a single-line TOML array;
 * a multi-line array does not parse and fails the check.
 */
function storageBucketConfigChecks(): void {
  section('37 · Storage bucket config matches the applied migrations');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

  const EXPECTED: Record<string, { mimes: string[]; bytes: number }> = {
    styled: { mimes: ['image/png', 'image/webp'], bytes: 153600 },
    captures: { mimes: ['image/jpeg'], bytes: 307200 },
  };

  const config = read('supabase/config.toml');

  // `[storage.buckets.<id>]` block values from config.toml, comment lines ignored.
  const configBucket = (id: string): Record<string, string> | null => {
    const lines = config.split('\n');
    const start = lines.findIndex((l) => l.trim() === `[storage.buckets.${id}]`);
    if (start === -1) return null;
    const values: Record<string, string> = {};
    for (let i = start + 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('[')) break;
      if (line === '' || line.startsWith('#')) continue;
      const m = line.match(/^([a-z_]+)\s*=\s*(.+)$/);
      if (m) values[m[1]] = m[2].trim();
    }
    return values;
  };

  const sortMimes = (list: string[]): string[] =>
    list.map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter((s) => s.length > 0).sort();

  const parseTomlMimes = (raw: string | undefined): string[] | null => {
    if (raw === undefined) return null;
    const m = raw.match(/^\[(.*)\]$/);
    if (m === null) return null;
    return sortMimes(m[1].split(','));
  };

  const decodeSize = (raw: string | undefined): number | null => {
    if (raw === undefined) return null;
    const m = raw.trim().replace(/^"|"$/g, '').match(/^(\d+)\s*(KB|MB|B)?$/i);
    if (m === null) return null;
    const n = Number(m[1]);
    const unit = (m[2] ?? 'B').toUpperCase();
    if (unit === 'KB') return n * 1024;
    if (unit === 'MB') return n * 1024 * 1024;
    return n;
  };

  // Effective bucket state replayed from the applied migrations in filename order,
  // with SQL comments stripped.
  const stripSqlComments = (sql: string): string =>
    sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

  type BucketDef = { public: boolean | null; fileSizeLimit: number | null; allowedMimeTypes: string[] | null };
  const fromMigrations: Record<string, BucketDef> = {};
  const bucketDef = (id: string): BucketDef => {
    if (fromMigrations[id] === undefined) {
      fromMigrations[id] = { public: null, fileSizeLimit: null, allowedMimeTypes: null };
    }
    return fromMigrations[id];
  };

  const migrationFiles = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const file of migrationFiles) {
    const sql = stripSqlComments(read(`supabase/migrations/${file}`));

    const rowRe = /\(\s*'([a-z_]+)'\s*,\s*'[a-z_]+'\s*,\s*(true|false)\s*,\s*(\d+)\s*,\s*array\[([^\]]*)\]\s*\)/g;
    for (const m of sql.matchAll(rowRe)) {
      const def = bucketDef(m[1]);
      def.public = m[2] === 'true';
      def.fileSizeLimit = Number(m[3]);
      def.allowedMimeTypes = sortMimes(m[4].split(','));
    }

    const updateRe = /update\s+storage\.buckets\s+set\s+([\s\S]*?)\s+where\s+id\s*=\s*'([a-z_]+)'/gi;
    for (const m of sql.matchAll(updateRe)) {
      const def = bucketDef(m[2]);
      const setClause = m[1];
      const publicM = setClause.match(/public\s*=\s*(true|false)/);
      if (publicM !== null) def.public = publicM[1] === 'true';
      const sizeM = setClause.match(/file_size_limit\s*=\s*(\d+)/);
      if (sizeM !== null) def.fileSizeLimit = Number(sizeM[1]);
      const mimeM = setClause.match(/allowed_mime_types\s*=\s*array\[([^\]]*)\]/);
      if (mimeM !== null) def.allowedMimeTypes = sortMimes(mimeM[1].split(','));
    }
  }

  const sameList = (a: string[] | null, b: string[]): boolean =>
    a !== null && a.length === b.length && a.every((v, i) => v === b[i]);

  for (const id of Object.keys(EXPECTED)) {
    const expected = EXPECTED[id];
    const cfg = configBucket(id);
    const mig = fromMigrations[id];

    check(`[storage.buckets.${id}] has a block in config.toml`, cfg !== null);

    const cfgMimes = parseTomlMimes(cfg?.allowed_mime_types);
    check(
      `[storage.buckets.${id}] config.toml allowed_mime_types is [${expected.mimes.join(', ')}]`,
      sameList(cfgMimes, expected.mimes),
      `config.toml=[${(cfgMimes ?? []).join(', ')}]`,
    );

    const migMimes = mig?.allowedMimeTypes ?? null;
    check(
      `[storage.buckets.${id}] config.toml allowed_mime_types matches the applied migrations`,
      sameList(cfgMimes, expected.mimes) && sameList(migMimes, expected.mimes),
      `config.toml=[${(cfgMimes ?? []).join(', ')}] migrations=[${(migMimes ?? []).join(', ')}]`,
    );

    const cfgSize = decodeSize(cfg?.file_size_limit);
    check(
      `[storage.buckets.${id}] config.toml file_size_limit decodes to ${expected.bytes} bytes`,
      cfgSize === expected.bytes,
      `config.toml=${cfg?.file_size_limit ?? 'none'} → ${cfgSize ?? 'unparseable'} bytes`,
    );

    const migSize = mig?.fileSizeLimit ?? null;
    check(
      `[storage.buckets.${id}] config.toml file_size_limit matches the applied migrations' ${expected.bytes} bytes`,
      cfgSize === expected.bytes && migSize === expected.bytes,
      `config.toml=${cfg?.file_size_limit ?? 'none'} → ${cfgSize ?? 'unparseable'} bytes; migrations=${migSize ?? 'none'} bytes`,
    );

    check(
      `[storage.buckets.${id}] config.toml public matches the applied migrations (false)`,
      cfg?.public === 'false' && mig?.public === false,
      `config.toml=${cfg?.public ?? 'none'} migrations=${String(mig?.public ?? 'none')}`,
    );
  }
}

function telemetryChecks(): void {
  section('38 · Crash/ANR telemetry — Sentry opt-in, scrubbed, and disclosed (SCRUM-298)');
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

  const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string> };
  const sentryVersion = pkg.dependencies?.['@sentry/react-native'] ?? '';
  check('@sentry/react-native is installed through the Expo resolver', /^~?7\.\d+\.\d+$/.test(sentryVersion), `found "${sentryVersion}"`);
  check('package-lock.json pins @sentry/react-native', read('package-lock.json').includes('node_modules/@sentry/react-native'));

  const appJson = JSON.parse(read('app.json')) as { expo?: { plugins?: unknown[] } };
  const plugins = appJson.expo?.plugins ?? [];
  const plugin = plugins.find((entry) => Array.isArray(entry) && entry[0] === '@sentry/react-native/expo') as
    | [string, Record<string, unknown>]
    | undefined;
  check('app.json registers the @sentry/react-native/expo config plugin', plugin !== undefined);
  const options = plugin?.[1] ?? {};
  check(
    '…configured for the EU org region, organization and project',
    options.url === 'https://de.sentry.io/' && options.organization === 'joss-paper-ar' && options.project === 'joss-paper-ar',
    JSON.stringify(options),
  );
  check(
    '⚠️ no auth token or DSN is inlined in the plugin options',
    !Object.keys(options).some((key) => /token|dsn|auth/i.test(key)) && !JSON.stringify(options).includes('@'),
    JSON.stringify(options),
  );

  const metro = existsSync(join(ROOT, 'metro.config.js')) ? read('metro.config.js') : '';
  check('metro.config.js wires the Sentry Expo serializer (getSentryExpoConfig)', metro.includes('getSentryExpoConfig'));

  const telemetry = read('src/lib/telemetry.ts');
  const clean = stripComments(telemetry);
  const telemetryCode = codeOnly(telemetry);
  check(
    '⚠️ the DSN comes only from EXPO_PUBLIC_SENTRY_DSN',
    telemetryCode.includes('process.env.EXPO_PUBLIC_SENTRY_DSN') && !/@[a-z0-9-]+\.ingest|https:\/\/[0-9a-f]{20,}@/i.test(clean),
  );
  check('⚠️ sendDefaultPii is false', /sendDefaultPii:\s*false/.test(telemetryCode));
  check(
    '⚠️ beforeSend and beforeBreadcrumb scrub crash payloads',
    /beforeSend:\s*/.test(telemetryCode) && /beforeBreadcrumb:\s*/.test(telemetryCode)
      && telemetryCode.includes('scrubCrashEvent') && telemetryCode.includes('scrubCrashBreadcrumb'),
  );
  check(
    'tracing is 0.1 in production and 1.0 in development',
    /PRODUCTION_TRACES_SAMPLE_RATE = 0\.1/.test(telemetryCode)
      && /DEVELOPMENT_TRACES_SAMPLE_RATE = 1\.0/.test(telemetryCode)
      && /tracesSampleRate:/.test(telemetryCode),
  );
  check(
    '⚠️ Session Replay, Logs, Profiling and User Feedback are NOT enabled',
    !/mobileReplayIntegration|feedbackIntegration|replaysSessionSampleRate|replaysOnErrorSampleRate|profilesSampleRate|enableLogs:\s*true|showFeedbackWidget/.test(telemetryCode)
      && /enableLogs:\s*false/.test(telemetryCode),
  );
  check(
    '⚠️ no user identity is attached (no setUser / user id / email)',
    !/setUser\s*\(/.test(telemetryCode) && !/\buser:\s*\{/.test(telemetryCode) && !/\bemail\b/.test(telemetryCode),
  );

  check(
    'telemetry reads the consent records and requires the current notice version',
    telemetryCode.includes('readConsentRecords') && telemetryCode.includes('NOTICE_VERSION') && telemetryCode.includes('telemetryAllowed'),
  );
  const initAt = telemetryCode.indexOf('export function initTelemetry');
  const stopAt = telemetryCode.indexOf('export function stopTelemetry');
  check(
    '⚠️ Sentry.init is only reachable through initTelemetry()',
    initAt > -1 && stopAt > initAt
      && telemetryCode.slice(initAt, stopAt).includes('Sentry.init(')
      && !telemetryCode.slice(0, initAt).includes('Sentry.init('),
  );
  check('withdrawal closes the client (Sentry.close via stopTelemetry)', telemetryCode.includes('Sentry.close()') && telemetryCode.includes('stopTelemetry'));
  const layout = stripComments(read('src/app/_layout.tsx'));
  const layoutCode = codeOnly(read('src/app/_layout.tsx'));
  check(
    '…the root layout re-checks consent on boot and foreground and wraps the app',
    layoutCode.includes('syncTelemetryConsent') && layout.includes("AppState.addEventListener('change'")
      && layout.includes('export default Sentry.wrap(RootLayout)'),
  );
  const settingsRaw = read('src/app/settings.tsx');
  const settingsSrc = stripComments(settingsRaw);
  const settingsCode = codeOnly(settingsRaw);
  const accountCode = codeOnly(read('src/lib/account.ts'));
  const sliceBetween = (src: string, startMark: string, endMark: string): string => {
    const start = src.indexOf(startMark);
    if (start === -1) return '';
    const end = src.indexOf(endMark, start + startMark.length);
    return end === -1 ? '' : src.slice(start, end);
  };
  const rowOf = (src: string, testID: string): string => {
    const mark = src.indexOf(`testID="${testID}"`);
    if (mark === -1) return '';
    const start = src.lastIndexOf('<SettingRow', mark);
    const end = src.indexOf('/>', mark);
    return start === -1 || end === -1 ? '' : src.slice(start, end);
  };
  const callAfterGuard = (slice: string, guard: string, call: string): boolean => {
    const guardAt = slice.indexOf(guard);
    const callAt = slice.indexOf(call);
    return guardAt > -1 && callAt > guardAt && slice.slice(guardAt, callAt).includes('return');
  };
  check(
    '…Settings and onboarding re-apply consent after an answer change',
    settingsCode.includes('syncTelemetryConsent')
      && codeOnly(read('src/app/onboarding.tsx')).includes('syncTelemetryConsent'),
  );
  const resetAt = telemetryCode.indexOf('export async function resetTelemetryConsent');
  const resetBody = resetAt > -1 ? telemetryCode.slice(resetAt) : '';
  check(
    '⚠️ identity-change reset closes the client before re-reading consent (fail-closed)',
    resetBody.includes('await stopTelemetry()') && resetBody.includes('syncTelemetryConsent()'),
  );
  const signOutSlice = sliceBetween(settingsCode, 'const runSignOut = useCallback', '}, []);');
  const deleteSlice = sliceBetween(settingsCode, 'const runDelete = useCallback', '}, []);');
  const confirmSlice = sliceBetween(accountCode, 'export async function confirmAccountCode', 'export async function signOutAccount');
  check('⚠️ sign-out re-evaluates the telemetry gate', signOutSlice.includes('resetTelemetryConsent'));
  check('⚠️ delete-everything re-evaluates the telemetry gate', deleteSlice.includes('resetTelemetryConsent'));
  check('⚠️ sign-in (OTP confirm) re-evaluates the telemetry gate', confirmSlice.includes('resetTelemetryConsent'));
  check(
    '⚠️ sign-out re-evaluates the telemetry gate only on the success path',
    callAfterGuard(signOutSlice, 'if (!result.ok)', 'resetTelemetryConsent'),
  );
  check(
    '⚠️ delete-everything re-evaluates the telemetry gate only on the success path',
    callAfterGuard(deleteSlice, 'if (!result.ok)', 'resetTelemetryConsent'),
  );
  check(
    '⚠️ sign-in (OTP confirm) re-evaluates the telemetry gate only on the verified path',
    callAfterGuard(confirmSlice, 'if (error || !data?.user?.id)', 'resetTelemetryConsent'),
  );
  const settingRowSrc = sliceBetween(settingsSrc, 'function SettingRow(', 'function SectionHead(');
  check(
    '⚠️ a disabled SettingRow renders inert: no chevron, no press feedback, accessibilityState disabled',
    settingRowSrc.includes('const inert = onPress === undefined || disabled;')
      && settingRowSrc.includes('accessibilityState={{ disabled: true }}')
      && settingRowSrc.includes('{trailing ?? (inert ? null :'),
  );
  check('⚠️ the sign-out row is disabled while signing out', rowOf(settingsSrc, 'settings-signout').includes('disabled={signingOut}'));

  const applyAt = telemetryCode.indexOf('export function applyTelemetryConsent');
  const stopSlice = stopAt > -1 && applyAt > stopAt ? telemetryCode.slice(stopAt, applyAt) : '';
  check(
    '⚠️ the Sentry close await is bounded by a 2 s race (CLOSE_TIMEOUT_MS = 2000 · Promise.race in stopTelemetry)',
    /const CLOSE_TIMEOUT_MS = 2000;/.test(telemetryCode)
      && stopSlice.includes('Promise.race(')
      && stopSlice.includes('Sentry.close()'),
    `CLOSE_TIMEOUT_MS=${/const CLOSE_TIMEOUT_MS = (\d+);/.exec(telemetryCode)?.[1] ?? 'none'} race=${stopSlice.includes('Promise.race(')} close=${stopSlice.includes('Sentry.close()')}`,
  );
  const signOutDoneAt = signOutSlice.indexOf('await signOutAccount()');
  const failIfAt = signOutSlice.indexOf('if (!result.ok)');
  const resetCallAt = signOutSlice.indexOf('await resetTelemetryConsent()');
  const replaceAt = signOutSlice.indexOf('router.replace(ACCOUNT_ROUTE)');
  const signOutOrdered = signOutDoneAt > -1 && failIfAt > signOutDoneAt && resetCallAt > failIfAt && replaceAt > resetCallAt;
  const beforeFailCheck = signOutOrdered ? signOutSlice.slice(signOutDoneAt, failIfAt) : '';
  const failBranch = signOutOrdered ? signOutSlice.slice(failIfAt, resetCallAt) : '';
  const successBeforeNav = signOutOrdered ? signOutSlice.slice(resetCallAt, replaceAt) : '';
  const afterReplace = signOutOrdered ? signOutSlice.slice(replaceAt) : '';
  check(
    '⚠️ sign-out holds the busy state through the awaits and clears it only after router.replace',
    signOutOrdered
      && !beforeFailCheck.includes('setSigningOut(false)')
      && !successBeforeNav.includes('setSigningOut(false)')
      && afterReplace.includes('setSigningOut(false)'),
    `ordered=${signOutOrdered} beforeFailClears=${beforeFailCheck.includes('setSigningOut(false)')} successClears=${successBeforeNav.includes('setSigningOut(false)')} afterReplaceClears=${afterReplace.includes('setSigningOut(false)')}`,
  );
  check(
    '…and a failed sign-out still clears the busy state before showing its problem',
    failBranch.includes('setSigningOut(false)') && failBranch.includes('setSignOutProblem') && failBranch.includes('return'),
  );
  const signOutRowSlice = sliceBetween(settingsSrc, 'testID="settings-signout"', '/>');
  check(
    '⚠️ the sign-out row ignores presses while signing out (no second confirm sheet)',
    /if\s*\(\s*signingOut\s*\)\s*return/.test(signOutRowSlice),
    signOutRowSlice.length > 0 ? 'row slice found' : 'row slice empty',
  );

  check('consent gate: fresh analytics grant → allowed', telemetryAllowed({ answers: { analytics: true }, versions: { analytics: 'n5-2026-12' } }, 'n5-2026-12'));
  check('consent gate: analytics off → not allowed', telemetryAllowed({ answers: { analytics: false }, versions: { analytics: 'n5-2026-12' } }, 'n5-2026-12') === false);
  check('consent gate: absent analytics → not allowed', telemetryAllowed({ answers: {}, versions: {} }, 'n5-2026-12') === false);
  check('consent gate: stale notice version → not allowed', telemetryAllowed({ answers: { analytics: true }, versions: { analytics: 'n4-2026-12' } }, 'n5-2026-12') === false);

  const CAPTURE_ID = '7d0a6c2e-2f5a-4b8f-9a61-3c9d51b0e4a2';
  const dirty = {
    event_id: 'abc123',
    message: `Ancestor lookup failed for capture ${CAPTURE_ID} photo file:///data/capture.jpg`,
    user: { id: 'user-1', email: 'grandson@example.com' },
    request: { headers: { Authorization: 'Bearer abc.def.ghi' }, cookies: { a: 'b' } },
    extra: { ancestorName: 'Grandpa Tan', captureId: CAPTURE_ID, contact: 'grandson@example.com', photoUri: 'file:///data/capture.jpg', safe: 'ok' },
    tags: { ancestor_names: 'Grandpa Tan / Grandma Lim', capture_id: CAPTURE_ID, build: 'preview' },
    contexts: { app: { app_version: '1.0.0' } },
    breadcrumbs: [{ message: `opened ${CAPTURE_ID}`, data: { ancestorName: 'Grandma Lim', captureId: CAPTURE_ID, route: '/capture' } }],
    exception: {
      values: [{
        type: 'Error',
        value: `boom ${CAPTURE_ID} for grandpa@example.com`,
        stacktrace: { frames: [{ filename: 'src/app/capture.tsx', function: 'Capture', lineno: 10 }] },
      }],
    },
  };
  const cleaned = scrubCrashEvent(dirty) as Record<string, unknown>;
  const dumped = JSON.stringify(cleaned);
  check('⚠️ NEGATIVE: crash payload carries no ancestor name', !dumped.includes('Grandpa Tan') && !dumped.includes('Grandma Lim'));
  check('⚠️ NEGATIVE: crash payload carries no capture ID', !dumped.includes(CAPTURE_ID));
  check(
    '⚠️ NEGATIVE: crash payload carries no email / user / request / token / photo URI',
    !dumped.includes('grandson@example.com') && !dumped.includes('grandpa@example.com') && !dumped.includes('Bearer')
      && !dumped.includes('file://') && cleaned.user === undefined && cleaned.request === undefined,
  );
  check('positive control: stack frames survive scrubbing for symbolication',
    dumped.includes('src/app/capture.tsx') && dumped.includes('"lineno":10'));
  const crumb = scrubCrashBreadcrumb({ message: `open ${CAPTURE_ID}`, data: { ancestorName: 'Grandpa Tan', route: '/capture' } });
  const crumbDump = JSON.stringify(crumb);
  check('⚠️ NEGATIVE: breadcrumbs are scrubbed too',
    !crumbDump.includes(CAPTURE_ID) && !crumbDump.includes('Grandpa Tan') && crumbDump.includes('/capture'));
  const freeText = scrubCrashEvent({
    message: `Failed to render offering for Grandpa Tan capture ${CAPTURE_ID}`,
    breadcrumbs: [{ message: 'opened Grandma Lim profile' }],
  });
  const freeTextDump = JSON.stringify(freeText);
  check('⚠️ NEGATIVE: free-text messages redact ancestor-name forms',
    !freeTextDump.includes('Grandpa Tan') && !freeTextDump.includes('Grandma Lim') && !freeTextDump.includes(CAPTURE_ID));
  const txDirty = {
    type: 'transaction',
    transaction: 'capture.upload',
    spans: [{
      span_id: 'b1',
      trace_id: 't1',
      description: `PUT https://proj.supabase.co/storage/v1/object/captures/user-9/${CAPTURE_ID}.jpg`,
      data: {
        url: `https://proj.supabase.co/storage/v1/object/captures/${CAPTURE_ID}.jpg`,
        href: 'https://example.com/contact?token=abc',
        email: 'grandson@example.com',
        ancestorName: 'Grandpa Tan',
        route: '/capture',
      },
      tags: { ancestorName: 'Grandpa Tan' },
    }],
  };
  const txCleaned = scrubCrashEvent(txDirty) as Record<string, unknown>;
  const txDump = JSON.stringify(txCleaned);
  check('⚠️ NEGATIVE: transaction spans carry no capture ID / email / ancestor name',
    !txDump.includes(CAPTURE_ID) && !txDump.includes('grandson@example.com') && !txDump.includes('Grandpa Tan'));
  check('positive control: span timing and trace linkage survive scrubbing',
    txDump.includes('"span_id":"b1"') && txDump.includes('"trace_id":"t1"') && txDump.includes('/capture'));
  const legacyFields = scrubCrashEvent({
    logentry: {
      message: `crash ${CAPTURE_ID} Grandpa Tan`,
      formatted: `crash ${CAPTURE_ID} grandpa@example.com`,
      params: [CAPTURE_ID, 'Grandpa Tan', 'grandpa@example.com'],
    },
    fingerprint: [`message: ${CAPTURE_ID}`, 'Grandpa Tan'],
  });
  const legacyDump = JSON.stringify(legacyFields);
  check('⚠️ NEGATIVE: logentry (message/formatted/params) and fingerprint free-text fields are scrubbed',
    !legacyDump.includes(CAPTURE_ID) && !legacyDump.includes('Grandpa Tan') && !legacyDump.includes('grandpa@example.com'));

  const consentSrc = read('src/lib/consent.ts');
  check('NOTICE_VERSION bumped for the Sentry disclosure', consentSrc.includes("NOTICE_VERSION = 'n5-2026-12'"));
  check('the n5 version-setting migration exists', existsSync(join(ROOT, 'supabase/migrations/20261229250000_notice_version_n5.sql')));
  const privacy = read('public/privacy.html');
  check(
    '⚠️ privacy.html §4 names Sentry, de.sentry.io, the transfer and 30-day retention',
    privacy.includes('Sentry') && privacy.includes('de.sentry.io') && privacy.includes('30 days')
      && /transferred outside Singapore/.test(privacy) && /opt in to analytics/.test(privacy),
  );
  check('privacy.html declares crash/ANR diagnostics as opt-in only',
    /Crash and ANR diagnostics/.test(privacy) && /opt-in only/.test(privacy));
  check(
    '⚠️ privacy.html §4 names Google AdMob, the advertising identifier and the UMP consent check (EN + ZH)',
    privacy.includes('Google AdMob') && /advertising identifier/i.test(privacy)
      && /consent check \(UMP\)/.test(privacy) && privacy.includes('广告标识符') && privacy.includes('同意检查（UMP）'),
  );
  check(
    '⚠️ privacy.html no longer claims no ad SDK receives personal data (EN + ZH)',
    !/No ad SDKs receive personal data/i.test(privacy) && !privacy.includes('广告 SDK 不会接收个人资料'),
  );
  const i18nSrc = read('src/lib/i18n.ts');
  const enNotice = /'privacy\.firstRun':\s*\n?\s*"((?:[^"\\]|\\.)*)"/.exec(i18nSrc)?.[1] ?? '';
  const zhNotice = /'privacy\.firstRun':\s*\n?\s*'((?:[^'\\]|\\.)*)'/.exec(i18nSrc)?.[1] ?? '';
  check(
    '⚠️ both EN and ZH first-run notices name Sentry and 30 days',
    enNotice.includes('Sentry') && enNotice.includes('30 days') && zhNotice.includes('Sentry') && zhNotice.includes('30 天'),
  );
  const enMessages = MESSAGES.en as unknown as Record<string, string>;
  const zhMessages = MESSAGES.zh as unknown as Record<string, string>;
  const enAnalyticsRow = `${enMessages['settings.analytics'] ?? ''} ${enMessages['settings.analyticsSub'] ?? ''}`;
  const zhAnalyticsRow = `${zhMessages['settings.analytics'] ?? ''} ${zhMessages['settings.analyticsSub'] ?? ''}`;
  check(
    '⚠️ the Settings analytics row names crash reports AND Sentry (EN), negatives kept',
    /crash/i.test(enAnalyticsRow) && /sentry/i.test(enAnalyticsRow)
      && /photos/i.test(enAnalyticsRow) && /names/i.test(enAnalyticsRow) && /IDs/.test(enAnalyticsRow),
    enAnalyticsRow,
  );
  check(
    '⚠️ the Settings analytics row names 崩溃 AND Sentry (ZH), negatives kept',
    zhAnalyticsRow.includes('崩溃') && zhAnalyticsRow.includes('Sentry')
      && zhAnalyticsRow.includes('照片') && zhAnalyticsRow.includes('姓名'),
    zhAnalyticsRow,
  );
  check('⚠️ no DSN or auth token literal in the telemetry sources',
    !/@sentry\.io|sentry\.io\/[0-9]|sntrys_|SENTRY_AUTH_TOKEN/.test(clean + telemetry));
}

/**
 * §45 · SettingRow — 44 dp switch targets and text that survives system font scaling (N11).
 *
 * Holds the two rules a "tidy-up" of the Settings screen can silently break: the analytics switch
 * (and the sibling LocaleToggle) expose a `TOUCH_TARGET`-tall hit box around the unchanged 32 px
 * visible pill, and `SettingRow`'s text wraps instead of truncating — label capped at 2 lines, sub
 * uncapped, `allowFontScaling` never disabled.
 */
function settingRowChecks(): void {
  section('45 · SettingRow — 44 dp switch targets + font-scale-safe row text (N11 · SCRUM-298)');

  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const settingsSrc = stripComments(readFileSync(join(ROOT, 'src', 'app', 'settings.tsx'), 'utf8'));
  const localeSrc = stripComments(readFileSync(join(ROOT, 'src', 'components', 'locale-toggle.tsx'), 'utf8'));

  const sliceBetween = (src: string, from: string, to: string): string => {
    const a = src.indexOf(from);
    if (a < 0) return '';
    const b = src.indexOf(to, a + from.length);
    return b < 0 ? '' : src.slice(a, b);
  };
  const styleBlock = (src: string, name: string): string => {
    const at = src.indexOf(`${name}: {`);
    if (at < 0) return '';
    const end = src.indexOf('},', at);
    return end < 0 ? '' : src.slice(at, end + 2);
  };
  const elementAround = (src: string, marker: string, open: string, close: string): string => {
    const at = src.indexOf(marker);
    if (at < 0) return '';
    const a = src.lastIndexOf(open, at);
    const b = src.indexOf(close, at);
    return a < 0 || b < 0 ? '' : src.slice(a, b + close.length);
  };

  const settingRowSrc = sliceBetween(settingsSrc, 'function SettingRow(', 'function SectionHead(');
  const analyticsToggleSrc = elementAround(settingsSrc, 'testID="settings-analytics-toggle"', '<Pressable', '</Pressable>');
  const localeSegmentSrc = elementAround(localeSrc, 'testID={`locale-${option}`}', '<Pressable', '</Pressable>');

  const switchTarget = styleBlock(settingsSrc, 'switchTarget');
  const switchTrack = styleBlock(settingsSrc, 'switchTrack');
  const localeBox = styleBlock(localeSrc, 'box');
  const localeTrack = styleBlock(localeSrc, 'track');
  const localeSegTarget = styleBlock(localeSrc, 'segmentTarget');
  const localeSegment = styleBlock(localeSrc, 'segment');

  check(
    'guard: the slices are non-empty, or the assertions below prove nothing',
    settingsSrc.length > 500 && localeSrc.length > 500 && settingRowSrc.length > 200
      && analyticsToggleSrc.length > 200 && localeSegmentSrc.length > 200,
    `settings=${settingsSrc.length} locale=${localeSrc.length} row=${settingRowSrc.length} switch=${analyticsToggleSrc.length} segment=${localeSegmentSrc.length}`,
  );

  const clearsTouchFloor = (block: string): boolean =>
    /minWidth:\s*TOUCH_TARGET\b/.test(block) && /minHeight:\s*TOUCH_TARGET\b/.test(block);
  const hasUnboundedSubWrap = (slice: string): boolean => /<Text\s+style=\{styles\.rowSub\}>/.test(slice);
  const subHasLineCap = (slice: string): boolean =>
    /numberOfLines\s*=\s*\{[^}]*\}\s+style=\{styles\.rowSub\}/.test(slice);

  check(
    'guard: the touch-floor predicate FAILS on the 32 px switch it replaced',
    !clearsTouchFloor('switch: { minWidth: 64, minHeight: 32, borderRadius: 16 }'),
  );

  check(
    'the analytics switch hit box is TOUCH_TARGET (44 dp) on both axes',
    switchTarget.length > 0 && clearsTouchFloor(switchTarget),
    switchTarget || 'styles.switchTarget missing',
  );
  check(
    '…and the analytics Pressable wears it with the 32 px track as its visual child',
    analyticsToggleSrc.includes('styles.switchTarget')
      && analyticsToggleSrc.includes('<View style={[styles.switchTrack')
      && analyticsToggleSrc.includes('testID="settings-analytics-toggle"'),
  );
  check(
    "…and the visible track stays the board's 64×32 r16 pill",
    /minWidth:\s*64\b/.test(switchTrack) && /minHeight:\s*32\b/.test(switchTrack) && /borderRadius:\s*16\b/.test(switchTrack),
    switchTrack,
  );

  check(
    'LocaleToggle\'s box and both segment targets are TOUCH_TARGET tall',
    /height:\s*TOUCH_TARGET\b/.test(localeBox) && /height:\s*TOUCH_TARGET\b/.test(localeSegTarget),
    `${localeBox} | ${localeSegTarget}`,
  );
  check(
    '…and each segment Pressable wears the target style around its 28 px chip',
    localeSegmentSrc.includes('styles.segmentTarget')
      && localeSegmentSrc.includes('styles.segment')
      && localeSegment.includes('LOCALE_PILL.h - LOCALE_PILL.inset * 2'),
    localeSegment,
  );
  check(
    "…and the visible track keeps LOCALE_PILL's 118×32 r16 geometry",
    localeTrack.includes('height: LOCALE_PILL.h') && localeTrack.includes('borderRadius: LOCALE_PILL.radius'),
    localeTrack,
  );

  check(
    "guard: the sub line-cap predicate FIRES on the old numberOfLines={1} text",
    subHasLineCap('<Text numberOfLines={1} style={styles.rowSub}>')
      && !hasUnboundedSubWrap('<Text numberOfLines={1} style={styles.rowSub}>'),
  );

  check(
    "SettingRow's label wraps at 2 lines (numberOfLines={2})",
    /<Text numberOfLines=\{2\} style=\{\[styles\.rowLabel/.test(settingRowSrc),
  );
  check(
    "SettingRow's sub has NO line cap — it wraps to as many lines as ×1.5 needs",
    hasUnboundedSubWrap(settingRowSrc) && !subHasLineCap(settingRowSrc),
  );
  check(
    '…and neither Settings row text nor LocaleToggle disables system font scaling (N11)',
    !/allowFontScaling/.test(settingRowSrc) && !/allowFontScaling/.test(localeSrc),
  );
  check(
    '…and the row uses minHeight (not height), so it can grow with wrapped text',
    /row:\s*\{[^}]*minHeight:\s*SETTINGS_ROW\.h/.test(settingsSrc),
  );
}

/**
 * §48 · The delete-all receipt — storage_queued parsed, counts shown, user-dismissed (SCRUM-303).
 */
function deleteReceiptChecks(): void {
  section('48 · The delete-all receipt — storage_queued parsed, counts shown, user-dismissed (SCRUM-303)');

  const en = MESSAGES.en as unknown as Record<string, string>;
  const zh = MESSAGES.zh as unknown as Record<string, string>;
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
  const sliceBetween = (src: string, from: string, to: string): string => {
    const a = src.indexOf(from);
    if (a < 0) return '';
    const b = src.indexOf(to, a + from.length);
    return b < 0 ? '' : src.slice(a, b);
  };

  const counts = (verifiedZeroRows: boolean, rowsLeftBehind: number, storageQueued: number) =>
    ({ verifiedZeroRows, rowsLeftBehind, storageQueued });

  check('⚠️ a verified zero-row erase reads `deleted` with the rows line `zero`',
    receiptOutcome(counts(true, 0, 0)) === 'deleted' && receiptRowsState(counts(true, 0, 0)) === 'zero');

  check('⚠️ records left behind read `incomplete` with the rows line `left`',
    receiptOutcome(counts(false, 4, 2)) === 'incomplete' && receiptRowsState(counts(false, 4, 2)) === 'left');

  check('⚠️ a non-zero count is `incomplete` even when the verified flag says true',
    receiptOutcome(counts(true, 1, 0)) === 'incomplete' && receiptRowsState(counts(true, 1, 0)) === 'left');

  check('⚠️ a payload with no counts is `incomplete` + unknown — never "Account deleted"',
    receiptOutcome(counts(false, -1, -1)) === 'incomplete'
      && receiptRowsState(counts(false, -1, -1)) === 'unknown'
      && receiptPhotosState(counts(false, -1, -1)) === 'unknown');

  check('⚠️ rows_left_behind 0 WITHOUT the verified flag reads `unknown`, not `zero`',
    receiptRowsState(counts(false, 0, 0)) === 'unknown' && receiptOutcome(counts(false, 0, 0)) === 'incomplete');

  check('photos: a payload 0 is a count, 1 is the singular line, an absent count is `unknown`',
    receiptPhotosState(counts(true, 0, 0)) === 'count'
      && receiptPhotosState(counts(true, 0, 2)) === 'count'
      && receiptPhotosState(counts(true, 0, 1)) === 'one'
      && receiptPhotosState(counts(true, 0, -1)) === 'unknown');

  const accountApi = read('src/lib/account-api.ts');
  const parseAt = accountApi.lastIndexOf('storageQueued:');
  const parseBlock = parseAt >= 0 ? accountApi.slice(parseAt, parseAt + 280) : '';
  check('⚠️ deleteMyData() parses storage_queued, and an absent count reads -1 (never 0)',
    accountApi.includes('readonly storageQueued: number')
      && parseBlock.includes('row.storage_queued') && parseBlock.includes(': -1'),
    parseBlock ? 'parse block found' : 'no storageQueued parse block');

  const RECEIPT_KEYS = [
    'settings.receiptTitleDeleted', 'settings.receiptTitleIncomplete',
    'settings.receiptRowsZero', 'settings.receiptRowsLeft', 'settings.receiptRowsUnknown',
    'settings.receiptPhotos', 'settings.receiptPhotosOne', 'settings.receiptPhotosUnknown',
    'settings.receiptSupport', 'settings.receiptContinue',
  ];
  const missing = RECEIPT_KEYS.filter((k) => !keyInBothLocales(k));
  check(`every receipt string exists in BOTH locales (${RECEIPT_KEYS.length})`, missing.length === 0, missing.join(', '));

  check('the receipt carries the ruled wording: "Account deleted" · "No records remained" · "N photos scheduled for deletion"',
    en['settings.receiptTitleDeleted'] === 'Account deleted'
      && en['settings.receiptRowsZero'] === 'No records remained'
      && en['settings.receiptPhotos'] === '%{count} photos scheduled for deletion'
      && en['settings.receiptPhotosOne'] === '1 photo scheduled for deletion'
      && en['settings.receiptTitleIncomplete'] === 'Deletion incomplete'
      && en['settings.receiptRowsLeft'] === '%{count} records remain');

  check('⚠️ …and no receipt string uses the house jargon ("rows", "queued")',
    RECEIPT_KEYS.every((k) => !/\brows?\b|queued/i.test(en[k] ?? '')));

  check('⚠️ the photo-unknown line carries no number (an absent count cannot read as a count)',
    (en['settings.receiptPhotosUnknown'] ?? '').length > 0 && !/\d/.test(en['settings.receiptPhotosUnknown'] ?? '')
      && !/\d/.test(zh['settings.receiptPhotosUnknown'] ?? ''));

  check('⚠️ no receipt string promises a time (the drain runs at 03:50 UTC — "scheduled", never "within a day")',
    RECEIPT_KEYS.every((k) => !/\b(hour|hours|day|days|minute|minutes|within)\b/i.test(en[k] ?? '')));

  check('the Settings subtitle promises the receipt that is now shown (EN + 中文)',
    /receipt/i.test(en['settings.deleteAllSub'] ?? '') && /回执/.test(zh['settings.deleteAllSub'] ?? '')
      && !/issued/i.test(en['settings.deleteAllSub'] ?? ''));

  const privacy = read('public/privacy.html');
  check('⚠️ privacy.html §5 promises the same receipt (EN + 中文: records + photos scheduled for deletion)',
    privacy.includes('show a receipt') && privacy.includes('scheduled for deletion')
      && privacy.includes('回执') && privacy.includes('已安排删除'));

  const settingsSrc = stripComments(read('src/app/settings.tsx'));
  const deleteSlice = sliceBetween(settingsSrc, 'const runDelete = useCallback', '}, []);');
  check('⚠️ the receipt counts are captured BEFORE resetIdentity() and set AFTER it',
    deleteSlice.indexOf('const receiptCounts = result.data') >= 0
      && deleteSlice.indexOf('const receiptCounts = result.data') < deleteSlice.indexOf('await resetIdentity()')
      && deleteSlice.indexOf('setReceipt(receiptCounts)') > deleteSlice.indexOf('await resetIdentity()'));

  check('⚠️ runDelete no longer redirects straight to `/` — the receipt is a step the user dismisses',
    deleteSlice.length > 0 && !deleteSlice.includes('router.replace')
      && settingsSrc.includes('<DeleteReceiptView')
      && /onContinue=\{\(\) => router\.replace\('\/'\)\}/.test(settingsSrc));

  const receiptView = stripComments(read('src/components/delete-receipt.tsx'));
  check('⚠️ the receipt is announced (live region + alert role) and focus moves to its heading',
    receiptView.includes('accessibilityLiveRegion="polite"')
      && receiptView.includes('accessibilityRole="alert"')
      && receiptView.includes('AccessibilityInfo.setAccessibilityFocus')
      && receiptView.includes('accessibilityRole="header"'));

  check('⚠️ the receipt has no timer — a timed dismissal fails WCAG 2.2.1',
    receiptView.length > 500 && !/setTimeout|setInterval/.test(receiptView));

  check('⚠️ the receipt honours system font scaling and wraps (no line caps, no fixed height)',
    !receiptView.includes('allowFontScaling') && !receiptView.includes('numberOfLines')
      && !/[\s{,]height:/.test(receiptView));

  const migDir = join(ROOT, 'supabase/migrations');
  const drainSchedules = readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()
    .filter((f) => read(`supabase/migrations/${f}`).includes("'purge-storage-drain'"));
  const latestSchedule = drainSchedules.length > 0
    ? read(`supabase/migrations/${drainSchedules[drainSchedules.length - 1]}`)
    : '';
  check('⚠️ the drain is scheduled daily at 03:50 UTC — an enqueue is drained by the next run',
    drainSchedules.length > 0 && latestSchedule.includes("'50 3 * * *'"));

  const drainSrc = stripComments(read('supabase/functions/purge-storage/index.ts'));
  const queueRead = sliceBetween(drainSrc, ".from('storage_purge_queue')", 'if (error)');
  check('⚠️ the drain reads the whole queue oldest-first (no age filter), so any enqueue is picked up',
    queueRead.includes(".order('queued_at')") && queueRead.includes('.limit(')
      && !/\.lte?\(|\.gte?\(|\.lt\(|\.gt\(/.test(queueRead));
}

/**
 * §46 · Source-text harness — the comment/literal stripper every source-reading gate shares.
 */
function harnessChecks(): void {
  section('46 · Source-text harness — comment and literal stripping (SCRUM-298 · t_32708248)');
  const trailing = 'const real = 1;\n// resetTelemetryConsent()\nconst _noop = 0; // resetTelemetryConsent()\n';
  const stripped = stripComments(trailing);
  check('⚠️ guard: stripComments removes a full-line AND a trailing // comment on a code line',
    !stripped.includes('resetTelemetryConsent') && stripped.includes('const _noop = 0;'));
  const urlAndBlock = stripComments('const url = "https://josspaperar.app"; /* resetTelemetryConsent() */');
  check('⚠️ guard: stripComments keeps a https:// URL literal and drops a /* block */ comment',
    urlAndBlock.includes('https://josspaperar.app') && !urlAndBlock.includes('resetTelemetryConsent'));
  check('⚠️ guard: codeOnly blanks a quoted call text, so a string literal cannot satisfy a call gate',
    !codeOnly("const _s = 'https://x.app/await resetTelemetryConsent().catch(() => {})';").includes('resetTelemetryConsent')
      && codeOnly('await resetTelemetryConsent().catch(() => {});').includes('resetTelemetryConsent()'));
  const tplSrc = 'const s = `label ${flag ? recordConsent() : null} resetTelemetryConsent()`;';
  check('⚠️ guard: codeOnly keeps a template-literal expression as code and blanks its text',
    codeOnly(tplSrc).includes('recordConsent()') && !codeOnly(tplSrc).includes('resetTelemetryConsent()'));
  const orderRaw = 'if (x) { return; } // readIntroSeen()\nconst y = 1;';
  check('⚠️ guard: both views keep offsets, so indexOf ordering survives',
    stripComments(orderRaw).indexOf('const y = 1;') === orderRaw.indexOf('const y = 1;')
      && codeOnly(orderRaw).indexOf('const y = 1;') === orderRaw.indexOf('const y = 1;'));
}

function streakReminderChecks(): void {
  const now = 1_000_000_000_000;
  const expiry = now + 24 * 60 * 60 * 1000; // 24h out
  const r = scheduleReminders(expiry, now);
  check('⚠️ exactly three offsets (12/4/1)', r.length === 3);
  check('…12h first', r[0].offsetHours === 12);
  check('…4h second', r[1].offsetHours === 4);
  check('…1h third', r[2].offsetHours === 1);
  check('…never in the past: 12h dropped when only 4h left',
    scheduleReminders(now + 5 * 60 * 60 * 1000, now).length === 2); // 4h,1h
  check('…expired streak yields empty', scheduleReminders(now - 1000, now).length === 0);
  check('…invalid expiry yields empty', scheduleReminders(NaN, now).length === 0);
  check('…invalid now yields empty', scheduleReminders(expiry, NaN).length === 0);
  check('…1h dropped when only 30m left', scheduleReminders(now + 30 * 60 * 1000, now).length === 0);
  check('ids deterministic', reminderId(expiry, 12) === `streak-reminder:${expiry}:12h`);
  check('reminderIdsFor has exactly 3', reminderIdsFor(expiry).length === 3);
  check('reminderKeyFor 12 -> reminders.in12', reminderKeyFor(12) === 'reminders.in12');
  check('reminderKeyFor 4 -> reminders.in4', reminderKeyFor(4) === 'reminders.in4');
  check('reminderKeyFor 1 -> reminders.in1', reminderKeyFor(1) === 'reminders.in1');
  check('reminderKeyFor unknown -> null', reminderKeyFor(99) === null);
  check('remindersEnabled: denied OS => false', remindersEnabled(false, true) === false);
  check('remindersEnabled: granted+pref => true', remindersEnabled(true, true) === true);
  check('remindersEnabled: granted but pref off => false', remindersEnabled(true, false) === false);
  check('OFFSET_TO_KEY has exactly 3 keys', Object.keys(OFFSET_TO_KEY).length === 3);
  check('REMINDER_OFFSETS_HOURS is [12,4,1]', JSON.stringify(REMINDER_OFFSETS_HOURS) === '[12,4,1]');

  // ── wiring: the native module, the preference gate, and the callers ──
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const notifSrc = readFileSync(join(ROOT, 'src/lib/streak-notifications.ts'), 'utf8');
  const prefSrc = readFileSync(join(ROOT, 'src/lib/reminders-pref.ts'), 'utf8');
  const settingsSrc = readFileSync(join(ROOT, 'src/app/settings.tsx'), 'utf8');
  const rewardSrc = readFileSync(join(ROOT, 'src/app/reward.tsx'), 'utf8');
  const layoutSrc = readFileSync(join(ROOT, 'src/app/_layout.tsx'), 'utf8');

  check('the native scheduler calls expo-notifications scheduleNotificationAsync',
    notifSrc.includes("from 'expo-notifications'") && notifSrc.includes('scheduleNotificationAsync'));
  check('⚠️ scheduleStreakReminders is gated by the stored preference, not a hard-coded true',
    notifSrc.includes('readRemindersPref()')
      && notifSrc.includes('remindersEnabled(osGranted, prefEnabled)')
      && !notifSrc.includes('remindersEnabled(osGranted, true)'));
  check('reminder copy resolves through reminderKeyFor and t()',
    notifSrc.includes('reminderKeyFor(') && notifSrc.includes('t(copyKey as never)'));
  check('cancelAllStreakReminders cancels every streak-reminder: notification',
    notifSrc.includes('getAllScheduledNotificationsAsync') && notifSrc.includes('cancelScheduledNotificationAsync'));
  check('the preference module stores one AsyncStorage key',
    prefSrc.includes("REMINDERS_PREF_KEY = 'josspaperar.reminders.enabled'")
      && prefSrc.includes('AsyncStorage.setItem') && prefSrc.includes('AsyncStorage.getItem'));
  check('the settings toggle persists the preference on both branches',
    settingsSrc.includes('writeRemindersPref(false)') && settingsSrc.includes('writeRemindersPref(true)')
      && settingsSrc.includes('remindersEnabled(osGranted, prefEnabled)'));
  check('a successful burn cancels the reminders and reschedules from the server period_end',
    rewardSrc.includes('cancelAllStreakReminders()')
      && rewardSrc.includes('scheduleStreakReminders(home.data.streakPeriodEndMs'));
  check('the notification handler is installed at app boot',
    layoutSrc.includes('configureStreakNotifications()'));
}

async function main(): Promise<void> {
  streakReminderChecks();
  await storageChecks();
  await drainChecks();
  serviceChecks();
  section('17 · The designed confirm dialog — the boards\' geometry (SCRUM-123 · option A)');

  /*
   * ⚠️ MEASURED FROM THE BOARDS, SO IT IS ASSERTED HERE. `EN · 9b Buy offerings ·
   * confirm` was read shape by shape through the Penpot plugin; these checks hold those
   * numbers still, the same way §14 holds the Home pill's signed-off geometry.
   *
   * ⚠️ AND THE TWO BOARD-SOURCED COLOURS ARE CHECKED BY ARITHMETIC, NOT BY SNAPSHOT.
   * `dialog · title`'s `#2b2420` and `dialog · body`'s `#5a5048` are NOT tokens, so
   * `penpot-pairs.json` cannot cover them — it is a snapshot of what the sweep saw, and
   * the sweep has no entry for either. Computing the ratio here is the only coverage
   * they can have.
   */

  check('⚠️ the card is the boards\' fill and radius, not a guess',
    CONFIRM_SPEC.card.fill === '#f5f0e8' && CONFIRM_SPEC.card.radius === 16);

  check('⚠️ …and the boards\' paddings — 16 h · 24 top · 20 BOTTOM',
    CONFIRM_SPEC.card.padH === 16
      && CONFIRM_SPEC.card.padTop === 24
      && CONFIRM_SPEC.card.padBottom === 20);

  check('⚠️ …and the 20 px bottom padding is the SCRUM-104 fix — the cancel sits ON the card',
    CONFIRM_SPEC.card.padBottom >= 20 && CONFIRM_SPEC.gutter === 20);

  check('…the primary button is the board\'s 56 tall, r18, cinnabar',
    CONFIRM_SPEC.primary.height === 56
      && CONFIRM_SPEC.primary.radius === 18
      && CONFIRM_SPEC.primary.fill === '#c23b22');

  check('⚠️ …and the cancel keeps a 44 dp TOUCH target though its label is 20',
    CONFIRM_SPEC.cancel.touchHeight === 44 && CONFIRM_SPEC.cancel.labelSize === 13);

  check('the scrim is the board\'s colour at 50 % — the #88837d the record names',
    SCRIM.color === '#1a1512' && SCRIM.opacity === 0.5
      && scrimRgba() === 'rgba(26, 21, 18, 0.5)');

  check('⚠️ every text pair clears 4.5:1',
    CONFIRM_TEXT_PAIRS.every((pair) => contrastRatio(pair.fg, pair.bg) >= pair.min),
    CONFIRM_TEXT_PAIRS.map((p) => `${p.name}=${contrastRatio(p.fg, p.bg).toFixed(2)}`).join(' · '));

  /*
   * ⚠️ THE INVARIANT IS "AN OPAQUE SURFACE, NEVER THE SCRIM" — not "always the card".
   * The primary label sits on the cinnabar BUTTON, which is opaque and correct; the
   * failure `SCRUM-104` shipped was a label on the translucent SCRIM. Asserting the
   * card specifically would have been a check that fails on a correct design.
   */
  const CONFIRM_OPAQUE = [CONFIRM_SPEC.card.fill, CONFIRM_SPEC.primary.fill];
  check('⚠️ …and every pair sits on an OPAQUE surface — never the scrim (the SCRUM-104 defect)',
    CONFIRM_TEXT_PAIRS.every((pair) => CONFIRM_OPAQUE.includes(pair.bg)));

  /*
   * ⚠️ A CHECK THAT CANNOT FAIL IS NOT A CHECK. This reproduces the SCRUM-104 defect —
   * the cancel label composited onto the scrim — and asserts it WOULD go red. Without
   * it, the two assertions above could pass on a contrast function that always returned
   * a large number.
   */
  check('guard: …and that contrast check can FAIL (the SCRUM-104 defect, reproduced)',
    contrastRatio('#4a463f', '#88837d') < 4.5,
    `#4a463f on the scrim = ${contrastRatio('#4a463f', '#88837d').toFixed(2)}`);


  clanPillChecks();
  zhScriptChecks();
  screenCopyChecks();
  homeShrineScaleChecks();
  offeringsPlacementChecks();
  homePanelChecks();
  altarChecks();
  tabBarChecks();
  collectionChecks();
  featureFlagChecks();
  storeChecks();
  itemBurnChecks();
  pickerChecks();
  accountChecks();
  ancestorSheetChecks();
  tabletNameChecks();
  shrineGeometryChecks();
  localeChecks();
  settingRowChecks();
  deleteReceiptChecks();
  zhLiteralChecks();
  consentChecks();
  noticeVersionLockstepChecks();
  telemetryChecks();
  edgeFunctionChecks();
  edgeErrorSurfaceChecks();
  coupletInscriptionChecks();
  clanRefusalChecks();
  storageBucketConfigChecks();
  harnessChecks();

  check('guard: a 5-character key is NOT valid', !isValidIdempotencyKey('12345'));
  check('guard: junk is NOT a clan code', normaliseClanCode('not-a-code!!') === null);

  console.log(`\n${'─'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✓ all ${passed} client-library checks passed`);
    process.exit(0);
  }
  console.log(`✗ ${failed} of ${passed + failed} client-library checks FAILED:`);
  for (const f of failures) console.log(`    · ${f}`);
  process.exit(1);
}

await main();
