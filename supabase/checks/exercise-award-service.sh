#!/usr/bin/env bash
# LIVE PR-3 EXERCISE — award-service against the hosted project.
# Keys come from `supabase projects api-keys`; nothing is echoed.
# Scratch files live under HARNESS_TMP (0700, created by harness-tmp.sh).
set -euo pipefail
cd "$(dirname "$0")"

REF=yercgevebxvtzkgctfai
URL="https://$REF.supabase.co"

# ── HOST REFUSAL — the hosted project is touched only with ALLOW_HOSTED_EXERCISE=1
if [[ "${ALLOW_HOSTED_EXERCISE:-0}" != "1" ]]; then
  echo "✗ refusing to run against the HOSTED project (https://$REF.supabase.co)" >&2
  echo "  these exercises create users and mutate hosted rows — set ALLOW_HOSTED_EXERCISE=1 deliberately" >&2
  exit 2
fi

# shellcheck source=harness-tmp.sh
source ./harness-tmp.sh
harness_tmp_init
echo "HARNESS_TMP=$HARNESS_TMP  (0700; export it to reuse these files in exercise-functions.sh / exercise-cartoonize.sh)"

KEYS_JSON="${KEYS_JSON:-$HARNESS_TMP/keys.json}"
if [[ ! -f "$KEYS_JSON" ]]; then
  echo "✗ keys file not found: $KEYS_JSON" >&2
  echo "  create it with: npx supabase projects api-keys --project-ref $REF --output json > \"$KEYS_JSON\"" >&2
  echo "  then rerun with HARNESS_TMP=$HARNESS_TMP" >&2
  exit 2
fi

KEYS_JSON="$KEYS_JSON" node -e '
const a = require(process.env.KEYS_JSON);
const anon = a.find(k => k.name === "anon").api_key;
const svc  = a.find(k => k.name === "service_role").api_key;
const secret = a.find(k => k.name === "default" && String(k.api_key).startsWith("sb_secret_")).api_key;
require("fs").writeFileSync(process.env.HARNESS_TMP + "/keys.env", `ANON=${anon}\nSVC=${svc}\nSECRET=${secret}\n`);
'
# shellcheck disable=SC1091
source "$HARNESS_TMP/keys.env"

echo "── 1 · anonymous sign-in (ADR-004: a user burns before any signup wall)"
curl -s -X POST "$URL/auth/v1/signup" \
  -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d '{"data":{"source":"pr3-exercise"}}' > "$HARNESS_TMP/signup.json"
node -e '
const r = require(process.env.HARNESS_TMP + "/signup.json");
require("fs").writeFileSync(process.env.HARNESS_TMP + "/user.env", `PUID=${r.user.id}\nTOKEN=${r.access_token}\n`);
console.log("   user id:", r.user.id, "| is_anonymous:", r.user.is_anonymous, "| role:", r.user.role);
'
# shellcheck disable=SC1091
source "$HARNESS_TMP/user.env"

echo "── 2 · the money path is CLOSED to a signed-in client (submit_burn is service_role only)"
curl -s -o "$HARNESS_TMP/rpc-direct.json" -w "   POST /rest/v1/rpc/submit_burn → HTTP %{http_code}\n" \
  -X POST "$URL/rest/v1/rpc/submit_burn" \
  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"p_actor":"'"$PUID"'","p_payload":{},"p_idempotency_key":"pr3-direct-call"}'
head -c 200 "$HARNESS_TMP/rpc-direct.json"; echo

echo "── 3 · an authenticated client cannot write the ledger directly"
curl -s -o "$HARNESS_TMP/led.json" -w "   POST /rest/v1/ledger_events → HTTP %{http_code}\n" \
  -X POST "$URL/rest/v1/ledger_events" \
  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"user_id":"'"$PUID"'","seq":1,"currency":"tribute","type":"award","amount":999,"actor":"client"}'
head -c 200 "$HARNESS_TMP/led.json"; echo

echo "── 4 · anon (no session) reads 0 rows"
curl -s -o "$HARNESS_TMP/anon-read.json" -w "   GET /rest/v1/profiles → HTTP %{http_code}\n" \
  "$URL/rest/v1/profiles?select=user_id" -H "apikey: $ANON"
head -c 120 "$HARNESS_TMP/anon-read.json"; echo
