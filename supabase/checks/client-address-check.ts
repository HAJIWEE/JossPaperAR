/**
 * CLIENT-ADDRESS + TRIPWIRE WIRING CHECK — `node supabase/checks/client-address-check.ts`
 *
 * SCRUM-270 AC4: the tripwire throttle's bucket key must come from the
 * PLATFORM's view of the client address, never from a header the client can
 * rotate. Zero dependencies, Node 22 type-stripping, no test framework (the
 * project's habit, doc 18 §7.1) — same shape as pathc-check.ts.
 *
 * ── WHAT IT ASSERTS ────────────────────────────────────────────────────────
 *   1. `cf-connecting-ip` IS the key (trimmed) — the header Cloudflare sets
 *      from the real TCP connection, replacing whatever the client sent.
 *   2. A forged `x-forwarded-for` ALONGSIDE it is ignored (Cloudflare appends
 *      to XFF — its first entry is whatever the client typed).
 *   3. A forged `x-forwarded-for` ALONE yields null — the tripwire is skipped
 *      (documented fail-open; the stop-rule still caps the day), never keyed on
 *      the forged value. THIS is the AC4 clause: rotating XFF cannot hand an
 *      attacker a fresh bucket per account.
 *   4. `x-real-ip` alone yields null — not a platform-guaranteed header here.
 *   5. A blank `cf-connecting-ip` yields null.
 *   6. The orchestrator SOURCE feeds `platformClientAddress(request)` into the
 *      gate as `p_client_address`, and no code path reads `x-forwarded-for`
 *      (comments may mention it; `headers.get('x-forwarded-for'` may not exist).
 *   7. The shared http module never reads `x-forwarded-for` either.
 *
 * ⚠️ FAULT-TEST IT: change platformClientAddress to read x-forwarded-for first
 * and confirm checks 2–3 go RED. A gate that cannot fail is not a check.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { platformClientAddress } from '../functions/_shared/http.ts';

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

// 1 — the platform header IS the key.
expect(
  'cf-connecting-ip is the bucket key (trimmed)',
  platformClientAddress(
    new Request('https://example.supabase.co/functions/v1/cartoonize-orchestrator', {
      headers: { 'cf-connecting-ip': ' 203.0.113.6 ' },
    }),
  ),
  '203.0.113.6',
);

// 2 — a forged XFF alongside the platform header is ignored.
expect(
  'a forged x-forwarded-for alongside cf-connecting-ip is ignored',
  platformClientAddress(
    new Request('https://example.supabase.co/', {
      headers: {
        'cf-connecting-ip': '203.0.113.6',
        'x-forwarded-for': '8.8.8.8, 1.1.1.1',
      },
    }),
  ),
  '203.0.113.6',
);

// 3 — AC4's core: a forged XFF ALONE must never become the key. Rotating it
// per account must not hand the attacker a fresh bucket.
expect(
  'a forged x-forwarded-for alone yields null — never the forged value (AC4)',
  platformClientAddress(
    new Request('https://example.supabase.co/', {
      headers: { 'x-forwarded-for': '8.8.8.8, 1.1.1.1' },
    }),
  ),
  null,
);

// 4 — x-real-ip alone is not trusted either.
expect(
  'x-real-ip alone yields null (not platform-guaranteed on this path)',
  platformClientAddress(
    new Request('https://example.supabase.co/', { headers: { 'x-real-ip': '8.8.8.8' } }),
  ),
  null,
);

// 5 — a blank platform header is "unknown", not a bucket.
expect(
  'a blank cf-connecting-ip yields null',
  platformClientAddress(
    new Request('https://example.supabase.co/', { headers: { 'cf-connecting-ip': '   ' } }),
  ),
  null,
);

// 6 — the orchestrator wiring: the address reaches the gate, and no code path
// reads the forgeable header. ⚠️ Comments may MENTION x-forwarded-for (this
// file's own sibling comments do); what must not exist is a headers.get call.
const orchestrator = readFileSync(
  join(ROOT, 'supabase/functions/cartoonize-orchestrator/index.ts'),
  'utf8',
);
expectTrue(
  'the orchestrator passes platformClientAddress(request) to the gate as p_client_address',
  orchestrator.includes('platformClientAddress(request)') && orchestrator.includes('p_client_address:'),
);
expectTrue(
  'the orchestrator has no headers.get("x-forwarded-for") code path',
  !/headers\.get\(\s*['"]x-forwarded-for/i.test(orchestrator),
);

// 7 — the shared module never reads the forgeable header either.
const httpShared = readFileSync(join(ROOT, 'supabase/functions/_shared/http.ts'), 'utf8');
expectTrue(
  '_shared/http.ts has no headers.get("x-forwarded-for") code path',
  !/headers\.get\(\s*['"]x-forwarded-for/i.test(httpShared),
);

console.log(
  failures === 0
    ? `✓ client-address: all ${checks} checks passed`
    : `✗ client-address: ${failures} of ${checks} FAILED`,
);
process.exit(failures === 0 ? 0 : 1);
