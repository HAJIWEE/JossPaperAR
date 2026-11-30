#!/usr/bin/env node
/**
 * RLS COVERAGE — `node supabase/checks/rls-coverage.js`
 *
 * Zero dependencies. Run it in `npm run check` and in CI.
 *
 * ── WHY THIS EXISTS (doc 12 · S2, unimplemented until 2026-11-29) ───────────
 * The security posture's one-line rule is *"deny by default, and every migration
 * carries its own RLS policy"* (doc 12 §A.4). Doc 12 §A.3 S2 turns that into a
 * gate: *"a CI check fails a migration that creates a table without a policy"*.
 *
 * That gate did not exist. A review on 2026-11-29 found the rule was held by
 * CONVENTION ONLY: `grep -rln 'row level security' src/ supabase/checks/
 * design-system/` returned nothing, and `check:sql` only validates the TEXT
 * shape of a migration (balanced `$$`, parens, closed statements) — it never
 * asks whether a table is protected.
 *
 * All 26 tables happened to be correct, which is exactly the failure mode this
 * check exists to prevent: a rule that is true today and unenforced tomorrow.
 *
 * ── WHAT IT ASSERTS ────────────────────────────────────────────────────────
 *   1. every `create table public.X` anywhere in the migrations has a matching
 *      `alter table public.X enable row level security` — HARD FAILURE.
 *   2. (reported, not failed) a table with RLS enabled and no `create policy`
 *      — that is a legitimate deny-all for service-role-only tables, so it is
 *      printed as a note rather than treated as an error.
 *
 * Migrations are read in FILENAME ORDER and treated as one cumulative schema,
 * because a later migration may enable RLS on an earlier table — which is the
 * normal shape here (`20261003091000_harden_rls_helpers.sql` is exactly that).
 *
 * ⚠️ It is a TEXT check, not a parser. It can miss a table created dynamically
 * inside a plpgsql body. It will never pass a table that is created in plain
 * SQL and left unprotected. That is the floor this project needs.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'migrations');

/**
 * Remove comments and single-quoted strings so neither can fake a match.
 * (A `create table` inside a comment is documentation, not a table.)
 */
function sanitize(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')   // block comments
    .replace(/--[^\n]*/g, ' ')           // line comments
    .replace(/'(?:[^']|'')*'/g, "''");   // single-quoted strings
}

/** `create table [if not exists] public.X` → X */
const CREATE_TABLE = /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_][a-z0-9_]*)/gi;

/** `alter table [if exists] [only] public.X enable row level security` → X */
const ENABLE_RLS =
  /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.([a-z_][a-z0-9_]*)\s+enable\s+row\s+level\s+security/gi;

/** `create policy <name> on public.X` → X */
const CREATE_POLICY =
  /\bcreate\s+policy\s+(?:"[^"]+"|[a-z_][a-z0-9_]*)\s+on\s+public\.([a-z_][a-z0-9_]*)/gi;

function collect(regex, text) {
  const found = new Set();
  let match;
  regex.lastIndex = 0;
  while ((match = regex.exec(text)) !== null) found.add(match[1].toLowerCase());
  return found;
}

function main() {
  if (!fs.existsSync(ROOT)) {
    console.log(`· no migrations directory at ${ROOT} — skipped`);
    process.exit(0);
  }

  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.sql')).sort();
  if (files.length === 0) {
    console.log('· no migration files — skipped');
    process.exit(0);
  }

  // One cumulative schema: a later file may protect an earlier table.
  const created = new Map(); // table → the file that created it
  const enabled = new Set();
  const policied = new Set();

  for (const file of files) {
    const text = sanitize(fs.readFileSync(path.join(ROOT, file), 'utf8'));

    for (const table of collect(CREATE_TABLE, text)) {
      if (!created.has(table)) created.set(table, file);
    }
    for (const table of collect(ENABLE_RLS, text)) enabled.add(table);
    for (const table of collect(CREATE_POLICY, text)) policied.add(table);
  }

  if (created.size === 0) {
    console.log('· no `create table public.*` statements found — skipped');
    process.exit(0);
  }

  const unprotected = [...created.keys()].filter((t) => !enabled.has(t)).sort();
  const denyAll = [...created.keys()]
    .filter((t) => enabled.has(t) && !policied.has(t))
    .sort();

  console.log(`RLS COVERAGE — ${created.size} table(s) across ${files.length} migration(s)`);

  for (const table of [...created.keys()].sort()) {
    const ok = enabled.has(table);
    const note = ok && !policied.has(table) ? '  (no policy — deny-all)' : '';
    console.log(`  ${ok ? '✓' : '✗'} public.${table}${note}`);
  }

  console.log(`\n${'─'.repeat(64)}`);

  if (unprotected.length > 0) {
    for (const table of unprotected) {
      console.log(
        `✗ public.${table} is created in ${created.get(table)} with NO ` +
        `'alter table … enable row level security' anywhere in the migrations`,
      );
    }
    console.log(
      `\n✗ ${unprotected.length} of ${created.size} table(s) are UNPROTECTED — ` +
      `doc 12 S2: every table ships with RLS in the same migration`,
    );
    process.exit(1);
  }

  if (denyAll.length > 0) {
    console.log(
      `· ${denyAll.length} table(s) are RLS-enabled with no policy (deny-all, ` +
      `service-role only): ${denyAll.join(', ')}`,
    );
  }

  console.log(`✓ all ${created.size} table(s) have row level security enabled`);
  process.exit(0);
}

main();
