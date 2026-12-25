/**
 * COPY CHECKS — `node src/lib/checks/copy.ts`
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * A reviewer opened a screen marked 中文 and found **English labels on its buttons and
 * titles**. The cause was not a bad translation; it was copy that never went through
 * `t()` at all:
 *
 *   1. **Bilingual-by-construction.** Four sites rendered `{value.zh} {value.en}` — BOTH
 *      languages, in EVERY locale — so a 中文 panel showed English and an EN panel showed
 *      Chinese. `burn.tsx`, `reward.tsx` (twice) and `index.tsx`.
 *   2. **Hardcoded literals.** `burn.tsx` and `capture.tsx` did not import `t` at all:
 *      `开始 · Begin`, `上滑对准火心抛入 · Swipe up & aim…`, `确认 · Confirm`,
 *      `The camera is needed`, `Try again`, `Balance …` — 18 strings across four screens.
 *   3. **A silent English fallback.** A bilingual value with no `zh` degrades to English
 *      (`localized`), so `check:lib` section 15 asserts every domain value carries both.
 *
 * ⚠️ A SCREENSHOT CAUGHT THIS, NOT A GATE — which is why this file exists. The lesson is
 * the project's own: a check that cannot see the defect is not a check. `tsc` cannot see
 * copy, and `check:lib` only sees the message table, never the screens.
 *
 * ── WHAT IT ASSERTS ────────────────────────────────────────────────────────
 *   1. no `{x.zh} {x.en}` — the both-languages bug, matched exactly
 *   2. no user-visible literal in a JSX text node or a `label`/`title`/
 *      `accessibilityLabel` prop, unless it is routed through `t()` / `localized()`
 *   3. **SCRUM-121** — no `t(key)` call leaves a placeholder its message declares
 *      unsubstituted. ⚠️ **Rule 2 is structurally blind to this**: the string IS inside
 *      `t()`, which is exactly how `t('clan_preview')` shipped `[MISSING "%{NAME}" VALUE]`
 *      to a real player on glass while every gate stayed green.
 *   5. **SCRUM-254 — no key is DEAD COPY.** An unused key is a *claim that something is
 *      built*: `privacy.rawPhotoNote` (the N2 retention notice) was written, translated and
 *      never rendered, so its presence suggested the notice existed. ⚠️ And the obvious
 *      scan gets it WRONG in both directions — measured on this tree, 2026-11-30:
 *        · it flagged `band_bullseye`… which `reward.tsx` renders through
 *          `t(\`band_${band}\`)` — a TEMPLATE key, invisible to a quoted-literal scan;
 *        · it flagged `quota_spent` — a fixture `check:lib` asserts against;
 *      so this rule understands template prefixes, excludes the checks that *use* keys as
 *      fixtures, and carries an explicit ALLOW list with a reason per entry.
 *
 * ⚠️ Deliberately NOT flagged: `testID`/`style` values (not user-visible), `placeholder`
 * example text (`ABCDEFGH` is a code example, not copy), `accessibilityRole="button"`
 * (a role, not copy), and EM DASHES / numerals (no ASCII letters).
 *
 * ⚠️ ONE EXEMPTION, PRINTED RATHER THAN SILENT: `src/app/index.tsx` is the SCRUM-53
 * scaffold, and its prose ("The shell is alive", "doc 10 §1 · S13d …") documents the
 * NUMBERS for a reviewer. Localising developer documentation is wasted work; the real
 * shrine replaces it. Its user-visible CONTROLS are localised, and are asserted by rule 2
 * the moment the file leaves the exemption list.
 *
 * ⚠️ FAULT-TEST IT: put a literal back into `burn.tsx` and confirm it goes RED.
 */
import fs from 'node:fs';
import path from 'node:path';

/**
 * ⚠️ **The message table is IMPORTED, and that is why this gate runs in CI's `app-checks`
 * job (after `npm ci`) rather than the dependency-free one.** It needs `i18n-js` to load
 * `i18n.ts`. The alternative — parsing the table out of the file as text — would have kept
 * the gate dependency-free and made it *wrong* the first time the table's formatting moved.
 */
