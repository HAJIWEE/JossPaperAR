/**
 * check:site — the PLAY CONSOLE website contract, asserted.
 *
 * Google's org verification needs a LIVE URL that names the org and carries
 * the two declared contact channels. Three files must agree with SCRUM-71:
 *
 *   public/index.html   → org name · email · phone · privacy link
 *   public/privacy.html → standalone policy URL + deletion contact
 *   public/_redirects   → must NOT touch `/` or `/.well-known/`
 *
 * ⚠️ WHAT THIS GATE DOES NOT PROVE: that the domain serves these files.
 * That is a real deploy + `curl -sI https://josspaperar.app/` (200, no
 * redirect). See public/.well-known/README.md.
 *
 * Dependency-free (Node 22 strips the types), same as check:links.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The SCRUM-71 values — the site must carry THESE, not lookalikes. */
const ORG_NAME = 'JOSSPAPERAR';
const EMAIL = 'superAdmin@josspaperar.app';
const PHONE_TEL = 'tel:+6597830688';

let passed = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8');
}

console.log('\nsite · the Play Console website contract (SCRUM-71 values)\n');

const index = read('public/index.html');
check('index.html names the org', index.includes(ORG_NAME));
check('index.html carries the contact email', index.includes(EMAIL));
check('index.html carries the contact phone', index.includes(PHONE_TEL));
check('⚠️ index.html tel href is asterisk-free (dialable)', !index.includes('tel:') || !/tel:[^"']*[*]/.test(index));
check('index.html links the privacy policy', index.includes('/privacy.html'));
check('index.html names the Play package', index.includes('app.josspaperar'));
/* ⚠️ The demo and the landing page are two halves of one journey: a Play
   reviewer lands on `/`, and the only way they reach the demo is this link.
   Publishing /demo without it leaves the demo reachable only by typing the
   URL — which is how this was missed the first time. Asserted BOTH ways. */
check('index.html links the demo', index.includes('href="/demo/"'));

/* ⚠️ SCRUM-119 — the donation surface (PayNow): the QR asset is FROZEN BY HASH, so a changed asset
   fails the check and forces re-verification of the image AND the UEN stated on the page.
   ⚠️ What is NOT asserted here: that the PNG encodes the UEN — this check is dependency-free and
   has no QR decoder. The verified pair: the page states the UEN, and the asset is byte-for-byte
   the decoded, CRC-checked file (SG.PAYNOW · proxy type 2 (UEN) · 53533816C · amount editable ·
   EMVCo CRC 4278). */
const QR_FILE = 'public/paynow-qr.png';
const QR_SHA256 = '2eec7dc517c5601b674bbcbcf6e6ba262768523c7ef8ab2ad9e642c55453ce91';
const QR_UEN = '53533816C';

check('index.html links the PayNow QR', index.includes('src="/paynow-qr.png"'));
check('index.html states the UEN the QR encodes', index.includes(QR_UEN));
check(
  'index.html names PayNow and scopes it to Singapore',
  /PayNow/.test(index) && /Singapore banking app/.test(index),
);
check('index.html gives the QR a descriptive alt text', /alt="PayNow QR code/.test(index));
/* ⚠️ The enlarged view must reuse the SAME frozen file. A second, "high-res" QR
   would be an asset the hash freeze does not cover — exactly the silent-swap
   hole the freeze exists to close. Asserted as a count, so adding a third QR
   file or pointing one elsewhere fails rather than passing quietly. */
check(
  'the enlarged QR reuses the same frozen asset (no second QR file)',
  (index.match(/src="\/paynow-qr\.png"/g) ?? []).length === 2,
);
check(
  'index.html can enlarge the QR (a native <dialog> carries it)',
  index.includes('<dialog') && index.includes('data-qr-open'),
);

const qrBytes = readFileSync(join(ROOT, QR_FILE));
check('the PayNow QR asset exists and is non-trivial', qrBytes.length > 1000, `${qrBytes.length} bytes`);
{
  const digest = createHash('sha256').update(qrBytes).digest('hex');
  check(
    'the PayNow QR is byte-for-byte the artefact that was VERIFIED (frozen)',
    digest === QR_SHA256,
    digest === QR_SHA256
      ? ''
      : `hash changed (${digest.slice(0, 16)}…) → re-decode the new QR, confirm its UEN, then update QR_SHA256 AND the UEN shown on the page`,
  );
}

const privacy = read('public/privacy.html');
check('privacy.html exists and is standalone', privacy.length > 1000);
check('privacy.html names the controller', privacy.includes(ORG_NAME));
check('privacy.html carries the deletion contact', privacy.includes(EMAIL));
check('privacy.html carries the contact phone', privacy.includes(PHONE_TEL));
check('⚠️ privacy.html tel href is asterisk-free (dialable)', !privacy.includes('tel:') || !/tel:[^"']*[*]/.test(privacy));
check('privacy.html states the photo window', privacy.includes('7 days'));
check('privacy.html states what Google keeps', privacy.includes('Held by Google'));
/* t_9d47a4a0 — the processor-retention line. The header (X-Fal-Store-IO: 0 in
   _shared/pathc.ts falRun) is proven via fal Platform API; this sentence is the
   user-facing half of the same claim. If the header is ever removed, THIS line
   becomes a false disclosure — so it is gated, not optional. Scope-accurate:
   payload storage only; CDN media follows fal's expiration (not the header). */
check('privacy.html states the fal retention posture', privacy.includes('disable its request-history storage'));

/* The IP-address disclosure sentence and its retention-table row: the client
   address the AI-abuse throttle keeps for 2 days (`ai_abuse_buckets`). */
check('privacy.html declares the IP address retention', privacy.includes('keep your IP address for 2 days'));
check(
  'privacy.html states the IP window in the retention table',
  /<tr><td>IP address<\/td><td>[^<]*2 days[^<]*<\/td><\/tr>/.test(privacy),
);

/* ⚠️ SCRUM-252 — THE POLICY DESCRIBED AN APP THAT NO LONGER EXISTS.
   It said "anonymous account" and "no-signup identity" while ADR-004 Amendment 1
   (2026-11-01) made an EMAIL **required** to create or join a clan, and
   `profiles.chosen_name` (2026-11-08) stores a self-chosen name. Neither was declared.
   That is not a wording problem: it is a PDPA notification failure AND a Play Data
   Safety mismatch — the form must match reality exactly.
   Asserted both ways, because the failure mode is a sentence DELETED in a tidy-up: the
   negative checks are what stop the old claim creeping back. */
check('privacy.html declares the account EMAIL', /account email/i.test(privacy));
check('privacy.html declares the chosen name', /chosen name/i.test(privacy));
check(
  '⚠️ privacy.html no longer claims an "anonymous account"',
  !/anonymous account/i.test(privacy),
);
check(
  '⚠️ privacy.html no longer claims a "no-signup" identity',
  !/no-signup/i.test(privacy),
);
check(
  'privacy.html names the AI processor AND the transfer outside Singapore (doc 13 D5)',
  privacy.includes('fal.ai') && /outside Singapore/i.test(privacy),
);
/* Training clause removal — asserts absence across privacy.html + EN/ZH first-run. */
check(
  '⚠️ privacy.html no longer claims the AI provider "does not train"',
  !/does not train/i.test(privacy),
);
check(
  '⚠️ EN privacy.firstRun no longer claims the AI provider "does not train"',
  !/does not train/i.test(read('src/lib/i18n.ts')),
);
const zh = read('src/lib/i18n.ts');
check(
  '⚠️ ZH privacy.firstRun no longer claims the AI provider "does not train" (不会用…训练 | 不作训练 | 未用于训练)',
  !/(?:不会用[^。,]{0,12}训练|不作训练|未用于训练|不进行训练)/.test(zh),
);
check(
  'positive control: EN privacy.firstRun still names fal.ai (the check cannot pass by deletion)',
  read('src/lib/i18n.ts').includes('fal.ai'),
);
check(
  'positive control: ZH privacy.firstRun still names fal.ai (the check cannot pass by deletion)',
  zh.includes('fal.ai'),
);

/* Ancestor-name limit stated in privacy.html §1 (EN, and ZH when present),
   compared against ANCESTOR_CAP read from src/lib/ancestor-sheet.ts. */
const ancestorCap = /export const ANCESTOR_CAP = (\d+);/.exec(read('src/lib/ancestor-sheet.ts'))?.[1] ?? '';
check(
  'privacy.html states the ancestor-name limit the app enforces (ANCESTOR_CAP)',
  ancestorCap !== '' && privacy.includes(`<strong>Ancestor names</strong> (optional, up to ${ancestorCap})`),
  `ANCESTOR_CAP=${ancestorCap || 'unparsed'}`,
);
check(
  '⚠️ privacy.html no longer states the altar display cap (4) as the ancestor-name limit',
  !/<strong>Ancestor names<\/strong>[^<]*up to 4\b/.test(privacy),
);
check(
  'privacy.html ZH ancestor-name line, when present, states the same limit',
  !privacy.includes('先人姓名') || new RegExp(`先人姓名.{0,40}最多\\s*${ancestorCap}\\s*位`).test(privacy),
);
check(
  '⚠️ privacy.html ZH ancestor-name line, when present, does not state 4',
  !/先人姓名.{0,40}最多\s*4\s*位/.test(privacy),
);

/* Google AdMob disclosure (SCRUM-142) — the ad SDK this release bundles. */
check(
  '⚠️ privacy.html §4 names Google AdMob, the advertising identifier, the ads opt-in and the UMP consent check (EN)',
  privacy.includes('Google AdMob') && /advertising identifier/i.test(privacy)
    && /only when you turn ads on/i.test(privacy) && /consent check \(UMP\)/.test(privacy)
    && /show a rewarded ad/i.test(privacy),
);
check(
  '⚠️ privacy.html names Google AdMob, 广告标识符, 开启广告 and UMP (ZH)',
  privacy.includes('Google AdMob') && privacy.includes('广告标识符')
    && privacy.includes('仅在你开启广告时') && privacy.includes('同意检查（UMP）')
    && privacy.includes('激励广告'),
);
check(
  '⚠️ privacy.html no longer claims no ad SDK receives personal data (EN + ZH)',
  !/No ad SDKs receive personal data/i.test(privacy) && !privacy.includes('广告 SDK 不会接收个人资料'),
);
check(
  '⚠️ privacy.html lists Google AdMob as an outside service and in the retention table',
  /<li>Rewarded ads \(Google AdMob, Google\)/.test(privacy)
    && /<tr><td>Advertising identifier \(only when ads are on\)<\/td>/.test(privacy)
    && privacy.includes('<tr><td>广告标识符（仅在开启广告时）</td>'),
);

/* §1 UMP statement: the at-every-app-start contact is stated unconditionally, outside the ads opt-in clause. */
const s1AdEn = /<li><strong>Advertising identifier<\/strong>[^\n]*/.exec(privacy)?.[0] ?? '';
const s1AdZh = /<li><strong>广告标识符<\/strong>[^\n]*/.exec(privacy)?.[0] ?? '';
const s1UmpUnconditional = (enBullet: string, zhBullet: string): boolean =>
  enBullet.includes('Separately, Google\'s consent check (UMP) is contacted at every app start with the app ID, device and IP address, whether or not ads are on.')
  && zhBullet.includes('另外，Google 的同意检查（UMP）会在每次应用启动时收到应用 ID、设备与 IP 地址，无论是否开启广告。');
check(
  '⚠️ privacy.html §1 advertising-identifier bullets were extracted, EN + ZH',
  s1AdEn.length > 80 && s1AdZh.length > 40,
  `en=${s1AdEn.length} zh=${s1AdZh.length}`,
);
check(
  '⚠️ privacy.html §1 states the UMP app-start contact unconditionally, outside the ads opt-in clause (EN + ZH)',
  s1UmpUnconditional(s1AdEn, s1AdZh),
);
check(
  '⚠️ guard: the conditional §1 UMP wording fails the same predicate',
  !s1UmpUnconditional(
    '<li><strong>Advertising identifier</strong> — only when you turn ads on: the advertising ID and device details are sent to Google\'s advertising service (Google AdMob, Google) to show a rewarded ad. Google\'s consent check (UMP) is contacted at every app start with the app ID, device and IP address. Never photos, ancestor names, or location.</li>',
    '<li><strong>广告标识符</strong>——仅在你开启广告时：广告 ID 与设备信息会发送给 Google 的广告服务（Google AdMob，Google），用于展示激励广告。Google 的同意检查（UMP）会在每次应用启动时收到应用 ID、设备与 IP 地址。绝不含照片、先人姓名或位置。</li>',
  ),
);

// ─── TERMS OF SERVICE (public/terms.html) ─────────────────────────────────────
const terms = read('public/terms.html');
check('terms.html exists and is non-trivial', terms.length > 1000);
check('terms.html has the correct title', terms.includes('<title>Terms of Service - Joss Paper AR</title>'));
check('terms.html links the privacy policy', terms.includes('href="/privacy.html"'));
check('terms.html carries the contact email', terms.includes(EMAIL));
check('terms.html carries the contact phone', terms.includes(PHONE_TEL));
check('⚠️ terms.html tel href is asterisk-free (dialable)', !terms.includes('tel:') || !/tel:[^"']*[*]/.test(terms));
check('terms.html has the language switch', terms.includes('aria-label="Language switch"'));
check('terms.html has the English section', terms.includes('lang="en" id="en"'));
check('terms.html has the Chinese section', terms.includes('lang="zh-Hans" id="zh"'));
check('terms.html applies the Noto Sans SC font stack', /section\[lang="zh-Hans"\]\s*\{[^}]*font-family:[^}]*Noto Sans SC/.test(terms));
check('index.html links terms.html', index.includes('href="/terms.html"'));
check('terms.html has exactly one h1', (terms.match(/<h1/g) ?? []).length === 1);
check('terms.html has Chinese curly quotes', terms.includes('&ldquo;') && terms.includes('&rdquo;'));
check('terms.html names the org', terms.includes(ORG_NAME));
check('terms.html states the UEN', terms.includes(QR_UEN));
check('terms.html states no claim of spiritual efficacy', /no claim of spiritual efficacy/i.test(terms));


/* ⚠️ SCRUM-259 — SECURITY HEADERS. `Referrer-Policy` is the one that matters here:
   a visitor can arrive from `/join/{CODE}`, and without it the browser sends that full
   URL — the invite code — as `Referer` to any external resource the page loads. */
const headers = read('public/_headers');
check('_headers sets X-Content-Type-Options: nosniff', headers.includes('X-Content-Type-Options: nosniff'));
check('_headers sets X-Frame-Options: DENY', headers.includes('X-Frame-Options: DENY'));
check(
  '⚠️ _headers sets Referrer-Policy: no-referrer (a /join/{CODE} Referer must not leak the code)',
  headers.includes('Referrer-Policy: no-referrer'),
);


const redirects = read('public/_redirects');
const lines = redirects.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));
check(
  'no redirect touches `/` or `/.well-known/` (Apple no-redirect rule)',
  lines.every((l) => {
    const src = l.split(/\s+/)[0] ?? '';
    return src.startsWith('/join');
  }),
  lines.filter((l) => !(l.split(/\s+/)[0] ?? '').startsWith('/join')).join('; '),
);

// ─── the DEMO (public/demo) ────────────────────────────────────────────────
// The published interactive prototype. Two contracts:
//
//  1. FRAMING — it must read as a public demo, not internal scaffolding, and
//     it must carry the CC BY-SA attribution the car photograph requires.
//     (CREDITS.md: "swap both files … before this mockup is shared or
//     published" — kept, so credit is mandatory, not optional.)
//  2. SURFACE POLICY — a decorative brand token may only be used as text where
//     the surface is DARK. The app-wide lint cannot express "on dark", and the
//     demo is deliberately NOT in its scan list, so the allowance is
//     enumerated HERE and asserted both ways: an unlisted usage fails, and a
//     listed-but-unused entry ALSO fails (so the list cannot rot into
//     permission for something that no longer exists).
//
// ⚠️ WHY NOT JUST SWAP THEM ALL TO -text: measured, not assumed. 11 of these
// sit on the camera/burn screens (#121418) and one on the tablet face
// (#7A2412). The -text counterparts (#77632F, #7B621F) are DARK BY DESIGN —
// verified against cream — so on a near-black surface they invert the defect
// instead of fixing it, and the aim sight, throw guide, swipe chevron and
// score pop would vanish into the fire.
const DEMO_DIR = 'public/demo';
const ON_DARK_DEMO_SELECTORS = [
  // the page chrome — the page surrounds the phone on #171412
  '.proto-head h1 .zh',
  '.style-chip',
  '.jump button:hover',
  '.jump button.is-current',
  // the tablet face is dark red (#7A2412 / #8F2A0E)
  '.tablet-txt',
  // the capture + burn screens (#121418)
  '.detect-chip',
  '.aim-sight .sight-line',
  '.aim-sight .sight-tick',
  '.aim-sight .sight-tick.is-heart',
  '.burn-ladder b',
  '.aim-live',
  '.throw-guide .guide-path',
  '.throw-guide .guide-tip',
  '.swipe-hint .chev',
  '.score-pop',
  '.aim-badge',
];

const DEMO_DECORATIVE = [
  '--cinnabar', '--cinnabar-soft', '--cinnabar-deep',
  '--gold', '--gold-bright', '--gold-deep',
  '--azurite', '--azurite-light', '--azurite-deep',
  '--malachite', '--malachite-deep', '--jade-facet',
  '--muted',
];
/* ⚠️ The leading boundary group is load-bearing — see the same fix in
   design-system/contrast-check.js. Without it `border-top-color:` is read as
   `color:` and every decorative BORDER reports as a text defect. */
const DEMO_COLOR_PROPS = /(?:^|[\s;{])(color|fill|stroke)\s*:\s*var\((--[a-z0-9-]+)\)/g;

const demo = read(`${DEMO_DIR}/index.html`);
const demoCss = read(`${DEMO_DIR}/styles.css`);

// 1 · framing
check('demo exists', demo.length > 10000 && demoCss.length > 10000);
check('demo no longer shows the internal fidelity test', !demo.includes('fidelity-test'));
check('demo does not describe itself as non-production scaffolding', !/exploratory, not production code/.test(demo));
check('demo links back to the site root', demo.includes('href="/"'));
check('demo links the privacy policy', demo.includes('/privacy.html'));
check('demo carries the contact email', demo.includes(EMAIL));
check('demo states it is a prototype', /not the released app/i.test(demo));
check(
  'demo carries the CC BY-SA attribution the photograph requires',
  /CC BY-SA/.test(demo) && /Wikimedia Commons/.test(demo),
);

// 2 · surface policy
const usedOnDark = new Set<string>();
const offenders: string[] = [];
{
  let selector = '';
  const cssLines = demoCss.split('\n');
  cssLines.forEach((line) => {
    const s = line.match(/^([^{]+)\{/);
    if (s) selector = s[1].trim();
    if (/^\s*--/.test(line)) return; // a token definition is not a usage
    for (const m of line.matchAll(DEMO_COLOR_PROPS)) {
      if (!DEMO_DECORATIVE.includes(m[2])) continue;
      if (ON_DARK_DEMO_SELECTORS.includes(selector)) usedOnDark.add(selector);
      else offenders.push(`${selector} → ${m[1]}:var(${m[2]})`);
    }
  });
}
check(
  'demo: no decorative token used as text on a CREAM surface',
  offenders.length === 0,
  offenders.slice(0, 4).join(' · '),
);
const stale = ON_DARK_DEMO_SELECTORS.filter((s) => !usedOnDark.has(s));
check(
  'demo: every on-dark allowance is still actually used (the list cannot rot)',
  stale.length === 0,
  stale.join(' · '),
);

console.log('\n────────────────────────────────────────────────────────────────');
if (failures.length > 0) {
  console.log(`✗ ${failures.length} of ${passed + failures.length} site checks FAILED:`);
  for (const f of failures) console.log(`   ✗ ${f}`);
  process.exit(1);
}
console.log(`✓ all ${passed} site checks passed`);
