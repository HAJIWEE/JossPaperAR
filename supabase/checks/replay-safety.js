#!/usr/bin/env node
/**
 * MIGRATION REPLAY-SAFETY GATE — `node supabase/checks/replay-safety.js`
 *
 * Zero dependencies, offline. Invoked by `npm run check:sql` next to `sql-structure.js`.
 *
 * Every migration file whose 14-digit version prefix is >= REPLAY_SAFETY_FROM_VERSION is
 * checked statement by statement. Files below the cutoff are grandfathered and never flagged.
 * A top-level statement fails when it cannot be replayed against a database that already
 * carries its effect:
 *
 *   create [temp|unlogged] table <name> ...................... needs `if not exists`
 *   create [unique] index <name> ............................. needs `if not exists`
 *   alter table ... add [column] <col> ....................... needs `if not exists`
 *   alter table ... drop constraint <name> ................... needs `if exists`
 *   drop <object> <name> ..................................... needs `if exists`
 *   insert into [public.]app_config .......................... needs `on conflict`
 *   alter type ... add value ................................. needs `if not exists`
 *
 * Not flagged: `create or replace function/view/trigger/policy`, `create type` (PostgreSQL has
 * no CREATE TYPE IF NOT EXISTS), `create schema`, `create extension`, `add constraint`,
 * `drop column`, `drop owned` (PostgreSQL has no DROP OWNED IF EXISTS).
 *
 * Text check: TOP-LEVEL statements only. Comments (line, block), single-quoted strings
 * (including `E'...'` and `U&'...'` literals with backslash escapes) and dollar-quoted bodies
 * are blanked with their newlines preserved before statements are split on `;`, so a `do $$ … $$`
 * block's dynamic SQL is not examined. Every reported line is the file's own line number.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'migrations');

/** Migration files at or after this 14-digit version prefix are replay-safety checked. */
const REPLAY_SAFETY_FROM_VERSION = '20261230000000';

const CONSTRAINT_ADD_KEYWORDS = new Set([
  'constraint',
  'primary',
  'unique',
  'foreign',
  'check',
  'exclude',
]);

const DROP_OBJECTS = [
  'materialized\\s+view',
  'text\\s+search\\s+(?:configuration|dictionary|parser|template)',
  'foreign\\s+data\\s+wrapper',
  'user\\s+mapping',
  'event\\s+trigger',
  'access\\s+method',
  'operator\\s+(?:class|family)',
  'table',
  'index',
  'view',
  'sequence',
  'schema',
  'extension',
  'trigger',
  'function',
  'procedure',
  'routine',
  'aggregate',
  'operator',
  'cast',
  'collation',
  'conversion',
  'language',
  'server',
  'statistics',
  'tablespace',
  'role',
  'policy',
  'type',
  'domain',
  'rule',
  'publication',
  'subscription',
].join('|');

const CREATE_TABLE =
  /^create\s+(?:(?:global|local)\s+)?(?:(?:temporary|temp|unlogged)\s+)?table\s+/;
const CREATE_INDEX = /^create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?/;
const DROP_OBJECT = new RegExp(`^drop\\s+(${DROP_OBJECTS})\\s+(?:concurrently\\s+)?`);
const ALTER_TABLE = /^alter\s+table\s+/;
const ALTER_TYPE = /^alter\s+type\s+/;
const INSERT_APP_CONFIG =
  /\binsert\s+into\s+(?:"?public"?\s*\.\s*)?(?:"app_config"|app_config\b)/;
const ON_CONFLICT = /\bon\s+conflict\b/;

/** True when the quote at index `i` opens an `E'...'` or `U&'...'` escape-string literal. */
function opensEscapeString(sql, i) {
  const prev = sql[i - 1];
  if ((prev === 'E' || prev === 'e') && !/[A-Za-z0-9_$]/.test(sql[i - 2] || '')) return true;
  if (
    prev === '&' &&
    (sql[i - 2] === 'U' || sql[i - 2] === 'u') &&
    !/[A-Za-z0-9_$]/.test(sql[i - 3] || '')
  ) {
    return true;
  }
  return false;
}

/**
 * Blank comments, single-quoted strings and dollar-quoted bodies. Output has the same length
 * as the input and keeps every newline, so an offset in the output is an offset in the input.
 */