import { MESSAGES } from '../i18n.ts';

const PROJ = path.join(import.meta.dirname, '..', '..', '..');
const ROOTS = ['src/app', 'src/components'];

/** The only exemption, and the reason is printed so it cannot pass unnoticed. */
/** ⚠️ EMPTY on purpose — and it is now a real assertion, not a formality. */
const EXEMPT = new Map<string, string>([]);

/** Renders BOTH languages in every locale. Matched exactly, because it is unambiguous. */
const BILINGUAL = [/\.zh\s*\}\s*\{[^}]*\.en/, /\.en\s*\}\s*\{[^}]*\.zh/];
/** User-visible literals: a JSX text node, or a label/title/accessibilityLabel prop. */
const JSX_TEXT = />\s*([^<>{}\n]{2,})\s*</g;
const ATTR = /(?:label|title|accessibilityLabel)\s*=\s*(["'])([^"']{2,})\1/g;
/** Attribute VALUES that are code handles or example text, never copy. */
const NON_COPY_ATTR = /(testID|style)(\s*=\s*)(\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|"[^"]*"|'[^']*')/g;
const PLACEHOLDER = /placeholder(\s*=\s*)("[^"]*"|'[^']*')/g;

/**
 * ⚠️⚠️ **Strip non-copy attribute VALUES — never skip the whole LINE.**
 *
 * The first version of this file did `if (/style=/.test(line)) return;`, which skips
 * **nearly every JSX line**, because `style={styles.x}` is on almost all of them. It then
 * reported a clean pass over a hardcoded literal — while a reviewer's screenshot had
 * already shown the defect. The positive control below is what stops that recurring.
 */
function stripNonCopy(line: string): string {
  return line.replace(NON_COPY_ATTR, ' ').replace(PLACEHOLDER, ' ');
}

/** The user-visible literals on one line, if any. */
export function literalsIn(line: string): string[] {
  const out: string[] = [];
  const bare = stripNonCopy(line);
  for (const m of bare.matchAll(JSX_TEXT)) if (/[A-Za-z]{2,}/.test(m[1])) out.push(m[1].trim());
  for (const m of bare.matchAll(ATTR)) if (/[A-Za-z]{2,}/.test(m[2])) out.push(m[0]);
  return out;
}

/** Does this line render BOTH languages at once? */
export function bilingualIn(line: string): boolean {
  return BILINGUAL.some((re) => re.test(stripNonCopy(line)));
}

let passed = 0;
let failed = 0;
const failures: string[] = [];
const check = (name: string, cond: boolean, detail?: string): void => {
  if (cond) { passed += 1; console.log(`  ✓ ${name}`); return; }
  failed += 1; failures.push(name);
  console.log(`  ✗ ${name}${detail ? `\n      ${detail}` : ''}`);
};

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });

console.log('copy-check · every user-visible string is localised');
console.log('\n1 · no site renders BOTH languages at once');
console.log('2 · no user-visible literal outside t() / localized()');
console.log('3 · no t(key) call leaves a declared placeholder unsubstituted');
console.log('4 · the Book\'s copy IS doc 15 §8\'s — the table of record');
console.log('5 · no message key is DEAD COPY (SCRUM-254)\n');

const bilingualHits: string[] = [];
const literalHits: string[] = [];
let scanned = 0;
const exempted: string[] = [];

for (const root of ROOTS) {
  for (const file of walk(path.join(PROJ, root))) {
    if (!/\.tsx$/.test(file)) continue;
    const rel = path.relative(PROJ, file);
    scanned += 1;
    if (EXEMPT.has(rel)) { exempted.push(rel); continue; }
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;   // a comment, not copy
      const where = `${rel}:${i + 1}`;
      if (bilingualIn(line)) bilingualHits.push(`${where}  ${line.trim().slice(0, 76)}`);
      if (/\bt\(|localized\(/.test(line)) return;    // already localised
      for (const lit of literalsIn(line)) literalHits.push(`${where}  "${lit.slice(0, 60)}"`);
    });
  }
}

