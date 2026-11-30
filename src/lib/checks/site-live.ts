#!/usr/bin/env node
/**
 * check:site:live — THE DEPLOYED EDGE, asserted.  `node src/lib/checks/site-live.ts`  (SCRUM-259)
 *
 * ── WHY THIS EXISTS ────────────────────────────────────────────────────────────
 * `check:site` proves the FILES in `public/` say the right things. It cannot prove
 * the DOMAIN serves them, and for `_headers` that gap is the whole risk:
 *
 *   · `_headers` is a **Cloudflare Workers / Pages convention**, not HTML. A host
 *     that does not read the file serves every byte of the site perfectly and
 *     carries **none** of the headers — the failure is completely silent, because
 *     nothing in the repo, the build log or the page changes.
 *   · so the only evidence is a live response. This check is that evidence, on a
 *     schedule instead of on trust.
 *
 * ── ⚠️ WHY IT IS **NOT** IN `npm run check` ───────────────────────────────────
 * Same rule as `check:doctor` (needs the network) and `check:db` (needs docker):
 * `npm run check` must stay usable **offline**. And one reason specific to this
 * gate: it asserts the DEPLOYED edge, so on a PR that edits `public/_headers` it
 * is correctly RED until that PR is merged and deployed. A required-on-every-PR
 * gate would therefore block the very change that fixes the headers. Run it
 * before closing a deploy ticket, and after any deploy that touches `public/`.
 *
 * ── THE ORIGIN IS NOT RESTATED HERE ──────────────────────────────────────────
 * It is derived from `INVITE_HOST` — the one place the app builds a canonical
 * link from (`src/lib/invites.ts`, pinned by `check:lib`) — and `site.ts` names
 * the same domain in its SCRUM-71 values. The identity assertion below (`the
 * deployed page carries superAdmin@<HOST>`) is what stops the two drifting.
 *
 * ── WHAT IT ASSERTS ──────────────────────────────────────────────────────────
 *   1 · `/` answers 200 and is OUR page (not a parked host)
 *   2 · `/privacy.html` resolves to the live policy, 200 at the end of the chain
 *   3 · the three security headers, **exact values**, on both rendered pages —
 *       and the values the edge sends are the values `public/_headers` declares,
 *       so "committed" and "deployed" cannot disagree quietly
 *   4 · `/.well-known/apple-app-site-association` is served `application/json` —
 *       ⚠️ **the load-bearing one for "is the file parsed at all"**: that filename
 *       has NO extension, so a host that ignored `_headers` could not produce
 *       that type. One assertion therefore proves both halves of the file.
 *   5 · a missing path still 404s — the 200s above are real pages, not a wildcard
 *
 * ⚠️ FAULT-TEST IT: `node src/lib/checks/site-live.ts --origin=https://example.com`
 * must go RED on the headers (example.com serves no `_headers` rules at all).
 *
 * Dependency-free — `node:https` + `node:fs`, Node 22 strips the types.
 */

import { readFileSync } from 'node:fs';
import { get } from 'node:https';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { INVITE_HOST } from '../invites.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The SCRUM-71 values, read through the host so a domain move breaks ONE line. */
const CONTACT_EMAIL = `superAdmin@${INVITE_HOST}`;
const ORG_NAME = 'JOSSPAPERAR';

/**
 * The policy — asserted independently of `public/_headers`.
 * ⚠️ Two separate assertions on purpose: this one is what the headers are FOR,
 * while the file-agreement check below is what keeps the deployed edge honest
 * about what was committed. Either alone can pass while the other is wrong.
 */
const REQUIRED: ReadonlyArray<readonly [string, string]> = [
  ['x-content-type-options', 'nosniff'],
  ['x-frame-options', 'DENY'],
  // ⚠️ The one that matters: a visitor arriving from `/join/{CODE}` must not send
  // that URL — the invite code is a bearer secret — as `Referer` to anyone.
  ['referrer-policy', 'no-referrer'],
];

const HOP_LIMIT = 5;
const TIMEOUT_MS = 10_000;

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

