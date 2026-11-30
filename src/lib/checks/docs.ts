#!/usr/bin/env node
/**
 * check:docs — the context files stay READABLE, and the MISSION stays in them.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * On 2026-11-29 `next-ai-context.md` was **513 KB / 2,656 lines** and
 * `follow-up-items.md` was **205 KB** for **12 open items**. Both carried the right
 * content in the wrong proportion, and two specific harms came from that:
 *
 *   · **signal** — the 12 things that mattered were invisible in 200 KB, so nobody
 *     scanned them; and
 *   · ⚠️ **stale claims read as current fact** — every wrong statement that review
 *     found lived in prose: *"anonymous account"*, *"no-signup identity"*, and a
 *     comment asserting *"a scheduled purge (doc 13 §2)"* that did not exist.
 *
 * So the rule is a CEILING, not a word count: a context file that can be read in one
 * sitting is one that gets corrected. History is not deleted — it moves to
 * `archived_<date>/`, which is why every assertion below also checks the pointer
 * still exists.
 *
 * ⚠️ **AND THE MISSION IS ASSERTED.** The owner's instruction on the rewrite was
 * *"make sure to keep the initial vision and mission in view"* — so the four
 * non-negotiables are checked by name. A future trim that drops the vision to save a
 * kilobyte is the one edit this gate exists to refuse.
 *
 * ⚠️ FAULT-TEST IT: rename the mission heading, or add a 40 KB section, and confirm red.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** A context file must be readable in one sitting — ~60 KB is already generous. */
const CEIL_NEXT_AI = 60 * 1024;
/** The open-work file now points at Jira, so it should stay genuinely short. */
const CEIL_FOLLOW_UP = 30 * 1024;

const ARCHIVE = 'archived_2026-11-29';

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

function sizeOf(rel: string): number {
  return statSync(join(ROOT, rel)).size;
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

console.log('\ndocs · the context files stay readable, and the mission survives (SCRUM-246)\n');

// ─── 1 · the ceilings ──────────────────────────────────────────────────────
for (const [file, ceiling] of [
  ['next-ai-context.md', CEIL_NEXT_AI],
  ['follow-up-items.md', CEIL_FOLLOW_UP],
] as [string, number][]) {
  const size = sizeOf(file);
  check(
    `${file} is under ${kb(ceiling)} (is ${kb(size)})`,
    size <= ceiling,
    'a context file nobody can read is one nobody corrects — move history to archived_<date>/',
  );
}

// ─── 2 · ⚠️ THE MISSION IS STILL THERE ─────────────────────────────────────
const context = read('next-ai-context.md');
check(
  'next-ai-context.md keeps a MISSION section (§1)',
  /^##\s+1\s*·\s*The mission/m.test(context),
  'the vision is why the product exists; it must not be trimmed away',
);

/** The four non-negotiables from §1, by name — the ones that outlive every sprint. */
const NON_NEGOTIABLES = [
  'Cultural respect',
  'No claim of spiritual efficacy',
  'Family-safe only',
  'Privacy by construction',
];
for (const rule of NON_NEGOTIABLES) {
  check(`…and still states "${rule}"`, context.includes(rule));
}

// ─── 3 · the history pointer is not orphaned ───────────────────────────────
const followUp = read('follow-up-items.md');
for (const [file, body] of [
  ['next-ai-context.md', context],
  ['follow-up-items.md', followUp],
] as [string, string][]) {
  check(
    `${file} points at ${ARCHIVE}/ (history is archived, never deleted)`,
    body.includes(ARCHIVE),
    'a trim without a pointer is a deletion',
  );
}

const archiveReadme = join(ARCHIVE, 'README.md');
check(`${ARCHIVE}/README.md exists and records the policy`, existsSync(join(ROOT, archiveReadme)));

/** Both dated predecessors must still be there — the rewrite's whole safety story. */
for (const predecessor of ['next-ai-context-2026-11-29.md', 'follow-up-items-2026-11-29.md']) {
  check(`…and ${predecessor} is still archived`, existsSync(join(ROOT, ARCHIVE, predecessor)));
}

console.log(`\n${'─'.repeat(64)}`);
if (failures.length === 0) {
  console.log(`✓ all ${passed} docs checks passed`);
  process.exit(0);
}
console.log(`✗ ${failures.length} of ${passed + failures.length} docs checks FAILED:`);
for (const f of failures) console.log(`    · ${f}`);
process.exit(1);
