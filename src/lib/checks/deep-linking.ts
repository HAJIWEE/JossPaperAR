/**
 * check:deep-linking — SCRUM-289. Asserts the deferred deep-linking contract:
 *
 *   - `parseReferrerCode` extracts the invite code from a Play referrer string
 *   - malformed / expired / missing codes yield null (never a guess)
 *   - the invite code alphabet and length are preserved (no logging, no tracking)
 *
 * Dependency-free (Node 22 strips the types), for the dependency-free CI job.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CODE_ALPHABET, CODE_LENGTH, CODE_PATTERN, normaliseClanCode } from '../invites.ts';
import { parseReferrerCode } from '../parse-referrer.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
}

console.log('\ndeep-linking · deferred install referrer (SCRUM-289 · doc 23 §A.6)\n');

// ─── 1 · parseReferrerCode ──────────────────────────────────────────────────
section('1 · parseReferrerCode — the pure parser');

// Canonical shape we emit from _redirects
check('canonical: code=ABCDEFGH', parseReferrerCode('code=ABCDEFGH') === 'ABCDEFGH');
check('canonical: lower case is normalised up', parseReferrerCode('code=abcdefgh') === 'ABCDEFGH');
check('query string: utm_source=x&code=ABCDEFGH', parseReferrerCode('utm_source=x&code=ABCDEFGH') === 'ABCDEFGH');
check('query string: code=ABCDEFGH&foo=bar', parseReferrerCode('code=ABCDEFGH&foo=bar') === 'ABCDEFGH');
check('bare code (no prefix) is accepted', parseReferrerCode('ABCDEFGH') === 'ABCDEFGH');

// One layer of URL encoding (Play's decoding boundary)
check('encoded: code%3DABCDEFGH → code=ABCDEFGH', parseReferrerCode('code%3DABCDEFGH') === 'ABCDEFGH');
check('encoded: utm%3Dx%26code%3DABCDEFGH', parseReferrerCode('utm%3Dx%26code%3DABCDEFGH') === 'ABCDEFGH');

// Refusal — never guess
check('null input → null', parseReferrerCode(null as unknown as string) === null);
check('empty string → null', parseReferrerCode('') === null);
check('whitespace-only → null', parseReferrerCode('   ') === null);
check('no code param → null', parseReferrerCode('utm_source=google-play&utm_medium=organic') === null);
check('wrong length (7 chars) → null', parseReferrerCode('code=ABCDEFG') === null);
check('wrong length (9 chars) → null', parseReferrerCode('code=ABCDEFGHJ') === null);
check('ambiguous char (0/O/1/I/L) → null', parseReferrerCode('code=ABCDEFG0') === null);
check('junk → null', parseReferrerCode('not-a-code') === null);
check('non-string → null', parseReferrerCode(42 as unknown as string) === null);

// ─── 2 · privacy ───────────────────────────────────────────────────────────
section('2 · privacy — no logging, no tracking');

// The referrer carries ONLY the code — no timestamps, no user ids, no utm chain
const referralCode = 'ABCD2345';
const parsed = parseReferrerCode(`code=${referralCode}`);
check('the parsed code is exactly the invite code', parsed === referralCode);
check('the code matches the alphabet', CODE_PATTERN.test(parsed ?? ''));
check('the code is the right length', (parsed ?? '').length === CODE_LENGTH);

// Source check: no console.log / console.warn referencing the code
const src = readFileSync(join(ROOT, 'src/lib/install-referrer.ts'), 'utf8');
check('install-referrer.ts does NOT log the code', !/console\.(log|warn|error|info).*code/i.test(src));
check('install-referrer.ts does NOT import an analytics SDK', !/analytics|sentry|amplitude|mixpanel/i.test(src));

// ─── 3 · _redirects carries the referrer ────────────────────────────────────
section('3 · _redirects — the referrer is carried');

const redirects = readFileSync(join(ROOT, 'public/_redirects'), 'utf8');
check('_redirects has a /join/:code rule', redirects.includes('/join/:code'));
check('_redirects carries code%3D in the referrer', redirects.includes('code%3D'));
check('_redirects has a fallback /join/* rule', redirects.includes('/join/*'));

// ─── 4 · positive control — the parser must FAIL on a broken input ──────────
section('4 · positive control — the parser must refuse bad input');
check('a wrong-length code is refused (the gate can go RED)', parseReferrerCode('code=NOPE') === null);
check('a code with an ambiguous char is refused', parseReferrerCode('code=ABCDEFG0') === null);

console.log('\n────────────────────────────────────────────────────────────────');
if (failures.length > 0) {
  console.log(`✗ ${failures.length} of ${passed + failures.length} deep-linking checks FAILED:`);
  for (const failure of failures) console.log(`   ✗ ${failure}`);
  process.exit(1);
}
console.log(`✓ all ${passed} deep-linking checks passed`);