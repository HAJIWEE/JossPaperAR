#!/usr/bin/env bash
# LIVE PR-3 EXERCISE — part 2: the deployed Edge Functions, for real.
set -euo pipefail
REF=yercgevebxvtzkgctfai
URL="https://$REF.supabase.co"

# ── HOST REFUSAL — the hosted project is touched only with ALLOW_HOSTED_EXERCISE=1
if [[ "${ALLOW_HOSTED_EXERCISE:-0}" != "1" ]]; then
  echo "✗ refusing to run against the HOSTED project (https://$REF.supabase.co)" >&2
  echo "  these exercises create users and mutate hosted rows — set ALLOW_HOSTED_EXERCISE=1 deliberately" >&2
  exit 2
fi
# shellcheck source=harness-tmp.sh
source "$(dirname "$0")/harness-tmp.sh"
harness_tmp_require
# shellcheck disable=SC1091
source "$HARNESS_TMP/keys.env"
# shellcheck disable=SC1091
source "$HARNESS_TMP/user.env"

CLAN="${PR3_CLAN_ID:-3dc5f3ce-aa28-4d17-aee0-f7cebb64186d}"
CAPTURE="${PR3_CAPTURE_ID:-811387a7-512f-4f36-b80b-9fe5ba92149e}"

echo "── 5 · weekly-roll GATES ITSELF: a user JWT is refused"
curl -s -o "$HARNESS_TMP/wr-user.json" -w "   user JWT → HTTP %{http_code}\n" \
  -X POST "$URL/functions/v1/weekly-roll" \
  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN"
head -c 160 "$HARNESS_TMP/wr-user.json"; echo

echo "── 6 · weekly-roll accepts the SECRET key (the cron path) and reports honestly"
curl -s -o "$HARNESS_TMP/wr-secret.json" -w "   secret key → HTTP %{http_code}\n" \
  -X POST "$URL/functions/v1/weekly-roll" \
  -H "apikey: $SECRET" -H "Authorization: Bearer $SECRET"
cat "$HARNESS_TMP/wr-secret.json"; echo

echo "── 7 · award-service: THE BURN (server-derived band, real award)"
KEY="pr3-live-burn-0001"
curl -s -o "$HARNESS_TMP/burn1.json" -w "   POST /functions/v1/award-service → HTTP %{http_code}\n" \
  -X POST "$URL/functions/v1/award-service" \
  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -H "Idempotency-Key: $KEY" \
  -d '{"capture_id":"'"$CAPTURE"'","clan_id":"'"$CLAN"'","accuracy":0,"cell_hash":"pr3liveA"}'
cat "$HARNESS_TMP/burn1.json"; echo

echo "── 8 · the SAME key again: an offline replay must award ONCE"
curl -s -o "$HARNESS_TMP/burn2.json" -w "   replay → HTTP %{http_code}\n" \
  -X POST "$URL/functions/v1/award-service" \
  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -H "Idempotency-Key: $KEY" \
  -d '{"capture_id":"'"$CAPTURE"'","clan_id":"'"$CLAN"'","accuracy":0,"cell_hash":"pr3liveA"}'
cat "$HARNESS_TMP/burn2.json"; echo

echo "── 9 · a client-sent band is IGNORED (accuracy 200 must grade a miss)"
curl -s -o "$HARNESS_TMP/burn3.json" -w "   forged band → HTTP %{http_code}\n" \
  -X POST "$URL/functions/v1/award-service" \
  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -H "Idempotency-Key: pr3-live-burn-0002" \
  -d '{"capture_id":"'"$CAPTURE"'","clan_id":"'"$CLAN"'","accuracy":200,"band":"bullseye"}'
cat "$HARNESS_TMP/burn3.json"; echo

echo "── 10 · image size: the 300 KB bucket rule is enforced by the bucket itself"
ls -l "$HARNESS_TMP/pr3-live.jpg" 2>/dev/null | awk '{print "   test image bytes:", $5}'
