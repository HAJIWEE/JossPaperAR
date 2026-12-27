#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# RUN THE PR-3 SQL VERIFICATION AGAINST A REAL DATABASE
#
#   bash supabase/checks/run-sql-tests.sh                     # the linked project
#   bash supabase/checks/run-sql-tests.sh "postgresql://…"    # an explicit URL
#
# There is no local `psql` on the build machine and `supabase` CLI v2.119 has
# no `query` subcommand, so the client comes from a throwaway Postgres image.
# The connection string is read from `supabase/.temp/pooler-url` (written by
# `supabase link`, gitignored) — it is NEVER echoed.
#
# ON_ERROR_STOP makes the script exit non-zero the moment an assertion raises,
# which is what makes this usable as a gate.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
TESTS="$ROOT/supabase/tests"

DB_URL="${1:-}"
if [[ -z "$DB_URL" ]]; then
  if [[ -f "$ROOT/supabase/.temp/pooler-url" ]]; then
    DB_URL="$(cat "$ROOT/supabase/.temp/pooler-url")"
  else
    echo "✗ no connection string given and supabase/.temp/pooler-url is missing (run: supabase link --project-ref <ref>)" >&2
    exit 2
  fi
fi

# ── HOST REFUSAL — loopback host only, unless ALLOW_HOSTED_TESTS=1 ───────────
# The host is read from the last '@' to the next ':' or '/'; no scheme, an empty
# host, a multi-host authority, or a query-parameter override (host / hostaddr /
# service) is refused.
case "$DB_URL" in
  *://*) _url="${DB_URL#*://}" ;;
  *)     _url="" ;;
esac
if [[ -z "$_url" ]]; then
  echo "✗ cannot parse a host from the connection string — refusing to run" >&2
  echo "  pass postgresql://user:pw@host:port/db, or set ALLOW_HOSTED_TESTS=1 deliberately" >&2
  exit 2
fi
_authority="${_url%%[/?]*}"
if [[ "$_url" == *\?* ]]; then
  _query="${_url#*\?}"
  if [[ "$_query" == *%* ]]; then
    echo "✗ refusing a percent-encoded connection query string — it can hide a host override" >&2
    echo "  pass the host in the authority instead, or set ALLOW_HOSTED_TESTS=1 deliberately" >&2
    exit 2
  fi
  IFS='&' read -r -a _pairs <<< "$_query"
  for _pair in "${_pairs[@]}"; do
    _key="${_pair%%=*}"
    _key="${_key,,}"
    case "$_key" in
      host|hostaddr|service)
        echo "✗ refusing a '?${_key}=' query override — pass the host in the authority instead" >&2
        exit 2
        ;;
    esac
  done
fi
_hostport="${_authority##*@}"
if [[ "$_hostport" == *,* ]]; then
  echo "✗ refusing a multi-host connection string — one loopback host only" >&2
  exit 2
fi
if [[ "$_hostport" == \[* ]]; then
  DB_HOST="${_hostport%%]*}]"
else
  DB_HOST="${_hostport%%:*}"
fi
DB_HOST="${DB_HOST,,}"
case "$DB_HOST" in
  127.0.0.1|localhost|'[::1]'|::1)
    ;;
  *)
    if [[ "${ALLOW_HOSTED_TESTS:-0}" != "1" ]]; then
      echo "✗ refusing a NON-LOOPBACK database host (${DB_HOST:-<empty>}): the SQL suite writes, and" >&2
      echo "  retention_purges.sql / ai_budget.sql destroy real rows against a hosted database." >&2
      echo "  Use 127.0.0.1 / localhost, or set ALLOW_HOSTED_TESTS=1 deliberately." >&2
      exit 2
    fi
    echo "⚠ ALLOW_HOSTED_TESTS=1 — running the SQL suite against a NON-LOOPBACK host (${DB_HOST})" >&2
    ;;
esac

if ! command -v docker >/dev/null 2>&1; then
  echo "✗ docker is required (it supplies the psql client)" >&2
  exit 2
fi

shopt -s nullglob
FILES=("$TESTS"/*.sql)
if [[ ${#FILES[@]} -eq 0 ]]; then
  echo "· no SQL tests found in $TESTS — skipped"
  exit 0
fi

status=0
for f in "${FILES[@]}"; do
  echo "── $(basename "$f")"
  # -i so the file can be piped; -q quiet; ON_ERROR_STOP=1 fails fast
  # ⚠️ `--network host` IS REQUIRED, and its absence is a failure that reads like a
  # broken suite (measured 2026-10-08): without it the client container cannot reach a
  # database on the host's loopback, so EVERY file reports "Connection refused" while
  # the stack is perfectly healthy. It changes nothing for a remote pooler URL.
  if docker run --rm -i --network host -e PGPASSWORD_UNUSED=1 postgres:17 \
       psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f - < "$f"; then
    echo "   ✓ passed"
  else
    echo "   ✗ FAILED"
    status=1
  fi
done

if [[ $status -eq 0 ]]; then
  echo "✓ all SQL verification files passed"
else
  echo "✗ SQL verification FAILED"
fi
exit $status
