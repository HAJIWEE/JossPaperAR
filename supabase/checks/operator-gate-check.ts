/**
 * OPERATOR-GATE CHECK — `node supabase/checks/operator-gate-check.ts`
 *
 * Drives the gate helpers and the response helpers under Node, then asserts the
 * two operator/scheduler Edge Functions are wired to them:
 *   1. acceptsSecretKey() accepts either configured secret key, refuses a
 *      prefix, a one-character change, an empty string and null.
 *   2. operatorJson()/operatorFail() emit no Access-Control-* headers; the
 *      client-facing json()/fail() still emit the CORS block.
 *   3. looksLikeVaultToken() accepts 16–256 printable non-space characters and
 *      refuses null, empty, short, long and whitespace-bearing values.
 *   4. createOperatorGateThrottle() throttles at the limit per address, keeps
 *      addresses independent, forgets after the window, does not throttle a null
 *      address, and stays bounded by OPERATOR_THROTTLE_MAX_ADDRESSES.
 *   5. weekly-roll and purge-storage call the throttle before the key compare,
 *      use operatorJson/operatorFail only, and never call preflight()/fail()/
 *      json().
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { acceptsSecretKey } from '../functions/_shared/env.ts';
import {
  json,
  fail,
  operatorJson,
  operatorFail,
} from '../functions/_shared/http.ts';
import {
  createOperatorGateThrottle,
  looksLikeVaultToken,
  OPERATOR_FAILURE_LIMIT,
  OPERATOR_FAILURE_WINDOW_MS,
  OPERATOR_THROTTLE_MAX_ADDRESSES,
} from '../functions/_shared/operator-gate.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

let checks = 0;
let failures = 0;

function expect(label: string, actual: unknown, expected: unknown): void {
  checks++;
  if (actual === expected) {
    console.log(`  ✓ ${label}`);
  } else {
    failures++;
    console.error(`  ✗ FAIL: ${label} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function expectTrue(label: string, condition: boolean): void {
  checks++;
  if (condition) {
    console.log(`  ✓ ${label}`);
  } else {
    failures++;
    console.error(`  ✗ FAIL: ${label}`);
  }
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
}

/* ─── 1 · acceptsSecretKey() — digest compare of both configured keys ─────── */
const SECRET_NEW = 'sb_secret_sentinel_value_000000000000000000000000';
const SECRET_LEGACY = 'eyJhbGciOiJIUzI1NiJ9.sentinel-legacy-service-role.signature';
const envMap: Record<string, string> = {
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET_NEW }),
  SUPABASE_SERVICE_ROLE_KEY: SECRET_LEGACY,
};
(globalThis as Record<string, unknown>).Deno = {
  env: { get: (name: string) => envMap[name] },
};

expectTrue('1a the new-style secret key is accepted', await acceptsSecretKey(SECRET_NEW));
expectTrue('1b the legacy service-role key is accepted', await acceptsSecretKey(SECRET_LEGACY));
expectTrue('1c a prefix of the new-style key is refused', (await acceptsSecretKey(SECRET_NEW.slice(0, 20))) === false);
expectTrue(
  '1d a one-character change to the new-style key is refused',
  (await acceptsSecretKey(SECRET_NEW.slice(0, -1) + 'X')) === false,
);
expectTrue('1e an empty string is refused', (await acceptsSecretKey('')) === false);
expectTrue('1f null is refused', (await acceptsSecretKey(null)) === false);

/* ─── 2 · CORS: operator answers carry none, client answers keep theirs ───── */
const clientOk = json({ ok: true });
const clientBad = fail('bad_request', 400);
const operatorOk = operatorJson({ ok: true });
const operatorBad = operatorFail('forbidden', 403);

expect('2a client json() keeps Access-Control-Allow-Origin', clientOk.headers.get('access-control-allow-origin'), '*');
expect('2b client fail() keeps Access-Control-Allow-Origin', clientBad.headers.get('access-control-allow-origin'), '*');
expect(
  '2c operatorJson() has no Access-Control-Allow-Origin',
  operatorOk.headers.get('access-control-allow-origin'),
  null,
);
expect(
  '2d operatorFail() has no Access-Control-Allow-Origin',
  operatorBad.headers.get('access-control-allow-origin'),
  null,
);
expect('2e operatorFail() still carries the stable code', (await operatorBad.json()).code, 'forbidden');
expect('2f operator responses keep the JSON content type', operatorOk.headers.get('content-type'), 'application/json');

/* ─── 3 · looksLikeVaultToken() ───────────────────────────────────────────── */
expectTrue('3a a 64-hex token is token-shaped', looksLikeVaultToken('a'.repeat(64)));
expectTrue('3b a 16-character printable value is token-shaped', looksLikeVaultToken('a'.repeat(16)));
expectTrue('3c a 64-hex token with a mixed alphabet is token-shaped', looksLikeVaultToken(`${'9f'.repeat(32)}`));
expectTrue('3d a 15-character value is refused', looksLikeVaultToken('a'.repeat(15)) === false);
expectTrue('3e a 257-character value is refused', looksLikeVaultToken('a'.repeat(257)) === false);
expectTrue('3f a value with a space is refused', looksLikeVaultToken(`${'a'.repeat(20)} ${'b'.repeat(20)}`) === false);
expectTrue('3g a value with a newline is refused', looksLikeVaultToken(`${'a'.repeat(20)}\n${'b'.repeat(20)}`) === false);
expectTrue('3h an empty string is refused', looksLikeVaultToken('') === false);
expectTrue('3i null is refused', looksLikeVaultToken(null) === false);