/* ─── public/_headers, parsed as the host parses it ───────────────────────────
   Format: a path line at column 0, then indented `Name: value` lines, until the
   next column-0 line. ⚠️ `/*` is a PATH here — a wildcard for every request — not
   the start of a comment; the file's `#` comments are a separate syntax. Parsed
   rather than hard-coded so the live values are compared with what was committed. */
function parseHeadersFile(text: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  let current: string | null = null;
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (/^\s/.test(line)) {
      const match = line.trim().match(/^([A-Za-z0-9-]+):\s*(.*)$/);
      if (match?.[1] && current !== null) {
        rules.get(current)![match[1].toLowerCase()] = match[2]!.trim();
      }
      continue;
    }
    current = line.trim();
    rules.set(current, {});
  }
  return rules;
}

interface Hop {
  readonly url: string;
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: string;
}

/** One GET, no redirect following — the caller walks the chain so it can print it. */
function getOnce(url: string): Promise<Hop> {
  return new Promise<Hop>((resolve, reject) => {
    const req = get(url, { headers: { 'user-agent': 'josspaperar-check-site-live' } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        // The pages are ~6–9 KB; the cap is only so a stray binary cannot hang us.
        if (body.length < 64_000) body += chunk;
      });
      res.on('end', () => {
        const headers: Record<string, string> = {};
        for (const [key, value] of Object.entries(res.headers)) {
          if (value === undefined) continue;
          headers[key.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
        }
        resolve({ url, status: res.statusCode ?? 0, headers, body });
      });
      res.on('error', reject);
    });
    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error(`timed out after ${TIMEOUT_MS} ms`)));
    req.on('error', reject);
  });
}

/** Follow redirects by hand: the *chain* is evidence (`.html` → `/privacy` is a hop). */
async function chain(startUrl: string): Promise<Hop[]> {
  const hops: Hop[] = [];
  let url = startUrl;
  for (let i = 0; i < HOP_LIMIT; i += 1) {
    const hop = await getOnce(url);
    hops.push(hop);
    const location = hop.headers['location'];
    if (hop.status < 300 || hop.status >= 400 || !location) return hops;
    url = new URL(location, url).toString();
  }
  throw new Error(`more than ${HOP_LIMIT} redirects from ${startUrl}`);
}

/** A first-hop network failure is a SKIP (no network), never a silent pass. */
function isNetworkFailure(error: unknown): boolean {
  const code = (error as { code?: string }).code ?? '';
  return ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT'].includes(code);
}

function describe(hops: Hop[]): string {
  return hops.map((hop) => `${hop.status} ${hop.url}`).join(' → ');
}

/** The three policy headers on one response, plus agreement with the file. */
function assertHeaders(label: string, hop: Hop, committed: Record<string, string>): void {
  for (const [name, value] of REQUIRED) {
    const live = hop.headers[name];
    check(
      `${label}: ${name}: ${value}`,
      live === value,
      live === undefined ? 'ABSENT from the response' : `got "${live}"`,
    );
    check(
      `${label}: the deployed ${name} is the value public/_headers declares`,
      live === committed[name],
      `edge sent "${live ?? 'nothing'}", public/_headers declares "${committed[name] ?? 'nothing'}"`,
    );
  }
}