function sanitize(sql) {
  let out = '';
  let i = 0;
  let inLineComment = false;
  let blockDepth = 0;
  let inString = false;
  let inEscapeString = false;
  let inDollar = null;

  while (i < sql.length) {
    const ch = sql[i];
    const rest = sql.slice(i);
    const blank = ch === '\n' ? '\n' : ' ';

    if (inLineComment) {
      if (ch === '\n') { inLineComment = false; out += '\n'; } else out += ' ';
      i += 1;
      continue;
    }

    if (blockDepth > 0) {
      if (rest.startsWith('/*')) { blockDepth += 1; out += '  '; i += 2; continue; }
      if (rest.startsWith('*/')) { blockDepth -= 1; out += '  '; i += 2; continue; }
      out += blank;
      i += 1;
      continue;
    }

    if (inString) {
      if (inEscapeString && ch === '\\' && i + 1 < sql.length) {
        out += blank + (sql[i + 1] === '\n' ? '\n' : ' ');
        i += 2;
        continue;
      }
      if (ch === "'" && sql[i + 1] === "'") { out += '  '; i += 2; continue; }
      if (ch === "'") { inString = false; inEscapeString = false; }
      out += blank;
      i += 1;
      continue;
    }

    if (inDollar) {
      if (rest.startsWith(inDollar)) { out += inDollar; i += inDollar.length; inDollar = null; }
      else { out += blank; i += 1; }
      continue;
    }

    if (rest.startsWith('--')) { inLineComment = true; out += '  '; i += 2; continue; }
    if (rest.startsWith('/*')) { blockDepth = 1; out += '  '; i += 2; continue; }

    const dollar = rest.match(/^\$[A-Za-z_0-9]*\$/);
    if (dollar) { inDollar = dollar[0]; out += dollar[0]; i += dollar[0].length; continue; }

    if (ch === "'") {
      inString = true;
      inEscapeString = opensEscapeString(sql, i);
      out += ' ';
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/** Split sanitized SQL on `;` and return each non-empty statement with its start offset. */
function splitStatements(text) {
  const statements = [];
  let start = 0;
  for (let i = 0; i <= text.length; i += 1) {
    if (i !== text.length && text[i] !== ';') continue;
    const chunk = text.slice(start, i);
    const leading = chunk.search(/\S/);
    if (leading >= 0) statements.push({ start: start + leading, sql: chunk.slice(leading) });
    start = i + 1;
  }
  return statements;
}

/** Collapse a statement to single spaces and lower case for token matching. */
function flatten(sql) {
  return sql.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Leading name token of a remainder, stopping at whitespace or an opening parenthesis. */
function leadingName(rest) {
  return rest.split(/[\s(]/)[0] || '';
}

/** Classes violated by one flattened top-level statement. Each entry: { cls, fix }. */
function classifyStatement(flat) {
  const found = [];
  let m;

  m = flat.match(CREATE_TABLE);
  if (m) {
    const rest = flat.slice(m[0].length);
    if (!/^if\s+not\s+exists\b/.test(rest)) {
      const name = leadingName(rest);
      found.push({
        cls: `create table ${name}`.trim(),
        fix: `create table if not exists ${name}`.trim(),
      });
    }
  }

  m = flat.match(CREATE_INDEX);
  if (m) {
    const rest = flat.slice(m[0].length);
    if (!/^if\s+not\s+exists\b/.test(rest)) {
      const name = leadingName(rest);
      found.push({
        cls: `create index ${name}`.trim(),
        fix: `create index if not exists ${name}`.trim(),
      });
    }
  }

  m = flat.match(DROP_OBJECT);
  if (m) {
    const rest = flat.slice(m[0].length);
    if (!/^if\s+exists\b/.test(rest)) {
      const kind = m[1].replace(/\s+/g, ' ');
      const name = leadingName(rest);
      found.push({
        cls: `drop ${kind} ${name}`.trim(),
        fix: `drop ${kind} if exists ${name}`.trim(),
      });
    }
  }

  if (INSERT_APP_CONFIG.test(flat) && !ON_CONFLICT.test(flat)) {
    found.push({
      cls: 'insert into app_config without on conflict',
      fix: 'insert into public.app_config (...) values (...) on conflict (key) do nothing',
    });
  }

  if (ALTER_TABLE.test(flat)) {
    const tokens = flat.split(' ');
    for (let i = 3; i < tokens.length; i += 1) {
      if (tokens[i] === 'add') {
        const sawColumn = tokens[i + 1] === 'column';
        const j = i + 1 + (sawColumn ? 1 : 0);
        if (tokens[j] === 'if' && tokens[j + 1] === 'not' && tokens[j + 2] === 'exists') continue;
        if (!sawColumn && CONSTRAINT_ADD_KEYWORDS.has(tokens[j])) continue;
        const name = tokens[j] || '';
        found.push({
          cls: `add column ${name}`.trim(),
          fix: `add column if not exists ${name}`.trim(),
        });
      }
      if (tokens[i] === 'drop' && tokens[i + 1] === 'constraint') {
        if (tokens[i + 2] === 'if' && tokens[i + 3] === 'exists') continue;
        const name = tokens[i + 2] || '';
        found.push({
          cls: `drop constraint ${name}`.trim(),
          fix: `drop constraint if exists ${name}`.trim(),
        });
      }
    }
  }

  if (ALTER_TYPE.test(flat)) {
    const tokens = flat.split(' ');
    for (let i = 2; i < tokens.length; i += 1) {
      if (tokens[i] !== 'add' || tokens[i + 1] !== 'value') continue;
      if (tokens[i + 2] === 'if' && tokens[i + 3] === 'not' && tokens[i + 4] === 'exists') continue;
      found.push({
        cls: `alter type ${tokens[2] || ''} add value`.trim(),
        fix: 'alter type ... add value if not exists <value>',
      });
    }
  }

  return found;
}

/** 1-based line of a character offset in sanitized text. */
function lineAt(text, offset) {
  return text.slice(0, offset).split('\n').length;
}

/** Every replay-safety violation in one file's SQL, as `file:line: class — write: fix` strings. */
function replayViolations(sqlText, file) {
  const text = sanitize(sqlText);
  const out = [];
  const seen = new Set();
  for (const stmt of splitStatements(text)) {
    for (const { cls, fix } of classifyStatement(flatten(stmt.sql))) {
      const line = lineAt(text, stmt.start);
      const message = `${file}:${line}: replay-unsafe ${cls} — write: ${fix}`;
      if (seen.has(message)) continue;
      seen.add(message);
      out.push(message);
    }
  }
  return out;
}

function versionOf(file) {
  const version = path.basename(file).slice(0, 14);
  return /^\d{14}$/.test(version) ? version : null;
}

function isGated(file) {
  const version = versionOf(file);
  return version !== null && version >= REPLAY_SAFETY_FROM_VERSION;
}

/** Violations for one file, or [] when the file's version is below the cutoff. */
function checkFile(file) {
  if (!isGated(file)) return [];
  return replayViolations(fs.readFileSync(file, 'utf8'), path.basename(file));
}

const SELF_TEST_PROBES = [
  {
    label: 'bare create table / create index / drop flagged',
    sql: 'create table public.a (id int);\ncreate unique index a_idx on public.a (id);\ndrop table public.old;',
    expect: 3,
  },
  {
    label: 'if not exists / if exists forms pass',
    sql: 'create table if not exists public.a (id int);\ncreate index if not exists a_idx on public.a (id);\ndrop table if exists public.old;\ndrop index concurrently if exists a_idx;',
    expect: 0,
  },
  {
    label: 'add column without clause flagged; add column if not exists passes',
    sql: 'alter table public.a add column b int;\nalter table public.a add column if not exists c int;\nalter table public.a add if not exists d int;',
    expect: 1,
  },
  {
    label: 'add constraint is not this rule',
    sql: 'alter table public.a add constraint a_check check (id > 0);\nalter table public.a add unique (id);',
    expect: 0,
  },
  {
    label: 'drop constraint needs if exists',
    sql: 'alter table public.a drop constraint a_check;\nalter table public.a drop constraint if exists a_check;',
    expect: 1,
  },
  {
    label: 'app_config insert needs on conflict; alter type add value needs if not exists',
    sql: "insert into public.app_config (key, value) values ('k', 'v');\ninsert into public.app_config (key, value) values ('k', 'v') on conflict (key) do nothing;\nalter type public.mood add value 'calm';\nalter type public.mood add value if not exists 'calm';",
    expect: 2,
  },
  {
    label: 'create or replace, create type, create schema and dollar-quoted bodies pass',
    sql: "create or replace function public.f() returns void language plpgsql as $$ begin create table public.inside (id int); insert into public.app_config (key) values ('k'); end $$;\ncreate type public.mood as enum ('a');\ncreate schema if not exists extra;\n-- create table public.commented (id int);\n/* drop table public.block (id int); */",
    expect: 0,
  },
  {
    label: 'reported line is the statement start line',
    sql: '-- header\n\nselect 1;\ncreate table public.b (id int);',
    expect: 1,
    line: 4,
  },
  {
    label: 'backslash-escaped quote in an E-string does not hide later statements',
    sql: "select E'it\\'s';\ncreate table public.probe (id int);\ncreate index probe_idx on public.probe (id);",
    expect: 2,
    line: 2,
  },
  {
    label: 'cte-prefixed and quoted-app_config inserts need on conflict',
    sql: 'with x as (select 1) insert into "public"."app_config" (key) values (\'k\');\nwith y as (select 1) insert into public.app_config (key) values (\'k\') on conflict (key) do nothing;',
    expect: 1,
  },
  {
    label: 'cutoff gates the version',
    files: ['20261229240000_old.sql', '20261230000000_at_cutoff.sql', '20261230130000_new.sql'],
    expect: [false, true, true],
  },
];

/** Assert the classifier and the cutoff against the probe inputs. Returns a failure list. */
function selfTest() {
  const failures = [];
  for (const probe of SELF_TEST_PROBES) {
    if (probe.files) {
      const got = probe.files.map(isGated);
      if (JSON.stringify(got) !== JSON.stringify(probe.expect)) {
        failures.push(`self-test "${probe.label}": gated ${JSON.stringify(got)}`);
      }
      continue;
    }
    const found = replayViolations(probe.sql, 'probe.sql');
    if (found.length !== probe.expect) {
      failures.push(
        `self-test "${probe.label}": expected ${probe.expect} violation(s), got ${found.length}` +
          (found.length ? ` — ${found.join(' | ')}` : ''),
      );
      continue;
    }
    if (probe.line !== undefined && !found[0].startsWith(`probe.sql:${probe.line}: `)) {
      failures.push(`self-test "${probe.label}": expected line ${probe.line}, got ${found[0]}`);
    }
  }
  return failures;
}

function main() {
  const selfTestFailures = selfTest();
  if (selfTestFailures.length > 0) {
    for (const f of selfTestFailures) console.log(`  ✗ ${f}`);
    console.log(`\n✗ replay-safety self-test FAILED (${selfTestFailures.length})`);
    process.exit(1);
  }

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
  let gated = 0;
  for (const f of files) {
    const file = path.join(ROOT, f);
    if (versionOf(file) === null) {
      failed += 1;
      console.log(`  ✗ ${f}`);
      console.log(`      · ${f}: filename does not start with a 14-digit version — it cannot be ordered or gated`);
      continue;
    }
    if (!isGated(file)) continue;
    gated += 1;
    const violations = replayViolations(fs.readFileSync(file, 'utf8'), f);
    if (violations.length === 0) {
      console.log(`  ✓ ${f}`);
    } else {
      failed += 1;
      console.log(`  ✗ ${f}`);
      for (const v of violations) console.log(`      · ${v}`);
    }
  }

  console.log(`\n${'─'.repeat(64)}`);
  console.log(
    `replay-safety cutoff: version >= ${REPLAY_SAFETY_FROM_VERSION} — ${gated} of ${files.length} file(s) checked, ${files.length - gated} grandfathered`,
  );
  if (failed === 0) {
    console.log(`✓ all ${gated} gated migration(s) replay-safe (self-test ${SELF_TEST_PROBES.length} controls)`);
    process.exit(0);
  }
  console.log(`✗ ${failed} gated migration(s) FAILED the replay-safety check`);
  process.exit(1);
}

if (require.main === module) main();

module.exports = {
  REPLAY_SAFETY_FROM_VERSION,
  sanitize,
  splitStatements,
  flatten,
  classifyStatement,
  replayViolations,
  isGated,
  versionOf,
  checkFile,
  selfTest,
};