/* ─── 4 · createOperatorGateThrottle() ────────────────────────────────────── */
let clock = 1_000_000;
const throttle = createOperatorGateThrottle(3, 60_000, () => clock);

expectTrue('4a a fresh address is not throttled', throttle.isThrottled('203.0.113.7') === false);
throttle.noteFailure('203.0.113.7');
throttle.noteFailure('203.0.113.7');
expectTrue('4b two failures under a limit of three is not throttled', throttle.isThrottled('203.0.113.7') === false);
throttle.noteFailure('203.0.113.7');
expectTrue('4c the third failure throttles the address', throttle.isThrottled('203.0.113.7') === true);
expectTrue('4d another address is unaffected', throttle.isThrottled('203.0.113.8') === false);
clock += OPERATOR_FAILURE_WINDOW_MS + 1;
expectTrue('4e the address is released once the window has passed', throttle.isThrottled('203.0.113.7') === false);

const nullThrottle = createOperatorGateThrottle(3, 60_000, () => clock);
for (let i = 0; i < 5; i += 1) nullThrottle.noteFailure(null);
expectTrue('4f-1 a null address is never throttled', nullThrottle.isThrottled(null) === false);
expect('4f-2 null failures create no tracked bucket', nullThrottle.trackedAddresses(), 0);

const realAddressBudget = createOperatorGateThrottle(3, 60_000, () => clock);
realAddressBudget.noteFailure('203.0.113.9');
realAddressBudget.noteFailure('203.0.113.9');
for (let i = 0; i < 5; i += 1) realAddressBudget.noteFailure(null);
expectTrue(
  '4f-3 null failures do not consume a real address budget',
  realAddressBudget.isThrottled('203.0.113.9') === false,
);
realAddressBudget.noteFailure('203.0.113.9');
expectTrue(
  '4f-4 one more failure for the real address throttles it',
  realAddressBudget.isThrottled('203.0.113.9') === true,
);

const bounded = createOperatorGateThrottle(3, 60_000, () => clock);
for (let i = 0; i < OPERATOR_THROTTLE_MAX_ADDRESSES + 200; i += 1) {
  bounded.noteFailure(`10.0.${Math.floor(i / 250)}.${i % 250}`);
}
expectTrue(
  '4g tracked addresses stay within the bound',
  bounded.trackedAddresses() <= OPERATOR_THROTTLE_MAX_ADDRESSES,
);

expect('4h default limit is a positive integer', Number.isInteger(OPERATOR_FAILURE_LIMIT) && OPERATOR_FAILURE_LIMIT > 0, true);
expectTrue('4i default window exceeds one second', OPERATOR_FAILURE_WINDOW_MS > 1000);

/* ─── 5 · the two operator entries are wired to the gate helpers ──────────── */
const weeklyRoll = stripComments(readFileSync(join(ROOT, 'supabase/functions/weekly-roll/index.ts'), 'utf8'));
const purgeStorage = stripComments(readFileSync(join(ROOT, 'supabase/functions/purge-storage/index.ts'), 'utf8'));

for (const [name, src] of [['weekly-roll', weeklyRoll], ['purge-storage', purgeStorage]] as const) {
  expectTrue(`5a ${name} creates the gate throttle`, src.includes('createOperatorGateThrottle()'));
  expectTrue(`5b ${name} checks the throttle`, src.includes('gateThrottle.isThrottled('));
  expectTrue(`5c ${name} records failed attempts`, src.includes('gateThrottle.noteFailure('));
  expectTrue(`5d ${name} awaits acceptsSecretKey`, src.includes('await acceptsSecretKey('));
  expectTrue(
    `5e ${name} uses no client-facing response helper`,
    !/\bpreflight\(/.test(src) && !/(^|[^.\w])json\(/.test(src) && !/(^|[^.\w])fail\(/.test(src),
  );
  expectTrue(
    `5f ${name} answers only through operatorJson/operatorFail`,
    src.includes('operatorJson(') && src.includes('operatorFail('),
  );
  expectTrue(
    `5g ${name} runs the throttle check before the key compare`,
    src.indexOf('gateThrottle.isThrottled(') < src.indexOf('await acceptsSecretKey('),
  );
}

expectTrue(
  '5h purge-storage gates the Vault-token RPC on the token shape',
  purgeStorage.indexOf('looksLikeVaultToken(') >= 0
    && purgeStorage.indexOf('looksLikeVaultToken(') < purgeStorage.indexOf("rpc('purge_storage_token_ok'"),
);

console.log(`\n${'─'.repeat(64)}`);
if (failures === 0) {
  console.log(`✓ all ${checks} operator-gate checks passed`);
  process.exit(0);
}
console.log(`✗ ${failures} of ${checks} operator-gate checks FAILED`);
process.exit(1);
