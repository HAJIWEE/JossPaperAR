#!/usr/bin/env node
/**
 * A STRUCTURAL VALIDATOR FOR SQL MIGRATIONS — `node supabase/checks/sql-structure.js`
 *
 * Zero dependencies. Run before any `supabase db push`.
 *
 * ── WHAT IT CHECKS ──────────────────────────────────────────────────────────
 * The four text breaks a truncated SQL file shows:
 *   1. `$$` dollar-quote balance (an unterminated function body)
 *   2. parenthesis balance outside strings/comments
 *   3. every `create table` / `create view` / `create policy` statement is
 *      closed by a `;`
 *   4. every plpgsql `begin` has its `end`  (counted only at statement level)
 *
 * Two cross-file checks on the directory:
 *   5. no two migration files share a 14-digit version prefix
 *      (`supabase_migrations.schema_migrations.version` is the primary key)
 *   6. every `client_feature_flags()` definition that reads the boolean
 *      app_config keys (`cash_rail_enabled` / `rewarded_ads_enabled`) sorts
 *      BEFORE one that reads the closed-at keys (`cash_rail_closed_at` /
 *      `ads_closed_at`), i.e. the closed-at definition is the last one applied
 *
 * It is a TEXT check, not a parser: it can miss a semantic error, and it will
 * never pass a truncated file. That is the point — it is a floor, not a ceiling.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'migrations');

/** Strip line comments and single-quoted strings so they cannot confuse counts. */
function sanitize(sql) {
  let out = '';
  let i = 0;
  let inLineComment = false;
  let inString = false;
  let inDollar = null; // the dollar tag, e.g. '$$' or '$tag$'

  while (i < sql.length) {
    const rest = sql.slice(i);

    if (inLineComment) {
      if (sql[i] === '\n') { inLineComment = false; out += '\n'; }
      else out += ' ';
      i += 1;
      continue;
    }

    if (inString) {
      if (sql[i] === "'") {
        if (sql[i + 1] === "'") { i += 2; out += '  '; continue; } // escaped ''
        inString = false;
      }
      out += ' ';
      i += 1;
      continue;
    }

    if (inDollar) {
      if (rest.startsWith(inDollar)) {
        out += inDollar;
        i += inDollar.length;
        inDollar = null;
      } else {
        out += ' ';
        i += 1;
      }
      continue;
    }

    if (rest.startsWith('--')) { inLineComment = true; i += 2; out += '  '; continue; }

    const dollar = rest.match(/^\$[A-Za-z_0-9]*\$/);
    if (dollar) { inDollar = dollar[0]; out += dollar[0]; i += dollar[0].length; continue; }

    if (sql[i] === "'") { inString = true; out += ' '; i += 1; continue; }

    out += sql[i];
    i += 1;
  }

  return { text: out, unterminated: Boolean(inString || inDollar), inDollar };
}

function checkFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const { text, unterminated } = sanitize(raw);
  const errors = [];

  // 1 · dollar-quote balance — sanitize() reports an open one at EOF
  const dollars = (raw.match(/\$[A-Za-z_0-9]*\$/g) || []).length;
  if (dollars % 2 !== 0) errors.push(`odd number of dollar quotes (${dollars})`);
  if (unterminated) errors.push('unterminated string or dollar-quoted body at EOF');

  // 2 · parenthesis balance
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (depth < 0) { errors.push('unbalanced parentheses — a ) appears before its ('); break; }
  }
  if (depth > 0) errors.push(`unbalanced parentheses — ${depth} ( never closed`);

  // 3 · every create statement is terminated by a ;
  const creates = text.match(/\bcreate\s+(or\s+replace\s+)?(table|view|policy|index|type|function|trigger)\b/g) || [];
  const semicolons = (text.match(/;/g) || []).length;
  // a trigger's `create trigger` shares the function's terminator in some files,
  // so this is a floor: fewer statements than terminators is fine, the reverse is not.
  if (creates.length > semicolons) {
    errors.push(`${creates.length} create-statement(s) but only ${semicolons} ';' — a statement is unclosed`);
  }

  // 4 · plpgsql begin/end balance (statement-level only)
  const begins = (text.match(/(^|\n)\s*begin\s*$/gm) || []).length;
  const ends = (text.match(/(^|\n)\s*end;\s*$/gm) || []).length;
  // `end;` closes begin/if/loop/case at the same nesting, so ends >= begins
  // always holds for valid code; fewer ends than begins means a truncated block.
  if (ends < begins) {
    errors.push(`${begins} plpgsql 'begin' but only ${ends} 'end;' — a block is unclosed`);
  }

  return errors;
}

