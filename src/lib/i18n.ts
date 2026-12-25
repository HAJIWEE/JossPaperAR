/**
 * i18n — EN / 中文 (the two locales the design is signed off in, doc 15 §8).
 *
 * A deliberately TINY runtime: `i18n-js` plus the two flat message tables —
 * `./i18n/en.ts` and `./i18n/zh.ts` (SCRUM-261: split out of this file so the
 * locales sit side by side in review; in the old single table the two halves
 * sat ~585 lines apart, which is where a missed translation hides). The copy
 * itself is the locked product copy from the specs (doc 10 §4, doc 15 §8,
 * doc 13 §5) — where a string is already owned by another module, the locale
 * files IMPORT it rather than restating it, so the two cannot drift.
 *
 * PURE ON PURPOSE: `i18n-js` is plain JavaScript, so this module and the two
 * tables load under plain Node and `src/lib/checks/run.ts` can assert the EN
 * and 中文 tables have exactly the same keys (a missing translation is a bug,
 * not a fallback).
 *
 * ⚠️ `expo-localization` is NOT imported here. The device tag list is passed in
 * — that keeps the module Node-loadable and keeps the native dependency in the
 * device-only layer.
 */

import { I18n } from 'i18n-js';
import { EN_MESSAGES } from './i18n/en.ts';
import { ZH_MESSAGES } from './i18n/zh.ts';

export const LOCALES = ['en', 'zh'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/**
 * The message table — ASSEMBLED from the two locale files (SCRUM-261). Flat
 * keys on purpose: one lookup, no nesting rules, and a parity check that is a
 * set comparison.
 *
 * ⚠️ Edit the LOCALE FILE for the copy you are changing — and expect to touch
 * BOTH: a key added to one and forgotten in the other renders as the raw key
 * on a Chinese screen. The parity check in src/lib/checks/run.ts fails on the
 * set difference; the panel-key scan counts occurrences across both files.
 */
export const MESSAGES = {
  en: EN_MESSAGES,
  zh: ZH_MESSAGES,
} as const;


/**
 * ⚠️ THE KEY SEPARATOR — AND WHY `.` IS A BUG HERE.
 *
 * `i18n-js` reads `.` as a SCOPE separator, so `t('ritual.cannotPrepare')` was
 * looked up as the nested path `messages.en.ritual.cannotPrepare`, which does not
 * exist. Every DOTTED key in the table above was therefore unreachable, while
 * every underscore key (`ritual_preparing`, `clan_welcome`) worked — which is
 * exactly the pattern that made it so easy to miss.
 *
 * Found on glass 2026-10-06 (SCRUM-53 / SCRUM-64): the slice's failure screen
 * rendered `[missing "en.ritual.cannotPrepare" translation]` instead of the copy
 * we signed off, so a player hitting a recoverable error was shown nothing
 * readable. It survived the whole gate suite because `check:lib` compared key
 * SETS between the locales — and the one key it happened to interpolate is an
 * underscore one.
 *
 * THE TABLE IS FLAT ON PURPOSE ("one lookup, no nesting rules" — see MESSAGES
 * above), and a dotted key is a flat key that merely LOOKS nested. So the fix is
 * a separator that cannot occur inside a key: scope splitting is disabled
 * entirely, and every key is looked up whole, dots and all.
 *
 * ⚠️ Do not "tidy this away". Deleting it silently re-breaks every dotted key;
 * `check:lib` now asserts that every message RESOLVES, which is the check that
 * was missing the first time.
 */
const FLAT_KEY_SEPARATOR = '\u0000';

const i18n = new I18n(MESSAGES as unknown as Record<string, Record<string, string>>, {
  defaultSeparator: FLAT_KEY_SEPARATOR,
});
i18n.defaultLocale = DEFAULT_LOCALE;
i18n.enableFallback = true;
i18n.locale = DEFAULT_LOCALE;

/** Set the active locale. Both locales are complete, so there is no fallback UI. */
export function setLocale(locale: Locale): void {
  i18n.locale = locale;
}

export function activeLocale(): Locale {
  const current = i18n.locale;
  return (LOCALES as readonly string[]).includes(current) ? (current as Locale) : DEFAULT_LOCALE;
}

/**
 * Pick the ACTIVE locale's field from a bilingual value — the `{ en, zh }` shape used by
 * `domain/aim.ts`, `domain/catalogue.ts` and `domain/throw.ts`.
 *
 * ⚠️ **This exists because screens used to render `{value.zh} {value.en}`** — BOTH
 * languages, in EVERY locale — which is exactly how a panel marked `zh` still showed an
 * English label (and an EN panel showed Chinese). It is now the only supported way to
 * read such a field, and `check:lib` section 16 fails on user-visible copy that does not
 * go through `t()` or this.
 *
 * ⚠️ It reads the locale at CALL time, so a screen re-renders correctly after
 * `setLocale`. Call it inside the render, never once at module scope.
 */
export function localized(value: { readonly en: string; readonly zh?: string }): string {
  if (activeLocale() !== 'zh') return value.en;
  /**
   * ⚠️ A MISSING translation must not silently pass. `check:lib` section 15 asserts that
   * every bilingual value in the domain (`AIM_BANDS`, `OFFERINGS`) carries BOTH fields, so
   * this fallback is unreachable in practice — it exists only so a gap degrades to
   * readable English rather than to a blank label.
   */
  return value.zh ?? value.en;
}

/** Translate. Interpolation uses i18n-js's `%{name}` placeholders. */
export function t(key: string, options?: Record<string, unknown>): string {
  return i18n.t(key, options);
}

/**
 * Pick a supported locale from the device's language tags (as returned by
 * `expo-localization`'s `getLocales()`), e.g. ['zh-Hans-SG','en-SG'] → 'zh'.
 * Anything unrecognised falls back to English — the app is never untranslated.
 */
export function detectLocale(languageTags: readonly string[]): Locale {
  for (const tag of languageTags) {
    const lower = tag.toLowerCase();
    if (lower.startsWith('zh')) return 'zh';
    if (lower.startsWith('en')) return 'en';
  }
  return DEFAULT_LOCALE;
}

/** The keys a locale defines — used by the parity check, and by nothing else. */
export function messageKeys(locale: Locale): string[] {
  return Object.keys(MESSAGES[locale]);
}
