#!/usr/bin/env node
/**
 * check:actions — every GitHub Action this repo runs is pinned by a FULL commit SHA.
 *
 * ── WHY THIS EXISTS (SCRUM-274) ─────────────────────────────────────────────
 * A workflow that says `uses: denoland/setup-deno@v2` runs whatever the `v2`
 * BRANCH of an external repo points at TODAY — not what it pointed at when this
 * file was written. Upstream can move a tag; a compromised maintainer can
 * force-push one; and every CI run here then executes that code holding this
 * repo's GITHUB_TOKEN and secrets. A floating `@v4` is the same broken promise,
 * softer. So every `uses:` must be one of:
 *
 *   · `owner/repo@<40 lowercase hex>`   — a full commit SHA (THE pin), or
 *   · `./relative` / `/absolute`        — an in-repo action (this repo is the pin), or
 *   · `docker://image@sha256:<64 hex>`  — a digest-pinned container.
 *
 * An abbreviated SHA (7–39 hex) is NOT a pin — GitHub will not resolve it in
 * `uses:` anyway — and it fails with its own message so the fix is obvious.
 *
 * Two more invariants from the same ticket:
 *
 *   · every workflow declares an explicit TOP-LEVEL `permissions:` block — the
 *     GITHUB_TOKEN ceiling must be a decision this repo made, never an org
 *     default it inherited;
 *   · the scan must not be EMPTY — a gate that finds no workflow files, or no
 *     `uses:` at all, FAILS, because "0 problems" and "looked in the wrong
 *     place" must never read the same. (A gate that cannot fail is not a gate.)
 *
 * ⚠️ FAULT-TEST IT — each of these must go RED, then be restored:
 *   · change any pin back to `@v4`         → red, names file:line
 *   · truncate a SHA to its first 7 chars  → red, "abbreviated SHA"
 *   · `mv .github/workflows <aside>`       → red, "scanned nothing"
 *   · delete the top-level `permissions:`  → red
 *
 * ⚠️ The `uses:` match must tolerate the YAML list marker (`- uses: …`), which is
 * how a step with no `name:` is written — the first version of this gate missed
 * that form and its own fault-test fixture caught it (a bare `- uses:
 * actions/checkout@v4` scanned as ZERO problems). Never narrow this regex
 * without re-running the bare-`uses:` fault case.
 *
 * ⚠️ The gate verifies the SHA *form*, not that the SHA matches the `# vX.Y.Z`
 * comment beside it — checking that needs the network, and this suite stays
 * offline by rule (the same reason `check:doctor` is not in `npm run check`).
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WF_DIR = join(ROOT, '.github', 'workflows');

const FULL_SHA_RE = /^[0-9a-f]{40}$/;
const SHORT_SHA_RE = /^[0-9a-f]{7,39}$/;
const OWNER_REPO_RE = /^[^@\s/]+\/[^@\s/]+$/;
const DOCKER_DIGEST_RE = /^docker:\/\/[^@\s]+@sha256:[0-9a-f]{64}$/;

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

console.log('\nactions · every `uses:` is a commit SHA, and the token ceiling is a choice (SCRUM-274)\n');

// ─── 0 · the scan target exists — "0 problems" ≠ "looked in the wrong place" ───
check('.github/workflows/ exists', existsSync(WF_DIR), 'has CI moved? the gate must not pass by scanning nothing');

const files = existsSync(WF_DIR)
  ? readdirSync(WF_DIR)
      .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
      .sort()
  : [];
check(`workflow files found (${files.length})`, files.length > 0, 'a gate that scans nothing is not a gate');

// ─── 1 · every `uses:` value is a pin ────────────────────────────────────────
let usesTotal = 0;

for (const file of files) {
  const lines = readFileSync(join(WF_DIR, file), 'utf8').split('\n');

  lines.forEach((line, i) => {
    const at = `${file}:${i + 1}`;
    if (line.trimStart().startsWith('#')) return; // a commented-out action is not an action

    const m = /^\s*(?:-\s+)?uses:\s*(.+?)\s*$/.exec(line);
    if (!m) return;

    usesTotal += 1;
    let value = m[1];
    // strip surrounding quotes, then any trailing YAML comment (` # v4.4.0`)
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    const commentAt = value.indexOf(' #');
    if (commentAt >= 0) value = value.slice(0, commentAt).trim();

    if (value.startsWith('./') || value.startsWith('/')) {
      check(`${at} in-repo action`, true);
    } else if (value.startsWith('docker://')) {
      check(
        `${at} docker image digest-pinned`,
        DOCKER_DIGEST_RE.test(value),
        `docker:// must carry @sha256:<64 hex> — got "${value}"`,
      );
    } else if (OWNER_REPO_RE.test(value.split('@')[0] ?? '') && FULL_SHA_RE.test(value.split('@')[1] ?? '')) {
      check(`${at} pinned by full SHA`, true);
    } else if (
      OWNER_REPO_RE.test(value.split('@')[0] ?? '') &&
      SHORT_SHA_RE.test(value.split('@')[1] ?? '')
    ) {
      check(
        `${at} pinned by full SHA`,
        false,
        `abbreviated SHA is not a pin — resolve "${value}" to its full 40-hex commit via the GitHub API (git/ref/tags/<tag>)`,
      );
    } else if (OWNER_REPO_RE.test(value.split('@')[0] ?? '')) {
      check(
        `${at} pinned by full SHA`,
        false,
        `floating ref "@${value.split('@')[1] ?? ''}" — a tag/branch is upstream's to move; pin the commit SHA it points at`,
      );
    } else {
      check(`${at} pinned by full SHA`, false, `unrecognised uses: value "${value}"`);
    }
  });

  // ─── 2 · the token ceiling is a decision, not an org default ───────────────
  const text = readFileSync(join(WF_DIR, file), 'utf8');
  check(
    `${file} declares a top-level permissions: block`,
    /^permissions:/m.test(text),
    'without it the GITHUB_TOKEN ceiling is whatever the org default happens to be',
  );
}

check(`scan is non-empty (${usesTotal} uses: across ${files.length} workflow file(s))`, usesTotal > 0, 'no `uses:` found — wrong directory, or CI was deleted?');

console.log(`\n${passed} passed, ${failures.length} failed\n`);
if (failures.length > 0) {
  console.log('failed checks:');
  for (const f of failures) console.log(`  - ${f}`);
}
process.exit(failures.length > 0 ? 1 : 0);