async function main(): Promise<void> {
  const override = process.argv
    .slice(2)
    .find((arg) => arg.startsWith('--origin='))
    ?.slice('--origin='.length);
  const origin = (override ?? `https://${INVITE_HOST}`).replace(/\/+$/, '');

  console.log('\nsite-live · the DEPLOYED edge, asserted (SCRUM-259)\n');
  console.log(`  origin: ${origin}${override ? '  (--origin override)' : '  (from INVITE_HOST)'}`);

  // ─── what the repo says it should be ──────────────────────────────────────
  const committed =
    parseHeadersFile(readFileSync(join(ROOT, 'public/_headers'), 'utf8')).get('/*') ?? {};
  check(
    'public/_headers declares a `/*` block (the one that covers both pages)',
    Object.keys(committed).length > 0,
    'no `/*` rule — a per-path rule would leave / and /privacy.html uncovered',
  );
  for (const [name, value] of REQUIRED) {
    check(
      `public/_headers declares ${name}: ${value}`,
      committed[name] === value,
      `declares "${committed[name] ?? 'nothing'}"`,
    );
  }

  let landing: Hop;
  let policy: Hop;
  try {
    // ─── 1 · the landing page ───────────────────────────────────────────────
    landing = (await chain(`${origin}/`)).at(-1)!;
    console.log(`  · GET ${origin}/ → ${describe([landing])}`);
    check('the landing page is served (200)', landing.status === 200, `got ${landing.status}`);
    check(
      'the landing page is OURS (it names the org) — the host is not a parked page',
      landing.body.includes(ORG_NAME),
      `${ORG_NAME} not found in the body`,
    );
    check(
      `the landing page carries the SCRUM-71 contact at this host (${CONTACT_EMAIL})`,
      landing.body.includes(CONTACT_EMAIL),
      'the deployed site and INVITE_HOST have drifted apart',
    );
    if (landing.status === 200) assertHeaders('/', landing, committed);

    // ─── 2 · the privacy policy ─────────────────────────────────────────────
    const policyHops = await chain(`${origin}/privacy.html`);
    policy = policyHops.at(-1)!;
    console.log(`  · GET ${origin}/privacy.html → ${describe(policyHops)}`);
    check(
      'the privacy policy resolves to a live page (200)',
      policy.status === 200,
      `got ${policy.status}`,
    );
    check(
      '⚠️ every hop of the policy chain carries the headers (a redirect must not leak Referer either)',
      policyHops.every((hop) => REQUIRED.every(([name, value]) => hop.headers[name] === value)),
      policyHops
        .filter((hop) => !REQUIRED.every(([name, value]) => hop.headers[name] === value))
        .map((hop) => `${hop.status} ${hop.url}`)
        .join(' · '),
    );
    if (policy.status === 200) assertHeaders('/privacy', policy, committed);
  } catch (error) {
    if (isNetworkFailure(error)) {
      console.log(`\n  · ${(error as Error).message}`);
      console.log(
        '\n· SKIPPED, not passed — no network to the edge. `npm run check` is the offline half.',
      );
      process.exit(0);
    }
    throw error;
  }

  // ─── 3 · the no-extension association file — proof `_headers` is PARSED ───
  const aasa = await chain(`${origin}/.well-known/apple-app-site-association`);
  const aasaFinal = aasa.at(-1)!;
  console.log(`  · GET ${origin}/.well-known/apple-app-site-association → ${describe(aasa)}`);
  check(
    '⚠️ the no-extension association file is served as application/json — ONLY public/_headers can do that',
    (aasaFinal.headers['content-type'] ?? '').startsWith('application/json'),
    `content-type is "${aasaFinal.headers['content-type'] ?? 'absent'}" → the host is not reading _headers`,
  );

  // ─── 4 · the 200s are real pages, not a wildcard ──────────────────────────
  const missing = (await chain(`${origin}/definitely-not-real-xyz123`)).at(-1)!;
  check(
    'a missing path still 404s (the 200s are real pages)',
    missing.status === 404,
    `got ${missing.status}`,
  );

  console.log(`\n${'─'.repeat(64)}`);
  if (failures.length === 0) {
    console.log(`✓ all ${passed} live-site checks passed — the edge serves the headers`);
    process.exit(0);
  }
  console.log(`✗ ${failures.length} of ${passed + failures.length} live-site checks FAILED:`);
  for (const failure of failures) console.log(`    · ${failure}`);
  console.log(
    '\n  ⚠️ For a missing header the finding is "the host does not honour public/_headers",\n'
      + '     NOT "the file is wrong" — check assets.directory in wrangler.jsonc, which\n'
      + '     Worker the domain points at, and then the deploy, in that order.',
  );
  process.exit(1);
}

main().catch((error: unknown) => {
  console.log(`\n✗ the live check could not complete: ${(error as Error).message}`);
  process.exit(1);
});