/** Strip line and block comments, keeping string literals and dollar-quoted bodies. */
function stripComments(sql) {
  let out = '';
  let i = 0;
  let inString = false;
  let inDollar = null;

  while (i < sql.length) {
    const rest = sql.slice(i);

    if (inDollar) {
      if (rest.startsWith(inDollar)) {
        out += inDollar;
        i += inDollar.length;
        inDollar = null;
      } else {
        out += sql[i];
        i += 1;
      }
      continue;
    }

    if (inString) {
      if (sql[i] === "'") {
        if (sql[i + 1] === "'") { out += "''"; i += 2; continue; }
        inString = false;
      }
      out += sql[i];
      i += 1;
      continue;
    }

    if (rest.startsWith('--')) {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      continue;
    }

    if (rest.startsWith('/*')) {
      const close = sql.indexOf('*/', i + 2);
      i = close === -1 ? sql.length : close + 2;
      continue;
    }

    const dollar = rest.match(/^\$[A-Za-z_0-9]*\$/);
    if (dollar) { inDollar = dollar[0]; out += dollar[0]; i += dollar[0].length; continue; }

    if (sql[i] === "'") { inString = true; out += "'"; i += 1; continue; }

    out += sql[i];
    i += 1;
  }

  return out;
}

/** Strip line and block comments outside string literals, including inside dollar-quoted bodies. */
function stripAllComments(sql) {
  let out = '';
  let i = 0;
  let inString = false;

  while (i < sql.length) {
    const rest = sql.slice(i);

    if (inString) {
      if (sql[i] === "'") {
        if (sql[i + 1] === "'") { out += "''"; i += 2; continue; }
        inString = false;
      }
      out += sql[i];
      i += 1;
      continue;
    }

    if (rest.startsWith('--')) {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      continue;
    }

    if (rest.startsWith('/*')) {
      const close = sql.indexOf('*/', i + 2);
      i = close === -1 ? sql.length : close + 2;
      continue;
    }

    if (sql[i] === "'") { inString = true; out += "'"; i += 1; continue; }

    out += sql[i];
    i += 1;
  }

  return out;
}

/** Slice the statement that starts at `start` through its top-level `;`. */
function readStatement(text, start) {
  let i = start;
  let depth = 0;
  let inString = false;
  let inDollar = null;

  while (i < text.length) {
    const rest = text.slice(i);

    if (inDollar) {
      if (rest.startsWith(inDollar)) { i += inDollar.length; inDollar = null; }
      else i += 1;
      continue;
    }

    if (inString) {
      if (text[i] === "'") {
        if (text[i + 1] === "'") { i += 2; continue; }
        inString = false;
      }
      i += 1;
      continue;
    }

    const dollar = rest.match(/^\$[A-Za-z_0-9]*\$/);
    if (dollar) { inDollar = dollar[0]; i += dollar[0].length; continue; }

    if (text[i] === "'") { inString = true; i += 1; continue; }

    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') depth -= 1;
    else if (text[i] === ';' && depth === 0) { i += 1; break; }

    i += 1;
  }

  return text.slice(start, i);
}

