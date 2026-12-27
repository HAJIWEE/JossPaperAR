#!/usr/bin/env node
/**
 * check:buildenv — a cloud build must not ship an app that cannot reach the backend.
 * `node src/lib/checks/build-env.ts`  (SCRUM-260)
 *
 * ── THE DEFECT THIS CLOSES ──────────────────────────────────────────────────
 * `EXPO_PUBLIC_*` is inlined by **Metro at bundle time**, and `.easignore` excludes
 * `.env` — so a cloud build is a **git archive with no secrets in it**. If EAS does
 * not supply the two Supabase values, `process.env.EXPO_PUBLIC_SUPABASE_URL` inlines
 * to `undefined`, `supabaseConfig()` falls back to `''`, and `build()` throws
 * *"Supabase is not configured"* — **at runtime, on the phone, after a GREEN build**.
 *
 * ⚠️ That is not hypothetical. It shipped once: build `bc92bdce` (2026-10-18) was
 * "finished" and its bundle contained **0** occurrences of the project ref
 * (doc 23 §B.3 records it). The app boots into an unconfigured shell and every
 * write fails — with a successful build log above it saying otherwise.
 *
 * ── TWO MODES, ON PURPOSE ───────────────────────────────────────────────────
 *   · **ON EAS** (`EAS_BUILD_PLATFORM` is set) → RUNS AS THE `eas-build-post-install`
 *     HOOK and **fails the build** when either value is absent. A build that cannot
 *     work should not finish.
 *   · **LOCALLY** (no `EAS_BUILD_PLATFORM`) → asserts the WIRING instead, so the hook
 *     cannot be deleted, renamed or quietly unhooked. This is the mode `npm run check`
 *     runs; it needs no network and no env file.
 *
 * ⚠️ THE ONE ASSUMPTION THE FIRST PRODUCTION BUILD SETTLES: that EAS exports
 * user-defined environment variables to this hook. Expo's own hook docs guarantee
 * `EAS_BUILD_PLATFORM` is there (that is why the mode switch is safe), but they do not
 * spell out user vars. If the assumption is wrong the build fails LOUDLY and we learn
 * in one attempt — which is still strictly better than shipping the dead APK above.
 *
 * ⚠️ FAULT-TEST IT:
 *   `EAS_BUILD_PLATFORM=android node src/lib/checks/build-env.ts`        → exit 1
 *   `EAS_BUILD_PLATFORM=android EXPO_PUBLIC_SUPABASE_URL=https://x.supabase.co \
 *      EXPO_PUBLIC_SUPABASE_ANON_KEY=k node src/lib/checks/build-env.ts` → exit 0
 */

import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const URL_KEY = 'EXPO_PUBLIC_SUPABASE_URL';
/** Either name is accepted by `src/lib/supabase.ts` — the modern publishable key or the legacy anon key. */
const CLIENT_KEYS = ['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];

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

/** On an EAS build worker this is set (`android` / `ios`) — see the docs quoted above. */
function onEasBuild(): boolean {
  return (process.env.EAS_BUILD_PLATFORM ?? '').trim() !== '';
}


/** The URL is public by design (doc 19 §4.4), so naming its host is safe — the key is not printed. */
function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '(unparseable)';
  }
}

function finish(label: string): never {
  console.log(`\n${'─'.repeat(64)}`);
  if (failures.length === 0) {
    console.log(`✓ all ${passed} ${label} checks passed`);
    process.exit(0);
  }
  console.log(`✗ ${failures.length} of ${passed + failures.length} ${label} checks FAILED:`);
  for (const failure of failures) console.log(`    · ${failure}`);
  process.exit(1);
}

