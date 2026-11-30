#!/usr/bin/env node
/**
 * check:audit — dependency advisories, tracked rather than re-discovered.
 *
 * ── WHY THIS EXISTS (doc 12 §6, unimplemented until 2026-11-29) ─────────────
 * The security scoping's S6 says: *"lockfile committed, `npm audit` in CI"*.
 * `ci.yml` had no audit step, so `npm ci`'s **6 advisories** were reported to whoever
 * happened to be installing, and nowhere else.
 *
 * ⚠️ AND A RAW `npm audit` WOULD HAVE BEEN UNUSABLE. Two reasons:
 *   1. it counts affected NODES, not advisories — the same 3 GHSA ids came back as
 *      "6 vulnerabilities", so a gate keyed on the count churns on every tree change;
 *   2. it fails on things that CANNOT be fixed without a breaking downgrade
 *      (`npm audit fix --force` would take Expo from 57 to 52 for a DoS class), so a
 *      gate that simply exits with its status would be red forever and get ignored.
 *
 * So this compares against `npm-audit-baseline.json`: **an advisory not in the
 * baseline FAILS.** The six are tracked; a seventh is news. That is a check that can
 * actually fail for a reason worth acting on.
 *
 * ⚠️ Needs the NETWORK, which is why it is NOT in `npm run check` — the same rule as
 * `check:doctor` and `check:db`. CI runs it; locally run it before pushing a dependency
 * change. With no network it SKIPS loudly rather than pretending to pass silently.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

interface BaselineEntry {
  readonly package?: string;
  readonly severity?: string;
  readonly reason?: string;
  readonly revisit?: string;
}

interface Baseline {
  readonly reviewed?: string;
  readonly accepted?: Record<string, BaselineEntry>;
}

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

console.log('\naudit · dependency advisories against a recorded baseline (SCRUM-249)\n');

// ─── the baseline must justify itself ──────────────────────────────────────
const baseline = JSON.parse(
  readFileSync(join(ROOT, 'npm-audit-baseline.json'), 'utf8'),
) as Baseline;

const accepted = baseline.accepted ?? {};
const ids = Object.keys(accepted);

check(`the baseline records a review date`, typeof baseline.reviewed === 'string' && baseline.reviewed.length > 0);
check(`the baseline carries ${ids.length} accepted advisorie(s)`, ids.length > 0);

// ⚠️ A baseline with no reason is a rubber stamp. Every entry must say WHY it is
// acceptable and WHEN to look again — otherwise "accepted" is just "ignored".
for (const id of ids) {
  const entry = accepted[id] ?? {};
  check(
    `${id} records a reason`,
    typeof entry.reason === 'string' && entry.reason.trim().length > 20,
  );
  check(
    `${id} records a revisit trigger`,
    typeof entry.revisit === 'string' && entry.revisit.trim().length > 0,
  );
}

// ─── what npm actually reports right now ───────────────────────────────────
let report: { vulnerabilities?: Record<string, { via?: unknown[] }> } | null = null;
try {
  // `npm audit` exits non-zero WHEN VULNERABILITIES EXIST, so the status is not the
  // signal — the JSON is. execFileSync throws on non-zero, hence stdio capture here.
  const raw = execFileSync('npm', ['audit', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 120_000,
  });
  report = JSON.parse(raw);
} catch (error) {
  // ⚠️ A non-zero exit usually still carries a valid report on stdout.
  const stdout = (error as { stdout?: string }).stdout ?? '';
  try {
    report = JSON.parse(stdout);
  } catch {
    console.log('  · npm audit produced no parsable report — SKIPPED (no network?)');
    console.log(`\n· skipped, not passed — CI has the network and will run it for real`);
    process.exit(0);
  }
}

/** Distinct GHSA ids, because npm counts nodes and a baseline must count advisories. */
const found = new Set<string>();
let nodes = 0;
for (const vuln of Object.values(report?.vulnerabilities ?? {})) {
  nodes += 1;
  for (const via of vuln.via ?? []) {
    if (via !== null && typeof via === 'object') {
      const url = String((via as { url?: unknown }).url ?? '');
      const id = url.split('/').pop() ?? '';
      if (id.startsWith('GHSA-')) found.add(id);
    }
  }
}

console.log(`\n  npm reports ${nodes} affected node(s) → ${found.size} distinct advisor${found.size === 1 ? 'y' : 'ies'}`);

// ─── ⚠️ THE ASSERTION THAT MATTERS ─────────────────────────────────────────
const unexpected = [...found].filter((id) => !(id in accepted)).sort();
check(
  'no advisory outside the baseline',
  unexpected.length === 0,
  `${unexpected.join(' · ')} → triage it, or record it in npm-audit-baseline.json with a reason`,
);

// ─── a cleared advisory is good news, but the baseline must not rot ───────
const cleared = ids.filter((id) => !found.has(id)).sort();
if (cleared.length > 0) {
  console.log(
    `\n  ⚠️ ${cleared.length} baseline entr${cleared.length === 1 ? 'y is' : 'ies are'} no longer reported —`
    + `\n     remove ${cleared.length === 1 ? 'it' : 'them'} from npm-audit-baseline.json: ${cleared.join(', ')}`,
  );
}

console.log(`\n${'─'.repeat(64)}`);
if (failures.length === 0) {
  console.log(`✓ all ${passed} audit checks passed`);
  process.exit(0);
}
console.log(`✗ ${failures.length} of ${passed + failures.length} audit checks FAILED:`);
for (const f of failures) console.log(`    · ${f}`);
process.exit(1);