const VERSION_PREFIX = /^(\d{14})_/;
const FEATURE_FLAGS_FUNCTION = /\bcreate\s+(?:or\s+replace\s+)?function\s+(?:"?public"?\s*\.\s*)?"?client_feature_flags"?\s*\(/gi;
const BOOLEAN_FLAG_KEYS = /'(?:cash_rail_enabled|rewarded_ads_enabled)'/;
const CLOSED_AT_FLAG_KEYS = /'(?:cash_rail_closed_at|ads_closed_at)'|\brail_closed_at\s*\(/;

const BOOLEAN_DEF_PROBE = `create or replace function public.client_feature_flags()
returns table (cash_rail_enabled boolean)
language sql
as $$
  select (select value = 'true'::jsonb from public.app_config where key = 'cash_rail_enabled');
$$;`;

const CLOSED_AT_DEF_PROBE = `create or replace function public.client_feature_flags()
returns table (cash_rail_enabled boolean)
language sql
as $$
  select public.rail_closed_at('cash_rail_closed_at') is null;
$$;`;

const COMMENTED_CLOSED_AT_DEF_PROBE = `create or replace function public.client_feature_flags()
returns table (cash_rail_enabled boolean)
language sql
as $$
  -- legacy boolean key 'cash_rail_enabled' retired
  select public.rail_closed_at('cash_rail_closed_at') is null;
$$;`;

const HYBRID_DEF_PROBE = `create or replace function public.client_feature_flags()
returns table (cash_rail_enabled boolean)
language sql
as $$
  select public.rail_closed_at('cash_rail_closed_at') is null
    and (select value = 'true'::jsonb from public.app_config where key = 'cash_rail_enabled');
$$;`;

const QUOTED_NAME_DEF_PROBE = `create or replace function "public"."client_feature_flags"()
returns table (cash_rail_enabled boolean)
language sql
as $$
  select public.rail_closed_at('cash_rail_closed_at') is null;
$$;`;

const NEITHER_KEY_DEF_PROBE = `create or replace function public.client_feature_flags()
returns table (cash_rail_enabled boolean)
language sql
as $$
  select true;
$$;`;

/** Which app_config key family a client_feature_flags() statement reads. */
function classifyDefinition(stmt) {
  const code = stripAllComments(stmt);
  return {
    booleanKeys: BOOLEAN_FLAG_KEYS.test(code),
    closedAtKeys: CLOSED_AT_FLAG_KEYS.test(code),
  };
}

/** File names whose definitions read each app_config key family, plus the definition count observed. */
function indexKeyFamilies(entries) {
  const booleanKeyFiles = [];
  const closedAtKeyFiles = [];
  let definitionCount = 0;
  for (const { file, stmts } of entries) {
    for (const stmt of stmts) {
      definitionCount += 1;
      const kind = classifyDefinition(stmt);
      if (kind.booleanKeys) booleanKeyFiles.push(file);
      if (kind.closedAtKeys) closedAtKeyFiles.push(file);
    }
  }
  return { booleanKeyFiles, closedAtKeyFiles, definitionCount };
}

/** Rule 6 errors: a boolean-key definition sorting at or after a closed-at definition. */
function rule6Errors(booleanKeyFiles, closedAtKeyFiles) {
  const errors = [];
  for (const boolFile of booleanKeyFiles) {
    for (const closedFile of closedAtKeyFiles) {
      if (boolFile >= closedFile) {
        errors.push(`client_feature_flags() reads the boolean app_config keys in ${boolFile}, which sorts at or after the closed-at definition in ${closedFile}`);
      }
    }
  }
  return errors;
}

/** Self-tests for the rule 6 classifiers, key-family filing and rule 6 itself. */
function classifierSelfTest() {
  const errors = [];
  const bool = classifyDefinition(BOOLEAN_DEF_PROBE);
  if (!bool.booleanKeys || bool.closedAtKeys) {
    errors.push('positive control: the boolean-key definition probe was not classified as boolean-key only');
  }
  const closed = classifyDefinition(CLOSED_AT_DEF_PROBE);
  if (!closed.closedAtKeys || closed.booleanKeys) {
    errors.push('positive control: the closed-at definition probe was not classified as closed-at only');
  }
  const commented = classifyDefinition(COMMENTED_CLOSED_AT_DEF_PROBE);
  if (commented.booleanKeys || !commented.closedAtKeys) {
    errors.push('positive control: an in-body comment quoting a boolean key was not ignored by the classifier');
  }
  const hybrid = classifyDefinition(HYBRID_DEF_PROBE);
  if (!hybrid.booleanKeys || !hybrid.closedAtKeys) {
    errors.push('positive control: the hybrid-key definition probe was not classified as reading both key families');
  }
  const quoted = flagDefinitionStatements(QUOTED_NAME_DEF_PROBE).length;
  if (quoted !== 1) {
    errors.push(`positive control: the quoted-name definition probe yielded ${quoted} definition(s), expected 1`);
  }
  const hybridTree = indexKeyFamilies([
    { file: '20261229170000_probe_closed.sql', stmts: [CLOSED_AT_DEF_PROBE] },
    { file: '20261229180000_probe_hybrid.sql', stmts: [HYBRID_DEF_PROBE] },
  ]);
  if (!hybridTree.booleanKeyFiles.includes('20261229180000_probe_hybrid.sql')) {
    errors.push('positive control: a hybrid-key definition was not filed under the boolean-key list');
  }
  if (!hybridTree.closedAtKeyFiles.includes('20261229180000_probe_hybrid.sql')) {
    errors.push('positive control: a hybrid-key definition was not filed under the closed-at list');
  }
  if (rule6Errors(hybridTree.booleanKeyFiles, hybridTree.closedAtKeyFiles).length === 0) {
    errors.push('positive control: a hybrid-key definition after a closed-at definition raised no rule 6 error');
  }
  const commentedTree = indexKeyFamilies([
    { file: '20261229160000_probe_commented.sql', stmts: [COMMENTED_CLOSED_AT_DEF_PROBE] },
  ]);
  if (rule6Errors(commentedTree.booleanKeyFiles, commentedTree.closedAtKeyFiles).length !== 0) {
    errors.push('negative control: the commented closed-at definition probe raised a rule 6 error');
  }
  const zeroSummary = featureFlagsSummary([], [], 0);
  if (zeroSummary !== 'no client_feature_flags() definitions in the tree') {
    errors.push(`positive control: the zero-definition summary read "${zeroSummary}"`);
  }
  const neitherTree = indexKeyFamilies([
    { file: '20261229180000_probe_neither.sql', stmts: [NEITHER_KEY_DEF_PROBE] },
  ]);
  const neitherSummary = featureFlagsSummary(neitherTree.booleanKeyFiles, neitherTree.closedAtKeyFiles, neitherTree.definitionCount);
  if (neitherSummary !== 'client_feature_flags() definitions read neither app_config key family') {
    errors.push(`positive control: the neither-key-family summary read "${neitherSummary}"`);
  }
  const booleanOnlyTree = indexKeyFamilies([
    { file: '20261229180000_probe_boolean.sql', stmts: [BOOLEAN_DEF_PROBE] },
  ]);
  const booleanOnlySummary = featureFlagsSummary(booleanOnlyTree.booleanKeyFiles, booleanOnlyTree.closedAtKeyFiles, booleanOnlyTree.definitionCount);
  if (booleanOnlySummary !== 'client_feature_flags() definitions are boolean-key only (no closed-at definition in the tree)') {
    errors.push(`positive control: the boolean-key-only summary read "${booleanOnlySummary}"`);
  }
  const closedAtTree = indexKeyFamilies([
    { file: '20261229170000_probe_closed.sql', stmts: [CLOSED_AT_DEF_PROBE] },
  ]);
  const closedAtSummary = featureFlagsSummary(closedAtTree.booleanKeyFiles, closedAtTree.closedAtKeyFiles, closedAtTree.definitionCount);
  if (closedAtSummary !== 'client_feature_flags() closed-at definition is the last one') {
    errors.push(`positive control: the closed-at-present summary read "${closedAtSummary}"`);
  }
  return errors;
}

/** The `client_feature_flags()` definitions in SQL text, as statement text. */
function flagDefinitionStatements(text) {
  const defs = [];
  const re = new RegExp(FEATURE_FLAGS_FUNCTION.source, 'gi');
  let match;
  while ((match = re.exec(text))) {
    defs.push(readStatement(text, match.index));
  }
  return defs;
}

/** The `client_feature_flags()` definitions in one migration file, as statement text. */
function featureFlagDefinitions(file) {
  const text = stripComments(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  return flagDefinitionStatements(text);
}

/** Directory-level checks: shared version prefixes, and a superseded client_feature_flags() definition. */
function checkDirectory(files) {
  const errors = classifierSelfTest();

  const byVersion = new Map();
  for (const f of files) {
    const m = f.match(VERSION_PREFIX);
    if (!m) continue;
    if (!byVersion.has(m[1])) byVersion.set(m[1], []);
    byVersion.get(m[1]).push(f);
  }
  for (const [version, names] of [...byVersion.entries()].sort()) {
    if (names.length > 1) {
      errors.push(`version prefix ${version} is shared by ${names.length} migration files: ${names.join(', ')}`);
    }
  }

  const entries = files.map((file) => ({ file, stmts: featureFlagDefinitions(file) }));
  const { booleanKeyFiles, closedAtKeyFiles, definitionCount } = indexKeyFamilies(entries);
  errors.push(...rule6Errors(booleanKeyFiles, closedAtKeyFiles));

  return { errors, booleanKeyFiles, closedAtKeyFiles, definitionCount, versionCount: byVersion.size };
}

/** The rule 6 clause of the directory summary, stating only what the pass observed. */
function featureFlagsSummary(booleanKeyFiles, closedAtKeyFiles, definitionCount) {
  if (definitionCount === 0) {
    return 'no client_feature_flags() definitions in the tree';
  }
  if (closedAtKeyFiles.length === 0) {
    return booleanKeyFiles.length === 0
      ? 'client_feature_flags() definitions read neither app_config key family'
      : 'client_feature_flags() definitions are boolean-key only (no closed-at definition in the tree)';
  }
  return 'client_feature_flags() closed-at definition is the last one';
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

  let failed = 0;
  for (const f of files) {
    const errors = checkFile(path.join(ROOT, f));
    if (errors.length === 0) {
      console.log(`  ✓ ${f}`);
    } else {
      failed += 1;
      console.log(`  ✗ ${f}`);
      for (const e of errors) console.log(`      · ${e}`);
    }
  }

  const dirCheck = checkDirectory(files);
  const dirErrors = dirCheck.errors;
  if (dirErrors.length === 0) {
    console.log(`  ✓ directory: version prefixes unique · ${featureFlagsSummary(dirCheck.booleanKeyFiles, dirCheck.closedAtKeyFiles, dirCheck.definitionCount)}`);
  } else {
    for (const e of dirErrors) console.log(`  ✗ directory: ${e}`);
  }

  console.log(`\n${'─'.repeat(64)}`);
  if (failed === 0 && dirErrors.length === 0) {
    console.log(`✓ all ${files.length} migration(s) structurally sound, ${dirCheck.versionCount} distinct version(s)`);
    process.exit(0);
  }
  const parts = [];
  if (failed > 0) parts.push(`${failed} of ${files.length} migration(s) FAILED the structural check`);
  if (dirErrors.length > 0) parts.push(`${dirErrors.length} directory check(s) FAILED`);
  console.log(`✗ ${parts.join(' · ')}`);
  process.exit(1);
}

main();