/* ─── MODE 1 · ON EAS — the guard that fails the build ──────────────────────── */
function guard(): void {
  console.log('\nbuild-env · THIS CLOUD BUILD MUST BE ABLE TO REACH THE BACKEND (SCRUM-260)\n');
  console.log(`  EAS_BUILD_PLATFORM: ${process.env.EAS_BUILD_PLATFORM}`);
  console.log(`  EAS_BUILD_PROFILE:  ${process.env.EAS_BUILD_PROFILE ?? '(not set)'}`);

  const url = (process.env[URL_KEY] ?? '').trim();
  const keyName = CLIENT_KEYS.find((name) => (process.env[name] ?? '').trim() !== '');
  const key = keyName ? (process.env[keyName] ?? '').trim() : '';

  console.log(`  ${URL_KEY}: ${url ? `present → ${safeHost(url)}` : 'ABSENT'}`);
  console.log(`  client key: ${keyName ? `${keyName} present (${key.length} chars)` : 'ABSENT'}`);

  check(
    `${URL_KEY} is set`,
    url.length > 0,
    'EAS supplied no value, so the bundle would inline undefined and every write would fail on the phone',
  );
  check(
    `a client key is set (${CLIENT_KEYS.join(' or ')})`,
    key.length > 0,
    'the client cannot sign in without it — this is the key RLS protects, not a secret to withhold',
  );

  if (failures.length > 0) {
    console.log(
      '\n  ⚠️ REFUSING TO FINISH THIS BUILD. An APK built without these values installs, opens,\n'
        + '     and cannot reach Supabase — with a GREEN build log above it. Set both on EAS for\n'
        + "     this build's environment (doc 23 §B.3), or the build is not worth shipping.\n",
    );
  }
  finish('build guard');
}

/* ─── MODE 2 · LOCALLY — the wiring, asserted offline ───────────────────────── */
function wiring(): void {
  console.log('\nbuild-env · the fail-loud guard is WIRED (offline · SCRUM-260)\n');

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  const scripts = pkg.scripts ?? {};

  check(
    'package.json declares `eas-build-post-install` — EAS runs it after install on every cloud build',
    typeof scripts['eas-build-post-install'] === 'string',
    'without it a build missing the keys finishes GREEN and ships a dead app',
  );
  check(
    '…and it runs THIS guard',
    (scripts['eas-build-post-install'] ?? '').includes('build-env.ts'),
    `points at "${scripts['eas-build-post-install'] ?? 'nothing'}"`,
  );
  check(
    '…and `check:buildenv` runs the same file, so the wiring is asserted offline',
    (scripts['check:buildenv'] ?? '').includes('build-env.ts'),
  );
  check(
    '…and `npm run check` includes check:buildenv',
    (scripts.check ?? '').includes('check:buildenv'),
  );

  const easignore = read('.easignore');
  check(
    '⚠️ .easignore still excludes .env — which is WHY a cloud build must get these from EAS',
    /^\.env\s*$/m.test(easignore) && /^\.env\.\*\s*$/m.test(easignore),
    'if .env started shipping, the guard would pass for the wrong reason',
  );

  /* ⚠️ AGREEMENT, not a restatement: the guard must cover every key the app actually
     READS. A new `process.env.EXPO_PUBLIC_*` added to supabase.ts without touching this
     guard would otherwise sail past — the exact drift this check exists to catch. */
  const readKeys = [
    ...new Set(
      [...read('src/lib/supabase.ts').matchAll(/process\.env\.(EXPO_PUBLIC_[A-Z0-9_]+)/g)].map((m) => m[1]!),
    ),
  ];
  const covered = new Set<string>([URL_KEY, ...CLIENT_KEYS]);
  const uncovered = readKeys.filter((key) => !covered.has(key));
  check(
    `the guard covers all ${readKeys.length} EXPO_PUBLIC_* key(s) src/lib/supabase.ts reads`,
    uncovered.length === 0,
    `${uncovered.join(' · ')} → add it to this guard, or a build missing it still passes`,
  );

  /* Local env files hold live keys; when present they must be owner-only. */
  const envFiles = ['.env', 'supabase/functions/.env'];
  const looseEnvFiles = envFiles.filter((rel) => {
    try {
      return ((statSync(join(ROOT, rel)).mode & 0o077) !== 0);
    } catch {
      return false;
    }
  });
  check(
    `local env files are owner-only (0600) when present — ${envFiles.length} paths checked`,
    looseEnvFiles.length === 0,
    `${looseEnvFiles.join(' · ')} readable by group/other → chmod 600`,
  );

  finish('build-env wiring');
}

if (onEasBuild()) guard();
else wiring();