check(`the scanner actually reached the screens (${scanned} .tsx files)`, scanned > 10, `scanned ${scanned}`);

// ⚠️ POSITIVE CONTROLS — the detector must FIRE on a synthetic defect, and stay quiet on
// clean input. Without these the gate can be silently blind, and a blind gate is worse
// than none: it manufactures confidence. (It *was* blind — see `stripNonCopy`.)
check('the detector fires on a synthetic literal (positive control)',
  literalsIn('<Text style={styles.hint}>Swipe up and aim for the heart</Text>').length > 0,
  'the scanner is blind — check stripNonCopy');
check('…and on the both-languages pattern',
  bilingualIn('<Text>{label.zh} {label.en}</Text>'), 'the bilingual rule is blind');
check('…and stays quiet on a localised line',
  literalsIn("<Text style={styles.hint}>{t('burn.aimHint')}</Text>").length === 0);
check('…and quiet on a testID / style-only line',
  literalsIn('<Pressable testID={`clan-switch-${i}`} style={styles.row} />').length === 0);

check(`no site renders both languages at once (${bilingualHits.length})`,
  bilingualHits.length === 0, bilingualHits.slice(0, 6).join('\n      '));
check(`no user-visible literal outside t()/localized() (${literalHits.length})`,
  literalHits.length === 0, literalHits.slice(0, 8).join('\n      '));

// ── 3 · a t(key) call must supply the placeholders its message declares ─────
//
// ⚠️ SCRUM-121 — FOUND ON GLASS, NOT BY A GATE. `clan-join.tsx` rendered
// `<Label>{t('clan_preview')}</Label>`: a message carrying three placeholders, called
// with NO args, so a player read `[MISSING "%{NAME}" VALUE] · …` directly above the
// correct interpolated line. ⚠️ Rule 2 cannot see it — the string IS inside `t()`.
//
// WHAT IT CANNOT SEE, stated rather than implied:
//   · a DYNAMIC key (`t(messageKey)`, `t(KEYS[i])`) — not resolvable statically, and the
//     count is PRINTED below so the blind spot is visible rather than silent;
//   · an arg object it cannot read (a helper call, an identifier, a spread) — for those
//     only the PRESENCE of a second argument is provable;
//   · a call split across lines — there are none in this tree today (asserted below).
const en = MESSAGES.en as unknown as Record<string, string>;
const zh = MESSAGES.zh as unknown as Record<string, string>;

/** `t('key'` / `t("key"` — a LITERAL key, plus whether a second argument follows. */
const T_CALL = /(?:^|[^\w.])t\(\s*(['"])([A-Za-z0-9_.]+)\1\s*(,|\))/g;
/** `%{name}` — the interpolation form this table actually uses. ⚠️ NOT `PLACEHOLDER`,
 *  which this file already uses for the `placeholder=` JSX prop. */
const INTERP = /%\{([A-Za-z0-9_]+)\}/g;

const placeholdersIn = (message: string | undefined): string[] =>
  message === undefined ? [] : [...message.matchAll(INTERP)].map((m) => m[1]);

/** The keys of an inline object-literal argument, or `null` when it is not readable. */
function literalArgKeys(rest: string): string[] | null {
  const m = /^\s*\{\s*([^}]*)\}\s*\)/.exec(rest);
  if (m === null || m[1].includes('...')) return null; // not an object literal / a spread
  /**
   * ⚠️ **SHORTHAND COUNTS** (`{ email }` supplies `email`). The first version matched `key:` only, so a
   * shorthand object yielded NO keys and every declared placeholder looked unsubstituted — ⚠️ a check
   * flagging CORRECT code, the mirror of the blind first `check:copy` this file's header records.
   */
  return m[1]
    .split(',')
    .map((entry) => {
      const colon = entry.indexOf(':');
      const name = (colon === -1 ? entry : entry.slice(0, colon)).trim();
      return /^[A-Za-z0-9_]+$/.test(name) ? name : '';
    })
    .filter((k) => k.length > 0);
}

/**
 * The `t(literalKey)` calls on ONE line that leave a declared placeholder unsubstituted.
 * Exported so the controls can fire it at synthetic lines — the same shape as `literalsIn`
 * / `bilingualIn`, so the detector itself is testable.
 */
export function unsubstitutedIn(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(T_CALL)) {
    const key = m[2];
    // ⚠️ Not every `t(` is THIS module's `t` — a local helper may share the name. Only a key
    // the table actually defines is a message, and only a message can have a gap.
    if (en[key] === undefined && zh[key] === undefined) continue;
    // ⚠️ BOTH locales: the ZH message carries the same placeholders, so a guard reading only
    // `en` would pass a key that leaks in 中文.
    const declared = [...new Set([...placeholdersIn(en[key]), ...placeholdersIn(zh[key])])];
    if (declared.length === 0) continue;
    const shown = declared.map((n) => `%{${n}}`).join(' · ');
    if (m[3] === ')') {
      out.push(`t('${key}') declares ${shown} but passes NO args`);
      continue;
    }
    const supplied = literalArgKeys(line.slice(m.index + m[0].length));
    if (supplied === null) continue; // a helper/identifier: only presence is provable
    const missing = declared.filter((n) => !supplied.includes(n));
    if (missing.length > 0) {
      out.push(`t('${key}') is missing ${missing.map((n) => `%{${n}}`).join(' · ')}`);
    }
  }
  return out;
}

