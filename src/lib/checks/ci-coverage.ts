#!/usr/bin/env node
/**
 * check:cicoverage — every gate `npm run check` chains must be NAMED IN CI's `run:` lines.
 * `node src/lib/checks/ci-coverage.ts`  (SCRUM-272)
 *
 * Parses `run:` lines only (a step that never executes proves nothing); `run: |` block scalars
 * are collected, but steps guarded by `if: failure()` are excluded. Two naming styles are
 * accepted: `npm run check:X` and `node <path>` / `bash <path>`.
 *
 * No workflow may contain `continue-on-error`: a gate allowed to fail silently is not a gate.
 * The scan must not be EMPTY — "0 problems" and "looked in the wrong place" must never read the
 * same.
 *
 * ⚠️ FAULT-TEST IT (SCRUM-272 AC3) — each of these must go RED, then be restored:
 *   · delete any gate step from ci.yml                     → red, names the gate
 *   · add `npm run check:X` to the chain, no CI step       → red, names X
 *   · add `continue-on-error: true` to any step            → red
 *   · `mv .github/workflows <aside>`                       → red, "scanned nothing"
 *   · restore                                              → green
 *
 * ⚠️ Dependency-free by rule (node builtins only), so it runs in the design-system-checks job
 * AND inside `npm run check`.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WF_DIR = join(ROOT, '.github', 'workflows');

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

interface RunLine {
  file: string;
  line: number;
  command: string;
}

interface Range {
  start: number;
  end: number;
}

function indentOf(raw: string): number {
  return (raw.match(/^\s*/) as RegExpMatchArray)[0].length;
}

/**
 * Steps guarded by `if: failure()` are diagnostic echo helpers (SCRUM-120:
 * "a red check has to say what to DO about it"). They only execute AFTER a
 * failure and their `run:` bodies are prose, not gates — an error message that
 * happens to name a check script must never count as coverage. Returns the
 * 1-based inclusive line ranges of every such step.
 */
function findDiagnosticRanges(lines: string[]): Range[] {
  const ranges: Range[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*if:\s*failure\(\)/.test(lines[i])) continue;
    // Walk back to the step's `- ` list-item line.
    let start = i;
    while (start > 0 && !/^(\s*)- /.test(lines[start])) start--;
    const stepIndent = indentOf(lines[start]);
    // Walk forward to the boundary: the next step (`- ` at the same/shallower
    // indent) or the end of the steps list (a non-blank line that dedents).
    let end = i;
    for (let j = i + 1; j < lines.length; j++) {
      const raw = lines[j];
      if (raw.trim() === '') {
        end = j;
        continue;
      }
      const indent = indentOf(raw);
      if (/^-\s/.test(raw.trim()) && indent <= stepIndent) break;
      if (indent < stepIndent) break;
      end = j;
    }
    ranges.push({ start: start + 1, end: end + 1 });
  }
  return ranges;
}

/** Collect every `run:` command in one workflow file (single-line + block scalars). */
function collectRunLines(file: string, lines: string[], diag: Range[]): RunLine[] {
  const out: RunLine[] = [];
  let blockIndent: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;
    const trimmed = raw.trim();
    const inDiag = diag.some((r) => lineNo >= r.start && lineNo <= r.end);

    if (blockIndent !== null) {
      if (trimmed === '') continue;
      if (indentOf(raw) <= blockIndent) {
        blockIndent = null; // the block ended — fall through and re-process this line
      } else {
        if (!inDiag) out.push({ file, line: lineNo, command: trimmed });
        continue;
      }
    }

    const m = raw.match(/^(\s*)run:\s*(.*)$/);
    if (!m) continue;
    const value = m[2].trim();
    if (value === '') continue;
    if (value.startsWith('|') || value.startsWith('>')) {
      blockIndent = indentOf(raw); // block scalar: collect the indented body below
      continue;
    }
    if (!inDiag) out.push({ file, line: lineNo, command: value });
  }
  return out;
}

function collectContinueOnError(file: string, lines: string[]): Array<{ file: string; line: number }> {
  const hits: Array<{ file: string; line: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*continue-on-error:/.test(lines[i])) hits.push({ file, line: i + 1 });
  }
  return hits;
}

/* ─── RUN ─────────────────────────────────────────────────────────────────────── */

console.log('\nci-coverage · EVERY npm run check STEP MUST BE NAMED IN CI (SCRUM-272)\n');

// 1 · the check chain, from package.json — the contract CI must honour.
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  scripts?: Record<string, string>;
};
const scripts = pkg.scripts ?? {};
const chain = scripts.check ?? '';
const steps = chain
  .split('&&')
  .map((s) => s.trim())
  .filter((s) => s !== '');

check(`package.json defines a check chain (${steps.length} steps)`, steps.length > 0, 'no "check" script — wrong repo?');

// 2 · the workflows directory — scanned, never assumed.
const files = existsSync(WF_DIR)
  ? readdirSync(WF_DIR)
      .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
      .sort()
  : [];

const runLines: RunLine[] = [];
const continueOnError: Array<{ file: string; line: number }> = [];
for (const file of files) {
  const lines = readFileSync(join(WF_DIR, file), 'utf8').split('\n');
  runLines.push(...collectRunLines(file, lines, findDiagnosticRanges(lines)));
  continueOnError.push(...collectContinueOnError(file, lines));
}

check(
  `the workflow scan is non-empty (${files.length} file(s), ${runLines.length} run: line(s))`,
  files.length > 0 && runLines.length > 0,
  'no workflow files or no run: lines — wrong directory, or CI was deleted?',
);

// 3 · AC2 — a gate that may fail silently is not a gate.
check(
  'no step silences a failure with continue-on-error (SCRUM-272 AC2)',
  continueOnError.length === 0,
  continueOnError.map((h) => `${h.file}:${h.line}`).join(' · ') ||
    'remove it — every gate must be able to turn the build red',
);

// 4 · every chain step is named in some run: line (either naming style).
for (const step of steps) {
  const npmMatch = step.match(/^npm run ([A-Za-z0-9:._-]+)$/);
  const label = npmMatch ? `npm run ${npmMatch[1]}` : step;
  const command = npmMatch ? (scripts[npmMatch[1]] ?? '') : step;

  if (npmMatch && scripts[npmMatch[1]] === undefined) {
    check(`${label} resolves to a script in package.json`, false, 'the chain references a script that does not exist');
    continue;
  }

  // The core of the command: the script path for node/bash forms, else the whole
  // command (e.g. `tsc --noEmit`, which CI names via `npm run typecheck`).
  const pathForm = command.match(/^(?:node|bash)\s+(\S+)/);
  const core = pathForm ? pathForm[1] : command.trim();

  const covered = runLines.some(
    (r) =>
      r.command.includes(step) ||
      (npmMatch !== null && r.command.includes(`npm run ${npmMatch[1]}`)) ||
      r.command.includes(core),
  );

  check(
    `${npmMatch ? npmMatch[1] : step} is named in a workflow run: line`,
    covered,
    covered
      ? ''
      : `add \`run: npm run ${npmMatch ? npmMatch[1] : '…'}\` — or the direct \`run: ${core}\` form — to .github/workflows/ci.yml; a gate that only runs locally is a gate that only runs sometimes (SCRUM-272)`,
  );
}

finish('ci-coverage');