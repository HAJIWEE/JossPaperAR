/**
 * SCRUM-190 · THE GATE: "display, never compute".
 *
 * The client NEVER computes the streak. It displays the server's streak_day.
 * A locally-guessed streak is a lie the moment the device's clock or timezone moves.
 *
 * This file is a SOURCE-ARCHITECTURE gate, not a unit test — it greps the client
 * tree for the ways a client COULD compute a streak, and fails if any appears.
 *
 * ⚠️ FAULT-TEST IT: introduce a `streakDays + 1` in src/lib/home-panels.ts (or
 * anywhere else) and confirm this file goes RED. Remove it and it goes GREEN.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Files that SHOULD NOT contain streak arithmetic.
 * The server decides; the client only reads what it was given.
 */
const CLIENT_TREE = ['src/app', 'src/components', 'src/lib'];

/** Read every source file under the client tree. */
function* walk(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walk(full);
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      yield full;
    }
  }
}

/** A local increment or decrement on a streak value — the exact defect. */
const FORBIDDEN_PATTERNS: readonly { pattern: RegExp; why: string }[] = [
  { pattern: /streak\w*\s*\+\s*\d+/, why: 'client adding to a streak count' },
  { pattern: /streak\w*\s*-\s*\d+/, why: 'client subtracting from a streak count' },
  { pattern: /streak\w*\s*\*\s*\d+/, why: 'client multiplying a streak count' },
  { pattern: /\bdays\s*=\s*\d+\s*\+\s*1\b/, why: 'client setting a streak to days+1' },
  { pattern: /current_days\s*\+\s*1\b/, why: 'client computing current_days+1' },
  { pattern: /current_days\s*-\s*1\b/, why: 'client computing current_days-1' },
  { pattern: /streakDays\s*:\s*[^;]*\+\s*1\b/, why: 'client incrementing streakDays' },
  { pattern: /streakDay\s*=\s*\d+\s*\+\s*\d+/, why: 'client assigning a computed streak day' },
];

let failed = 0;

for (const dir of CLIENT_TREE) {
  for (const file of walk(join(ROOT, dir))) {
    const src = readFileSync(file, 'utf8');
    for (const { pattern, why } of FORBIDDEN_PATTERNS) {
      const match = src.match(pattern);
      if (match) {
        console.error(`FAIL ${file}: ${why} — "${match[0]}"`);
        failed++;
      }
    }
  }
}

// The StreakPanel MUST read from the server — grep that it does not re-derive.
// panels.tsx: `state.streakDays` comes from homePanels() ← home_summary() ← server.
const panels = readFileSync(join(ROOT, 'src/components/home/panels.tsx'), 'utf8');
if (!/state\.streakDays/.test(panels)) {
  console.error('FAIL panels.tsx: does not read state.streakDays — streak would be unknown');
  failed++;
}

// home-panels.ts: homePanels must NOT compute the streak. It may format it.
const homePanels = readFileSync(join(ROOT, 'src/lib/home-panels.ts'), 'utf8');
if (/streakDays\s*\+\s*\d+|streakDays\s*-\s*\d+|\+\s*1/.test(homePanels) && !/formatPoints/.test(homePanels)) {
  console.error('FAIL home-panels.ts: streak arithmetic found (only formatting is allowed)');
  failed++;
}

if (failed > 0) {
  console.error(`\n${failed} gate failure(s) — the client must NEVER compute the streak.`);
  process.exit(1);
}

console.log('OK: no client streak computation found. The streak is server-only.');
process.exit(0);