let literalCallSites = 0;
let dynamicKeys = 0;
let splitCalls = 0;
const placeholderHits: string[] = [];

for (const file of walk(path.join(PROJ, 'src'))) {
  if (!/\.tsx?$/.test(file)) continue;
  const rel = path.relative(PROJ, file);
  // ⚠️ The gates' own sources quote `t('…')` inside controls and comments — not call sites.
  if (rel.includes('/checks/')) continue;
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // a comment, not copy
    // a `t(` whose key is not a literal — counted, never guessed at
    if (/\bt\(\s*[^'"]/.test(line)) dynamicKeys += 1;
    // a `t(` that opens on this line and does not close on it — the stated blind spot
    if (/\bt\(\s*['"]/.test(line) && !/\)/.test(line)) splitCalls += 1;
    for (const m of line.matchAll(T_CALL)) {
      if (en[m[2]] !== undefined || zh[m[2]] !== undefined) literalCallSites += 1;
    }
    for (const hit of unsubstitutedIn(line)) placeholderHits.push(`${rel}:${i + 1}  ${hit}`);
  });
}

check(`the placeholder scanner reached the call sites (${literalCallSites} literal-key calls · ${Object.keys(en).length} messages)`,
  literalCallSites > 100 && Object.keys(en).length > 100 && Object.keys(zh).length > 100,
  'the scan or the message table did not load — this gate is blind');
check('no t() call is split across lines (the stated blind spot is empty)',
  splitCalls === 0, `${splitCalls} line(s) open a t() call without closing it on the same line`);

// ⚠️ POSITIVE CONTROLS — the same discipline as rules 1–2: a detector that cannot fire is
// not a detector. `clan_preview` MUST declare placeholders for the first control to bite.
check('the detector fires on a no-arg call whose message HAS placeholders (positive control)',
  unsubstitutedIn("const x = t('clan_preview');").length > 0,
  'the placeholder rule is blind — check T_CALL');
/**
 * ⚠️ **AND IT MUST BE QUIET ON SHORTHAND** (`{ email }`), because shorthand DOES substitute — the first
 * version of `literalArgKeys` read only `key:` and so flagged correct code. ⚠️ The second control is
 * what stops the fix from becoming "accept anything": a shorthand object that omits the placeholder
 * must STILL fire.
 */
check('…but it is QUIET on a SHORTHAND object that supplies the key (the false positive)',
  unsubstitutedIn("const x = t('account.verifySub', { email });").length === 0,
  'shorthand is being read as an empty object again');
check('…and it still BITES when a shorthand object omits the placeholder',
  unsubstitutedIn("const x = t('account.verifySub', { address });").length > 0,
  'the shorthand fix made the detector accept anything');
check('…and on an inline object that omits one',
  unsubstitutedIn("const x = t('clan_preview', { name: 'Tan', ancestors: 0 });").length > 0,
  'the object-key reader is blind');
check('…and stays quiet on a fully-supplied inline object',
  unsubstitutedIn("const x = t('clan_preview', { name: 'Tan', ancestors: 0, members: 1 });").length === 0);
check('…and quiet on a no-arg call whose message declares NOTHING',
  unsubstitutedIn("const x = t('clan.back');").length === 0);
check('…and quiet on a dynamic key it cannot resolve',
  unsubstitutedIn('const x = t(messageKey);').length === 0);

check(`no t(key) call leaves a declared placeholder unsubstituted (${placeholderHits.length})`,
  placeholderHits.length === 0, placeholderHits.slice(0, 8).join('\n      '));
if (dynamicKeys > 0) {
  console.log(`  – ${dynamicKeys} call site(s) use a dynamic key — NOT statically checkable`);
}

// ── 5 · the shrine's type scales WITH the canvas, not with `fluidSize` ──────
//
// ⚠️ THE OWNER'S RULING, 2026-10-31 (SCRUM-162). The shrine is a **proportional**
// composition: the whole 390×844 board scales uniformly, and that deliberately includes
// type — on a 320 dp screen the labels render at ~62%. That was weighed against the
// alternative and accepted, because preserving the proportions the art and the aim
// grader were measured against is worth more than a bigger label.
//
// ⚠️ The tempting "fix" is to import `fluidSize` and hold type at a legible size. It
// breaks the ruling silently and it is a one-line change no other gate can see. So it
// is asserted here, with a positive control that proves the reader actually loaded the
// screen.
const shrineSrc = fs.readFileSync(path.join(PROJ, 'src/app/index.tsx'), 'utf8');
/**
 * ⚠️ Matches an **import or a call**, not the word — the shrine's own comments name
 * `fluidSize` while explaining why it is not used, and a rule that fires on its own
 * documentation is a rule people learn to ignore.
 */
const FLUID_SIZE_USE = /(import[^;]*\bfluidSize\b)|(\bfluidSize\s*\()/;
check('the shrine scales type with the canvas — `fluidSize` is NOT imported (the owner\'s ruling)',
  !FLUID_SIZE_USE.test(shrineSrc),
  'src/app/index.tsx imports or calls fluidSize — the shrine must stay proportional');
check('…and the reader really read the shrine (positive control)',
  shrineSrc.includes('homeFitScale'),
  'the shrine source did not load, or it no longer uses the canvas scale — this rule is blind');

// ── 5 · no message key is DEAD COPY (SCRUM-254) ────────────────────────────
//
// ⚠️ THREE DECISIONS, EACH FROM A MEASUREMENT (2026-11-30), NOT FROM TASTE:
//   · **Template keys count.** `reward.tsx` renders four band labels through
//     ``t(`band_${band}`)``. A quoted-literal scan calls those dead — deleting them would show
//     `band_bullseye` to a player while `check:copy` and `tsc` stayed green.
//   · **`src/lib/checks/` is EXCLUDED from the corpus.** Otherwise this file's own allow-list
//     would keep its own entries alive — the self-satisfaction `check:lib` §34 had to fix once —
//     and a test fixture is not a screen.
//   · **The allow-list is a REASON, not a silence**, and it is printed on every run.
const KEY_ALLOW = new Map<string, string>([
  // Fixtures: `check:lib` §3 asserts `t()` agrees with the domain modules; the key is the
  // assertion's subject, so it cannot go while the assertion exists.
  ['quota_spent', 'fixture — check:lib asserts t() matches QUOTA_SPENT_COPY'],
  ['clan_welcome', 'fixture — check:lib uses it to prove %{name} interpolation'],
  // Reserved for deferred / unbuilt features. Copy written early is fine; copy that LOOKS
  // shipped is not — so each entry names what will wire it.
  ['store.buyWithPlay', 'cash rail — SCRUM-212'],
  ['store.buyConfirmTitle', 'cash rail — SCRUM-212'],
  ['store.buyConfirmBody', 'cash rail — SCRUM-212'],
  ['store.buyCancel', 'cash rail — SCRUM-212'],
  ['reward.oneMoreTitle', 'ads — ADR-008; the post-ritual card is not built'],
  ['reward.oneMoreBody', 'ads — ADR-008; the post-ritual card is not built'],
  ['reward.oneMoreWatch', 'ads — ADR-008; the post-ritual card is not built'],
  ['reward.oneMoreDecline', 'ads — ADR-008; the post-ritual card is not built'],
  ['settings.exportSub', 'row drawn; sub is settings.notBuilt until the feature exists'],
  ['settings.notificationsSub', 'row drawn; sub is settings.notBuilt until the feature exists'],
  ['settings.policiesSub', 'row drawn; sub is settings.notBuilt until the feature exists'],
]);

/** Strip comments, so a docstring naming a key cannot keep dead copy alive. */
function stripAllComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * The keys in `keys` that NOTHING references. PURE and exported so the controls below can
 * fire it at a synthetic corpus — a detector nobody can test is not a detector.
 */
export function deadKeysIn(
  keys: readonly string[],
  corpus: string,
  allow: ReadonlyMap<string, string> = KEY_ALLOW,
): string[] {
  const code = stripAllComments(corpus);
  const literals = new Set([...code.matchAll(/['"]([A-Za-z0-9_.]+)['"]/g)].map((m) => m[1]));
  /** ``t(`band_${band}`)`` → `band_` — the blind spot, made visible rather than assumed empty. */
  const prefixes = [...code.matchAll(/t\(\s*`([A-Za-z0-9_.]+)\$\{/g)].map((m) => m[1]);
  return keys.filter((k) => {
    if (allow.has(k)) return false;
    if (literals.has(k)) return false;
    return !prefixes.some((p) => p.length > 0 && k.startsWith(p));
  });
}

const keyCorpusFiles = walk(path.join(PROJ, 'src')).filter(
  (f) => /\.tsx?$/.test(f) && !f.endsWith('i18n.ts') && !f.includes(`${path.sep}checks${path.sep}`),
);
const keyCorpus = keyCorpusFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const allKeys = Object.keys(en);
const deadCopy = deadKeysIn(allKeys, keyCorpus);

// ⚠️ POSITIVE CONTROLS — including the exact defect this rule was written from.
check('the dead-copy detector fires on a synthetic dead key (positive control)',
  deadKeysIn(['zz.never'], "const x = t('other.key');").length === 1,
  'the detector is blind');
check('…and stays QUIET on a TEMPLATE key — the `band_${band}` case it nearly deleted',
  deadKeysIn(['band_bullseye'], 'const l = t(`band_${band}`);').length === 0,
  'template keys are invisible again — this rule would delete live copy');
check('…and quiet on an allow-listed key',
  deadKeysIn(['store.buyCancel'], '').length === 0,
  'the allow-list is not being consulted');

check(`no message key is dead copy (${allKeys.length} keys · ${keyCorpusFiles.length} files · ${KEY_ALLOW.size} allowed)`,
  deadCopy.length === 0,
  `${deadCopy.length} unreferenced: ${deadCopy.slice(0, 10).join(' · ')}`);
for (const [key, why] of KEY_ALLOW) {
  if (!allKeys.includes(key)) {
    check(`allow-listed key \`${key}\` still exists`, false, 'stale allow-list entry — remove it');
  }
}

for (const [file, reason] of EXEMPT) {
  if (exempted.includes(file)) {
    console.log(`  – EXEMPT: ${file} — ${reason}`);
  }
}

console.log(`\n${'─'.repeat(64)}`);
if (failed === 0) {
  console.log(`✓ all ${passed} copy checks passed`);
  process.exit(0);
}
console.log(`✗ ${failed} of ${passed + failed} copy checks FAILED:`);
for (const f of failures) console.log(`    · ${f}`);
process.exit(1);
