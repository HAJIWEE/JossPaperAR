# 19 · Build plan — services, API, environments & the setup split

**Date:** 2026-10-03 (Session 27) · **Jira:** SCRUM-54 (backend of record) · SCRUM-53 (slice) · SCRUM-56 (PM provisioning) · SCRUM-57 (repo bootstrap)
**Status:** ✅ **plan delivered** — PR-1, PR-2 and PR-3 shipped; **§12 is the running build log, newest first, to 2026-12-28.** This is the how-to-stand-it-up companion to the architecture.
**Depends on:** [[ADRs/ADR-001-option-a-expo-rn-supabase-hosted-ai|ADR-001]] (the locked stack) · [[07-system-architecture]] **v2.8 — authoritative for services + schema** · [[ADRs/ADR-002-path-c-describe-then-generate|ADR-002]] (Path C) · [[ADRs/ADR-003-non-ar-ar-mvp-ar-framework|ADR-003]] (non-AR AR) · [[ADRs/ADR-005-honest-client-caps-append-only-ledger|ADR-005]] · [[ADRs/ADR-007-privacy-minimal-windowed-one-tap|ADR-007]] · [[10-economy-spec]] · [[11-integrity-posture]] · [[13-privacy-and-retention]] · [[14-nfr-device-and-performance-targets]] · [[15-clan-model-and-book-of-tributes]] · [[18-mvp-scope-and-timeline]] (M1)
**Feeds:** SCRUM-54 · SCRUM-53 · **SCRUM-56** (what the PM provisions) · **SCRUM-57** (what I bootstrap) · [[07-system-architecture]] v2.9 (the tidy in §9)

> **In one line:** doc 07 says **what the system is**; this doc says **how to stand it up** — the service build order, the complete API surface, the three-ring dev environment, the exact package manifest for Expo SDK 57, and a clean line between **what I can build in this repo with no accounts** (§6.1) and **what you must provision** (§6.2).

---

## 1 · Scope, and the one rule every API below obeys

This doc **does not re-specify** services or schema — doc 07 §3 and §5 are authoritative and this plan is written against them. It answers the four questions the build actually starts with: *in what order do the pieces go up, what are the exact interfaces, where does each piece run, and who sets up what.*

**The boundary rule (doc 07 §2, ADR-005) — every interface below is drawn to preserve it:**

> **The client *asserts*. The server *decides*. Only `award-service` writes money.**

### ✅ Verified while planning (2026-10-03) — the ADR-002 pipeline is still live and still the same price

The endpoints named in [[ADRs/ADR-002-path-c-describe-then-generate|ADR-002]] were checked against fal.ai's live catalogue — five months after the spike:

| Stage | Endpoint (ADR-002) | Live? | Today's price | ADR-002's number |
|---|---|---|---|---|
| ① identify | `fal-ai/moondream2/visual-query` | ✅ **live** | **$0.01** / 1,000 chars | $0.01/query |
| ② generate | `fal-ai/nano-banana-2` (t2i) | ✅ **live** | **$0.08** / image | $0.080/image |
| fallback (edit path) | `fal-ai/nano-banana-2/edit` | ✅ **live** | $0.08 / image | $0.080/image |
| | | | **→ $0.09/picture** | **≈US$0.09/picture** ✅ |

**The cost model still holds exactly.** One observation, flagged not adopted: a newer **`google/nano-banana-2-lite`** exists and advertises *sub-2 s* latency (vs the spike's p50 ≈ 13 s) — but it bills per **"unit"**, not per image, so it is **not comparable** without its own micro-benchmark. Under ADR-002 the choice is locked; a re-benchmark is an **ADR-002 amendment candidate → §9.5**, never a silent swap.

---

## 2 · Service inventory & build order

Twelve services (doc 07 §3), re-cut by **when they can physically go up** and **what they need to exist first**.

| # | Service | Tech | Runs locally? | Account needed | Ticket | Build order |
|---|---|---|---|---|---|---|
| 1 | **App client shell** | Expo Router (RN + TS) | ✅ Expo Go | — | **SCRUM-57** | **1** |
| 2 | **Shared domain modules** (tokens · catalogue · aim · award) | pure TS | ✅ Node 22 | — | **SCRUM-57** | **1** |
| 3 | **Postgres + RLS** (slice subset) | Supabase / Postgres 15+ | ✅ **Docker present** | — | SCRUM-54 | 2 |
| 4 | **Auth** (anonymous first) | Supabase Auth | ✅ | — | SCRUM-54 | 2 |
| 5 | **Storage** (private buckets) | Supabase Storage | ✅ | — | SCRUM-54 | 2 |
| 6 | **`cartoonize-orchestrator`** | Deno (Edge Fn) | ✅ `functions serve` | fal.ai key | SCRUM-54 | **3** |
| 7 | **`award-service`** | Deno (Edge Fn) | ✅ | — | SCRUM-54 | **3** |
| 8 | **Hosted AI** (Path C) | fal.ai | ⚠️ cloud only | **fal.ai** | SCRUM-54 | 3 |
| 9 | **Realtime** (league channel) | Supabase Realtime | ✅ | — | SCRUM-11 | 5 |
| 10 | **`weekly-roll`** (cron) | Deno (Edge Fn) | ✅ | — | SCRUM-11 | 5 |
| 11 | **Ads SDK** | TBD | ❌ | — | **post-ADR-008** | deferred |
| 12 | **Analytics** (opt-in) | TBD | ❌ | — | later | deferred |

**Read the "Account needed" column:** services **1–7 and 9–10 need no account at all** — they run on Docker + Node, both already on the machine. The **only** account that gates the slice is **fal.ai** (service 8), and even that is only needed for the *live call*, not for writing, typing or testing the code.

---
## 3 · The API contract

Four interface kinds: **2 HTTP Edge Functions + 1 cron**, **Postgres RPCs**, **Storage paths**, **1 Realtime channel** — plus client-only modules that need no server at all. Signatures follow doc 07 §4 exactly; this section makes them **callable** (exact names, bodies, idempotency, who decides).

### 3.1 Edge Functions (HTTP, via `supabase.functions.invoke`)

| # | Function | Call | Auth | Body | Idempotent on | Returns |
|---|---|---|---|---|---|---|
| F1 | **`cartoonize-orchestrator`** | `POST /functions/v1/cartoonize-orchestrator` | user JWT | `{ capture_id }` | `capture_id` (one job per capture) | `{ job_id, status: 'queued'\|'styled'\|'rejected', styled_path? }` |
| F2 | **`award-service`** | `POST /functions/v1/award-service` | user JWT | `{ capture_id \| item_code, ancestor_id?, accuracy, cell_hash?, client_time }` + `Idempotency-Key` header | `idempotency_key` (UNIQUE → replay-safe) | the **reward receipt**: `{ band, award, new_ground, streak_day, tribute_balance, idempotent_replay }` |
| F3 | **`weekly-roll`** | cron (`pg_cron` / scheduled) | service role | — | `week_id` (one roll per week) | writes `weekly_rolls`; no client caller |
| F4 | **`verify-play-purchase`** | `POST /functions/v1/verify-play-purchase` | user JWT | `{ purchaseToken, productId }` | the Play purchase token (`play_purchases.purchase_token_digest` UNIQUE) | the **grant receipt**: `{ granted, idempotent_replay, product_id, kind, consumable, credits_granted, items_granted, order_id, purchase_time, credit_balance, acknowledged, consumed }` |
| F5 | **`play-rtdn`** | `POST /functions/v1/play-rtdn` | Google OIDC bearer (`verify_jwt = false`; `aud` = `PLAY_RTDN_AUDIENCE`, `email` = `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL`, RS256 against Google's JWKS) | the Pub/Sub push envelope `{ message: { data, messageId, publishTime }, subscription }` → base64 `DeveloperNotification` | the Play purchase token (`play_revocations.purchase_token_digest` UNIQUE) | `{ recorded, outcome }` · `{ ignored }` · `{ test: true }` — 200; a DB failure 500 |
| F6 | **`play-voided-sweep`** | `POST /functions/v1/play-voided-sweep` (cron `play-voided-sweep`, `30 3 * * *` UTC) | a Supabase secret key OR the Vault token `play_voided_sweep_token` (`verify_jwt = false`) | `{}` | the Play purchase token (`play_revocations.purchase_token_digest` UNIQUE) | the run counts `{ examined, recorded, duplicate, clawed_back, no_grant_found, refused, skipped, failed, pages }` |

**F2 is the only writer of award money** (tribute). **F4 is the cash-rail writer** (SCRUM-285): it verifies the Play purchase
with the Google Play Developer API (`androidpublisher` v3 `purchases.products.get`, package `app.josspaperar`) and grants
through the service_role-only `grant_play_purchase` RPC — a `credit` / `topup` ledger row for a credit bundle, or an
`inventory` grant for an offering/decoration. No client path writes `ledger_events`, `inventory` or `play_purchases`.

**F5 / F6 are the refund rail** (SCRUM-309, decision SCRUM-311): **neither has a client caller**. `play-rtdn` is the Google
Cloud Pub/Sub push receiver (OIDC-verified in `_shared/googleoidc.ts` — RS256 via WebCrypto, Google JWKS cached ≤ 1 h with a
refetch on an unknown `kid`, `iss`, `aud`, `email`, `email_verified` and `exp` with ≤ 5 min skew; missing env → 503
`rtdn_not_configured`, bad token → 401 `rtdn_unauthorized`) and `play-voided-sweep` is the `voidedpurchases.list` floor that
catches a refund whose RTDN was missed. Both record through the one service_role RPC `record_play_revocation`, keyed on the
same SHA-256 purchase-token digest. No client path writes `play_revocations`; a user may SELECT their own rows only (RLS).

### 3.2 Postgres RPCs (`supabase.rpc(...)`)

| RPC | Caller | Purpose | Client *asserts* | Server *decides* |
|---|---|---|---|---|
| `request_cartoonize(capture_id)` | app | quota gate → insert `cartoonize_jobs` | which capture | **quota open?** · day rollover · job insert |
| `submit_burn(payload, idempotency_key)` | app | the burn + award transaction | `accuracy` · `cell_hash` · `client_time` | **band (derived from `accuracy`)** · award · clamp `0…1,650` · streak · new-ground · decay tick |
| `get_league_board()` | app | the board | — | ranking = `SUM(weekly tribute)` per cohort |
| `preview_clan(code)` | app | resolve an invite → preview card | the code | whether it resolves; **never ancestor names before joining** (13 §4) |
| `join_clan(code)` | app | join instantly (no approval queue) | the code | membership + role · rate limit |
| `create_clan(name)` | app | found a clan → head | the name | id · `code` generation · `ancestor_cap = 10` |
| `reroll_clan_code(clan_id)` | head | rotate the invite capability | — | head check · new 8-char code |
| `save_ancestor(...)` | app | add/edit a tablet | `surname` · `given_name` · `relationship` | **clan cap** (`clans.ancestor_cap`) · slot |
| `purchase_item(item_code, idempotency_key)` | app | spend store points | the **intent** | **price re-read from code constants** (a tampered client cannot set its own price) |
| `equip_decoration(slot, item_code)` | app | place a decoration | slot + item | ownership · **one-set-per-category** (S14k) · 6-slot grid |
| `begin_play_purchase(actor, product_id, token?)` | verify-play-purchase (service role) | cash-rail pre-flight + replay lookup | — | **replay?** (same account + product → recorded receipt, no rate limit) · **product in `play_products`?** · per-user rate limit 6/min |
| `grant_play_purchase(actor, product_id, token, order_id, purchase_time)` | verify-play-purchase (service role) | the idempotent entitlement grant | — | **replay?** · product price/kind from `play_products` · rate limit · credits `topup` row or inventory grant |
| `consume_play_purchase(actor, token)` | verify-play-purchase (service role) | record the consumption timestamp (and `acknowledged_at`) | — | own row only · idempotent · consumable products only |
| `ack_play_purchase(actor, token)` | verify-play-purchase (service role) | record the acknowledgement timestamp (permanent unlocks) | — | own row only · idempotent |
| `record_play_revocation(token, source, event_id, order_id, voided_time, voided_reason, voided_source, refund_type, product_type)` | play-rtdn · play-voided-sweep (service role) | record one refund/revocation and apply the SCRUM-311 claw-back | — | **already revoked?** (no-op) · **grant found?** (`no_grant_found` otherwise) · credits clawed back to the unspent balance (floor 0, no ledger row when 0) · purchased item copies removed (floor 0) |
| `play_voided_sweep_token_ok(token)` | play-voided-sweep (service role) | the sweep's Vault token gate | — | SHA-256 digest match against Vault `play_voided_sweep_token` · fails closed |
| `delete_my_data()` | app | the one-tap delete (ADR-007) | — | cascade + tombstone (`cohort_members.user_id → NULL`) |

### 3.3 Storage — private buckets, signed URLs only

```
captures/{user_id}/{capture_id}.jpg     raw photo   · ≤300 KB · 7-day retention (13 §2)
styled/{user_id}/{capture_id}.webp      styled D    · ≤150 KB sprite (14 §3) · ⚠️ WebP, not PNG
```

> ⚠️ **The sprite is WebP, not PNG — measured 2026-10-04 (PR-3).** The first REAL
> Path C run produced a **1,326,732-byte** 1K PNG against 14 §3's 150 KB budget,
> while the same prompt at the same 1K resolution in **WebP is 50,900 bytes**.
> WebP carries alpha (the sprite needs it) and Android decodes it natively; the
> alternative (a resize/quantise stage) needs an image library the Deno Edge
> runtime does not ship. The `styled` bucket therefore allows **both** MIME types
> (`20261004095500_styled_bucket_webp.sql`), and `check:pathc` guards the choice.

> ✅ **Resolved — doc 07 v2.9.** §3 previously implied a `tributes` bucket, but [[15-clan-model-and-book-of-tributes]] §7 gives the Book of Tributes **no image**. The bucket is now removed from the architecture; **do not create it.** Fewer privacy surfaces is strictly better (13 §4).

### 3.4 Realtime

| Channel | Payload | Why | Fallback |
|---|---|---|---|
| `league:{cohort_id}` | re-rank tick after a burn | "the board re-ranks live" | **the DB query is authoritative** — the channel is a hint; a dropped socket must never corrupt state |

### 3.5 Client-only modules (no server, no cost, works offline)

| Module | Does | Why it is client-side |
|---|---|---|
| **Invite link + QR encode** | `react-native-qrcode-svg` from the cached `code` | zero cost/latency · works offline · the code leaves the device only via the share action the user chose (07 §4.6) |
| **Deep-link parse** | `expo-linking` → if first-run is incomplete, **hold the invite** and apply it after | invites arrive from outside the app (07 §4.6) |
| **Aim band derivation** | `deriveBand(accuracy)` — instant feedback on the throw | the *feel* must be instant; **the server re-derives the authoritative band** on submit |
| **Offline queue** | `expo-sqlite` + `idempotency_key` | cross-day durability is a **requirement** (14 N6), not a nicety |

### 3.6 The trust boundary, in one table

| Value | Client | Server |
|---|---|---|
| `accuracy` (the throw) | **asserts**, and cannot be verified | accepts **with caps** → derives the band; **the client never sends `band`** (ADR-005) |
| `band` | display only | **derived** |
| `award` | display only | **computed**, clamped `0…1,650`, then ledgered |
| **price / base_value** | displays from code constants | **re-reads** from code constants |
| quota · streak · new-ground | displays the last known | **recomputes** |
| `cell_hash` | asserts a coarse cell | accepts; stores **the cell only — never a trail** (13) |
## 4 · Development environments — three rings

Three rings, so the daily loop never waits on the cloud and the cloud never gets used for what Docker can do locally.

```
 RING 1 · LOCAL (daily loop, Fedora 44)          ← 95% of the work happens here
   Node 22.23 ✅ · npm 10.9 ✅ · Docker 29.8 ✅ · Supabase CLI ❌ · Android SDK/emulator ❌
   Postgres + Auth + Storage + Edge runtime all local, in Docker.  No account. No network. No cost.
        │
 RING 2 · DEVICE (proof it runs on real glass)
   Expo Go  (the slice — no native modules, by ADR-003)  →  dev build when a native module lands
   Android emulator (KVM) for speed  ·  the Tier-F device (SCRUM-52) for truth
        │
 RING 3 · CLOUD (shared state + the only metered spend)
   Supabase hosted (free)  ·  fal.ai (metered AI)  ·  EAS (free builds)  ·  Play Console ($25, at submission)
```

### 4.1 Ring 1 — what is *already on this machine* (checked 2026-10-03)

| Tool | State | Note |
|---|---|---|
| **Node** | ✅ **v22.23.1** | SDK 57's floor is **22.13.x** — satisfied. *(the README's "≥ 20" is now wrong → §9.4)* |
| **npm** | ✅ 10.9.8 | the repo uses npm (`package-lock.json`) |
| **Docker** | ✅ **29.8.1** | **this is the big one** — the whole local Supabase stack runs on it, so services 3–7 need no account |
| **Java** | ✅ 25 | needed for Android builds; **Android SDK + emulator still missing** |
| **Supabase CLI** | ❌ **not installed** | the single missing local tool → §6.2 item 3 |
| **Android SDK / emulator (KVM)** | ❌ | optional if the physical device lands first (SCRUM-52) |

**The daily loop, once the CLI is in:**
```bash
supabase start                 # Postgres + Auth + Storage + Studio + Edge runtime, in Docker
supabase db reset              # re-apply migrations + seed.sql from scratch (repeatable, safe)
supabase functions serve       # Deno runtime, with secrets from supabase/.env.local
npx expo start                 # the app, against the LOCAL backend
```
`EXPO_PUBLIC_API_BASE_URL=http://localhost:54321` (already sketched in `.env.example`) is what points the app at Ring 1 instead of Ring 3.

> ⚠️ **An Android emulator reaches the host's local Supabase at `10.0.2.2`, not `localhost`.** A physical device needs the host's LAN IP. Worth knowing before the first confusing *"network request failed"*.

### 4.2 Ring 2 — the device loop

- **Expo Go carries the entire slice.** ADR-003 (non-AR AR) means **no native module is needed** — `expo-camera` + RN views ship in Expo Go. That is a deliberate scheduling advantage: the slice can be demoed on a real phone *before* a dev build exists.
- A **development build** (`npx expo run:android` locally with the Android SDK, or `eas build --profile development`) is required the moment a module outside Expo Go's bundled set lands. None is planned for the slice.
- **The Tier-F device is the truth; the emulator is only speed.** N1: no milestone completes without a run on the named device.

### 4.3 Ring 3 — cloud services, and the *only* two that bill

> ✅ **Provisioned 2026-10-03 (PM decisions).** Project `yercgevebxvtzkgctfai` ("HAJIWEE's Project") · region **`ap-southeast-1` (Singapore)** ✅ as recommended · **Postgres 17.11** · `ACTIVE_HEALTHY`. CLI **v2.119.0** logged in. Package id **`app.josspaperar`** ✅ → `app.json`.

| Service | Tier | Bills? | Gates |
|---|---|---|---|
| **Supabase hosted** | free | no (until scale) | the slice's persist step + anything shared |
| **fal.ai** | metered | ⚠️ **yes — ≈$0.09/picture** | the live Path C call — **the only real spend in the MVP** |
| **EAS** | free tier | no | cloud Android builds; iOS later |
| **Play Console** | $25 once | no (one-off) | submission only — **not now** |

**What the live project already tells us (checked via MCP):**

- **`pg_cron` is available** (1.6.4, not yet installed) → `weekly-roll` has its scheduler (07 §4.4). **Enable it in a migration.**
- **`pgtap` is available** → SQL-level tests for the ledger/RLS rules are possible without adding a dependency.
- **`postgis` is available — and we must not use it.** The location model is a **coarse geohash cell with no coordinates and no trail** (13 §2). PostGIS would make raw-geometry storage one line away; its presence is not a reason. A deliberate non-use, worth stating.
- **`pg_partman`** is available if `ledger_events` ever needs time partitioning (not at alpha).
- Postgres is **17**, not 15 — everything in doc 07 §5 is unaffected.

### 4.4 Environment variable matrix

| Variable | Lives in | Ring 1 (local) | Ring 3 (cloud) | Secret? |
|---|---|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | app bundle | `http://localhost:54321` | project URL | no (public) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | app bundle | local anon key | **publishable key** (`sb_publishable_…`) | **no — RLS is what protects it** |
| `EXPO_PUBLIC_API_BASE_URL` | app | optional override | unused | no |
| `FAL_KEY` | **Edge Fn secrets only** | `supabase/functions/.env` | `supabase secrets set --env-file …` | 🔴 **yes — never in the bundle** |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | **Edge Fn secrets only** | `supabase/functions/.env` *(for `functions serve` — add the single line locally, never commit it)* | `supabase secrets set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=@service-account.json` | 🔴 **yes — never in the bundle, never in git** |
| `PLAY_RTDN_AUDIENCE` | **Edge Fn secrets only** | `supabase/functions/.env` *(single line, never commit)* | `supabase secrets set PLAY_RTDN_AUDIENCE=…` | no (an audience string) — paired with the email it is the OIDC gate |
| `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL` | **Edge Fn secrets only** | `supabase/functions/.env` | `supabase secrets set PLAY_RTDN_SERVICE_ACCOUNT_EMAIL=…` | no — the service-account address the Pub/Sub push subscription signs its OIDC token with |

**`PLAY_RTDN_AUDIENCE` + `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL` (SCRUM-309)** are the two expectations `play-rtdn` verifies the Google
OIDC bearer token against (`_shared/env.ts: playRtdnConfig()`); either missing → **503 `rtdn_not_configured`**, a token that
fails any check → **401 `rtdn_unauthorized`**. **The sweep's credentials are NOT env vars** — they live in Vault and are read by
the pg_cron job at call time: `play_voided_sweep_url` (the function's full URL) and `play_voided_sweep_token` (a random
token compared inside Postgres by `play_voided_sweep_token_ok()`). Seeded once per environment out of band; deleting either row
disables the sweep without touching the schedule.

**`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (SCRUM-285)** is the raw service-account JSON for the Google Play Developer API
(a Play Console → *Users & permissions* service account with app access to `app.josspaperar` and the
*View financial data* permission — the `androidpublisher` scope). The value is read inside the
`verify-play-purchase` Edge Function only (`_shared/env.ts: playServiceAccountJson()`) and is never logged or returned.
**Provisioning the credential and the `supabase secrets set` step is a USER handoff** — see §12.64.

**⚠️ Two corrections (2026-10-03, checked against the official docs):**

1. **`SUPABASE_SERVICE_ROLE_KEY` is NOT ours to set.** Supabase **injects** these into every Edge Function automatically, and any name starting with `SUPABASE_` is **reserved**:
   `SUPABASE_URL` · `SUPABASE_DB_URL` · `SUPABASE_JWKS` · **`SUPABASE_PUBLISHABLE_KEYS`** (JSON dict — RLS applies) · **`SUPABASE_SECRET_KEYS`** (JSON dict — **bypasses RLS**); *legacy:* `SUPABASE_ANON_KEY` · `SUPABASE_SERVICE_ROLE_KEY`.
   Earlier revisions of this doc told the PM to *"put the service-role key into Edge secrets"*. **That was wrong, and it was unnecessary work** — a function just reads `SUPABASE_SECRET_KEYS['default']` (or the legacy var) with zero setup.
2. **Modern keys replace the legacy pair.** Supabase now issues **publishable** (`sb_publishable_…` — client-safe, replaces `anon`) and **secret** (`sb_secret_…` — bypasses RLS, replaces `service_role`); the legacy two keep working until end-2026. **This project uses the publishable key from day one** — it rotates independently and carries no legacy baggage. The `sb_secret_…` key is server-only: **never committed, never pasted into chat, never in the bundle.**

**The local-vs-hosted split:**

| Where | File | Loaded by |
|---|---|---|
| **Local** Edge Functions | `supabase/functions/.env` *(gitignored)* | automatically by `supabase start` / `functions serve` (or `--env-file`) |
| **Hosted** Edge Functions | *(no file ships)* | `supabase secrets set --env-file supabase/functions/.env` |
| **The app** | `.env` at the repo root *(gitignored)* | Expo — **only `EXPO_PUBLIC_*` reaches the bundle** |

Both real `.env` files are gitignored; the `.env.example` templates are committed. **Neither real file may ever be committed** — the one rule the build must not weaken.

---
## 5 · Dependency manifest — exact, for Expo SDK 57

Installed with **`npx expo install`** (never `npm install` for Expo-namespaced packages — it resolves the SDK-compatible version). SDK 57 = **React Native 0.86 · React 19.2.3 · compileSdk/targetSdk 36 · Android 7+**.

### 5.1 App runtime

```bash
# navigation & shell — expo-router is file-based; routes live in src/app/ (AGENTS.md)
npx expo install expo-router react-native-safe-area-context react-native-screens \
                 expo-linking expo-constants expo-status-bar

# the ritual (ADR-003 + 14 §3)
npx expo install expo-camera expo-image-manipulator expo-image expo-haptics

# offline durability + secure session (14 N6)
npx expo install expo-sqlite expo-secure-store expo-crypto

# i18n (EN / 中文), fonts, splash, app metadata
npx expo install expo-localization expo-font expo-splash-screen expo-application expo-file-system

# backend + the throw's animation
npm i @supabase/supabase-js
npx expo install @react-native-community/netinfo react-native-reanimated react-native-gesture-handler

# invite QR (07 §4.6 — client-side encode)
npx expo install react-native-svg && npm i react-native-qrcode-svg

# tiny i18n runtime
npm i i18n-js
```

### 5.2 Edge Functions (Deno runtime — `supabase/functions/*/index.ts`)

| Package | Why |
|---|---|
| `@supabase/supabase-js` | the service-role client inside the function |
| `@fal-ai/client` | **Path C** — `moondream2` identify → `nano-banana-2` t2i (ADR-002) |
| `zod` | validate the model's JSON **before it drives a prompt** (the `validate` stage in 07 §4.2) |

### 5.3 Dev & test — stay dependency-free where possible

The CI habit is **plain Node scripts with no `npm install`** (`.github/workflows/ci.yml`, design-system job). The domain logic is *pure TypeScript*, so the slice's **T2 headless acceptance test** keeps that property: run the aim/award checks directly with **Node 22's built-in type stripping** — no Jest, no tsx, no install. `jest-expo` is only worth adding if RN *component* tests become necessary; it is **not** needed for the slice.

### 5.4 ⚠️ Four traps to verify at install time — **do not trust memory** (AGENTS.md)

| # | Trap | What to do |
|---|---|---|
| **T1** | **Reanimated's Babel plugin moved.** v3 used `react-native-reanimated/plugin`; v4 moved worklets to **`react-native-worklets/plugin`** | read the installed major, then set `babel.config.js` to match. A wrong plugin fails **silently at runtime**, not at build |
| **T2** | **`expo-secure-store` has a value-size limit** (~2 KB) | a Supabase JWT can exceed it → use the documented split-storage pattern (small key in SecureStore, bulk in AsyncStorage) as the auth storage adapter |
| **T3** | **Supabase + React Native `URL` polyfill** | historically `react-native-url-polyfill/auto` is required; RN 0.86 may have a native `URL`. Check the *current* Supabase RN guide, not memory |
| **T4** | **`expo-file-system` vs `expo-file-system (legacy)`** — SDK 57 ships both | import from the **current** package; the legacy API is a trap in a new build |

---
## 6 · The setup split — what I build vs what you provision

### 6.1 What I build — **no account, no secret, no spend** (SCRUM-57 + the first half of SCRUM-54)

| # | Work item | Deliverable | Needs |
|---|---|---|---|
| **A** | **App shell** | `expo-router` skeleton: `src/app/_layout.tsx` + typed routes for Home · Capture · Burn · Reward; **replaces the `App.tsx` placeholder** | — |
| **B** | **Theme bridge** | `src/theme/tokens.ts` — the RN mirror of `design-system/tokens.css` (brand · `-text` · `-on` · disc tokens, type scale, spacing). **One source of truth:** the CSS belongs to the design file, the TS to the build, and a check asserts they agree | — |
| **C** | **Domain modules** (pure TS) | `src/domain/`: `catalogue.ts` (offerings + decorations, `base_value = 1.2 × price`) · `aim.ts` (**the four art-derived bands**) · `award.ts` (`400 × band × ground + 50`, clamp `0…1,650`) · `quota.ts` · `currency.ts` | — |
| **D** | **The acceptance test** | `node`-runnable checks for **aim bands + award maths + the wallet invariant** — the T2 harness *and* the SCRUM-53 acceptance test | — |
| **E** | **Local backend** | `supabase/config.toml` · `migrations/` for the **slice subset** (`profiles` · `clans` · `clan_members` · `ancestors` · `captures` · `cartoonize_jobs` · `burns` · `ledger_events` · `quotas` · `streaks` · `rate_counters` · `consent_records`) **with RLS on every table** · `seed.sql` | Docker ✅ |
| **F** | **The three Edge Functions** | `cartoonize-orchestrator` (Path C + zod validate + cost/latency recording) · `award-service` (**the only money writer**) · `weekly-roll` (stub) | — *(a live call needs the fal key)* |
| **G** | **The RPCs** | the SQL functions in §3.2 — `submit_burn` first, it is the slice's spine | — |
| **H** | **Client libs** | `supabase.ts` (client + auth storage adapter) · `queue.ts` (expo-sqlite, cross-day) · `idempotency.ts` · `invites.ts` (link + QR) · `i18n.ts` (EN/中文) | — |
| **I** | **CI expansion** | add `expo lint` + the domain tests + `supabase db lint` to `.github/workflows/ci.yml` | — |
| **J** | **Docs** | README + CONTRIBUTING build section: the exact commands above, the 3 rings, the env matrix | — |

**Everything in A–J is writable today, on this machine, with zero accounts.** The only parts that cannot be *verified* without accounts are the **live fal.ai call** (F) and the **hosted deploy** (E in Ring 3).

### 6.2 What **you** must provision — the PM action list (filed as **SCRUM-56**)

| # | Item | Why | Cost | Blocks |
|---|---|---|---|---|
| ~~**1**~~ ✅ | **Supabase project** — **done 2026-10-03**: `yercgevebxvtzkgctfai` ("HAJIWEE's Project") | Ring 3 — the slice's persist step and anything shared | **free** | ~~PR-3 · PR-4 · the M1 device run~~ **unblocked** — *still need: the anon key into `.env` + the service-role key into Edge secrets* |
| **2** | **fal.ai account + API key + a small credit top-up** | **Path C — the only metered spend.** ≈$0.09/picture → **US$10 ≈ 110 pictures**, ample for the slice | **~US$10** | the live cartoonize call |
| ~~**3**~~ ✅ | **Supabase CLI login** — **done 2026-10-03**: CLI **v2.119.0** at `/usr/local/bin/supabase`, logged in (verified: `supabase projects list` sees the project) | Ring 1 — `supabase start` / `db reset` / `functions serve` | free | ~~the local backend loop~~ **unblocked** |
| **4** | **EAS login** — `npx eas-cli login`, same interactive reason | cloud Android builds; the iOS-later path | free | ⚠️ **`eas.json` now ships** (`development` · `preview` · `production` — Expo's documented default, asserted by `check:links`); **only the interactive login remains**, and it is the last item on this list that blocks anything |
| **5** | **Android SDK + emulator (KVM)** *or* the **Tier-F device** (SCRUM-52) | Ring 2 — emulator for speed, **device for truth** (N1) | free / ~S$100–150 | the M1 device run |
| ~~**6**~~ ✅ | **A domain for invite deep links** — **registered 2026-10-10 · SERVING 2026-10-11**: `josspaperar.app` via **Cloudflare Registrar** (renews **2027-10-10**), served by a Cloudflare **Worker built from this repo**. Live and measured: both `.well-known` files return **200 + `application/json` + `redirects=0`**, and `/join/{CODE}` returns **302** → the Play listing. ⚠️ **The renewal is now an operational item** — if it lapses, every shared QR dies silently. | App/Universal Links, so a QR invite survives the app not being installed | ~S$15/yr | **`SCRUM-89`** — see `public/.well-known/README.md` |
| ~~**7**~~ ✅ | **Android package id** — **decided 2026-10-03: `app.josspaperar`** → set in `app.json` (`android.package`; `ios.bundleIdentifier` carries the same reverse-DNS as the natural pairing — trivially changeable while iOS is deferred) | baked into `app.json` + EAS; **painful to change after the first Play upload** | free | EAS build config — **resolved before any build** |
| ~~**8**~~ ✅ | **Supabase region** — **decided 2026-10-03: `ap-southeast-1` (Singapore)**, and the live project is already there | SEA latency; awkward to change later | free | project creation — **resolved** |
| **9** | **GitHub repo secrets** *(optional)* | lets CI run DB lint against a throwaway project | free | nice-to-have |
| **10** | **Google Play Console** — **defer** | submission only | $25 | M4 — not now |
| ~~**11**~~ ✅ | **Anonymous sign-ins on the hosted project** — Dashboard → Authentication → Providers. **Set 2026-10-03 (S27c) and VERIFIED by a real sign-in.** | **ADR-004** locks anonymous device identity first, so a user burns *before* any signup wall. Locally this is `enable_anonymous_sign_ins = true` in `config.toml` (the `supabase init` default is `false` and contradicts the ADR) — on the hosted project it is a Dashboard toggle with **no** migration/SQL equivalent. **Verified:** `POST /auth/v1/signup` → **HTTP 200**, `is_anonymous: true`, `role: authenticated`, a full session issued | free | - |
| **12** | **Hosted email delivery** — **Auth → SMTP** (Google Workspace: `smtp.gmail.com:587` + an App Password, or `smtp-relay.gmail.com`), **paste the two `{{ .Token }}` templates**, **`Secure email change` = OFF** (`double_confirm_changes=false`), raise the email rate limit | **`SCRUM-215`** — the account's 6-digit code is emailed, and the built-in mailer **refuses non-team addresses** + caps at `over_email_send_rate_limit` (measured) | **free** (Workspace already held) | the account screen's sign-up/sign-in success path · runbook = [[24-hosted-email-delivery-runbook\|doc 24]] · ticket **`SCRUM-222`** |


> **All three one-time decisions that are expensive to reverse are now made — #7 package id · #8 region · #6 domain (registered 2026-10-10).** ✅ The rest are logins.

### 6.3 What unblocks what

```
   ┌── YOU ─────────────────────────────────────────────────────┐
   │ ✅ #3 supabase CLI login ────▶ local backend loop ─────────┼──▶ E · F · G (I write, you run)
   │ ✅ #1 Supabase project ──────▶ Ring 3 persist ─────────────┼──▶ PR-3 · PR-4 · M1 device run
   │ ⬜ #2 fal.ai key ────────────▶ live Path C call ───────────┼──▶ the slice's cartoonize step
   │ ⬜ #5 device / emulator ─────▶ Ring 2 ─────────────────────┼──▶ N1 device verification
   │ ✅ #7/#8/#6 decided ─────────▶ config ─────────────────────┼──▶ SCRUM-89 · EAS
   └────────────────────────────────────────────────────────────┘
        ✅ = provisioned (2026-10-03; #6 re-dated 2026-10-10).   Still open: #2 fal.ai · #5 device.

   ┌── ME — no dependencies at all ─────────────────────────────┐
   │ A · B · C · D · E(migrations) · F · G · H · I · J ─────────┼──▶ PR-1 ✅ shipped
   └────────────────────────────────────────────────────────────┘
```

**Since the CLI is live, PR-2 (SCRUM-54a) is now fully executable** — not just writable. **One PM step still needed to deploy to the hosted project:** `supabase link --project-ref yercgevebxvtzkgctfai` asks for the **database password** (or set `SUPABASE_DB_PASSWORD`). Local `supabase start` needs no linking at all — Docker is enough. *(The anon key also has to reach `.env`; the service-role key must go only into Edge secrets — never the bundle, never chat.)*

**The critical insight: the entire first PR needs nothing from you.** PR-1 (SCRUM-57) is shell + theme + domain modules + tests + CI — pure repo work, and it is the piece that makes everything after it fast.

---
## 7 · Target repo layout

Single repo (SCRUM-15's decision), app at the root, backend alongside it. **Routes in `src/app/`; everything else outside it** (AGENTS.md).

```
JossPaperAR/
├── src/
│   ├── app/                    # ← expo-router: every file here IS a screen
│   │   ├── _layout.tsx         #   root navigator · providers · i18n · auth gate
│   │   ├── index.tsx           #   boot → first-run fork
│   │   ├── (onboarding)/       #   0b permissions · 0b3 privacy · 0d clan fork
│   │   ├── (ritual)/           #   capture · burn · reward      ← the slice
│   │   ├── home.tsx            #   the shrine
│   │   └── (clan)/             #   clan · invite · join
│   ├── components/             # reusable UI (the ≥44 px hit-rect habit lives here)
│   ├── theme/                  # tokens.ts (mirror of design-system/tokens.css) · type.ts
│   ├── domain/                 # PURE TS — no React, no network
│   │   ├── catalogue.ts        #   offerings + decorations (base_value = 1.2 × price)
│   │   ├── aim.ts              #   the four art-derived bands
│   │   ├── award.ts            #   400 × band × ground + 50, clamp 0…1,650
│   │   ├── quota.ts            #   10 photo / 20 store per day, per user
│   │   └── __checks__/         #   the T2 acceptance tests (plain node, no deps)
│   ├── features/               # feature-scoped UI + hooks (capture/ burn/ clan/ league/)
│   └── lib/                    # supabase.ts · queue.ts · idempotency.ts · invites.ts · i18n.ts
├── supabase/
│   ├── config.toml
│   ├── migrations/             # RLS on every table — the rule, not an afterthought
│   ├── functions/
│   │   ├── cartoonize-orchestrator/index.ts
│   │   ├── award-service/index.ts
│   │   └── weekly-roll/index.ts
│   └── seed.sql
├── design-system/              # ✅ exists — tokens.css · responsive.css + the CI checks
├── AppDesignConceptBoard/      # ✅ exists — the specs (01–19) + ADRs
├── spike/                      # ✅ exists — the Path C results
├── .github/workflows/ci.yml    # ✅ exists — to be extended (item I)
└── .env.example                # ✅ exists — to be extended with the §4.4 matrix
```

**Why `domain/` is separate and pure:** it is the part that carries the **acceptance test** (the aim bands), it must be testable with zero dependencies, and keeping React out of it is what makes the server able to reuse the *same* constants (doc 07 §5.1.6 — *the catalogue is code, and the server re-reads it*).

---

## 8 · Build sequence — the next four PRs

| PR | Ticket | Contents | Needs you? | Gate it clears |
|---|---|---|---|---|
| **PR-1** | **SCRUM-57** | shell (A) · theme (B) · domain (C) · tests (D) · CI (I) · docs (J) | ❌ **nothing** | the repo can carry real code |
| **PR-2** | SCRUM-54a | `supabase/config.toml` + migrations + RLS + seed (E) | #3 *(to *run* it)* | the local backend loop |
| **PR-3** | SCRUM-54b | Edge Functions (F) + RPCs (G) + client libs (H) | #1 · #2 *(to call them)* | **G3 — the backend of record** | ✅ **shipped 2026-10-04** — 6 migrations · 3 functions · 5 client libs · Path C lock guard · a live SQL verification. See **§12** for what building it found. |
| **PR-4** | **SCRUM-53** | the ritual screens wired end-to-end | #1 · #2 · #5 | **G2 + M1 — the slice runs on glass** |

**PR-2 through PR-4 can all be *written* before any account exists** — the accounts are needed to *run* them, and only PR-4's device run is genuinely gated by hardware.

### The slice's own definition of done (unchanged — doc 17 §2)

> **The four aim bands grade true** on a real touchscreen — 正中 ±14.55 ×2.0 · 虔誠 ±39.40 ×1.5 · 擦邊 ±96.97 ×1.0 · 偏失 ×0. **Not fps.** Plus: award written only by `award-service`; replaying an `idempotency_key` awards once; the three failure paths honest.

---

## 9 · Inconsistencies found in doc 07 while planning this

Found by mapping the build against the architecture. **Items 1–3 were fixed in this session → doc 07 is now v2.9** (item 4 was fixed in the same PR).

| # | Where | Problem | Resolution |
|---|---|---|---|
| **1** | §4.5 | `rpc.save_ancestor(...)` — *"CHECK ≤ 4 non-archived tablets per user"* was **stale**. Ancestors became **clan-owned** in SCRUM-22 (doc 15), with cap = `clans.ancestor_cap` (**default 10**) — §5.3 already said so. The "4" is the **altar *display* cap**, a different rule | ✅ **fixed (v2.9)** — restated as **clan-scoped, cap = `clans.ancestor_cap`**, with the display cap noted separately |
| **2** | §3 (service table) | listed a **`tributes` Storage bucket**, but [[15-clan-model-and-book-of-tributes]] §7 says the Book carries **no image** (its §5.3 table has no image column either) | ✅ **fixed (v2.9)** — the bucket is gone (fewer privacy surfaces, per 13 §4) |
| **3** | §6 | *"**Open for SCRUM-18**: daily quota size…"* — SCRUM-18 is **Done**; the quotas are locked in [[10-economy-spec]] §1 | ✅ **fixed (v2.9)** — struck, pointing at doc 10 |
| **4** | README §Development environment | said **"Node.js ≥ 20"**; **SDK 57's floor is Node 22.13.x** (official SDK 57 table). CI already used Node 22, so only the docs were wrong | ✅ **fixed** in this PR |

**Why item 1 mattered most:** it would have led an implementer to build a **4-ancestor cap** into the schema, the RPC and the altar UI — contradicting the clan model that SCRUM-22/48/15 already locked (cap 10, and it is a future monetisation lever via SCRUM-47). A wrong cap is a data-model bug, not a typo.

### 9.5 Re-benchmark first read — `nano-banana-2-lite` vs the locked `nano-banana-2` (2026-10-03)

**Status: 🧪 first read, NOT a verdict.** 2 subjects × 2 models, run on the same reconstructed v3 prompt. ADR-002 remains locked; this exists so the *question* is documented with evidence rather than opinion.

| Subject | Prompt (reconstructed v3 template) | Outputs |
|---|---|---|
| **Altar** (S16) | "a gold statue, a red candle, a white bowl…" | `nano-banana-2` → `jO7svwG8…png` · `nano-banana-2-lite` → `dw0CL75N1…png` |
| **HDB block** (S12) | "white concrete with a green roof…" | `nano-banana-2` → `L2EOf11-…png` · `nano-banana-2-lite` → `E1UdSZIS…png` |

All four saved to the **fal library** (provenance kept) so the URLs do not expire: assets `db0avccregjfqb95d6og` · `db0avckregjfk7p5d6rg` · `db0avcsregjfk7p5d6ug` · `db0avd4regjfk7p5d730`.

> ⚠️ **The v3 template was reconstructed**, not lifted — the literal prompt was built inline during the S18 session and is not in the repo. It was rebuilt from the *normative* spec in [[07-system-architecture]] §4.2 + [[../spike/results/path-C/EVALUATION]] §7 (source-colour lock · top-down lighting shader · transparent glass · no ground shadow · blank warm rice-paper · coarse 40–60 facets + one ink weight + matte). **This is methodologically fine for a model-vs-model comparison** (identical prompt to both), but it means the outputs are *not* directly comparable to the S18 scorecard images.

**What was measured (objective):**

| # | Finding | Consequence |
|---|---|---|
| 1 | **API drop-in compatible** — same endpoint shape (`prompt` required), same output (`images[0].url`), same 1024×1024 PNG | a switch would be **one endpoint string** in `cartoonize-orchestrator`, no client change |
| 2 | **Vendor latency evidence is `null`** — `p50_ms`/`p90_ms` = `null`, `sufficient_evidence: false` | the advertised **"sub-2 s" is copy, not a measurement.** The spike's **p50 ≈ 13 s** for `nano-banana-2` is likewise the only real number we own |
| 3 | **Latency was NOT measured in this pass** — the MCP run interface returns no wall-clock | a real latency answer needs a **scripted run in the dev loop** where timing is observable (§8 PR-1's harness is the natural home) |
| 4 | 🔴 **The price is unresolved** — `google/nano-banana-2-lite` bills **per "unit" at $1**, not per image (`nano-banana-2` = **$0.08/image**) | **cost per picture cannot be stated.** This *alone* blocks a cost-based switch |
| 5 | Metadata differs — lite returns `width`/`height` (1024), `nano-banana-2` returns `null` for both | minor; matters only for the doc 14 §3 asset-budget check |
| 6 | ✅ **No catastrophic failure** — all four produced plausible low-poly / ink-brush renders, warm cream background, no ground shadow, correct subject colours | the Path C *pipeline shape* survives on both models |

**What was NOT measured — and must not be claimed:** whether lite holds **style D** (37 faces = 31 body + 6 wheel · one ink weight · the **untested per-region wheel rule**). That is a **human visual verdict**, exactly as the S18 spike was — and 2 subjects is a first read, not the 13-input scorecard. **The PM's eye is the instrument here, not mine.**

**Verdict of this pass: keep ADR-002 exactly as it is.** The honest conclusion is *"not ruled out, not justified"*:

1. 🔴 **Two hard blockers** — the billing unit is unresolved (#4) and latency is unverifiable from vendor evidence (#2). Neither can be answered by generating more images.
2. **If both clear favourably**, a proper re-run is cheap and well-defined: **the 13 Track-A inputs · scripted wall-clock timing · the PM's scorecard** — ≈US$2, with the S18 `manifest` and `EVALUATION` sheet already in the repo as the template.
3. **Why it is still worth pursuing:** the wait is **doc 18's R3** — the single weakest moment in the ritual (*12.6 s of AI in a solemn moment*). If lite holds D at a fraction of the latency, it is the largest UX win available to the MVP. **Logged, not acted on.**

**Follow-up to file:** *(a)* ask fal for the lite billing basis + a per-image price; *(b)* if favourable, run the 13-input scripted re-benchmark.

---
## 10 · What I need from you — the short version

**To start building right now: nothing.** PR-1 (§8) has zero external dependencies.

**Before the slice runs on a device (the real gate), five things — and three are one-time decisions:**

| Priority | Item | Why it matters | Cost |
|---|---|---|---|
| 🔴 **now-ish** | **Supabase CLI login** (#3) | unlocks the whole local backend loop — Docker is already here | free |
| 🔴 **now-ish** | **Decide package id · region · domain** (#7 · #8 · #6) | the three that are expensive to reverse | free / ~S$15/yr |
| 🟡 **before PR-3** | **Supabase project** (#1) + **fal.ai key** (#2) | Ring 3 + the only metered spend (**~US$10 ≈ 110 pictures**) | ~US$10 |
| 🟡 **before PR-4** | **Device or emulator** (#5) | N1 — a milestone completes on real glass, not on a dev machine | free / ~S$100–150 |
| ⚪ later | EAS (#4) · GH secrets (#9) · Play Console (#10) | dev builds, CI DB lint, submission | free · $25 |

*(Full detail, with the "blocks" column, in §6.2 → filed as **SCRUM-56**.)*

---

## 11 · Deliverable status

| Part | State |
|---|---|
| §2 service inventory + build order | ✅ 12 services, re-cut by "can it go up locally / what account does it need" |
| §3 API contract | ✅ 3 Edge Fns · 11 RPCs · 2 storage buckets · 1 Realtime channel · 4 client-only modules · the trust-boundary table |
| §4 environments (3 rings) | ✅ with this machine's toolchain **audited** (Node 22.23 ✅ · Docker 29.8 ✅ · CLI ❌) |
| §5 dependency manifest | ✅ exact SDK 57 install lines + 3 Deno packages + **4 install traps** |
| §6 the setup split | ✅ 10 items I build (A–J, no account) vs 12 items you provision (#1–#12) + the unblock graph |
| §7 repo layout | ✅ target tree |
| §8 build sequence | ✅ PR-1 → PR-4, with the "needs you?" column |
| §9 found inconsistencies | ✅ **all 4 fixed** — doc 07 → **v2.9** (items 1–3) + README (item 4) |
| §9.5 generator re-benchmark | 🧪 **first read done** — 4 outputs × 2 subjects; **2 hard blockers found** (billing unit unresolved · latency unverifiable) → **ADR-002 stays locked** |
| **Verification** | ✅ Path C endpoints + prices re-checked live (2026-10-03) — ADR-002's $0.09/picture **still exact** |

**The plan's own summary:** doc 07 already told us *what* to build; the only expensive surprises were in the *setup* — and the audit shows **this machine can run the entire backend locally with no accounts, and the first PR needs nothing at all.** The accounts buy the *live call* and the *device truth*, not the ability to start.

---

## 12 · Build log — what each PR and ticket found (newest first, 2026-10-04 → 2026-12-30)

> **Section numbering rule — first merge wins** (`SCRUM-299` finding, 2026-12-30). A new `§12.x`
> section takes the next free number above the top of `§12` (the top of `§12` on `main` when the rule
> was recorded was `§12.65`; it moves with every merge), and the number is
> granted **when the pull request merges**, not when its branch is opened. If two or more open pull
> requests claim the same number, the one that merges first keeps it. The others rebase onto `main`,
> renumber their heading in place to the next free number above the merged top, and correct every
> `doc 19 §12.x` cross-reference in the same push. Headings already repeating on `main` are left
> as-is and are not renumbered retroactively.

PR-3 was built against the live project, and **the live project disagreed with the notes in five places.** Each was verified with a query or a real call before anything changed, and each is fixed in a migration rather than remembered.

| # | What the notes said | What the project actually said | What happened |
|---|---|---|---|
| **1** | "private buckets `captures` + `styled` exist" (hand-off, S27c) | `select * from storage.buckets` → **0 rows**. The slice schema is tables/RLS only — **no bucket DDL was ever written** | ✅ **migration 0006** creates both at the doc 19 §3.3 limits (300 KB jpeg · 150 KB png) plus the `storage.objects` policies. Before this the orchestrator had nowhere to write a sprite. |
| **2** | — (nobody mentioned it) | **Nothing created a `profiles` row.** No `handle_new_user` trigger exists, so an `auth.users` insert produced no profile — and every money/AI table FKs to `profiles`. **A brand-new anonymous user could not burn anything**: the ADR-004 first-run path was dead on arrival | ✅ **migration 0006** adds the auth trigger (`SECURITY DEFINER`, EXECUTE revoked from every client role — traps #1 + 0003). Proved by a real sign-in. |
| **3** | doc 10 §7: `quotas` gains `photo_burns_used` · `store_burns_used` · `free_photos_used_month` | `quotas` has **one** counter (`burns_used`); the per-kind columns were never applied, and there is no monthly-grant column or table | The 10/20 split is **derived from `burns`** inside `submit_burn` (the authoritative record anyway); `quotas.burns_used` stays a display rollup. **doc 10 §7 is misleading** → flagged for SCRUM-18. |
| **4** | doc 07 §4.3: new-ground comes "from `grid_cells`" | `grid_cells` is **aggregate-only and holds no identity** — it cannot answer "has THIS user burned here before?" | New-ground is read from **`cell_burns`** (the per-user decay table); doc 11 §1 allows either, so this is doc 07 naming the wrong table. `grid_cells` still receives the aggregate. |
| **5** | doc 19 §3.2: the app calls `submit_burn` · doc 19 §3.1: `award-service` is the only money writer | A function granted to `authenticated` **cannot** be the only writer — measured, not assumed: a `SECURITY DEFINER` function granted to `authenticated` moves the advisor's `authenticated_security_definer_function_executable` count **3 → 4** | **`submit_burn` + `request_cartoonize` are `service_role`-ONLY**, so "only the award path writes money" is true **by GRANT**, and the money path adds **zero** advisor findings. The client reaches them through the two Edge Functions — the stricter of the two doc lines. |

### 12.1 · The defects the verification test found (0007–0009)

`supabase/tests/pr3_verification.sql` is a machine that CAN fail — and it failed three times before it passed, each time on a real bug:

| Migration | Defect | Caught by |
|---|---|---|
| **0007** | `submit_burn` consumed a store offering's `inventory.qty` **before** the band was known, so a **miss destroyed the offering** — contradicting S9 ("the offering returns, never destroyed") | the S9 assertion |
| **0008** | `purchase_item` asked the `balances` **view** for `sum(amount)`; the view exposes `(user_id, currency, balance)` and `amount` lives on `ledger_events`. plpgsql does not resolve columns until first execution, so 0005 applied cleanly and only failed on the first purchase | the purchase assertion |
| **0009** | `delete_my_data`'s own VERIFY probe counted `cartoonize_jobs where user_id = …` — a column that does not exist (the table keys on `capture_id`), so the probe broke at exactly the moment it was meant to prove 0 rows | the delete assertion |

### 12.2 · The new gates, and what each one cost

| Gate | What it protects | Fault-tested? |
|---|---|---|
| `supabase/checks/sql-structure.js` | trap #7 — a truncated migration (balanced `$$`, parens, closed statements) | ✅ a truncated `create table` goes RED |
| `supabase/checks/pathc-check.ts` | **ADR-002's lock** — endpoints, the v3 template clauses, and the ABSENCE of example colours in the identify prompt | 32 assertions |
| `src/lib/checks/run.ts` | the client libs: idempotency keys · invite/QR payloads · EN/中文 parity · split storage · the queue's sent/dropped/retryable/stuck accounting | ✅ found a real bug: i18n-js treats `.` as a namespace separator, so flat dotted keys never resolved |
| `supabase/tests/pr3_verification.sql` | the PR's whole DoD list, against a real database | ✅ `1650 → 1601` goes RED with the exact failure |

### 12.3 · The verification, in numbers

Against `yercgevebxvtzkgctfai`, 2026-10-04. Everything below was **observed**, not inferred:

- **`supabase db push`** → all migrations applied; `migration list` shows **no drift**.
- **The SQL verification passed**, and **the same file with one number corrupted went RED** — the harness is alive.
- **The fixtures tear themselves down**: afterwards `profiles` · `auth.users` · `clans` · `burns` · `ledger_events` · `grid_cells` · `rate_counters` · `clan_members` · `ancestors` · `inventory` are all **0 rows**.
- **Over the real HTTP API**, with a real anonymous session: `POST /rest/v1/rpc/submit_burn` → **403 `42501 permission denied for function submit_burn`**; `POST /rest/v1/ledger_events` → **403 `42501`**; `GET /rest/v1/profiles` as `anon` → **200 `[]`**.
- **`get_advisors(security)`**: `authenticated_security_definer_function_executable` **3 → 7** — the four named exceptions, all inside a category the baseline already carried; `rls_enabled_no_policy` **unchanged at 4**; and **nothing in `public` is executable by `anon`** (0 functions) — trap #1's real invariant, asserted in the test.
- **The buckets exist**: `captures` (307200 · image/jpeg) · `styled` (153600 · image/png), both private.
- **The pg_cron question stays open**: enabling it is a SCRUM-11 step (the league has no spec yet), so it was deliberately NOT enabled here.
- **The sprite is WebP.** The very first real Path C run found this: a 1K PNG is **1,326,732 bytes** against doc 14 §3's 150 KB budget; 1K WebP is **50,900 bytes**. One parameter, same model/prompt/resolution → `0010` widens the `styled` bucket to accept both, `check:pathc` guards it, and doc 14 §3 + §3.3 above now say so.
- **The client must choose the capture id BEFORE it uploads.** `captures` deliberately has no UPDATE policy ("status/moderation are the orchestrator's to set"), so `storage_path` cannot be filled in afterwards — the real client order is: generate the id → upload to `captures/{uid}/{id}.jpg` → insert the row. Found by an exercise that patched the path and watched the orchestrator 404.
- **The Edge Function's own signed URL needed normalising.** `storage.createSignedUrl` can return a RELATIVE path (`/object/sign/…`), which fal cannot fetch — the symptom was a confusing `extraction_unusable`, because the identifier answered prose about a photo it could not see. The orchestrator prefixes the project URL when the value is relative.

### 12.4 · The four decisions — ratified by the PM (2026-10-04)

| Ticket | The decision | Ratified choice | Effect on the build |
|---|---|---|---|
| **SCRUM-58** | the styled sprite's format | **A — WebP at 1K** | **none**: PR-3 already ships it (`GENERATE_OUTPUT_FORMAT`), the bucket allows `webp`+`png`, and `check:pathc` guards the choice so a "tidy-up" back to PNG cannot silently break the 150 KB NFR. |
| **SCRUM-59** | what an alpha photo burn costs the player | **B — the daily cap + a global daily AI-budget STOP-RULE (no wallets yet)** | ✅ **BUILT in its own PR** — migration `0011` + the orchestrator short-circuit + `supabase/tests/ai_budget.sql` + `supabase/checks/exercise-budget.sh` → **§12.5**. `request_cartoonize` now **queues** (never fails) once the shrine cannot afford one more photo, with the "the shrine is receiving many offerings…" copy. Budget stays **$5/day** (doc 10 §4) and is now a live `app_config` knob. The full wallet model (fee · grant · 15/month cap) stays deferred to beta (`SCRUM-18`/`ADR-006`). |
| **SCRUM-60** | the 7 `authenticated_security_definer_function_executable` advisories | **A — accept 7** | **none**: the four exceptions are documented in the migration that creates them, the `anon` class is **0** and machine-asserted, and no lint category is new. Revisit only if an audit demands a clean report (cheap then — the RPC bodies would not change). |
| **SCRUM-61** | ADR-002 §4's colour-sanity rule | **A — ratify the narrower rule + amend the ADR** | ✅ done in this PR: **ADR-002 gained Amendment 1** (`COLOUR_LEAK_MIN_TOKENS = 3`; the live false positive recorded; `check:pathc` pins both the fingerprint *and* the false-positive case). |

**SCRUM-59 was the one that changed the code**, and it was kept out of PR-3 on purpose — it edits `request_cartoonize`, which was already applied, so it belongs in its own migration + PR with its own tests. **It is built: see §12.5.**

### 12.85 · SCRUM-316 — `submit_ad_grant` B-cap counters become a ROLLING 24-HOUR WINDOW (PM decision: option B; card `t_7eb47a7d`) (2027-01-02)

**Decision.** PM decision on **SCRUM-316** (2027-01-02): **option B — rolling 24 h** for the `submit_ad_grant` B-volume caps, in line with the streak rules (rolling windows, no midnight reset). Closes the open question recorded in §12.83 (c) and §12.82 (decision card `t_22d6e00b`).

**What changed.** `supabase/migrations/20270102140000_ad_grant.sql` — both B-volume count queries in `submit_ad_grant` (app-start bucket, cap 2; post-ritual bucket, cap 3) gain `and created_at >= now() - interval '24 hours'`; a grant older than 24 h no longer counts toward either cap. The monthly free-photo cap (15 per calendar month, `date_trunc('month', now())`) is **unchanged** — it is not a B cap. Mirrored in the `comment on function public.submit_ad_grant(...)` contract text, the migration header (cites SCRUM-316) and the `src/lib/ad-grant.ts` module/constant doc comments. **Edited in place** (no new migration version): `npx supabase migration list --remote` showed `20270102140000` with an EMPTY remote version at 2027-01-02 — the migration has never been applied to the hosted project.

**Tests.** `supabase/tests/ad_grant_replay.sql` gains §10 "B-cap rolling 24-hour window": app-start bucket — a 25 h-old grant does not count and a 23 h-old grant does, so one seeded in-window row + one RPC grant pays and the next declines `b_cap`; post-ritual bucket — three grants 25–27 h old do not count (three new grants pay, the 4th declines `b_cap`). §5 (same-window caps) and §9 (bucket integrity) stay green; 57/57 assertions pass. Fault-tested twice against the local stack: deleting both `created_at >= now() - interval '24 hours'` predicates turns §10 red (`✗ FAIL: rule ④ · the 23 h-old grant counts and the 25 h-old grant does not (2nd in-window app-start grant pays)`, psql exit 3), and widening the window to 720 h turns the same assertion red; the real migration restored green (57 ✓, exit 0). Local stack re-applied every migration from files via `npx supabase db reset`; the full SQL suite (`bash supabase/checks/run-sql-tests.sh "postgresql://postgres:***@127.0.0.1:54322/postgres"`) passed all 48 files.
### 12.84 · SCRUM-142 — the reward-grant gate is pinned: `check:lib` asserts the `grant.ok` / `consented` mapping, the `submit_ad_grant` client call, the burn id and the EN+ZH `reward.adsGranted` key (card `t_077e5e6b`) (2027-01-02)

**Finding (P3, code-reviewer 2027-01-02, gate `t_11478da4` on PR #239 head `b720996`; source card `t_60816dbd`).** `check:lib` pinned the ads offer copy and the consent flow, but not the lines the compliance fixes (`t_e4c37747` findings 1 & 2) landed: the granted copy could render as a false reward claim with no grant call while `npm run check` stayed green.

**What landed — `src/lib/checks/run.ts` (consent section, SCRUM-142 reward-grant block).** Four positive checks with fault-tested guards, each confirmed red by flipping the pinned string and green again after restore:

| Predicate | Pins |
|---|---|
| `keyInBothLocales('reward.adsGranted')` | the granted copy exists in BOTH `src/lib/i18n.ts` locales (EN + ZH) |
| `adsGrantGateIntact(adsEntrySrc)` | `src/components/rewarded-ad-entry.tsx`: `setPhase(state === 'granted' ? 'consented' : state)` (persisted consent re-shows the offer card), `decision !== 'INIT_PERSONALIZED'` (ad SDK init gate), `const grant = await submitAdGrant(ritualId, newIdempotencyKey('ad', …))`, the `if (grant.ok)` branch that calls `setPhase('granted')`, and `setPhase('reward_not_credited')` on refusal |
| `adGrantApiCallIntact(adGrantApiSrc)` | `src/lib/ad-grant-api.ts`: `auth.getUser()`, `rpc('submit_ad_grant', {`, `p_user_id: userId`, `p_inputs: adGrantPayload({ adJobId, ritualId, appStart: false })`, `p_idempotency_key: adGrantIdempotencyKey(adJobId)` |
| `rewardEntryWiredToBurn(rewardScreenSrc)` | `src/app/reward.tsx`: `<REWARDED_AD_ENTRY ritualId={receipt.burn_id} />` |

**Fault-tested red → green (live source flips, restored after each run):** EN `reward.adsGranted` key removed · `state === 'granted' ? 'consented' : state` → `state` · `decision !== 'INIT_PERSONALIZED'` → `false` · `if (grant.ok) {` → `if (true) {` · `setPhase('reward_not_credited')` → `setPhase('unavailable')` · `submitAdGrant(ritualId,` → `submitAdGrant('',` · `appStart: false` → `appStart: true` · `adGrantIdempotencyKey(adJobId)` → `adJobId` · `'submit_ad_grant'` → `'submit_burn'` · `ritualId={receipt.burn_id}` removed — **10/10 red** on the new check; `check:lib` 1420/1420 green on the restored tree.

### 12.83 · SCRUM-142 P3 findings batch 2 — `showRewardedAd` regression gate, key-free ad-grant reason, B-cap window escalated (card `t_b2d2fff2`) (2027-01-02)

**Finding 1 (P4, code-reviewer round 1716, finding card `t_54b4d8de`) — a committed regression check for `showRewardedAd()`.** `src/lib/ad-sdk.ts` resolves `true` only on `RewardedAdEventType.EARNED_REWARD`, but no committed check asserted it. `src/domain/checks/ad-reward.ts` (`npm run check:adreward`, a step in `npm run check` and in CI's dependency-free job) copies `src/lib/ad-sdk.ts` into a temp dir with `REWARDED_AD_TIMEOUT_MS` patched to 60 ms and `require('react-native-google-mobile-ads')` redirected to `globalThis.__adsRequire`, then imports the copy against a stubbed SDK: EARNED_REWARD → `true` with `show()` called once after LOADED; CLOSED without a reward → `false`; runtime ERROR → `false`; load ERROR → `false` with `show()` never called; `show()` rejection → `false`; timeout → `false` inside the patched window; missing or partial SDK → `false` and never throws; every branch leaves 0 listeners (22 assertions). Fault-tested: changing `finish(true)` to `finish(false)` on the EARNED_REWARD listener turns exactly the three EARNED_REWARD assertions red (3 of 22, exit 1). `src/domain/checks/ads.ts` stays policy-only.

**Finding 2 (P3, code-reviewer round 1705, finding card `t_81eb400b`) — `submit_ad_grant` B-cap counters.** (a) *Bucket pollution already fixed on main* by PR #238 before this batch: the match is anchored on the fixed prefix (`reason like 'Rewarded ad grant — app start%'` / `'Rewarded ad grant — post-ritual%'`). (b) *Completed here*: the ledger `reason` no longer embeds `p_idempotency_key` — it is exactly `Rewarded ad grant — app start` or `Rewarded ad grant — post-ritual` (the key stays on `ledger_events.idempotency_key`), mirrored in `src/lib/ad-grant.ts` `decideGrant()`, the migration header and `comment on function`; `supabase/tests/ad_grant_replay.sql` §9 asserts the fixed label, that an app-start grant keyed `ad-job-x-post-ritual-x` does not spend the post-ritual bucket (3 post-ritual grants still pay, the 4th declines `b_cap`), and the converse (`ad-job-x-app start-x` does not spend the app-start bucket). Fault-tested: re-introducing the `(idempotent: <key>)` suffix and the `%post-ritual%` / `%app start%` substring matches turns §9 red (`✗ FAIL: rule ④ · the ledger reason is the fixed app-start label`, psql exit 3). The migration was edited in place because `npx supabase migration list --remote` lists `20270102140000` with an EMPTY remote version (not applied to the hosted DB); the local stack re-applied the file and `ad_grant_replay.sql` passes. (c) *Open — PM decision, kanban card `t_22d6e00b`*: the B caps still count lifetime grants (no time window). The window ("in a row" — same Singapore day / rolling 24 h / per-session marker) is a product decision; the decision card carries the options, consequences and recommendation, and no window predicate was invented here. ✅ **Resolved 2027-01-02** — PM decision on **SCRUM-316**: **option B, rolling 24 h**; implemented in §12.85.

### 12.82 · SCRUM-141 — the ad-funded credit grant lands: `submit_ad_grant()`, idempotent, post-ritual only, and the ads kill switch it calls (card `t_1f6aff8a`) (2027-01-02)

**What landed.** `supabase/migrations/20270102140000_ad_grant.sql` — `public.submit_ad_grant(p_user_id uuid, p_inputs jsonb, p_idempotency_key text) returns jsonb`, `security definer`, `search_path = public, pg_temp`, EXECUTE revoked from `public` / `anon` and granted to `authenticated`. `src/lib/ad-grant.ts` mirrors the RPC contract on the client side (constants `AD_GRANT_CREDITS = 1`, `MONTHLY_FREE_CAP = 15`, `APP_START_B_CAP = 2`, `POST_RITUAL_B_CAP = 3`; `adGrantPayload()` builds `p_inputs`; `decideGrant()` is the pre-flight request check and mirrors the response keys; caps and the kill switch are decided only by the RPC); only the RPC persists. `src/lib/idempotency.ts` gains `KEY_PREFIX.ad`.

**Rules, each asserted server-side:**

- ① **Idempotent** — the idempotency key IS the ad job id: `p_idempotency_key` is trimmed and must be 8..200 characters (`22023` otherwise, mirrors `submit_burn`) and must equal `p_inputs->>'ad_job_id'` (`22023` otherwise). The key is looked up globally in `ledger_events` (`UNIQUE(idempotency_key)` is the memory) after the security and ritual checks and **before** the kill-switch gate and caps: a same-user `grant` hit returns `credits: 0`, `idempotent_replay: true` (one ad job, one payout); a key owned by another account is refused with `23505` `idempotency key already used by another account`; a same-user key on a non-`grant` ledger row is refused with `23505`.
- ② **Booked as `grant`** — one `ledger_events` row (`currency = 'credit'`, `type = 'grant'`, `amount = 1`, `ref_type = 'ad_grant'`, `actor = 'ad_grant_service'`, `created_at = now()` — server time, the caller's `rewarded_at` is unread) never `award` (`currency.ts` minting invariant). The reason is the fixed label `Rewarded ad grant — app start|post-ritual`; the validated key lives only on `idempotency_key` (§12.83).
- ③ **Post-ritual only** (ADR-008) — a non-app-start grant needs `ritual_id`, cast `::uuid` and looked up in `public.burns` for the caller; missing, malformed or unknown raises `42601` `ritual_id not found: …`.
- ④ **Caps derived server-side** — monthly count of the caller's `grant` rows since `date_trunc('month', now())` ≥ 15 → `declined_reason: 'monthly_cap'`; B volume counted from the caller's `grant` rows matched on the **fixed reason prefix** (`Rewarded ad grant — post-ritual%` / `Rewarded ad grant — app start%`, and the reason embeds no caller text since §12.83), ≥ 3 / 2 → `'b_cap'`; both return `capped: true`, `credits: 0` and write nothing. The B-cap counts run over a **rolling 24-hour window** since §12.85 (SCRUM-316). `pg_advisory_xact_lock(hashtext(v_uid::text))` serializes `seq = max(seq) + 1`.
- ⑤ **Ads kill switch** — `v_closed_at := public.rail_closed_at('ads_closed_at')` sits **after** the replay branch and **before** the caps / insert (mirrors `grant_play_purchase`, §12.69); `now() >= v_closed_at` raises `P0001` `detail.refusal = ads_closed` and writes nothing (absent / malformed knob resolves to `now()` = closed; a replay on a closed rail still returns its recorded receipt). This closes the MUST in `20261229170000_cash_rail_closed_at.sql` § Rewarded ads and follow-up row 29; the client flag `rewarded_ads_enabled` is no longer the only gate.

**Tests.** `supabase/tests/ad_grant_replay.sql` drives the real RPC: first grant +1 / `grant` / not capped; replay 0 + `idempotent_replay: true` + exactly one ledger row; monthly cap (15 seeded `grant` rows, then a 16th call → `monthly_cap`); B caps (2 app-start, 3 post-ritual, the next declined `b_cap`); ritual guard (`not-a-uuid`, unknown uuid, missing → `42601`); section 7 ads kill switch (closed → `P0001`, zero ledger rows; reopen → pays; replay on closed → receipt; malformed → closed); section 8 key hygiene (NULL / empty / 7-char / 201-char / key ≠ `ad_job_id` → `22023` and no ledger row; same `ad_job_id` under a fresh key after a paid grant → `22023`, still one row; another account replaying the key → `23505` named refusal, no ledger row). Fault-tested: removing the kill-switch block turns section 7 red (`✗ FAIL: rule ⑤ · closed ads rail refuses the grant (P0001)`, psql exit 3); removing the `key = ad_job_id` check turns section 8 red (`✗ FAIL: rule ① · idempotency key differing from ad_job_id is refused (22023)`).
`supabase/checks/clan-api-contract.mjs` §17 — argument names, response keys, +1, replay, missing-`ritual_id` refusal, key ≠ `ad_job_id` refusal, empty-key refusal, unsigned refusal, `delete_my_data` cleanup (`check:clanapi` 167/167). The closed-rail case stays in the SQL test because `app_config` writes are `service_role`-only and the contract script holds only the anon key.

**Compliance round 1710 corrections (same PR, after head `0b5c447`).** (1) `p_idempotency_key` was unvalidated — NULL / empty keys bypassed idempotency, the reason and the B caps — now validated 8..200 and equal to `ad_job_id` as in ①. (2) `ad_job_id` was required but unused — the key-as-ad-job-id invariant is now enforced in the RPC, and `src/lib/ad-grant.ts` and this section are aligned with it. (3) Cross-account key reuse now raises the named `23505` instead of a raw constraint error; the `integrity_flags` write the other RPCs pair with that raise is not written here because it rolls back with the raised exception (measured on the local stack), so the refusal is raised directly. (4) The artifact index `00-index.md` is not part of the PR — it is a task deliverable handed over as a kanban artifact, not repo documentation.

**Open question (P3, non-blocking).** ✅ **Resolved 2027-01-02** — the PM chose **option B, rolling 24 h** (SCRUM-316, §12.85), closing kanban decision card `t_22d6e00b`; the B-volume counters keep the fixed reason-prefix match and add the 24-hour window. Compliance also asked (non-blocking) whether `submit_ad_grant` should stay EXECUTE-to-`authenticated` or narrow to `service_role` / the Edge Function (plus AdMob SSV) once SCRUM-142 lands — no server-side proof of an ad view exists today, so a signed-in client can call the RPC directly within the caps; confirm with the PM at SCRUM-142.

### 12.81 · SCRUM-303 — the delete-all receipt is rendered: `storage_queued` parsed, counts shown as a user-dismissed step (card `t_bb057d52`) (2026-12-31)

**Finding (P1, uiux-reviewer 2026-12-28 at `e34d365`, SCRUM-303).** The app promised a delete receipt
in two places and rendered it in none: `settings.deleteAllSub` said "…receipt issued",
`public/privacy.html` §5 said "you get a confirmation count", and `runDelete` in
`src/app/settings.tsx` called `router.replace('/')` straight after `deleteMyData()` returned.
`src/lib/account-api.ts` parsed only `verified_zero_rows` / `rows_left_behind` — `storage_queued`
(SCRUM-268's count of objects placed in `storage_purge_queue`) was read by nobody. SCRUM-306's
plain-language pass had removed the false promises (doc 27 §6.1) and recorded the receipt UI as its
own ticket — this one.

**Built.**
- `src/lib/account-api.ts` — `DeleteReceipt` gains `storageQueued`; `deleteMyData()` reads
  `row.storage_queued` and defaults an absent or invalid count to **`-1` (unknown)**, never `0`.
- `src/lib/delete-receipt.ts` (pure, import-free) — `receiptRowsState` (`zero` · `left` · `unknown`),
  `receiptOutcome` (`deleted` only when the rows state is `zero`) and `receiptPhotosState` (`count` ·
  `one` · `unknown`). `zero` needs `verified_zero_rows === true` AND `rows_left_behind === 0`; a
  `rows_left_behind: 0` without the verified flag is `unknown`.
- `src/components/delete-receipt.tsx` — the receipt card: outcome heading, rows line, photos line,
  and a support line ("Contact superAdmin@josspaperar.app") in the incomplete state only. Announced
  with `accessibilityLiveRegion="polite"` + `accessibilityRole="alert"`, focus moved to the heading
  (`AccessibilityInfo.setAccessibilityFocus`), no `numberOfLines` caps, no `allowFontScaling={false}`,
  flowing `ScrollView` layout, `PrimaryButton` Continue (44 dp floor). **No timer** — a timed
  dismissal fails WCAG 2.2.1.
- `src/app/settings.tsx` — `runDelete` captures `const receiptCounts = result.data` after the
  `if (!result.ok)` guard and **before** `resetIdentity()`, keeps the clear → `resetIdentity` order,
  then `setReceipt(receiptCounts)`. `receipt !== null` renders `<DeleteReceiptView>` in place of the
  settings rows, and its Continue calls `router.replace('/')` — `runDelete` no longer navigates.
- `src/lib/i18n.ts` — 10 new keys per locale (`settings.receipt*`); `settings.deleteAllSub` EN
  "Erases offerings, collection & points — a receipt is shown" / 中文「清空供品、收藏与功德点 — 完成后显示回执」.
- `public/privacy.html` §5 — EN + 中文 now promise the receipt the app shows: "…we erase your server
  copies and then show a receipt: whether any records remained, and how many photos are scheduled
  for deletion." `public/terms.html` §3 makes no receipt claim and is unchanged.

**Copy (uiux-reviewer AC, 2026-12-28 comment on SCRUM-303).** "Account deleted" · "No records
remained" · "N photos scheduled for deletion"; house jargon "rows"/"queued" never reaches the player.
The incomplete state reads "Deletion incomplete" · "%{count} records remain" · the support address —
never "Deleted" over a non-zero count. An absent `storage_queued` reads "Photo count unavailable",
never "0 photos". No receipt string names a time: the 03:50 UTC drain schedule and the queue read
(whole queue, oldest first, no age filter) are asserted instead.

**Semantics recorded.** `storage_queued` counts **objects** across `captures/` and `styled/` (an
original photo plus a styled image per offering), not bytes — the RPC payload carries no byte total.
The receipt's "N photos scheduled for deletion" is that object count, as the ticket ruled;
`storage_prefixes` stays unread.

**Gates (`check:lib` §48, 21 checks).** The state table (all six states plus the absent-count
cases), the `storage_queued` parse with its `-1` default, EN + 中文 existence for the 10 keys, the
ruled wording + jargon ban + no-number-in-unknown + no-time-promise, the Settings subtitle, the
privacy.html §5 agreement, capture-before-`resetIdentity` + no redirect in `runDelete`, the a11y
announcement / focus / no-timer / scale rules, and the drain schedule + queue-read assertions.
Fault-tested red → green (4 breaks): `-1 → 0` default · `setReceipt` → `router.replace('/')` ·
"No records remained" → "0 rows left behind" · `accessibilityLiveRegion="polite"` → `"none"`.

**Not seen on glass.** No emulator or device run (per the card); proof is the code path plus
`npx tsc --noEmit` exit 0 and `npm run check` exit 0 (`check:lib` 1356/1356).

### 12.79 · SCRUM-306 P2 — `slot_taken` splits: the 23505 race gets retry copy, only the P0001 full-altar branch points at archiving (card `t_2877a055`, folds P4 card `t_71f7baa5`) (2026-12-31)

**Finding (P2, uiux-reviewer gate `t_a0ad8a91` on PR #207, finding `t_55ccc55b`).** `slot_taken` merged two different `save_ancestor` raises (`supabase/migrations/20261230120000_play_slots_hardening.sql`): `:115` `23505 altar slot % is already taken` — another member inserted the same auto-assigned slot in between, so a retry succeeds and archiving is not needed; and `:102` `P0001 no altar slot is free in this clan` — the altar is genuinely full under the cap (Home `saveAncestor` sends `p_slot: null`, `src/lib/clan-api.ts`), so a tablet must be archived. Both rendered `HOME_SAVE_REFUSAL_KEY.slot_taken` → `ancestor.slotTaken` — EN "There is no free altar slot — archive a tablet first." / 中文「神龛没有空位——请先归档一座牌位。」 — pointing at the irreversible `ancestor.archiveConfirm` ("An archived tablet leaves the altar. This cannot be undone.") when a second tap would have worked.

**Decision (PM, settled — do not re-decide).** Split the code. `CLAN_REFUSAL_CODES` gains `no_free_slot` directly after `slot_taken`; `REFUSAL_RULES` moves the `P0001` `/no altar slot is free in this clan/` rule to `no_free_slot` and keeps the `23505` `/altar slot .+ is already taken/` rule as `slot_taken`. `CLAN_REFUSAL_KEY`: `slot_taken: 'clan.slotTaken'` (unchanged — "That altar slot is already taken." / 「这个牌位位置已被占用。」), `no_free_slot: 'ancestor.noFreeSlot'` (cross-namespace reuse, the existing pattern — `decor.problemNotOwned` already does it). `HOME_SAVE_REFUSAL_KEY`: `slot_taken: 'ancestor.slotJustTaken'`, `no_free_slot: 'ancestor.noFreeSlot'`. Copy (EN + 中文): `ancestor.noFreeSlot` — "There is no free altar slot — archive a tablet first." / 「神龛没有空位——请先归档一座牌位。」 (renamed from `ancestor.slotTaken`, same sentence); `ancestor.slotJustTaken` — "That altar slot was just taken by another member — nothing was changed. Please try again." / 「这个牌位位置刚被其他成员占用——没有任何改动，请再试一次。」. `ancestor.slotTaken` is removed from both locales (no orphan key). Rationale: [[27-i18n-copy-rationale]] §5.4; refusal table: [[15-clan-model-and-book-of-tributes]] §8.2.

**Folded from `t_71f7baa5` (P4 security notes on PR #207).** (A) `clanRefusalKey` reads own properties only (`Object.hasOwn(CLAN_LOCAL_KEY, reason)`), so `'constructor'` / `'toString'` / `'__proto__'` fall back to `clan.fallback` instead of resolving inherited `Object.prototype` members. (B) The inscription refusal map moved into `clan-reason.ts` as `INSCRIBE_PROBLEM_KEY` + `inscribeProblemKey` (own-property lookup, `inscribe.failed` fallback); `app/index.tsx` maps at the call site — `setInscribeProblem(inscribeProblemKey(result.reason))` — and `components/home/couplet-inscription-sheet.tsx` drops its local `PROBLEM_KEY` and resolves through the same function; §47's `RAW_REASON_SETTER` now also matches `setInscribeProblem(…reason)` and `couplet-inscription-sheet.tsx` is in `UI_FILES`. (C) A failed `readMyDecorations()` after a successful equip rendered `home.saveFailed` ("That could not be saved — nothing was changed…") for a READ; `homeReadRefusalKey` maps `not_authenticated` → `clan.signInNeeded`, `network_error` / `bad_response` / `request_failed` → `home.readFailed` (new key — EN "That could not be loaded. Please try again." / 中文「无法加载，请再试一次。」), anything else → `home.readFailed`, and the Home screen renders it at the equip read-failure site (`homeReadProblem`).

**Gates (`check:lib` §47).** New assertions cover: the split (`clanReasonOf` P0001 → `no_free_slot`, 23505 → `slot_taken`; `homeSaveRefusalKey('slot_taken')` → `ancestor.slotJustTaken`, `homeSaveRefusalKey('no_free_slot')` → `ancestor.noFreeSlot`, `clanRefusalKey('no_free_slot')` → `ancestor.noFreeSlot`; the exact EN + 中文 text of both keys; `ancestor.slotTaken` absent from both locales; a positive control that only the full-altar copy contains `archive`); the own-property lookups (`constructor` / `toString` / `__proto__` → fallback while `clan_name_invalid` still maps); `inscribeProblemKey` (four codes + fallback + idempotent on a mapped key) and `homeReadRefusalKey` (four read codes + fallback + `home.readFailed` copy in both locales); and the widened raw-screen detector. Fault-tested red → green: the P0001 rule put back on `slot_taken`, `clanRefusalKey` back to `??` lookup, `setInscribeProblem(result.reason)` restored, and `homeReadRefusalKey` reduced to its fallback — each turned `npm run check` red and the revert green (see the PR body).

### 12.78 · SCRUM-306 follow-up — `clan.tooManyClans` made door-neutral: the create door was told "leave one to join another" (finding `t_57a4ead1` at gate `t_36a391fd` on PR #208, card `t_40f39fe7`) (2026-12-31)

**Finding (P3, uiux-reviewer `t_57a4ead1`).** `too_many_clans` is raised by ONE trigger, `enforce_clan_member_limits` (`supabase/migrations/20261008120000_clan_management_api.sql:175`, *covers create_clan AND join_clan in one place*), and `clanRefusalKey('too_many_clans')` → `clan.tooManyClans` (`src/lib/clan-reason.ts`) is rendered at TWO doors: `src/components/clan-join.tsx` (join a clan) and `src/app/clan/create.tsx` (`setProblem(t(clanRefusalKey(result.reason)))`, create a clan). The §12.77 wording named only the join door — EN "You have reached the most clans you can join — leave one to join another." / 中文「你加入的宗族已达上限——请先退出一个宗族再加入。」 — so a player refused while **creating** a clan was told the cap was on clans they can *join* and to leave one *to join another*. Neither screen pre-checks the cap client-side, so the server raise is the only signal and the create door does show the sentence.

**Decision (settled — door-neutral single key, not re-opened here).** One trigger, one code, one mapped key, ONE door-neutral sentence; a per-door split would need a per-door refusal map for a wording nuance. Final copy: EN "You have reached the most clans you can belong to — leave one to create or join another." / 中文「你所在的宗族已达上限——请先退出一个宗族，再创建或加入另一个。」 (centred on "belong to" — 所在的宗族 = the clans you are in — with the `——` double em dash and `，` in the second clause kept for consistency with the file's copy).

**What changed.**
- `src/lib/i18n.ts` — `clan.tooManyClans` EN line + 中文 line only; no other entry touched.
- `src/lib/checks/run.ts` (§47) — the exact-string check now pins the door-neutral sentence in both locales, labelled `'clan.tooManyClans is door-neutral for create and join (EN + 中文)'` (same `&&` two-locale form).
- Docs — doc 15 §8.2 bullet, doc 27 §5.4 bullet, this entry, §12.77 sentence, `next-ai-context.md` roll-up note.
- Not changed: the server migration, `src/lib/clan-reason.ts` (classifier and maps), the key name `clan.tooManyClans`.

**Gates.** `npx tsc --noEmit` exit 0; `npm run check` exit 0 (`check:lib` 1322/1322, `check:copy` 23/23, `check:docs` 12/12). Fault-tested red → green: reverting the EN string to the §12.77 join-only wording turned §47 red (`✗ 1 of 1322 client-library checks FAILED` — `clan.tooManyClans is door-neutral for create and join (EN + 中文)`, exit 1); the revert back turned it green (`✓ all 1322 client-library checks passed`, exit 0).

### 12.77 · SCRUM-306 follow-up — refusal-code precision: `tablet_not_in_clan` split out of `clan_not_found`, `clan.tooManyClans` next step, `not_permitted` 22023 rule (roll-up `t_c9f89d6c`, findings `t_a8ca46d0` + `t_c46307b3`) (2026-12-31)

**Findings** (non-blocking, raised on PR #207 / head `19d6177`):
1. uiux-reviewer `t_a8ca46d0` — `clan_not_found` merged `clan % does not exist` / `no such clan` with `tablet % is not in clan %` / `ancestor % does not belong to clan %`, so on Home the player was told *their clan* could not be found when the clan exists and the tablet had left the altar. `clan.tooManyClans` read awkwardly in EN ("You are already in the most clans allowed.") and named no next step.
2. code-reviewer `t_c46307b3` — the `not_permitted` rule declared only SQLSTATE `42501`, but `a head cannot remove themselves — use leave_clan` is raised with `22023` (`20261008120000_clan_management_api.sql:281`), so that clause could never match (it degraded to `unknown` → `clan.fallback`). Plus a doc nit: doc 15's `### 8.2` heading sat above `### 8.1`.

**What changed** (no server change — the raised sentences and SQLSTATEs were verified against the migrations):
- `src/lib/clan-reason.ts` — new code `tablet_not_in_clan` (SQLSTATE `42501`); `clan_not_found` keeps only the clan-existence clauses. Both `CLAN_REFUSAL_KEY` and `HOME_SAVE_REFUSAL_KEY` map it to the new `ancestor.tabletNotOnAltar` key. New rule `{ code: 'not_permitted', sqlstates: ['22023'], pattern: /a head cannot remove themselves/ }`; the 42501 `not_permitted` rule keeps the other four clauses.
- `src/lib/i18n.ts` — new EN/中文 key `ancestor.tabletNotOnAltar` (EN "That tablet is no longer on this altar — nothing was changed." / 中文「这座牌位已不在神龛上——没有任何改动。」); `clan.tooManyClans` reworded to name the next step — the wording was later made door-neutral in §12.78 (final: EN "You have reached the most clans you can belong to — leave one to create or join another." / 中文「你所在的宗族已达上限——请先退出一个宗族，再创建或加入另一个。」).
- `src/lib/checks/run.ts` (§47) — the two tablet/ancestor classifier cases now expect `tablet_not_in_clan`; added `22023 → not_permitted`, `42501 → unknown` for the head-remove sentence, resolver checks for `tablet_not_in_clan` on both maps, and copy checks pinning the new `ancestor.tabletNotOnAltar` and `clan.tooManyClans` sentences in both locales.
- Docs — doc 15 §8.2 moved below §8.1 (numeric order restored) with the three refinements recorded; doc 27 §5.4 bullet extended; `next-ai-context.md` note extended.

**Not changed (note only, carried from `t_a8ca46d0`):** `clan.notClanHead` also covers `only an elder or above may share the invite code`, which overstates the rule for an elder-only action. It is not rendered today because `src/app/clan/manage.tsx` discards `fetchClanCode` failures; revisit if that error is ever surfaced.

**Gates.** `npm run check` exit 0 (`check:lib` 1322/1322, +5 over the 1317 baseline; `check:copy` 23/23; `check:docs` 12/12). Fault-tested red → green: changing the tablet rule back to `clan_not_found`, moving the head-remove clause back to 42501, and reverting either copy string turned §47 red (6 of 1322 failures); the reverts turned it green.

### 12.76 · SCRUM-306 — raw Postgres refusal text leaves the screen: stable codes from `clan-reason.ts` + mapped copy at every clan and Home render site (card `t_d052aac1`) (2026-12-30)

**Finding.** security-engineer audit `t_56bb4d0f` (comment 394 §1 items 1–2) and uiux-reviewer finding F53: `reasonOf()` in `src/lib/clan-api.ts` (and its twin in `src/lib/decorations.ts:143`) returned `error.message`, so Postgres raise sentences (`not signed in`, `clan 3f2a… does not exist`, `the caller is not a member of this clan`, `only a clan head may re-roll the invite code`) reached the player's screen in English on the 中文 locale, and `clan/scan.tsx` rendered the camera module's `e.message`.

**Decision — ONE prose-matching table, in an import-free module.** `src/lib/clan-reason.ts` (mirrors `purchase-refusal.ts` / SCRUM-242, imports nothing so `check:lib` can load it) owns: the closed `CLAN_REFUSAL_CODES` union (22 codes — `no_free_slot` is added by §12.79); `REFUSAL_RULES` — each rule a regex over the raised text plus the SQLSTATE(s) the migration raises it with; `clanReasonOf(error)` returning a code and never the message (`unknown` for an absent/unreadable/unmatched error); `CLAN_REFUSAL_KEY` (clan screens) and `HOME_SAVE_REFUSAL_KEY` (ancestor/decor sheets), both total `Record<ClanRefusalCode, i18nKey>`; `CLAN_LOCAL_KEY` for the API's own non-server reasons; `clanRefusalKey` / `homeSaveRefusalKey` resolving any string to a key with the context fallback. **Alternatives considered:** (a) typed `DETAIL JSON` refusals on every clan RPC (the SCRUM-242 shape) — correct long-term, but needs migrations and is outside this card → noted on the card as a follow-up decision for the PM; (b) SQLSTATE-only classification — cannot separate `42501 not signed in` from `42501 the caller is not a member` or `42501 only a clan head may …`. Prose matching is accepted only because the RPCs raise fixed sentences and a missed rule falls back to `unknown` → the localised fallback, never the message. The raise sentences are pinned by `check:lib` §47 (31 classifier cases + 9 unreadable inputs + both locale tables scanned for raise sentences).

**Naming note.** Founding-head refusals (`the founding head cannot be removed` / `the founding head's role cannot be changed`) get their own `founder_protected` code instead of riding on `not_clan_head` — the actor may be the head. `leave_needs_successor` also covers `there is nobody to succeed you — name a successor, promote a co-head, or delete the clan`; `last_head` covers `a clan must keep at least one head — promote a co-head first`. Every other code uses the card's name.

**Copy.** New EN + 中文 keys: `clan.fallback`, `home.saveFailed` (the card's two fallback sentences), `clan.signInNeeded`, `clan.tooManyClans`, `clan.tooManyJoins`, `clan.notClanHead`, `clan.founderProtected`, `clan.notFound`, `clan.ancestorCapReached`, `clan.slotTaken`, `clan.shrineBusy`, `clan.notPermitted`, `clan.nameRule`, `clan.noClan`, `decor.problemNotOwned`, `decor.problemWrongSlot`, `ancestor.problemNotPermitted`, `ancestor.noFreeSlot`, `ancestor.slotJustTaken` (§12.79 replaces `ancestor.slotTaken`), `invite.cameraUnavailable`. Existing keys reused: `clan.alreadyMember`, `clan.invalidCode`, `clan.leaveNotMember`, `clan.leaveSelfSuccessor`, `clan.leaveStrangerSuccessor`, `clan.leaveNoSuccessor`, `ancestor.capReached`.

**Sites converted.** `clan/create.tsx`, `clan/manage.tsx` (rename / remove / role / delete / leave / re-roll), `clan/book.tsx` (also `clan_none` → `clan.noClan`), `components/clan-join.tsx`, `clan/scan.tsx` (`onMountError` → `invite.cameraUnavailable`), `app/index.tsx` (ancestor save/archive + decoration equip/read), `lib/clan-api.ts` (`save_ancestor` unreadable payload → `unknown`), `lib/decorations.ts`. Comments at `clan-api.ts`, `manage.tsx` and `index.tsx` now describe the code contract.

**Sibling APIs (noted on the card, not widened).** `account-api.ts`, `home-api.ts`, `league-api.ts`, `offerings-api.ts` and `user-profile.ts` still put `error.message` in `reason`; their screens map or discard it and never render it. They keep the old shape; giving them the same closed-code contract is a follow-up.

**Gates.** `npm run check` exit 0 (`check:lib` 1317/1317, +60 in §47; `check:copy` 23/23; `check:docs`). Fault-tested red → green: a rule mapped to the wrong code, a raise sentence pasted into `clan.fallback`, and `setProblem(result.reason)` restored in `create.tsx` turned the suite red (6 failures of 1317) and the reverts turned it green.

### 12.74 · SCRUM-298 follow-up — the three residual local comment strippers converted (roll-up `t_05b387dd`, finding at gate `t_0524369c`) (2026-12-30)

**The finding** (`t_0524369c`, security-engineer at sign-off on PR #190, head `471d296a`): PR #190 converted 7 source-reading sites to the shared helpers and closed its enumerated findings, but **three local comment strippers of the same family remained** outside its scope — in `edgeFunctionChecks()` (and its `code` helper), `edgeErrorSurfaceChecks()` (its own `code` helper) and `accountChecks()`'s `display_label` privacy gate. On `471d296a`, measured on a clean export:

1. `supabase/functions/purge-storage/index.ts` — `let authorised = await acceptsSecretKey(presented);` → `let authorised = false; const _s = 'await acceptsSecretKey(presented)';` → **GREEN 1237/1237**. The literals-kept view let a quoted string satisfy the edge-function auth gate.
2. `src/lib/account.ts` — append `const _u = 'https://x'; const _bad = { display_label: 'real name' };` → **GREEN 1237/1237**. The `replace(/\/\/.*$/gm, '')` pass truncated the line at the `//` of `https://`, hiding a real `display_label:` write from the privacy gate.

**What changed (one file — `src/lib/checks/run.ts`).** All three sites now read the shared module-level helpers from §12.72; no local comment-stripping regex remains except the SQL `--` stripper in `storageBucketConfigChecks`.

| site | view | gates now read |
|---|---|---|
| `accountChecks()` `display_label` privacy gate | `codeOnly(src)` | `/display_label\s*:/` absence — a URL literal on the line no longer truncates it, and a quoted `'display_label:'` text no longer trips it |
| `edgeFunctionChecks()` | `codeOnly` for call/identifier gates (`acceptsSecretKey`, gate throttle + order, `if (!authorised)`, CORS-leak regex, `operatorJson`/`operatorFail`, `.storage.from(`, `.remove(`, `if (removeError)`, `await survivingPaths(`); `stripComments` for literal-pinned gates (`rpc('purge_storage_token_ok'`, `.from('storage_purge_queue')`, the env key names, `digest('SHA-256'`) | a quoted `await acceptsSecretKey(presented)` no longer satisfies the auth gate; offsets are preserved in both views so the `indexOf` order checks stay valid across them |
| `edgeErrorSurfaceChecks()` | `codeOnly` for the `fail(...)` leak scan and the positive controls; the `operatorFail('roll_failed'` ordering gate requires the call to be code at the matching raw offset | comments and quoted literals are no longer scanned as calls |

**Guard checks added (3, §35/§36/§17) — the fault class is now pinned in the suite itself:** the `acceptsSecretKey` regex does not match a quoted literal but does match the real call; the `display_label` gate fires on a `https://`-literal line with a real write and stays quiet on a non-write; a `fail(...)` written only as text inside a quoted literal is not scanned.

**Evidence.** `node src/lib/checks/run.ts` → exit 0, **1241/1241** (baseline before the change: 1238/1238; +3 guard checks). Fault tests, each applied to a clean `git archive` export with the new `run.ts`, run, then the file restored:

| fault | result |
|---|---|
| baseline (no fault) | **GREEN** — 1241/1241 |
| `purge-storage/index.ts:94` → `let authorised = false; const _s = 'await acceptsSecretKey(presented)';` | **RED** — 2 of 1241 (`2 scheduler gates accept EITHER secret key`, `both operator gates throttle failed attempts before the key compare`) |
| `purge-storage/index.ts:94` → `let authorised = false; // await acceptsSecretKey(presented)` | **RED** — same 2 gates |
| `src/lib/account.ts` append `const _u = 'https://x'; const _bad = { display_label: 'real name' };` | **RED** — 1 of 1241 (`…and NO client file writes display_label`) |
| `weekly-roll/index.ts:67` `operatorFail('roll_failed', 500)` → trailing comment form | **RED** — 1 of 1241 (`weekly-roll logs the RPC message server-side before answering roll_failed`, `fail@-1`) |
| `weekly-roll/index.ts:67` same call text moved into a quoted string | **RED** — same gate |
| a real `fail("x", 500, error.message)` appended in `purge-storage` | **RED** — 1 of 1241 (`no fail(...) in the 8 functions … carries error-derived text — 47 calls scanned`) |
| the same text inside a quoted string | **GREEN** — not scanned |
| `_shared/env.ts` `digest('SHA-256'` → `digest('MD5'` | **RED** — 1 of 1241 (`the secret-key gate compares SHA-256 digests`) |
| restored baseline | **GREEN** — exit 0, 1241/1241 |

**US$0.00** — local node only; no dependency change, no migration, no build, no AI call.

### 12.72 · SCRUM-298 — one shared comment/literal stripper for the source-text gates (roll-up `t_32708248`, finding `t_04fd6481`) (2026-12-30)

**The finding (`t_04fd6481`, security-engineer at sign-off gate `t_0d8ff6e0` on PR #185, head `19a16d74`).** Two P4 gate-hardening items, both non-blocking:

1. **Sibling strippers were still full-line-only.** PR #185 (§12.70 on that branch) replaced the stripper inside `telemetryChecks()` only; the other local strippers in `src/lib/checks/run.ts` matched `^\s*\/\/.*$` — so a trailing `//` comment on a code line survived them. Measured on #185's head: replace `src/app/settings.tsx:172`'s real withdrawal call with `? await Promise.resolve({ ok: true }); // recordConsent('analytics', false, NOTICE_VERSION)` → `node src/lib/checks/run.ts` exit 0, 1220/1220. The privacy-control gate was satisfiable by a comment while the withdrawal path was gone.
2. **A preserved `https://` string satisfied the §38 gates.** Even #185's trailing-aware regex `(^|[^:])\/\/.*$` keeps the `//` of a URL, so moving the call text into a quoted `'https://x.app/await resetTelemetryConsent().catch(() => {})'` string still passed.

**What landed — one module-level harness, two views, no per-function duplicate (`src/lib/checks/run.ts`).**

| helper | view | gates that use it |
|---|---|---|
| `stripComments(src)` | block + `//` comments (full-line **and** trailing) blanked; quoted literals kept verbatim | literal-pinned gates — `testID="…"`, an i18n key, `select('…')`, a DSN/secret-absence regex |
| `codeOnly(src)` | the same comments stripped **and** the contents of `'…'` / `"…"` / `` `…` `` literals blanked (template `${…}` expressions stay code) | call/identifier gates — a call must be code, not text inside a string |
| `callSites(raw, code, pattern)` | matches `pattern` against the `codeOnly` view and returns the **raw** source slice at the same offsets | argument-pinned call gates (`recordConsent('analytics', false, NOTICE_VERSION)`): the call must be code **and** the kind literal must be the real argument |

Both views are character scanners that replace removed characters with spaces (newlines kept) rather than deleting them, so **every offset is preserved** — `indexOf` order comparisons (`SIGN_IN_REQUIRED` before `readIntroSeen()`, the sign-out call order) stay valid on either view, and `callSites` can read the original argument text back at the same index. The scanner tracks `'`/`"`/backtick literals (with escapes and `${…}` nesting), block and line comments, and regex literals (so `/\/*/` and `/\/\//g` are not read as comments); `://` inside a literal needs no special case because the literal is consumed whole.

**Sites converted from full-line-only to the shared helpers (7, all in `src/lib/checks/run.ts`).** §46 `harnessChecks()` (new, 5 checks) pins the stripper itself: trailing `//` removed, `https://` URL kept, `/* … */` removed, a quoted call text blanked by `codeOnly`, a template expression kept as code, offsets preserved.

| site | source | gates now read |
|---|---|---|
| `itemBurnChecks()` intro screen | `src/app/onboarding.tsx` | literal `introScreenJs`, code `introScreenCode`; decline calls via `callSites` |
| `itemBurnChecks()` boot | `src/app/_layout.tsx` | literal `layoutJs`, code `layoutCode` (incl. the `indexOf` order check) |
| `featureFlagChecks()` | `feature-flags-api/hook.ts`, `_layout.tsx`, `store.tsx`, `rewarded-ad-gate.tsx`, `reward.tsx` | literal for `rpc('client_feature_flags')` / the cash-rail JSX predicate; `codeOnly` for the layout, ad-gate and reward gates |
| `storeChecks()` | store/home/decoration sources | shared `stripComments` (literal-pinned JSX/data gates — they were already text assertions); `codeOnly` for `setCustomize(false)` and the `SLOT_CATEGORY` absence gate |
| `consentChecks()` | walk of `src/**`, `reward.tsx`, `preparing.tsx` | `codeOnly` for `recordConsent(` / `readConsent(` / `isConsentRequired` call gates; `callSites` for the `granted: true` and withdrawal (`analytics`, `false`) gates; literal `src` for the hosted-policy row |
| `telemetryChecks()` (§38) | `telemetry.ts`, `_layout.tsx`, `settings.tsx`, `account.ts` | `codeOnly` for every call/identifier gate (`resetTelemetryConsent`, `syncTelemetryConsent`, `Sentry.init(`, `Sentry.close()`, `scrubCrashEvent`, the sign-out slice + order); literal `clean` for the DSN/secret-absence regex |
| `settingRowChecks()` | `settings.tsx`, `locale-toggle.tsx` | shared `stripComments` (literal `testID` gates) |

**The convention, stated once — these gates assert source text, not an AST.** No parser is importable (`run.ts` is a zero-dependency harness; `typescript` is not in the worktree tree it runs under), so the stripper is a scanner, not a parse. Gates that pin a **literal value** (a `testID`, a selected column list, an i18n key) must keep string contents and therefore assert source text: a literal-value fault can be written as text. Gates that assert a **call or identifier** read `codeOnly` (and `callSites` when an argument value must be pinned), so a quoted string holding the call text no longer satisfies them. That is the boundary; anything stronger needs a real parser.

**Relationship to PR #185.** #185's `stripComments` regex and its `settingsSrc`/`accountSrc` slices inside `telemetryChecks()` are subsumed by the shared helpers here — this PR converts the §38 gates to `codeOnly`/`callSites`, which is what closes finding 2. Whichever of the two PRs merges first, the second keeps the module-level `stripComments`/`codeOnly`/`callSites` and drops #185's local regex.

**Evidence.** `node src/lib/checks/run.ts` → exit 0, **1237/1237** (baseline before the change: 1232/1232; +5 §46 harness checks) · `npm run check:lib` 1237/1237 · `npm run check:docs` 12/12 · `npm run check:copy` 23/23 · `npx tsc --noEmit` exit 0 (with the project's `node_modules` linked in; the worktree alone has none and fails on `@sentry/react-native` in untouched files). Fault tests (each applied to the working tree, `node src/lib/checks/run.ts` run, file restored):

| fault | result |
|---|---|
| `settings.tsx:172` withdrawal call → `Promise.resolve(); // recordConsent('analytics', false, NOTICE_VERSION)` | **RED** — `…and a WITHDRAWAL is recordable` |
| `settings.tsx:172` withdrawal text moved into a quoted string | **RED** — same gate |
| `settings.tsx:253` runSignOut `resetTelemetryConsent()` → `const _noop = 0; // …` | **RED** — 3 of 1237 (§38 sign-out gates) |
| `settings.tsx:253` call text moved into `'https://x.app/await resetTelemetryConsent().catch(() => {})'` | **RED** — same 3 gates (finding 2's measured fault) |
| `onboarding.tsx:104` `markIntroSeen()` → trailing comment | **RED** — `…and it records the fact on the way out` |
| `onboarding.tsx:130` `recordConsent('first_run', true, NOTICE_VERSION)` → trailing comment | **RED** — `…the first-run notice records …` |
| `onboarding.tsx:130` same call text moved into a quoted string | **RED** — same gate |
| `_layout.tsx:114` `readIntroSeen()` → trailing comment | **RED** — 2 of 1237 (boot gate + order gate) |
| `_layout.tsx:180` `useFeatureFlags()` → trailing comment | **RED** — `the app reads the flags at launch` |
| restored baseline | **GREEN** — exit 0, 1237/1237 |

**US$0.00** — local node only; no dependency change, no migration, no build, no AI call.

### 12.71 · Migration replay-safety (review Rule 2) — the five files are APPLIED, so no edit; the guard is a pre-apply check (SCRUM-47 finding `t_5bf3fc63` · roll-up `t_d54f835b`, 2026-12-30)

**The finding** (code-reviewer on the pre-apply risk review `t_d86b4057`, 2026-12-30 11:09): Rule 2 of
the migration-review checklist requires replay-safe statements (`drop … if exists`,
`add column if not exists`, `create table if not exists`) so that a re-run of a file cannot abort
mid-way. Fourteen bare sites in five **then-pending** Play-rail migrations violated it:

| migration | bare sites |
|---|---|
| `20261229140000_play_purchase_grant.sql` | `create table public.play_products` (:101) · `create table public.play_purchases` (:143) |
| `20261229160000_play_revocation.sql` | `create table public.play_revocations` (:116) |
| `20261229190000_play_purchase_consume.sql` | `add column consumable` (:102) · `add column consumed_at` (:109) · `drop function public.begin_play_purchase(uuid, text)` (:159) |
| `20261229220000_play_slots.sql` | `drop constraint play_products_grant_shape` (:173) · `play_products_kind_check` (:174) · `add column slots` (:177) · `drop constraint play_purchases_kind_check` (:200) · `add column slots_granted` (:203) · `add column clan_id` (:204) · `drop constraint ancestors_slot_check` (:214) |
| `20261229240000_play_revocation_slots.sql` | `add column slots_reversed` (:60) |

**Why no file was edited — the condition lapsed five minutes after the finding.** The apply card
`t_a66fe632` (PM, after the `t_d86b4057` GO) ran `db push --yes --include-all --remote` at
**2026-12-30T03:14:39Z** (11:14 SGT) — the finding was raised at 11:09 and the roll-up card was
created at 11:35. All five files are now in the hosted ledger, and an applied migration is never
edited: a change to executable SQL of an applied version goes in a **new** version number
(`AGENTS.md:173`, `handover-prompt.md:108`; comment-only edits are the one exception, and these
are not comment-only). Replay-safety is a property of a file that will still be applied — the
ledger applies each version once (`supabase_migrations.schema_migrations.version` is the PK), so
the guard has no effect on an already-recorded version, and retro-fitting `if exists` would edit
five applied files for zero operative change.

**The one pending file is already replay-safe.** `20261230130000_play_slots_edit_cap_lock.sql` is a
single `create or replace function public.enforce_ancestor_cap()` (the only top-level statement in
the file, :62) — no `drop`, no `add column`, no `create table`. So the pending set carries no
Rule 2 gap today.

**Convention recorded (settled).** Rule 2 is checked against the **pending** set before `db push`,
not retro-applied to recorded versions. A migration that is applied is immutable; a defect found
after apply is fixed forward.

**Evidence (run in the roll-up worktree, 2026-12-30, `origin/main` `fcb1793`):**

```
$ npx supabase migration list --remote        # target yercgevebxvtzkgctfai · production
total 77 pending 1
PENDING 20261230130000 2026-12-30 13:00:00    # every other file, incl. the five above, is applied

$ grep -nE '^(create|alter|drop|select|insert|update|revoke|grant|comment)' \
    supabase/migrations/20261230130000_play_slots_edit_cap_lock.sql
62:create or replace function public.enforce_ancestor_cap()

$ git grep -nE 'add column (consumable|consumed_at|slots|slots_granted|clan_id|slots_reversed)|drop function public\.begin_play_purchase|drop constraint |^create table public\.play_' \
    origin/main -- supabase/migrations | wc -l
14                                            # the sites in the table above, unchanged
```

`t_a66fe632` metadata: `remote_after: 76`, `pending_after: 0`, `timestamp_utc:
2026-12-30T03:14:39Z` (the 77th file, `20261230130000`, is the only one left pending).

**Gap left open:** no local gate enforces Rule 2 (`npm run check:sql` checks version uniqueness and
structure only). A pre-push replay-safety check scoped to pending files is a separate decision —
nothing in the tree consumes the hosted ledger at check time, so a gate would need an explicit
opt-out/allowlist for the 14 recorded sites.

**Gap closed — the gate exists (`t_f681a365` → `t_d28b9858`, 2026-12-30).**
`supabase/checks/replay-safety.js` (zero dependencies, offline) runs inside `npm run check:sql`
next to `sql-structure.js` and as its own CI step. Scope is a **version cutoff**:
`REPLAY_SAFETY_FROM_VERSION = '20261230000000'` — every migration whose 14-digit prefix is `>=`
the cutoff must be replay-safe, and every file below it is grandfathered (never flagged). On
`origin/main` `5429b0d` that is 1 of 77 files checked (`20261230130000_play_slots_edit_cap_lock.sql`,
clean) and 76 grandfathered. Flagged top-level statements: bare `create table`, `create [unique]
index`, `alter table … add [column]`, `alter table … drop constraint`, `drop <object>`, `insert
into [public.]app_config` without `on conflict`, `alter type … add value` — each reported as
`file:line: replay-unsafe <class> — write: <fix>`. The cutoff was chosen over pending-only
(needs the hosted `schema_migrations` ledger; `check:sql` is offline) and over a per-site
allowlist (69 bare sites in 10 files on `origin/main` `5429b0d` is most of the history).
Pending-only pre-push checking stays out of scope.

### 12.68 · SettingRow — a 44 dp switch target around the 32 px pill, and row text that wraps at ×1.5 (SCRUM-298 follow-up · `t_421a6d8a`, 2026-12-30)

**Scope.** PM decision on `t_66797b2a` (source finding: SCRUM-298 P3 `t_dcc5c14f`, uiux-reviewer, PR #178 review 6554217730 item 3 — **option (a): open a design-system card for `SettingRow`**). Both halves ship in ONE change set; no i18n copy changed.

**The rule, recorded once.**

- **A SettingRow's trailing control carries a `TOUCH_TARGET` (44 dp) Pressable box on both axes, with the visible pill as a child at its board geometry.** `hitSlop` is not the tool: React Native clips it to the parent's bounds, and LocaleToggle's Pressable parent is the 32 px track — so a slop inside the track is clipped. The existing app pattern (`capture.tsx` zoom pill: `ZOOM_PILL_SIZE = TOUCH_TARGET / 2` inside a 44 dp box) is the one followed.
- **The row's text wraps; it never truncates.** The label is capped at `numberOfLines={2}`; the sub carries **no** `numberOfLines` (uncapped). `allowFontScaling={false}` is never set on SettingRow or LocaleToggle content copy — doc 14 **N11** honours system font scaling to **×1.5**. The row is `minHeight: SETTINGS_ROW.h` (56), so it grows with the wrapped text.

**Item 1 — what changed.**

| control | before | after |
|---|---|---|
| `settings-analytics-toggle` Pressable (`src/app/settings.tsx`) | visible + tap target were one 64×32 pill | Pressable `styles.switchTarget` (`minWidth`/`minHeight: TOUCH_TARGET`) wrapping `styles.switchTrack` — the unchanged 64×32 r16 pill — as its child |
| `LocaleToggle` segments (`src/components/locale-toggle.tsx`) | each Pressable was the 28 px-tall chip inside the 32 px track | 118×44 `box` (hit box) with two 57×44 `segmentTarget` Pressables around the unchanged 57×28 chips; the 118×32 r16 track is an absolutely-positioned `pointerEvents="none"` background |
| `src/app/account.tsx` | margins computed from a 32 px toggle | `TOGGLE_H = LOCALE_PILL.h`; margins subtract `TOGGLE_OVERHANG = (TOUCH_TARGET − LOCALE_PILL.h) / 2 = 6` dp so the visible track stays at `A.toggle.y` (424) and the privacy note at `A.privacy.y` (474) |

⚠️ **LocaleToggle had the same defect** (28 px Pressable inside 32 px track) and was fixed in the same PR — it is rendered by both Settings (language row) and Account (`account-language`).

Row height: the 44 dp target fits inside the 56 dp `minHeight` row, so rows stay 56 dp at ×1.0.

**Item 2 — measured fit at the new geometry.** Budget = screen width − 40 (content padding) − 16 − 12 (row insets) − trailing width. Trailing: LocaleToggle 118 · analytics switch 64 · chevron 24 · inert row 0. Cells are line counts at ×1.0 / ×1.15 / ×1.5 (PIL/FreeType: Roboto-Bold 15, Roboto-Regular 11.5, Noto Sans CJK SC).

| row | budget@360 | budget@390 | EN label@360 | EN label@390 | EN sub@360 | EN sub@390 | ZH label@360 | ZH label@390 | ZH sub@360 | ZH sub@390 |
|---|---|---|---|---|---|---|---|---|---|---|
| language | 174 | 204 | 1/1/1 | 1/1/1 | 2/3/3 | 2/2/3 | 1/1/1 | 1/1/1 | 2/2/3 | 2/2/2 |
| notifications (inert) | 292 | 322 | 1/1/2 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 |
| retention (inert) | 292 | 322 | 1/1/1 | 1/1/1 | 1/1/2 | 1/1/2 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 |
| analytics (switch) | 228 | 258 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 |
| export (inert) | 292 | 322 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 |
| deleteAll (chev) | 268 | 298 | 1/1/1 | 1/1/1 | 2/2/2 | 1/2/2 | 1/1/1 | 1/1/1 | 1/1/2 | 1/1/1 |
| policies (chev) | 268 | 298 | 1/1/2 | 1/1/2 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 |
| signOut (chev) | 268 | 298 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 | 1/1/1 |

⚠️ **Why the sub is uncapped and not `numberOfLines={2}`.** The longest sub is the **language row's**, whose trailing LocaleToggle leaves only **174 dp** at 360 dp: `settings.languageSub` measures **312.7 px** at ×1.0, **359.4 px** at ×1.15 and **469.1 px** at ×1.5 (EN) — 2 / 3 / 3 lines. A 2-line cap would still truncate it at ×1.15. The label holds at 2 lines: the widest is `policies` EN 331.2 px @×1.5 against 268 dp → 2 lines, and it stays 2 lines at ×2.0 (Android's ceiling).

**Item 3 — the gate.** `check:lib` §45 (`settingRowChecks()` in `src/lib/checks/run.ts`, 13 checks; total **1215 → 1228**): the analytics hit box is TOUCH_TARGET on both axes with the 64×32 r16 track as its child, LocaleToggle's box/segment targets are TOUCH_TARGET tall with LOCALE_PILL geometry intact, SettingRow's label is `numberOfLines={2}`, its sub has no line cap, `allowFontScaling` is absent from both slices, and the row uses `minHeight`. **Fault-tested red → green:**

| fault | result |
|---|---|
| `switchTarget` back to `minWidth: 64, minHeight: 32` | 🔴 `the analytics switch hit box is TOUCH_TARGET (44 dp) on both axes` (1 of 1228) |
| `rowSub` back to `numberOfLines={1}` | 🔴 `SettingRow's sub has NO line cap — it wraps to as many lines as ×1.5 needs` (1 of 1228) |
| `allowFontScaling={false}` on the label | 🔴 that check + the label-wrap check (2 of 1228) |
| LocaleToggle `segmentTarget` back to 28 px | 🔴 `LocaleToggle's box and both segment targets are TOUCH_TARGET tall` (1 of 1228) |
| visible track changed to 44 px (`minHeight: 44`) | 🔴 `…and the visible track stays the board's 64×32 r16 pill` (1 of 1228) |
| restored | 🟢 all 1228 pass |

**Evidence.** `npx tsc --noEmit` 0 · `npm run check` 0 (30 steps; `check:lib` 1215 → **1228**; `check:docs` 12; `check:framing` 241; design-system contrast 157 / credits 13 / responsive 21) · **on glass: none** — `adb devices` empty, 2026-12-30 10:44; the outstanding /settings confirmation at 360/390 dp EN+ZH, ×1.0 and ×1.5 stays tracked on roll-up card `t_5f1a32f0` (finding item 1). **US$0.00** — local Node only.

**Merge onto `origin/main` `b91e55b` (PR #155 / SCRUM-299).** §12.69 landed at the same doc-19 anchor as this section; the merge keeps **both** (§12.68 then §12.69). `follow-up-items.md` also had to stay under the `check:docs` 30 KB ceiling: this card's row was shortened and a stray `||`-prefixed row under §4 that duplicated the §3 `consent_records` scratch row verbatim was dropped (30,666 bytes after). Re-run on the merged tree: `npx tsc --noEmit` 0 · `npm run check` 0 (30 steps; `check:lib` **1228**, `check:docs` 12, `check:sql` 76/76, `check:play` 264) · PR CI green.

### 12.73 · SCRUM-47 — the altar-slot cap on DIRECT writes: a slot-index guard trigger for `public.ancestors` INSERT, a changed UPDATE slot, an unarchive and a clan change (roll-up `t_9ed332e2`, P4 findings at gate `t_a11df579` and on roll-up `t_302873f3`) (2026-12-30)

**The finding** (P4, security-engineer at gate `t_a11df579` on PR #182 head `7a36f2e`, target card `t_c8c8535b`). `public.ancestors` is directly writable by an authenticated elder / head / co_head (RLS `ancestors_insert_elder` / `ancestors_update_elder`, `20261004091500_rpc_app_surface.sql`). The `save_ancestor` RPC refuses an insert at a slot at or above the clan cap (`p_ancestor_id is null and v_slot >= v_cap` → `P0001 no altar slot is free in this clan`), but the direct path is guarded only by the `live_count >= cap` count check: a direct `insert into public.ancestors (clan_id, surname, slot) values (<clan>, 'DirectHigh', 50)` at cap 10 with one live row passes it (`1 < 10`) and places a tablet at slot 50 while the clan cap is 10. **Measured on an isolated stack reset to `main`'s pre-#182 migrations (2026-12-30): the direct INSERT is ADMITTED, and a direct UPDATE moving a tablet to slot 10 at cap 10 is ADMITTED too** — the trigger layer carried no slot-index rule at all (the UPDATE-path rule is PR #182's `20261230130000`, merged as `fcb1793` while this card was in flight). P4 — placement / data-quality only: the count cap (`23514`) still holds, no row is destroyed, no paid lever is bypassed, the accepted post-lowering state (a live tablet at an index ≥ cap) is reachable sequentially after any cap lowering, and the app writes ancestors only through `save_ancestor` (`src/lib/clan-api.ts`), so this needs a hand-crafted PostgREST call by an elder of the clan.

**What landed** — `supabase/migrations/20261230140000_ancestor_slot_cap_guard.sql`: `public.enforce_ancestor_slot_cap()` (`security definer`, `set search_path = public`) bound by the trigger `ancestors_slot_cap_guard` (BEFORE INSERT OR UPDATE, FOR EACH ROW) on `public.ancestors`. The rule: `new.archived_at is not null` returns early (archiving never trips); the cap is read `for share` (serialises against `record_play_revocation`'s `for update` on the clan row, the cap-lowering transaction); a **legal slot index (`0..99`) at or above the cap → `P0001 altar slot <n> is at or above the clan altar cap (<cap>)`** on INSERT, and on an UPDATE that CHANGES `slot`. An UPDATE that keeps the slot (a rename, `p_slot` null) still passes at an index above a lowered cap; a move to a slot below the cap passes. EXECUTE is revoked from `anon` / `authenticated` / `service_role` / `public` (as for every trigger function in `public`, `20261003091500_revoke_trigger_function.sql`) and the function carries the what-only `comment on function`. No table, column, constraint, index or RLS policy changed; no RPC re-declared; the count cap (`live_count >= cap`, `23514`) is untouched.

**⚠️ Why its own trigger function, NOT another `create or replace` of `enforce_ancestor_cap()`** (the disposition of the finding's suggested fix). Two migrations re-declare that function IN FULL — `20261230120000_play_slots_hardening.sql` (PR #179 `t_b956d13f`, **still open**, the `for share` cap read) and `20261230130000_play_slots_edit_cap_lock.sql` (PR #182 `t_c8c8535b`, **merged as `fcb1793`**, the UPDATE-path slot rule). Any definition written here would be overwritten the moment either of those files is applied AFTER this one — and `supabase db push` applies pending migrations in version order, so an older pending prefix lands after a newer applied one. **That is measured, not hypothetical:** on the rebased tree (`20261230130000` already applied) applying PR #179's `20261230120000` strips the UPDATE-path slot rule back out of `enforce_ancestor_cap()` (`position('altar slot' in pg_get_functiondef(...))` → **0**) and PR #182's own suite `supabase/tests/play_slots_edit_cap.sql` goes red at **E1b**, while `supabase/tests/ancestor_slot_cap.sql` stays **43/43 green** on the separate trigger. A separate function and trigger is order-independent: no `create or replace` of `enforce_ancestor_cap()` can remove it. While `20261230130000` is the latest body the UPDATE half is also enforced there with the identical message and SQLSTATE; triggers fire in name order (`ancestors_enforce_cap` before `ancestors_slot_cap_guard`) so the two agree rather than conflict. Lock order is unchanged: the `ancestors` row lock first, then the `clans` row share lock — the order `enforce_ancestor_cap()` takes since `20261230120000`.

**The `0..99` range carve-out is load-bearing.** The rule applies to a legal slot index only, so `ancestors_slot_check` (`0..99`, `23514`) still owns out-of-range values unchanged. Fault-tested: with the range guard removed, `supabase/tests/play_slots.sql` goes red at `S8b` (`ERROR: altar slot 100 is at or above the clan altar cap (11)` where the suite expects `check_violation`); restored → 103/103 green.

| piece | file | what it does |
|---|---|---|
| migration | `supabase/migrations/20261230140000_ancestor_slot_cap_guard.sql` | `enforce_ancestor_slot_cap()` + trigger `ancestors_slot_cap_guard`: slot ≥ cap → `P0001` on INSERT and on a changed UPDATE slot, `for share` cap read, EXECUTE revoked |
| tests | `supabase/tests/ancestor_slot_cap.sql` (**43 assertions**, T1–T12) | shape + ACL · **a direct AUTHENTICATED elder INSERT at slot 50 at cap 10 → `P0001`, nothing written (the finding's case)** · the boundary at slot == cap · positive control (slot 3 admitted) · the slot rule fires below the count cap (9 live, slot 12 → `P0001`) · the count cap still refuses `23514` at 10 live · a direct UPDATE to slot 10 → `P0001`, slot unchanged · cap lowered to 6 with tablets above it: rename admitted, move to slot 6 → `P0001`, move to slot 4 admitted, archiving admitted · the `save_ancestor` RPC path unchanged (`P0001 no altar slot is free in this clan`) · teardown leaves no residue |
| docs | this section · `next-ai-context.md` | finding disposition, the why-own-trigger ordering constraint, pending `db push` note |

**Evidence (measured 2026-12-30, isolated stack `JossPaperAR_t9ed332e2`, ports 653xx, reset to `main`'s migrations + this file).**

| probe | result |
|---|---|
| main state — `set role authenticated` as an elder, `insert into public.ancestors (clan_id, surname, slot) values (<clan>, 'DirectHigh', 50)` at cap 10 | **ADMITTED** (the finding) |
| main state — `update public.ancestors set slot = 10` at cap 10 | **ADMITTED** |
| with `20261230140000` — the same direct INSERT | `P0001 altar slot 50 is at or above the clan altar cap (10)` |
| with `20261230140000` — `save_ancestor` insert at `p_slot` 50 | `P0001 no altar slot is free in this clan` (unchanged) |
| full suite on the stack, **fresh `db reset`** of `main`'s 77 migrations + `20261230140000` | **43/43 files PASS** (`ancestor_slot_cap.sql` **43/43**, `play_slots_edit_cap.sql` 19/19, `play_slots.sql` 103/103, `play_revocation_slots.sql` 47/47) |
| PR #179's `20261230120000` applied AFTER `20261230130000` (the hosted out-of-order shape) | `enforce_ancestor_cap()` loses the UPDATE slot rule (`position('altar slot' …)` → 0) and `play_slots_edit_cap.sql` goes **red at E1b**; `ancestor_slot_cap.sql` stays **43/43 green** |
| fault 1 — trigger + function dropped → `ancestor_slot_cap.sql` | red at T1 (`function public.enforce_ancestor_slot_cap() does not exist`) |
| fault 2 — INSERT branch disabled (`if false`) → `ancestor_slot_cap.sql` | red at **T2a** (the direct INSERT at slot 50 was admitted) |
| fault 3 — `0..99` range guard removed → `play_slots.sql` | red at **S8b** (slot 100 → `P0001` instead of `23514`) |

**Deploy ordering.** `20261230140000` joins the pending `supabase db push --linked` set with `20261229220000` / `20261229240000` and PR #179's `20261230120000`. `20261230130000` merged first (`fcb1793`), so a hosted push of this file applies after it. ⚠️ PR #179's `20261230120000` carries an OLDER version than the merged `20261230130000` — applied on hosted after it, it strips the UPDATE-path slot rule from `enforce_ancestor_cap()` (measured above); flagged to pm-coordinator as a merge-lane finding (this card's guard trigger keeps the rule enforced either way). Version `20261230140000` is free on `main` (`20261230130000`) and on every open PR (in-flight prefixes 20261229210000, 20261229230000, 20261230120000). **US$0.00** — local stack only.

**Heading renumber (§12.71 → §12.73, finding `t_529f3613`).** PR #187 (`f593687`, merged) already claims `### 12.71 · Migration replay-safety (review Rule 2) …` at line 571, and **§12.72 is claimed by two approved open PRs** — PR #179 (SCRUM-47 ancestor slots, head `bd2d90d`) and PR #190 (SCRUM-298 stripper) — so, first-merge-wins, this section takes **§12.73** and the `next-ai-context.md` pointer reads `doc 19 §12.73` (per security-engineer note on card `t_302873f3`). (The other duplicate `12.NN` headings on main — `12.12`, `12.14`, `12.32`, `12.33`, `12.41`, `12.47`, `12.64`, `12.66` — are pre-existing and out of scope.)

**Follow-up — the unarchive and clan-change transitions (roll-up `t_302873f3`, P4 finding `t_718fc625`).** Code-reviewer at gate `t_074da465` (PR #188 head `e828bc5`) measured two one-statement direct-write paths that still placed a **live** tablet at a slot ≥ cap: (1) `insert into public.ancestors (clan_id, surname, slot, archived_at) values (<clan>, 'ArchHigh', 50, now())` is admitted by the `new.archived_at is not null` early return, then `update … set archived_at = null` keeps the slot so the changed-slot rule is never entered and the count cap sees `1 < 10`; (2) an elder of BOTH clans moves a live slot-50 tablet from a cap-100 clan into a cap-10 clan — `update … set clan_id = <cap-10 clan>` leaves the slot unchanged, so the same rule is skipped. `20261230150000_ancestor_slot_cap_transitions.sql` re-declares `enforce_ancestor_slot_cap()` IN FULL: the refusal now fires on INSERT, a changed slot, an unarchive (`old.archived_at is not null` and the new row is live) and a clan change (`new.clan_id is distinct from old.clan_id`), reading the NEW clan's cap `for share`. A plain rename above a lowered cap (slot, archived_at and clan_id unchanged) is still admitted, and `new.archived_at is not null` still returns early. `enforce_ancestor_cap()` is not re-declared (see the ordering constraint above). `supabase/tests/ancestor_slot_cap.sql` grows T1j/T1k (shape) and **T13–T16** (archived insert at slot 50 admitted → unarchive `P0001`, row stays archived; unarchive at slot 2 admitted; slot-50 cross-clan move `P0001`, row stays in the cap-100 clan; slot-3 cross-clan move admitted) — **43 → 54 assertions**.

| follow-up probe (isolated stack `JossPaperAR_t302873f3`, fresh stack + `db reset`, 2026-12-30) | result |
|---|---|
| `supabase/tests/ancestor_slot_cap.sql` on the merged tree (main's 78 migrations + `20261230150000`) | **54/54** |
| whole `supabase/tests/*.sql` suite | **43/43 files PASS** |
| fault 1 — old body (`20261230140000`) re-applied | red at **T1j** |
| fault 2 — unarchive + clan-change branches neutralised (`and false`) | red at **T13a** |
| fault 3 — clan-change branch only neutralised | red at **T15a** |
| restored `20261230150000` | 54/54 green |
| `npm run check` · `npm run check:clanapi` | exit 0 (all steps) · **153/153** |

**Deploy ordering (re-measured 2026-12-30).** `npx supabase migration list --remote` → 3 pending: `20261230130000`, `20261230140000`, `20261230150000` (hosted has 76 of 79 local). All three ride the next `supabase db push --linked`, in version order. **US$0.00** — local stack only.

---

### 12.75 · SCRUM-298 — the §38 identity-transition gates now ignore a trailing `//` comment on a code line (roll-up `t_e643d8c6`, P4 finding `t_246396a1`) (2026-12-30)

> ⚠️ **Rebase note (card `t_60174afc`, 2026-12-30): the code half of this section was superseded on `main` before it merged.** PR #190 (roll-up `t_32708248`, §12.72) and its follow-up PR #195 (roll-up `t_05b387dd`, §12.74) landed the module-level `stripComments()` / `codeOnly()` / `callSites()` scanner and converted every §38 gate to `codeOnly`/`callSites`; §12.72 already states the in-merge rule — *"whichever of the two PRs merges first, the second keeps the module-level `stripComments`/`codeOnly`/`callSites` and drops #185's local regex"*. So on this rebase `src/lib/checks/run.ts` resolved to `main`'s side: the local `stripComments()` regex described below was dropped, and the finding is closed by §12.72 (guard in §46 `harnessChecks()`) and §12.74. The record below stays as the finding's history.

> ✅ **One roll-up card, one branch, one PR — the single P4 finding raised by security-engineer at the SCRUM-298 P3 batch sign-off gate (card `t_24ef76c3`, PR #181).**
>
> **The finding.** `telemetryChecks()` stripped comments with `src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')`. The second pass matched **full-line** `//` comments only, so a trailing comment on a code line survived. Security-engineer's measured fault on PR #181's head `6228d877`: delete the real `await resetTelemetryConsent().catch(() => {});` in `runSignOut` and leave `const _noop = 0; // resetTelemetryConsent() placeholder` → `node src/lib/checks/run.ts` exit 0, 1220/1220.
>
> **The fix.** `telemetryChecks()` gains one `stripComments()`: block comments plus `(^|[^:])\/\/.*$` — full-line **and** trailing line comments are removed, while `://` inside a string URL survives. It is applied to all three sources the §38 gates read: `src/lib/telemetry.ts` (`clean`), `src/app/settings.tsx` and `src/lib/account.ts` (the identity-transition call-site slices). A §38 positive-control check asserts the stripper removes a trailing `// resetTelemetryConsent() placeholder` and keeps a `https://…` URL, so a regression in the stripper itself goes red.
>
> **Fault-tested red → green** (`node src/lib/checks/run.ts`, 1220 checks): trailing-comment fault in `runSignOut` (real call deleted, `const _noop = 0; // resetTelemetryConsent() placeholder` left) → exit 1, **3 of 1220 red** (`sign-out re-evaluates the telemetry gate`, `sign-out holds the busy state …`, `…failed sign-out still clears the busy state`). Restored → exit 0, 1220/1220. Baseline before the change: 1219/1219.
>
> ⚠️ **Relationship to PR #181 (`t_5f1a32f0`).** The three `callAfterGuard()` gates the finding names are added by PR #181, which is still open (not on `main`) at this head; on `main` the same three identity-transition checks read `settingsSrc`/`accountSrc` raw. This PR hardens the §38 comment stripper at the source-read level for all of them, so the trailing-comment fault is RED on `main` now, and the second of the two PRs to merge must keep this `stripComments()` (trailing-comment regex) rather than #181's full-line-only one.
>
> **Scope.** §38 `telemetryChecks()` only — the sibling local strippers in `storeChecks()` / `consentChecks()` and the inline onboarding/layout strips keep the older full-line-only pattern.
>
> **US$0.00** — no AI call, no dependency change, no build, no migration.

### 12.69 · SCRUM-299 — the cash-rail closed-at kill switch lands: `client_feature_flags()` reads the timestamp knobs (2026-12-30)

**The finding** (P3, security-engineer on PR #150, card `t_6c15e6d4`, roll-up `t_542fef79`):
the `client_feature_flags()` kill switches were an advisory UI gate only. That was accurate when
raised, but SCRUM-285 landed the server cash-rail path the same day and `grant_play_purchase` read
no flag, so flipping the switch off would have been cosmetic for a modified or stale client.

**The authoritative knob shape** (PM decision on SCRUM-299 Jira comments 10936 / 10940 / 11000,
recorded in SCRUM-310): a timestamp, not the booleans PR #150's draft migration defined. A boolean
cannot express the SCRUM-299 comment 10930 acceptance criterion — a token issued BEFORE the flip is
still verified and granted, a token bought AT OR AFTER the flip is refused with a stable code.
`purchase_time >= closed_at` can. The boolean keys `cash_rail_enabled` / `rewarded_ads_enabled` are
retired.

**How it landed — the rebase (card `t_01c05f38`, PR #155).** The approved head carried four pieces
inside its `20261229170000_cash_rail_closed_at.sql`: the two knob seeds, `rail_closed_at()`,
`client_feature_flags()`, and a `grant_play_purchase` re-declaration derived from the
`20261229150000` body. While the merge queue was stalled, PR #156
(`20261229190000_play_purchase_consume.sql`) and PR #164 (`20261229220000_play_slots.sql`) merged
first and carried the closed-at gate forward — `20261229220000` is now the complete latest
`grant_play_purchase` (purchase_revoked before the replay branch, cash_rail_closed after it,
consumable/consumed, slots). Per the merge-order rule in §12.66 the PR rebased onto `origin/main`
and re-derived: the grant re-declaration is **dropped** (re-declaring an older body here would drop
`20261229160000`'s `purchase_revoked` until `20261229190000` restored it), and the file keeps the
knobs, the boolean-key retirement, `rail_closed_at()` and the one function nothing else in the tree
defines — `client_feature_flags()`. The 14-digit version `20261229170000` is free on `main` (the
gap between `20261229160000` and `20261229190000`) and is the version the docs and the
`20261229190000` / `20261229220000` headers already cite.

**Where each piece lives on the merged tree:**

| piece | defined in |
|---|---|
| `app_config.cash_rail_closed_at` / `ads_closed_at` — JSON `null` = open, ISO-8601 = closed from that instant, seeded `on conflict (key) do nothing` | `20261229190000`, re-declared `20261229220000`, re-seeded idempotently `20261229170000` |
| `public.rail_closed_at(p_key text)` — SECURITY DEFINER, `service_role`-only, never raises (JSON null → NULL; ISO-8601 → that timestamptz; absent/non-string/unparseable → `now()`) | `20261229170000` — byte-identical to the `20261229190000` / `20261229220000` re-declarations, so whichever file runs last defines the same thing |
| the `cash_rail_closed` gate inside `grant_play_purchase` — `v_closed_at := public.rail_closed_at('cash_rail_closed_at')` AFTER the replay branch and BEFORE the advisory lock / rate limit; `p_purchase_time >= v_closed_at` → `P0001`, `detail.refusal = cash_rail_closed`, zero writes (equality is closed); a replay of an already-granted token still returns its recorded receipt | `20261229220000` (complete latest body) |
| `public.client_feature_flags()` — the client read | `20261229170000` — the only definition in the tree |
| `begin_play_purchase` reads NO knob (no pre-flight short-circuit) and `ack_play_purchase` is ungated | `20261229190000` / `20261229220000` |

**The client read.** `client_feature_flags()` keeps its signature
`returns table (cash_rail_enabled boolean, rewarded_ads_enabled boolean)` and derives both values
with DB `now()`: `coalesce(closed_at is null or now() < closed_at, false)` for each knob. An absent
row, a non-string value or an unparseable timestamp resolves through `rail_closed_at()` to `now()`,
so every degenerate state reads `false` (fail closed) and never raises. EXECUTE is revoked from
`public` / `anon` and granted to `authenticated` (the client reads it through its own session);
`app_config` stays unreadable and unwritable by client roles. The approved client (§12.67) is
unchanged.

**Truth table — `client_feature_flags()`** (asserted in `supabase/tests/cash_rail_closed_at.sql`
T1–T10): null → true; future ISO-8601 → true; at or before `now()` → false; row absent → false;
malformed (`"yes"`, `1`, `{}`, `[]`, `true`, unparseable date) → false. Grant-side truth table:
open → grant; `purchase_time < closed_at` → grant; `= closed_at` and `> closed_at` →
`P0001 cash_rail_closed` with zero writes; replay on a closed rail → recorded receipt.

**Operator flip** (Dashboard SQL editor / any service-role connection): close the cash rail with
`update public.app_config set value = to_jsonb(now()), updated_at = now() where key =
'cash_rail_closed_at';` and reopen with `set value = 'null'::jsonb`. `ads_closed_at` likewise.
Deleting the row is also a kill (fail closed); `null` is the durable open state.

**Rewarded ads** — no server path granted points or credits for a rewarded ad when this section was written (SCRUM-141/142; `REWARDED_AD_ENTRY` was null). The grant must call `rail_closed_at('ads_closed_at')` before granting and refuse closed — follow-up row 29. ✅ **Landed in §12.82** (`20270102140000_ad_grant.sql`): the gate sits after the replay branch and before the caps / insert.

**Evidence** (rebase `t_01c05f38`, `origin/main` `2cc7c0d`): `supabase/tests/cash_rail_closed_at.sql`
66 assertions T1–T10 PASS on a fresh local stack (`supabase db reset` applied
`20261229170000_cash_rail_closed_at.sql` between 160000 and 190000; 41/41 SQL test files pass) ·
`npm run check` exit 0 (`check:sql` 76 migrations / 76 distinct versions · `check:docs` 12/12 ·
`check:lib` 1215/1215 · `check:play` 264/264 incl. §4d) · `npx tsc --noEmit` exit 0 ·
`clan-api-contract` 153/153 (§14 `rail_closed_at` service_role probe + §15 ancestor slots + §16
`client_feature_flags` read / anon refusal) · fault-tested red→green (a `client_feature_flags()`
body that does not read `rail_closed_at()` fails `check:play` §4d).

### 12.67 · SCRUM-299 — the client feature-flag read for the cash rail and rewarded ads (2026-12-29)

**Scope — option (b) of finding `t_5a1d00ab`, card `t_cb07af35`.** This PR ships the **client half
only**: a fail-closed read of two boolean fields from the authenticated `client_feature_flags()` RPC
and the UI gates that consume them. It carries **no migration** and no SQL test. The boolean
`app_config` knobs the first revision of this branch seeded and its boolean-key
`client_feature_flags()` definition were dropped (the keys are retired by PR #155's timestamp switch), so the
only `client_feature_flags()` in the tree is PR #155's `20261229170000_cash_rail_closed_at.sql`
(timestamp knobs `cash_rail_closed_at` / `ads_closed_at`, same signature and field names,
authenticated-only grant). Two definitions of the same function on
two open branches could not be ordered safely: the merge queue ranks approved cards and cannot
enforce "merge #150 before #155", so a later-applied boolean-key body would have reverted the
timestamp switch to the retired boolean keys.

**The RPC shape the client reads** (PR #155's function, `20261229170000_cash_rail_closed_at.sql`): `client_feature_flags()` returns one
row of two booleans named as `FLAG_KEYS` declares them, derived server-side from `now()` against the
closed-at timestamps. The client treats the payload as data only.

**Fail-closed, total (client side).** `parseFeatureFlags` / `flagOn` accept only the JSON boolean
`true`; a missing row, `false`, `null`, the string `"true"`, a number or an object all read `false`.
An RPC error, an empty payload, a malformed payload or a loading state resolves to `FLAGS_OFF`
through `flagsFromResult`. So an absent/unreadable flag hides the cash rail and the rewarded-ad
entry — the same disabled state — never a phantom control and never an error screen.

**Client wiring.**
- `src/lib/feature-flags.ts` — pure types, `FLAG_KEYS`, `parseFeatureFlags`, `flagsFromResult`,
  `cashRailVisible`, `rewardedAdsVisible` (importable by `check:lib` under bare Node).
- `src/lib/feature-flags-api.ts` — the authenticated `rpc('client_feature_flags')` call.
- `src/lib/feature-flags-hook.ts` — shared snapshot + `useFeatureFlags()`; refreshes on mount and
  on `AppState` → `active`, and a failed read publishes `FLAGS_OFF`.
- `src/app/_layout.tsx` — reads at launch (`useFeatureFlags()`).
- `src/app/store.tsx` — gates the cash chip, both cash price-pill rows, the confirm's cash body
  and the confirm's secondary cash action on `cashRail`.
- `src/components/rewarded-ad-gate.tsx` — renders children only while the rewarded-ads flag is on;
  `src/app/reward.tsx` mounts the post-ritual entry seam inside it (`REWARDED_AD_ENTRY` is `null`
  until `SCRUM-141/142` supplies the card — no UI invented here).

**Refresh semantics (the "no app update" contract).** The app reads the flags (1) at launch,
(2) on every mount of the Store screen and the rewarded-ad gate, and (3) whenever the app returns
to the foreground. A server flip-off therefore takes effect on next launch, next screen mount or
next foreground resume. A failed/offline read is the disabled state, not the last known ON.

**Deploy ordering.** `supabase db push` PR #155's `20261229170000_cash_rail_closed_at.sql` **before**
the app release that relies on it; a client ahead of the migration calls a missing RPC and fails
closed (cash rail + rewarded-ad entry hidden), never open. Operator flip + verify: doc 23 §E.

**Evidence.** `npx tsc --noEmit` 0 · `npm run check` 0 (30 steps; `check:lib` 1128 → **1146**; §44
holds 18 client-only assertions; `check:sql` **74** migrations structurally sound) · the client gate
is fault-tested red→green (`flagOn` treating a missing value as ON → 2 of 1146 fail, restored → 0) ·
`npm run check:clanapi` **148/148** (main's contract including the §14 Play cash-rail and §15
ancestor-slots RPCs; verified on a local stack reset to this head's 74 migrations). No SQL test
here — PR #155's §15 drives `client_feature_flags` over real PostgREST. **US$0.00** — local node
only; nothing deployed.

**Follow-up — points-only copy when the cash rail is off (kanban `t_c92be3ac`, findings `t_dd56219b` · `t_28b0eabc`, 2026-12-30).**

Two review findings on PR #150 asked for points-only copy while `cash_rail_enabled = false`. Their disposition:

| surface | finding | outcome |
|---|---|---|
| Store → Decorations intro (`store-decor-intro` → `store.decorIntro`) | P2 `t_dd56219b` | **already points-only on `main`** — SCRUM-306's copy normalisation (#175, `0ba9681`) rewrote both locales to `'Decorations stay on your altar. Buy them with Tribute points.'` / `'装饰会留在你的神龛上，用功德点购买。'`, so the intro names no cash with the rail on *or* off. No second message key was added: it would be a byte-identical duplicate. `check:lib` §44 now fails if either locale's `store.decorIntro` contains `$`, `cash` or `现金`, or if the Decorations block stops rendering it. |
| Home → `DecorSheet` unowned-row state line (`decor.stateNotOwned`) | P3 `t_28b0eabc` | **gated**: `DecorSheet` reads `useFeatureFlags()` → `cashRailVisible(flags)` (the shared snapshot + single-flight refresh, the same idiom as `store.tsx` and `rewarded-ad-gate.tsx`) and `notOwnedStateKey(cashRail)` in `src/lib/decorate.ts` picks `decor.stateNotOwnedPoints` when the rail is off and `decor.stateNotOwned` when it is on. New message `decor.stateNotOwnedPoints`: en `'Not owned · %{points} pts'`, zh `'未拥有 · %{points} 点'`. |

Evidence: `npx tsc --noEmit` 0 · `npm run check` 0 (`check:lib` **1248**, §44 18 → **26** client checks; `check:copy` 23 over 392 keys) · fault-tested red→green on all three gates: `notOwnedStateKey` ignoring the flag → `flag off ⇒ the picker state line selects the points-only key` red; the pre-fix ungated `stateLine` → `the picker state line is gated on the cash rail` red; the old cash intro string restored → `the Store decorations intro names no cash in either locale` red; each restored → 1248/1248 green. **US$0.00** — local node only.

### 12.70 · SCRUM-47 — the altar-slot cap on the EDIT path enforced in the `ancestors_enforce_cap` trigger, under the clan-row `for share` lock (2026-12-30)

**The finding (`t_fd9580ca`, security-engineer at gate `t_95c389b4` on PR #179, head `ce5282f`).** PR #179's `20261230120000_play_slots_hardening.sql` (card `t_b956d13f`) added the edit-path `v_slot >= v_cap` refusal to `save_ancestor` and made `enforce_ancestor_cap()` read `clans.ancestor_cap` `for share` — but `save_ancestor`'s own cap read stayed an unlocked `select`, so an edit with an explicit `p_slot` could compare against a cap a concurrent `record_play_revocation` (`for update` on the clan row) was lowering and land a tablet at a slot index at or above the new cap. Non-blocking P4: placement only, the `live_count >= cap` count cap still held, and the same state is reachable sequentially after any cap lowering.

**Disposition — the suggested `for share` inside `save_ancestor` was evaluated and NOT taken.** It would take the `clans` row lock BEFORE the `ancestors` row write, while `delete_my_data` (`20261227150000_delete_my_data_couplet_inscriptions.sql:120` deletes the founded clans' `ancestors` rows, `:135` deletes the `clans` rows) takes the two in the opposite order — a lock-order inversion and a deadlock cycle (one transaction holds the clan row and waits on a tablet row; the other holds that tablet row and waits on the clan row). `record_play_revocation` itself is harmless (it locks the clan row before touching anything else).

**What landed instead — the rule is in the trigger, under the same `for share` read.** `supabase/migrations/20261230130000_play_slots_edit_cap_lock.sql` re-declares `public.enforce_ancestor_cap()` IN FULL: the `for share` on `clans.ancestor_cap` carried from `20261230120000` (so this file is the complete latest body whether or not PR #179 merged first) plus one new rule on the UPDATE path — `TG_OP = 'UPDATE'`, the slot CHANGED, `new.slot >= cap` → `P0001 altar slot <n> is at or above the clan altar cap (<cap>)`. Because the trigger's `for share` conflicts with `record_play_revocation`'s `for update`, an edit blocks until a cap-lowering transaction commits and then reads the NEW cap — the race is closed without changing the lock order the trigger has had since `20261230120000`. The rule now holds for every writer of `public.ancestors`, not only the RPC. `new.archived_at is not null` still returns early (archiving never trips the cap); `p_slot` null keeps the slot (`new.slot` is not distinct from `old.slot`), so a tablet at an index above a lowered cap can still be renamed; the insert path, the `live_count >= cap` count check (`23514`) and the `for share` read are unchanged. No table, column, constraint, index, trigger or ACL change. The RPC-level fast-fail guard in `20261230120000` is not re-declared — it raises the identical `P0001` message/errcode.

| piece | file | what it does |
|---|---|---|
| migration | `supabase/migrations/20261230130000_play_slots_edit_cap_lock.sql` | `enforce_ancestor_cap()` re-declared IN FULL: `for share` cap read + the UPDATE-path slot rule (`TG_OP = 'UPDATE'`, changed slot ≥ cap → `P0001`) |
| tests | `supabase/tests/play_slots_edit_cap.sql` (**19 assertions**, E1–E9) | function shape (`for share`, the `TG_OP = 'UPDATE'` spelling, the count check, `security definer`, the `ancestors_enforce_cap` trigger binding) · insert path places at slot 0 · an explicit `p_slot` at the cap → `P0001` and the slot is unchanged · `p_slot` below the cap moves · **a direct superuser `UPDATE` (RPC bypassed) to slot 10 at cap 10 → `P0001`** — the rule is in the trigger · a direct `INSERT` at the 10th live slot → `23514` · a tablet at slot 11 with the cap lowered to 11 can still be renamed (`p_slot` null) and can still move to slot 5 · archiving a tablet above the cap is allowed · teardown leaves no residue |
| gate | `supabase/checks/play-rail-check.ts` §14 (+9 checks) | re-declared in full · the changed-slot rule · `for share` · count check + `check_violation` · archiving early return + missing-clan refusal · **the migration does NOT re-declare `save_ancestor`** (no clans-before-ancestors lock order) · 3 positive controls (insert-only guard missed; the lowercase `tg_op = 'update'` spelling missed; unlocked cap read missed) |
| docs | this section · `follow-up-items.md` row 30 | pending `db push` note + the lock-order rationale |

**Doc size ceiling (`check:docs`).** `follow-up-items.md` was 30,671 bytes on `origin/main` against a 30,720-byte (30.0 KB) ceiling — 49 bytes of headroom — so row 30 could not land without a trim. §1's Sprint-4 narrative (the 14-ticket list, the `251`/`257` table, the `267` and `260` paragraphs) moved to `archived_2026-11-29/follow-up-items-2026-12-30-sprint-4-narrative.md`, with a pointer left in §1; the file is now 29,610 bytes. History archived, never deleted, per `archived_2026-11-29/README.md`.

**Deploy ordering.** `20261230130000` joins the pending `supabase db push --linked` set with `20261229220000` / `20261229240000` / `20261230120000` (follow-up-items row 30).

**Pre-existing deadlock class (recorded, not introduced here).** Since `20261230120000` made the trigger acquire the clan row `for share` AFTER the `ancestors` row lock, an `ancestors` UPDATE that holds a tablet row while a `delete_clan`-style path holds the `clans` row and cascades onto that tablet can deadlock; PostgreSQL aborts one of the two transactions (`40P01`), no data is corrupted. This migration keeps that same lock order (it does not add a second inversion) and changes nothing about that class.

**Evidence.** `npm run check` **exit 0** (`check:sql` **76** migrations / 76 distinct versions; `check:docs` 12/12; `check:lib` 1215/1215; `check:play` **265/265** — §14 included); `npx tsc --noEmit` exit 0. Local stack `postgres` DB (main's 74 migrations; `20261230130000` applied by hand and the function restored to main's body afterwards): `supabase/tests/play_slots_edit_cap.sql` **19/19**; `bash supabase/checks/run-sql-tests.sh "postgresql://postgres:***@127.0.0.1:54322/postgres"` → **41/41 files PASS** (`play_slots.sql` 103/103, `play_revocation_slots.sql` 47/47).

Two-session race probe (A: `BEGIN; UPDATE public.clans SET ancestor_cap = 11; SELECT pg_sleep(4); COMMIT`; B at t=1s: authenticated `save_ancestor(clan, 'Moved', p_slot => 11, p_ancestor_id => tablet)` at cap 12 → 11):

| trigger body | session B | final state |
|---|---|---|
| main (`20261003085500`) | returned in **0 s**: `{"slot": 11, …}` | cap 11, tablet slot 11 — the finding reproduces |
| `20261230130000` | **blocked 3 s**, then `P0001 altar slot 11 is at or above the clan altar cap (11)` | cap 11, tablet slot 5 |
| fault variant — `for share`, slot rule removed | **blocked 3 s**, then `{"slot": 11, …}` | cap 11, tablet slot 11 |

The third row is why the rule is in the trigger and not just the lock: the `for share` serialises, but only the changed-slot rule refuses. Fault tests red → green: main-state body → `play_slots_edit_cap.sql` red at `E1a`; rule-removed variant → red at `E1b`; restored → 19/19 green. **US$0.00** — local stack only.

### 12.66 · SCRUM-285 follow-up — consume Play purchases for consumable products (`credits_*` + `offering_*`) (2026-12-29)

#### The symptom this fixes

The merged SCRUM-285 cash rail (§12.64) called `purchases.products.acknowledge` for every purchase and never
`purchases.products.consume`. Google Play keeps an acknowledged one-time product in the player's product library; only
`consume` makes it purchasable again — consuming also acknowledges the purchase
([`purchases.products.consume`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products/consume),
[one-time purchase lifecycle](https://developer.android.com/google/play/billing/lifecycle/one-time)). A player who
bought `credits_1000` once could never buy it again. This follow-up splits the settlement by product kind
(SCRUM-292 comment 10978):

| product kind | products | settlement after the grant |
|---|---|---|
| `credits` · `offering` (9) | `credits_1000/3000/6000/10000` · `offering_*` (5) | `purchases.products.consume` → `consume_play_purchase` records `consumed_at` + `acknowledged_at` |
| `decoration` (5) | `decoration_*` | `purchases.products.acknowledge` → `ack_play_purchase` records `acknowledged_at` (unchanged) |

#### What landed

| piece | file | what it does |
|---|---|---|
| migration | `supabase/migrations/20261229190000_play_purchase_consume.sql` | `play_products.consumable` generated column (`kind <> 'decoration'`); `play_purchases.consumed_at`; `begin_play_purchase(uuid, text, text)` (replay lookup first); `grant_play_purchase` receipts carry `consumable`/`consumed`; `consume_play_purchase(uuid, text)` |
| Edge Function | `supabase/functions/verify-play-purchase/index.ts` | replay receipt from `begin_play_purchase` → `purchases.products.get` → validate → grant → **consume** (consumable) or **acknowledge** (decoration) → record timestamp → receipt `{ …, consumable, acknowledged, consumed }` |
| pure helpers | `supabase/functions/_shared/playpurchase.ts` | `CONSUMPTION_STATE`; `parsePlayPurchase` reads `consumptionState`; `verdictForPurchase` reports `consumed`; `nextSettlementAction` (the 5-step settlement decision); the three Developer API calls (`fetchProductPurchase`, `acknowledgeProductPurchase`, `consumeProductPurchase`) with an injectable fetch |
| gate | `supabase/checks/play-rail-check.ts` (`npm run check:play`) | 113 checks (+41): `consumptionState` parsing, the settlement decision truth table, a **mocked Google API** consume + acknowledge call (URL, POST, bearer header, empty body / `{}` body, error detail), Edge Function replay/consume/ack wiring, the consume migration's privileges and replay-before-rate-limit order |
| SQL suite | `supabase/tests/play_purchase_consume.sql` | 84 assertions: classification, begin replay receipt, consume timestamps + idempotency + own-row only, replay served while rate-limited, **fresh token grants again after consume** (balance 2000, two ledger rows), replay of the first token grants nothing, decoration refused by consume (`22023 not_consumable`) and acknowledged by ack, offering repurchase, privileges, the dropped 2-arg overload |
| contract | `supabase/checks/clan-api-contract.mjs` §14 | `consume_play_purchase` added: a signed-in client gets `42501` (signature exists, role refused) |

#### Call order and idempotency

1. `begin_play_purchase(actor, product_id, token)` — **replay first**: a token already granted to this account for this
   product returns the recorded receipt (`replay: true`) before the product lookup and before any provider call — a retry
   never fails the receipt. A **settled** replay (consumable with `consumed_at` set, decoration with `acknowledged_at`
   set) is free: no rate limit, no budget take, no provider call (`resume_allowed: true`). An **unsettled** replay — the
   only replay that calls the provider — reserves the per-user 6/min `verify_play_purchase` limiter and then 2 calls from
   the project-wide daily budget, and carries a top-level gate field `resume_allowed: false` when either refuses; the
   recorded receipt is **still returned** (`allowed: true, replay: true, receipt: {…}`) and the Edge Function then makes
   no provider call (`20261230160000_play_purchase_replay_budget.sql`, SCRUM-285 follow-up `t_634ca23b`). Otherwise the
   product catalogue check + the 6/min `verify_play_purchase` rate limit + the 2-call daily budget take run as before on
   the fresh path.
2. Fresh path only: `purchases.products.get` → purchased-state / account-binding verdict → `grant_play_purchase`.
3. Settlement (`nextSettlementAction`):
   - consumable: `consume` when `consumptionState` is not consumed → `mark_consumed` through `consume_play_purchase`
     (which sets `consumed_at` and `acknowledged_at`: consuming acknowledges the purchase);
   - decoration: `acknowledge` → `mark_acknowledged` through `ack_play_purchase`.
   A provider call runs only when the purchase is not yet settled. A replay whose receipt says `consumed: true`
   (or a decoration with `acknowledged: true`) returns immediately — **no provider call, no second grant, no failure**
   even if Google no longer returns the consumed token. A replay whose receipt is **not** settled reads
   `purchases.products.get` first, so a provider call that succeeded before the record RPC failed is recorded rather than
   repeated — but only when `begin_play_purchase` answered `resume_allowed: true`; when the per-user limiter or the daily
   budget refused the resume, the recorded receipt is returned with no provider call and no new error status.
   `consume_play_purchase` refuses a decoration row (`22023` / `not_consumable`) — consuming a permanent unlock
   would take ownership away.
4. A failed consume still returns the 200 grant receipt with `consumed: false` (and `acknowledged` from the provider);
   re-sending the token resumes the step. Receipts gain `consumable` and `consumed` (additive).

The 2-argument `begin_play_purchase(uuid, text)` is dropped by the new migration (the Edge Function is its only
caller); `p_purchase_token` defaults to NULL so the SQL pre-flight tests and the contract probe still call it with two
arguments. Prior `play_purchases` rows keep `consumed_at` NULL: a consumable token acknowledged by the old code is
consumed on its next presentation (replay resume). No Play credential is configured and the function was not live
against a purchase, so no production row exists to migrate.

#### Evidence

`npm run check` exit 0 (incl. `check:play` 113/113) · `npx tsc --noEmit` exit 0 · `deno check` (CI job) ·
`supabase/tests/play_purchase_consume.sql` 84/84 + `play_purchase_grant.sql` 88/88 on the local stack (migration applied
by hand to the running local Supabase Postgres; `supabase db reset` applies it from the file) · fault-tested red → green:
flatten the `consumable` column to `default true` (SQL A1a red), `grant execute … consume_play_purchase … to
authenticated` (SQL H1 red), hard-code `consumable = false` in the Edge Function (`check:play` classification check red),
point `consumeProductPurchaseUrl` at `:acknowledge` (`check:play` URL + mock-consume checks red). No secrets/credentials
changed; no real Play API called in tests.

#### Rebased onto `0292535` (PR #154) — card `t_333617cf` (2026-12-30)

PR #154 (`t_f5ee8cc7`, merged 14:20Z 2026-12-29) landed after the three sign-offs at `be28b8c` and touched the same two
files, so the branch was replayed onto `origin/main`. Both sides' behaviour is kept:

- `supabase/checks/play-rail-check.ts` — the four textual conflict regions unioned: the section 2/3/4 header, the
  migration reads, the `4b` budget/composed_of section next to the consume-migration section, and both
  positive-control blocks. **Two checks added for the overlap:** the re-created 3-argument `begin_play_purchase` must
  carry `play_api_quota_take` (refusing with `rate_limited`), and the re-created `grant_play_purchase` must carry the
  `coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code])` guard. Both are false against the pre-rebase
  migration (`git show be28b8c:…`) and true against the resolved one.
- `supabase/functions/verify-play-purchase/index.ts` — PR #154's token-safe provider log applied to all three provider
  catch sites: the initial `products.get`, the replay-refresh `products.get`, and the consume/acknowledge settlement
  catch (which now branches so the `acknowledge` label stays a literal). Each logs `{ failure: 'network' }`, never the
  raw `error` (a Deno `fetch` `TypeError` carries the request URL — and the purchase token — into the operator log).
- `supabase/migrations/20261229190000_play_purchase_consume.sql` — no textual conflict, but it re-creates both RPCs in
  full, so it **carries forward** everything `20261229150000` added: `c_provider_calls = 2` and
  `public.play_api_quota_take(c_provider_calls)` in the 3-argument `begin_play_purchase` (after the per-user rate
  limit), and the empty-`composed_of` guard in `grant_play_purchase`. **This file is now the latest definition of both
  RPCs — the SCRUM-299 kill switch (`t_8b66edca`) must re-derive from it, not from `20261229150000`.** The replay
  branch still answers before the rate limit and before the budget take (PR #156's "a retry never fails the receipt"
  rule), so a replay-resume provider call is not charged to the daily budget — raised for the security/compliance
  reviewers.

**Evidence at the rebased head:** `npm run check` exit 0 (incl. `check:play` 129/129) · `npx tsc --noEmit` exit 0 ·
`deno check --frozen-lockfile --node-modules-dir=auto */index.ts _shared/*.ts` exit 0 · SQL suite 37/37 files passed
(`play_purchase_consume.sql` 84 assertions, `play_purchase_grant.sql` 109) on an isolated local stack
(`JossPaperAR_333617cf`, ports 613xx) · `check:clanapi` 138/138.

#### Rebased onto `fd67dbd` (PR #159, revocation rail) — code-reviewer changes, card `t_333617cf` (2026-12-30)

Code-reviewer returned changes on the `94a58cb` head for two merge-order hazards: the re-created
`grant_play_purchase` dropped the `purchase_revoked` refusal that `20261229160000_play_revocation.sql`
(merged on `main` as `fd67dbd`) added before the replay branch, and it dropped PR #155's
`cash_rail_closed` refusal. `20261229190000` sorts after both, so whichever file executes last
defines the function. Both gates are now carried here:

- `supabase/migrations/20261229190000_play_purchase_consume.sql` — `grant_play_purchase` is
  re-derived from the `20261229160000` body (**`purchase_revoked` BEFORE the replay branch**, `23514`,
  `detail.refusal = purchase_revoked`) and additionally carries the **`cash_rail_closed` gate AFTER
  the replay branch** (`P0001`, `p_purchase_time >= public.rail_closed_at('cash_rail_closed_at')`,
  equality is closed, zero writes, a replay of an already-granted token still returns its recorded
  receipt) plus the `consumable` / `consumed` receipt fields. It re-declares
  `public.rail_closed_at(p_key text)` (SECURITY DEFINER, `service_role` only), seeds
  `app_config.cash_rail_closed_at` / `ads_closed_at` as JSON null (`on conflict (key) do nothing`)
  and revokes client writes on `app_config`, so the predicate resolves on a tree without
  `20261229170000`. **Merge order:** if PR #155 merges first, this file supersedes its
  `grant_play_purchase` and keeps the gate; if PR #156 merges first, PR #155's `20261229170000` sorts
  before this version and must be renumbered and re-derived from this body (its `rail_closed_at` and
  knob seeds are already carried here).
- `supabase/functions/_shared/playpurchase.ts` — main's shared helpers (RTDN notification/sweep
  helpers, `fetchAccessToken`, `PlayNotConfiguredError`) kept alongside this PR's consume helpers;
  `playRefusalToHttp` maps `not_consumable`, `purchase_revoked` and `cash_rail_closed` to 409.
- `supabase/functions/verify-play-purchase/index.ts` — uses main's shared `fetchAccessToken` /
  `PlayNotConfiguredError` (the local OAuth cache is gone) and keeps this PR's replay + settlement
  wiring; the token-safe `{ failure: 'network' }` log stays at all three provider catch sites.
- `supabase/checks/play-rail-check.ts` — union of main's sections (RTDN, sweep, revocation) and this
  PR's consume checks, **plus 3 carry-forward checks**: `grant_play_purchase` must refuse
  `purchase_revoked` BEFORE the replay branch, must refuse `cash_rail_closed` AFTER it, and
  `rail_closed_at` must be re-declared `service_role`-only with the knobs seeded open. All three are
  **false** against `94a58cb`'s migration (the closed-at and predicate checks are also false against
  `20261229160000`), **true** against the resolved file.
- `supabase/tests/play_purchase_consume.sql` — new section I (14 assertions, 98 total): a revoked
  token that has a grant row is refused `23514 purchase_revoked`; with `cash_rail_closed_at` set,
  `purchase_time` at/after the instant is refused `P0001 cash_rail_closed` with zero rows written, a
  purchase before it grants, a replay returns its recorded receipt while the rail is closed, the knob
  is restored, and `rail_closed_at(text)` is `service_role`-only.
- Docs — main's §12.65 (SCRUM-309) and §12.64 (cash-rail server) kept; this follow-up is §12.66.

#### Replay-resume budget charge — SCRUM-285 follow-up `t_634ca23b` (P3 finding `t_9b242833`, 2026-12-30)

The §12.66 replay branch answered before the rate limit and before the daily budget take, and PR #156's rule is that a
retry never fails the receipt. The Edge Function still called the provider on an **unsettled** replay (one
`purchases.products.get` refresh + one `consume` / `acknowledge`), so a granted-but-unsettled token could be replayed to
spend Play Developer API quota unthrottled. Both gates are revoked from `service_role`, so the fix lives in the SECURITY
DEFINER RPC:

- `supabase/migrations/20261230160000_play_purchase_replay_budget.sql` re-creates **only**
  `public.begin_play_purchase(uuid, text, text)` (derived from the `20261229190000` body, `service_role` only).
  `grant_play_purchase` is untouched — `20261229220000_play_slots.sql` still owns its latest definition.
  A **settled** replay (`consumed_at` set, or `acknowledged_at` set for a decoration) takes nothing and answers
  `resume_allowed: true`. An **unsettled** replay (a null `consumable` counts as unsettled) charges
  `rate_limit_allow(p_actor, 'verify_play_purchase', 6)` and then `play_api_quota_take(2)`, and answers
  `allowed: true, replay: true, receipt: {…}` with the top-level gate field `resume_allowed: false` when either refuses —
  the receipt is never a refusal; the provider calls are what gets throttled.
- `supabase/functions/verify-play-purchase/index.ts` reads `resume_allowed` (absent → `true`) and gates both provider call
  sites on it (`if (replay && step !== 'none' && resumeAllowed)`, `if (resumeAllowed && (step === 'consume' ||
  step === 'acknowledge'))`). No new error status and no client-visible response field.
- Tests: `supabase/tests/play_purchase_replay_budget.sql` (54 assertions, J1–J6: unsettled charged / settled free for
  credits + decoration, exhausted daily budget and exhausted per-user limit still return the receipt with
  `resume_allowed: false`, privileges + overloads); `supabase/checks/play-rail-check.ts` gained 22 checks + 4 positive
  controls (the new migration's unsettled gate + `resume_allowed` field, and both Edge Function gate sites), fault-tested
  red → green.

**Evidence at the rebased head:** `npm run check` exit 0 (incl. `check:play` 231/231) · `npx tsc --noEmit`
exit 0 · `deno check --node-modules-dir=none */index.ts _shared/*.ts` exit 0 · SQL suite 38/38 files passed
(`play_purchase_consume.sql` 98 assertions, `play_purchase_grant.sql` 110, `play_revocation.sql` 140) on an
isolated local stack (`JossPaperAR_333617cf`, ports 643xx) · `check:clanapi` 140/140 · fault-tested red →
green: remove the revocation gate → I1a red; remove the closed-at gate → I2b red; restore → green.

#### Round 3 — security-engineer P1: `begin_play_purchase` answered a revoked token's replay (card `t_333617cf`, 2026-12-30)

`grant_play_purchase` carried the SCRUM-309 refusal, but this PR moves the replay answer into
`begin_play_purchase` (replay first) and the Edge Function returns `receipt = gate.receipt` on that branch
**without calling `grant_play_purchase`**. `begin_play_purchase` had no `play_revocations` check, so a token
that had been granted and then refunded was answered HTTP 200 `granted:true, idempotent_replay:true` instead
of 409 `purchase_revoked` — the revocation refusal defeated at the API boundary (the SQL suite and the
`check:play` carry-forward assertion only inspected `grant_play_purchase`).

- `supabase/migrations/20261229190000_play_purchase_consume.sql` — `begin_play_purchase` now computes the
  token digest and refuses a `play_revocations` row (`23514`, `detail.refusal = purchase_revoked`) **before**
  its replay branch; `playRefusalToHttp` already maps that detail to **409 `purchase_revoked`**. The
  migration header (WHAT CHANGES, CARRIED FORWARD, a `begin_play_purchase` error-contract table), the
  `comment on function begin_play_purchase`, and the `verify-play-purchase` contract comment now say both
  RPCs refuse a revoked token before the replay answer.
- `supabase/tests/play_purchase_consume.sql` — section I extended (102 assertions, +4): a
  granted-then-revoked token is refused `23514 purchase_revoked` by `begin_play_purchase` with **no receipt
  returned** (I1c–I1e), and a revoked digest with no grant row is refused at the pre-flight too (I1f).
- `supabase/checks/play-rail-check.ts` — new carry-forward check: `begin_play_purchase` must refuse a
  revoked token BEFORE the replay receipt, using a shared `revokedBeforeReplay(sql)` predicate (also used
  for `grant_play_purchase`), plus a positive control that the detector fires when the check sits after the
  replay. **False** against `02b09f8`'s migration, **true** against this file; `check:play` 233/233.

**Evidence at the head:** `npm run check` exit 0 (incl. `check:play` 233/233, `check:lib` 1128/1128) ·
`npx tsc --noEmit` exit 0 · `deno check --node-modules-dir=none */index.ts _shared/*.ts` exit 0 · SQL suite
38/38 files on an isolated local stack (`JossPaperAR_333617cf`, ports 643xx; `play_purchase_consume.sql` 102
assertions) · `check:clanapi` 140/140 · fault-tested red → green: remove the `begin_play_purchase`
revocation gate → SQL I1c red; restore → green.

### 12.65 · SCRUM-309 — the Play refund / revocation rail: RTDN receiver + `voidedpurchases.list` sweep (2026-12-29)

#### What landed

| piece | file | what it does |
|---|---|---|
| migration | `supabase/migrations/20261229160000_play_revocation.sql` | `play_revocations` (ONE row per refunded token), `record_play_revocation(...)` (SECURITY DEFINER, `service_role` only), `grant_play_purchase` re-declared with the `purchase_revoked` refusal BEFORE the replay branch, `play_voided_sweep_token_ok(text)` (Vault token gate) and the pg_cron job `play-voided-sweep` (`30 3 * * *` UTC) |
| OIDC verifier | `supabase/functions/_shared/googleoidc.ts` | Google ID-token verification — RS256 over WebCrypto, Google JWKS cached ≤ 1 h (refetch on unknown `kid`), `iss` ∈ {`https://accounts.google.com`, `accounts.google.com`}, `aud`, `email`, `email_verified`, `exp` with ≤ 5 min skew |
| RTDN receiver | `supabase/functions/play-rtdn/index.ts` | `POST { verify_jwt = false }`; Pub/Sub push envelope → `DeveloperNotification` → `record_play_revocation(source='rtdn')` |
| sweep floor | `supabase/functions/play-voided-sweep/index.ts` | `POST { verify_jwt = false }`; secret key OR the Vault token + throttle → `voidedpurchases.list` (last 30 days, ms times, `type=0`, `maxResults=1000`, paged) → `record_play_revocation(source='sweep')` |
| shared helpers | `supabase/functions/_shared/playpurchase.ts` | + `fetchAccessToken` (moved here — ONE implementation and cache for all three functions), the Pub/Sub envelope + `DeveloperNotification` parse/classify, the sweep window/URL/page parse, `refusalCode`, `purchase_revoked → 409` in `playRefusalToHttp` |
| gate | `supabase/checks/play-rail-check.ts` (`npm run check:play`) | **185 checks** (was 86) — §7 the revocation migration contract (incl. the 11-job pg_cron comment), §8 `config.toml`, §9 RS256 sign+verify round trips (wrong aud / email / iss, expired, skew, unknown kid, the 30 s JWKS refresh floor, alg none, tampered, JWKS cache), §10 the notification table, §11 the sweep URL/window/pagination, §12 the Edge Function wiring (incl. 200 on a malformed payload) + the `fetchAccessToken` cache, §13 positive controls |
| SQL suite | `supabase/tests/play_revocation.sql` | **139 assertions**: revoke-once, duplicate no-op, `purchase_revoked` incl. replay, the Option A branch, the floor at zero, zero claw-back ⇒ no ledger row, `no_grant_found`, items / bundles / equipped decoration, privileges, RLS, the Vault gate fail-closed, the cron job row, the UNIQUE digest |
| contract | `supabase/checks/clan-api-contract.mjs` §14 | + `record_play_revocation` and `play_voided_sweep_token_ok` → `42501` for a signed-in client (139 checks, was 137) |

#### The decision it applies — SCRUM-311 (Done, owner Gwee Jia Han)

| entitlement | on revocation |
|---|---|
| **credits** (Option A) | claw back the **UNSPENT** credits, floored at zero: `credits_reversed = least(credits_granted, credit balance)`; ONE ledger row — `currency 'credit'`, `type 'refund'`, `amount −credits_reversed`, `ref_type 'play_revocation'`, `ref_id <revocation id>`, `actor 'play-revocation'`, `reason 'play_refund:<product_id>'`, `idempotency_key 'playrefund-'||digest`. The spent remainder is written off; the balance never goes below 0. **`credits_reversed = 0` ⇒ NO ledger row** (a 0 row would corrupt the balance). |
| **items** (offerings / decorations) | **remove the purchased copies**: `inventory.qty` decremented by 1 per granted code (floor 0); an emptied decoration's `equipped_decorations` slot is deleted; `play_revocations.items_reversed` lists the codes that were decremented |
| `play_revocations.outcome` | `clawed_back` for a granted purchase (never `flagged`), `no_grant_found` when the token was never granted |

#### The claw-back transaction (`record_play_revocation`)

`SECURITY DEFINER`, `search_path = public, pg_temp`, `service_role` only. Refusals: `bad_purchase_token` / `bad_source` both
`22023` with `detail = {"refusal": "..."}` (the SCRUM-242 shape; never provider text, SCRUM-245).

1. digest the token (SHA-256 hex — the same digest `grant_play_purchase` keys on); 8..4096 chars else `bad_purchase_token`;
2. the digest is already in `play_revocations` → `{recorded:false, already_revoked:true, outcome:<existing>}`, **no write** —
   a duplicate RTDN delivery and a later sweep are both no-ops;
3. no `play_purchases` row → insert with `outcome = 'no_grant_found'`, `play_purchase_id` / `user_id` NULL;
4. a granted row → `pg_advisory_xact_lock(hashtextextended(uid, 0))` (**the same per-user lock the grant RPC takes**), re-check
   the revocation row, then in ONE transaction: compute `credits_reversed` + `items_reversed`, insert the revocation row
   (`on conflict (purchase_token_digest) do nothing` — a concurrent duplicate answers `already_revoked` with no other change),
   decrement the inventory, delete the emptied equipped slots, and write the ledger row **only when `credits_reversed > 0`**
   (`seq = max(seq)+1` per user).

#### RTDN — the notification table (`play-rtdn`)

| notification | action |
|---|---|
| `voidedPurchaseNotification` | `record_play_revocation(source='rtdn', event_id = the Pub/Sub messageId, order_id, refund_type, product_type, voided_time = eventTimeMillis)` |
| `oneTimeProductNotification` `notificationType = 2` (CANCELED) | the same (`order_id`, `refund_type`, `product_type` NULL) |
| `oneTimeProductNotification` 1 (PURCHASED) / 3 (REWARDED) / any other | 200 ignored — RTDN: 1=PURCHASED, 2=CANCELED, 3=REWARDED |
| `testNotification` | 200 `{ test: true }`, no write |
| another `packageName` | 200 ignored (`package_mismatch`) |
| `subscriptionNotification` · `pendingRefundReviewNotification` | 200 ignored (out of scope) |
| a malformed push envelope or `DeveloperNotification` | 200 ignored (`bad_envelope` / `bad_notification`) — a retry cannot fix a payload |
| a refusal from the RPC (payload-level) | 200 `{ recorded:false, refused:<code> }` — Pub/Sub retries every non-2xx for days and a retry cannot fix a payload |
| a DB failure | **500** (so the delivery is retried) |

Gate: the Google OIDC bearer token — **missing env → 503 `rtdn_not_configured`**, a token that fails any check → **401
`rtdn_unauthorized`**; the token is never logged or returned. No CORS headers (the operator response helpers only).

#### Sweep — the `voidedpurchases.list` floor (`play-voided-sweep`)

Gate: a Supabase secret key **or** the Vault token `play_voided_sweep_token` verified inside Postgres by
`play_voided_sweep_token_ok()` (digest compare, fails closed), with `createOperatorGateThrottle()`. The pg_cron job
`play-voided-sweep` (`30 3 * * *` UTC) calls it through `net.http_post` reading `play_voided_sweep_url` +
`play_voided_sweep_token` from Vault at call time and raising a warning when either is missing (the purge-storage schedule
template).

`GET /androidpublisher/v3/applications/app.josspaperar/purchases/voidedpurchases?startTime=<ms>&endTime=<ms>&type=0&maxResults=1000[&token=…]`
— times are epoch **MILLISECONDS**; `startTime` may be no older than 30 days and is ignored when a pagination token is sent, so
the window is **the last 30 days with a 60-second floor inset**, and it overlaps day to day (a missed RTDN is picked up by the
next run). Pages via `tokenPagination.nextPageToken` (page cap 50). Each row →
`record_play_revocation(source='sweep', event_id='sweep:'||voidedTimeMillis, …)`. No Play credential → 503
`play_not_configured`, a Play API failure → 502 `play_unavailable`, any DB failure → 500 with the counts, otherwise 200.
The sweep does **not** consume the project-wide `play_api_quota` budget (that budget protects the client-driven
`verify-play-purchase` path; a refund sweep must never be refused because users bought a lot that day).

#### A revoked token is refused on replay — 409 `purchase_revoked`

`grant_play_purchase` is re-declared in `20261229160000_play_revocation.sql` with ONE added check, **before the replay
branch**: a token with a `play_revocations` row raises `23514` / `refusal 'purchase_revoked'`; `playRefusalToHttp` maps it to
**409 `purchase_revoked`**. Without the ordering the refunded token would have replayed `granted:true` from the receipt path.

#### What the USER still has to do (deploy handoff — nothing was deployed)

1. **GCP — Pub/Sub + RTDN**: in Play Console → *Monetisation setup* enable *Real-time developer notifications* and point it at a
   Cloud Pub/Sub topic in the Play service-account's project; create a **push** subscription on that topic with OIDC
   authentication (a service account, audience = the function URL).
   ```bash
   supabase secrets set PLAY_RTDN_AUDIENCE=https://<ref>.supabase.co/functions/v1/play-rtdn \
     PLAY_RTDN_SERVICE_ACCOUNT_EMAIL=<the-push-subscription-service-account>@<project>.iam.gserviceaccount.com \
     --project-ref yercgevebxvtzkgctfai
   ```
2. **Vault — the sweep's two rows** (out of band, once per environment; never in a migration or git):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/play-voided-sweep', 'play_voided_sweep_url');
   select vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'play_voided_sweep_token');
   ```
3. **Deploy**: `supabase db push --linked` then
   `supabase functions deploy play-rtdn play-voided-sweep --project-ref yercgevebxvtzkgctfai`.
4. **Live proof** (after `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` exists, §12.64 step 2): an internal-testing purchase → refund it
   in Play Console → expect one `play_revocations` row (`source rtdn`, outcome `clawed_back`), the credits clawed back to the
   unspent balance as one `credit`/`refund` ledger row, and a replay of the token answered **409 `purchase_revoked`**. Then
   `select net.http_post(…)` the sweep URL (or wait for 03:30 UTC) and confirm the same token is a no-op.

#### Residuals and out of scope (recorded, not silently missing)

- **A revocation that lands before its grant row commits** records `no_grant_found` and is never revisited (the revocation row
  already exists). The window is the commit-to-commit gap; recorded in the migration header.
- **No Play credential is configured** — the sweep's Developer API call is covered by URL/call tests against a mocked API, not
  against Google. Nothing was deployed or pushed to hosted.
- **SCRUM-312 (slot products) is NOT in this card** — `t_9a01e1a7` extends `record_play_revocation` in a new migration for the
  `slots` play_products kind and the clan-cap floor.
- The SCRUM-299 kill switch (`t_8b66edca`) must now re-derive `grant_play_purchase` from THIS migration's body (the 150000 body
  plus the `purchase_revoked` check).

### 12.80 · SCRUM-47 — ancestor slots as a Play one-time product: the `slots` kind, the cap-raise grant branch, the altar slot range above 10 (2026-12-29)

**The decision (SCRUM-312, Done — owner Gwee Jia Han, 2026-12-29, comment 11021).** Q1 = A: an ancestor slot is sold as a **Google Play one-time product** — a `play_products.kind = 'slots'` row (`slot_1` = +1 slot) granted by `grant_play_purchase()`. Q2 = A: a refunded / revoked slot purchase **lowers the clan's cap back, floored at `max(10, live ancestor count)`** — a clan never loses ancestors it already holds — and records `play_revocations.slots_reversed`.

#### What landed

| piece | file | what it does |
|---|---|---|
| migration | `supabase/migrations/20261229220000_play_slots.sql` | `play_products.kind` CHECK gains `slots`; a `slots integer` column; `play_products_grant_shape` pins the slots shape; **`slot_1` (slots 1) seeded**; `play_purchases` gains `slots_granted` + `clan_id` (`on delete set null`) and its `kind` CHECK gains `slots`; **`ancestors.slot` CHECK 0..9 → 0..99**; `save_ancestor` searches 0..99 and refuses `P0001 no altar slot is free in this clan` at the cap; **`grant_play_purchase` re-declared IN FULL as the complete latest definition** — the `20261229190000` body (`purchase_revoked` 160000, `cash_rail_closed` 170000, `consumable`/`consumed` 190000) plus the slots branch — with the schema pieces it reads (`rail_closed_at`, the two `app_config` closed-at keys, `play_products.consumable`, `play_purchases.consumed_at`) re-declared idempotently |
| migration | `supabase/migrations/20261229240000_play_revocation_slots.sql` | `play_revocations.slots_reversed integer not null default 0 check (>= 0)`; **`record_play_revocation` re-declared IN FULL** with the slots branch (extends `20261229160000_play_revocation.sql`, SCRUM-309) |
| migration | `supabase/migrations/20261230120000_play_slots_hardening.sql` | `save_ancestor` re-declared IN FULL: the `v_slot >= v_cap` refusal now also covers an explicit `p_slot` on the EDIT path (`P0001 altar slot <n> is at or above the clan altar cap (<cap>)`). Declares **no** `enforce_ancestor_cap()` — the trigger's `for share` read and UPDATE-path slot rule come from merged `20261230130000_play_slots_edit_cap_lock.sql` (§12.70); merge-lane fix `t_c722744e` (see the findings-batch subsection below) |
| refusal mapping | `supabase/functions/_shared/playpurchase.ts` | `playRefusalToHttp`: `not_clan_head` → **403**, `slot_cap_reached` → **409**, `cash_rail_closed` → **409** |
| client rules | `src/lib/clan-slots.ts` (new) + `src/lib/ancestor-sheet.ts` | mirrors of `slot_1` / 1 slot / cap max 100; `capReached(live, cap)` and `slotsRemaining(live, cap)` now take the clan's `ancestor_cap` |
| client data | `src/lib/clan-api.ts` | `ClanSummary.ancestorCap` from the `create_clan` / `join_clan` payload and `myClans()`'s `clans` select (`id, name, ancestor_cap`) |
| UI | `src/app/clan/manage.tsx` · `src/app/index.tsx` | clan settings (head/co-head only): **`live / ancestor_cap` readout** from `clan.ancestorCount` (the count loaded with `ancestorCap`; `myClans()` now fails the whole read when either count query errors, so a failed count never renders as a false `0` — no separate tablet read) + **`Add a slot`** `GhostButton` (`clan.slotsMaxed` at the 100 ceiling; the not-open note is the neutral `inkSoft` style, cleared on load and clan switch); Home's add-tablet control and the sheet's cap note follow the clan's cap instead of the constant 10; copy doc 15 §8 **C19–C23** |
| tests | `supabase/tests/play_slots.sql` (**103 assertions**), `supabase/tests/play_revocation_slots.sql` (**47 assertions**) | catalogue shape · head/co-head buy · idempotent replay · `not_clan_head` (elder/member/clanless) · token reuse · founder-first across clans · the 100 ceiling · `save_ancestor` slot 10, cap refusal, freed index · privileges · revocation floor (live ancestors, cap below floor, 2-slot product, deleted clan, credits branch intact) · **S12 the carried `cash_rail_closed` gate** (refused at the closed instant with zero writes, pre-closed grant, replay still answers) · **S13 the carried consumable classification** (`slot_1` consumable, receipts carry `consumable`/`consumed`, `consumed_at` NULL) |
| gates | `supabase/checks/play-rail-check.ts` §4c (+6 checks, **208 total** with SCRUM-309's sections), `supabase/checks/clan-api-contract.mjs` §15 (ancestor_cap head-readable / client-unwritable, play_products unreadable; **147 checks** with §14), `check:lib` §23 (+ cap-aware, clan-slots mirrors, doc 15 §8 C19–C23 ↔ i18n tie) | fault-tested red → green (below) |

#### The rules this migration settles

- **Buyer rule** — the buyer must be `head` or `co_head` of an active clan at purchase time (the head-power set, not `role === 'head'`). A buyer holding head power in several clans always upgrades the **founder-first** clan (`created_by = actor`, then earliest `created_at`, then `id`) — deterministic, no clan picker in the RPC signature. No such clan → `42501 not_clan_head`, nothing written.
- **Ceiling** — the raise is refused with `P0001 slot_cap_reached` when `ancestor_cap + slots > 100` (`ancestors_cap` CHECK stays the backstop). A refusal happens **before any write**, so the token is not consumed and no `play_purchases` row exists.
- **Per-clan entitlement** — the purchase row records `clan_id`; the cap belongs to the clan, not the buyer (a buyer who later leaves keeps the clan's cap raised).
- **Revocation floor** — `new_cap = greatest(cap - slots_granted, least(cap, greatest(10, live_ancestors)))`; `slots_reversed = cap - new_cap` (0 when the floor holds, 0 for a deleted clan whose `clan_id` is NULL). The outer `least(cap, …)` stops a revocation **raising** a cap that sits below the floor. The floor is evaluated **once, at revocation time**: when `live_ancestors` already fills the post-reversal cap the floor holds, `slots_reversed = 0` is recorded, and the clan's cap stays above 10 permanently — archiving tablets later does **not** re-apply that held reversal (owner decision 2026-12-30, SCRUM-47 Option 1 — encoded by `play_revocation_slots.sql` V3/V4).
- **`ancestors.slot` 0..99** — `slot between 0 and 9` had exactly ten values; without widening it an 11th tablet could not be placed and the paid cap would have been inert.
- **Receipt** — a slots grant returns the uniform receipt plus `slots_granted`, `clan_id`, `ancestor_cap` (fresh + both replay paths); a slots revocation returns `slots_reversed`.

#### ⚠️ Hotspot — `grant_play_purchase` is re-declared by four in-flight migrations → resolved by consolidation

`20261229160000_play_revocation.sql` (SCRUM-309 — `purchase_revoked`), `20261229170000_cash_rail_closed_at.sql` (SCRUM-299 — `cash_rail_closed`), `20261229190000_play_purchase_consume.sql` (SCRUM-285 follow-up — `consumable`) and this card's `20261229220000_play_slots.sql` (slots branch) **each re-declare `grant_play_purchase` IN FULL**. Last-applied wins, so a body derived from an earlier base silently drops the branches added after its base — **measured** on the combined stack: the pre-consolidation `220000` body dropped `purchase_revoked` and SCRUM-309's own `play_revocation.sql` **R3g failed**.

**Resolved on this card's branch:** `20261229220000` is the **complete latest definition** — the `20261229190000` body (`purchase_revoked` before the replay branch, `cash_rail_closed` after it, `consumable`/`consumed` receipt keys) **plus** the slots branch — and it re-declares the schema pieces the carried branches read idempotently (`rail_closed_at`, the two `app_config` closed-at keys, the `app_config` write revoke, `play_products.consumable` as a generated column, `play_purchases.consumed_at`), so the file applies with or without `170000`/`190000` on main. Version order puts `220000` **last** among all four, so a fresh `db reset` lands every branch regardless of merge order.

**Merge-lane notes (cross-PR, recorded on card `t_9a01e1a7` + follow-up row 22):**
- **Migration version collision — `20261229230000` belongs to PR #161** (`20261229230000_captures_storage_path_pinned.sql`, SCRUM-300 follow-up, fully approved, waiting on its merge card): `supabase_migrations.schema_migrations.version` is the PRIMARY KEY, so two migration files cannot share a version — the second is rejected as a duplicate or silently skipped. This card's revocation migration is therefore **`20261229240000_play_revocation_slots.sql`** (still sorting after `220000`); PR #161 keeps `230000` and must not also take `240000`. `npm run check:sql` now fails on any duplicated 14-digit version prefix in `supabase/migrations/`.
- PR #156 (`20261229190000`) **merged** as `c546984` (2026-12-30 02:21 SGT) and is on `origin/main`; this branch merged main (A1b bumped in the same rebase) and re-verified on the merged tree. The earlier ordering note stands as history: had `220000` reached the hosted project first, #156's push would have re-run its un-guarded `add column consumable` and overwritten the grant body.
- Once #156 is on main, `supabase/tests/play_purchase_consume.sql` **A1b** counts **9** consumable products; `slot_1` makes it **10** (4 credits + 5 offerings + 1 slots) — the bump was applied in the rebase that merged #156 (`c546984`) into this branch (`t_1672fc96` patch: `v_consumable = 10`, label names `+ 1 slots`, new `A1g slot_1 is consumable`); **102/102** assertions pass with it, the un-bumped main file fails at A1b (exit 3).
- PR #155 (`20261229170000`) is DIRTY against main; its `cash_rail_closed` gate is already carried here, so it no longer blocks this card.

#### What is NOT done here (user handoff / follow-up)

- **Play Console product `slot_1`** (SCRUM-292) — the server catalogue row exists; the Console in-app product does not. `add-slot` in clan settings currently answers honestly with `clan.slotsNotOpen` (doc 15 §8 C23) because the client Play Billing flow is **SCRUM-286** (not in this build); the action is the wired seam for it (outlined `GhostButton`, matching the Store cash-rail precedent). No Play API was called; nothing deployed.
- **Deploy** — both migrations are pending `supabase db push --linked` under the PM's merge lane.

#### Review-gate follow-ups folded in (uiux-reviewer round 1)

- **P1 — slots readout false `0`**: the readout now reads `clan.ancestorCount` (the same `myClans()` count that arrives with `ancestorCap`, `archived_at is null`), and the extra sequential `clanAncestors()` read + zero-initialised `liveCount` state are removed. A failed roster read no longer folds into a factual `0`.
- **Non-blocking**: the not-open note uses the neutral `inkSoft` `styles.note` (not the cinnabar failure tone) and `slotIssue` clears on `load()` and clan switch; `clan-slots.ts`'s header describes its real mirrors and drops the rationale paragraph; doc 15 §8 C23 EN + i18n → *Buying extra slots opens when Google Play billing goes live.*; the free cap has one mirror (`FREE_ANCESTOR_CAP = ANCESTOR_CAP`, `clan-api.ts` imports `ANCESTOR_CAP`); `Add a slot` is a `GhostButton`; the i18n section labels say C19–C23.
- **Gates**: `check:lib` §23 gains 4 checks (readout uses `clan.ancestorCount` with no `??` fallback; no `liveCount` state / tablet fold-to-zero in `manage.tsx`; `GhostButton` + neutral note style; `FREE_ANCESTOR_CAP === ANCESTOR_CAP`) → **1157/1157**; fault-tested red → green (readout `?? 0` → red; add-slot back to `PrimaryButton` → red; restored → 1157/1157).

#### Evidence (card worktree, combined isolated stack `JossPaperAR_slots`, ports 623xx)

- `npm run check` exit 0 (check:lib **1157/1157**, check:play **256/256** — main's consume/revocation sections plus this card's §4c, check:copy 23/23) · `npx tsc --noEmit` exit 0.
- SQL suite on the merged tree (main `c546984` — `20261229160000` + `20261229190000` — plus this card's `220000`/`240000`, version order): **40/40 files PASS** — `play_slots.sql` **103/103**, `play_revocation_slots.sql` **47/47**, `play_purchase_grant.sql` **109/109**, SCRUM-309's `play_revocation.sql` **139/139 incl. R3g**, PR #156's `play_purchase_consume.sql` **102/102** after the A1b bump (`slot_1` makes ten consumable products; the un-bumped main file fails at A1b, exit 3 — fault-tested). Earlier combined-stack measurement before #156 merged (with PR #155's `170000` present): 40/41, the one red being the un-bumped A1b.
- `clan-api-contract.mjs` **148/148** on the isolated stack (§15 + SCRUM-309's §14 + #156's additions).
- Fault-tested red → green (each restored, re-run green): ceiling guard removed → SQL **S7a** red; founder-first ordering flipped → SQL **S2e** red + check:play §4c red; revocation floor removed → SQL **V3e** red; `least(cap, …)` clamp removed → SQL **V5** red; doc 15 §8 C21 copy mutated → check:lib doc-tie red; `grant update (ancestor_cap)` restored in the DB → contract §15 three checks red; **carried `cash_rail_closed` gate removed → SQL S12a red**; **`add column if not exists consumable` dropped → check:play §4c red**; **replay receipt `consumable` form mutated → check:play §4c red**.

#### Review-gate follow-ups folded in (security-engineer round 3)

- **P1 — migration version collision**: `20261229230000_play_revocation_slots.sql` shared version `20261229230000` with open PR #161's `20261229230000_captures_storage_path_pinned.sql` (SCRUM-300 follow-up) — `schema_migrations.version` is the PK, so only one could be recorded. Renamed to **`20261229240000_play_revocation_slots.sql`** (5 references updated: doc 15 §10 row 8, doc 19 §12.80, `next-ai-context.md`, `follow-up-items.md` row 23, `supabase/tests/play_revocation_slots.sql` header), and `npm run check:sql` now refuses two migration files sharing a 14-digit version prefix (fault-tested red → green).
- **Post-#156 merge (`c546984`)**: `origin/main` was merged into the branch — conflicts resolved in `follow-up-items.md` (main's row 21 + this card's rows 22–23) and `supabase/checks/play-rail-check.ts` (union: main's consume section + this card's §4c section and guards; check:play **256/256**); `supabase/tests/play_purchase_consume.sql` got the `t_1672fc96` A1b bump (**102/102**). Re-verified on the merged tree: `npm run check` exit 0, `tsc --noEmit` exit 0, SQL suite **40/40 files PASS**, `clan-api-contract.mjs` **148/148**, `check:sql` 74 migrations / 74 distinct versions.

#### Review-gate follow-up folded in (code-reviewer P3, card `t_f795ef65`, owner decision 2026-12-30 — docs-only)

- **One-shot revocation floor — wording corrected, no behaviour change.** `record_play_revocation` evaluates the floor once, at revocation time: when live ancestors already fill the post-reversal cap the floor holds and `slots_reversed = 0` is recorded, so a floor-held reversal is never re-applied when tablets are archived later (the cap stays above 10 permanently). Owner chose **Option 1** — accept the snapshot semantics and record them — so the "until tablets are archived" clause was removed from the `20261229240000_play_revocation_slots.sql` header (comment-only edit; diff of non-comment lines is empty, so the applied SQL is byte-identical), and the same sentence was added to this §12.80 "Revocation floor" bullet and doc 15 §10 row 8. Encoded by `supabase/tests/play_revocation_slots.sql` V3/V4 — no assertion or migration body changed.
- **Evidence:** `git diff origin/main -- supabase/migrations/20261229240000_play_revocation_slots.sql | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' | grep -vcE '^[+-]--'` → `0` (comment-only); `git diff --stat origin/main` → doc 19, doc 15, `next-ai-context.md`, the migration header.

#### Review-gate follow-ups folded in (SCRUM-47 P3/P4 findings batch, card `t_b956d13f`, 2026-12-30)

- **Slots readout fold-to-zero closed** (`myClans()`, `src/lib/clan-api.ts`): both grouped count reads (`clan_members` and the live `ancestors` count) now destructure `error` and return `{ ok: false, reason: reasonOf(error) }` like the function's other reads — a failed count read fails the whole `myClans()` call, so the `live / cap` readout and the header count never state a false `0`. Guard: `check:lib` §23 ("myClans propagates a failed member/ancestor count read instead of folding it to 0").
- **Comment standard**: `manage.tsx`'s `slotIssue` doc comment is what-only ("The add-slot notice message, or null when no notice is shown") — the Play-billing rationale stays here and in `follow-up-items.md` row 23. The stale `0..9` comments in `ancestor-sheet.ts` (the cap doc) and `clan-api.ts` (`Ancestor.slot`, `save_ancestor` doc) now say 0..99.
- **Schema hardening — migration `20261230120000_play_slots_hardening.sql`** (re-declares `save_ancestor` IN FULL and nothing else; no table, column or trigger change; `create or replace function` keeps the existing ACL):
  - `save_ancestor` — the `v_slot >= v_cap` refusal also covers an explicit `p_slot` on the EDIT path (`p_ancestor_id` set) → `P0001 altar slot <n> is at or above the clan altar cap (<cap>)`; `p_slot` null keeps the current slot. Previously an elder+ could move a live tablet to a slot index above the clan cap (e.g. slot 99 at cap 10) — placement, not a paid-lever bypass (the count cap trigger still held).
  - The `ancestors_enforce_cap` trigger body is **not** re-declared here: it comes from merged `20261230130000_play_slots_edit_cap_lock.sql` (§12.70), which carries the `for share` clan-row read and the UPDATE-path slot rule. Merge-lane fix `t_c722744e` — see the subsection below.
- **`play-rail-check.ts`**: new §4d (5 checks: `save_ancestor` re-declared in full, the edit-path guard, the regression guard that `20261230120000` declares no trigger re-declaration, plus 2 positive controls); the consumable-receipt detector is now the named predicate `hasConsumableReceiptKeys` with a realistic positive control (a minimal grant body WITHOUT the key → false; a body with three `'consumable'` keys → true). `check:play` **278/278**.
- **`supabase/tests/play_slots.sql` S14** (8 assertions): edit with `p_slot` 11 at cap 10 → `P0001` and the slot is unchanged; edit with `p_slot` null keeps the slot; edit with `p_slot` 7 (below the cap) moves the tablet; `pg_get_functiondef('public.enforce_ancestor_cap()')` contains `for share` (the trigger body is `20261230130000`'s).
- **Doc numbering**: this section was renumbered §12.66 → §12.68 after the PR #164 squash-merge collided with the SCRUM-285 follow-up's §12.66 (first-merge-wins), then §12.68 → **§12.72** when PR #183 merged its own §12.68 (`SettingRow` — a 44 dp switch target; main carries §12.65–§12.71) — first-merge-wins again; then §12.72 → **§12.75** (card `t_d155330a`, SCRUM-47 P3 findings batch 1) when PR #179 merged at 12:55 after PR #190 (`SCRUM-298`, merged 12:42) had already taken §12.72 — first-merge-wins; §12.73 and §12.74 were claimed by open PRs #193 and #195, so the next free number was §12.75; then §12.75 → **§12.80** on the rebase onto `origin/main` `2d3976b` (card `t_24cf4de6`, code-reviewer gate `t_048872cc`) because PR #185 (`SCRUM-298` — the §38 identity-transition comment-stripper section, merged 2026-12-30 20:45) had claimed §12.75 on main after this branch's previous base `549c81b`, and main carried §12.75–§12.79 — first-merge-wins again, with the same cross-reference set moved; the cross-references in `next-ai-context.md`, doc 15 §10 row 8, this section's bullets and the two SCRUM-47 migration headers (`20261229220000`, `20261229240000`) were updated with each renumber (the migration header edits comment-only — non-comment SQL diff empty). The missing blank line before `### 12.64 · SCRUM-285` was already fixed on main (PR #176).
- **Evidence (card head `ce5282f`, before the merge-lane fix):** `npm run check` exit 0 (`check:lib` **1216/1216**, `check:play` **262/262**); `npx tsc --noEmit` exit 0; `npm run check:sql` **76 migrations / 76 distinct versions**; SQL suite **40/40 files PASS** on the local stack `postgres` DB with `20261230120000` applied (`play_slots.sql` **111/111**, `play_revocation_slots.sql` 47/47, `play_purchase_consume.sql` 102/102, `play_purchase_grant.sql` 109/109; the two function bodies restored to main's afterwards); fault-tested red → green: ancestor-count error branch commented out → `check:lib` red; edit-path guard weakened to insert-only → `check:play` §4d red + SQL **S14d** red; `for share` removed → `check:play` §4d red + SQL **S14b** red; restored → green.

#### Merge-lane fix (finding `t_c722744e`, card `t_56508989`, 2026-12-30)

**The hazard.** `20261230120000_play_slots_hardening.sql` re-declared `enforce_ancestor_cap()` IN FULL from the pre-#182 body (`for share` only, **no** UPDATE-path slot rule) as its §2, while merged `20261230130000_play_slots_edit_cap_lock.sql` (§12.70) declares the same function with both. `supabase db push` applies pending migrations **by version**: on the hosted project `20261230130000` is already applied, so PR #179's `20261230120000` would be applied **after** it and silently strip the UPDATE-path slot rule back out. A fresh `db reset` (120000 → 130000) hides it — the hosted path is the broken one. Measured on the local stack: old `20261230120000` applied after `20261230130000` → `position('altar slot' …) | position('for share' …)` = **`0|409`**, and `supabase/tests/play_slots_edit_cap.sql` → `✗ FAIL: E1b enforce_ancestor_cap carries the update-path slot rule` (exit 3).

**The fix (PM decision, option (a) — the minimal reconcile).** Keep the version `20261230120000` (do not renumber). **Delete §2** — the second `create or replace function public.enforce_ancestor_cap() … $$;` and its banner. **Keep §1** (`save_ancestor` with the edit-path guard; it is still additive — main's latest `save_ancestor` is `20261229220000`, insert-path guard only). The migration header now records that the `ancestors_enforce_cap` trigger body is not re-declared here and that `20261230130000` owns the latest body; the file contains no `enforce_ancestor_cap` token at all. §12.70's note that the `for share` was "carried from `20261230120000`" is historical after this fix: the trigger's only declaring body is `20261230130000`. That file's header got a **comment-only** amendment (`git diff origin/main -- … | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' | grep -vcE '^[+-]--'` → `0`); the executable SQL is byte-identical.

**Gate retarget (`supabase/checks/play-rail-check.ts` §4d).** The old checks grepped `20261230120000` for the trigger body; they are now the two `save_ancestor` checks + their positive control, plus a **regression guard**: `20261230120000` must not declare `public.enforce_ancestor_cap(` — comment-stripped SQL, fault-tested (re-adding the declaration → `check:play` **1 of 278 FAILED**, restored → **278/278**). The file-level `for share` assertion is dropped (main's §14 already asserts `20261230130000`'s body).

**Branch update.** `origin/main` was **merged** into PR #179's own head branch `josspaperar/t_b956d13f-roll-up-scrum-47-p3-findings-batch-5` (conflict: `supabase/checks/play-rail-check.ts` only — both sides kept: the 4d hardening section and main's 4d cash-rail section) and fast-forward pushed — no force-push, no `-v2` branch, one PR. All other touched files auto-merged.

**Apply-order proofs (local stack `supabase_db_JossPaperAR`, Postgres 17).**

| order | state | `position('altar slot' …)` / `position('for share' …)` | tests |
|---|---|---|---|
| fresh reset (120000 → 130000) | `npx supabase db reset --yes` applied 20261230120000 then 20261230130000 | `574\|355` | `play_slots.sql` **111/111**, `play_slots_edit_cap.sql` **19/19** |
| hosted order (130000 applied, then 120000 piped with `psql -v ON_ERROR_STOP=1 -f -`) | new `20261230120000` on top of `20261230130000` | **`574\|355`** | `play_slots_edit_cap.sql` **19/19** (E1b ✓) |
| fault: **old** `20261230120000` (PR head `ce5282f`) applied after `20261230130000` | reproduces the hazard | **`0\|409`** | `play_slots_edit_cap.sql` **FAIL E1b**, exit 3 |

**Second merge (code-reviewer gate `t_2f79383a`, 2026-12-30).** `origin/main` moved to `f593687` (PR #187 rewrote `follow-up-items.md` row 23 and added row 31) while PR #183 had merged its own §12.68 (`SettingRow`) — so the branch merged `origin/main` again, keeping both sides: row 23 carries main's "were applied to hosted 2026-12-30 (`t_a66fe632`)" wording plus this branch's `20261230120000` clause, row 30 keeps this branch's wording, row 31 is main's. This section was renumbered §12.68 → **§12.72** (first-merge-wins) with every branch reference moved with it (later §12.80 — see the Doc numbering bullet), and the `declaresAncestorCapTrigger` regression guard now also catches the unqualified `function enforce_ancestor_cap(` form (positive control added, fault-tested red → green).

### 12.64 · SCRUM-285 — the cash-rail server: Play Developer API verification + idempotent grant (2026-12-29)

#### What landed

| piece | file | what it does |
|---|---|---|
| migration | `supabase/migrations/20261229140000_play_purchase_grant.sql` | `play_products` (the 14 product IDs), `play_purchases` (one row per granted token, `purchase_token_digest` UNIQUE), `begin_play_purchase` / `grant_play_purchase` / `ack_play_purchase` (SECURITY DEFINER, `service_role` only) |
| Edge Function | `supabase/functions/verify-play-purchase/index.ts` | `POST { verify_jwt = true }`, body `{ purchaseToken, productId }` → pre-flight → `purchases.products.get` → validate → grant → acknowledge → return receipt |
| pure helpers | `supabase/functions/_shared/playpurchase.ts` | body validation, `ProductPurchase` parsing, the purchase verdict, the refusal → HTTP map, the RS256 service-account JWT |
| gate | `supabase/checks/play-rail-check.ts` (`npm run check:play`, in `npm run check` + CI) | 86 checks: catalogue seed ↔ `catalogue.ts`/`credits-ladder.json`; the verification helpers incl. a real RS256 JWT sign+verify round trip; the Edge Function wiring; the migration's privileges/ledger shape; the follow-up migration's budget/component guard; config.toml |
| SQL suite | `supabase/tests/play_purchase_grant.sql` | 109 assertions: grant-once, replay, payload mismatch, cross-account reuse, unknown product, bad token, bundles grant components, an empty `composed_of` grants the item itself, rate limits (6/min), the project-wide daily budget, ack idempotency, privileges/RLS, the UNIQUE digest |
| follow-up migration | `supabase/migrations/20261229150000_play_purchase_budget_and_components.sql` | the project-wide daily Play API budget (`app_config.daily_play_api_calls` → `play_api_quota` → `play_api_quota_take`, reserved in `begin_play_purchase`) and the `composed_of` empty-array guard in `grant_play_purchase`; re-creates both RPCs in full |
| contract | `supabase/checks/clan-api-contract.mjs` §14 | a signed-in client calling the three RPCs with their real argument names gets `42501` (fault-tested: granting `execute` to `authenticated` turns 1/137 red) |

#### The product mapping (SCRUM-292 comment 10978; SCRUM-291 shelf)

| product IDs | grant |
|---|---|
| `credits_1000` · `credits_3000` · `credits_6000` · `credits_10000` | `credit` ledger row, type `topup`, +1,000 / 3,000 / 6,000 / 10,000 (wallet invariant: money mints credits through `topup`, never `award`) |
| `offering_<code>` (5: `joss_paper_stack` · `gold_bar` · `smartphone` · `house` · `wealth_bundle`) | `inventory` grant; `wealth_bundle` grants its four components (no `wealth_bundle` row) |
| `decoration_<code>` (5: `spring_couplets` · `zhong_kui` · `door_gods` · `lanterns` · `festive_set`) | `inventory` grant; `festive_set` grants its four components (no `festive_set` row) |

⚠️ **An offering/decoration purchase writes NO `ledger_events` row.** The ledger is the balance ledger (`SUM(amount)` per
currency); a permanent item or an offering is an `inventory` entitlement and no currency moves — the append-only
`play_purchases` row plus `inventory.acquired_via = 'purchase'` are its record. A ledger row cannot be zero-amount
(`amount <> 0`) and any non-zero row would corrupt a balance. Recorded here because the ticket wording ("ledger row type
`purchase` / `topup`") fits the credits case only; if the PM wants a non-balance audit row for inventory purchases that is
a schema decision, not a code tweak.

#### Idempotency and the refusal contract

The SHA-256 digest of the Play purchase token is the idempotency key (`play_purchases.purchase_token_digest` UNIQUE, and
`ledger_events.idempotency_key = 'play-' || digest`). Replay is checked FIRST — before the rate limit and before the product
lookup — so a replayed token returns the same receipt (`idempotent_replay: true`) and writes nothing. The same token from
a different account → `23505` / `purchase_token_reused`; the same token with a different product → `22000` /
`purchase_payload_mismatch`; an unknown product → `22023` / `unknown_product`; a short token → `22023` /
`bad_purchase_token`; the rate limit → `P0001` / `rate_limited`. Each refusal carries `detail = {"refusal": "..."}` (the
`purchase_item` SCRUM-242 shape); the Edge Function maps it to a stable HTTP code and never returns provider text
(§36 gate). Raw tokens are never stored.

The Edge Function's own refusals (stable codes only): `purchase_cancelled` 409 · `purchase_pending` 409 ·
`purchase_account_mismatch` 403 (the token's `obfuscatedExternalAccountId` must equal the caller's user id; a present
`obfuscatedExternalProfileId` must too — the client sibling sets `setObfuscatedAccountId(auth.uid())` at purchase) ·
`purchase_not_found` 400/404 · `purchase_unverifiable` 502 · `play_unavailable` 502 · `play_not_configured` 503 ·
`purchase_rate_limited` 429.

#### Acknowledgement

`purchases.products.acknowledge` is called **only after `grant_play_purchase` returned**, and `ack_play_purchase` records
`acknowledged_at` only after that. If the acknowledge call fails, the response is still the grant receipt with
`acknowledged: false` — re-sending the same token replays the grant (no second grant) and re-attempts the acknowledge.
Play auto-refunds a purchase unacknowledged after 3 days.

#### What the USER still has to do (credential + live verification handoff)

The worker has no Play service-account credential — nothing was downloaded, read or committed. To go live:

1. **Play Console → Setup → API access** → create (or link) a Google Cloud service account and grant it the Play Console
   *View financial data* permission (app access to `app.josspaperar`). Download its JSON key locally — never into the repo.
2. **Set the Supabase secret** (run from the repo root, never commit the file):
   ```bash
   supabase secrets set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=@/path/to/service-account.json --project-ref yercgevebxvtzkgctfai
   ```
   (Local `functions serve` reads the same value from the single line `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=<json>` in
   the gitignored `supabase/functions/.env`.)
3. **Deploy the function + push the migration** (the PM/merge lane):
   ```bash
   supabase db push --linked            # applies 20261229140000_play_purchase_grant.sql
   supabase functions deploy verify-play-purchase --project-ref yercgevebxvtzkgctfai
   ```
4. **Live-token verification** once SCRUM-292 has the 14 in-app products and SCRUM-286 stage 2 sends a real token: a
   Play internal-testing purchase of `credits_1000` → `POST /functions/v1/verify-play-purchase` with the user JWT →
   expect `200 { granted: true, credits_granted: 1000, acknowledged: true }`, a second POST of the same token returns
   `idempotent_replay: true` with the balance unchanged, and `play_purchases` carries one row.

#### Known follow-ups (recorded, not silently fixed)

- **SCRUM-299 kill switch (`t_e0fa5f4e`, in flight)** — the server-side cash-rail gate belongs INSIDE
  `grant_play_purchase` (SCRUM-299 comment 10936: the flag read and the grant in one transaction). This migration does
  not read the flag; a follow-up card (`kanban_create` → pm-coordinator) wires the SCRUM-299 knob into the RPC.
- **Client copy surfaces gated by `cash_rail_enabled` (`t_c92be3ac`, findings `t_dd56219b` · `t_28b0eabc`,
  2026-12-30)** — two copy surfaces that quote a cash price are gated on the client flag, recorded in
  §12.67: the home `DecorSheet` unowned-row state line switches to `decor.stateNotOwnedPoints` when the
  rail is closed, and the Store's Decorations intro (§`store.decorIntro`) carries no cash wording in
  either locale (SCRUM-306's copy normalisation already rewrote it points-only before this card).
- **Refund / revocation** — RTDN (Cloud Pub/Sub push + OIDC verification) and the `voidedpurchases.list` sweep are not
  built. A cancelled/pending token is refused and grants nothing; what a refund does to spent credits is a policy
  question. Follow-up card to pm-coordinator.
- The `integrity_flags` insert on a token-reuse refusal follows the `submit_burn` idiom and is rolled back with the
  raising transaction (Postgres has no autonomous transaction) — recorded in the migration header as a residual.

#### Review-gate follow-ups: the global API budget, the `composed_of` guard, and the token-safe log line (2026-12-29, kanban `t_f5ee8cc7`)

Three non-blocking findings from the SCRUM-285 review gate, fixed in
`20261229150000_play_purchase_budget_and_components.sql` + the Edge Function:

- **Project-wide daily Play API budget (P3).** The per-user 6/min counter alone lets every authenticated
  account spend 6 provider lookups/min; accounts sign in anonymously, so ~23 accounts in a day can exhaust
  the default per-project Play Developer API quota (~200k/day) and turn the rail into a 502 for everyone.
  `begin_play_purchase` now reserves **2 provider calls per allowed pre-flight** (`purchases.products.get`
  and the later `:acknowledge`) from `public.play_api_quota` (one row per UTC day, RLS on, no client
  grants) through `play_api_quota_take()`, comparing today's count with
  `app_config.daily_play_api_calls` (seeded at **2000** ≈ 1,000 verified purchases/day, ~1% of the
  project quota). Exhausting it returns the existing `{allowed:false, refusal:'rate_limited'}` shape
  (HTTP `429 purchase_rate_limited`). A missing or non-numeric knob reads as **0 and fails closed**, the
  reading `ai_budget_micros()` gives. An unknown product and a per-user rate-limit refusal reserve nothing.
- **Empty `composed_of` array (P4).** `grant_play_purchase` resolved bundle components with
  `coalesce(c.composed_of, array[c.code])`, so a catalogue row whose `composed_of` is `'{}'` (not NULL)
  would grant `items_granted: []` and insert zero inventory rows. It now mirrors `purchase_item`:
  `coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code])` — an empty array grants the item itself.
- **A thrown provider call no longer logs the error object (P3).** Deno's `fetch` throws a `TypeError`
  whose `message` carries the request URL, and the URL path embeds the purchase token — so the old
  `logDetail('verify-play-purchase:products.get', error)` (and the acknowledge twin) put the raw token in
  the operator log on a DNS/TLS/connection failure. Both catch blocks now log the stable label
  `{ failure: 'network' }`. `check:play` guards the class and fault-tests the detector.

`begin_play_purchase` and `grant_play_purchase` are re-created in full in the follow-up migration, so a
later migration that replaces either — the SCRUM-299 kill switch (`t_8b66edca`) in particular — must
re-derive from that body.

#### Evidence

`npm run check` exit 0 (incl. check:play 86/86, check:lib 1128/1128, ci-coverage 33/33) · `npx tsc --noEmit` exit 0 ·
`deno check --frozen-lockfile --node-modules-dir=auto */index.ts _shared/*.ts` exit 0 (PR #152 head) ·
`supabase/tests/play_purchase_grant.sql` 109/109 against the local stack (`docker exec -i supabase_db_JossPaperAR psql
-U postgres -d postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/play_purchase_grant.sql`, after `npx supabase db reset`
applied both play migrations and the seed) · `clan-api-contract.mjs` 137/137 (PR #152, isolated stack
`JossPaperAR_cashrail`) · fault-tested red → green: drop the UNIQUE digest (U1 red), tamper `play_products.credits`
(A1d red), `grant execute … to authenticated` (SQL E1 red + contract §14 red), swap the ledger type to `award`
(2 check:play checks red), flip `verify_jwt` to false (config check red), restore the NULL-only `coalesce` (B6b red),
drop the budget gate from `begin_play_purchase` (C3b red), pass the raw error object back to `logDetail`
(2 check:play checks red).

### 12.63 · SCRUM-275 — the two operator gates: digest compare, failed-attempt throttle, no wildcard CORS; local env-file and harness scratch-dir hygiene (2026-12-27)

#### The symptom

The 2026-11-29 security review (finding 5) found both `verify_jwt = false` gates —
`weekly-roll` and `purge-storage` — comparing credentials with short-circuit string
equality (`acceptsSecretKey()` used `key === presented`; `purge_storage_token_ok()`
used `p_token = v_expected`), throttling nothing, and answering with the shared
wildcard CORS block (`Access-Control-Allow-Origin: *`) even though no browser calls
them. `purge-storage` in particular turned every unauthenticated POST with any
bearer into a service-role `purge_storage_token_ok()` RPC before answering 403.
Finding 7 found the local harness writing live session tokens to world-readable
`/tmp/*.env` paths (and local `.env` copies were 0644 in the vault before
`t_hostrefusal_ip` chmod'ed them). Finding 8 asked whether a real Supabase session
exceeds the 2,000-byte SecureStore cap; finding 9 asked for the hosted Auth settings
to be recorded and diffed against `config.toml`. This ticket closes all of them.

#### What changed

| AC | change | evidence |
|---|---|---|
| AC1 | **Digest compare, TypeScript half** — `acceptsSecretKey()` (`supabase/functions/_shared/env.ts`) is now `async` and compares SHA-256 digests (`crypto.subtle.digest`) in a fixed-length byte loop (`digestsEqual`), with no early exit. Both operator entries `await` it | `check:opgate` 1a–1f: exact new-style key ✓, exact legacy key ✓, 20-char prefix ✗, one-character change ✗, empty ✗, null ✗ |
| AC1 | **Digest compare, SQL half** — new migration `20261227190000_purge_storage_token_digest.sql` re-declares `public.purge_storage_token_ok(text)` as `extensions.digest(p_token,'sha256') = extensions.digest(v_expected,'sha256')` (`pgcrypto` lives in `extensions`; `search_path` stays pinned to `public, pg_temp`). SECURITY DEFINER, revoke-from-client, fail-closed all unchanged | `supabase/tests/purge_storage_token_gate.sql` T1–T8: exact ✓ · same-length wrong ✗ · 63-char prefix ✗ · empty ✗ · null ✗ · anon/authenticated cannot execute ✓ · service_role can ✓ · body uses digests and not `p_token = v_expected` ✓ · unseeded Vault fails closed ✓ |
| AC1 | **Failed-attempt throttle** — `supabase/functions/_shared/operator-gate.ts` provides `createOperatorGateThrottle()`: a per-address sliding window (default **10 failures / 60 s**), bounded to **1,024** tracked addresses (oldest evicted). Only an observed address is tracked: a null or empty address is never throttled (`isThrottled(null) === false`, `noteFailure(null)` is a no-op; residual 6). Both entries call `isThrottled()` **before** the key compare and `noteFailure()` on refusal, answering `429 too_many_attempts` | `check:opgate` 4a–4i (4f-1–4f-4: a null address is never throttled, creates no bucket, does not consume a real address's budget); `check:lib` §35 asserts the order (`isThrottled` before `await acceptsSecretKey`) on both entries |
| AC1 | **Bearer-shape pre-check** — `looksLikeVaultToken()` requires 16–256 printable non-space characters before `purge-storage` calls the Vault RPC. A user JWT (~700 chars), empty string or whitespace-bearing value never reaches Postgres | `check:opgate` 3a–3i; §35 asserts `looksLikeVaultToken(presented)` precedes the `purge_storage_token_ok` RPC |
| AC1 | **No wildcard CORS on the operator entries** — `_shared/http.ts` gains `operatorJson()` / `operatorFail()` (`{ cors: false }`); `weekly-roll` and `purge-storage` no longer call `preflight()`, `json()` or `fail()`, and no longer answer an `OPTIONS` preflight. Client functions keep `json()`/`fail()`/`preflight()` unchanged | `check:opgate` 2a–2f: operator responses carry no `Access-Control-Allow-Origin`, client responses still carry `*`; §35 asserts neither operator entry names a client-facing helper |
| AC2 | **Local env files owner-only** — verified the vault's `.env` and `supabase/functions/.env` are `600`; `check:buildenv` now asserts, in its offline wiring mode, that any present `.env` / `supabase/functions/.env` has no group/other permission bits (absent files pass — CI has neither) | fault-test FT6: `chmod 644 .env` → `check:buildenv` red naming `.env`; `chmod 600` → green |
| AC2 | **Harness scratch directory** — new `supabase/checks/harness-tmp.sh` (`umask 077`; `harness_tmp_init` creates `mktemp -d` + `chmod 700` when unset, then calls `harness_tmp_require`; `harness_tmp_require` refuses a missing or non-700 dir). `exercise-award-service.sh` (the minting script), `exercise-budget.sh`, `exercise-cartoonize.sh` and `exercise-functions.sh` write **all** scratch files under `$HARNESS_TMP` — no `/tmp` path remains in `supabase/checks/exercise-*.sh` | fault-test FT7: a caller-exported `755` dir is refused by `harness_tmp_init` (exit 2) and by `exercise-award-service.sh` before the keys check; `mktemp -d` default is 700; `grep /tmp/ supabase/checks/exercise-*.sh` → 0 |
| AC3 | **Session length measured** — hosted anonymous session **1,135 B** (real `signInAnonymously` against `yercgevebxvtzkgctfai`, probe user erased via `delete_my_data()` → `rows_left_behind: 0`); local anonymous 1,111 B (hosted JWT claims are **+24 B** longer); local email-account session **1,983 B**. Extrapolating the +24 B gives **≈2,007 B** for a hosted email-account session — **over** the 2,000 B `SECURE_STORE_LIMIT_BYTES`. Recorded as an accepted residual in doc 12 §A.3 | commands + outputs in the runbook §B.7 and below |
| AC3 | **Hosted Auth settings recorded and diffed** — `npx supabase config diff` and `supabase config pull` (into a scratch copy; the repo's `config.toml` untouched) produced the hosted settings record in runbook §B.7 with the per-row expected/unexpected reading | capture 2026-12-28 00:03: `config diff` **16** differences (`update 8 · remote_only 7 · local_only 1`); `config pull` compares two extra fields (`auth.rate_limit.email_sent`, `storage.analytics.max_namespaces`) and returned **18** (`update 10 · remote_only 7 · local_only 1`) — independently reproduced in code-reviewer round 467. Re-run 2026-12-28 00:20: `config diff` **14** (`update 6 · remote_only 7 · local_only 1`), `config pull` **16** (`update 8`) — the two `auth.mfa.totp` rows are gone; hosted TOTP now matches `config.toml` |

#### The hosted Auth-settings diff (full list, from the 2026-12-28 00:03 capture — `config diff` 16 · `config pull` 18)

| path | config.toml (local) | hosted | reading |
|---|---|---|---|
| `auth.site_url` | `http://127.0.0.1:3000` | `https://josspaperar.app` | expected |
| `auth.additional_redirect_urls` | `["https://127.0.0.1:3000"]` | `["https://josspaperar.app/**","josspaperar://**"]` | expected |
| `auth.email.max_frequency` | `1s` | `1m0s` | expected (hosted anti-abuse) |
| `auth.rate_limit.email_sent` | `2` | `30` | expected — `config pull` only (not a `config diff` row) |
| `auth.mfa.totp.enroll_enabled` | `false` | **`true`** at capture · now matches `false` | ⚠️ **unintended drift — CLOSED 2026-12-28 (`SCRUM-281`)** — re-run 00:20: row gone, hosted now `false` |
| `auth.mfa.totp.verify_enabled` | `false` | **`true`** at capture · now matches `false` | ⚠️ **unintended drift — CLOSED 2026-12-28 (`SCRUM-281`)** — re-run 00:20: row gone, hosted now `false` |
| `auth.password_requirements` | `""` | unset (`null`) | benign (current Supabase default) |
| `auth.email.smtp.*` (enabled · host · port · user · admin_email · sender_name) | absent (local) | `smtp-relay.gmail.com:587`, `superadmin@josspaperar.app`, sender `JossPaperAR` | expected — the doc 24 email delivery setup |
| `db.pooler.default_pool_size` / `max_client_conn` | `20` / `100` | `15` / `200` | hosted defaults |
| `storage.analytics.enabled` (+`max_namespaces`) / `storage.image_transformation.enabled` | `false` (5) / absent | `true` (10) / `true` | hosted defaults (unused) — `max_namespaces` is `config pull` only |

⚠️ `auth.sms.enable_confirmations` is **not** a comparison field in either command — `config pull` reports the `auth.sms` credentials as masked (`auth.sms.twilio.auth_token`) or unmanaged (`account_sid`, `message_service_sid`), and emits no row for `enable_confirmations`. An earlier draft listed it as a diff row; it is removed because no tool output supports the hosted value.

**Matched and NOT listed as a difference by `config diff` / `config pull`:** `enable_signup = true` ·
`enable_anonymous_sign_ins = true` (public `/auth/v1/settings`: `anonymous_users: true`,
`disable_signup: false`, `mailer_autoconfirm: false`) · `minimum_password_length = 6` ·
`enable_confirmations = true` · `double_confirm_changes = false` · `jwt_expiry = 3600` ·
`enable_refresh_token_rotation = true` · `auth.rate_limit.anonymous_users = 30` · all
OAuth providers disabled.

#### Fault tests (each broken → RED → restored → green)

| # | break | result |
|---|---|---|
| FT1 | revert `acceptsSecretKey` to `key === presented` | `check:lib` §35 digest assertion RED |
| FT2 | remove the throttle check from `weekly-roll` | `check:opgate` 5b/5g RED + §35 RED |
| FT3 | remove `looksLikeVaultToken(presented)` from `purge-storage` | `check:opgate` 5h RED + §35 RED |
| FT4 | make `operatorFail` emit the wildcard CORS header | `check:opgate` 2d RED + §35 RED |
| FT5 | revert the SQL body to `return p_token = v_expected;` | SQL test T7b/T7c RED + §35 token-digest assertion RED |
| FT6 | `chmod 644` a scratch `.env` in the worktree | `check:buildenv` RED naming `.env` |
| FT7 | run an exercise with `HARNESS_TMP` pointing at a `755` dir | exit 2 (`is mode 755, not 700 — refusing`) — `harness_tmp_require`, and (round 2) `harness_tmp_init` + `exercise-award-service.sh` before the keys check |
| FT8 | call `json(...)` instead of `operatorJson(...)` in `weekly-roll` | `check:opgate` 5e RED + §35 CORS assertion RED |
| FT9 | restore the shared `'unknown'` bucket in `keyFor()` (residual 6) | `check:opgate` 4f-1 and 4f-2 RED (2 of 48 failed) → restored → 48/48 green |

#### Residuals (recorded, not hidden)

1. **The failed-attempt throttle is per isolate** (module-level `Map`). It caps a
   sequential flood from one address in one warm isolate; a distributed flood across
   fresh isolates can still exceed 10/min. A DB-backed counter keyed on a hashed
   `cf-connecting-ip` is the stronger version if abuse is ever observed — it needs a
   table, an RLS posture and a retention purge, which is a separate ticket.
2. **An email-upgraded hosted session is expected to cross the 2,000-byte SecureStore
   threshold** (≈2,007 B extrapolated; 1,983 B measured locally, 1,135 B hosted
   anonymous). It spills to AsyncStorage (`josspaper.bulk.`) unencrypted at rest in the
   app sandbox, excluded from Android Auto Backup. Recorded in doc 12 §A.3 — **PM decision
   2026-12-28 (`SCRUM-282`) — Option B: follow-up build ticket `SCRUM-283`** (backlog, not
   this sprint) shards the bulk value into encrypted SecureStore; the spill is accepted
   until that ticket lands.
3. **Hosted MFA TOTP drift — CLOSED (`SCRUM-281`, Option A: TOTP off on hosted)** — captured
   `true` on hosted vs `false` in `config.toml` at 2026-12-28 00:03; a re-run at 00:20
   shows the rows gone (hosted TOTP now off, matching `config.toml`). **PM decision
   2026-12-28 (`SCRUM-281`):** TOTP stays OFF on hosted — the app ships no MFA enrolment UI,
   so `config.toml`'s `false` is the intended state and the repo is not changed to declare
   an MFA capability. Re-checked 2026-12-28 00:31: `config diff --project-ref
   yercgevebxvtzkgctfai --output-format json` → **14** rows (`update 6 · remote_only 7 ·
   local_only 1`), none `auth.mfa.totp.*`. Recorded in runbook §B.7 — re-check before
   store submission.
4. **Client-facing functions keep `Access-Control-Allow-Origin: *`** — the app is a
   native client with no browser origin; narrowing those was out of scope and would
   need a web-origin decision.
5. **The SQL half's digest compare uses Postgres `=`** on two fixed-length SHA-256
   `bytea` digests — not constant-time at the SQL layer; a timing leak would expose at
   most a digest prefix, not the token (the TypeScript half compares in a fixed-length
   byte loop with no early exit). `extensions.digest` relies on `pgcrypto` already
   living in schema `extensions` (Supabase default; no repo migration creates it — it
   is present on local reset, CI and hosted).
6. **A null-address ingress is not throttled** (residual 6, kanban finding
   `t_a54bf944`, 2026-12-28) — the failed-attempt throttle tracks failures only for an
   observed address: `isThrottled(null)` is `false`, `noteFailure(null)` is a no-op, no
   `'unknown'` shared bucket exists and a null failure consumes no tracked-address slot.
   So the throttle depends on Cloudflare being in front of the function
   (`cf-connecting-ip`); with the header absent the gate still requires the secret key —
   the key compare is unchanged. Recorded decision, consistent with SCRUM-270's
   fail-open when the header is absent (doc 13 §13: "With the header absent the address
   is NULL and the gate fails open (no bucket row)").

### 12.62 · SCRUM-272 — five gates were local-only; CI runs them now, and a gate makes sure it stays that way (2026-12-26)

#### The symptom

`package.json` chained 25 steps and `ci.yml` named **none** of five: build-env (6 assertions),
capture-size (59), framing (241), sprite-render (9), seed-guard (9) — **324 assertions that ran
on developer machines and nowhere else**. The chain and CI had diverged silently: nothing forced
a new check to also become a CI step, so "it is in `npm run check`" came to mean "it runs
locally, and nowhere else". A gate that is green because it never ran is worse than no gate —
it is a green tick that proves nothing.

#### What changed (one branch, one PR — carrying SCRUM-274's pinning per AC3)

| AC | change | evidence |
|---|---|---|
| AC1 | `design-system-checks` += **build-env · capture-size · sprite-render · seed-guard** (all dependency-free — node builtins + repo files only); `app-checks` += **check:framing** (`framing.ts:74` imports i18n-js through `src/lib/i18n.ts`, so it needs `npm ci`) | all five green in the worktree: 6 + 59 + 9 + 9 + 241 = **324** — the ticket's counts, re-derived from the scripts, not copied |
| AC1 | framing runs **before** the dependency audit, on purpose | the audit is RED on main (pre-existing advisories outside the baseline — `follow-up-items.md` §2 note 9, triaged separately) and a failed step skips every step after it; a gate placed behind it would never run on a PR — the exact failure mode this ticket exists to close |
| AC2 | no `continue-on-error` anywhere (measured **0** before and after); every gate prints `✓ all N … checks passed` | `check:cicoverage` enforces the ban going forward (FT3) |
| AC3 | **new gate `check:cicoverage`** (`src/lib/checks/ci-coverage.ts`, wired into `npm run check` + the design-system CI job): parses the workflows' **`run:` lines only** — `if: failure()` diagnostic steps excluded, because an error message that names a script is not coverage — and fails if any step of the check chain is not named in CI; an EMPTY scan fails (house rule, SCRUM-274) | fault-tested across **5** scenarios — below; 30/30 green against the final pinned `ci.yml` |
| AC3 | SCRUM-274's SHA pinning (`85e59fe`) cherry-picked into the same branch, so the coverage gate runs against the FINAL ci.yml | `check:actions` 12/12 on this branch; cicoverage is deliberately indifferent to `uses:` lines — coverage is about what RUNS |

`build-env.ts` itself (SCRUM-260, `924b268`) came along on a cherry-pick: AC1's build-env gate
needs the file, and it had not landed on `main` yet. Its own red path was re-proven here (FT5).

#### The fault tests (each broken → RED → restored byte-identical → green)

| # | break | result |
|---|---|---|
| FT1 | delete the seed-guard step from `ci.yml` (the AC3 core) | RED — names `check:seedguard` with the exact fix hint |
| FT2 | `mv .github/workflows <aside>` | RED — "scanned nothing"; 0 problems and wrong place never read the same |
| FT3 | slip `continue-on-error: true` into a step | RED — names `ci.yml:63` |
| FT4 | the ORIGINAL drift: a new chain step (`check:faketest`) with no CI step | RED — names it; the drift cannot recur silently |
| FT5 | build-env's own fault test: `eas-build-post-install` hook deleted | RED — 2 of 6 wiring checks fail |

#### Follow-ups (NOT this ticket)

- The audit-red on main keeps the `app-checks` JOB red (pre-existing; note 9; PM to file the
  baseline-decision ticket). The new framing gate runs before it, so its result is visible on
  every PR regardless.
- The kanban card title listed `npm run lint/test/build` — this repo has **no** eslint/test/build
  scripts, and the ticket description (the project's source of truth) defines the five gates as
  buildenv/capturesize/framing/sprite/seedguard; that is what was implemented. If real
  lint/test/build infrastructure is wanted, it is a separate decision for the PM.

### 12.61 · SCRUM-274 — every CI action is now a commit SHA, and the gate says so (2026-12-26)

#### The symptom

`.github/workflows/ci.yml` referenced its actions by floating ref: `actions/checkout@v4`,
`actions/setup-node@v4`, and — worst of all — `denoland/setup-deno@v2`, which is not even a tag:
`v2` is a **branch** of denoland/setup-deno (the API has no `git/ref/tags/v2`; `git/ref/heads/v2`
does). Every CI run therefore executed whatever those refs pointed at *that day*, holding this
repo's `GITHUB_TOKEN` and secrets. Upstream can move a tag; a compromised maintainer can force-push
a branch; neither needs this repo's consent.

#### What changed (one branch, one PR — the ticket's AC4)

| AC | change | evidence |
|---|---|---|
| AC1 | all **8** `uses:` pinned to full commit SHAs — checkout `11d5960a…` (v4.4.0), setup-node `49933ea5…` (v4.4.0), setup-deno `22d081ff…` (v2.0.5, the branch tip); workflow-level `permissions: contents: read`; `persist-credentials: false` on all 4 checkouts | each SHA resolved via **two** independent GitHub API paths (tag ref + tag list) that agreed commit-for-commit |
| AC1 | **new gate `check:actions`** (`src/lib/checks/actions-pinned.ts`, wired into `npm run check` + the design-system CI job): every `uses:` must be a 40-hex SHA, an in-repo `./action`, or a digest-pinned `docker://`; every workflow must declare a top-level `permissions:`; an EMPTY scan **fails** | fault-tested across 9 scenarios — see below |
| AC2 | `supabase` pinned as an **exact** devDependency (`3.8.0`) — the version CI's SQL suite actually ran and passed with (run 51783438896, 2026-12-25: `npx supabase start` → `supabase@3.8.0`) | `npm ls supabase` → 3.8.0 · `npx supabase --version` → 3.8.0 · `npm ci` clean |
| AC3 | `deno.lock` committed (generated with deno **2.9.10** — what CI's `deno-version: v2.x` resolves to today); `deno check --frozen-lockfile` in the edge-functions job | the lock (v5, 4,476 lines) pins the ticket's two deps: `@supabase/supabase-js@2 → 2.119.2`, `zod@3 → 3.25.76`; deno places it at the **repo root** (the workspace root it discovers via the root `package.json`) and it pins the whole dep graph, not just the functions'; `--frozen-lockfile` verified from a clean-checkout simulation (no `node_modules`, exactly the CI job's shape) |
| AC4 | all of it in one branch | `cline/scrum-274` |

#### The fault-test that caught the gate's own bug

The first version of `check:actions` matched `^\s*uses:` — which silently skips the bare
`- uses: …` form (a step written without a `name:`). Its own fault-test fixture caught it: a bare
`- uses: actions/checkout@v4` scanned as **zero problems**. Fixed (`(?:-\s+)?` prefix), and the
bare-`uses:` case is now a permanent fault-test row + a warning in the gate's header. **A gate that
cannot fail is not a check — this one almost shipped unable to fail.** (A second accidental find:
the gate also rejects a 65-hex "digest" — a sha256 digest is exactly 64 hex — discovered when a
fixture carried one extra character.)

The 9 scenarios: baseline (real `ci.yml`) green · floating tag red · abbreviated SHA red · branch
ref red · permissions deleted red · empty scan red · undigested `docker://` red · bare `- uses:`
floating red · legal forms (in-repo + digest-pinned) green.

#### What was NOT changed, deliberately

- `deno-version: v2.x` and `node-version: 22` stay floating within their major — the AC scopes
  pinning to the *actions*; the lockfile pins what actually executes (the `npm:` deps). Pinning the
  runtime too is a legitimate follow-up, not this ticket.
- The audit-red on main (20 GHSAs outside baseline, pre-existing since the 2026-12-25 run, now
  including a **critical `cross-spawn`** advisory) is a separate triage — verified that
  `supabase@3.8.0` adds **zero** advisories (`npm audit --json`: no supabase-touching entry).
  Follow-up card on the board; PM to file the Jira ticket.
- The `supabase` pin changes what local `npx supabase` resolves to inside this repo (3.8.0 instead
  of a developer's cached CLI) — that is the point (CI-verified version everywhere), but local stacks
  started with an older CLI should be restarted once.

#### Amendment — 2026-12-27 (`t_scrum274`): the deferred runtime pin, done

§12.61's first bullet deferred pinning `deno-version` as "a legitimate follow-up"; this is that
follow-up. The ticket's content reached the review lane through **PR #102** (`cline/scrum-272`),
which already carried `5df768f` — a cherry-pick of this ticket's SHA pinning — so AC4's "one PR"
now reads: the 272 and 274 `ci.yml` edits together.

| what | change | evidence |
|---|---|---|
| `deno-version` | `v2.x` → **`v2.9.10`** — the release `deno.lock` was generated with (setup-deno resolved `v2.x` to exactly 2.9.10 on 2026-12-27: "Going to install stable version 2.9.10") | `deno check --frozen-lockfile` EXIT 0 with the pinned 2.9.10 binary |
| `expo-doctor` | **exact devDependency `1.21.9`** (zero transitive deps → zero new audit surface) + `npx --no-install` in `check:doctor` and the CI step | `npm ci` → `npx --no-install expo-doctor` → **21/21, EXIT 0**; `check:audit` advisory set byte-identical to main's 20 |
| `deno.lock` | `npm:expo-doctor@1.21.9` + integrity + `workspace.packageJson` mirror entry — **6 added lines, nothing re-resolved** | the lock mirrors the root `package.json` deps AND devDeps; a devDep change leaves it stale for `--frozen-lockfile` |

Also on the same branch (SCRUM-272's PR, not this ticket): `expo-localization` reverted `~57.0.24` →
`~57.0.2` — `57.0.24` was never published (it is `expo-location`'s range, transposed), and `npm ci`
ETARGET on it turned PR #102's edge-functions, SQL-suite and app-checks jobs red at install
(kanban `t_11abd2b8`). `package-lock.json` had pinned 57.0.2 all along; only `package.json` was wrong.

### 12.60 · The board was wrong in both directions: four stale children, one real gap, and a sprint that could not close (2026-11-21)

#### The symptom

`SCRUM-149` — *"Build item selection + the client half of a store burn"* — was **`Done`** while **all five
of its subtasks were `To Do`.** That combination is readable two ways, and both readings were live:

* the parent closed early and the children were never ticked (**bookkeeping**), or
* the children are right and the parent is wrong (**the feature does not exist**).

⚠️ **Neither can be decided from Jira.** It was decided from the **code**, child by child:

| subtask | evidence | verdict |
|---|---|---|
| `173` | `src/lib/checks/run.ts:299-303` — prefix · determinism · freshness · the 8..200 window | built |
| `174` | `offerings.tsx:48` — *"A failure is kept AS a failure"*; `picker-problem` vs `picker-none` | built |
| `175` | `submitBurnItem` + key `burn:item:<code>:<throw>`, `ritual.ts:395/413` | built |
| `177` | the picker + the `/burn?itemCode=` wire (`offerings.tsx:107`) | built, 2 caveats |
| `176` | budgets enforced… **and its "prove one does not drain the other" AC had no test at all** | **half** |

So **four were stale and one was real** — and the real one is the instructive case: the **code was there**
(`c_photo_day := 10`, `c_store_day := 20`, `v_kind` split at line 179, two `filter` counts at 268-269) and
the **proof was not**. `supabase/tests/` held only `ai_budget.sql` and `purchase_item_refusal.sql`.

#### The rule this produced

⚠️ **A ticket whose AC is "and prove X" cannot be closed on the strength of the code that does X.** `176`
asserted a separation and **nothing demonstrated it**; ticking it would have recorded a guarantee nobody had
ever watched be true. It was closed as a **SPLIT → `SCRUM-244`**, a standalone Task in the backlog for the
next sprint — the same treatment `150` and `219` received. **The residual did not change; only its owner did.**

⚠️ **And the split is what let the sprint close honestly.** A subtask parked `To Do` under a `Done` parent
inside an active sprint is not a small untidiness: it is a board that cannot say whether the sprint is
finished. Moving the residual to a backlog Task made "the sprint is done" a **true** statement instead of a
suppressed one.

#### Two traps measured while doing it

1. ⚠️ **`JIRA_TRANSITION_ISSUE` rejects `transition_id` — the field is `transition_id_or_name`.** Bad param
   names fail **cleanly** (0 of 4 applied), so a retry needs no cleanup — but a *partial* failure would, so
   read the per-item result, not the envelope's `successful`.
2. ⚠️ **`git status` in parallel with `git commit` collides on `index.lock`.** It happened here; the guard
   mattered more than the fix — **check for a live git process before removing a lock**, because deleting a
   live one corrupts the index. The lock had already cleared on its own.

⚠️ **And the button that keeps recurring: the Jira string→ADF converter.** `h2.` converts only sometimes,
`{{…}}` stays literal, and **`(*)` becomes the star emoticon** — so `count(*)` rendered as `count⭐` inside
what was supposed to be code. **Backticks are reliable; `h2.` is not; `(*)` is actively wrong.** Read the
comment back before trusting it.

### 12.59 · Delete everything, measured: the erase is real, and the check most likely to be trusted is the one that cannot fail (2026-11-21)

#### The erase, on glass — verified screen by screen

Run on the floor device (EAS `6a9d5709`, from `d5467aa`) against the **hosted** project. `delete_my_data()`
(ADR-007 §9) is one call over **17 public tables + the `auth.users` row** (SCRUM-219, migration `0027`),
children-first, then a self-verifying probe and a receipt. `integrity_flags` is **pseudonymised**, not
deleted; `grid_cells` is an aggregate and is retained.

| before | after |
|---|---|
| clan `Gwee` · role **Clan Head** | **no clan pill** — the header is bare |
| `1 ancestor` · tablet `Gwe` | **"Your altar is empty — tap + to add a tablet."** |
| CTA **Begin an offering** | CTA **Clan** (offers to create one) |
| History `2 burned · +2400` · two entries | **`0 burned · +0 tribute`** · *"Nothing here yet"* |
| Collection `2 burned · 1 collected` | **`0 · 0`**, every slot a placeholder |
| Points 0 · **1-day streak** | Points 0 · **0-day streak** |
| `Hajiwee94` / `hajiwee94.11@gmail.com` | **"Add your name"** — no email shown |

The flow then signs out and mints a **fresh anonymous identity**, which is why the app after the delete is
*empty* rather than *signed out*.

#### ⚠️ THE TRAP: the obvious re-check is vacuous, and it looks perfect

Because SCRUM-219 deletes the `auth.users` row, a verification query that resolves the uid **by email**
matches nothing — the CTE yields `NULL` and **every table reads `0`, including tables that are not empty.**
A snapshot taken that way is indistinguishable from a flawless erase. ⚠️ **A check that cannot fail is not a
check**, the same class as the Storage bulk-delete that answers `200` and removes nothing (§12.3). So a
post-delete table must be produced with a **literal uid**, never a by-email lookup — and the uid is gone from
the product once the row is deleted. **The one path back is a surviving Storage object** (`<uid>/…`): order
`storage.objects` by `created_at`, recover the uid, and re-count all 19 tables with it **inside the SQL** —
the uid never needs to leave the query. ⚠️ Since `SCRUM-268` the delete ENQUEUES those objects into
`storage_purge_queue`, so this path only survives until the nightly `purge-storage` drain runs.

#### Storage: ACCEPTED (2026-11-21), then CLOSED by SCRUM-268 (2026-12-27)

`delete_my_data` used to **not** remove Storage objects, and said so in its own receipt
(`storage_note: "NOT purged here — the Storage API (service key) must remove these objects; a SQL row delete
would orphan the bytes"`). ⚠️ **Measured after the delete: 28 `captures` + 26 `styled` objects remained** —
the behaviour was real, not theoretical. **The owner decided to leave it (2026-11-21)**, on a structural
argument rather than a probabilistic one: the path is `<uid>/<captureId>.jpg` over a **v4 UUID** (no email in
it, none derivable), *and* a re-signup with the same email is minted a **new uid** — so `<old-uid>/…` can
never be re-attached through the product. ⚠️ It held only while the `auth.users` row stayed deleted; a backup
restore would resurrect the pair, and only backups and request logs can join them.

**SCRUM-268 (P0, Sprint 5, 2026-12-27) supersedes that decision** — the deletion obligation is now closed in
SQL. `delete_my_data()` enumerates `storage.objects` for both buckets by the uid path segment
(`(storage.foldername(name))[1] = uid` — the same ownership predicate the storage RLS policies use) and
inserts every object into `public.storage_purge_queue` (`ON CONFLICT DO NOTHING` against the existing
`unique (bucket, object_path)`) **before** the cascade destroys the `captures.storage_path` pointers —
migration `20261227120000_delete_my_data_storage_enqueue.sql`. Two separate enqueue statements (captures /
styled) so each branch has its own fault-test target. The receipt drops `storage_note` and reports
`storage_queued` — the count this call placed in the queue; `storage_prefixes` is unchanged (still two
entries). The **bytes** are erased by the existing `purge-storage` Edge Function (SCRUM-267), which drains
the queue through the Storage API — a queue row is a promise not yet kept, so the objects stay listed until
the nightly drain runs. Asserted by `supabase/tests/delete_my_data_erases_email.sql` D8–D11; fault-tested by
commenting out either enqueue statement (D8 or D9 goes red, D10's count drops). `storage.objects` carries no
FK to `auth.users` (only `bucket_id → buckets`), so the auth erase cannot remove the queued objects'
metadata before the drain.

#### Couplets: SCRUM-227's table joined the erasure receipt (t_136fa5e5, 2026-12-27)

`delete_my_data()` reached `couplet_inscriptions` (SCRUM-227's trio-text row) through the
profiles FK (`ON DELETE CASCADE` — proven by C9 in `supabase/tests/couplet_inscriptions.sql`)
even before the reconciliation, but the receipt's `counts` did not enumerate it and the
zero-row VERIFY loop skipped it. Migration
`20261227150000_delete_my_data_couplet_inscriptions.sql` re-declares the function from the
SCRUM-268 body (`20261227120000`) with exactly two additions: the explicit
`delete from public.couplet_inscriptions where user_id = v_uid` + its
`counts.couplet_inscriptions` receipt entry, and `'couplet_inscriptions'` in the VERIFY
array. Asserted by D12/D13 in `supabase/tests/delete_my_data_erases_email.sql`; ⚠️ D13 is
a **source gate** — the cascade erases the row with or without the explicit delete, so
only the live body proves the enumeration (fault-tested: removing the delete block turns
D12 red; removing only the VERIFY-array entry turns D13 red with D12 still green).

#### Three traps measured, all worth keeping

1. ⚠️ **`select … where bucket_id = 'captures'` answered "No rows returned" while `count(*)` on the same
   table said `28`.** One of the two was wrong, and a conclusion was briefly built on the first. **Never
   conclude from a single result when a count can be taken on the same table.**
2. ⚠️ **`clans_founded = 3` pre-delete, but only ONE clan was visible** in the app. All three were deleted —
   two clans existed that the user could not see and cannot now recover. Worth knowing before trusting a
   screen as an inventory of what a delete will destroy.
3. ⚠️ **The post-delete counts must be taken BEFORE signing back in** — a sign-in creates a new `auth.users`
   row and pollutes any count that is not scoped to the old uid.

#### The mis-attribution this exposed

`follow-up-items.md` attributed the Storage gap to **`SCRUM-33`** — which is *"Design + wire: Profile, Settings
& Collection"*, a Penpot **design** ticket `Done` since 30 Sep. ⚠️ A live gap pointed at a closed design
ticket has **no owner**, and reads as tracked. The same line also still claimed the `auth.users` row survives,
which SCRUM-219 had already fixed. Both corrected.

#### Verified — the owed step is measured, and its scope is stated

The re-count ran against the **owner's own uid**, recovered from a surviving Storage object (the delete does
not purge Storage, so `<uid>/…` survives — which is the accepted limitation above doing the work) with
**`uid_candidates = 1`**: the uid came from **one** object, so the zeros belong to the deleted identity and
not to a bystander caught in the time window. **Result: every table `0`, `auth.users` `0`.**

⚠️ **Scope, stated rather than rounded up.** The query measured **13 of the 17** public tables plus
`auth.users` and `clans`. The four it did not measure are accounted for, not skipped:

* `equipped_decorations` · `devices` · `consent_records` — **already `0` in the pre-delete baseline**, so
  there was nothing that could survive.
* `cartoonize_jobs` (**1** at baseline) — the function deletes it **explicitly and first**,
  `delete from public.cartoonize_jobs where capture_id = any(v_caps)` (line 107), *before*
  `delete from public.captures` (line 123). With `captures = 0`, an orphan job would need a capture row that
  no longer exists.

**13 measured · 4 argued — and the argument is written down so a later reader can challenge it** rather than
having to trust a total.




### 12.58 · The demo state can be built **and** destroyed, and the acceptance gate got a script (2026-11-15)

#### The seed builds through the app's own RPCs, not around them

`supabase/seed/demo_seed.sql` (SCRUM-198, behind the SCRUM-199 guard) makes a believable demo out of
**real calls**: `save_ancestor` ×10 · `submit_burn` ×20 (8 head + 3×4 rivals) · `purchase_item` ×3,
**paid from tribute those burns earned**. A league cohort of 5 and a second, **empty-Book** clan make
`SCRUM-122`'s empty state reachable.

⚠️ **No `ledger_events` INSERT anywhere.** The append-only rule is not suspended for demos. The only
raw writes are `auth.users` (the Admin API's job) and the **starter inventory `grant`** — `acquired_via`
has a `grant` value precisely for that, and a new account has no other way to hold an offering.

It **asserts itself** rather than assuming, so a partial build cannot report success:
`DEMO READY — tablets 10 · Book 19 · cohort 5 · inventory 7`.

#### The teardown is scoped, ordered, and idempotent

Four markers, all written by the seed: `code LIKE 'DEMZ%'` · `display_label LIKE 'DEMO ·%'` ·
`cohort_no 99` · `email LIKE 'demo-%@example.invalid'`. ⚠️ **No name-based match** — a real clan may be
called anything, including something with “demo” in it.

⚠️ **The order is load-bearing and was found by reading the FKs, not by trying:** `clans.created_by →
profiles` is **NO ACTION**, while *every* other FK to profiles is CASCADE. Deleting identities first
fails on the clans they created, so **clans go first, identities last**.

⚠️ **Storage is swept by PATH** (`storage_sweep.mjs`), because the bulk `{"prefixes":[…]}` call answers
**200 and deletes nothing**. ⚠️ It is implemented but **unexercised**: the seed creates no captures, and
there is no service-role key here to list a bucket with — so it prints `SKIPPED` rather than pretending.

**Measured:** seed twice → identical counts (pre-clean removes the previous build) · teardown →
*2 clans · 5 members · 1 cohort · 1 week · 5 identities* · teardown again → *nothing to remove* ·
query → **all zeros**.

#### The gate has a script, and was started — not passed

`AppDesignConceptBoard/22-demo-run-script.md` is 14 steps, each with its **testID** and the observable
that decides it. The run itself (`SCRUM-200/201/203`):

| | |
|---|---|
| cold start | **2187 ms** (`COLD`) |
| steps 1, 2, 8–13 | ✅ pass — shrine · League · Store · confirm card · Profile · Settings · back-out; **no dead ends**, no raw error text |
| 中文 | ✅ passes on six screens — zero English except the user's own clan name and the `EN` label |
| **steps 3–6, 7** | ⚠️ **NOT SEEN** — capture → styled → burn → reward, and the Book |

⚠️ **The demo's core is the part that could not run**: it needs an offering in front of the camera and
a **Path C spend** (≈ US$0.091), and the populated Book/league need SCRUM-155's seed, still blocked on
the service-role key. **The sprint's acceptance gate is therefore not signed**, and the run is recorded
as partial rather than green.

#### Three schema facts that cost a rebuild each

1. **Clan codes are exactly 8 chars from an alphabet that EXCLUDES `O`** — so `DEMO…` is impossible;
   the marker is `DEMZ`.
2. **Clan names are 2–20 chars** — `空祠 (demo · empty Book)` is 22 and is rejected.
3. **The altar's ten slots are 0–9, not 1–10** — a `1..10` loop dies on the tenth.

#### And one comment that was lying

`_layout`'s `LocaleProvider` note said a language change *“restarts navigation at the shrine”*. The
screen measured **stays where it is** and re-renders in place — better behaviour than documented. The
comment is corrected in the same docs PR.

### 12.57 · The ×2.0 decays, "nearby" is a points band, and the splash was finally judged on an APK (2026-11-15)

> **Owner, answering SCRUM-235:** *"'users can only see nearby competitors' is supposed to mean in the dimension of
> their accumulated points range not in terms of geographic location. for the second bullet and third bullet is
> related, per cell the first burn starts at 2x then decays per burn to a minimum of 1x so to encourage exploration.
> the decay should be exponential in nature dropping off more at the start e.g. 0.25 for the first drop then slowly
> reduce the rate of dropping till the multiplier is fixed at 1x for the cell."*

⚠️ **The 2026-09-23 phrase *"4-Block Radius Privacy"* was a misnomer**, and SCRUM-235's first draft repeated it as a
map. It is not geography at all — and the second and third bullets are **one mechanic**, not two.

#### The curve, and why that constant

```
multiplier(n) = 1 + min(2.0 − 1, 0.75^(n−1))      n = LIFETIME burn number in that cell
                2.000 · 1.750 · 1.563 · 1.422 · 1.316 · 1.237 … → 1.000  (fixed from n = 20)
```

⚠️ **The BONUS decays geometrically, not the DROP.** Halving the *drop* (0.25, 0.125, 0.0625 …) converges to a total
of 0.5, so the multiplier would **stall at 1.5× forever** and never reach the 1× the PM asked for. `0.75` on the bonus
is the constant that actually arrives; it and the epsilon live in **one place** on each side (`c_ground_decay` in SQL,
`GROUND_DECAY_RATIO` in `award.ts`), asserted equal by `check:domain`.

#### What it changed

- **`20261115130000_ground_decay.sql` REPLACES `submit_burn`** (applied migrations are immutable).
- ⚠️ **The counter is LIFETIME, per (user, cell).** `cell_burns` is keyed per **day**, so the total is
  **`sum(burn_count)`** — **no new table**. A **daily** reset would let a user re-earn ×2.0 in one spot every day,
  which is the exact opposite of the exploration incentive.
- ⚠️ **`burns.new_ground` stays truthful**: it is now exactly `n = 1`, not "a bonus was paid".
- **`MAX_AWARD` 1,650 is unchanged** — the first burn is still ×2.0, so the ceiling does not move.
- ⚠️ **A latent receipt bug fell out:** `clamped` was `v_award < v_raw` computed **after** `::integer`, so a
  fractional raw (853.125 → 853) was reported as clamped. It is decided **before** rounding now, in SQL **and** TS.
- **Proof:** `supabase/tests/ground_decay.sql` **8/8** — **1600 / 1400 / 1250 / 1138 / 1053**, floor **800**, a
  no-cell burn still 800, and exactly **one** `new_ground = true` row. Fault-tested by setting the ratio to **1.0**
  (the old binary cliff) → **D2 red: got 1600, expected 1400**.

#### "Nearby" is a points band

Checked before writing code, as the ticket demanded: **`get_league_board()` was already cohort-scoped** — one league
week, one tier, ~30 members ranked by weekly points. So the deliverable was the **definition + the gate**, not an
invented percentage: `pointsBandOf()` / `isNearbyBand()` (same week **and** tier), plus a `check:domain` rule that
**fails on any location identifier** entering `league.ts` / `league-api.ts` (an unreadable file is RED, never a skip),
plus `league_nearby_band.sql` **8/8** proving a **tier-2 rival never leaves the database** (fault-tested by making
the RPC select tier 2 → red). ⚠️ A tighter window *inside* the tier would be one new constant — but it is a product
number, and none was invented.

#### The intro: once, from the root only

`shouldShowIntro(pathname, seen)` is pure, and it lives in the **SAME** boot hook as the identity gate — two
redirecting effects race, and **the sign-in wall must win** (`readIntroSeen()` is read *after* the identity outcome).
`/clan` and `/account` are never interrupted. `check:lib` **967 → 973**, fault-tested twice. ✅ **On the APK:** first
launch showed the panels, `Skip` landed on the **clan fork**, and a full relaunch opened **Home** with the intro gone.

#### The seed guard, and the seed it protects

`supabase/checks/seed-guard.ts` refuses by default; only the local stack (`…:54322`) or a target named in
`SEED_ALLOW_TARGETS` may be seeded. **Fault-tested against the REAL linked ref** `yercgevebxvtzkgctfai` →
**REFUSED, exit 2**. ⚠️ **SCRUM-155 is still not run:** it needs real `auth.users` rows on the hosted project, and
this checkout holds only the **anon** key + `FAL_KEY` — **no service-role key, no database password**. Nothing was
written to hosted.

#### The splash, judged where it can be judged

Expo Go shows the app icon since SDK 52, so SCRUM-172 could only be closed on a **release APK** (EAS `preview`,
build `46d68f02…`, `gitCommitHash c0a6872` — the merged tree). On **HN…5386**:

| | |
|---|---|
| cold start `am start -W` | **2255 ms** (first) · **1718 ms** (after) |
| frames | splash → **the splash fading over an ALREADY FULLY-RENDERED Home** → Home |

✅ **No scaffold frame exists** — the tree is complete *underneath* the cover before the cover leaves.
⚠️ **Recorded caveat:** `app.json`'s splash is **`#1b1613`** and Home is **`#F5F0E8`**, so the handover is a
**dark→cream crossfade**. There is no separate in-app splash to compare against, but the colours do differ; sharing
one colour is one `app.json` line plus a rebuild.

#### Three traps, all measured

1. ⚠️ **The Expo MCP `build_run` fails with *"No repository found for appId …"*** — the EAS project has no linked
   GitHub repo. Start builds with **`npx --yes eas-cli@24.12.1`** (the version `eas.json` requires);
   `eas-cli@latest` dies with `Invalid Version:` in this environment.
2. ⚠️ **`adb exec-out screencap -p > f.png` produced truncated PNGs** (*"improper image header"*). Use
   `adb shell screencap -p /sdcard/f.png` then `adb pull`.
3. ⚠️⚠️ **Shell commands in ONE tool call ran CONCURRENTLY and raced** — an `input tap` fired against a `force-stop`
   in the same batch, the tap was swallowed, and the intro looked broken. **Run dependent device steps sequentially**,
   and confirm a control with `uiautomator dump` (`intro-skip` = `[565,96][690,184]`; tapping its centre worked first
   time).

### 12.56 · SCRUM-217's three strings decided, and one of them was a privacy claim getting weaker (2026-11-08)

> **Owner:** *"For 217.1 it should be ok. For 217.2 we can generalize the ZH to 信息 instead. 3. we should be able to
> find generic google components already designed and being used commonly in some design packages ... there should
> already be multilingual options."*
>
> **217.1 — the clan-fork gate note: approved as drafted** (`An account and a clan are required to tend this altar
> together.` / `需要账号与宗族，才能共同打理这座神龛。`). ⚠️ It **replaces a signed-off string**, so it is a change to an
> approved board. **Board copy only** — it is not in `src/`, and a search finding nothing there is expected.
>
> ⚠️⚠️ **217.2 — this one was not a wording nit.** The signed-off PHONE board promised 短信推送 (*SMS* push). Carried
> to email it became **邮件推送** (*email* push) — which **narrowed the promise**: only email pushes were excluded, so
> an SMS, a notification, or any future channel fell outside what the user was told. ⚠️ **The EN sentence says
> "ads or messages" on purpose.** Generalised to **信息推送** so both languages promise the same thing, and
> `check:lib` §32 now asserts it — ⚠️ a privacy claim getting weaker in one language is exactly what only a test
> notices. Fault-tested red by restoring 邮件推送.
>
> **217.3 — the Google label: use Google's own button.** The owner's instinct is backed by Google's own spec.
> ⚠️ [The branding guidelines](https://developers.google.com/identity/branding-guidelines) state that following them
> is **required for app verification** — a Store blocker, not a style choice — and offer the SDK-rendered button,
> **pre-approved PNG/SVG assets**, or a custom button whose text may be **localised** (*"允许并鼓励您对该文本进行本地化"*).
> The official ZH string is **`使用 Google 账号登录`**. So there is deliberately **no `account.google*` key** in the
> i18n table: a hand-written label is the thing the decision forbids. Four constraints are recorded in doc 15 §8.1 —
> the "G" keeps its colour on white, never "Google" alone, prominence at least equal to other options, never an
> invented icon.
>
> **All three live in doc 15 §8.1** — the copy authority — so a future session cannot re-draft them.
> **Gates: 840** (from 838) · `tsc` **0** · 20/20 · **SCRUM-217 closed Done**. **US$0.00.**


### 12.55 · The name arrives by default, and can be changed once a week (SCRUM-223)

> **Owner, 2026-11-08:** *"I want the profile name to be defaulted to a simplified of the email address used to
> sign up with the optional for the user to change it once every week."*
>
> ⚠️⚠️ **THE SIGN-UP PATH HERE IS NOT THE USUAL ONE, AND THAT IS THE WHOLE RISK.** This app is **anonymous-first**
> (ADR-004): `handle_new_user` creates the profile from an **insert** on `auth.users` where `email` is **NULL**,
> and the address arrives later — as an **UPDATE**, which that trigger never sees. ⚠️ A default written only into
> `handle_new_user` would therefore look implemented and never once fire on the journey every real user takes.
> So there are **two** paths: the insert (§5) and `on_auth_user_email_set` (§6).
>
> **The derivation** (`simplified_name_from_email`) lives in **SQL only** — the client displays the stored value
> instead of re-deriving it, so there is no second implementation to drift. `hajiwee94.11@…` → `Hajiwee94`;
> `gwee+work@…` → `Gwee`; `张.伟@…` → `张伟`; nothing derivable → `NULL`, and the screen keeps its call to action.
>
> **The limit** is a BEFORE trigger that (a) raises `name_change_too_soon` inside 7 days, and (b) ⚠️ **owns
> `name_changed_at`** — because `profiles_update_own` is *column-agnostic*, so without that a client could PATCH
> its own row and reset its own cooldown. ⚠️ And a **default is not a choice**: an INSERT and the
> `joss.name_defaulted` flag both start no clock, or the anonymous→email upgrade would spend the user's first change
> before they opened the screen.
>
> ⚠️ **THE BACKFILL MUST RUN BEFORE THE TRIGGER IS CREATED** — after it, every existing account would be locked
> out for a week over a name nobody chose. There is a gate on that ordering, and it was fault-tested by moving the
> backfill after the trigger went live (red).
>
> **Verified against real Postgres**, `supabase/tests/profile_name.sql` (S1–S7): the derivation cases, the sign-up
> default, the refusal, the client-cannot-reset-its-clock case, the **anonymity upgrade**, never overwriting a
> chosen name, and the anonymous-stays-nameless case. ⚠️ **The test found two real bugs in the migration**: a
> reversed-split trick that derived the DOMAIN (`Example` instead of `Hajiwee94`) and a CJK branch that kept the
> dot (`张.伟`). Both are now unrepresentable. Fault-tested by deleting the `joss.name_defaulted` branch → **S5 red**.
>
> **Hosted, after `db push`:** 20 profiles · **3 named** · **0 clocks started** — the backfill named the nameless
> accounts and started nobody's week.
>
> **Gates: 831** (from 821) · `tsc` **0** · 20/20. Two fault-tested red (rounding the wait down; moving the
> backfill after the trigger). **US$0.00.**
>
> ── ⚠️⚠️ FOLLOW-UP THE SAME DAY: THE WARNING WAS THERE AND RENDERED AS `{days}` ──────────────────
> **Owner:** *"Can you make sure that there is a warning about the weekly once limit for name change in the UI
> currently i dont see one when i go to change the name."* ⚠️ **He was right, and the cause was not layout — it was
> a placeholder the library never substitutes.**
>
> The app uses **`i18n-js`**, whose interpolation syntax is **`%{name}`** (see `home.streakLabel`). ⚠️ **I wrote
> `{days}`**, so the sheet rendered the literal words *"once every {days} days"* — and ⚠️ **nothing could see it**:
> `tsc` was happy, the key existed in both locales, and the string *was* rendered. `check:lib` compared key SETS.
>
> **Two fixes.** (1) The limit is now its **own bordered notice** above the field, not a clause at the end of the
> hint paragraph — it was fine print about the one thing that costs the user something. (2) ⚠️ **A gate on the CLASS,
> not the instance**: no message in EITHER locale may contain a bare `{placeholder}`, plus a sweep that renders every
> `%{…}` message **through the app's own instance** (the one lesson `defaultSeparator` exists for) and fails on a
> surviving brace or a `[missing]` key. ⚠️ The first version of that sweep was a **false green** — my probe built a
> plain `new I18n(...)` without the separator, printed `[missing … translation]`, and my brace-only detector passed it.
>
> **Gates: 838** (from 831) · `tsc` **0** · 20/20. Fault-tested red on the shipped mistake: 3 of 838.
> ⚠️ **The lesson:** "the key exists in both locales" is not "the user can read it".


### 12.54 · The in-app mark was a black slab: strokes (and two radii) were never scaled (2026-11-08)

> ⚠️⚠️ **The launcher icon and the in-app header mark were drawing the same design at different weights**, and the
> icon build is what exposed it: rendering `AppMark` at 1024 produced a black slab, while `assets/app-mark.svg`
> (from the 170 board) produced a clean gold tablet.
>
> **The cause, value by value.** The board draws in **170 units**; the header export is that board in **53.012**. The
> port divided x/y/width/height correctly — frame bars `8.5 × 33.15 → 2.651 × 10.337`, `rx 4.25 → 1.325` — but the
> tablet and ring **stroke widths `8 · 9`** and their **`rx 8 · 3`** were copied **verbatim**. So at any shared
> rendered size the tablet's border was **22.9 %** of its own edge instead of **9.0 %**, and the gold vanished.
>
> ⚠️ **Nothing could see it**: the numbers were the board's own, the file "looked" like a faithful port, and a
> stroke has no numeric invariant except *relative to its own shape*. **Measured by rendering** all three at 512 px
> and scanning the tablet's border at its vertical centre: **old 61 px (22.9 %) · new 24 px (9.0 %) · board 24 px
> (9.0 %)** — the fix restores the board exactly.
>
> **The fix is structural, not numeric:** `MARK_SCALE = 53.012 / 170` and every size-derived value is expressed
> through it (`8 * MARK_SCALE`), so it cannot drift again.
>
> **Gates: 821** (from 817) · `tsc` **0** · 20/20. ⚠️ The gate compares **stroke ÷ its own shape's edge** against
> the **same ratio parsed out of `assets/app-mark.svg`** — a proportional invariant, not a magic number.
> ⚠️⚠️ **And the first version of that gate was WRONG:** it evaluated the `const` declarations, so a fault test
> that replaced `strokeWidth={TABLET_STROKE}` with a literal `8` left the constants pristine and the gate **green**
> while the app drew a slab. It now parses the **rendered elements**. Fault-tested red — `pair0 (8): 29.0 % of its
> edge vs board 9.0 %` (1 of 821).
>
> ✅ **CONFIRMED ON GLASS, 2026-11-08** (Expo Go + Metro over `adb reverse`, so the ACTUAL working tree): the
> sign-in wall's header now draws the gold tablet with a thin ink border, the cinnabar ring and a gold diamond —
> matching the launcher icon. ⚠️ **Before the fix the same screen was the black slab** whose render is in §12.53's
> commit; the two now agree because they share a ratio, not because someone eyed them.


### 12.53 · The icon and the splash: the boards were there, the APK shipped Expo's defaults (2026-11-08)

> ⚠️⚠️ **The owner spotted it on the installed APK: a generic icon.** `app.json` pointed at Expo's template assets and
> its `android.adaptiveIcon.backgroundColor` was **`#E6F4FE`** — Expo's starter blue. ⚠️ **Nothing failed**, which is
> exactly why it reached an APK: a default is not a decision, and no gate looked at an image.
>
> **The design was already in Penpot** (page *New-user tutorial · Core loop*): `ICON · app mark + tile` (the mark at
> 170 px plus **paper / cinnabar / ink** tile variants and 64/32/24 launcher-size labels) and `EN · 0 Splash` /
> `ZH · 0 Splash` (390×844). ⚠️ **The splash is a DARK screen — `#1b1613` ground**, a 190 px mark, the wordmark in
> cinnabar + paper, a loading bar — *not* the paper background one would assume.
>
> **What shipped:** the mark transcribed to `assets/app-mark.svg` **from the board's own SVG export** (every
> coordinate is Penpot's), a recoloured `app-mark-on-dark.svg` for the dark ground, and six generated assets —
> `icon.png` (**1024², RGB, no alpha** — Play rejects an alpha source), `android-icon-foreground.png` (transparent,
> content inside the **adaptive safe zone**), `android-icon-background.png`, `android-icon-monochrome.png` (flattened
> to white because Android tints the alpha), `splash-icon.png` and `favicon.png`. `expo-splash-screen` was **not
> installed at all** — which is why there was no splash — so it is now a dependency and a configured plugin at the
> board's `#1b1613` / 190 px.
>
> ⚠️⚠️ **AND THE FIRST RENDER EXPOSED A REAL FIDELITY BUG IN THE APP.** Building the icon from
> `header-art.tsx`'s `AppMark` produced a **black slab**: the tablet's `strokeWidth 8` is the BOARD's value in a
> **170**-unit space, but `AppMark` uses the same `8` in a **53**-unit viewBox — so the in-app mark's strokes are
> **~3.2× too thick**. ⚠️ The icon is built from the board, so the icon is right; ⚠️ **the in-app mark is still
> wrong and is a follow-up**, because fixing it changes every screen and needs its own visual pass.
>
> **Gates: 814** (from 807: +7) · `tsc` **0** · 20/20 suite steps. ⚠️ They read the **PNG headers** (no image
> library in CI) and the wiring: 1024² + colour type 2 for the icon, colour type 6 for the adaptive layers, and the
> two colour assertions that catch a revert — **paper, not `#E6F4FE`**, and **`#1b1613` at 190 px**. Fault-tested
> red: the adaptive colour reverted to Expo blue (1 of 814); the splash plugin deleted (1).
>
> ✅ **CONFIRMED ON GLASS, 2026-11-08** (Galaxy A-series, APK from build `7d6118d2`, installed 13:29:26): Android's own **App info** screen shows the gold tablet on the **cream `#F5F0E8`** adaptive ground — the corner brackets clip to nubs at 12/3/6/9 under the circular mask, the three small diamonds show at the top — and a cold start shows the **dark `#1b1613`** splash with the paper-coloured mark at 190 px. ⚠️ Read from the **device's** rendering, not from the source, because "the config names the file" was exactly what was true when it shipped Expo's default.


### 12.5 · SCRUM-59 — the AI-budget stop-rule, built (migration `0011`)

**The decision was option B** (§12.4): enforce the daily cap **and** a global daily AI-budget stop-rule, with no wallets. This is what it took — and what it found.

**What shipped** (its own branch and PR, as promised):

| Piece | What it does |
|---|---|
| `20261004096000_ai_budget_stop_rule.sql` | `app_config` (server-only: RLS on, **no policies** — the `rate_counters` posture) · `ai_spend_today()` · `ai_budget_micros()` · and a `request_cartoonize` that **queues instead of failing** |
| `cartoonize-orchestrator` | honours `budget_exhausted` → **HTTP 200 `{code: shrine_busy, queued: true}`** and never reaches fal |
| `supabase/tests/ai_budget.sql` | S1–S5b/S6–S7 against the real database, **fault-tested red** |
| `supabase/checks/exercise-budget.sh` | the live, self-cleaning proof — **spends nothing by default** |

**Three findings worth keeping:**

1. **The spec's floor is load-bearing.** doc 10 §4 asserts `global.ai_budget_today_usd >= 0.10` — *not* "spend < budget". Kept literally, that makes the budget a **hard ceiling**: at $0.09 a photo, "≥ $0.10 of headroom" means the last job can never overrun the day. The first cut used `spend >= budget` (a *soft* ceiling — overrun by up to one job) and the boundary test caught the difference **before merge**: **$0.099999 of headroom queues; exactly $0.10 proceeds.** The floor also **fails closed** — a missing knob reads as 0 and stops spending rather than allowing it.

2. **⚠️ A rotated service key looks EXACTLY like a stop-rule that did not fire.** The first live run reported no queue — because `/tmp/keys.env`'s `SECRET` had been rotated (401 `Invalid API key`), so the budget was never written… and the run happily went on to complete a **real Path C generation** (US$0.09, logged in [[project-costs]]). The script now **(a) proves the credential before it mutates anything** and **(b) restores the budget from an `EXIT` trap**, so a half-finished run cannot leave the app locked out. *Rule for any future config-mutating runbook: prove the credential FIRST, mutate second.* The fallback also matters — `SVC` (the legacy service_role JWT) still worked while `SECRET` did not, so the script tries both rather than trusting one name.

3. **The Storage API's bulk delete can answer 200 and delete nothing.** `DELETE /storage/v1/object/{bucket}` with `{"prefixes":[…]}` returned **200** and left the objects exactly where they were (re-listing proved it); deleting **by path** worked. Worth knowing before a future cleanup step trusts a status code.

**The numbers** (hosted project, 2026-10-04 — same image, same capture shape, 40 minutes apart):

| | a real Path C run (PR-3) | the stop-rule firing |
|---|---|---|
| HTTP | 200 | **200** — `code: shrine_busy` (a queue, not an error) |
| latency | **14,988 ms** | **510 ms** |
| `cost_micros` | 90,000 | **NULL** |
| `cartoonize_jobs.status` | `styled` | **`queued`** — the offering keeps its row, so it is not lost |

**And the posture held:** `authenticated_security_definer_function_executable` **unchanged at 7** — the two new readers are unreachable from the Data API (`anon` · `authenticated` · `service_role` all revoked) and `request_cartoonize` stays `service_role`-only, so the new money-path logic added **zero** lint exposure. `rls_enabled_no_policy` moved **4 → 5**: `app_config` joins `rate_counters` · `integrity_flags` · `grid_cells` · `cell_burns` as a **server-only table with RLS and deliberately no policies** — the number rising is the design working, not a regression. **PR-3's own suite was re-run unchanged → green**, which is the regression check that matters (the 10/day cap and the grant posture are still asserted against the amended function).

**Residue: zero.** The verified run left no rows (profiles · captures · jobs), no Storage objects and no `auth.users`; the SQL test's teardown removes its fixtures **and asserts the budget was restored to $5/day**, because the alternative is an outage.

### 12.52 · The user's own name: `profiles.chosen_name`, shipping behind a privacy line (2026-11-08)

> ✅ **SCRUM-214(A) option B, chosen by the owner.** *"b"* — after the option list this session: the Profile is a
> **user** profile, and it needs a name that is the person's own.
>
> **⚠️ THE COLUMN IS NOT `display_label`, AND THAT IS THE WHOLE DESIGN.** `display_label` is auto-generated by
> `pseudonym_for(user_id)` on sign-in and its own table comment says **"NEVER the ancestor name"** (doc 13 §4).
> ⚠️ Writing a chosen name there would put a real identity into a **privacy device built to avoid one** — so
> `chosen_name` is a new, **nullable**, **non-unique** column (duplicate account names are allowed; identity is
> `user_id`), bounded **1–24 after `btrim`**.
>
> **⚠️ NO RPC — and that is the design, not a shortcut.** `profiles` already carries `profiles_select_own` and
> `profiles_update_own`, both `user_id = auth.uid()`, so PostgREST reads and writes exactly the caller's row.
> ⚠️ A `SECURITY DEFINER` function to set a scalar on one's own row would add privilege where none is needed; the
> `.eq('user_id', uid)` is belt-and-braces on top of RLS.
>
> **Verified before writing it:** no RPC selects `p.*` from `profiles` (the two joins name their columns) → the
> column **cannot leak**; and `delete_my_data` does `delete from public.profiles where user_id = v_uid` → the
> column is **erased with the row**, so the new datum adds **no new erasure work**.
>
> **The screen.** The header is now the **user**: their name (or *"Add your name"*) and the signed-in address.
> ⚠️ The **clan name + role are GONE** — they duplicated the Clan page — and `myClans()` went with them, so the
> screen also lost a network call it no longer needed. A **"Your name"** row opens a `Modal` editor (⚠️ `Modal`,
> not an overlay, so Android BACK is handled), with a visible `n/24` counter and a failure that **keeps the editor
> open** rather than closing as if it had saved.
>
> **⚠️⚠️ THE ARCHITECTURE LESSON, AND IT COST A CRASH:** the first version put the rules and the Supabase calls in
> **one** file — and `check:lib` **died immediately**: `ERR_MODULE_NOT_FOUND: react-native-url-polyfill/auto`,
> because the gate runs under plain **Node** and the device half imports `supabase.ts`. ⚠️ So the pure/device split
> (`session-map.ts` beside `session.ts`) is **load-bearing, not ceremony** — the split is now `user-name.ts` (pure)
> beside `user-profile.ts` (device), and the gate enforces it by failing.
> ⚠️ And a second, sneakier one: the import was named **`setChosenName`**, which is ALSO the React state setter — so
> the call resolved to the setter and type-checked as *"Property 'ok' does not exist on type 'void'"*, two frames
> from the cause. Renamed `saveChosenName` at the import.
>
> **Migration `20261108120000_profile_chosen_name.sql` — PUSHED to hosted** (verified: `migration list` shows it in
> both columns, and it was the **only** pending one, so no drift rode along). Additive and nullable: every existing
> account simply has no name yet, which the screen renders as a call to action.
>
> **Gates: 807** (from 800: +7) · `tsc` **0** · 20/20 suite steps. Fault-tested **red**: the column made `unique`
> (1 of 807) · a client writing `display_label` (1) · the clan block returning to the Profile header (1).
> **US$0.00** — no AI call, no dependency, no email sent.


### 12.51 · Bilingual email templates, a 97 % smaller build upload (with the secrets checked), and SCRUM-214(A) decided (2026-11-08)

> **1 · ⚠️ ONE EMAIL, BOTH LANGUAGES.** The owner's ruling: *"supabase can't change it per recipient just include
> both in the email templates."* ⚠️ **GoTrue renders ONE template for every recipient — there is no per-user
> locale** — so a single-language email guesses and is wrong for half the audience. Both templates now carry an
> **English block, a divider, and a 中文 block**, with the **code appearing ONCE** and described twice (two code
> blocks would make a reader wonder which one is theirs). ⚠️ The 中文 uses a CJK-safe serif stack
> (`'Songti SC', 'Noto Serif CJK SC'`) — Latin fonts render 中文 as tofu.
> ⚠️ **This needs the Dashboard re-paste again** (doc 24 §B) or the next email is unchanged.
>
> **2 · `.easignore` — 178 MB → 5.5 MB, and the sweep found the trap that mattered.** ⚠️⚠️ **`.easignore`
> REPLACES `.gitignore` for EAS uploads** — so the moment it exists, every secret `.gitignore` was protecting is
> **uploadable**, and ⚠️ **nothing fails**: the build succeeds and the key has been posted to a build server.
> That is why the secrets come first in the file and why a gate now holds them there.
> ⚠️ **Measured both directions** with `rsync -a --exclude-from=.easignore ./ /tmp/x/` — a faithful simulator:
> **164 files / 5.5 MB**, with `app.json · package.json · package-lock.json · eas.json · tsconfig.json · src/ ·
> assets/ · modules/` **present**, and `.env` · `supabase/functions/.env` (the live `FAL_KEY`) · `supabase/.temp/`
> (pooler URL with credentials) · `node_modules` · `spike/` (73 MB) · `design-system/` (14 MB) ·
> `AppDesignConceptBoard/` · `android/` · `ios/` **absent**. ⚠️ The bulk was `spike/` + `design-system/`; the whole
> mobile payload is `src/` 1.7 MB + `assets/` 3.0 MB + `modules/` 44 KB.
> **Security sweep result: no live secret is committed** — `git ls-files` shows only `.env.example` files, and the
> ten tracked files matching key-shaped patterns are **role names in comments** or scripts that read keys from
> `supabase status` at **runtime** (`exercise-budget.sh`, `exercise-award-service.sh`).
>
> **3 · ⚠️ SCRUM-214(A) DECIDED — the FAMILY NAME field is DROPPED.** Owner: *"Profile should be a User Profile as
> we already have a Clan page where the Clan details are shown."* ⚠️ A **family** name is a **clan** concept, and
> the clan's name is set and shown on the **Clan page**, so the account screen must not ask for one. ⚠️ **And the
> "natural column" recorded earlier was WRONG:** `profiles.display_label` is the **league pseudonym**,
> auto-generated by `pseudonym_for(user_id)`, and the schema's own comment says *"NEVER the ancestor name"*
> (doc 13 §4) — writing a family name there would have broken the privacy record. The board deviation is now a
> **decision**, not an omission, and `check:lib` asserts the field cannot reappear silently.
> ⏳ **Consequence to decide, flagged not guessed:** a true *user* profile needs a **user-chosen name**, and the
> schema has none (only the auto pseudonym). ⚠️ So Profile's header still shows the clan name + role — the only
> identity strings that exist — which now **duplicates the Clan page**. Options in `follow-up-items.md`.
>
> **Gates: 800** (from 792: +8) · `tsc` **0** · all 20 suite steps green. Fault-tested **red**: `.easignore` losing
> its `.env` rule (**1 of 800**), a template stripped of all CJK (**1 of 800**), and controls proving the
> un-ignore detector fires on `!.env` and that an English-only body **fails** the bilingual check.
> **US$0.00** — no AI call, no dependency, no email sent, **no new APK needed** (templates are not in the bundle;
> `.easignore` is build-side; the account change is a docblock).


### 12.51 · SCRUM-298 P3 findings batch (`t_5f1a32f0`): a comment-proof §38, a disabled sign-out row, and `logentry`/`fingerprint` verified scrubbed (2026-12-30)

> ✅ **One roll-up card, one branch, one PR — 4 non-blocking P3 findings from the SCRUM-298 review gates.**
>
> **1 · `SettingRow` gains `disabled` (finding `t_12aa2ed4`, uiux-reviewer).** `src/app/settings.tsx`: `SettingRow` takes an optional `disabled?: boolean`; `inert = onPress === undefined || disabled` routes a disabled row to the existing inert `View` — `accessibilityState={{ disabled: true }}`, no chevron, no press feedback — and `settings-signout` passes `disabled={signingOut}`. Copy/i18n unchanged. §38 asserts both the inert rendering and the `disabled={signingOut}` prop.
> **2 · §38 call-site assertions were comment-satisfiable (finding `t_53bbce0b`, security-engineer).** `telemetryChecks()` sliced RAW `settings.tsx` / `account.ts`, so `// resetTelemetryConsent() placeholder` satisfied the three identity-transition gates while the real call was deleted. Both sources now pass through `stripComments()` before slicing, and three new `callAfterGuard()` checks pin the call AFTER the `if (!result.ok)` / `if (error || !data?.user?.id)` guard with a `return` in between. Reproducing the security-engineer's fault (delete the real call, leave the comment) is now **RED** (2 of 1220).
> **3 · `logentry` / `fingerprint` (finding `t_3184b29a`, security-engineer) — ALREADY FIXED on `main`** (`2cc7c0d`, `telemetry-scrub.ts:106-107`). Probe on the real module (`node --experimental-strip-types`): `logentry.message`/`formatted`/`params` and `fingerprint[]` come out as `[redacted-id]` / `[redacted-name]` / `[redacted-email]`. The §38 negative fixture now also carries `logentry.params`, so the params path is asserted (fault: `logentry` not scrubbed → RED, 1 of 1220).
> **4 · Settings analytics row fit + negatives (finding `t_dcc5c14f`, uiux-reviewer).** `main@114a1e7` (#180 plain-language batch) already ships the shorter copy: EN `Share usage analytics` / `No photos, names or location`, ZH `分享使用数据` / `绝不含照片、姓名或位置` — the PR #178 copy it measured is no longer on `main`. Measured with PIL/FreeType (Roboto-Bold 15 / Roboto-Regular 11.5, Noto Sans CJK SC face @ 11.5) against the 228 px 360 dp text budget: EN label **148.1**, EN sub **150.1**, ZH label **90.0**, ZH sub **126.5** px → headroom **79.9 / 77.9 / 138.0 / 101.5** px (and the ZH sub still fits at font scale 1.15: 145.5 px). ⏳ **On-glass confirmation remains outstanding** — no Android phone attached (`adb devices` empty) and the local AVD is prohibited; the row is `numberOfLines={1}` and the numbers leave ≥ 77 px, so the `经 Sentry 发送 · 绝不含照片、姓名` fallback is not needed. The pre-existing 32 px switch hit area / font-scale truncation is raised to the PM as a **separate design-system card** (not in this PR).
>
> **Fault-tested red → green** (`node src/lib/checks/run.ts`, 1220 checks): drop `disabled={signingOut}` → 1 red · drop `|| disabled` from `inert` → 1 red · replace the prop with a JSX comment → 1 red (comment cannot satisfy) · delete `resetTelemetryConsent()` in `runSignOut` + `// resetTelemetryConsent() placeholder` → 2 red · move the call into the `!result.ok` branch → 1 red (placement) · stop scrubbing `logentry` → 1 red.
>
> **US$0.00** — no AI call, no dependency, no build.

### 12.50 · Two defects in the *sign-in* road: a 429 read as "broken", and every returning user sent back to the clan fork (2026-11-08)

> ✅ **Found by the owner on the installed APK, minutes after the first build landed — and both are in the road the gates could not reach.**
>
> **1 · "when i used the 'resend the code' then 'wrong email? edit' it prevents me from logging in with the same email again."**
> ⚠️ **It was not the app refusing — it was a temporary refusal wearing the wrong words.** `signInWithOtp` answers **429** when the address was mailed moments ago; `reasonFromAuthError` maps that to `rate_limited`, and `issueKeyFor` then fell through to **`account.genericIssue`**. So "wait a minute" rendered as "something went wrong", which reads as *this email does not work*. ⚠️ **And the "Resend a new code" button stayed live**, inviting the same refusal again — the app was telling the user to retry the one action that could not succeed.
> **Fix:** `rate_limited` → **`account.tooMany`** (*"A code was just sent to this address — give it a minute, then ask again."*), ⚠️ **mapped on the EMAIL step only** — on the code step a 429 comes from a different limiter and claiming "we just mailed you" there would be a lie — and a 429 now **re-arms the 42 s countdown**, so the affordance matches the state.
> ⚠️ **The other half of this one is not code:** the hosted **email rate limit** is still at its default (doc 24 §4 step D, *"raise the email rate limit"*). The app now says *wait* instead of *broken*, but the limit itself is a Dashboard setting.
>
> **2 · "After i re-login, it asked me to create or join a clan again, so i created the same clan, then the tablet i create was still there."**
> ⚠️⚠️ **The data was PERFECT and the workflow was wrong — and the workflow is the dangerous one**, because being asked to create a clan you already have makes a user create one they did not want. ⚠️ **The unwanted clan is not itself the fault: duplicate clans and duplicate NAMES are both allowed by design** (doc 15 §2.1 · §5.2, PM 2026-11-08 — clans are keyed by **UUID**, names display plain, and one person may belong to several). **The fault is the PROMPT.** Cause: `confirm()` ended with `router.replace(AFTER_ACCOUNT_ROUTE)` — the **first-run** handoff — **for everyone**; the user's clan was never looked at.
> **Fix:** a pure `routeAfterAccount(hasClan)`; `confirm()` reads `myClans()` and sends a user **with a clan to `/`**, a **clan-less** user to the fork, and an **unchecked** one (`null` — the read failed) to the fork, which preserves the documented first-run chain `demo → account → clan fork`. ⚠️ `busy` stays true across the check so a second confirm cannot fire on the new session.
> ✅ **And the same report is the proof this project has never had:** *"the tablet i create was still there"* — **the sign-back-in returns the account's data.** That was the one claim §12.49 and §S79b both left open, and it is now answered from the owner's own account.
>
> **Gates: 788** (from 781: +7) · `tsc` **0** · all 20 suite steps green. Each new check **fault-tested red**: `routeAfterAccount` always returning the fork (2 of 788), the 429 mapping deleted (1), `confirm()` routing blind again (1). ⚠️ **Both bugs were invisible to every gate that existed** — nothing asserts which route a *returning* user takes, and nothing asserts what a 429 says; that is why they are now asserted.
>
> ✅ **CONFIRMED ON GLASS, same day — the owner's words: *"yes it lands back at the shrine great moving on"*.** ⚠️ That is the **sign-back-in end to end**: signed out at the wall → email code → **the shrine**, on the installed APK (`ed196c6c…`, commit `7d64b4e`). ⚠️ The **429 half is gate-proven only** — reproducing it live would spend the owner's email quota to watch a message, and the hosted limit is still the thing to raise (doc 24 §4 step D).
>
> ⏳ **Open, for the owner:** ⚠️ **check whether creating "the same clan" left a SECOND clan** on the account (the fix prevents the prompt, not a duplicate already created), and whether duplicate clan **names** are even permitted. **US$0.00** — no AI call.


### 12.49 · ADR-004 amendment 2: anonymous is a first-install identity, and a sign-out is a wall (2026-11-08)

> ✅ **Built and verified on glass the same day, an hour after §12.48 was closed.** The owner's ruling:
>
> > *"Anonymous shrine is only for the MVP demo. Now that we are building the actual app, the Demo should only be on first install of the App and signing out does not return us to anon status but require a sign in every time."*
>
> ⚠️ **§12.48 had made the sign-out *work* — and it worked by minting a NEW anonymous identity**, which is the MVP's model. So the row was right and the **identity model behind it was stale**. ⚠️ Every gate was green because the code did exactly what it was written to do; this is the class of defect a test suite cannot catch, because the spec changed.
>
> **What changed.** `signOutAccount()` no longer re-mints. A **sign-in wall** (`useIdentityGate()` in `_layout.tsx`) routes a session-less device past onboarding to `/account`, keyed on **`sign_in_required` alone** — ⚠️ not on any failure, or a wifi blip would read as "you have been logged out". `planBootstrap()` (pure) decides reuse / mint / require-sign-in / skip, applied in **one** place (`session.ts`) so none of the four callers can mint quietly. The sign-out now lands on `/account`; the copy says *"You will need to sign in again"*; ADR-004 gained **Amendment 2**.
>
> ⚠️⚠️ **THE FINDING THAT MATTERS — THE DEVICE FALSIFIED THE DESIGN, AND THE GATES COULD NOT.** The first implementation keyed "may this device have an anonymous session?" on **`needsTutorial()`** (the demo flag), reasoning that a device owed its demo had never onboarded. ⚠️ **On glass, signing out and restarting came back to an anonymous SHRINE**, with **775** checks green. Cause: that flag is written by **exactly one screen** — the demo branch of `reward.tsx` — so a user whose first burn was a **REAL** one never gets it and reads *"demo owed"* forever. ⚠️ The fix is `onboarded.ts`, a dedicated record written where the fact becomes true (**an account linked** or **a signed out of**), and cleared **only** by the delete. ⚠️ Lesson: an existing flag that *looks* like it means "first install" is not evidence that it does — the demo flag answered a different question.
>
> **On glass, measured** (`HN…5386`, hosted, Expo Go + `adb reverse`):
>
> | step | measured |
> |---|---|
> | sign out (anonymous device) | left Settings → **`/account`**, not the shrine |
> | the wall | **"Sign in or register new account"** / *"Sign in to return to your shrine."* / **Send code** disabled until a valid email |
> | ⚠️ **restart while signed out** | **came back to the WALL** — no anonymous session minted. This is the decisive test, and it is the one that failed before `onboarded.ts` |
> | the shrine | unreachable; the gate returns a signed-out device to `/account` from any other route |
>
> ⚠️⚠️ **AND THE WALL HAD A SECOND DEFECT, FOUND THE SAME MINUTE:** it opened on **"Create your account"**, whose road is the in-place **UPGRADE** (`updateUser`) and therefore needs *an anonymous session to upgrade* — which a signed-out device does not have. The tap would have failed with the provider's *"not authenticated"*. ⚠️ So the **road is now chosen by the session** (`isAnonymousSession()`), the screen opens on **sign in**, the "New here? Create an account" cross-link is **not offered** where it cannot complete, and `sendAccountCode` refuses the upgrade road **by name** (`no_anonymous_session`) so `meansSignInInstead` can turn it rather than print it.
>
> **Gates: 778** green, `tsc` **0** errors, all 20 suite steps green. The new checks were **fault-tested red**: `planBootstrap` minting while onboarded (2 of 778); `signOutAccount` forgetting `markOnboarded` (1); the delete clearing the record **after** re-minting (2). ⚠️ **And one gate was found to be defeated by its own comment** — `indexOf('resetIdentity')` matched the words in an explanatory comment above the call, so the order check passed for the wrong reason; it now compares the **`await` calls**. ⚠️ A gate a comment can satisfy is not a gate.
>
> ⏳ **Open:** the **sign-back-in** (email + code → the account's clan/ancestors return) is still unobserved. ⚠️ A signed-out user who wants a **different** account has no in-app path (recorded in the amendment as a follow-up, not a defect). ⚠️ And consider hiding **Sign out** while the session is anonymous — it abandons a throwaway identity for a wall the user cannot pass without an account.


### 12.48 · SCRUM-215's sign out: the row was drawn, reachable and dead — and a bare `signOut()` would have been worse than the dead row (2026-11-08)

> ⚠️⚠️ **SUPERSEDED IN PART, LATER THE SAME DAY — READ [[#12.49 · ADR-004 amendment 2: anonymous is a first-install identity, and a sign-out is a wall (2026-11-08)|§12.49]] FIRST.** The
> **two-step** sign-out described below (*sign out → re-mint an anonymous identity*) was **reversed by the owner**
> hours after it was verified: the anonymous shrine is an **MVP demo** thing, so a sign-out must leave the device
> **signed out** behind a **sign-in wall**. ⚠️ What still stands here: the row wiring, the confirm card, the copy
> principle, the gates' fault-testing, the `scope: 'global'` read from the installed types, and both
> false-negative traps. What does **not**: "re-mints an anonymous identity" and "lands on `/`".

> ✅ **Built 2026-11-08.** `settings-signout` had rendered **disabled with `settings.notBuilt`** since SCRUM-151, which left the account flow **one-way on glass**: a device could take on an email account and never leave it, so the **email-link path could not be retested** without wiping the install — the reason it was asked for. ⚠️ **The fix is not "call `signOut()`".** ADR-004 gives every install an anonymous session and `ensureAnonymousSession()` signs in **only when there is none** — so a bare sign-out leaves the device **session-less while the shrine still renders**, and every authenticated read answers **`42501`** (the same defect `account-api.ts` records for the delete path, one step further on). `signOutAccount()` is therefore **two steps — sign out, then re-mint an anonymous identity** — and `check:lib` asserts the pairing on the **function slice**, not the file: `resetIdentity()` pairs the same two calls, so a file-wide `includes` would have passed on someone else's code and proved nothing.
>
> ⚠️ **It erases NOTHING, and that is the whole difference from the delete.** `resetIdentity()` is delete-then-fresh-identity — *"back to first run"* — and the **only** caller of `clearFirstRun()`. A sign-out leaves the account's tributes, ancestors and streak **on the server** (the email is what brings them back), so the handler must call neither `deleteMyData` nor `clearFirstRun`: replaying the tutorial would describe an erasure that did not happen. Both absences are asserted **with a positive control** proving the same slicer *does* find `clearFirstRun` in `runDelete`.
>
> **`scope: 'global'` is explicit, and it was read from the installed types, not memory:** `signOut(options?: SignOut)` defaults to **global**, and `SIGN_OUT_SCOPES = readonly ['global','local','others']`. Global revokes the refresh tokens — ADR-007's posture. ⚠️ **If a multi-device story lands, revisit it:** `'local'` signs out only this device, whereas global would sign the user out of their **other** one too.
>
> **Gate status.** `check:lib` **761** green, and the new gates were each **fault-tested red** rather than assumed: dropping `ensureAnonymousSession()` from the function failed the RE-MINTS check **1 of 761**, and a `clearFirstRun` placed in the sign-out handler failed the ERASES-NOTHING check **1 of 761**. ⚠️ `tsc` reports **3** errors — `expo-image-manipulator` and `expo-blob` are absent from the local `node_modules`, in files this session never touched; the other **20** `npm run check` steps are green. ⚠️ **A fresh worktree has no `node_modules` at all** (the documented trap), borrowed here with `cp -al` from the main checkout. **US$0.00** — no fal.ai call, no dependency installed.
>
> ### ✅ ON GLASS — measured 2026-11-08, `HN…5386`, Expo Go + Metro over `adb reverse` against **HOSTED**
>
> `Android Bundled 5524 ms (2141 modules)` from the worktree. Then, via **Profile → Settings** (the header gear is covered by **Expo Go's own dev FAB**, which opened its dev menu — see below):
>
> | step | measured |
> |---|---|
> | the row | `settings-signout` **`enabled=true` `clickable=true`**, sub *"This device goes back to anonymous"*, chevron drawn — it was `enabled=false` / *"Not built yet"* on the cached bundle |
> | the confirm | `confirm-card` + `confirm-card-primary` + `confirm-card-cancel`; title **"Sign out?"**, the body verbatim, buttons **Sign out** / **Cancel** |
> | **Cancel** | card dismissed, **still on Settings**, identity unchanged — the negative test |
> | **Confirm** | left Settings → shrine, and **the device is a NEW anonymous identity**: the *Gwee / Clan Head* pill **gone**, altar **"Your altar is empty — tap ＋ to add a tablet."** (was *"One ancestor enshrined"*), tribute **0**, streak **0-day**, and the CTA changed from *Begin an offering* to **Clan** — the clan-less first-run fork |
> | ⚠️ **no `42501`** | Profile then rendered its three rows and its tribute card with **no error copy**, so the re-minted anonymous session really authenticates. That is the whole reason sign-out is two steps, and it is now measured rather than argued |
>
> ⚠️⚠️ **TWO TRAPS THIS RUN CAUGHT, both of which would have produced a FALSE NEGATIVE.**
>
> 1. **Expo Go resumed a CACHED bundle.** The first launch after `adb shell am start … exp://127.0.0.1:8081` showed the **old** code — `settings-signout` `enabled=false`, *"Not built yet"* — while Metro logged **no bundle request at all**. It reads exactly like "the change did not work". ⚠️ **`adb shell am force-stop host.exp.exponent` before relaunching**, and confirm `Android Bundled …` in the Metro log before believing any on-glass result.
> 2. **The borrowed `node_modules` was INCOMPLETE** — `expo-blob` and `expo-image-manipulator` are declared in `package.json` but absent from the main checkout's install, so Metro answered **`Unable to resolve "expo-blob" from "src/lib/blob-polyfill.ts"`** and *every* bundle failed. (This is also the source of the 3 `tsc` errors above — same two packages.) ⚠️ **Reinstalling them takes `--no-save` and an EXACT version:** `npm install expo-image-manipulator@~57.0.21` resolves to **57.0.22** and **rewrites `package-lock.json`**, which is unrelated churn; `npm install --no-save --no-audit expo-image-manipulator@57.0.21 expo-blob@57.0.2` leaves the lock byte-identical and the installed versions equal to it (verified).
>
> ⏳ **Still open, and the open half is the interesting one:** the **sign-back-in**. The account's tributes/ancestors/clan are on the server, but that is **asserted by the copy, not yet observed** — signing in with the email and watching the altar refill is what closes it, and it needs the email (SCRUM-222 / doc 24).



### 12.38 · The device run: the whole capture path ran on glass, and it found a third upload defect (2026-10-17)

> ✅ **MERGED 2026-10-17 — PRs #55 · #56 · #57** (`main` = `b8ecaa1`); **`SCRUM-124` and `SCRUM-125` both closed `Done`**. ⚠️ **Verified on glass, not on the emulator**: the slice's whole ritual — `capture → cartoonize → burn → award → persist` — completed on the real sensor (**874,762 B** raw → **~100 KB** · hosted `status=styled` · `cost_micros=90000` · `latency_ms=13065` · a **44,680 B** webp · swipe **`Graze` ±41.45 px** · **Balance 400**), and the anti-hang is **measured** (20 orchestrator probes ~3.08 s apart, then nothing — matching `MAX_PROBES` exactly). ⚠️ **Two environment traps from this run are now a rule in `AGENTS.md`**: **a worktree has NO gitignored files** (a 19-byte stub `.env` is worse than an absence — verify by size), and **the LOCAL stack cannot finish Path C** (`createSignedUrl` → the Docker-internal `http://kong:8000`, unreachable by fal.ai). ⚠️ **Left open: `SCRUM-126`** (a stale `running` job — a money decision) **and `SCRUM-127`** (the copy half of SCRUM-124's AC 3). Full record: [[completed-work-archive]] §7.

**Device:** Xiaomi `25128PC17G` (`arctic`) · **Android 16 / API 36** · arm64-v8a · **3.6 GB RAM** · **720×1600** — floor-class, which is the target this project names (doc 14 §1). ⚠️ Not the Tier-F handset (`SCRUM-109` is still undelivered); this is the PM's own phone.
**Environment:** the **local Supabase stack** (`127.0.0.1:54321`, migrations applied from the files) + **Expo Go 57.0.9**, port-reversed over USB. ⚠️ **No dev build was needed** — `expo-blob` ships *inside* Expo Go for SDK 57, which is why this run could happen the moment the PM said the phone was connected (the standing advice to build a dev client is for a *standalone* build, not for this).

**✅ PROVEN ON GLASS**

- **The upload path works end-to-end, with a real sensor photo.** `captures` row → **`storage.objects` row**, `image/jpeg`, **101,873 bytes** (and 102,315 on the first attempt) against the bucket's **307,200-byte** limit. ⚠️ **The raw photo off this sensor is 874,762 B** — so the resize is doing exactly what SCRUM-124's AC 1 asked, and it was previously a `413`. **This is SCRUM-124's original defect, verified fixed on the hardware that exposed it.**
- **`expo-blob` loads and is not the slow path.** No `requireNativeModule('ExpoBlob')` failure, and **no *"copies the response into the native blob store…"* warning** — so `Response.blob()` took the fast branch (§12.37 ①). It is on this path twice (the `.blob()` read and the `FormData` part `storage-js` builds).
- **The anti-hang works — and it is now QUANTITATIVE, not just "it didn't stick".** The screen never stuck: it resolved to the retry affordance. Before §12.37 ② this state was an unbounded spinner. ⚠️ **Measured directly, by forcing a `cartoonize_jobs` row to `status = 'running'` (the exact state that caused the hang) and watching the Edge runtime's own log:** **20 consecutive requests, ~3.08 s apart** (`11:45:26.1` → `11:46:24.8`), then **nothing**. That is `MAX_PROBES = 20` at `PROBE_DELAY_MS = 3000` — a ~61 s window that **stops at the bound** rather than running on. ⚠️ **The count matching the constant exactly is the part that proves it: 20 probes, no 21st** — a loop that merely "didn't hang" could still have been unbounded. (The probe is free: the orchestrator answers `already_requested` from the job row without reaching the provider.)
- **The whole pipeline reached the orchestrator.** The Edge runtime logged *`serving the request with supabase/functions/cartoonize-orchestrator`* and a **`cartoonize_jobs` row was created** — i.e. `registerCapture` → upload → `requestCartoonize` all executed.

**⭐ FOUND ON GLASS — and it is the reason the retry could never succeed.** Every previous device attempt had died in a way that masked this: the offering was marked `spent` and the **retry button could not retry**, because the upload sent **`upsert: true`**. An upsert is `INSERT … ON CONFLICT DO UPDATE`, which needs **UPDATE** permission on `storage.objects` — and the `captures` bucket has **only INSERT and SELECT** policies. So the *second* upload of the same path answered:

```
{"statusCode":"403","error":"Unauthorized","code":"AccessDenied",
 "message":"new row violates row-level security policy"}
```

The measured matrix (one real call each, against the local stack — these are the bodies, not guesses):

| case | result |
|---|---|
| object **absent**, upsert omitted | **200** `{"Key":"captures/…","Id":"…"}` |
| object **exists**, upsert omitted | `{"statusCode":"409","code":"KeyAlreadyExists","message":"The resource already exists"}` |
| object **exists**, `x-upsert: true` | `{"statusCode":"403","code":"AccessDenied", …RLS…}` |

**The fix is to send NO upsert and treat the 409 as the SUCCESS it is** — the object is present with the same bytes, which is precisely what a retry wants. ⚠️ It deliberately does **not** widen storage permissions to make `upsert` legal: a client that can rewrite its own raw capture is a much larger change than an upload that declines to rewrite identical bytes. This is **the same idempotency lesson as `registerCapture`'s `23505`, on the other half of the step** (§12.37 ②) — and the two had to be fixed **together** for a retry to work at all.

⚠️ **AND FIXING IT EXPOSED A DEAD CHECK IN MY OWN §12.37 CODE.** The measured too-large refusal is **HTTP 400 with `statusCode: "413"`**, *not* an HTTP 413 — so `uploadFailureVerdict`'s `status === 413` arm was near-dead, and the reason the classifier still worked was the **message patterns** catching it. `statusCode === '413'` is now checked too, asserted as the measured shape.

**⚠️ ENVIRONMENTAL, NOT A DEFECT (stated so it is not mis-read as one):** `FAL_KEY` is unset locally, so the orchestrator failed *after* creating its job row with *"FAL_KEY is not set"*. That is the function behaving correctly (it never reached the provider, so nothing was spent), and the client classified the 502 as **retriable** — the player gets *Check again*, not *Offer a new photo*. ✅ **The alternates were exhausted first and at US$0.00** (absence from the Git worktrees, `.env.example`'s real URL with an empty key, and a key/URL search) — and bringing the pipeline up was verified against the **local** stack rather than the hosted project.

**⑤ ALSO FOUND ON GLASS — the copy still conflates the two causes, even after ④ separated them.** The screen renders three lines that contradict each other:

> **The offering is being prepared…** · This offering cannot be prepared. · **[ Check again ]**

Because `ritual_preparing` is a **permanent title**, and the `offline` branch shares the **`spent` body string**: both render `ritual.cannotPrepare`, and only the *button* differs (`common.retry` vs `common.recapture`). ⚠️ **So the branching now distinguishes the two causes but the copy does not** — and the offering in that very screenshot was perfectly **recoverable** (the only fault was an unset `FAL_KEY`). ⚠️ Filed as **`SCRUM-127`** rather than fixed: the fix is a new key in **both locales**, and the i18n table holds **signed-off product copy**, so inventing bilingual player-facing copy is a PM/brand call — the same reason SCRUM-97's strings went out for review. It also raises whether the *title* should be phase-aware.

**⑥ THEN THE SAME RUN WAS REPEATED AGAINST THE HOSTED PROJECT, AND IT COMPLETED EVERY STAGE.** ⚠️ **The local stack structurally CANNOT finish Path C**, and that is a finding in its own right: `createSignedUrl` returns the orchestrator's own base URL, which inside `supabase start` is **`http://kong:8000/...`** — a Docker-internal hostname that **the public internet cannot resolve**. fal.ai therefore answered `422 file_download_error` and the job failed **with `cost_micros` NULL — nothing was charged**. ⚠️ **This trap is documented NOWHERE in the repo** (the only signpost is `doc 19:164`'s passing mention of `EXPO_PUBLIC_API_BASE_URL`), and it means **a Path C device run must target the hosted project** — the local stack is for schema, RLS and storage work, not generation. With the app switched to the hosted URL (`https://yercgevebxvtzkgctfai.supabase.co`, the PM's own `.env`) and the phone on the same wifi, the ritual ran **end to end**:

| stage | evidence |
|---|---|
| capture → resize → upload | the object landed under 300 KB from an **874,762-byte** raw photo |
| orchestrator | **`cartoonize_jobs` `728e1904…` → `status = styled`** |
| generation | **`cost_micros = 90000`** (exactly the documented **US$0.09**) · **`latency_ms = 13065`** (the documented p50 ≈13 s) · `retries = 0` |
| the sprite | **`styled/…/a12eb2a5….webp` — 44,680 bytes, `image/webp`**, under the 150 KB budget |
| the burn | the graded swipe recorded **`Graze` · ±41.45 px** |
| the award | the reward screen read **Graze · 400 · tribute · Balance 400** — `award-service` persisted it server-side (ADR-005) |

✅ **That is the slice's own definition — `capture → cartoonize → burn → award → persist` — completed on a real sensor**, and it is the first time the whole path has run with **all four upload defects fixed**. ⚠️ **The one earlier failure in the same hosted history** (`4ce8e87b`, `09:56`) is a `422 image_load_error` — *"ensure the image file is not corrupted"* — i.e. the **14-byte 404 body** `native-path.ts` documents being uploaded as the offering. That is the defect **SCRUM-124 already fixed**, and the 10:09 and 11:59 rows succeeding are the proof.

⚠️ **CORRECTED SPEND: this run cost ≈US$0.09 / ≈S$0.12 — ONE real generation.** The earlier drafts of this section said *"US$0.00 — no AI call"*, which was true of the **local** run and became false the moment the hosted run succeeded. Logged in `project-costs.md`.

✅ `tsc` 0 · `npm run check` exit 0 · `check:wire` **76 → 85**, §8 fault-tested **both ways** (`uploadAlreadyPresent` pinned false → 4 RED; pinned true → 3 RED) · **CI 3/3 green on PR #56**.

### 12.37 · SCRUM-124's client half: the upload's Blob was the slow path, and `/preparing` could hang forever (2026-10-17)

⚠️ **Neither finding is SCRUM-124's 413.** That root cause — the real photo exceeds the `captures` bucket's 300 KB, so Storage answers `413 EntityTooLarge` — was **fixed and merged the same day** (`expo-image-manipulator` + `src/lib/capture-size.ts` + `src/lib/native-path.ts`, PR #54). These are the two defects that were standing *next to* it, found while chasing the session's own dev-warning.

**① `Response.blob()` was using React Native's Blob — by design — and that IS the base64 path.** In SDK 57 `expo/fetch` is also installed as the GLOBAL `fetch` (`expo/src/winter/runtime.native.ts`; nothing here sets `EXPO_PUBLIC_USE_RN_FETCH`), and its `FetchResponse.blob()` branches on `isReactNativeBlobGlobal()`, which is literally `globalThis.Blob === require('react-native/Libraries/Blob/Blob').default`. When it is, it calls `createReactNativeBlobAsync` — the native `BlobManager` plus a base64 round-trip — and `console.warn`s exactly that: *"…copies the response into the native blob store and reads it back through base64 encoding. This may be slow for large responses. Add the `expo-blob` package…"*. ⚠️ **Installing `expo-blob` alone changes NOTHING**: Expo's own `createBlob.ts` carries `TODO(kudo,20260706): remove this when we install expo-blob as globalThis.Blob`, and `runtime.native.ts` installs no global Blob. The swap has to be ours — `src/lib/blob-polyfill.ts`, imported FIRST by `_layout.tsx`. It also removes the SECOND copy of the bytes: `@supabase/storage-js` wraps a Blob in a `FormData` (`if (typeof Blob !== 'undefined' && fileBody instanceof Blob) { body = new FormData(); … body.append('', fileBody) }`), and `expo/fetch`'s `convertFormData` reads that part through `blobToArrayBufferAsync`, which prefers `blob.arrayBuffer()` — **native for expo-blob, `FileReader` → `BlobManager` → base64 for React Native's**. ⚠️ **The path on `main` is `boundedJpegBlob`'s `(await fetch(uri)).blob()`, so this is live on every real photo.**
⚠️ **Version trap, measured:** `expo-blob` is **absent from SDK 57's `bundledNativeModules.json`**, so a bare `npx expo install expo-blob` resolves `latest` = **58.0.3** — an SDK **58** native module (`expo.modules.blob`) — into an SDK 57 app. Correct release for SDK 57 is **57.0.2**, pinned `~57.0.2`. ⚠️ **`expo-doctor` does NOT flag it at either version** (checked both ways) — so the pin is doing work no gate can see.

**② `/preparing` could spin FOREVER — a true hang, not a slow one.** `preparing.tsx` handled `STYLED` / `BUDGET_PARKED` / `GENERATION_FAILED` and **nothing else**, so a `CART_DRAFT` answer — a job that already exists and is still `running`/`processing` (`already_requested`) — left `phase` at `{ kind: 'working' }`: no poll, no timeout, no error, and no way out but killing the app. ⚠️ **`ritual-map.ts` has always said *"the offering waits; the UI polls"* and `check:lib` asserts *"a processing job is a DRAFT the UI waits on"* — neither was true: nothing polled.** Reachable whenever a run dies without writing a terminal status (an Edge Function killed mid-pipeline leaves the row `running`, and `request_cartoonize` then answers `already_requested` for ever). Fixed with a PURE `probeVerdict(outcome, probesMade)` in `ritual-map.ts`: **every** outcome resolves, and `'again'` is only returned while a bound (`MAX_PROBES = 20`, ≈60s at the screen's 3s interval) remains — so the loop terminates whatever the server says. ⚠️ **`check:wire` §6 pins it (11 new checks, 52 → 63), fault-tested: forcing the CART_DRAFT arm to return `'again'` turns 4 RED.**

**③ A retry could not actually retry.** `registerCapture` treated a duplicate-key insert as a failure, so a retry after a transient error re-ran the very insert that had just been refused — fail, retry, fail. ⚠️ A `23505` can only mean *this same offering was already registered by an earlier attempt*, which is the state the caller wanted. ⚠️ **`upsert: true` is NOT the fix** — `captures` deliberately has no client UPDATE policy, so `INSERT … ON CONFLICT DO UPDATE` is refused by RLS; tolerating the unique violation is the only idempotent form available.

**④ An upload failure destroyed a good offering — AC 3, now fixed.** `preparing.tsx` had ONE branch for every upload failure, so a momentary **network blip during the upload** set `spent` — the branch whose own comment reads *"the capture is spent, offering a retry would be a lie"* — and showed *"This offering cannot be prepared · Offer a new photo"*. The player was told to photograph the object again, and the photo they had was perfectly fine. ⚠️ **That is the same defect SCRUM-124 found from the other end:** the screen cannot tell *"these bytes can never be accepted"* (a 413 — a new capture really is the only way on) from *"the network blinked"* (nothing is wrong; re-running is free). Fixed by the PURE **`uploadFailureVerdict`**, and `uploadCapture` now returns a **discriminated `UploadResult`** (`ok` · `unusable` · `transient`) instead of throwing. The screen branches on it, and the wiring is **compile-time enforced** by a `never` guard — so a new outcome, or a deleted branch, fails `tsc` (fault-tested: replacing the `unusable` branch yields *`TS2322: … not assignable to type 'never'`*). ⚠️ **The default is `retry` on purpose:** an unclassifiable failure must never destroy an offering, because waiting costs nothing while a discarded capture is unrecoverable. ⚠️ The message patterns are asserted alongside the codes because **the 413 we actually saw arrived with the code absent** — keying only on `EntityTooLarge` would have classified the one real failure as retryable.

⚠️ **What this does NOT fix, and it is the load-bearing one:** `main` bounds the photo to the 300 KB policy edge, so the 413 is addressed — but **a stale `running` job still cannot be advanced from the client.** ② makes that failure honest and escapable (a retry button instead of a spinner), it does not make it *succeed*; the state needs a server-side recovery (a stale-run sweep, or the orchestrator failing its own row on exit). ⚠️ **That is a MONEY decision, not an engineering one** — auto-requeuing spends ≈US$0.09 again, per capture, and marking the row `failed` could discard a sprite that was actually paid for (a crash between the styled upload and the status write) — so it is filed as a PM decision rather than taken here. *(→ **`SCRUM-126`** — 🎯 Decide, with A/B/C/D and their spend consequences spelled out.)*

✅ `tsc` 0 errors · `npm run check` **exit 0** (19 suites, `check:wire` **63 → 76**) · `expo-doctor` **21/21** · **US$0.00** — no AI call, no deploy.

### 12.36 · The PM's four rulings, and why three of them were "no change" (2026-10-10)

The PM closed the outstanding decision queue in one batch: *"for 104 i can accept it for now, will decide again on actual device, 105 is also fine, 94 is also fine … i checked the price 103.3 is good."* Six tickets closed on it — **`SCRUM-94` · `SCRUM-96` · `SCRUM-103` · `SCRUM-104` · `SCRUM-105`** — and ⚠️ **four of the five rulings required NO change at all**, which is the interesting part.

| ruling | what it decided | what it required |
|---|---|---|
| `SCRUM-94` — *"94 is also fine"* | keep the darkened `0e8` disc (`--disc-gold #887023`) | ✅ **nothing** — the fix was already in `main` |
| `SCRUM-105` — *"105 is also fine"* | `Tan Family` is the demo clan's canonical name | ✅ **nothing** — already standardised (10 layers / 8 boards) |
| `SCRUM-103.1` — *"go with Joss Paper Stack"* | the bundle's name | ✅ **nothing** — `SCRUM-100` had already corrected the boards (5 visible names + 22 layer names); **`Cash Bundle` is confirmed STALE, not a pending rename** |
| `SCRUM-103.2` — *"楼房 sounds more grand its fine"* | the House's 中文 name | ✅ **nothing** — `楼房` stands; ⚠️ **`祖屋` is now explicitly DECLINED** and should not be re-raised |
| `SCRUM-103.3` — *"i checked the price 103.3 is good"* | the boards' base values vs doc 10 | ✅ **nothing** — ⚠️ **and doc 10, a LOCKED economy document, was NOT moved** |

⚠️ **That is the outcome worth recording: a decision batch that ratifies reality rather than generating work is the cheapest possible kind — and it is only cheap because the earlier sessions had already shipped the changes and left the rulings as the last step.**

✅ **`SCRUM-103.3`'s sequencing was honoured exactly as the PM asked** (*"after you fix scrum 101 i will have to check again"*): `SCRUM-101` landed, 103.3 was **brought back for the re-check rather than decided unilaterally**, and the PM then confirmed. ⚠️ **The alternative would have been editing a locked economy spec to match a design board** — deferring cost two sessions and avoided that.

### `SCRUM-104` — the one ruling that was PARTIAL, and the discipline it triggered

*"i can accept it for now, will decide again on actual device"* is **not** an acceptance of the criterion, it is a **deferral of it**. Its AC 1 says *"confirm … **and ideally on glass**"*, and the fix changes the height of **six signed-off boards** while the sweep's surface resolver is only an approximation (no groups, shadows, gradients or masks; siblings walked in paint order rather than rendered). So the `on glass` half was **split out, not cut** into **`SCRUM-106`** (Sprint 2, linked, AC 1 carried **verbatim**) — the same discipline `SCRUM-88`/`89`/`90` used for `SCRUM-50`. ⚠️ **The rule this follows: a future decision that belongs to the PM goes to Jira, never to a comment or a hand-off doc.**

⚠️ **And a closing checked the SHIPPED state rather than the branch's:** before marking anything `Done`, `git diff origin/main HEAD -- design-system/ src/` was verified **empty** and `penpot-pairs.json` read **17 pairs in BOTH** — because `Done` is a claim about what users have, not about what a branch contains.


### 12.35 · SCRUM-87: the local SQL suite is green, and the ticket's two defects were four (2026-10-10)

`SCRUM-87` said *"the local SQL suite cannot be green: `pr3_verification.sql` fails"* and named **two** defects. There were **four** — and ⚠️ **the two the ticket could not see are the ones that matter**, because `assert_true` **RAISES**: the file aborts at its **first** failure, so *a pre-existing red masks a new red* and **nothing downstream had ever executed**. `pr3_verification.sql` is now **87 assertions, exit 0**, and the whole suite (**ai_budget 17 · clan_management 109 · invite_sharing 25 · pr3 87 · rethrow_cap 8 = 246**) is green in one pass.

**(a) `SET LOCAL ROLE` is a NO-OP under the runner — and its twin was missed.** `set local role authenticated` runs outside a transaction block (psql autocommit), so it warned and did nothing: the `$auth$` block ran as the **database owner**, and *"an authenticated INSERT into `ledger_events` is DENIED"* saw the insert **succeed**. ✅ **Fault-tested, not assumed** — reverting to `set local` reproduces `✗ FAIL: authenticated INSERT into ledger_events — expected an error, but the statement succeeded`, and ⚠️ **it reproduces at the ticket's own line 483, which `git show HEAD:` shows is `$auth$;` — the block's terminator, i.e. exactly how psql reports a failure *inside* it.** So the ticket's diagnosis was right, and is now demonstrated rather than believed. ⚠️ **And the ticket's stated fix is INCOMPLETE:** `set_config('request.jwt.claims', …, is_local := true)` **on its own statement** is the same transaction-scoped trap, so it evaporated before the block ran. Both are now the **session-scoped** form (`set role` · `is_local := false`), which works in **both** runners. The `perform set_config(…, true)` calls **inside** the DO blocks are correct and were left alone — they are in the same statement.

**(b) The 1,650 assertion was made unreachable by `SCRUM-79`** — the cap grades every **second+** throw on a capture **Devout**, and the file burned **five times on one capture**, so `正中 + new ground + streak = 1,650` graded **1,250**. Fixed with a **fresh capture** for the first-throw case, and ⚠️ **the shared-capture burn was kept rather than deleted — it is now an assertion of the NEW rule** (`a RETHROW sending accuracy 0 is CAPPED at 虔诚 Devout — never 正中`).

**(c) ⚠️ A raw table read that only ever worked as the owner.** `select id::text from public.clans where code = 'PR3TESTX'` — migration `0015` grants SELECT **column-by-column** and `code` is deliberately **not** granted (`SCRUM-86`), so the **filter itself** is refused. This line could not fail while the role switch was broken, and it **appeared the moment (a) was fixed**. Now resolved through `preview_clan` → `clan_id`, i.e. **the only path a client actually has** — which is the point of the test, not a workaround.

**(d) ⚠️ The harness counted its own leftover residue.** `count(* from integrity_flags where signal='daily_award_ceiling') = 1` read **2**, because `integrity_flags.user_id` is `ON DELETE SET NULL`: the pre-clean deletes the **profiles**, which **orphans** a previous run's flags instead of removing them. That is not hypothetical — a run **succeeded through `$svc$` (committing its rows) and then died at the auth trap**, so the foot's teardown never ran and the debris survived (found as `proposed: 1650, already: 49400`, `user_id` NULL). ✅ **The durable fix is not another delete list: the pre-clean and the teardown are now LITERALLY THE SAME FUNCTION** (`pg_temp.pr3_teardown()`, hoisted above the fixtures), because *"undo a previous run"* and *"undo this run"* are the same job — and the pre-clean **had already drifted**, re-implementing 3 of the 4 deletes and missing exactly this one.

**(e) A second-order effect of the cap: the per-minute limiter.** The cap's new burns pushed the section that tests the **daily** ceiling to its **7th** `submit_burn` in the minute, so it was refused as `shrine is busy` — a *different* rule's failure wearing the mask of the one under test. That section now clears `rate_counters` first, as the **6/min** section below it already did.

**Proved, not asserted:** ✅ **87/87, exit 0** · ✅ **three consecutive runs from a deliberately DIRTY database, all exit 0** — the re-run safety the file claims in its own header and did not have · ✅ **BOTH runners, which also CLOSES the ticket's last open note:** autocommit (as `run-sql-tests.sh` runs it) **and `psql -1` single-transaction (as the documented throwaway-migration path runs it)** — ⚠️ the ticket's *"`psql -1` is not a drop-in fix; it then fails at *the ceiling breach is LOGGED to integrity_flags*"* **was the RESIDUE and nothing else** — that is the stale flag the pre-clean now sweeps, so the file is genuinely runner-independent, as its header always claimed · ✅ **the full suite in glob order, 246 assertions, one pass** — so the *"one red file makes a second file look broken"* failure mode is gone too · ✅ **fault-tested twice** (the 1,650 number → RED; `set local` → RED) · ✅ **zero residue** afterwards (`auth.users` · `profiles` · `clans` · `integrity_flags` · `burns` all 0). `npm run check` **exit 0** (16 migrations · 34 ADR · 387 lib · 40 contrast · 13 credits-ladder · …). ⚠️ **And note what this does NOT buy: CI coverage.** The behavioural SQL suite needs a **local stack**, so **CI runs the STRUCTURAL `check:sql` (16/16) but not these 87 assertions** — the green below is proven **locally**, which is exactly this ticket's scope (*"`npm run check:db` against a local stack is red"*). Adding the suite to CI is a **separate** change and is not claimed here. **US$0.00** — local stack, local runs, no fal.ai call, nothing deployed.

⚠️ **The lesson, and it is the same one this project keeps relearning:** *when you change behaviour that a red file asserts, **diff the failure LINE, not red-vs-green*** — and be suspicious of a harness whose clean-up is written **twice**.


### 12.34 · SCRUM-79: the rethrow cap is enforced on the server, and the client never had to be trusted (2026-10-10)

`SCRUM-23`'s cap — *"a rethrow caps at 虔诚 Devout, never 正中 Bullseye"* — lived **only in the client** (`src/domain/throw.ts` `gradeThrow`). ADR-005's premise is that a client-side cap is not a cap: a tampered client simply does not call `gradeThrow`, and `aim_band_for(p_offset)` has no idea which throw it is — so **`accuracy: 0` on a SECOND throw graded Bullseye ×2.0**. doc 16 §5 pre-commits the cap to the cultural reviewer, so this was a promise the app did not keep.

**The PM chose option A** — make the server throw-aware.

### ⚠️ The option as written would have been bypassable, and did not need to be

The option said *"pass a per-capture attempt count into `submit_burn`"*. ⚠️ **A client-supplied attempt count is bypassable by construction** — a tampered client sends `1` forever. It turns out the count does not need to be supplied at all, because **a miss still writes a `burns` row** (S9 — *"a miss returns the offering … it still writes a `burns` row so the rethrow is a NEW burn, never an edit"*, doc 07 §6). So:

```
"a prior burns row exists for this (actor, capture)"  ≡  "this is a rethrow"
```

**No new column, no new argument, and nothing the caller can lie about.** The cap needs no client cooperation — which is the whole point of ADR-005.

⚠️ **Scoped to `(p_actor, v_capture_id)`**, so another member cannot cap *your* first throw. ⚠️ **Capped BEFORE the multiplier is read**, so the award, the streak and the Book all see the capped band — it cannot be half-applied. A store burn (`v_capture_id is null`) is skipped: there is no capture to rethrow against.

### The migration

**`0016 · 20261010100000_rpc_rethrow_cap_server_side.sql`.** ⚠️ **A new version number, not an edit** — plpgsql has no partial replace, and an applied migration must never be edited. The body is **0007's, byte-for-byte, plus the cap**; the signature and GRANTs are unchanged.

### Verification, and the fault test

✅ `npm run check:sql` — **16/16 structurally sound** · ✅ `db reset` — **16/16 applied from the files** · ✅ **new `supabase/tests/rethrow_cap.sql` — 8/8, exit 0**.

⚠️ **Self-contained on purpose.** `pr3_verification.sql` is the natural home and is **RED on the unrelated pre-existing `SCRUM-87`** — and because `assert_true` RAISES, a red run **aborts before any later assertion**. A test that cannot run is not a test.

| | assertion |
|---|---|
| **R1** | **CONTROL** — the first throw on a capture grades bullseye (the cap does not fire) |
| **R2** | a rethrow sending `accuracy: 0` is **capped at devout** ← the defect; the **award follows** (600, not 1,600) |
| **R3/R4** | ⚠️ **the case the mechanic actually creates: a MISS, then a retry — still capped.** A cap written on "prior *bullseye* exists" would never fire here |
| **R5** | per-capture, not per-day — a fresh capture is a first throw |
| **R6** | the cap never rescues a miss |
| **R7** | a capture belongs to one actor |

⚠️⚠️ **FAULT-TESTED, and the fault is the proof:** re-applying **0007** turns **R2 RED with `got bullseye`** — the defect reproduced exactly — while **R1 stays GREEN**. Restored → 8/8.

⚠️ **My first `R7` was wrong, and its failure was the finding:** I asserted another member burning my capture would be uncapped; the server **refused it outright** (*"is not a styled capture owned by the actor"*). So the per-actor scope is belt-and-braces and the **ownership** check is what holds.

### ✅ Now LIVE — pushed, and verified in production

The PM deployed it, and it was verified **three ways via the Supabase connector**: the history row (`20261010100000`), **16 remote / 16 local — no drift**, ⚠️ **and `pg_proc.prosrc` for `submit_burn` actually CONTAINS the cap** — the comment at offset **9271**, `capture_id = v_capture_id` at **10283**, `v_band := 'devout'` at **10326**.

⚠️ **That third check is the one that matters, and the one the CLI cannot do.** `supabase migration list` proves a **version string** is recorded; it does **not** prove the **function body** changed. **A history row can exist while the body is the old one** — exactly the false-green S35b hit when a persisted volume made a migration *look* applied while it was absent. Reading `prosrc` is the difference between *"the file was accepted"* and *"the enforcement is running"*.

⚠️ **So the deployed backend no longer lets a tampered client farm Bullseyes**, and the promise to the cultural reviewer is kept by the **server**, not by the client's goodwill.

### Also this session

- **The device tickets were deferred to a NEW `SCRUM Sprint 2`** (id **34**, 2026-10-16 → 10-30) — ⚠️ **there was no Sprint 2; it had to be created.** `SCRUM-88` (the device run) and `SCRUM-92` (device-screenshot-blocked) moved, both **read back**. `SCRUM-53` was not moved — it is a build ticket.
- **`josspaperar.app` was bought** → `SCRUM-56` #6 done, `SCRUM-89` unblocked. ⚠️ **Unblocked ≠ done:** `SCRUM-89` still needs a host, the signing-cert SHA-256 (⚠️ which differs debug vs release) and a **real tap** — and the tap is device-gated, so **89 cannot close in Sprint 1 either**. ⚠️ And the domain unblocks **only** the canonical `https://` link; the custom scheme and the in-app QR path already worked.

### 12.33 · SCRUM-104: the label had escaped its dialog card, and the fix was layout (2026-10-10)

Filed from the `SCRUM-93`/`94` sweep as a **LEAD**, not a verdict — `otherFindings` are **reported and never asserted**, because the surface resolver does not model groups, gradients, images, strokes or masks. So the ticket's first task was to **confirm it**, and the confirmation is worth recording because **one of the checks was itself wrong first**:

- **geometry** — the label's top sits **exactly 14 px below the dialog card's bottom edge, on all six boards identically**;
- **paint order** — `overlay · scrim` (33) → `dialog (bg)` (34) → title/body/button → **the label (39)**, so the scrim is the only opaque thing under it;
- **the resolver's blind spots** — no gradients, images or shadows over the label; the only strokes are on a background row.

⚠️ **And my first pass carried a false positive.** I tested for a mask with `!!s.isMask` — **`isMask` is a FUNCTION, not a boolean** — so it read `true` for **everything**, and my initial *"the scrim is masked"* note was meaningless. **A check that is always true is not a check**, and this is a fresh instance of the class this project keeps catching.

### The root cause, uniform across all six

Restricting to the dialog's **own** paint stack (after the scrim, inside the card's x-range) gives the same shape on every board: `card (bg) → dialog · title [24..45] → dialog · body → btn · buy/watch`, **and then the label, below the card**. ⚠️ **The card's bottom padding below its LAST CONTENT is exactly 20 px on all six boards** — and the label sits 14 px past that edge, i.e. **it had escaped its own card.**

### The fix

**Each card grew by exactly 54 px** = the label's height (20) + **the same 20 px padding the card already used** + the 14 px gap. So the card simply contains the label with its own established padding, and **nothing else moved**.

| Board | card | → |
|---|---|---|
| `EN · 9f Credits · confirm` | 230 | **284** |
| `ZH · 9f 点数 · 确认` | 279 | **333** |
| `EN · 9b Buy offerings · confirm` | 230 | **284** |
| `ZH · 9b 购买供品 · 确认` | 279 | **333** |
| `EN · 5b Reward / one more offering` | 279 | **333** |
| `ZH · 5b 酬报 / 再备一份供品` | 340 | **394** |

⚠️ **The label's COLOUR was not touched** — `--ink-soft #4a463f` is correct on a light surface; a colour swap would have been the wrong fix, exactly as the ticket said.

### Verified, and gated

✅ **`#4a463f` on the card `#f5f0e8` = 8.27:1** (was **2.37–2.60:1**), needs 4.5, on all six. ✅ **The whole-file sweep now reports 0 below-threshold findings** — the six are gone. ✅ **`penpot-pairs.json` 11 → 17 pairs**, fault-tested: the six put back on the scrim (`#88837d`) → **✗ 6 failed, all at 2.50:1** → restore → **✓ 18/18 pass**, file unchanged. Penpot version **`S40`**.

⚠️ **Parked `In Review`, not `Done`:** the fix has **never been seen** — it changes the dialog height on **six signed-off boards**, and AC 1's *"ideally on glass"* is unmet because the device has not arrived. If the taller card reads too tall, the padding is one number.

### 12.32 · The PM's decision batch, and SCRUM-101: the shelf was under-charging doc 10 (2026-10-10)

**Six rulings across four decision tickets, recorded in Jira, and one of them shipped.** This section covers the shipped one; the rulings themselves live on their tickets.

### SCRUM-101 — the credit shelf re-based to doc 10's rate

**The PM:** *"we should follow doc 10, infact that was what i was asking last session regarding the economic viability study we did. So USD1.55 per 1000 credits should be the lowest floor price which should be the BEST VALUE which is the 10000tokens offer price."*

⚠️ **This overruled the ticket's own premise.** `SCRUM-101` had asked whether to rewrite doc 10 §3 so that `$1.55/1,000` became a **CEILING** — *"the most anyone may ever be charged, and nobody pays it"*. **The answer is no: doc 10 stands, and the SHELF was what was wrong.** `$1.55/1,000` is the rate the **viability study** derived (break-even `$1.19` + 30% worst-case margin); the shipped base of `$1.20` at the 10,000 was **under-charging the very rate the study produced**. **doc 10 is not edited.**

| Bundle | before | **after** | per 1,000 |
|---|---|---|---|
| 1,000 | $1.25 | **$1.60** | 1.600 |
| 3,000 | $3.70 | **$4.75** | 1.583 |
| 6,000 | $7.30 | **$9.40** | 1.567 |
| **10,000** | $12.00 | **$15.50** | **1.550 ← lowest rate, BEST VALUE** |

`pricing.baseCentsPer1000` **120 → 155**; the **+$0.02/1,000 step and the 5¢ grid are unchanged** (both PM-set 2026-10-10). All three of the PM's clauses hold: the **10,000 is the best value**, its rate is **exactly `$1.55/1,000`**, and that rate is the **lowest in the shelf** (the premium rises as the bundle shrinks).

### ⚠️ The gate had to change, and the replacement is STRONGER

The old `$1.55` **ceiling** assertion would now **fail a correct shelf** — with the best rate pinned at the spec, every smaller bundle is *necessarily* above `$1.55` (1.600 · 1.583 · 1.567). It is replaced by two assertions that **pin the shelf to the spec rather than cap it**:

- **the largest bundle carries doc 10's `$1.55/1,000`** (an exact `priceCentsFor` comparison, no tolerance), and
- **that rate is the CHEAPEST credit in the shelf** — so the BEST VALUE is the biggest offer.

The `$1.19` cost floor and the appreciating-premium check are unchanged. `check:credits` is now **13 checks**.

**Fault-tested both ways, sequentially:** the 10,000 → `$12.00` = **3 failed** (ladder rule · the pinned rate · the cheapest-rate check) · the 1,000 → `$1.50` = **4 failed** (including the premium and the badge) · restore → **13/13 green**, file unchanged by the test.

**Boards:** all **16 prices re-drawn** across `EN · 9e` / `ZH · 9e 点数` / `EN · 9f` / `ZH · 9f 点数 · 确认`, **read back**, and the `BEST VALUE` badge is still the formula's winner on all four. Whole-file read-back: `$1.60 / $4.75 / $9.40 / $15.50` at `1.600 / 1.583 / 1.567 / 1.550`, weighted average **$1.563**. Penpot version **`S39b · SCRUM-101 — shelf re-based to doc 10 ($1.55/1,000 at the 10,000)`**.

### ✅ Both questions ANSWERED — the shelf is CORRECT as built, and `SCRUM-101` closed `Done`

Both were put to the PM, and both came back in the shelf's favour:

1. **Is `$1.55` the *lowest* rate (nothing discounted), or a list price bundles discount below?** → **The lowest rate.** The PM: *"1.55 is our economic floor pricing for economic viability so that is the lowest we can charge."* ⚠️ **So `$1.55/1,000` is the price FLOOR** — the cheapest anyone may ever pay — and the `$1.19` in doc 09/10 is the **cost break-even**, not the price floor. The shelf as built (1.600 / 1.583 / 1.567 / **1.550**) is exactly that.
2. **Is the +$0.02/step still right on a `$1.55` base?** → **Retained unchanged.** Nothing in the confirmation asks it to move.

⚠️ **doc 10 was NOT edited throughout**, and the *"`$1.55` is a ceiling nobody pays"* framing the ticket opened with was simply **wrong** — the shelf was the thing that disagreed with the spec, not the spec with the shelf.

### SCRUM-102.3 — clan names are not localised, and it is now ASSERTED

The PM's rule: a clan is named in **whatever script the user types**, and the app **never translates it** in either direction. The app already obeyed it — `isValidClanName` (`src/lib/clan-rules.ts`) measures **length only, after a trim**, and every render site passes the raw value (`{view.name}`, `{c.name}`, `clan.name`). What was missing was the **assertion**, so `check:lib` §9 now proves the rule is **script-blind**: 中文, English and **mixed-script** names are all accepted as typed, 中文 is measured **by character** (20 accepted, 21 refused), and equal-length names in different scripts are judged identically. **`lib` 382 → 387.**

⚠️ **And implementing it exposed a contradiction in the design file** — the demo clan **was inconsistent across the boards**: the **EN** boards showed `陈氏` on some and `Tan Family` on others, and the **ZH** boards likewise. ⚠️ **My first write-up said it was locale-mapped (EN `陈氏` / ZH `Tan Family`) — that was an over-generalisation and it was WRONG**: it varies **board-by-board in both locales**, which is `SCRUM-98`'s class again (*same-state proves the state, not the quality*). Filed as **`SCRUM-105`**, then fixed.

**✅ `SCRUM-105` — standardised to `Tan Family`, and the rule extended to TABLET names.** The PM: *"Clan names and tablet names should just show whatever the user inputed language agnostic."* The demo clan's own name was changed on **10 layers / 8 boards** (`0e7`/`0e8`/`0e9`/`0e12`, EN + ZH), each edit **asserting its previous value first** so a drifted layer could not be silently overwritten; read-back confirms **`Tan Family` on 22 layers / 16 boards**. `Tan Family` was chosen because the file's **own recorded convention** already names it the un-localised demo name (`SCRUM-98`'s *"legitimate Latin — do NOT fix"* list) and the **newest** boards already used it. ⚠️⚠️ **`陈氏` IS ALSO A TABLET NAME** (`tablet · right (陈氏)`, the matriarch) — a naive search-replace would have **renamed a dead ancestor**, so the tablets were located by their own layer names and **excluded**. ✅ **And the tablets already obeyed the rule**: the **EN** boards render **Chinese** tablet names (陈德海 · 陈大文 · 陈氏) — the input, untranslated — ⚠️ **which looks like a defect to a copy sweep and is the rule working.** ⚠️ **Not touched, deliberately:** `Xiao Chen` (an invitee) and the **create-name hint chips** (`陈氏` · `林氏` · `Tan Family`, in **both** locales) — the clearest statement of the rule in the file.

### The rest of the batch

- **`SCRUM-90` → `Done`** — *"option A is fine"*: **hold + resume stands, no automatic drain.** Recorded explicitly that this does **not** claim doc-14 queue semantics — the join resolves **with one tap**, not by itself.
- **`SCRUM-102` → `Done`** — the 15 中文 strings **accepted for now**; **`功德点` is correct**, so the board's `功德` was fixed (`ZH · 8c 历史`, `+1,350 功德` → `+1,350 功德点`) to match the app's `reward.tributeUnit`.
- **`SCRUM-103` → `In Review`** — **`Joss Paper Stack`** ✓ (already the shipped name) and **`楼房`** ✓ (declined `祖屋`); **103.3 DEFERRED** because the PM re-checks the boards' base values **after 101**. ⚠️ **So `SCRUM-96` stays `In Review`** — it is parked on that residual.

**Outcome:** `npm run check` **exit 0** · `tsc` **0 errors** · **US$0.00**.

### 12.33 · SCRUM-114: answer C's moment gets a surface — and the Penpot sweep had two holes (2026-10-12)

**What was missing.** `SCRUM-11` step 6 built the moment (`promotionMoment()` + `LeagueMoment`), `SCRUM-111`'s answer C asked for *"a fuller animated moment"* — and there was **no design surface for it**: the animation drew from tokens (`surface.rowZone` promoted, `surface.paperDeep` otherwise) with a `0.92 → 1` scale and a 420 ms fade. Correct, localised, contrast-checked — and **under-designed relative to the answer**.

**Four new boards, drawn in the board's own language.** `EN · 6c League / promotion moment` · `EN · 6d League / demoted · held` · `ZH · 6c League / 联赛 · 晋升时刻` · `ZH · 6d League / 联赛 · 降级与留级` (x=5400). ⚠️ **The header, the tier badge and three league rows are CLONES of the live board — the badge scaled 70 → 110 px — so the moment cannot drift from the artwork it grew out of.** A clone-based surface is a surface the reviewer already recognises.

**The design decisions, written on the boards rather than left to the implementer:**

| Question `SCRUM-114` asked | Answer |
|---|---|
| what fills the surface | a **296 px card of 844** on `--surface-row-zone` — the token the client already uses for the promoted variant — badge large, eyebrow, title, body; **the list stays visible below**, which is what keeps it part of the board rather than a modal |
| is the badge shown large | **yes** — cloned and scaled 70 → 110 px, label re-set at 17 px ⚠️ (still *normal* text, so the 4.5 bar holds; scaling it past 18.66 px would change the requirement) |
| is the rung named twice | **three times, deliberately**: badge label · title · a `IRON → JADE` delta — and none of the three uses a colour the others do not |
| how much of the screen | **296 / 844 px**, stated on the sheet (`spec · screen share`) so the proportion is a decision, not a layout accident |

⚠️ **Three states, three treatments — one surface reused three ways would flatten three different messages.** PROMOTED takes the zone surface at 26 px/700 · DEMOTED takes `--surface-paper-deep` at a deliberately **smaller 17 px/700 with no badge, no tier art, no gold and no animation** · HELD is **one line on plain paper with no card of its own**. The motion is designed too: **0.92 → 1.0 + a 420 ms fade on the UI thread, PROMOTED ONLY** — a demotion is *stated, never played* (doc 04's guilt pattern).

**Gated, and fault-tested.** `design-system/penpot-pairs.json` **29 → 62 pairs** — the league half (**45, across 8 boards**) **measured LIVE at revn 369** by running the sweep's part 1b verbatim, the transcription **verified against a digest** of that output; `check:contrast` **85 checks green**. ⚠️ **Forcing the promoted title's backdrop to `#1a1a1a` turns the gate RED at 1.00:1 and green on restore** — the new entries are assertions, not decoration.

⚠️ **TWO HOLES IN THE PENPOT TOOLING, found by doing the work rather than reading it:**
1. **The sweep's league branch filtered BOARDS with `/League/i` — ASCII-only.** `ZH · 6b 联赛 / 第一周` carries 联赛 and no ASCII `League`, so **that board's pairs had never been measured** — while `penpot-pairs.json` simultaneously claimed *"there is NO ZH · 6b board in the file"*. It does exist. Now `/League|联赛/i`. ⚠️ **That is the same shape of hole as the layer-pattern gap noted in the same file, one level up: a filter is a scope decision, and scope by accident is the defect.** (And writing the fix wrong-once is how the class stays visible: the first attempt used 联**赐** U+8D50 instead of 联**赛** U+8D5B — **caught by comparing codepoints against the real board name, not by eye.**)
2. **Gold on `--surface-paper-deep` measures 4.52** — a **0.02** margin. The obvious move, golding a demoted label, is therefore the one that must not be made; the frozen pair records it so a future pass does not rediscover it.

⚠️ **Honest limits.** The **league** half of the manifest IS now a live measurement (part 1b run verbatim at revn 369, transcription digest-verified) — but the **chip** half was not re-measured, and the plugin sandbox has **no `TextEncoder`**, so any digest computed there uses a lossy one-byte-per-char fallback: worth knowing before hashing in the plugin. Run the whole sweep and diff before the next board colour change. And the **中文 copy** — the moment strings as they now appear on the boards, plus five new annotation notes — is **unreviewed by a 中文 speaker**, filed as **`SCRUM-116`**.


⚠️ **THE FIRST REVIEW PASS CAUGHT AN ALIGNMENT DEFECT, and it turned out to be a FONT-METRICS fact rather than a stray coordinate.** The hero title had been **cloned from the screen title** (`gfont-noto-serif-sc`), ⚠️ **whose Latin advance is asymmetric — the ink sits ~20 px left inside its own advance box — so a CENTRED Latin line lands ~20 px left**, while the ZH twin (`晋升至翡翠`, full-width CJK glyphs with no side bearings) centred exactly. ⚠️ **One language's board looked right and the other's did not, and that pair is what surfaced it.** The fix is the **FACE, not a nudge**: the hero titles are now `sourcesanspro` 26/700 — the face the card's eyebrow, delta and body already use, all of which measure centre offset **0**. ⚠️ **A hand-tuned +20 px offset was rejected deliberately: it would be wrong the moment the string changes, and it would hide a metrics fact behind a number.** Re-verified with a **separate** bounds read (trap: `textBounds` is stale inside the call that writes it) — all four hero lines on both 6c boards report **0**; saved as named version `S56b · SCRUM-114 — hero title face + alignment fix`. ⚠️ **Also checked because the reported board name was ambiguous: `EN · 1c Home / full (4 tablets)` measures centred correctly everywhere** (offering button 96 = (350−158)/2 · `hint · cta` 63 ≈ (286−161)/2 · nav labels 25 = (86−35)/2), so the report was the 6c board.


⚠️ **THE SAME REVIEW PASS TIGHTENED THE COPY — the three bodies restated the MECHANISM the title and the tier delta already carry** (*"Three families rise each week — yours is one of them"* · *"Three families move down each week."* · *"Your family stays in %{tier} this week."*). Each body now says only what the title cannot: **`A new week begins a rung higher.`** (promoted — where the new week STARTS) · **`A new week begins today.`** (demoted — that it starts at all, and still no fault) · **`Points reset every week.`** (held — the cycle, which nothing else on the card says). ⚠️ **`held` no longer takes `%{tier}`**, for the same reason: the title already names the rung. Both languages moved together (`src/lib/i18n.ts`) and the **six board texts** follow, so the boards cannot drift from the app — `check:lib` parity and §15's ZH-traditional scan are green. ⚠️ **The promoted body is now ONE line where it was two**, so the 296 px card carries more bottom breathing room; the stated **296 / 844** proportion was left alone rather than re-measured for a one-line move.

⚠️ **AND THE REVIEW THEN ASKED FOR THE OPPOSITE OF WHAT THE SPEC SAID — an image.** *"the demotion page is too dull no image. you should have some design in them showing not telling the demotion/hold"*. ⚠️ **This corrects how doc 04 was read.** *Stated, never played* was written to ban the **animation** — the sting, the red, the kicker — and the first build over-applied it by also stripping the **art**: a demoted card with no badge, no tier art and no gold is not dignified, it is merely empty, and an empty surface TELLS the reader nothing. **The fix keeps the ban and adds the picture:**
- **DEMOTED** — the tier badge drops one rung on a **visible track**: the rung it left is **ghosted** (`--muted` × 0.45), a `▼` glyph marks the direction, and the rung it landed on is drawn **drained** (`--muted` facets at 0.30 / 0.15, `--ink-soft` 1 px outline, **no gold anywhere**). Shown, not played.
- **HELD** — the same badge, undimmed and still, with a single level rule: nothing moved, so nothing points.
- **PROMOTED** keeps its hero badge, full colour and gold ring — so the grammar reads across all three: **colour is the celebration; grey is the fact.**
⚠️ **The tier labels moved OUT of the diamond into a legend column** (`IRON` / `BRONZE`): measured, `BRONZE` at 11 px is **48 px wide inside a 44 px badge — 109%**, so the first pass overflowed its own art. The captions are now 10 px in a 60 px box. ⚠️ **The annotations that had become wrong were rewritten**: `state · label (demoted)` is now **`DEMOTED — SHOWN, NEVER PLAYED`** (ZH 降级 —— 只呈现，不播放, was 只陈述), and both `spec · motion` lines and `spec · why the states differ` now describe the badge treatment instead of forbidding art. ⚠️ **EN and ZH now visibly show DIFFERENT rungs** — EN demotes **Iron → Bronze** (*Moved to Bronze*) while ZH demotes **翡翠 → 玉** (降至玉). Each board still matches its own card title, so nothing drifted — but the two boards no longer teach the same ladder. **Flagged on `SCRUM-116`**; aligning them on the promoted card's own pair (**JADE ⇄ IRON**) would make 6c and 6d one story.
✅ **STATUS — APPLIED AND VERIFIED** (named version **`S56f`**, revn **377**), once the Penpot tab came back: the alignment is on the boards — **EN 6d** *Moved to Iron* with **JADE ▼ IRON**, **ZH 6d** 降至铁 with **玉 ▼ 铁**, **ZH 6c** badge 玉 with 晋升至玉 and delta **铁 → 玉**, **EN 6c** unchanged (*Risen to Jade*). ⚠️ **The first pass of this work had TWO defects that only measuring found, and both are now closed:** the tier captions moved out of the diamonds into a legend column — at 10 px, `JADE` / `IRON` measure **28 px** and 玉 / 铁 **12 px**, all inside their 60 px boxes (the old 11 px `BRONZE` was **48 px in a 44 px badge — 109%**) — and the two right-hand level rules that collided with those captions are gone (only the left rule remains, x 5549). No shape crosses either frame, the ghost still reads `op 0.45` / `--muted` against the landed `op 1` / `--ink-soft`, and the whole 6c–6d pair is now one ladder travelled twice. ✅ **AND THAT LOOSE THREAD IS RESOLVED — IT WAS MY STRAY, NOT A MISSING ZH LABEL.** ⚠️ **My own flag was wrong**, and *"fix 3, align to the English version"* would have copied the defect into ZH: the `IRON` label on EN 6c sat at **x 5000** while the board starts at **x 5400** — residue **parked outside the board**, not a second label in the composition — and ⚠️ **EN has only ONE badge group** (`art · tier badge (large)`), so an `IRON` label *inside* the board would have labelled **nothing**. The fix was therefore to **DELETE it, not to copy it**. ✅ **Both 6c boards are now identical shape for shape — 38 shapes each, inventory diff empty** (type + name, tier suffixes normalised) — verified at version **`S56h`**, revn **381**. ⚠️ **The scan scope is also corrected:** every board matching `/League|联赛/` is **12**, not the 8 first claimed (the 8 language boards *plus* four `6 · League · list viewport (scroll)`), and the re-run covered all 12 → **zero strays**. ⚠️ **And the third lesson of this ticket, worth more than the fix: a heavy plugin call outlives the tab's heartbeat.** I called `findShapes()` inside a loop — **16 full scans of an 11,751-shape file** — and the tool timed out at 120 s while the tab suspended at ~135 s, ⚠️ **so the removal silently never applied and the stray was still there**, found only by re-reading. The verification is now deliberately a **single-snapshot** read.

### 12.32 · S56 — SCRUM-115: the promotion moment gets a designed surface (the demotion reversed to left → right)

⚠️ **AND THEN THE PM CORRECTED THE DIRECTION — *down* is a reproach.** *"I think a downward image and animation is too straight forward and rude in the demotion, instead make it left to right."* ⚠️ **So the demoted pair is horizontal, on a level line:** the rung it left (ghosted) on the **left**, a **`→`** in the middle — the file's own delta idiom, since *IRON → JADE* already reads this way on 6c — and the rung it landed on (drained) on the **right**, both sitting on a 140 px track that is now a **level line, not a chute**. It gains two references: the **promotion card already reads left to right**, so 6c and 6d finally share one idiom, and the **held** card's level rule now rhymes with the demoted card's track instead of contradicting it.
⚠️ **What distinguishes the three states is therefore no longer direction — it is treatment and naming:** full colour + gold (promoted), ghosted / drained (demoted), a single badge between level ticks (held); *Risen to* / *Moved to* / *Held at* do the rest. ⚠️ **The demotion is still not animated** — there is no motion at all, which is the part of doc 04 that was never in question; the PM's complaint was about the *picture*, and the picture is what changed. `art · descent glyph` is renamed **`art · step glyph`** so the file stops saying *descent*.
⚠️ **Verified on ink:** the arrow is **12 × 15 px** (`→` is a real glyph — the delta text already proved it), the captions measure **28 px** (`JADE` / `IRON`) and **12 px** (玉 / 铁) inside their 60 px boxes, the row spans exactly the track's **140 px** centred on the card, no text ink crosses either frame (**1910** / **3745** against 1944 / 3784), and the version is **`S56g`** (revn **380**).

⚠️ **THE PM SETTLED THE EN/ZH RUNG MISMATCH: ALIGN THEM.** *"yes align them"* — so both languages now tell **one story on one ladder**: the promoted card rises **IRON → JADE** (铁 → 玉) and the demoted card falls **the same two rungs** in the other direction, **JADE → IRON** (玉 → 铁), with the held card sitting still on Iron. 6c and 6d become one ladder travelled twice.
⚠️ **This necessarily changes the ZH PROMOTED card too** — its destination moves **翡翠 (JADEITE, rung 5) → 玉 (JADE, rung 4)** to agree with EN's JADE, its tier delta becomes **铁 → 玉**, and the demoted card's title becomes **降至铁**. ⚠️ **The EN demoted card's title changes too: Moved to Bronze → Moved to Iron.**
⚠️ **Collateral, noted rather than hidden:** after this, no board demonstrates the **玉 / 翡翠 adjacency** that `league.ts` warns about. `SCRUM-111` (the 翡翠 → 金 rename) owns that question, and this change **removes it from the demo** rather than deciding it.

### 12.64 · SCRUM-115 — the league week bootstraps itself (2026-10-12)

The roll bootstraps itself, so the league can start from a COLD database.

**The defect — found while verifying that PR #40's push was really live.** `open_league_week()` is the only thing that creates a `league_weeks` row, and **nothing called it**: `pg_cron` schedules `roll_league_week()`, which returned `{"status":"no_week"}` when no week existed. The Monday tick would have no-opped **forever** — and `get_league_board()`'s note told the client the exact opposite: *"no league week is open yet — the first roll opens one."* A shipped feature that cannot start, with copy asserting that it starts itself.

**The fix — migration `20261012040000` (a NEW version; an applied migration is never edited).** When the caller did **not** name a week **and** no active week exists, the roll opens the week containing **its own clock** (`p_now` — in the signature and **never read** before this) and fills it, returning `status: "bootstrapped"`. It **ranks nothing**: a week that has just opened has no points, so ranking and closing it would promote nobody and consume the week. An **explicit** `p_week_start` is **never** bootstrapped — an operator who names a week must not be handed a different one.

**Why here, not a second cron entry.** A bootstrap cron would have to run **before** the Monday roll to be useful, and that ordering is a promise nothing enforces. The roll already owns the question *"which week is current"*.

**Proof.** `supabase/tests/league_bootstrap.sql` — **26 assertions, green** — covers the bootstrap itself, the tier-1 fill, *"nothing ranked"*, the explicit-week refusal, that the **next** roll rolls rather than re-bootstrapping, idempotence, and **the ACLs surviving the re-emit** (`anon`/`authenticated` still denied, `service_role` allowed — the default-PUBLIC-grant trap asserted from *outside*). **Fault-tested by restoring the OLD body**: the run goes **RED** at *"the roll BOOTSTRAPS when no week exists"*, then green on restore. The whole suite (**9 files**) is green, and the migration is structurally sound (**24/24**).

⚠️ **The 8 KB body was re-emitted VERBATIM** from `20261011130000` with one branch inserted — extracted mechanically and the patch anchor **asserted to match exactly once**, because a hand-copied function is how indentation drift starts. ⚠️ **The first attempt proved the point in reverse**: it silently dropped the original `no_week` early return (falling through with a NULL `v_week`), and **the diff — not the eye — caught it**.

✅ **VERIFIED LIVE — the same day.** `db push` → *"Remote database is up to date"*, and the deployed body was read back rather than trusted: `roll_league_week` is **9,738 B** (was 8,066) · `bootstrapped` **and** the bootstrap branch present · ⚠️ **the OLD note text is GONE (`position` 0) while the renamed note is present** — the two-way check a version string alone cannot give · **24 local / 24 remote, no drift** · still **`service_role`-only**. ✅ **Then the first week was bootstrapped ON PRODUCTION** (a real call, PM-approved): `select public.roll_league_week()` → `{status: "bootstrapped", rolled: false, week_start: "2026-10-12", members_placed: 2}`, read back afterwards as **1 active week (2026-10-12 → 2026-10-18) · 1 cohort at tier 1 · 2 members · ranked 0 · with_rank 0 · audit_rows 0** — opened and filled, **nothing ranked**, exactly as the test says. **Mon 2026-10-19 00:00 UTC is the first REAL roll.**

### 12.31 · SCRUM-94: two board colours fixed, and the emoji's fill was disproved (2026-10-10)

`SCRUM-93`'s sweep left two findings behind, filed as **`SCRUM-94`**. ⚠️ **The session started BLOCKED:** both Penpot MCP tools answered *"No Penpot instance connected for user token"*, and since both findings are **artwork** changes — and AC 1 requires re-deriving the pairs from the **live** fills — nothing was touched until Penpot was connected. The block was recorded in Jira, not worked around.

**Finding 1 — the `0e8` success disc: `--gold` where a DISC token belongs.** `card · disc` was **`#d4af37` (`--gold`)** carrying a `--on-color-cream` glyph = **1.99:1** at 36 px → against the **3:1** large-text bar. ⚠️ **Re-derived, not copied** — and the survey settled the fix: `--disc-gold #887023` is **already used in the file**, on **four League `row N · avatar` ellipses**, and `tokens.css` L95 documents it as *"4.52 · was #D4AF37 @ 1.99 — the worst in app"*. The `0e8` disc was not a colour choice; it was the **outlier** — the one disc that never got the token. Fixed to **`#887023` = 4.52** on **EN + ZH**.

⚠️⚠️ **AND THE TICKET'S EMOJI CAVEAT IS NOW A MEASUREMENT, NOT A GUESS.** The ticket said *"state explicitly whether the emoji's fill is rendered."* It is **not**, and here is the proof: **export the layer with its own `#fff8e8`, then with `#ff0000` — the PNGs are byte-identical** (same hash, same length), while **the same test DOES change a normal text layer's bytes**, so the apparatus can detect a rendered fill. **The 1.99 is therefore NOMINAL on screen** — the emoji paints in its own colours. The disc is darkened **anyway**, on the ticket's own *"the disc's fill is wrong either way"*: the **declared** pair must be compliant for any renderer without a colour-emoji font, and the disc had drifted off the token provided for exactly this pair. ⚠️ **My first version of that test was FLAKY and I nearly shipped its verdict** — with no tick between the fill write and the export, one **control** shape reported `rendered:false` and another `true`. Redone with a delay, **two** controls and a repeat: consistent. *(A test whose own control disagrees with itself is not evidence.)*

**Finding 2 — the `7 Store` "Owned" chip: a DISC colour used as TEXT.** `card · House owned` was **`#07795c` — `--malachite-deep`**, which `tokens.css` lists in **`DISCS_ALREADY_OK`**. The file uses it **correctly** on four League avatar ellipses, and as **text** here = **4.42:1**, 0.08 short. Swapped to **`--malachite-text #0a7359` = 4.77** — the value the file **already uses for green-on-light text** (the four League "weekly move" labels). ⚠️ **This is `SCRUM-93`'s exact class: not a bad colour, a colour used on the wrong surface.**

⚠️ **AND THE BACKDROP IS THE CARD, NOT `--paper`.** The chip's `#0e9b78 @ fillOpacity 0.12` sits on **`card · House (bg)` = `#fbf7ee`**, so it composites to **`#dfece0`** — the ticket's number. Over `--paper #f5f0e8` it would be `#d9e6db` / **4.18**, *worse*, and it is the wrong surface. The ticket warned about exactly this; compositing over the wrong base would have produced a confident, wrong fix.

**The gate and the fault test.** `design-system/penpot-pairs.json` grew **7 → 11 pairs**. **Fault-tested both ways, sequentially:** disc → `#d4af37` = **2 failed / 1.99** · chip → `#07795c` = **2 failed / 4.42** · restore → **12/12 green**, file unchanged by the test. ✅ Whole-file sweep after the edits: **126 chip pairs, 0 failures**. ✅ Named Penpot version **`S39 · SCRUM-94 — 0e8 disc + 7 Store Owned chip (revn 358)`**.

⚠️ **Two process notes.** **(1)** I first ran the three fault-test shell commands **concurrently** and got a **muddled, self-contradicting** result; re-run **sequentially** with `grep -c` proving each edit applied. Commands that mutate one file are not independent, even when they look it. **(2)** My first pass wrote *"the plugin API exposes no version endpoint"* into the manifest — ⚠️ **repeating a three-session-old claim `follow-up-items.md` had already disproved**; `penpot.currentFile.saveVersion()` **exists** and the version above was saved with it. Corrected.

**Filed, not fixed — `SCRUM-104`.** The same sweep reports **6 modal boards** where the `btn · cancel` / `no thanks` label sits **below its own dialog card** and lands on the `overlay · scrim` at **≈2.4–2.6:1** (on `EN · 9f Credits · confirm`: scrim **33** → dialog **34**, bottom edge y **9910** → label **39**, y **9924** — **14 px past** the card). ⚠️ A **LAYOUT** fix, not a colour swap, and **reported-not-asserted** by the sweep, so it is a lead until an eyeball confirms it.

**Outcome:** `npm run check` **exit 0** · `tsc` **0 errors** · **US$0.00**. ⚠️ **Parked `In Review`, not `Done`:** the disc change is visible on two **signed-off** boards and buys **no on-screen contrast** (the emoji is colour), so the PM may prefer the bright gold — a one-line revert.

### 12.28 · SCRUM-100: the PM set a volume ladder, and the badge finally sits on a fact (2026-10-10)

**The PM:** *"Use $1.20 per 1000 tokens rate at the 10,000 credits offering then apply an appreciating premium on offerings that offer less than that, so 1.22 per 1000 tokens for the 6000 credits offering and so on."*

⚠️ **Encoded as a RULE, not five numbers** — because that is what the previous turn's requirement ("formulaic even in future price adjustments") means when applied to the pricing itself: **largest bundle = `baseCentsPer1000` ($1.20); each step DOWN the ladder adds `premiumStepCents` ($0.02) per 1,000.** So:

| Bundle | Price | Per 1,000 |
|---|---|---|
| 500 | $0.64 | $1.28 |
| 1,000 | $1.26 | $1.26 |
| 3,000 | $3.72 | $1.24 |
| 6,000 | $7.32 | $1.22 |
| **10,000** | **$12.00** | **$1.20** ← BEST VALUE |

⚠️ **Every price is EXACT** — `rate × credits ÷ 1000` lands on a whole number of cents for all five, so nothing rounds and the ladder cannot drift by a cent. ✅ Average **$1.22/1,000**: above doc 10's **$1.19 floor**, below the **$1.55 ceiling**.

⚠️ **AND THE WINNER IS NOW UNIQUE — the 10,000 bundle.** The four-way tie is gone, so **`BEST VALUE` states a fact rather than a tie-break's preference** — which is what §12.27 said it would take. The badge moved on all four boards, and ⚠️ **the list was reordered ascending** (500 → 10,000): it had been `1,000, 500, 3,000…`, an artefact of the old featured-first layout, and **a price list that jumps backwards is indefensible once the winner is the last row.**

**The gate grew to 9 checks and now enforces the RULE**, fault-tested in four directions: baseline ✓9 · a hand-tweaked price ✗ *("$7.00 should be $7.32")* · ⚠️ **the 500 undercutting the 1,000** ✗ *("500 at $1.10/1,000 does not beat 1000")* · a bundle pushed above the ceiling ✗ · restored ✓9. ⚠️ **The newest assertion is the one that matters: the ladder is an APPRECIATING PREMIUM — a smaller bundle may never undercut a larger one** — the PM's intent written as a rule that a future edit cannot quietly violate.

⚠️ **Two notes, recorded not "fixed":** **(a)** ⚠️ **$0.64 is below Google Play's and the App Store's minimum price point** (~$0.99 typical) — the 500 bundle is the concrete casualty of the rate-vs-shelf gap; **(b)** ⚠️ **doc 10 §3 still says `cash shop ($1.55/1,000)`, which is now the CEILING, not what anyone pays** — the ladder satisfies doc 10's *"bundles must average ≥ floor"* ✅, but the line should point at the ladder, and ⚠️ **editing a locked economy doc is not a call to make unprompted.**

⚠️ **And a self-inflicted git defect worth recording (handover trap 29).** My first two pushes this session targeted **`cline/06f64`** — the name in the Cline workspace's `latestGitBranchName` field, which is the **WORKTREE's** name and **not the branch in use**. `git branch` showed **`* cline/scrum-52-device`**, PR #30's real head. ⚠️ **`git push origin cline/06f64` exits 0 and prints nothing alarming** — it pushed a **stale leftover branch** and **the ref never moved**, so **two pushes reported success while PR #30 stayed exactly one commit behind** (`origin/cline/scrum-52-device` = `1aecb07`). ⚠️ **The same failure class as a gate that cannot fail:** I printed `PUSHED` on a success I had not checked, and caught it only by reading the PR's `head.sha` through the MCP. Fixed with `git push origin HEAD:cline/scrum-52-device` (**a clean fast-forward**, `1aecb07..4942ec7`, ancestor verified — no history rewritten) and **verified against the REMOTE** (`git ls-remote` = `git rev-parse HEAD`), not against a possibly-stale `origin/*` tracking ref. ⚠️ `cline/06f64` was left untouched at `b81a86e8` (PR #28's merge) — checked, not assumed.

⚠️ **AND THE SESSION'S OWN FAILURE CLASS LANDED INSIDE MY NEW GATE — a wrong figure presented as a check's output.** The first `credits-check` printed *"the ladder averages $1.24/1,000"* — but that was the **unweighted mean of the five RATES**, which gives a 500-credit bundle the same say as a 10,000-credit one. ⚠️ **The quantity that means anything is the credit-weighted one: what the shelf actually collects per credit = `Σprice ÷ Σcredits × 1000` = $1.217/1,000.** Both clear the $1.19 floor ✅, so **no conclusion changed** — but **I copied `$1.24` into five documents without re-deriving it, because it came out of a check.** ⚠️ **A check's message is not evidence** — the same rule that caught the blind `check:copy` and the hand-typed translation list, and here it was *inside* the tool I had just written to prevent that class. Fixed: the check now computes the **weighted** figure, names the naive one alongside it for contrast, and ⚠️ **states plainly that the average line is DISCLOSURE, not independent proof — because a weighted mean of values all ≥ floor cannot fall below it.** Fault-proved: pushing the 10,000 to $11.00 turns the floor **and** the average red together, exactly as that note claims ✅. A fixed-input control proves the two formulas are genuinely different quantities. **All five docs corrected from `$1.24` to `$1.22`; the ticket carries a correction comment.** `check:credits` is now **10 checks**.

### 12.29 · SCRUM-100: the 500 tier is retired, and the badge was painting behind its own row (2026-10-10)

**The PM, twice:** *"we should not offer the 500 credits option just offer the 4 left"* and *"fix the Z arrangement, now the best value label is behind the offering."*

**1 · The 500 is gone.** ⚠️ **Retiring it moved NOTHING else** — the premium is indexed from the **LARGEST** bundle, not counted up from the smallest, so the four survivors keep their exact rates: 1,000 **$1.26** · 3,000 **$3.72** · 6,000 **$7.32** · 10,000 **$12.00**. ✅ It also retires the one price that **could not have been sold**: **$0.64 sits below Google Play's and the App Store's ~$0.99 minimum**, and the cheapest bundle is now $1.26 — so that open caveat from §12.28 is **closed by the removal**, not by a decision. ⚠️ **The row pitch went 82 → 100** so four rows keep the five-row footprint: dropping a row at the old pitch would have re-opened the *"too empty"* hole the PM had already reported once. Weighted average **$1.22**, above the $1.19 floor. ✅ Verified against the frozen manifest: 4 rows, exact prices, badge = formula winner, **no leftover 500 layers**.

**2 · ⚠️ THE BADGE WAS BEHIND ITS ROW — and no check of mine could see it.** The `BEST VALUE` pill was **created on the old 1,000 row** and later **renamed** onto the 10,000 row. ⚠️ **Renaming a shape does not change its paint order**, so it stayed *before* the row in the parent's children and the row rect painted over it. My checks covered bounds, ink fit and collisions — ⚠️ **never z-order between a badge and the thing it labels.** The PM's eye caught what six gates could not: this is the same shape of blind spot as `check:contrast` not reaching Penpot (§12.14), one layer up.
✅ **Fixed into a BAND, not "to front":** the badge must paint **in front of its own row** but **under a confirm-board scrim** — ⚠️ `bringToFront()` would have lifted it over the scrim and re-created the very z-bug I had already fixed once in §12.27. Final indices, verified per board: row rect **27** · row last **29** · badge bg **30** · badge text **31** · scrim **33** ✅.
⚠️ **Three Penpot traps, now written into the sweep header:** **(a)** ⚠️ `parent.children.indexOf(shape)` returns **-1** — the children proxy does not match a wrapped shape; read **`parentIndex`** instead (my first sweep reported `-1` for every row and I nearly read that as "carries no ordering information"); **(b)** ⚠️ `setParentIndex(N)` lands a **forward-moved** shape at **N+1**, so nudge with `bringForward`/`sendBackward` and **read back** — my first attempt put the badge text at **z33, above the scrim**, and the read-back caught it before it shipped; **(c)** never fix z with `bringToFront()` on a board that has a scrim. ✅ The **sweep** (`penpot-sweeps/credits-best-value.js`) now asserts all three z facts **and** the credit-weighted average — ✅ **it is the only thing that can see them, because CI cannot reach Penpot.** ✅ **A real call confirmed all four boards.**

**3 · ⚠️ AND MY OWN CONTROL FAILED LOUDLY — correctly.** With the 500 gone, the gate's premium control (which **hard-coded** `credits === 500`) mutated **nothing**, so the ladder came back unbroken and the control went **RED**: *"control: undercutting the SMALLEST bundle breaks the premium"* **failed**. ✅ **That is a control doing its job** — it refused to pass vacuously once the data it named disappeared. ⚠️ **A hard-coded control stops biting the moment its subject goes away, which is the quiet version of a check that cannot fail.** Both controls are now **data-derived** (the smallest bundle by sort, undercut by one cent per 1,000 below its neighbour's rate; **+1¢** on the second-largest for the rule) so they survive any future ladder. ✅ Re-fault-tested after the change: **10/10 green, full suite 16 gates, exit 0.**

**US$0.00 / S$0.00.** No paid work. ⚠️ **One item still open, unchanged from §12.28:** doc 10 §3's `$1.55/1,000` now describes the **ceiling**, not what anyone pays.

### 12.30 · SCRUM-100: prices rounded to the nearest 5¢ — and a verifier that passed a backwards shelf (2026-10-10)

**The PM:** *"can you round the prices to 5cents I personally just dont like it so round to the nearest multiple of 5cents."* ✅ Applied — the **exact** price from the ladder rule is now rounded to the **nearest 5¢**:

| Bundle | exact | **rounded** | per 1,000 |
|---|---|---|---|
| 1,000 | $1.26 | **$1.25** | 1.250 |
| 3,000 | $3.72 | **$3.70** | 1.233 |
| 6,000 | $7.32 | **$7.30** | 1.217 |
| **10,000** | $12.00 | **$12.00** | **1.200** ← cheapest |

⚠️ **Why this was not cosmetic: 5¢ rounding moves the SMALL bundle's rate most.** One cent on 1,000 credits is a **whole cent per 1,000**, so the 1,000 bundle's rate fell 1.260 → **1.250**, while the 10,000 did not move at all. **Rounding is the one step that could invert the premium** — it does not here (`1.250 > 1.233 > 1.217 > 1.200`, still strictly falling as the bundle grows ✅), but the gate now **asserts the premium on the ROUNDED prices, not on the rule's ideal**, so a future rounding change cannot slip past it.

⚠️⚠️ **AND I INVERTED THE LADDER ON THE FIRST ATTEMPT — while my own verifier reported it GREEN.** I wrote the pricing loop over an **ascending** array, which handed the **base rate to the 1,000** and the premium to the **10,000**: it wrote `$1.20 / $3.65 / $7.45 / $12.60` to all four boards — a shelf where **the biggest bundle was the worst value and the badge sat on it**. ⚠️ **My verifier then asserted "the rates ascend as credits ascend" — the exact inverse of the rule** — so it printed `premiumSurvived: true` over a backwards shelf. It was **a check that could not fail the right way**, which is the **seventh sighting of this session's one recurring class** — and the most dangerous form, because the output looked *positive*.
✅ **Caught in the same turn**, by re-reading the numbers rather than the verdict: `1000: $1.26 -> $1.20` is self-evidently wrong (the 1,000 can never be the cheapest credit). ✅ Corrected with the index taken **from the largest** and the assertion **pointed at the requirement** — *as credits increase, the rate per 1,000 must FALL* — then re-read from the boards: ✅ all four prices correct, ✅ all multiples of 5¢, ✅ premium holds, ✅ badge agrees with the formula. ⚠️ **Penpot version `S38t` holds the inverted shelf — build from `S38t2` or later.**

⚠️ **`check:credits` is now 12 checks** (the rule now includes the rounding step; a new assertion that **every price is a multiple of 5¢**; and a third control for the grid). Fault-tested: **$1.26 → both the rule and the grid go red** · **the 1,000 undercut to $1.10 → four checks red, including the premium** · restored green · full suite **16 steps, exit 0**. Weighted average **$1.21/1,000**, above the $1.19 floor. ⚠️ And noted in the manifest: **a multiple of 5¢ is a DISPLAY convention, not an app-store tier** — Play and the App Store sell in fixed price points (≈$0.99/$1.49/$1.99), so these snap again when IAP lands.



**The PM:** *"what is the real best value option now. The BEST VALUE Label should be truthful… should be formulaic even in future price adjustments and should truly reflect which IS the BEST VALUE."*

⚠️ **THE HONEST ANSWER WAS THAT THERE IS NO UNIQUE BEST VALUE.** The ladder is linear at the locked rate, so **four bundles tie at exactly $1.55/1,000** (1,000 · 3,000 · 6,000 · 10,000) and **the 500 is the only bundle WORSE than the rate** — **$1.56/1,000, because 155¢ × 500 = 77.5¢ rounds UP**. So a lone `BEST VALUE` on the 1,000 row was **a tie-break's answer, not a fact** — ⚠️ **and a hand-placed label survives a price change by becoming a lie, silently.**

**So the label became a formula:**
```
perCredit(b) = price(b) / credits(b)
bestRate     = min(perCredit)                   ← "best value" = cheapest credit
winner       = bestRate, then SMALLEST credits  ← the documented tie-break
```
The tie-break (best rate for the **least outlay**) is **one line to flip** (`bestValueTieBreak`) and **the formula does not change** — nothing in it hard-codes 1,000.

**✅ New gate `check:credits` (7 checks) — the 16th gate.** `design-system/credits-ladder.json` freezes the shelf **as drawn**, the same pattern as `penpot-pairs.json`, because **CI cannot reach Penpot**. ⚠️ **Fault-tested four ways, and the third is the point:** baseline ✓7 · badge moved off the winner ✗ *("formula says 1000 … the file says 3000")* · ⚠️ **a LEGAL discount — 10,000 to $13.00 — with the badge left behind ✗ ("formula says 10000 … the file says 1000")** · a bundle below the $1.19 floor ✗2 · restored ✓7. ⚠️⚠️ **A permitted price change now MOVES the best value and the build FAILS until the label follows it.** The rule is also written into each board as **plugin data**, and `penpot-sweeps/credits-best-value.js` recomputes and prints the manifest after any price change. ✅ **Verified live: the drawn badge IS the formula's winner on all four boards, and the average holds the floor.**

⚠️ **AND I FIXED A DEFECT IN MY OWN GATE BEFORE TRUSTING IT.** The first version asserted *"every bundle is priced AT the locked rate"* — which would have **blocked the very volume discount doc 10 explicitly permits**. It now asserts *"never above the rate, never below the floor"*, with a 1-cent rounding tolerance for the 500. ⚠️ **A gate that forbids a legal move is the same class of harm as a gate that permits an illegal one** — and this one would have been *fault-tested green*, because my fault tests only broke things toward failure.

⚠️ **The decision this leaves:** a single *factual* winner needs a **volume discount**, which doc 10 permits **down to the $1.19 floor** (the 10,000 bundle at **$11.90** wins outright). That is a **pricing** decision, not a labelling one, and it has not been made — but when it is, the gate says which row to move and **nothing else needs editing**.



**The PM:** *"after removing the offerings from the credits page now its too empty. can you re-design the whole thing, do not follow the decorations store or offering store design."*

⚠️ **Why the old layout failed once the art went: it was a product grid with no product.** Cards need illustrations; a credit balance is not a product. Removing the offering art left empty boxes — **the layout was wrong for the content, not merely missing pictures.**

**The new page (all four boards, versions `S38k`–`S38o`):** a **gold-stroked hero panel** carrying `CREDITS BALANCE / 1,750 / ≈ 11 offerings`, then a **`Buy credits` price list** — five rows of `N credits` → `≈ N offerings` → price, with a `BEST VALUE` badge overlapping the 1,000-credit row's edge, then the relation note. Header (back · title · cash chip · switcher) unchanged. ⚠️ **A price list, not a grid, because buying credits *is* a price list** — and the balance is the **hero** rather than one card among five.

⚠️ **Everything came from the file.** Styling is **copied from the file's own shapes** (panel `#fbf7ee`, ink `2.5` stroke, `r14`, the gold `#d4af37`). ⚠️ **And the build caught a styling bug in itself:** the first pass inherited **`Noto Serif SC` for everything**, because that is the *title* face — **this file uses `sourcesanspro` for data and labels and the serif only for display**, so all data is `sourcesanspro` and **only the hero numeral keeps the serif**. ⚠️ **The `≈ N offerings` figures are ARITHMETIC, not invention** — derived from the locked **150 credits per offering**: 500→3 · 1,000→6 · 3,000→20 · 6,000→40 · 10,000→66. ⚠️ **Prices stay `TBD` except the locked one**; doc 10 pins **$1.55 / 1,000** and nothing else, so the other four rows keep their placeholder rather than a number I made up.

⚠️ **FOUR DEFECTS THE BUILD CAUGHT IN ITSELF, and each is a repeat of a class from this session:**
1. **The credits balance appeared twice** — the header chip *and* the hero. ⚠️ The chip is gone; the hero owns the balance, and the header keeps only **Cash**.
2. ⚠️ **`toLocaleString` silently produced `1000`** — the plugin runtime has **no ICU**. Separators are now formatted by hand; every board reads `1,000 / 3,000 / 6,000 / 10,000`. ⚠️ *A formatting call that degrades silently is the same failure shape as a gate that cannot fail.*
3. ⚠️ **An orphaned empty pill survived on three boards** — ZH names its chip layers differently, so a **name-based** removal missed the background. Found by **comparing pill rects against labels in the chip band** (geometry, not names).
4. ⚠️⚠️ **On the confirm boards the new content was appended ABOVE the scrim**, which would have drawn the rows over the confirm dialog. Scrim + six sheet layers restacked, **verified by index: every row sits below the scrim**.

✅ **Structurally verified on all four boards:** nothing outside the board bounds; every text's ink fits its box; no row collides with the hero, the section label or the note; the confirm sheet is above the content. ⚠️ **Stated plainly: I cannot see images, so the aesthetic judgement is the PM's.** The board exports to a 390×844 PNG and the geometry above is what can be proved. ⚠️ Unchanged: the credit bundles other than $1.55 still read `TBD`, and the offering illustrations stay hidden — ⚠️ **the new design needs no illustration at all, which is the point.**



**The PM, on the page I had just built:** *"9e should not have offerings at all. It should be just Credits and their cash value. Emphasize on the credits. You can show the relation to how much offerings they can buy, but offerings should not be the focus."*

⚠️ **The leftover offerings were not in the copy. They were the ARTWORK and the layer names.** Five **visible art groups per board** — `art · Cash Bundle` · `art · House` · `art · Phone` · `art · Gold Bar` · `art · wealth bundle (ingots)` — i.e. **the cards were illustrated with the offerings they buy**, which is precisely "offerings are the focus". Plus **8 stale `(bg)` layer names per board** (`card · Cash Bundle cash (bg)`, `card · Gold Bar points (bg)`…) and a **full-card 165×150 `card · House owned (bg)` overlay** cloned from the store's House card.

⚠️ **The `(bg)` rename was done by GEOMETRY, not by guesswork** — each price pair was matched to the card it sits with (every pairing landed within **41–49 px**, consistently across all four boards). Guessing the order would have mis-assigned three of four pairs.

⚠️ **AND THE `House owned (bg)` RECT NEEDED A CHECK BEFORE HIDING IT.** At 165×150 it is **exactly card-sized**, so it could have been the *card's own background* rather than an "owned" badge — hiding the background would have broken the card. Measuring it against its siblings settled it: the card backgrounds **already existed under credit-numbered names** (`card · 500 (bg)` · `card · 3000 (bg)` · `card · 6000 (bg)` · `card · 10000 (bg)`), so the 165×150 duplicate is a **state overlay** ✅ safe to hide — and ⚠️ **those existing names are themselves evidence that the page was designed as a credits page all along**, which is why the `9c`/`9d` Credits tab pointed at it (§12.24).

⚠️ **THE UNIT CHANGE, and it answers the open question from §12.24:** `about 6 photos` → **`about 6 offerings`** (ZH `约 6 次拍摄` → **`约 6 次供品`**), likewise `≈3 / ≈20 / ≈66`. ⚠️ **That was the "photo counts are wrong" report:** the relation was being counted in photos when the thing a credit buys is an **offering**.

⚠️ **And the Store Points chip had to go.** Doc 10's invariant is *"credits ← money + deliberate grants ONLY"* — **credits cannot be bought with Store Points**, so a Store Points balance on a credits *purchase* page advertises a payment route that does not exist. It is now the **cash** chip: **Credits + Cash**, which is exactly "credits and their cash value".

✅ **Verified on all four boards:** card titles are credit amounts only (`1,000 / 500 / 3,000 / 6,000 / 10,000`, and `点数` in ZH); **zero visible offering names and zero visible offering art**; the brief layer-name clash the rename created is fixed (`card · 6000 owned (bg, hidden)`); 24 layers hidden, 40 renamed, versions `S38h`–`S38j`.

⚠️ **What this needs next, and it is not a naming job: the five hidden art slots are empty.** The cards now show credits + their cash value on their own, as asked — **but they need credit-token artwork** to replace the offering illustrations. ⚠️ **Also still open:** the non-featured bundles read **`price TBD`** — and the price shows **twice** per card (the `meta` line and the cash chip), both placeholder; doc 10 pins only `$1.55/1,000`, so the rest is not derivable and has not been invented.



**The PM answered all three (`SCRUM-99`), and `SCRUM-100` did not revert.**

**(1) House** — *"use 楼房"*: `祖屋 → 楼房` on `8c` · `8 Collection` · `2e`, `Family House → House` on `8 Collection`, layers renamed. Store, Collection, History and the picker now all read **`House` / `楼房`** ✅ — the pairing the icon spec (*"big modern house"*) argues for. **(2) Currencies** — *"积分 = 商店点数 · 点数 = 点数"*: **Store Points is 积分 everywhere; 点数 means credits only.** ⚠️ The sweep caught **seven more than I had found**, on `ZH · 7c`, where every decoration card was priced in 点数.

⚠️ **(3) The decision that mattered — and it proved I had broken a working screen.** The PM pointed out the Daily gift page is **orphaned** (wire it from the Home streak) and that the **Credits page is missing** from the Credits tab. ⚠️ **It was not missing — board `9` WAS the Credits page, and my `S38a` conversion had turned it into an offerings store.** The evidence was in the **interaction destinations**, which I had never read:

* **`9c`/`9d`'s `Credits` tab already pointed at board `9`** ✅ → board 9 was the Credits page, which is exactly why the PM found it missing after I changed it.
* **`EN · 9 / switcher · Decorations` was labelled `Daily gift` and correctly linked to `9c`** ⚠️ → the store screen carried a `[Daily gift | Credits]` switcher whose **labels and links were right**; only the **layer names** were stale. ⚠️ **In `S38a` I "fixed" the labels to `Offerings/Decorations` — I trusted the layer names and broke a correct link.**
* **`EN · 9 / btn · back → EN · 7 Store`** ✅ → board 9 is also the offerings purchase screen, so **both readings were true** and both were needed.

⚠️ **THE TWO LESSONS, AND THEY ARE MIRRORS.** With the offering name, **the board was right and the code was stale** — I had it backwards until the changelog said so. With the switcher, **the labels were right and the LAYER NAMES were stale** — I trusted the names and inverted a correct link. ⚠️ **A layer name is not evidence about the label; the interaction destination is.** Reading the 1,333 existing interactions before editing would have prevented both.

**✅ Done (`S38d`–`S38g`):** ⚠️ **the Credits page CREATED** — `EN · 9e Credits` · `ZH · 9e 点数` + `EN · 9f Credits · confirm` · `ZH · 9f 点数 · 确认`, cloned from `9`/`9b` with the **credits content restored verbatim from the board's own pre-conversion text** (nothing invented), placed on the file's real row pattern (EN `180+1840n`, ZH `1100+1840n`) with **no collisions**. `9c`/`9d`'s Credits tab re-pointed to it. ⚠️ **The orphan is fixed: Daily gift's `inbound` went `2 → 36`** — **all 34 Home streak layers** (`panel · streak flame` + `panel · streak label`, EN+ZH) now navigate to `9c`. ⚠️ **And two more wrong links fell out of the same audit:** the offerings store's `Decorations` tab pointed at **Daily gift** → now `7b`; Daily gift's back button pointed at the **offerings store** → now **Home**. ⚠️ **Board names renamed off "credits"** (`EN · 9 Cash shop / credits` → **`EN · 9 Buy offerings`**, `ZH · 9 商店 / 点数充值` → **`ZH · 9 购买供品`**) — ⚠️ **those names are what made the page look missing in the first place.** ✅ **`doc 10 §3` stands unchanged**: the Credits page *is* its `$1.55/1,000` cash shop.

⚠️ **Verified:** no dead ends — Home **—streak→** `9c` **—Credits→** `9e` **—card→** `9f`; and `9` **—card→** `9b`, its `Decorations` tab → `7b`. ⚠️ **Two gaps recorded, not hidden:** the Credits page's value lines still read **`≈20 photos`** — the board's own text, restored verbatim, ⚠️ **and photo counts are the thing that was reported wrong**, so it is flagged for confirmation; and the non-featured credit bundles still read **`price TBD`** (doc 10 pins only `$1.55/1,000`).



**The report.** *"In the shop EN-9 and ZH-9 we are using the number of credits instead of the name of the offerings as the title of the offerings, and on the same pages we are using number of photos in the yellow option — which is wrong. Standardize to the same design as the decorations. There should be no 'Credits' for Buying offerings; 'Credits' should only be for Making offerings."*

⚠️ **Board `9` was a credits shop wearing an offerings-store title.** `hud · screen title = Buy offerings`, yet every card's **title was a credit amount** (`1,000 credits` · `500 credits` · `3,000 credits` …), every price read **`price TBD`**, the value slot on the yellow card showed **photo counts** (`6 photos` · `≈20 photos` · `≈66 photos`), and the balance chip was **`Credits 1,750`** with **no cash chip at all**. ⚠️ **And board `7 Store` already did it right** — offering names, `base 480/960/1,440/720`, `$X.XX` + `NNN pts`, both balance chips. **So the fix was to make `9`/`9b` behave like `7`/`7b`/`7e`** — a copy, not a redesign.

**Done — 104 edits on `9` + `9b` (EN and ZH), versions `S38a`/`S38b`:** titles are offering names; prices are cash + Store Points; ⚠️ **the photo counts are gone** from the yellow option; the credits chip became the **cash** chip (layer renamed too); the credits-framed intro and note were replaced with the store's cash/points copy; the switcher was restored from stale `Daily gift / Credits` labels to `Offerings / Decorations`. ✅ **Verified: 84 layers measure byte-identical in ink AND box to the board each value was copied from** — the offerings store is now *literally* the decorations-store design, with zero reflow. **0 credits or photo mentions remain.**

⚠️ **The stale name, found while doing it.** The boards said **`Cash Bundle`** — which is the **old** name. The README changelog (2026-09-25, the icon redraw) records *"**Cash Bundle → joss-paper stack** (foil square + tie), Gold Bar → an LBMA-tapered block, House → big modern house, Phone → a real smartphone"*. **The boards were drawn before that rename**, so they were stale and the catalogue's `Joss Paper Stack` was correct. **5 visible names fixed** + **22 layer names** (`card · Cash Bundle *` → `card · Joss Paper Stack *`, both languages) so future sweeps match by layer name. ⚠️ **The generalisable lesson: when a board and the code disagree, do not assume the board is newer — check the changelog. I had it backwards until the changelog said otherwise.**

**⚠️ Three questions the boards cannot settle, filed as `SCRUM-99` (a `🎯 Decide:` ticket):**

1. **The House is four-way inconsistent** — `House` (`7 Store` · `8c` · `2e`) vs `Family House` (`8 Collection`); `楼房` (`7 Store`) vs `祖屋` (`8` · `8c` · `2e`) — and they **pair up wrongly across languages** (`House` beside `祖屋`). ⚠️ **Evidence points both ways**: the icon spec says the item became a *"big modern house"* (→ `House / 楼房`), but the **Collection** pairs `Family House / 祖屋` and ZH says 祖屋 on 3 of 4 boards.
2. ⚠️ **`点数` means BOTH currencies in 中文** — **Store Points** on `7d`/`7e` (`1,000 点数`, `商店点数 1,480`) and **credits** on `3c`/`9c`/`9d` (`点数已退回`, `点数 1,750`), while `5b` · `7 Store` · `9b` use **`积分`** for Store Points. A reader cannot tell the two apart. Doc 10's own UX copy uses 点数 for *credits*, so `积分 = Store Points · 点数 = credits` is the doc-aligned reading (4 layers change).
3. ⚠️⚠️ **Where are credits BOUGHT?** **Doc 10 §3 says `photo_credits in: cash shop ($1.55/1,000)`** — and README 2026-09-26 records it as **locked**. **Board `9` *was* that shop.** Converting it to an offerings store means **the spec'd credit source has no screen**: either (a) credits become grant-only (starter 2,000 + sign-in 150/day) and **doc 10 §3 + its runway arithmetic must be updated**, or (b) the cash shop stays and **this board-9 work reverts**. ⚠️ **I am not choosing (a) merely because I implemented it** — that is the "decision recorded as unmade" this project keeps catching.

⚠️ **Also recorded, not fixed:** the board *names* (`EN · 9 Cash shop / credits` · `ZH · 9 商店 / 点数充值` = *"store / point top-up"*) are now stale; and `9`/`9b` have **no `card · House owned` state** where `7 Store` does, so the fourth card shows a name and a base value with **no price and no owned tag**.



**The sweep, done from the vendored table rather than from memory.** `SCRUM-95` had already burned on a hand-typed traditional list that missed 13 characters, so this time the check was **derived from the vendored OpenCC table** (`src/lib/zh-script.ts`, 2,965 pairs): dump the **distinct characters** used across every ZH board text (`1364 layers`), intersect, convert the hits.

**Exactly 6 traditional characters were present** — `誠 → 诚` · `對 → 对` · `準 → 准` · `邊 → 边` · `拋 → 抛` · `鍾 → 钟` — on **15 layers across 6 boards** (`4 Burn` · `4b` · `4s` · `5 Reward` · `5b` · `7b`). Converted at version **`S37i`**, then re-dumped and re-intersected: **0 remaining.** ⚠️ All are **1:1 substitutions**, so the strings are identical in length — **a reflow is impossible**, which is why this one needs no ink comparison.

⚠️ **My own hand-typed attempt was wrong twice, in public.** It **missed `拋`** — so `上滑對準火心拋入` is traditional in **four** characters, not two — and it **invented five false positives** (`分` · `身` · `馗` · `擦` · `虔`, all **identical in both scripts**). Built from a remembered list, the scan reported **58 hits of which ~4 were real.** ⚠️ **That is `SCRUM-95`'s missed-13 reproduced one session later on a different surface** — the lesson is not "be careful", it is **do not hand-type the reference set; load it**.

⚠️ **AND A REAL LIMITATION OF THE `SCRUM-98` METHOD, found here and recorded rather than quietly repaired: copy-from-a-twin copies the twin's SCRIPT too.** `ZH · 4 Burn / 焚烧` was **traditional**, so copying its strings into the untranslated `4b`/`4s` clones **propagated `對準火心 —` and `虔誠 ×1.5` into them** — those two boards read traditional where they had read **English**. Net still an improvement, but **not script-clean by construction**; fixed by this sweep. ⚠️ **The generalisation: a twin can pass the same-state test and still be wrong on another axis — script, terminology, currency. Same-state proves the state, not the quality.**

---

### 12.21 · SCRUM-98: `ZH · 1g` was an untranslated clone, and "at least" was right — 24 boards (2026-10-10)

**The report.** *"Zh-1g is still bilingual at least."* ⚠️ **`ZH · 1g 首页 / 离线` was not bilingual — it was an untranslated clone of its EN board.** Ten strings were pure English (`Shrine` · `League` · `Profile` · `Store` · `TRIBUTE POINTS` · `12-day streak` · `Your altar is empty — tap ＋ to add a tablet.` · `Offer something meaningful, once a day` · `Make an Offering` · `Everything here is customizable`), with only the offline banner in Chinese. And *"at least"* was correct: **24 ZH boards, 107 strings.**

**The blind spot is the same one, again.** `check:copy` (SCRUM-97) reads the repo; **CI cannot reach Penpot**, so a design board is invisible to it — the identical conclusion `SCRUM-93` reached for contrast. ⚠️ **This is the third time in one session that a reviewer's eye found what a gate could not see**, which is the honest state of the design file rather than a gap in the code gates.

**The method, and the trap it avoided.** Every English string was looked up against a **twin** — a same-named layer on a sibling ZH board carrying Chinese — and **95 of 107 had one**, so the fix was a **copy, not new copy**. ⚠️ **But a twin was accepted only when its own EN counterpart carries the identical English**, because **layer names alone are not enough**: the `1` and `1a` boards carry *different* Chinese under the same `hint · cta` name (`每日供奉一件有意义之物` vs `从这里开始 — 安放第一座牌位`), so a name-only match could have lifted the **first-run** string onto the **offline** board. Strings failing that test were **skipped and reported, never guessed.**

**Done:** `ZH · 1g` (10 strings, version `S37f`) + **88 strings across 13 boards** (version `S37g`) = **98 strings, 14 boards**.

**✅ Verified for `1g`, against its twin rather than a heuristic.** 17 layers compared with `ZH · 1 Home / 首页`: **all characters match, all ink matches (identical width×height), zero Latin text remains.** ⚠️ The first check I wrote flagged four layers as wrapping at a `inkH > 0.9 × boxH` threshold — **that was my metric being wrong** (one 12 px line inks ~16.5 in an 18 px box), not a defect, and it was replaced by the comparison that actually means something: **the clone must equal the good board.**

✅ **Verified — and the caveat is closed.** The ink/wrap comparison was completed for `1g` (**17/17: characters AND ink identical to its twin, zero Latin left**), then properly across **924 layer-pairs — every CJK layer on a ZH board against the same-named layer on its EN counterpart: 888 roughly equal · 34 MORE COMPACT (Chinese is shorter) · only 2 taller, neither a defect.** One carries an explicit `\n` (`三千年的心意，\n未曾改变。` — deliberately two lines, and **not one of my edits**); the other is a **~3 px** delta on a 4-character sheet title. ⚠️ **Zero wraps were introduced by the 98 substitutions.** ⚠️ Recorded but not a defect: **188 sub-pixel box overshoots on ZH and 194 on EN** — the file's house style in **both** languages. ⚠️ Stated gap: **101 CJK layers have no same-named EN counterpart**, so they were not compared. ⚠️ **And a trap to remember: `textBounds` is STALE within the call that sets `characters`** — the first re-measure reported `供品` at the *English* "Offerings" width (51.2), which would have manufactured a reflow that did not exist. **Read bounds in a SUBSEQUENT call.**

⚠️ **The residue was MY bug, not the file — the second correction in this entry.** The 6 strings I first reported as *"real defects with NO twin"* **have twins** (`供品` · `装饰` · `没有实物？选一件`, at the **same layer names**). ⚠️ **My same-state guard failed CLOSED on a bug**: the token→board map indexed **ZH and EN boards into one lookup**, so when a ZH board was indexed first under a token it was compared **against itself as if it were the EN board** — the check rejected a legitimate twin and I reported "no twin exists". ⚠️ **It looked exactly like principled caution; it was a defect** — the same class as the blind `check:copy` and the hand-typed translation list: *a check that fails the wrong way and reads as diligence*. Redone with explicit board/layer pairs and the **real** EN names (`EN · 7c Store · Decorations (more)` · `EN · 2 Capture`), which **prove the same state** — those boards say **"Offerings"** · **"Decorations"** · **"No object? Choose one"**, precisely the strings replaced. ✅ All 6 now measure **byte-identical to their twins INCLUDING box geometry** (`供品`/`装饰` 27×17.6 in a **171×33** box · `没有实物？选一件` 112×15.3 in a **174×27** box). **Version `S37h` → 104 strings / 14 boards.** ⚠️ **Left for a human:** `Xiao Chen` (`ZH · 0e7`) — a *demo clan name*, so `陈氏` would read better on a 中文 board, but the file's convention is **not** to localise clan names: **flagged, not changed**.

**✅ Legitimate Latin, recorded so a future sweep does not mangle it:** the invite codes (`GX7K-2M4P` · `GX7K-9Z9Z`), `AR` in the app mark, **`Tan Family`** (the clan name, deliberately un-localised and already asserted as such on the `0e3`/`1h` boards), and `EN` in the language row. ⚠️ **`Xiao Chen`** (`ZH · 0e7`) is flagged, not changed — a *demo clan name*, so `陈氏` would read better on a 中文 board, but the file's convention is not to localise clan names.



**Found by the reviewer, not by a gate.** *"Some Chinese panels which are marked zh still have English labels in the buttons and titles."* At that moment `tsc`, `check:lib` (382 checks) and `check:contrast` were **all green**. The lesson is the project's oldest one in a new costume: **the gates only see what they were built to see.**

**Three causes, each invisible to a different gate.**

1. ⚠️ **`burn.tsx` and `capture.tsx` did not import `t` at all.** 18 literals across four screens, several **bilingual** — `开始 · Begin`, `确认 · Confirm`, `上滑对准火心抛入 · Swipe up & aim for the heart`. So a 中文 panel showed **English* and an EN panel showed **Chinese**: the worst of both.
2. ⚠️ **Four sites rendered `{value.zh} {value.en}` — BOTH languages, in EVERY locale.** `burn.tsx`, `reward.tsx` ×2, `index.tsx`. This is not a translation gap but a **missing concept**: there was no supported way to read a bilingual `{ en, zh }` value in the active locale. Fixed with `localized()` in `i18n.ts`, which reads the locale **at call time** so a `setLocale` re-renders correctly.
3. ⚠️ **The catalogue had no Chinese at all.** `OFFERINGS[].name` was `{ en }` only — the five store items had no `zh`, so `localized(o.name)` returned English on a 中文 panel. **This one was found by a new assertion, not by the report** — and it is the argument for writing the assertion even when you think you know the scope.

**⚠️⚠️ The most transferable part: my first copy gate was BLIND and reported a clean pass.** It skipped any line containing `style=` — which is nearly **every JSX line**, since `style={styles.x}` is on almost all of them. So the fault test I ran (hardcoding `Swipe up and aim for the heart` back into `burn.tsx`) was skipped and the gate printed **✓ all 3 copy checks passed** over the defect it had just been handed. It was caught only because the fault test produced **no failure output**, which is not what a working gate looks like. The fix strips non-copy attribute **values** rather than skipping **lines**, and the gate now carries a **positive control that runs every time** — the detector must fire on a synthetic literal and a synthetic bilingual line, and stay quiet on a localised line and a `testID`-only line. **A blind gate is worse than no gate: it manufactures confidence.**

**The gate is wired, not just written.** `check:copy` (`src/lib/checks/copy.ts`) is in `npm run check` **and** in a new `ci.yml` step — the same discipline `SCRUM-93` forced on `check:contrast`, and the same trap: a gate that is not run is not a gate.

**Copy provenance, kept honest.** The 中文 for the ritual screens is taken **verbatim from the design boards where they carry it** (`上滑对准火心抛入` · `未中火心 · 供品回到您手中——未失未得。` · `重投最高至虔诚 ×1.5 —— 永不为正中 ×2.0。` · `三次已尽。` · `再次投掷` · `功德点`); **the remainder is new copy** written for this fix and listed in the PR. The five store names come from `ZH · 7 Store / 商店` (`金银纸 · 金条 · 手机 · 楼房 · 财富套装`), matched **by name, not by base value** — because the board's metas (`Gold Bar 基础 960`) **disagree with doc 10's prices**, which is a pre-existing drift now recorded in `SCRUM-96` along with two more: the board says **"Cash Bundle"** where the catalogue says *"Joss Paper Stack"*, and the House is **楼房** in the store but **祖屋** in the collection.

**One exemption, printed rather than silent.** `src/app/index.tsx` is the `SCRUM-53` scaffold and its prose documents the *numbers* for a reviewer; localising developer documentation is wasted work. Its **controls** are localised, and rule 2 will cover the file the moment it leaves the exemption list — the gate prints the exemption on every run so it cannot pass unnoticed.

**Verified.** `npm run check` **exit 0** (15 gates) · `check:lib` **382** (section 16 asserts the 21 `zh` strings carry **no Latin text** *and* exercises `localized()` across locales) · `check:copy` **7**. **Fault-tested red three ways, restored byte-identical:** a hardcoded literal, the both-languages pattern, and a `zh` string made English. ⚠️ **Not verified on glass** — that rides on `SCRUM-88`, because no device has been delivered.



**The decision.** PM: *"Simplified Chinese. Has a significant larger market."* That closes option **B** of the three `SCRUM-95` offered. ⚠️ **It was a cultural call, not an engineering one** — the audience is Chinese-reading families in the 40–50s diaspora band, Singapore is officially simplified but has a real traditional-using segment, and `AGENTS.md` calls cultural sensitivity non-negotiable. It had sat **untracked** since S31, visible only as an `⚠️ TRADITIONAL` comment in `i18n.ts` and a line in the handover.

**What moved.** The whole `zh` table **at once** — a partial flip was the thing `SCRUM-92` had refused to do, because a pill in simplified beside traditional neighbours is a **mixed-script screen**, worse than either consistent choice. The sweep then went wider than the ticket expected: the ZH copy also lives in `app/burn.tsx`, `domain/aim.ts` (the band labels), `domain/catalogue.ts` and `domain/quota.ts` — **11 files, 24 lines**, plus `i18n.ts`.

**⚠️⚠️ The most transferable finding: my first conversion was done with a hand-typed list of ~80 traditional forms, and my check of it was worthless.** The list silently missed **`來 · 碼 · 設 · 誠 · 邊 · 輸 · 線 · 內 · 歡 · 錯 · 維 · 機 · 問`** — the output shipped `家人发來了连结` and `設为长老`. Worse, the verification I wrote **grepped only for the characters the list already contained**, so it was structurally incapable of finding a miss: it reported "✅ no traditional character remains" over a table containing thirteen. **This is the same failure as the "12/12" migration count and the `check:contrast` blind spot — a check that cannot fail the right way.**

The fix was to stop authoring the mapping and **use an authoritative one**: **OpenCC's `TSCharacters.txt`** (Apache-2.0, ~5,000 entries), whose first pass immediately converted the 14 characters the hand list had missed. It is now vendored as two positionally-paired strings in **`src/lib/zh-script.ts`** (2,965 pairs, ~9 KB) with its source and licence in the header — so the **repo carries the means to redo the conversion**, and the guard is data, not opinion.

**⚠️ Character-level is not word-level, and the spec caught what the tool could not.** A character pass produces `连结` and `身分`; the correct simplified is **`链接`** and **`身份`**. Both were caught **by cross-checking doc 15 §8's copy table (C2/C10) and the `ZH · 0e9` board** — the spec was right and the conversion was wrong. Two hand fixes, and the lesson: *a converter proves characters; the spec proves wording.*

**The guard.** `check:lib` **section 15** asserts no shipping ZH string carries a traditional character — the `zh` messages, the four band labels, the quota copy, the catalogue names — plus the two word-level cases and a dictionary-size floor so a truncated data table fails loudly. **Fault-tested red twice, restored byte-identical:** `role_head → 族長` (2 failures) and `链接 → 连结` (1 failure, the word-level guard). `check:lib` **321 → 335**.

✅ **And it closes `SCRUM-92` AC 5 without touching a line of it**: the pill returns `ROLE_LABEL_KEY.head` = `role_head`, so the moment the table says **`族长`** the pill matches its board — which is exactly why the key was used instead of a hardcoded string.

⚠️ **Two corrections recorded rather than glossed.** First, my own `SCRUM-95` comment claimed *"all four S36 ZH design boards are simplified"* — they are **mostly**, and **7 strings are still traditional** (`虔誠 · 擦邊 · 對準 · 鍾馗像`), with the simplified forms sitting on *other* boards, so the file contradicts itself. Filed as **`SCRUM-96`**, and ⚠️ **its sweep is INCOMPLETE because the Penpot plugin tab was unreachable** — the ticket says so rather than implying a full pass. Second, the `zh-script.ts` data excludes **256** pairs whose characters are astral (2 UTF-16 units), because the helper pairs the two strings by index and an astral character would shift every later entry; that exclusion is documented in the file.



**What landed.** `src/lib/clan-pill.ts` (the pure rules) · `src/components/clan-pill.tsx` (the render) · a header row in `src/app/index.tsx` · **34 new `check:lib` assertions** (`321`, was 287 at S36).

**The geometry was READ, not re-invented.** The signed-off board was measured with the Penpot plugin rather than eyeballed: pill **236×44 · r14** · name dx 14 · chip dx 106 dy 10 **h 24 · r12** · affordance dx 204 **18×18** — identical on all four boards (`EN|ZH` × 1 / 2+ clans). `check:lib` freezes every number, so a later "tidy-up" that rounds 14 to `radius.lg` (16) **fails**, which is the point: this control's whole justification is that it *moves nothing* signed off.

**Two derived values that would have moved the pill silently:**

- ⚠️ **RN draws `borderWidth` INSIDE the layout box**, but the board measures the name box 14 px from the pill's **outer** edge while its stroke is `alignment: inner`. So the RN padding is **11.5**, not 14 — typed naively the whole content shifts +2.5 px right of the signed-off position. Derived as `PILL_SPEC.name.dx − PILL_SPEC.borderWidth` and asserted.
- ⚠️ **The name box width is derived, not typed**: `chip.dx − name.dx` = **92**, which happens to equal the board's own 92. Asserting the two agree is what catches an edit to either one.

**The next exercise caught my own arithmetic.** A first `check` asserted the header re-adds to `330`; it is **310** (I had counted the right margin twice), and the gate went red on the first run. The assertion is now the identity that actually matters — `rightPad + settingsSlot + settingsGap + pillWidth + PILL_X === 390` — which ties the measured `x = 80` back to the 390 px reference instead of to a hand-summed constant.

**⚠️ The affordance is ONE glyph in TWO states.** `›` (U+203A) in both; the 2+ state is the **same glyph rotated 90°**. S36b fixed exactly this class of bug — `›` is punctuation and `▾` is a geometric shape, different Unicode blocks, so different weight and optical size. The gate asserts the codepoint *and* that both states return the identical string.

**⚠️ The pill reuses the switcher; it does not build one.** Tapping routes to `/clan/manage`, where the switcher already lives (S36's note: *"do not build a second switcher"*). The active clan is `clans[0]` — the same default `manage.tsx` uses — so the two cannot disagree; a **persisted** active clan does not exist yet and is deliberately not invented here.

**⚠️ One acceptance criterion is NOT met, and the ticket is `In Review` rather than `Done` because of it.** AC 6 requires a **device screenshot**, and the floor device has been **purchased but not delivered**. `SCRUM-64` states the emulator is *"a development target, not an acceptance target"*, so it cannot stand in. The build is proven by **types + 321 gate assertions + a four-way fault test** and by nothing on glass.

**⚠️ AC 5 could not be met as written, and I did not fake it.** It asks for the board's **simplified** ZH (`宗族` · `族长`) while the shipped `i18n.ts` is **traditional** (`族長` · `成員`), so hardcoding the board's string would have put **simplified text inside a screen whose neighbours are traditional** — a mixed-script screen, worse than either consistent choice. The pill therefore returns the **existing** key (`ROLE_LABEL_KEY`) and writes **no new CJK copy**; `check:lib` asserts that role by role so a future edit cannot fork it. **The script question had no ticket at all** — it existed only as an `⚠️ TRADITIONAL` comment in `i18n.ts` and a line in the handover — so it was filed as **`SCRUM-95`** (🎯 Decide, in Sprint 1) with the three options and their consequences.

**⚠️ One deliberate gap, labelled rather than hidden.** SCRUM-91 drew only the 1-clan and 2+-clan pills, so with **zero** clans Home has no designed clan control. The old scaffold entry therefore **stays, but only in that state**, because `AFTER_TUTORIAL_ROUTE` sends a new user to the fork while the fork's *Skip* can return them to Home — deleting it would strand a clan-less user with no route. It is commented as a gap, not dressed up as the pill.

**Also corrected:** the four docs written earlier the same day said the device **gate was cleared**, which read as *available*. It is **purchased, awaiting delivery**, so `SCRUM-88` and `SCRUM-51` are still blocked in practice — the distinction the docs now carry.



**The defect, re-derived rather than copied.** `#7b621f` on `#d4af37` = **2.77:1** — computed independently by the gate's own luminance function, which also reproduces the ticket's number. **`#7b621f` is `--gold-text`**, a token verified for **cream** backdrops (worst 4.52 on `--paper-deep`); `#d4af37` is **`--gold`**, a **decorative fill-only** token. So this is not a bad colour — it is a **role inversion**, exactly what `tokens.css` opens by warning about: *"A colour can be perfectly good as a border or a fill and still fail as text."*

**The fix was not invented — it was already approved.** The S36 pill's role chip uses ink on gold: `card · role chip (bg)` `#d4af37` + `card · role chip (label)` `#1a1a1a` on all four pill boards. `#1a1a1a` on `#d4af37` = **8.28:1**, re-derived here. So the `0e3` chip had simply **drifted from its own component**; the fix moved it back. Penpot version **`S37b · SCRUM-93 — role chip AA on 0e3 + 0e12 (all 4 boards)`**.

⚠️ **The ticket listed TWO boards. The component was on FOUR.** A discovery sweep matched the chip by its **naming convention** (`card · role chip (label)` + its `(bg)` sibling) across all 161 boards, not by a hard-coded board list — and found the **identical defect at 2.77:1 on `EN/ZH · 0e12 Clan / state · already a member`**. All four were fixed. **Fixing only "the two `0e3` chips" would have been a half-fix that looked complete**, which is the same shape as S36b's panel defect (one component, 35 boards).

**The durable half is the gate.** `check:contrast` reads `tokens.css` and the app source, so it **structurally cannot see a Penpot board** — that is *why* a signed-off board could carry an AA failure, **despite `SCRUM-45` having cleared 132 AA failures in the same file**. `check:contrast` therefore gained a **third part**, which asserts **`design-system/penpot-pairs.json`** — a **frozen snapshot** of the board pairs, refreshed by **`penpot-sweeps/penpot-contrast-sweep.js`**. Two properties are deliberate:

- **A control pair is asserted green.** `#7b621f` on cream (`link · back`, **5.13:1**) **must keep passing** — the gate fails if it drops. This is a **role** inversion, not a banned colour: a check that simply forbade `#7b621f` would be wrong, and would have "fixed" the wrong thing.
- **The requirement is DERIVED, not stored.** `min` comes from `text` (`normal` → 4.5, `large` → 3.0) and any contradicting `min` is rejected, so a failing pair cannot be made to pass by editing a number. An **empty or gutted manifest also fails** rather than reading green.

⚠️ **A snapshot is not a sweep**, and the gate prints that limit rather than implying coverage: a pair newly added to a board stays invisible until the sweep is re-run. The sweep is what discovers; the manifest is what CI can assert.

**Fault-tested four ways — all red, then restored:** manifest `fg` → `#7b621f` (**1 failed**); `min` quietly lowered (**rejected**); manifest gutted (**1 failed, 0 passed**); and **live in Penpot** — the label put back to `#7b621f` measured **2.77 FAIL**, restored to `#1a1a1a` measured **8.28 PASS**, with the four boards re-verified afterwards. Corrected sweep over the whole file: **122 chip pairs · 8 role-chip pairs · 0 failures.**

⚠️⚠️ **My own first sweep was wrong, and it is the most transferable thing here.** It read `fills[0].fillColor` and **ignored `fillOpacity`**, so a **12 %-gold tint on paper** (`#d4af37` at `0.12`) was treated as a **solid gold fill**. `#7b621f` on that phantom surface computes 2.77 and is **false** — the real surface is ~`#f3ecd9` and the true ratio is >5. That manufactured **191 "AA failures"**, including `#9a2b18` on `#c23b22` at **1.44** for chips that are **8 %-tinted**. Three separate errors compounded: no alpha compositing, **Text shapes accepted as surfaces** (text-behind-text), and the **4.5 body bar applied to 90 px glyphs and 40 px logotypes** that need only 3.0. **A big scary number is not evidence** — the corrected resolver reports **16**, and only **6** of those sit on a solid fill. All four traps are recorded in `penpot-sweeps/penpot-contrast-sweep.js` so the next sweep does not re-derive them.

⚠️ **Two adjacent findings were FILED, not silently fixed** — `SCRUM-94`. Both would change the artwork, so they are not the sweep's to edit: the `0e8` success glyph is `#fff8e8` on a **solid** `#d4af37` disc = **1.99:1**, a pair `tokens.css` already names verbatim (*"was #D4AF37 @ 1.99 — the worst in app"*) with the compliant `--disc-gold:#887023` provided — ⚠️ **but it is an emoji, and a renderer may ignore an emoji's fill, so the verdict depends on a check before any edit**; and `7 Store`'s Owned chip is **4.42:1** — **0.08 short**, on a **composited** surface, so it must be re-derived on the real stack. ⚠️ **Neither is asserted in the manifest yet, deliberately**: the manifest holds what has been *verified*, not what has been *guessed*.



**The review found three things the `0 collisions` check could not see:** the clan-head chip looked misaligned, the streak panel was top-aligned, and the drop-down arrow was inconsistent. ⚠️ **The first two share one root cause, and it was mine: I checked the pill against LAYOUT boxes (`shape.width`/`height`) when a Penpot `Text` reports a box that is not its inked glyphs.** The house tooling already said so — [[penpot-sweeps/occlusion-contrast-audit-v3.js]]: *"a Text shape reports a LAYOUT box far wider than the inked glyphs... measure with `textBounds`"*. I had read that file and still built the pill on layout boxes. **A gate that measures the wrong box passes.**

**What the ink said.** `EN · 1h`, name: box 80 wide, ink **51.9 × 39.2** → `lines: 2.2`. ⚠️ **"Tan Family" was WRAPPING to two lines** — and at `lineHeight 1.2` inside a 44 px pill that reads as *"misaligned"* even though every box was centred to 0.2 px. The chip was also cramped: ink 77.4 inside an 84 box = **3.3 px padding**. And the streak panel's content ink sat **1.8 px from its top vs 10.4 px from its bottom**.

**Fixed the measure, not the symptom.** Name re-flowed to one line (**it needs 84.2 px, not 80**); chip re-padded to **8 px** and re-seated from the name's *ink* edge; the affordance unified to **ONE glyph family** — `›` (**U+203A**), with the open state that **same glyph rotated 90°**. The old pairing was `›` vs `▾` (**U+25BE**, a filled geometric triangle): different Unicode blocks, different weights (ink 3.9 vs 6.0 wide) — inconsistent *by construction*.

⚠️ **The panel defect was on 35 boards, not one.** The streak and tribute panels are copies of a single component and every copy carried the identical error (streak −4.3, tribute +2.7). Fixed **136 shapes across 34 boards** (streak +4, tribute −3), so the fix did not ship on four boards and stay broken on thirty. Re-measured: **68 panels, max deviation 0.3 px, 0 still off.**

⚠️ **Six Penpot traps, each of which silently produced a wrong result** (recorded in the sweep's header, because they will recur):
1. **A `Text` keeps its OLD WRAP until its content is rewritten.** Widening the box does nothing on its own. This is why the name wrapped on three boards *after* I had "fixed" it.
2. **`verticalAlign` is a NO-OP when set to its current value** — restoring a box's height does not re-centre the text. Toggle it, with a re-flow between.
3. **`growType = 'auto-width'` COLLAPSES the height** (44 → 18) and leaves the text anchored where it was.
4. **`rotate()` is INCREMENTAL, not absolute** — two calls of 90° gave **180°**. Use the `rotation` property, and rotate about the box's own centre or the glyph walks off-centre.
5. **A freshly created `Text` reports `textBounds` as ALL ZEROS** until it has been laid out — reading it immediately placed a sibling at `x=0`, off the board. Re-measure in a *later* call, and guard with a measured constant.
6. **`findShapes({type:"board"})` includes the "Root Frame" (which holds 157 boards)**, so a *subtree* walk double-counts every panel and would have shifted those 136 shapes **twice**. Walk **direct children** and de-duplicate by shape id. ⚠️ **The dry run caught this before the write** — which is the only reason it is a footnote and not a defect.
7. ⚠️ **VERIFY IN THE PARENT'S FRAME, NEVER AGAINST ABSOLUTE LITERALS — and this one reached the PM.** Recreating the name on three boards set it to `x = 254`, the correct value *for board 1 only*. On the other three the pill sits **470 / 1020 / 1490 px** further right, so the name — and the chip, and the arrow — rendered **outside their board**, and the PM saw an **empty pill** while every check I ran still passed, because those checks compared siblings *to each other* and used hardcoded `254`/`444` literals. **Derive every position from the container's own x (`bg.x + pad`), and assert `child.x >= bg.x && child.x + child.w <= bg.x + bg.width` for every child.** ⚠️ **Note the shape of this failure: my gate was green and the design was broken.** The PM's eye found what the check could not — the second time this session (the first being the pill that passed `0 collisions` while the name wrapped). **Prefer a check that compares a shape to its CONTAINER over one that compares shapes to each other**; sibling-relative deltas are exactly what hid this.

Fixed in **`S36c`** (revn 283): every position re-derived from the pill background, re-verified with an explicit `OUTSIDE_PILL` assertion — **0 offenders on all four boards**.

✅ **AND THE PM APPROVED IT (2026-10-09: *"looks good"*)** — the Home clan pill is **signed off**, which **unblocks `SCRUM-92`** and completes the design half of `SCRUM-91`'s option A. ⚠️ **Build from `S36c`**; `S36` and `S36b` each carry defects. ⚠️ **Two rounds of review, and each round the PM found something my gates had blessed** — the pattern recorded above is the most useful thing this section holds, and it generalises: *a check that compares a shape to its sibling cannot see a fault the siblings share.*

⚠️ **Corollary, and a correction to this session's own docs: the file has 161 real boards, not 162.** Every count taken this session ("158 → 162") includes the Root Frame; the honest figures are **157 → 161**. The **+4 delta is unaffected**, and the *conclusions* do not move — but this is now the **third** time a carried-forward number has needed re-deriving (§12.13's "12/12", §12.14's doc-15 misquote, and this).

Checkpointed as named version **`S36b · Home alignment fixes (pill ink + panels + one chevron)`**. **Spend US$0.00** — Penpot only, no AI call.

---


### 12.15 · The Home "clan card" is a pill: the layout was measured, and the answer changed (2026-10-09)

**The task.** `SCRUM-91` asked whether a scaffold entry satisfies *"Home is clan-scoped (clan card / switcher)"*, or whether the card must be **designed + built** — the last item holding `SCRUM-46` open. The PM took the design pass first (option A).

⚠️ **The pass changed the answer, because the premise — a clan *card* — had never been checked against the board.** Two earlier sessions *stated* "the signed-off Home layout has no free band" and [[next-ai-context]] carried it as fact. This session **measured** it: rasterise all **35** Home layers and solve for the largest empty rectangle. Exactly **one** region comes back — **`x 230–486, y 180–280`**, the **header row** between the app mark and `btn · settings`:

| Band (board y) | Occupant |
| --- | --- |
| 229–282 | app mark · settings |
| 280–328 | tribute panel · streak panel |
| 332–350 | "altar state" caption |
| 340–760 | altar halo (art) |
| 856–922 | Make an Offering CTA |
| 944–1024 | tab bar |

⚠️ **My own first attempt got this wrong, and the check caught it.** I placed a full-width bar at **y 282–338** on the strength of a **truncated** layer dump that hid the tribute/streak panels — i.e. I contradicted a recorded fact on partial evidence, the same failure class as the "12/12" migration count (§12.13) and the doc-15 misquote (§12.14). The difference: a **collision check** was cheap enough to run, so it failed loudly in a work board instead of shipping. **When a layout claim can be tested in one call, test it before writing it down.**

**The design.** A **header pill**, not a card — it occupies space that is *already* empty and moves **nothing** that was signed off. Four new boards (`EN · 1h` · `EN · 1h2` · `ZH · 1h` · `ZH · 1h2`), EN + ZH, each on a **clone** of its own Home board, so **no signed-off board was mutated**. Spec: `240,234` · **236×44** (≥44 px target) · r14 · `#eae2d2` + 2.5 px `#1a1a1a` inner stroke — the **`btn · settings` treatment**, so it reads as chrome, not content. Clan name `Noto Serif SC` 700/15, shown **plain** (§2.1) and deliberately **not localised** — matching the existing `0e3` pair, which already renders `Tan Family` on the ZH board. Role chip `#d4af37` r12 carrying the **locked** vocabulary (`Clan Head` · `族长`). Affordance `›` (one clan) → `▾` (2+), because ⚠️ **the switcher already exists** in `clan/manage.tsx` — the pill only has to *say* that it opens it, so no second switcher is built. Checkpointed in Penpot as named version **`S36 · Home clan pill (SCRUM-91 option A)`**.

**Proved, not asserted.** Collision check — pill box against all 35 layers: **0 collisions on all four boards**, inner boxes strictly sequential (name 254–334 · chip 342–426 · affordance 426–462). Contrast **re-derived** from the fills: name **13.52** · affordance **7.28** · chip label **8.28** — all pass AA. (Penpot's plugin API *does* expose `file.saveVersion(label)`, so the "versions can only be saved in the UI" note that has sat in [[next-ai-context]] for several sessions is wrong — it was a claim about the API, not a call against it.)

⚠️ **A defect found in a signed-off board — by having to pick a compliant colour.** The existing `0e3` role chip (`EN · 0e3` **and** `ZH · 0e3`, `👑 …` at 13 px / 700) is `#7b621f` on `#d4af37` = **2.77:1** — failing AA (4.5) *and* even the 3:1 large-text floor. The new pill uses `#1a1a1a` on gold (**8.28**), so the failure is **not** propagated. Filed **`SCRUM-93`** — and the durable half is not the chip but the gate: **`check:contrast` reads `tokens.css` and the app source, so it structurally cannot see a Penpot board.** A chip can fail AA there indefinitely while every gate stays green, *despite* S21 having cleared 132 AA failures in this same file. **A signed-off board is not a checked board.**

**Filed, then DECIDED.** `SCRUM-92` (build the pill) and `SCRUM-93` (the contrast defect), both in Sprint 1. ⚠️ **Nothing was marked `Done` on the strength of the design pass alone** — and that restraint was right: on **2026-10-09 the PM made the call**: **`SCRUM-46` CLOSES, and the pill becomes `SCRUM-92`'s own work** — chosen explicitly *because the pill still needs the PM's review and that takes time*. ⚠️ **Nothing was cut:** `SCRUM-46`'s Scope item transfers to `SCRUM-92` **verbatim**. ⚠️ **And `SCRUM-92` was therefore not ready to build at that point — it waited on the review, not on engineering.** ✅ **That review happened, twice, and the verdict was *"looks good"* — see §12.16.** (This is the same discipline `SCRUM-50` closed under: *split out, not cut*, each residual carrying the original criterion's wording.)

**Spend: US$0.00** — Penpot only; no AI call, no deploy ([[project-costs]]).

---


### 12.14 · SCRUM-86: the invite code is elder-and-above, and two traps that nearly produced a false green (2026-10-09)

**The decision.** PM: *"limit link sharing to elder and above seniority."* ⚠️ **This CONFIRMED the spec rather than changing it** — doc 15 §3's matrix has always read `| Invite new members (link · code · QR) | ✅ | ✅ | ❌ |` (Head ✅ · **Elder ✅** · Member ❌). Two things had drifted *from* that row: `canInvite` returned `hasHeadPower` (justified by a comment that **misquoted doc 15** as saying "Elder ❌"), and the database never enforced it at all. ⚠️ **I repeated that misquote in my first SCRUM-86 comment before reading the document** — a claim about a doc is not the doc, and this is the second time in one day a carried-forward claim was wrong (the "12/12" migration count was the first).

**Migration `0015`.** Three parts: the column becomes unreadable to clients · `clan_invite_code(p_clan_id)` (SECURITY DEFINER, gated to elder+) becomes the only path to it · and `reroll_clan_code` is **replaced**, because its `returning code, name` reads a column the role no longer has. ⚠️ That last one is the shape of breakage a column revoke causes: the migration applies cleanly and the feature dies only when a head taps Re-roll.

⚠️ **TRAP A — a column revoke on top of a table-wide grant is a SILENT NO-OP.** Supabase grants `authenticated` **table-wide** SELECT, and **column ACLs are additive**: `revoke select (code)` leaves the table-wide grant standing, so `code` stays readable while the migration looks correct. The table-wide grant must be **dropped** and every *other* column re-granted by name. ⚠️ That re-grant list is now **fail-CLOSED** — a column added to `clans` later is unreadable until listed — and `invite_sharing.sql` **S9** asserts the list covers every column except `code`, so the failure is loud instead of a silent client regression.

⚠️ **TRAP B — `supabase start` does NOT apply new migrations to an existing volume.** The Docker volume `supabase_db_JossPaperAR` **persisted from an earlier session**, so `supabase start` reused it: `START_EXIT=0`, no error, and the stack looked healthy — while `clan_invite_code` **did not exist** and `authenticated` still held SELECT on `code`. **The first "it applied cleanly" was a FALSE GREEN.** It was caught only by querying the database instead of trusting the exit code:

```sql
select version from supabase_migrations.schema_migrations order by version desc limit 3;
```

which read `20261008200000` — one migration short. **`npx supabase db reset` re-applies from the files** and fixed it. ⚠️ **The generalisation: a green exit code is evidence that a command finished, not that it did anything.** Verify the STATE, not the status.

**Verified — local.** `clan_management.sql` **109 ✓** (not broken) · `invite_sharing.sql` **25 ✓** (new, self-contained fixtures) · `ai_budget.sql` **17 ✓** · `check:clanapi` **92/92** (was 81). ⚠️ **FAULT-TESTED**: replacing the table-wide revoke with the column-only form turns **S7 + S8 RED**, which proves both that the no-op is real and that the suite catches it.

**Verified — live, by real calls.** `db push` (after a `--dry-run`, and after checking that nothing else reads the column — **no Edge Function references `clans`**, and the revoke is scoped to `authenticated`/`anon` so `service_role` is untouched). Remote is now **15/15, no drift**; the live PostgREST exposes `/rpc/clan_invite_code`; and `GET /rest/v1/clans?select=code` answers **401 `42501 permission denied`**.

⚠️ **A deliberate side effect, recorded rather than hidden:** `anon` now loses SELECT on the **whole table**, not just the column — the unavoidable consequence of dropping a table-wide grant. It is the *tighter* posture, nothing in the client reads `clans` before a session exists, and **PR-3's R4 already tolerates it**: its loop treats a table `anon` cannot read at all as *"also 'reads nothing'"*. Pinned by **S13**.

⚠️ **FOUND, NOT CAUSED — `pr3_verification.sql` is RED on the local stack, with or without this change** (proved by moving the migration aside and re-running). It uses **`set local role authenticated`**, which is a **no-op** under `run-sql-tests.sh` (psql autocommit; `SET LOCAL` outside a transaction warns and does nothing) — so its *"an authenticated INSERT into `ledger_events` is DENIED"* assertion actually runs as the owner. ⚠️ **`clan_management.sql` uses plain `set role`, which is exactly why that file passes** — the house guidance exists and was applied to one file but not the other. Note also that its failure **aborts before its teardown**, and the residue then broke a *later* file's C7 assertion until a `db reset` — the documented residue trap, demonstrated live rather than quoted.

⚠️ **The PM ENDORSED option B on 2026-10-09** (*"B option is worth it"*) — the **more invasive** option, chosen deliberately over the cheap one. **A retrospective endorsement, not a new instruction** (B shipped the same day), but the reasoning is the durable part and worth keeping: **A** would have meant editing doc 15 §3 **to match a bug**, over a column any member could still `select`, and **C** would have been **security theatre** — so A and C both leave the rule enforceable **only by the client**, which is the opposite of this project's posture (*the server is the authority*, ADR-005). B is the only one of the three where a determined member **cannot** widen the family. **It cost one migration** — which is the honest measure of whether "worth it" held up.

---

### 12.41 · The camera overlay rendered as a square: `expo-camera` latches its own measure, and the JS layout was never wrong (2026-10-19)

**The owner's report.** *"the camera overlay would only take up half the screen with the controls still taking the full screen. Its not always replicable."* ⚠️ **This is the S66 finding that could not be filed** — the Jira connector had answered *"the Cline account changed, start a new session"* mid-run. It is now **`SCRUM-135`**, with a reproduction *and* a fix.

**The symptom, measured.** On `/burn` the preview is a **720 × 720 px SQUARE** — **360 × 360 dp** on a 360 × 800 dp screen — with the controls over the full screen and **pure black** below. ⚠️ **The JS layout is never wrong**: `onLayout` reports `360 × 800` and the Yoga box is correct, which is exactly why `tsc` and every gate were silent.

**⚠️ "Not always replicable" was really "depends how you enter the screen".** Measured on `HN…5386` / **25128PC17G · Android 16 / SDK 36 · 720 × 1600 px @ 320 dpi**, Expo Go 57.0.9, `demo=1` throughout (**US$0.00**):

| entry path | runs | result |
|---|---|---|
| **direct deep link** to `/burn` | **12** | **FULL — 12/12** |
| **the real flow** (`capture → shutter → crop → preparing → burn`) | **2** | **CLIPPED at exactly `y = 720` — 2/2** |

⚠️ **And a first measurement was WRONG.** The first detector looked for rows with high colour variety — but the **offering itself is camera content**, so its box below the clip kept the "camera" reading alive and reported FULL on a clipped screen. The working detector reads the **left 60 px strip**, which carries no overlay (the fire and the offering are both centred). *A detector that can be fooled by the thing it is measuring is not a detector.*

**The mechanism — a measure latch inside `expo-camera`, not a layout bug.** `ExpoCameraView.onMeasure` resolves its size **from its child `PreviewView`**:

```kotlin
setMeasuredDimension(
  ViewGroup.resolveSize(previewView.measuredWidth,  widthMeasureSpec),
  ViewGroup.resolveSize(previewView.measuredHeight, heightMeasureSpec)   // ⚠️
)
```

`resolveSize(x, EXACTLY h)` is `h`; under **AT_MOST** it is `min(x, h)`. And the view's `init` installs a listener that **re-measures and re-lays the PreviewView with EXACTLY specs taken from the parent's own `measuredWidth/measuredHeight`** the moment CameraX adds its SurfaceView:

```kotlin
previewView.setOnHierarchyChangeListener(object : OnHierarchyChangeListener {
  override fun onChildViewAdded(parent: View?, child: View?) {
    parent?.measure(MeasureSpec.makeMeasureSpec(measuredWidth,  EXACTLY),
                    MeasureSpec.makeMeasureSpec(measuredHeight, EXACTLY))
    parent?.layout(0, 0, parent.measuredWidth, parent.measuredHeight)
  }
})
```

So a first measure pass whose height spec is not EXACT **latches the PreviewView to the child's own square** — and nothing re-lays it afterwards, because the parent's bounds never change again and `onLayout`'s `if (width != lastWidth || height != lastHeight)` guard therefore never fires. The wrong size is kept for the screen's lifetime.

**The fix.** New **`src/components/full-bleed-camera.tsx`**, mounted by all three camera screens (`/capture` · `/burn` · `/clan/scan`): the wrapper measures itself and the `CameraView` is **not mounted until the box is known**, then pinned with an explicit pixel `width`/`height` — so its FIRST measure already carries an EXACT height.

⚠️ **The two-pass form was tried first and was NOT enough.** Giving the camera `absoluteFill` for one pass and correcting it afterwards still clipped on **2 of 3** runs: the latch can already have happened before the correction lands. Mounting one frame later costs one frame of the screen's own near-black background and removes the race. ⚠️ The wrapper is `pointerEvents="none"` deliberately — `/burn`'s whole screen is one `PanResponder`, and an overlay that swallowed the touch would make the throw undemonstrable.

⚠️ **A one-line probe settled where the black came from, and it was NOT the parent.** Setting `/burn`'s root background to magenta left **no magenta anywhere on screen** — so the black is the **camera view's own background over a full-screen view**, i.e. the view is right and its *child* is square. That is the opposite of the S66 note's reading, and it is what pointed at the PreviewView rather than the view.

**Verified.** ✅ **`/burn` via the real flow: FULL 6/6** (was CLIPPED 2/2 before). ✅ **`/capture`: FULL** — no regression. ✅ **Corroborated by SurfaceFlinger:** the camera layer moved from a **square** (`bounds={0,0,720,720}`) to the **full screen in buffer space** (`bounds={0,0,1600,720}` — the 720 × 1600 screen rotated). ✅ `check:framing` **205 → 217** (section ⑥: all three screens mount the shared component, **no bare `<CameraView` remains**, the camera is not mounted before measurement), **fault-tested 7 times (7 breaks → 7 reds, 0 survivors)**. ✅ `tsc` 0 · `npm run check` exit 0.

⚠️ **Unknowns, recorded rather than glossed.** **One device** (`25128PC17G`, Android 16) and **only in Expo Go 57.0.9** — whether the latch is device- or Expo-Go-specific is **unverified**; re-check in a development build. ⚠️ **`/clan/scan` was not exercised on glass** (it needs a clan) — it mounts the same component, so the fix applies, but that is reasoned, not measured. ⚠️ **A tooling trap that cost a verification round: Metro served 1-module deltas**, and one hot update threw `ReferenceError: Property 'FullBleedCamera' doesn't exist` — so a run that "tested the fix" had in fact run a stale bundle. `--clear` and a full re-bundle is the only trustworthy way to verify a new module on glass.

**US$0.00 — client-only; every device run used `demo=1`.**

---

### 12.47 · SCRUM-145: the "Throw again" button rendered and did nothing, and fixing it exposed two more defects (2026-10-25)

**The report, from the owner on glass.** *"If I missed the throw a second time I can no longer click the 'Throw again' button."*

**The root cause — a bound mismatch between an affordance and its handler.** `/burn` asked **two different questions about the same throw**:

```tsx
// the RENDER gate
!canThrow(throwNumber)
// the HANDLER guard — ⚠️ `+ 1`
!canThrow(throwNumber + 1)
```

`canThrow(n)` is `n < MAX_THROWS` — **asserted by `check:throw` §③**, meaning *"is there room for another throw after throw n"*. The two sites therefore **agreed for the FIRST rethrow and disagreed for the SECOND**, so the button was **visible and inert**: the third throw was unreachable and the player had **no way off the screen**.

⚠️ **The same class as `fireBoxTop` (§④): two individually-correct calls whose COUPLING was wrong** — invisible to `tsc` and to a screenshot.

**The fix — one predicate, read by both.** `landedAction(outcome)` in `src/domain/throw.ts` → `'rethrow' | 'confirm' | 'rest'`:
- **miss** → `rethrow` while `canThrow(throwNumber)`, otherwise `rest`;
- **hit** → **`confirm`, always**.

⚠️ **AND FIXING IT EXPOSED TWO MORE DEFECTS — both fixed, because leaving them would have made things worse:**

1. ⚠️ **A hit on the last throw could not be claimed.** `exhausted` included `spent` (`throwNumber >= MAX_THROWS`), so at throw 3 a hit rendered *"The offering rests."* with **no confirm button** — and `confirm`'s own `canThrow` guard would have refused it anyway. ⚠️ **The award would have been LOST** (no `/reward` → no `submit_burn`). ⚠️ **Unreachable only because the inert button blocked the third throw** — so fixing the report alone would have *exposed* a worse bug.
2. ⚠️ **`rest` was a dead end** — text only, no button. ⚠️ **Already live**: the inert button at the second miss left the player stuck. Now `rest` offers `common.done` → the shrine, the same destination `/reward` already uses for a final miss, and **no new copy**.

**The gate — `check:throw` §⑥, 8 assertions** (`check:throw` **47 → 55**): ⚠️ **a SECOND miss also offers a rethrow** (*the report*) · ⚠️ **a HIT on the last throw is confirmable** (*the masked defect*) · ⚠️ **`spent` alone must never decide the action** (*it is true on a last-throw hit*) · ⚠️ **a `rethrow` action IMPLIES `canThrow(throwNumber)`** (*the coupling itself*) · plus the first-miss and last-miss controls.

**Fault-tested:** the original `+ 1` back in place turns **exactly** the reported assertion red, and the restore is byte-identical.

**Verification:** `npx tsc --noEmit` **0** · `npm run check` **EXIT 0**. ⚠️ `tsc` caught a real typing error mid-fix (`/burn`'s `Preview` is not a `ThrowOutcome`), which is why `landedAction` takes a **structural** `LandedOutcome` — the screen keeps `throwNumber` in its own state.

✅ **The fix is ON THE DEVICE** — EAS `preview` build `b6786875` (from `0c1137a`) is installed on `HN…5386` (`lastUpdateTime` **15:01 → 17:56**). ⚠️ **The FIRST `adb install` was REJECTED by the phone** — `INSTALL_FAILED_USER_RESTRICTED` — **while the download had already succeeded**, so the log's last line was a failure but the APK was present on disk. ⚠️ **A rejected install is therefore a real failure mode here: confirm it with `adb shell dumpsys package <id> | grep lastUpdateTime`, never with the script's exit code.** The retry went straight through.

⏳ **`In Review`, not `Done`** — installed but **not yet glass-verified**. The glass pass needs a **real ritual run** (a capture + a Path C generation, ≈ US$0.09) **and two deliberate misses** — one to reach the button, a second to hit the reported defect.

**US$0.00 in AI spend** (one EAS build).

---

### 12.47 · SCRUM-144 answered (option A): the Book's empty-state copy is signed off, and doc 15 §8 can no longer go stale silently (2026-10-31)

**The decision.** The PM accepted **option A**: the proposed wording ships **as written**, and the table of record gains the row it was missing. ⚠️ **No copy changed** — that is what option A means; the value of the answer is that the strings moved from *"my proposal"* to *"the signed-off copy"*.

| key | EN (signed off) | 中文 (signed off) | §8 row |
|---|---|---|---|
| `book_empty` | *No offerings yet. The first one will appear here.* | 尚无供奉。第一笔将显示在这里。 | **C18** |

**What closed.** ✅ **`SCRUM-122` was parked `In Review` on exactly this answer** — its AC 3 says the copy is doc 15 §8's and *"do not invent the ZH string"*, and §8 had no empty-state row (**C14 · C15 · C16 only**). With **C18** in the table, AC 3 is met and the ticket is **`Done`**.

**What shipped.**
- ✅ **doc 15 §8 gains row `C18`** — *Book · empty state* — the gap itself, closed.
- ✅ **The PROPOSAL markers are gone** from `src/lib/i18n.ts` (**both** locales' comments) and from `check:lib` §16's key list; they now cite **C18** as the authority.
- ✅ **A new gate — `check:copy` rule 4** (**15 → 30 checks**): the Book's four keys are read back **out of doc 15 §8** and compared **character for character, both locales**:

  | key | §8 row |
  |---|---|
  | `book_header` | C14 |
  | `book_outside` | C15 |
  | `book_window` | C16 |
  | `book_empty` | **C18** |

**⚠️ Why a gate, and not just the row.** This ticket existed because **the table of record had a gap and nothing could see it**: `SCRUM-122`'s AC pointed at §8, §8 had no row, and the only reason anyone noticed is that a reviewer read the description. ⚠️ **A proposal no gate can see is one edit away from rot** — the next session would re-derive the same question. Rule 4 asserts the direction that was missing (*every Book key must HAVE a row, and the two must agree*), so **before C18 existed it was RED**. ⚠️ **Stated scope, not implied:** this is **four** keys against **four** rows — **not** a whole-table parity check. §8's rows carry no key column, so a row→key map for all 18 would be a guess dressed up as a gate. The Book is where the gap happened, so the Book is where the assertion is.

**Fault-tested, both directions:**
- revert the §8 row (**C18 → not a row**) → ⚠️ **RED**: *"book_empty IS doc 15 §8's row C18 — §8 carries no C18"*;
- change **one word** of the shipped EN (*"the first one will"* → *"the first will"*) → ⚠️ **RED**: *"…its EN is C18's, character for character"*;
- ⚠️ **restored byte-identically, proven by `sha256sum -c`**, not by eye.

⚠️ **Stated limitation:** the rule parses **markdown italics**, so a §8 row that stops being fully italicised (`*…*`) becomes **unreadable** rather than mis-compared — the row assertion then fires, which is the safe direction, but a reformat of that table is a gate-visible event.

**Verification:** `npx tsc --noEmit` **0** · `npm run check` **EXIT 0** · `check:copy` **15 → 30** · ⚠️ **US$0.00** — no generation, no device run, no EAS build.

---

### 12.46 · SCRUM-122: the Book's empty state had no copy, so it borrowed the window line (2026-10-25)

**The defect, seen on glass.** An empty Book of Tributes rendered the window note **twice** and left a **heading over nothing**:

```
Tan Family
Showing the last month. (30)      ← the window note, as a Hint
Showing the last month.          ← ⚠️ THE SAME STRING AGAIN, as the body
Book of Tributes                 ← ⚠️ section title, with NOTHING under it
Return to the shrine
```

⚠️ **The cause was an absence, not a mistake:** `src/lib/i18n.ts` had exactly **three** book keys (`book_header` · `book_outside` · `book_window`) — **no empty-state key existed**, so the empty branch fell back to the window line, and the section title rendered unconditionally.

**The fix.**
- ✅ **The empty state has its own key** (`book_empty`) — the window line now renders **once**, as the Hint.
- ✅ **The section title renders only when there ARE entries**, and it sits **above** its list.

**⚠️ THE STRUCTURAL HALF.** Both defects were facts about **which part of the screen is shown**, so that decision is now **pure**: `bookView(entryCount, hasProblem)` in `src/lib/clan-roles.ts` → `problem | empty | list`, plus `showsBookSectionTitle(view)`. The screen renders from it instead of branching in JSX — the same move as `SCRUM-127`'s `PREPARING_COPY`, and for the same reason: *a defect nothing can read is a defect a gate cannot hold.*

**The gate — `check:lib`, 7 new assertions** (`check:lib` **409 → 416**):
- ⚠️ **an empty Book has its OWN body key — not the window line** (*the defect itself, as an assertion*);
- ⚠️ **an empty Book renders NO section title** (*the orphaned heading, as an assertion*);
- …and a Book **with** entries **does** render it · a problem renders no book copy at all · plus a **positive control**.

**Fault-tested:** reverting `bookView`'s empty branch to `'book_window'` turns it **RED**; the restore is byte-identical.

⚠️ **AND THE COPY COULD NOT COME FROM THE TABLE — which the ticket itself predicted.** Its AC 3 says *"The copy is doc 15 §8's — **do not invent the ZH string**"*. ⚠️ **§8 has no empty-state row**: its Book rows are **C14** (header), **C15** (outside view) and **C16** (window note), and nothing else. So:
- the key ships as a **clearly-marked PROPOSAL** — in `src/lib/i18n.ts` **and** in the gate's own comment;
- **`SCRUM-144`** was filed as the **🎯 Decide:** ticket for the wording (options A–D, recommending A), **in the sprint**;
- ⚠️ **`SCRUM-122` stays `In Review`, not `Done`**, exactly as AC 3 requires.

| key | EN (proposed) | 中文 (proposed) |
|---|---|---|
| `book_empty` | *No offerings yet. The first one will appear here.* | 尚无供奉。第一笔将显示在这里。 |

⚠️ The 中文 deliberately reuses the table's own words — **供奉** (§8's C15/C17) and **显示** (C16) — rather than inventing vocabulary.

> ✅ **RESOLVED 2026-10-31 (`SCRUM-144`, option A)** — §8 now carries row **C18** holding exactly that copy, so the proposal is signed off, **no string changed**, and **`SCRUM-122` is `Done`**. ⚠️ The gap is also no longer invisible: **`check:copy` rule 4** reads the Book's four keys back out of §8 and fails if either side moves. See **§12.47**.

**Verification:** `npx tsc --noEmit` **0** · `npm run check` **EXIT 0** · `check:lib` **409 → 416**.

---

### 12.45 · SCRUM-127 answered (option B): the `/preparing` copy is per-phase, and the collision is an assertion (2026-10-25)

**The defect, seen on glass.** `/preparing` showed **three contradictory claims at once** — *"The offering is being prepared…"* (a **permanent** title), *"This offering cannot be prepared."*, and a *"Check again"* button. ⚠️ The cause was a **copy collision**: `spent` and `offline` **shared one body key**, so a photo that had never left the phone was told its offering *"cannot be prepared"* — **three different claims about one state, on one screen.**

**Option B, implemented** — a new retriable body key **and** a **phase-aware title**:

| phase | title | body | button |
|---|---|---|---|
| `working` | `ritual_preparing` | — | — |
| `parked` | `ritual_preparing` | `ritual_busy` | `common.retry` |
| `spent` | `ritual.cannotPrepare` | **NEW** `ritual.spentBody` | `common.recapture` |
| `offline` | **NEW** `ritual.offlineTitle` | **NEW** `ritual.offlineBody` | `common.retry` |

⚠️ **`working` and `parked` legitimately share the title** — in both, the offering *is* being prepared. **Only the failure phases had to stop saying so.**

**⚠️ THE STRUCTURAL HALF, which is the part worth keeping.** The three contradictions were a fact about the **mapping**, not the render — so the mapping is now **data**: `PREPARING_COPY` in `src/domain/slice.ts`, a pure table (`titleKey · bodyKey · buttonKey · action`) the screen reads. ⚠️ **The ACTION is in the table too**, so the copy and what the button does cannot disagree — *offering a retry on a spent capture is the lie this screen exists to avoid.*

**The gate — `check:slice` §4, 8 new assertions** (`check:slice` **36 → 44**):

- ⚠️ **no two phases share a BODY key** — *the defect itself, as an assertion*;
- ⚠️ **the failure phases never claim the offering is being prepared** — **option B, asserted**;
- `working` renders a spinner only · the copy and the ACTION agree · a retriable phase offers a retry, never a recapture;
- plus a **positive control** (a collision *is* detectable) and the control that `parked` **legitimately** claims the preparing title.

**⚠️ AND THE FAULT TEST CAUGHT ME FIRST.** My first injection made the bodies **distinct** — and the check correctly stayed **green**, because **that is not the defect**. Injecting the real one (**both** phases on `ritual.cannotPrepare`) turned it **RED**: `✗ no two phases share a BODY key — 3 bodies, 2 distinct`. ⚠️ **A fault test that does not reproduce the fault proves nothing**, and this is the second time in two sessions that the *test* was the thing that was wrong.

**Verification:** `npx tsc --noEmit` **0** · `npm run check` **EXIT 0** · `check:lib` **397 → 409** (the six keys × existence + no-Latin-in-中文) · `check:copy` **15**.

⚠️ **`In Review`, not `Done`** — the fix and the gate are complete; **three of the strings are a DRAFT awaiting the owner's wording** (marked as such in `i18n.ts`, and the 中文 reuses the table's existing vocabulary — 制作 · 神龛 · 安然无恙).

**US$0.00 — no AI call, no device run.**

---

### 12.44 · SCRUM-121: the join preview leaked raw placeholders, and the gate that should have caught it (2026-10-25)

**The defect, seen on glass.** `src/components/clan-join.tsx:129` rendered `<Label>{t('clan_preview')}</Label>` — a **message carrying three placeholders, called with no args** — so a player read `[MISSING "%{NAME}" VALUE] · [MISSING "%{ANCESTORS}" VALUE] ANCESTORS · …` **directly above the correct interpolated line** at `:131`. A reviewer found it on `HN…5386`; no gate did.

⚠️ **WHY EVERY GATE STAYED GREEN — and this is the part worth keeping.** `check:copy` rule 2 asserts that user-visible copy sits **inside `t()`**. This string **does**. **The rule was satisfied by the exact thing that was broken — a gate that checks the wrapper cannot see a broken call.**

**The fix.** The stray `<Label>` is **removed**, and the now-unused import with it. ⚠️ **No copy was invented** — doc 15 §8 owns the words, and the interpolated line below already carries the name and both counts. A ⚠️ comment now sits where the label was, so it is not re-added.

**The gate — `check:copy` gains rule 3.** For every **literal-key** `t(key)` / `t(key, …)` call, the message's declared `%{…}` placeholders must be supplied:

- ⚠️ **both locales** are read — the ZH message carries the same placeholders, so an `en`-only guard would pass a key that leaks in 中文;
- an **inline object literal** is checked **key by key**, so a *partial* object fails too;
- ⚠️ **what it cannot see is PRINTED, not implied** — **28** call sites use a dynamic key and are listed as *NOT statically checkable*; a helper/identifier arg is checked for *presence* only; and a check **fails if any `t()` call is split across lines**, so the last blind spot is provably empty rather than assumed.

**Fault-tested in BOTH directions, which is the point:**

| Run | Result |
|---|---|
| **Before the fix** | ✗ `clan-join.tsx:129  t('clan_preview') declares %{name} · %{ancestors} · %{members} but passes NO args` |
| **Fix reverted** | ✗ the same line, the same message |
| **After the fix** | ✓ `(0)` — and the literal-call count drops **153 → 152** |

⚠️ **And it found exactly ONE such bug in the tree** — the other 152 literal-key call sites were already correct. **A single leak, not a pattern**, and the gate now says so on every run.

**Scope: 8 new checks** (`check:copy` **7 → 15**) · `npm run check` **EXIT 0** · `npx tsc --noEmit` **0**. ⚠️ **The gate now imports `i18n.ts`**, so it needs `node_modules` — it already runs in CI's `app-checks` job *after* `npm ci`, and that job's comment now records why.

⚠️ **Not seen on glass:** the repro needs a **valid clan code** (the preview renders only once a code resolves). ⚠️ **The gate is the stronger evidence** — fault-tested both ways, where a screenshot proves one frame of one screen.

**US$0.00 — no AI call, no device run.**

---

### 12.43 · SCRUM-140 answered (staged): D now, A after B11 — and SCRUM-123 closes with its two confirms split out (2026-10-25)

**The answer, verbatim.** *"for 140 before i get the duns and play console go with option d then A when i get the duns and play console setup"* — a **staged** decision, recorded on `SCRUM-140`.

| Phase | Choice | Consequence |
|---|---|---|
| **Now → B11** | **D — defer the SDK; ship no ads** | No SDK integrated; the ad revenue line stays **$0**. ✅ **Nothing is lost** — the MVP has **no ads at all**, so D changes nothing today |
| **After B11** | **A — AdMob, one network at v1** | Executed by **`SCRUM-142`** |

⚠️ **The gate is the one the owner named: `SCRUM-76` (B11)** — the **D-U-N-S number and the Play Console organization account**. ⚠️ **`SCRUM-110`** (the Play Console listing — the store fallback 404s today) is a **likely co-gate**, because an AdMob app has to be **verifiable on a store**.

**Three tickets carry what the answer defers, each with its own gate — split out, not cut:**

| Ticket | What | Gate |
|---|---|---|
| **`SCRUM-142`** | **Integrate AdMob + wire the reward confirm** (the option-A half) | ⏸ **B11** and **`SCRUM-141`** |
| **`SCRUM-143`** | **Wire the store buy confirm** | ⏸ a **store screen existing** — there is none in the app |
| **`SCRUM-141`** *(filed earlier, re-gated)* | The **server-side credit grant** | ⏸ **B11 + `SCRUM-142`** — and it is a **prerequisite, not a follow-up**: without it a rewarded ad pays **nothing** |

**`SCRUM-123` → `Done`.** ✅ The card (`src/lib/confirm-card.ts` + `src/components/confirm-card.tsx`, measured off the boards) and ✅ the **three migrated clan `Alert`s** are delivered; the **two confirms** are split out above. ⚠️ **And the record is corrected:** `SCRUM-123` had been described as *"blocked on the ad SDK"*, and that was only ever **half** true — the **store** confirm needs a **screen**, not an SDK, and would not have been wireable even with the SDK chosen.

⚠️ **Two residual facts were carried into the new tickets rather than dropped:** the ad-funded photo has **no server-side grant**, and the store's **points** path has **no confirm on the board at all** — only the cash path does.

**US$0.00 — no AI call, no device run.**

---

### 12.42 · SCRUM-107 answered: the SDK read was done, and the answer was not the one the ticket expected (2026-10-25)

**The ask.** `SCRUM-123` was blocked on the ad SDK, which was blocked on `SCRUM-107` — *"read the Unity/LevelPlay + Meta Audience Network publisher ad controls **before any SDK selection**"*. Both halves had been open since **2026-10-05**, when the doc pages **404'd** and the session recorded them *"unverified rather than guessed"*.

**⚠️ Both were read, and neither said what the ticket expected.**

- **Unity (LevelPlay / Unity Ads)** — the **widest** publisher controls of the three (Advertiser Blocking · Category Filters · Age Settings · Ad Review · the **Ad Quality rules engine**, triggered on Title/Developer/package/website/store-content-rating, per app and per country). ⚠️ **But the rule engine only NOTIFIES** — *"you'll be notified by email (once daily)"* — **it does not block**; Ad Review is **impression-gated** (*"not yet eligible for review"*); and Age designation **does not** auto-set the age limits. Unity also ships *"Unblocking Insights"*, which prices the revenue you **lose** by blocking.
- **Meta Audience Network** — ⚠️ **there is nothing to read.** Its publisher docs cover **app bidding only** — **no category blocking of any kind**. ⚠️ **And the 404 was a URL MOVE**, not an absence: the docs relocated to `developers.facebook.com/documentation/audience-network/…`. **So FAN is a demand source, not an SDK candidate** — a scope correction, not a gap.

**⚠️ Two findings beyond the ticket, both dated:**

1. **AdMob removed three sensitive categories on 2026-10-23** — `Consumer Loans`, `Downloadable Utilities`, `Astrology & Esoteric` — *two days* before this was written. So the `loans` class has **no category on any network**; our own list is the only control. (doc 21 §8 item 4 → **RESOLVED**.)
2. **Consent no longer separates the candidates** — LevelPlay consumes **Google UMP** too, so doc 21 §4.4's tie-breaker (*"…which points at AdMob"*) is **void**, and was corrected in place.

**⚠️⚠️ AND THE DECIDING FACTOR WAS NOT IN THE TICKET'S QUESTION LIST.** The app is **Expo SDK 57 / RN 0.86.3** with **no `ios/`/`android/` directories** — native behaviour goes through **config plugins**, and the project **forbids hand-editing generated native projects**. Measured against that rule: **AdMob ships a config plugin** (the library calls it *the recommended install for Expo*), while **LevelPlay and AppLovin MAX document no Expo path at all** — which here means **a config plugin we write and then maintain**. ⚠️ AdMob's own prerequisites bind us, and they are **met**: RN ≥ 0.86.0 (we are on **0.86.3**), New Architecture (no Legacy path remains on RN 0.86), iOS ≥ 15.1, minSdk 24. ⚠️ **Expo Go cannot run it — wiring ads needs a development build.**

**No code and no gate, on purpose.** These are **vendor facts**, and doc 21 §8 item 2 already records that a vendor's category list must not be hard-coded because it is per-country and mutable — a rule this session proved by catching a removal **two days old**. `check:ads` stays **policy, not a runtime filter**.

**⚠️⚠️ AND THE RESEARCH FOUND A THIRD BLOCKER ON `SCRUM-123` THAT NOBODY HAD TRACKED.** The reward confirm promises **+1 photo for watching an ad**, and **that payout has no server-side path**: there is no client purchase/grant path at all, no `sign_in_grants` table, and `cartoonize_jobs.funding_source` is a planned column — all deferred to beta, with doc 10 citing **`SCRUM-18`**, which is **`Done`**. So the deferral pointed at a **closed** ticket and the blocker was **untracked**. Filed as **`SCRUM-141`** (split out, not cut) — the schema is already ready (`ledger_type` and `acquired_via` both carry `'grant'`), and the invariant is named: the ad credit **must** be a `grant`, never an `award`.

**Filed:** **`SCRUM-140`** (🎯 Decide — the ad SDK, recommending AdMob, **in the sprint**) · **`SCRUM-141`** (the grant path, **backlog**, ⏸ gated on 140). **`SCRUM-107` → `Done`.** **`SCRUM-123` stays `In Review`** — its remainder is now **three dependencies**, not one string.

**US$0.00 — no AI call, no device run; web research and Penpot reads only.**

---

### 12.41 · SCRUM-137 answered (option B): the confirm copy drafted from the boards, and the copy was never the only blocker (2026-10-25)

**The ask.** `SCRUM-123` (option A, the designed modal card) was **half built** — the card and the three migrated clan dialogs shipped in PR #69 — and its remainder is **copy, not code**: two of the six designed confirm dialogs have **no string in either locale**. `SCRUM-137` asked the owner for the signed-off bilingual strings; the owner answered **option B** — *"a proposed draft is written and the owner edits it. Faster, and the draft is a starting point rather than a commitment."*

**The draft was READ OFF THE BOARDS, not written from scratch.** ⚠️ **This is the part that matters**: the confirm boards already carry the copy, so almost none of it had to be invented. The plugin returned it shape by shape —

| board | slot | EN | 中文 |
|---|---|---|---|
| `5b Reward / one more offering` | title | Watch to prepare one more offering. | 观看以再备一份供品。 |
| | body | A short video unlocks one extra photo. Always after the ritual — never during. | 一段短视频，多一次拍照供品。仅在仪式之后 — 绝不在仪式之中。 |
| | primary · cancel | ▶ Watch · No thanks | ▶ 观看 · 不用了 |
| `9b Buy offerings · confirm` | title | Confirm — Wealth Bundle | 确认 — 财富套装 |
| | body | Wealth Bundle · $2.99. Google Play will ask you to verify. **(IAP sheet = placeholder in this wire.)** | 财富套装 · $2.99。Google Play 将请求您验证。**（示意：内购表单占位。）** |
| | primary · cancel | Buy with Google Play · Cancel | 通过 Google Play 购买 · 取消 |

✅ **The reward confirm's TITLE is double-signed-off** — it is on the board *and* verbatim in `doc 10`'s "UX copy" table (the ad-gated offer row), the strongest provenance any of these strings has. ✅ The board ZH is **already Simplified**, so it matches the shipped table without a SCRUM-95 pass.

⚠️ **THE BOARD'S STORE BODY IS A WIRE ANNOTATION, AND IT SAYS SO.** *"IAP sheet = placeholder in this wire."* / *"（示意：内购表单占位。）"* — a parenthetical that documents the wireframe to a reviewer and must **never** ship. So exactly **one** of the eight slots needs the owner's words, and the draft marks it.

**Proposed keys** (flat and dotted, matching `clan.leaveConfirm`'s form; the store's title/body take `%{item}` / `%{price}`, because the store sells five items at five prices and `OFFERINGS[].name` already carries the bilingual name through `localized()`):

```ts
'reward.oneMoreTitle' · 'reward.oneMoreBody' · 'reward.oneMoreWatch' · 'reward.oneMoreDecline'
'store.buyConfirmTitle': 'Confirm — %{item}'
'store.buyConfirmBody':  '%{item} · %{price}. Google Play will ask you to verify.'   // ⚠️ proposed: the wire parenthetical dropped
'store.buyWithPlay' · 'store.buyCancel'
```

**⚠️⚠️ THE FINDING WORTH MORE THAN THE DRAFT: supplying the words does NOT unblock the wiring.** Two gates sit behind the copy, and **neither is a copy gate** —

1. **The store confirm has no surface.** `src/app/` has **no store route**; the offerings exist only as data (`src/domain/catalogue.ts`). There is nothing to mount the card on. ⚠️ *(The ticket calls this confirm "spend **jade**", but the board's confirm is the **cash** path — `Buy with Google Play` — and the board's own note says the store takes **cash OR store points** (支持现金或商店积分), so the **points** path has no confirm on the board at all. That is one of the three questions sent back.)*
2. **The reward confirm IS the ad-gated offer.** `doc 10` names it *"Ad-gated offer (opt-in, post-ritual)"* — `+1 photo` for a rewarded ad — and the ad SDK is still unchosen: **`SCRUM-107`** is *"the one unsatisfied SCRUM-63 deliverable (⏸ gated on SDK selection, deferred by ADR-008)"*. Wiring a `▶ Watch` confirm today renders a button that **cannot watch anything**.

⚠️ **So `SCRUM-137` is `In Review`, not `Done`** — option B's own definition makes the owner's edit the last step — and **`SCRUM-123` stays `In Review`** for the same reason: its card and the three clan migrations are delivered; the last two confirms wait on **copy AND their surfaces**.

**US$0.00 — no AI call, no device run; the Penpot reads are free.** ⚠️ **Three questions went back with the draft:** which wallet the store confirm names (the ticket said "jade"; the board's confirm is the cash path; the board note says cash **or** store points) · whether the `▶` glyph ships (the `zoom` numerals precedent) · and the store's inconsistent wallet vocabulary (the board says 商店积分 / 积分, the shipped table says 功德点, `doc 10` names three wallets).

**✅ THEN THE OWNER APPROVED THE DRAFT, AND THE COPY LANDED (`src/lib/i18n.ts`, BOTH locales).** Eight keys — `reward.oneMoreTitle` · `reward.oneMoreBody` · `reward.oneMoreWatch` · `reward.oneMoreDecline` · `store.buyConfirmTitle` · `store.buyConfirmBody` · `store.buyWithPlay` · `store.buyCancel` — with `%{item}` / `%{price}` on the store pair (`OFFERINGS[].name` through `localized()`, so the five items need no per-item string).

⚠️ **PROVED WITH A REAL CALL, NOT BY READING THE DIFF.** A throwaway script resolved **all 8 keys in BOTH locales**, with interpolation: `store.buyConfirmTitle` → `Confirm — Wealth Bundle` / 确认 — 财富套装. `npm run check` **EXIT 0** (397 lib · 238 framing · 74 pathc · 34 ADR · 7 copy · 9 sprite) and `npx tsc --noEmit` **0**. ⚠️ **And the log carries TWO `✗` lines — they are DELIBERATE negative controls** (*"DELIBERATE WRONG BELIEF — must FAIL"*), which is why the **exit code**, not a `grep` for the glyph, is what proves the suite. The assertions that cover the new keys are `✓ EN and 中文 still define the same key set` (parity) and `✓ every message RESOLVES in both locales` (resolution).

⚠️ **STILL NOT WIRED, DELIBERATELY — AND NOW FOR A SECOND REASON.** The copy was this ticket's blocker, but it was never the *only* one: **both confirms' ACTIONS are missing too.** `grep -rn 'purchase|redeem|spend' src/app src/lib` finds **only prose** — there is **no client purchase path at all** — and `src/app/` has no store route, so the store confirm has nothing to confirm and nothing to mount on. The reward confirm's action is the ad-gated offer, whose SDK is unchosen. Shipping the strings is what makes the wiring *"a few lines once the words exist"*; wiring it today would ship a `▶ Watch` button that cannot watch anything.

✅ **`SCRUM-137` → `Done`** (its ask was the strings, and they exist). **`SCRUM-123` stays `In Review`** — the card and the three clan migrations are delivered; the last two confirms wait on their **surfaces**. ⚠️ **Two questions stay open for whenever the store screen is built:** which wallet that confirm names (the board's confirm is the cash path; the points path has no confirm on the board) and the store's inconsistent wallet vocabulary.

---

### 12.40 · Detect UP TO three, cartoonize one: the extra objects were not wanted (2026-10-19)

**The ask, verbatim.** *"After demonstrating it a few times, and gathering feedback. I decided that 3 objects generated max is not representative of the user's intent. The users' feedback says that the extra objects aren't wanted. So I decided that we will only have 1 object cartoonized. This means we should still detect if there is more than one object up to 3 objects but we should apply an analysis that assigns a probability factor to the objects and only cartoonize the one object with the highest probability."*

**What the pipeline actually did.** ① identify returned **≤3 objects**, and **all of them** went into the generator prompt — `stylePrompt` composed `Subject: A; then B; then C.` So one offering photographed on a cluttered desk came back as a low-poly **diagram of the desk**. ⚠️ **And the contradiction was already on the record**: `STYLE_TEMPLATE_V3.output` has always said *"One object only, centred, whole, clean silhouette"*, while the composed prompt named three subjects — noted in S66 as *"the template contradicts itself … Framing is a design decision, not a bug fix."* The template was right; the pipeline was wrong. → **ADR-002 Amendment 3.**

**The analysis — and the deliberate refusal to trust one number.** The probability is **computed by the code**, not read off the model. A VLM's self-reported confidence is uncalibrated and frequently absent (`moondream2` is a VQA model that answers in prose; the spike saw bare arrays), so making it the only signal would mean the decision is made by whichever field the model happened to emit. `rankObjects()` scores each object as a weighted sum of three terms — **only one of which comes from the model**:

| term | weight | source | why |
|---|---|---|---|
| `stated` | **0.6** | the model's **optional** `prominence` (0–1) | the only model-supplied term; a hint, never the whole answer |
| `order` | **0.35** | **position in the answer** | the identify prompt already asks for *"largest and most central first"* — position is a **measurement**, not a guess. Object 0 → 1.0, the last → 1/n |
| `count` | **0.05** | `count > 1` | a **tie-break**: the narrowest order gap is `0.35 / 3 = 0.117`, so it can never out-rank a better-positioned object |

Weights sum to 1, so a score is already in 0–1; the set is then **normalised into a probability distribution that sums to 1**, and `selectSubject()` takes the **argmax**. When nothing is stated the neutral default **0.5** applies to *every* unstated object — a constant that cannot change the argmax among them, so the ranking falls through to `order`.

⚠️ **THE FIRST WEIGHT SET WAS WRONG, AND A SMOKE TEST FOUND IT — NOT REVIEW.** The first cut was `0.5 / 0.4 / 0.1`, and it looked reasonable. Run against a realistic answer it produced a **DEAD TIE**: two objects, the second explicitly ranked **0.9** by the model, scored **0.650 vs 0.650** against the unstated first — so the model's own ranking was worth *nothing*, and array order decided. The cause is structural: at n=2 the `order` gap is `order_weight × 0.5`, so `order` could out-shift a `stated` swing of the same size. `0.6 / 0.35 / 0.05` fixes it (**0.715 vs 0.650**), and the case is now an assertion. *A weight is a claim; it has to be run, not reasoned.*

**The decision is enforced by the TYPE, not by the doc.** `stylePrompt(subject)` takes **one** object instead of an array — there is no expression that can hand the generator a list, and a caller holding three objects has to choose one. `STYLE_TEMPLATE_V3.output`'s *"One object only"* is now simply true.

⚠️ **One consequence, flagged rather than assumed: a subject's `count` is RECORDED but NO LONGER RENDERED.** The prompt used to read `3 × candle`; with one object that would contradict the clause the whole decision rests on. It stays on the identified object (diagnosis, and the `count` term). *If a multi-instance subject should render as multiple items, that is a one-line change to `stylePrompt`.* ⚠️ **Also decided, not asked:** `prominence` is an **optional, loosely-typed** hint (`z.union([z.number(), z.string()])`, normalised by `prominenceOf()`, which **drops** anything non-finite and **clamps** the rest) — a malformed cosmetic field must never fail the whole answer and buy a **≈US$0.09** re-probe.

**Guards — `check:pathc` 48 → 74, fault-tested 13 times (13 breaks → 13 reds, 0 survivors).** Sixteen assertions are behavioural (the ranking, the distribution, the tie-break invariant, the clamping, the empty set, the strong-vs-weak hint) and **four read `pathc.ts`** and assert the pipeline really calls `selectSubject(objects)` and really passes `stylePrompt(subject)` — **never the array**. ⚠️ The array form is asserted **absent**, because that is exactly the defect being fixed: `stylePrompt(objects)` restored turns **2 RED**. The strongest check is the weight invariant — `count < order / MAX_OBJECTS` — which is what a careless retune breaks. **`tsc` 0 · `npm run check` exit 0.**

**✅ VERIFIED WITH A REAL CALL — one Path C run, ≈US$0.091, and the sprite was LOOKED AT.** ⚠️ The hosted orchestrator could **not** be redeployed from this worktree (no Supabase access token), so the run was driven **through the worktree's own `runPathC`** by a Deno harness against the **real fal API**, on the spike's own multi-object input **`S09.jpg`** (587,913 B, uploaded to fal and byte-verified).

| | |
|---|---|
| **detected** | **3** — `Orange [orange, yellow]` · `Lemon [yellow, green]` · `Apple [red, pink]` |
| **logged** | `subject: "Orange" (0.38) chosen from 3 detected — "Orange" 0.38, "Lemon" 0.33, "Apple" 0.29` |
| **sprite** | **1408 × 768 RGBA WebP · 49,704 B · 78.5 % fully transparent · 20.0 % opaque · alpha 0 at all four corners** |
| **looked at** | **ONE low-poly orange with a leaf.** Composited on magenta: clean, no leftover background |
| **the "before"** | the spike's **already-paid-for** `spike/results/path-C/S09__pathC_v3_t2i.jpg` — **the SAME input**, old pipeline: **three** fruits (green lemon, orange, red apple) spread across a landscape frame |
| **cost / latency** | **91,000 micros** · **17,894 ms** · **0 retries** |

⚠️ **AND IT FOUND SOMETHING NO OFFLINE TEST COULD: the model returned `prominence: 1` for ALL THREE objects.** The hint **saturated** — so the `stated` term was a constant, it cancelled out, and **`order` decided**. That is precisely the case `PROMINENCE_WEIGHTS` was designed for, and it is now **measured rather than argued**: had the design trusted the model's number alone, this run would have had **nothing** to rank on. *(It also implies the weight the model's hint actually carries is often zero in practice — worth re-deriving if the prompt is ever tuned to produce a spread.)*

⚠️ **NOT verified on glass — and that is a DEPLOY blocker, not a code one.** The hosted orchestrator still runs the **old** code, so a device run *today* would still produce three objects. Redeploying needs the project's own command — `npx supabase functions deploy cartoonize-orchestrator --project-ref yercgevebxvtzkgctfai --use-api` — which needs a Supabase access token **this worktree does not have** (`~/.supabase/access-token` is absent; `supabase login` is interactive). ⚠️ **The connector's deploy was deliberately NOT used as a workaround:** it takes a single file or a pre-built zip, while the orchestrator is **multi-file** (`../_shared/env.ts` · `http.ts` · `pathc.ts` · `pathtemplate.ts`) — a hand-rolled zip is exactly the wasted round-trip this repo's notes warn about. **One command from the owner unblocks the glass run.**

---

### 12.39 · The four cosmetics: the controls move to the thumb, the pills halve without losing their targets, and the fire stops being a sticker (2026-10-18)

**The ask, verbatim.** *"zoom controls … positioned right above the camera shutter button not at the top of the window and the 1x 2x 4x buttons are too big"* · *"the hint … is white font with no background, that makes it hard to spot in areas with a light background or areas with bright light … add a background with rounded corners … it must not be touching the bottom or sides of the window, it has to be floating. Do not use full opacity"* · *"the offering size on the ritual page is still too small — make it twice as big as it is now"* · *"the Fire is too dead — add some subtle animation to the fire slightly swaying, slightly growing and shrinking, slow pulsing of brightness."*

**The placement cost no absolute positioning.** The zoom strip had been laid out *after* the hint in the flex tree, which put it at the top of the window — the far corner from the thumb on a screen whose whole gesture is one-handed. The fix is one property: `styles.hud` carries **`flex: 1`** and the shutter row gives its own `flex: 1` up, so the HUD absorbs every leftover dp, the read-out / track / presets land at the bottom, and the hint stays pinned to the HUD's own top edge. ⚠️ **The gate asserts the ORDER, not a pixel** — `styles.hud` < `styles.zoomRow` < `styles.shutterRow` in the render — because the request was about position, and a pixel assertion would go red on any re-tuning while missing a genuine reorder.

**⚠️ "Half the size" could not be taken literally, and the reason is a rule this project already holds.** Halving the `Pressable` would have halved the **touch area**, and 44 dp is the floor for this app's 40–50s audience (doc 15 §8 · `responsive.css` · `TOUCH_TARGET`). So the target keeps its 44 dp box and the **visible** pill becomes a child at `ZOOM_PILL_SIZE = TOUCH_TARGET / 2` — the picture halves, the hit area does not. The label moved `body` → `caption` so it still fits at system font scale ×1.5, and the row gap went `md` → `xs` because the gap is now between **targets** rather than between the pills the eye sees. ⚠️ **`hitSlop` was considered and rejected: React Native clips it to the parent's bounds**, so a slop crossing the row's own height does nothing at all — a silent no-op that looks like a fix.

**The hint chip.** Cream text with no background over a live camera vanishes against a pale wall or in daylight. Both hint lines on the burn screen now sit in `hintChip`: `radius.pill`, **`opacity: 0.72`** (partial, as asked — the camera stays visible through it), `marginHorizontal: space.lg` + `maxWidth: '88%'` so a long line **wraps rather than reaching the glass**, and it never reaches the bottom edge. ⚠️ **The label's own 0.85 opacity was removed**: the chip's translucency is the fade, and stacking the two would have greyed the words. Composited over a blown-out white scene the cream text still measures **≈7:1** against its own chip — the fill darkens what is behind the words without dimming them below AA.

**The offering, and the fire.** `OFFERING_SIZE` **132 → 264** — the board's own measured 132 × 96 is a floor, not a ceiling; every flight transform is relative to the box's centre, so the drag, the arc and the return needed no change at all. The fire only ever moved when an offering landed, so between throws a still image sat over a live camera and read as a sticker: one endless loop (2.6 s each way, `Easing.inOut(Easing.sin)`) now drives a **sway** (rotate ±2°), a **breath** (scale ±3 %) and a **brightness pulse** (glow opacity 0.78→1, flame 0.94→1). ⚠️ **Three choices there are load-bearing and each is pinned by a check:** the loop is on the **native driver** (an endless JS-driver animation would compete with the throw's JS-driven flight for the whole ritual) · **`isInteraction: false`** (an endless loop that claimed the InteractionManager would starve the screen's own `runAfterInteractions` sprite signing) · and the idle motion is **`Animated.multiply`ed into** the flare/smoulder reaction rather than replacing it, so a throw that lands mid-breath still flares. ⚠️ **The fire is two views now — only the flame sways.** The ember bed is the ground the fire stands on, and tilting the pit would read as the ground tilting. The graded point moves **≈0.4 dp** at the extremes (the pivot is 12 dp from the heart), far below the bands' resolution (±14.55 / ±39.40 / ±96.97 art units), so no throw can change band.

**Gated, and every gate fault-tested.** `check:framing` **193 → 205** (12 new checks in section ⑤). ⚠️ **Each one was broken once and observed going red — 12 breaks, 12 reds, 0 survivors**, in three rounds, each restored to green: the shutter rendered before the strip · the HUD's `flex: 1` reverted · the pill's `minWidth` made a literal · the pill inlined into the Pressable · both hints returned to bare `<Text>` · `maxWidth` dropped · the chip made opaque · the label faded again · `IDLE.swayDeg` literalled · `isInteraction: false` dropped · the multiply replaced by a plain scale · the bed given the sway. `tsc` 0 · `npm run check` exit 0 · `expo export --platform android` succeeds.

⚠️ **VERIFIED ON GLASS (S66), and it found one pre-existing bug.** The whole chain ran on a real device — **25128PC17G · Android 16 / SDK 36 · 720 × 1600 px @ 320 dpi = 360 × 800 dp**, in **Expo Go 57.0.9**, `adb`-driven (`adb reverse` + `adb shell input` + `screenrecord`/`ffmpeg`), with **`demo=1` throughout so nothing was spent and no real ritual was started**. Measured: the zoom strip sits **directly above the shutter** and the pills are halved (the a11y dump lists hint · `1×` read-out · `1× 2× 4×` · the shutter at y 1428) · the `/capture` preview is **full-screen in 6/6 controlled runs** (3 cold launches + 3 in-app navigations) · the offering's box measures **264 × 264 dp** in a 360 × 800 screen · the fire **animates** (the flame's bright core swings **7 px**, its pixel count breathes **±3 %**, while a camera-only control region is **byte-identical**) · and the throw was captured **frame-by-frame**: the offering leaves the hand at **t≈1.4 s**, arrives at the fire at **t≈1.9 s**, the fire **flares**, and the grade lands as **"Graze ±52.21 px" with a Confirm button**, the offering charring on the coals at the scripted 28 % opacity. `capture → crop → preparing → burn → reward` all render; **logcat shows no JS errors or warnings**. ⚠️ **The bug it found is NOT this work's:** the `/burn` preview renders as a **360 × 360 dp square**, so the ember bed draws over black — **A/B measured, it clips identically on HEAD~1**, which makes it pre-existing *and* makes it the owner's own S65 report ("the ritual camera overlay is not full screen") that S65 could not reproduce. ⚠️ **And one question is still the owner's, not mine:** the chip was applied to **both** hints on the burn screen (the wording pointed at the bottom one, but both had the identical defect). If only the bottom one was meant, the top reverts in one line.

---

### 12.14 · The lasso's raster was screen-sized: an "honest limit" that was false, and a masked offering that reached the styler at a fifth of the detail (2026-10-18)

**The owner's report.** *"the lassoed image was not cartoonized"* — after a full lasso run that completed `styled` and cost 91,000 micros. ⚠️ **Every number in that receipt was plausible**, which is the point of this entry.

**What it actually was.** Not the mask. The mask view rendered correctly and the rasterized PNG was **correct** — but it was **280 × 280 px**. `Svg.toDataURL()` called with no size renders the **VIEW**, and the view is laid out in **dp** (`Bitmap.createBitmap(getWidth(), getHeight())` is that view in *pixels*). The rect path cuts the same selection from the photo's own **1313 × 1313** pixels, so the two modes differed by **≈22× in pixels (≈5× linear)** and the masked offering arrived at the styler as a smear.

**⚠️ And the defect was hidden by a FALSE "honest limit".** `crop-frame.ts`'s header listed it as a deliberate, accepted limit: *"THE RASTER IS SCREEN-SIZED … That is still at or above the upload budget's own 1080 px ceiling"*. **Measured: 280 px — BELOW the ceiling.** `crop.tsx` passed no `options` for the same reason, believing the view's bounds meant *"as big as the photo is drawn"*; they mean as big as the **SCREEN** draws it. **A false limit is a defect with a permission slip** — so both comments now carry the measurement instead of the reassurance.

**The fix.** `maskRasterSize(regionPx)` — pure, in `crop-frame.ts`: the raster is requested at the region's size **in the photo's own pixels** (the same space `rectToImagePixels` crops in), capped at `CAPTURE_MAX_EDGE_PX`, because `boundedJpegBlob` shrinks to that ceiling anyway and an uncapped request for a full-photo selection would allocate 3000 × 4000 as ARGB_8888 (48 MB). `rasterRequestSize` — in the screen, where `Platform`/`PixelRatio` are importable — converts the units: **Android reads `options` as PIXELS, iOS as POINTS × the screen scale.** That trap is real and the old comment had identified it; the answer was to convert, not to give up the size.

**Measured on glass** (HN…5386 · Android 16 · density 2): `region 140 × 140 dp` → `maskPixels 1313 × 1313` → raster request **1080 × 1080**; base64 **114,880 → 962,464 chars**. The raster was **rendered on screen and compared with the mask preview** — the octagon, the photo inside it and the flat fill outside are unchanged, only sharper.

**⚠️ How it was found for US$0.00.** A temporary probe that **displayed the raster instead of sending it**. Three hypotheses were killed by *looking*: an inverted mask, an unrendered `SvgImage`, and a mis-computed `region`. **The receipt could not have told us any of that.**

**The same run's two other asks, taken from the board.** `EN · 4 Burn` draws `art · held offering · car D` at **132 × 96 centred (133, 686)** with the swipe hint at **y 790–810** → `OFFERING_SIZE` **72 → 132** and `REST_AT.y` **0.74 → 0.81** (centre **1184 → 1296 px** on this device). ⚠️ **Recorded consequence:** the hand→heart gesture lengthens to **296 dp**, where the board's own pairing (heart at 0.557) gives **216 dp**. The grade is unaffected — bands are radii from the heart measured at RELEASE.

**Gates.** `check:framing` **185 → 193** (five pure assertions on the raster size, two source assertions that it reaches `toDataURL` and that the platform units are converted); **fault-tested TWICE** (cap removed → **3 of 193 red**; `toDataURL(finish, undefined)` restored → **2 of 193 red**). ⚠️ **The pre-existing assertion `cropSrc.includes('rasterizeMask()')` went red on the change** — the gate caught it, and it was upgraded rather than deleted. `npm run check` exit 0 · `tsc` clean.

**⚠️ Still open — asked, not guessed.** *"the ritual camera overlay is not full screen"* is **not reproduced**: both camera screens render `CameraView` with `StyleSheet.absoluteFill` inside a `flex: 1` screen and `_layout.tsx` sets `headerShown: false`, and a screenshot on glass shows the preview **edge-to-edge**, matching the board's full-board `art · bg · base`. The one **measured** discrepancy is the fire's heart — the board puts it at **0.557** (`art · aim sight` centred at y 470 of 844) while the code has **`HEART_AT.y` 0.44**, raised 12 % on the owner's own S64 instruction.

### 12.13 · The hosted project was three migrations behind, and a fresh worktree is not linked (2026-10-09)

**The finding, measured.** `npx supabase migration list` read **remote 11 / local 14**. Three migrations — `0012` (*clan_management_api*), `0013` (*clan_head_exit*) and `0014` (*clan_successor_rank*) — had **never been pushed**. So the **entire clan system that `main` had just merged was dead on the live backend**: `set_member_role` · `remove_member` · `leave_clan` · `rename_clan` · `delete_clan` · `clan_book` were all **404 by absence**, and SCRUM-82's fixed award path was running against a schema that predated its own guard.

⚠️ **The S34 handover asserted "the hosted project was last verified at 12/12" — it was 11.** A remembered number is not a measurement. This is the second time this project has been bitten by a carried-forward total (see [[project-costs]]'s rule about re-deriving a figure from its inputs), and the honest generalisation is the one already in AGENTS.md: **re-derive, don't copy forward.**

**The trap that made it invisible — a fresh worktree is NOT linked.** `supabase link` writes `supabase/.temp/` (project ref, pooler URL) and `.temp` is **gitignored**, so **local link state is per-worktree**. A session that notes "the CLI is linked" is describing *its own worktree*; the next session's fresh worktree is unlinked, and every `migration list` / `db push` fails with *"Cannot find project ref. Have you run supabase link?"* — which reads like a missing credential, not like "you are about to check the wrong thing". **Re-link and re-read the remote count before any push** (this is trap 8's rule, and it is now the first thing the S35 session did).

**The fix.** `db push --dry-run` first (to print the exact pending set rather than trusting a count), then `db push --yes` — all three applied. `migration list` now reads **14/14, no drift**. ⚠️ Checked first that none of the three touches `app_config` (the kill switch): **they do not** — the ability to kill every user's session is not something to discover mid-push. No spend: a push is free.

**Proved by a real call, not by a count.** With the service-role key, `GET /rest/v1/` (the PostgREST OpenAPI root) now lists the full clan surface — **14 clan/role RPCs**: `create_clan` · `join_clan` · `leave_clan` · `set_member_role` · `remove_member` · `rename_clan` · `delete_clan` · `clan_book` · `clan_role_of` · `is_clan_head` · `is_clan_member` · `preview_clan` · `new_clan_code` · `reroll_clan_code`. ⚠️ The `anon` key **cannot** read that root any more — it answers **401 `Invalid API key` / *"Only the `service_role` API key can be used for this endpoint"*** — so the introspection itself needs the service key (a read, not a mutation).

**A posture finding, recorded rather than "fixed".** `clans_select_member` is `using (is_clan_member(id) or created_by = auth.uid())` — a **table-level** policy, so **any member can read `clans.code` by selecting it**. The client's gate on the invite surface is therefore a **UI** gate, not a security boundary. Tightening it is an **RLS / security-posture decision** (a PM call), not a client change — and a new `clan_invite_code` RPC gated to head-power would be **security theatre** while `clans` stays member-readable. Recorded on **SCRUM-50**.

**Client defects this session's gate found** (full detail on [[follow-up-items]]): `invites.ts` **truncated a nine-character code** (`/join/ABCDEFGHJ` returned `ABCDEFGH` — the guess its own contract forbids) · the scan duplicate check compared **raw payloads**, so the same code as a link and then as a paste read as **two** scans · the join screen **collapsed "bad code" into "offline"**, so an unreachable shrine told a user their family's code was wrong and the invite was **never retried**. All three were found by writing the intended behaviour down as a **test** rather than as a comment.

---

### 12.12 · SCRUM-46 — the clan management API (2026-10-08)

**What was already there.** `clans` · `clan_members` · `create_clan` · `preview_clan` · `join_clan` · `reroll_clan_code` · `save_ancestor` · `is_clan_member` · `clan_role_of` · `is_clan_head` · `enforce_ancestor_cap` all shipped with PR-2/PR-3. What SCRUM-46 adds is the half doc 15 §3 *promises* and nothing implemented: **the role ladder, leaving and removal, rename, delete, and the Book of Tributes read path** — plus the anti-abuse limits §5.2 hands to this ticket.

**Migration `0012` — 12/12, no drift.** The real gap was RLS, not logic: `clan_members` had a **SELECT policy only**, so role changes and leaving had *no path at all* and the tempting fix was SECURITY DEFINER. Adding `clan_members_update_head` · `clan_members_delete_head_or_self` · `clans_delete_head` closes it and keeps **all five management RPCs SECURITY INVOKER** (RULE B). Only `clan_book` is elevated — RULE B's **fifth** named exception, because a NON-member must read the anonymised projection `tributes_select_member` will not grant.

**Three decisions this ticket owned (doc 15 §10), taken and recorded.**
1. **§10.5 Book window → HIDE, not purge.** The spec's own wording is a *read* rule (*"shows and QUERIES the last month only"*), §5.3 promises a leaver their entries *stay*, and purging needs a scheduler `pg_cron` deliberately has off. Hide → purge stays open later; purge → hide does not.
2. **§5.2 anti-abuse → 10 clans per user · 3 joins per hour.** doc 11 §5's "≈3× the fastest honest play".
3. **§10.4 head exit → promote-first**, the spec's own proposal. ⚠️ **The PM confirmation is filed as `SCRUM-84`** — this is the documented reading, not a decision taken here.

**⚠️ Two real defects the verification found — both in this migration's first cut.**
1. **The joins-per-hour limb was DEAD LOGIC.** It was written as `10`, equal to the clan cap — but a membership *is* a clan, so the clan limb always binds first and the hourly limb can never fire. Now `3`, and both the pure gate and C11 assert the ordering holds.
2. **The `≥1 head` invariant would have BLOCKED a GDPR deletion.** As a *hard* DB invariant it fires when a co-head who is not the founder erases their data and legitimately orphans a clan — i.e. `delete_my_data()` would have failed. Fixed by exempting the case where the member's **profile** is gone, which works because the trigger is `DEFERRABLE INITIALLY DEFERRED` (by COMMIT the profile is deleted, so `delete_my_data`'s existing order needs no change). Deferral also buys the two things an immediate trigger cannot: `delete_clan`'s cascade works, and **promote-then-leave in one transaction** is allowed — exactly the §10.4 UI.

**The verification — `supabase/tests/clan_management.sql`.** C1–C12 + teardown, every assertion RAISING, so the run is green or red. It drives the API as **real signed-in users** (`set role authenticated` + a real `request.jwt.claims`), not as the owner, so RLS is genuinely in the path. It proves: the founder is the only head · a code joins instantly and a bad one fails loudly · **an elder cannot promote, invite, rename or remove** · head is not assignable and the founder's role is immutable · **the sole head is refused when leaving and the founder may leave once a co-head exists** · the invariant fires **in the database** (`set constraints … immediate` is what makes a *deferred* error observable) · the Book's two projections, the 45-day row hidden **but still present**, and `private` withheld from non-members · delete cascades to members, tributes and burns · **both** anti-abuse limbs.

**⚠️ Two harness facts, measured — they matter to every SQL test here.** `set_config(…, is_local := true)` and `SET LOCAL` **do not survive across statements** under `run-sql-tests.sh` (psql autocommit): each statement is its own transaction, so `SET LOCAL` even warns *"can only be used in transaction blocks"*. Session-scoped `SET ROLE` / `set_config(…, false)` is the form that works in BOTH runners. And a `pg_temp` table grants **nothing** to PUBLIC — the test needs an explicit `grant … to authenticated`, or its first read/write as a user fails. *(`pr3_verification.sql` uses `SET LOCAL`, so it only works on the CLI-migration path, not `run-sql-tests.sh` — recorded, not changed.)*

**Gates:** `tokens 36 · domain 45 · slice 36 · throw 33 · ads 51 · wire 43 · session 17 · pathc 38 · sql 12 · adrs 34 · contrast 22 · responsive 21 · lib 153` (+ the new SQL file, which `run-sql-tests.sh` picks up automatically). **Fault-tested:** flipping the pure rules to 10/10 and to allow-any-role turned **7** `lib` checks red; removing the trigger's profile exemption turned **C12** red with the expected message.

**Spend: US$0.00** — no fal.ai call, no deploy: `npm install`, the local gate suite, and a local Supabase stack on Docker. The invariant, the caps and the Book were proved against a **real Postgres 17.11**, not asserted.

**Left for SCRUM-46:** ⬜ **the QR half** — SCRUM-50 owns the scanner and the rendered QR (needs `react-native-svg` + a QR lib, which are native modules and so want a dev build). ⬜ **the Home clan card**, which needs a Home design pass: the signed-off Home layout has **no free band** for it. ⬜ **first-run routing** — deliberately NOT changed, because whether the fork replaces the slice's auto-create is **`SCRUM-83`**.

### 12.12d · SCRUM-83 answered (option E) — the first burn is a tutorial (2026-10-08)

**The decision**, verbatim: *"the first burn should be a tutorial, a demo to the user. so no clan involved and no real points to contribute to any clan. after the tutorial build the PATH C mentioned in the ticket."* Recorded on `SCRUM-83` (now **Done**); built under **`SCRUM-85`**.

So the first-run sequence is **tutorial → your family's altar** — replacing the silent auto-created *"My Altar"*. Option C (the fork) is now the thing the tutorial hands off **to**, which is the shape none of A–D described.

**⚠️ THE CONSTRAINT THAT SHAPED THE BUILD — the tutorial must not spend AI money.** A demo that ran a real Path C generation would cost **≈ US$0.09 for every new user** — the unmetered bill doc 10 §6 put a ceiling on — and it would be **invisible**, because it happens *before* any quota, clan or `app_config` budget row exists to bound it. So the demo **skips `registerCapture` · `uploadCapture` · `requestCartoonize` entirely**, and the "preparing" beat is a local timer (`TUTORIAL_WAIT_MS`).

A useful consequence: **no new asset was needed.** `burn.tsx` never renders the sprite — it is the offering's *identity*, not its picture — so the tutorial carries the captured photo straight through. A bundled demo sprite would be decoration, not a demo.

**`src/lib/tutorial.ts` — the invariants as DATA.** `TUTORIAL_CONSEQUENCES` states `createsClan · awardsPoints · writesLedger · callsServer · callsAi` — all `false`, and a gate asserts every one. A future change that wires the demo into the server or the AI has to **delete an assertion that says why**, rather than quietly reintroducing a per-user cost.

**`DemoReceipt` is a DIFFERENT TYPE from `BurnReceipt`**, so demo money cannot be rendered by the code that renders the server's. It carries `balanceDelta: 0`, and it uses the **real award maths** (`computeAward`) with no new-ground and no streak bonus — so a Devout throw demos **600**, the real single-burn number. Honest, and banked nowhere.

**`ensureClan` is DELETED, not deprecated.** The SCRUM-82 shortcut is gone from `src/lib/clan.ts` (file removed), along with `planClan` and `SLICE_CLAN_NAME` from `clan-rules.ts`. A helper whose comment says *"the real flow is SCRUM-46/50"* is an invitation to wire the shortcut back in, so `check:lib` §9 was rewritten to assert only the NAME rule that create and rename still need. `reward.tsx` now calls `myClans()`; **no clan** routes to the fork — **not** a retry, because a retry fails identically forever, which is how the old failure presented.

**One latent bug fixed on the way:** `preparing.tsx` was the one hop that **bypassed `toBurnParams`** and pushed raw params — precisely the pattern `route-params.ts` was written to prevent, and the reason a new flag can vanish silently. It now uses the builder.

**Proof.** `check:lib` §12 (20 checks: the five invariants, the first-run decision, the fork hand-off, the demo receipt's arithmetic and shape, the flag's parsing) · **`check:wire` §5** (9 checks: the flag on both builders and both readers, a REAL hop carrying **no** param at all, the four-hop chain, and a deliberately **dropped** flag reading as a real turn). **Fault-tested both ways:** `callsAi: true` turns 2 lib checks red; dropping the flag at the burn hop turns 2 wire checks red.

⚠️ **Parity caught a real miss:** the tutorial copy was added to EN and *not* 中文 — `check:lib`'s locale-parity assertion failed, which is the check doing exactly its job.

**Gates:** `wire 43 → 52` · `lib 210 → 229` · 13 migrations · 0 TS errors. **Spend US$0.00** — the tutorial's whole point is that it costs nothing, and building it cost nothing either.



**The decision.** The PM answered with a **hybrid**, not either option I offered: *"if there is no co-head, prompt leaving clan head to name a successor, if none named, promote automatically the oldest elder by time of joining the clan."* Recorded on `SCRUM-84` (now **Done**), and folded into doc 15 §3/§5.3/§10 item 4.

**⚠️ This superseded a shipped behaviour.** `0012` implemented pure promote-first — a sole head was **refused**. That is wrong now, so `leave_clan` is **re-specified in migration `0013`**, never edited in place.

**Migration `0013` — the ramp.** A head-power holder leaving: another holder exists → leave; else a **named** successor is promoted to co-head, else the **oldest elder** (`order by joined_at asc, user_id asc`) is promoted, else **refused**. Three implementation notes worth keeping:

* **`drop function` first.** `leave_clan(uuid)` and `leave_clan(uuid, uuid default null)` are *different functions* to Postgres, and the default makes the 2-arg form callable with one argument — leaving both makes every 1-arg call **ambiguous** ("could not choose the best candidate function"). The old signature has to go explicitly.
* **The successor becomes `co_head`, not `head`.** §3 keeps `head` the founder's immutable fact, `set_member_role` already refuses to assign it, and the deferred ≥1-head trigger counts head *power* (head OR co_head) — so a clan led by a co-head is valid. Making the successor literally `head` would make "who founded this clan" mutable.
* **The `user_id` tiebreak.** Two elders who joined in the same second must resolve **deterministically**; a rule that picks a different successor on a second run is not a rule.

**⚠️ The one case the instruction does not cover**, flagged on the ticket rather than silently decided: **no co-head, no elder, nobody named**. "Promote the oldest elder" has no candidate, so it **refuses** and names both exits. The alternative — auto-promoting an arbitrary *member* — would invert the ladder in exactly the case where the clan is least supervised.

**Client + screen.** `leaveClan(clanId, successorId?)` returns *what happened* (`successor`, `auto_promoted`), and `planLeave` in `clan-roles.ts` mirrors the ramp purely so the screen can **prompt before the tap**. Two details a screen would have got wrong:

1. **The refusal is decided by the pure mirror BEFORE the call**, so what the user reads is our translated copy. The server's refusal is an English sentence (`42501`) — `LEAVE_REFUSAL_KEY` exists so a 中文 reader does not meet it mid-flow.
2. **"Leave without naming one" is offered only when the fallback can actually run** (`auto_promote_then_leave`). At any other point it would lead straight into the refusal — a button that lies.

**Proof.** `clan_management.sql` **C13** — five purpose-built fixtures with **explicit `joined_at`** (which also keeps the joins-per-hour limb clear): two elders where the older must win · a named successor · a **same-second tie** · the no-candidate refusal plus both validation refusals · a co-head clan where nobody is promoted. Plus the end state read **as the owner**, so RLS cannot flatter it. And `check:clanapi` grew a **`p_successor`** section — the argument name `tsc` cannot check — with `p_successor` **omitted** (the SQL default) and **named**.

**Fault-tested:** flipping `order by joined_at asc` to `desc` turns C13's *"the OLDEST elder"* assertion **red**.

**Gates:** `tokens 36 · domain 45 · slice 36 · throw 33 · ads 51 · wire 43 · session 17 · pathc 38 · sql 13 · adrs 34 · contrast 22 · responsive 21 · lib 200 → 210` · `check:clanapi 55 → 69`. **Spend US$0.00.**

**⚠️ Clarified by the PM the same day:** *"if there is a cohead and another cohead leaves without nominating the cohead becomes the only cohead."* — i.e. **the ramp does not fire while another head-power holder remains**: a co-head leaving needs no nomination, nobody is promoted, and the survivor is simply the only co-head. That was **already the behaviour** (`v_others` is counted before the ramp), but it **was not asserted** — fixture E only covered *the head* leaving with a co-head present. Two fixtures added, both asserting the **strong** form (*no other member's role changed*, not merely that the leaver got out):

* **F** — founder head + two co-heads + an elder → one co-head leaves → the survivor is the only co-head, the founder is untouched, and **the elder is still an elder**.
* **G** — **two co-heads and NO `head` row** (reachable once a founder has left) → one leaves → the survivor is the **sole head-power holder** and **the elder is still an elder**. This is the case where a misplaced ramp would have dragged an unrelated elder up the ladder.

Also asserted in the pure mirror (`check:lib`) and over real PostgREST (`check:clanapi` **§9d**) — three layers.

⚠️ **And the fixtures caught a real interaction:** F/G added memberships to u1/u2, and C11's 11 spare-clan heads split across two keepers pushed **u2 to ELEVEN — over the 10-clan cap**. The trigger correctly refused it, which failed the *whole file at its COMMIT* rather than in an assertion (a confusing failure mode, worth knowing). The spares are now spread across **three** keepers and every keeper stays under the cap. `clan_management.sql` GREEN · `check:clanapi` **77/77** · `lib` **234**.

#### ✅ ANSWERED on SCRUM-84 — the RANK a successor is promoted INTO (2026-10-08, later)

The PM's follow-up did not resolve from its wording alone (*"it will depend if the new nominated head is joining a co-head"*), so the question was left open and the code was made to **refuse to let it drift silently** — the rank was pulled out of the `UPDATE` and asserted from three directions. The PM then settled it:

> **"hand over to a new head if no co-head, co-head if co-head already exists."**

That is one sentence of SQL: **the successor INHERITS the rank of the person they succeed** — `set role = v_role`. Migration **`0014`** (a NEW file; `0013` is applied and is never edited).

| Who leaves | Who is promoted | The clan ends up with |
|---|---|---|
| a **`head`**, no co-head | the named successor, else the oldest elder → **`head`** | **one `head`** |
| a **`head`**, with a co-head | **nobody** — that co-head carries on | a **co-head** leads ← *"co-head if co-head already exists"* |
| a **sole `co_head`** (no `head` row) | → **`co_head`** | a **co-head** leads |

⚠️ **This reverses `0013`'s rationale on `head`, deliberately.** `0013` refused to promote into `head` because `head` was "the founder's immutable fact". **What survives is the FOUNDING fact** — `clans.created_by` still records who founded the clan and is never rewritten (C13 now asserts that *after* a succession has moved the headship). What changes is that **headship no longer dies with the founder**, which is the entire point of a line of succession, and it means a clan may have a `head` who did not found it. ⚠️ `set_member_role` **still refuses** `head`: the ladder appoints co-heads, and **succession is the only path to headship**.

**Asserted as a PAIR, so neither value can be hard-coded.** Fixture **A** (a departing `head` → `head`) and the NEW fixture **H** (**no `head` row** at all, a sole co-head → `co_head`) are deliberately opposite: hard-code *either* value and one passes while the other fails. Plus:

| Layer | What pins it |
|---|---|
| `check:lib` | the pure plan carries **`promoteTo`** — the rank was pulled out of the `UPDATE` and made reviewable — and **8** checks pin the rule (both ranks, both paths, the "co-head already exists" branch, and the invariant stated once) |
| `check:clanapi` **§9b/§9c** | the promoted successor's **actual role read back from `clan_members`** over PostgREST — the strongest form, because it exercises the *real* function rather than trusting a duplicated literal |
| `clan_management.sql` **C13 A + H** | the end state read **as the OWNER**, so RLS cannot flatter it — and `created_by` is asserted to **survive** the succession |

⚠️ **The change went into a NEW migration rather than editing `0013`'s body.** `0013` may already be applied on the hosted project and this worktree has **no `supabase link`** (`Cannot find project ref`), so an edit to it could not be verified against remote migration history — and an unverifiable edit is how drift starts. `0014` uses `create or replace` on the **same signature**, deliberately: `0013`'s header warns that a stray `leave_clan(uuid)` would make every 1-arg call ambiguous.

⚠️ **A harness trap re-confirmed:** `run-sql-tests.sh` calls `docker run` **without `--network host`**, so `127.0.0.1:54322` resolves to the *throwaway client container's own* loopback and every file reports `Connection refused` — which reads exactly like a failing test. The SQL suite must be run with `--network host` (or a non-loopback URL) locally. `clan_management.sql` GREEN that way; `check:clanapi` **81/81**; `lib` **240**.

⚠️ **FAULT-TESTED, both ways — and the pair is what makes it a gate rather than a decoration.** Before the decision landed, the fault test also proved the `head` promotion was *possible*: no constraint, no trigger and no RLS policy refused it, so the answer's cost turned out to be **one line rather than a schema change**. (⚠️ Two `head` rows exist **momentarily** while the promotion runs before the departing head's row is deleted — safe, because there is no uniqueness constraint on `head` and the deferred ≥1-head trigger is a **minimum**, not a maximum.) After it landed, forcing `set role` back to the old literal `'co_head'` turns fixture **A** red; forcing `'head'` turns fixture **H** red. **`set role = v_role` is the only value that passes both.**



**The gap this closed.** The RPCs existed and were proved, but **nothing called them**: the only `.rpc()` site in `src/` was `create_clan` in the SCRUM-82 shortcut. So the app could not invite, promote, remove, rename, leave, delete or read the Book at all.

**`src/lib/clan-api.ts` — the device half.** Eleven typed wrappers (create · preview · join · reroll · myClans · clanMembers · setMemberRole · removeMember · leaveClan · renameClan · deleteClan · clanBook). They normalise their inputs through the PURE modules (`normaliseClanCode`, `isValidClanName`) so the client and the server agree on what a code and a name are, and they parse responses defensively because **there are no generated DB types** — a cast would turn a server change into a silent `undefined` on a screen.

**`src/lib/clan-flow.ts` — the pure rules of the screens.** The wizard order, the button gates, the preview args and the **rendered action list**, delegating every permission to `clan-roles.ts` (which mirrors the SQL) rather than restating `role === 'head'` in a component. Two things it decided that a screen would have got wrong:

1. **The invite card comes BEFORE the ancestor sheet** — the amended order, now asserted, so swapping them in a component is a red gate rather than a silent product regression.
2. **A non-member's action list is the Book and nothing else.** The first cut appended `leave` unconditionally, which rendered a **Leave** button — and an **Offer** — on a clan the viewer was not in. Caught by writing the assertion.

**`src/components/clan-ui.tsx` + five screens** — `clan/index` (the fork), `clan/create` (four taps), `clan/join` (code → preview → join), `clan/manage` (card · roster · ladder · rename · leave · delete) and `clan/book`. Destructive actions confirm, and the **leave refusal is passed through verbatim** so a sole head reads *"promote a co-head first"* rather than a generic failure.

**⚠️ `npm run check:clanapi` — a new gate, for a gap nothing else covered.** With no generated types, nothing static checks that the argument names `clan-api.ts` sends (`p_clan_id`, `p_user_id`, `p_role`, `p_code`, `p_name`, `p_limit`) or the response fields it reads (`clan_id` · `ancestor_count` · `was` · `entries` …) match the database. `tsc` is blind to it and it fails only on a device, as an empty screen. The test drives the **real RPCs over real PostgREST** with the real arg names and asserts the real fields — **55 checks, all passing**, and **fault-tested**: renaming `p_clan_id` → `p_clanid` turns **22 of 55 red**.

**Verification.** `tsc` clean · `lib` 153 → **200** (47 new checks in the screens group, fault-tested — swapping the wizard order and deleting the outsider guard turned **7** red) · `check:clanapi` **55/55** · the full suite green. **Spend US$0.00** — a local Supabase stack on Docker, no AI call, no deploy. The screens are validated by types and by the contract; **no device run was made this session**, so `testID`s are in place for one.



### 12.11 · SCRUM-82 — the clan bootstrap, and the first complete ritual (2026-10-07)

**The blocker.** `submit_burn` is clan-scoped: it requires `clan_id` (migration 0004 §226) **and** the caller's `clan_members` row (§252). The slice's `submitBurn` sent only `{ capture_id, accuracy }`, and a fresh anonymous user is in no clan — so `award-service` answered **400** and `burns` stayed **0**. §12.10 proved everything upstream; this was the last step.

**The fix — no migration needed.** `create_clan(name)` already exists (SECURITY INVOKER, granted to `authenticated`), and `clan_members_select_member` lets a caller read their own membership — so the slice can reuse-or-create entirely from the client:

| File | Half | What |
|---|---|---|
| `src/lib/clan-rules.ts` | **pure** | `SLICE_CLAN_NAME` · `isValidClanName` · `planClan` (reuse vs create) |
| `src/lib/clan.ts` | device | `ensureClan()` — reuse the caller's clan, else `create_clan` |
| `src/lib/ritual.ts` | device | `submitBurn(..., clanId)` now sends `clan_id` |
| `src/app/reward.tsx` | wire | `await ensureClan()` before the award |
| `src/lib/checks/run.ts` | gate | **8 checks** (`check:lib` 97 → 105), fault-tested red |

**The first complete ritual, on glass.** Emulator `floor_api30`, driven over `adb`:

> capture → cartoonize (**`styled`, US$0.09**) → burn (**虔誠 Devout ±28.57 px**) → **award → persist**

`clans: 1` ("My Altar") · `clan_members: 1` (head) · `burns: 1` (band `devout`, `award_snapshot` **600**) · `ledger_events: 1` · `tributes: 1`. The reward screen showed the **server's** receipt — **600 · Balance 600** — not the client's own grade (ADR-005).

**The one thing this is not.** The auto-create is a slice **shortcut** for the real "four taps to head" flow (doc 15 §4.2 / SCRUM-46/50). It is a stand-in, not the clan model — filed as **SCRUM-83** for the PM.

### 12.10 · SCRUM-53 — the slice's first device run (2026-10-07)

**What ran.** With SCRUM-80's auth bootstrap in place, the slice ran on the emulator (`floor_api30`, Android 11 / SDK 30) for the first time, driven over `adb`: **capture → cartoonize → burn**. It reached the burn screen with the real styled sprite and graded a throw.

**It failed a few times before it worked — three real defects, none ever exercised** (S31 died at auth, so the whole write path was virgin).

| # | Where | Defect | Fix |
|---|---|---|---|
| 1 | `uploadCapture` | read `fetch(uri).text().split(',')[1]` as if the media URI were a `data:` URI; `takePictureAsync` returns a `file://` URI, so the "base64" was garbage | read the bytes as a **Blob** |
| 2 | `uploadCapture` | RN Blobs carry an **empty type** → uploaded as `text/plain` → `mime type text/plain is not supported` | re-wrap with an explicit `image/jpeg` type |
| 3 | `captureStoragePath` | baked the **bucket name into the object key** (`captures/{uid}/…`); the bucket's RLS policy (`foldername(name)[1] = auth.uid()`) read the owner as `"captures"` → `new row violates row-level security policy` | a **bucket-relative** key `{uid}/{id}.jpg` (matches the `styled` convention + the pr3 fixture); the function moved to the pure `src/lib/storage-path.ts` so `check:wire` asserts it (3 checks, fault-tested red) |

Defects 1–3 are **SCRUM-81** (PR #26; `check:wire` 40 → 43).

**What it proved.** After the upload fix the pipeline completed on glass: `cartoonize_jobs.status = 'styled'`, `cost_micros = 90000` (**US$0.09**), `latency_ms = 16131`, the sprite persisted to the private `styled` bucket, and the throw graded **虔誠 Devout ±22.94 px** — the first real Path C burn driven from the app.

**What still blocks the ritual — SCRUM-82.** The **award** never lands: `award-service` returns **400**, because `submit_burn` requires `clan_id` (migration 0004, line 226) **and** the actor's `clan_members` row (line 252). The slice's `submitBurn` sends only `{ capture_id, accuracy }`, and a fresh anonymous user is in no clan — the slice's "hard-coded clan" was never wired, and there is no clan bootstrap. `burns = 0`.

**Cost.** US$0.09 (`project-costs.md`) — the first real spend of the slice.

### 12.8 · SCRUM-53 continued — the write path's two dead wires (2026-10-06)

**The finding.** §12.7 made the three client rules executable, and the screens *were* wired to the service layer (`preparing.tsx` → `registerCapture` · `uploadCapture` · `requestCartoonize`; `reward.tsx` → `submitBurn`). But **the slice's last hop could not complete, and nothing could notice:**

1. **The capture id was dropped between screens.** `burn.tsx` read **no route params at all** — no `useLocalSearchParams` — so `confirm` pushed `/reward` with `{ offsetPx, throwNumber }` and no `captureId`. `reward.tsx` then refused with a generic `bad_params`, which means **the reward screen could never show a receipt**: every player who completed the ritual ended at *"This offering cannot be prepared."* expo-router params are an untyped string bag, so the compiler had no opinion and no check covered a route push.
2. **A non-2xx answer was reported as a FAILED GENERATION.** `requestCartoonize` answered every `!res.ok` with `{ kind: 'ok', jobId: 'x', events: [{ type: 'GENERATION_FAILED' }] }` — a fake job id *and* rule ②'s event, contradicting its own comment (*"the capture was NOT spent"*). A 500, or an exhausted daily quota, therefore told the player to photograph a **new** offering for a failure that never touched the server. `isTransportCode` had been written for exactly this distinction and was **never called**.

Both are the same species as §12.7's problem: **a rule that lives only in prose and in a caller's memory.**

**What landed**

| Fix | Where |
|---|---|
| The route contract **as code** — `captureId` is a **required argument** of `toRewardParams`, so a hop cannot forget it; a missing id is refused **by name** (`missing_capture_id`), and an absent `offsetPx` is refused rather than becoming `Number(undefined)` → `NaN` | `src/lib/route-params.ts` **(new, pure)** |
| `burn.tsx` reads its own params; a lost id now says so honestly and offers a fresh start, instead of grading a throw that could never be awarded | `src/app/burn.tsx` |
| `reward.tsx` parses instead of coercing, and a broken route gets its own **`lost`** state — not a retry button that must fail forever | `src/app/reward.tsx` |
| `outcomeFromHttpFailure(status, body)` — a non-2xx is **`transient`, never rule ②**, carrying the server's own `code` | `src/lib/ritual-map.ts` → used in `src/lib/ritual.ts` |
| **`npm run check:wire`** — 40 checks, **dependency-free** (so it runs on a bare checkout *and* in CI's dependency-free job, unlike `check:lib` which needs `npm ci`) | `src/lib/checks/ritual-wire.ts` **(new)** |

**The gate is fault-tested, and it guards the regressions themselves.** Making a refusal report `ok` goes **red on 6** assertions; letting a reward route through without a capture id goes **red on 5**. It also asserts the **counter**-fact, so the fix cannot buy green by blunting the rules it protects: a 2xx `status: 'failed'` **still** emits `GENERATION_FAILED` (rule ②), `shrine_busy` **still** parks (rule ③), and a `styled` job **still** yields a sprite.

⚠️ **What is still not done, and it is the honest headline: the slice has never been run end-to-end.** Two dead wires are now correct — that is not the same as *proven*. The acceptance test (the four bands, on the Tier-F floor device) still waits on **SCRUM-52**, and no live Path C call (≈ **US$0.09**, inside the approved budget) has been made for a real burn. **That run is the next step**, not another refactor.

### 12.7 · SCRUM-53 started — the slice's client rules, made executable (2026-10-05)

**The finding.** The three client rules of §12/§12.5 were written as *warnings*, which is the form most easily violated: a well-meaning refactor six weeks later breaks a rule that nothing in the type system objects to, and the breakage is discovered by a player rather than by a check.

They are now a **typed state machine** (`src/domain/slice.ts`) with a machine check (`npm run check:slice`, in `npm run check` + CI):

| Rule | Encoded as |
|---|---|
| ① capture id minted **before** the upload | `CAPTURE_TAKEN` carries the client-minted id; `CART_DRAFT` is **refused** when `captureId` is null, so the id can never be minted implicitly |
| ② a **failed** generation means a **NEW** capture | `GENERATION_FAILED` discards the spent id, sets `needsRecapture`, and `nextAction` returns **`recapture`** — the UI cannot offer a retry of the row |
| ③ `200 shrine_busy` is a **queue**, not an error | `BUDGET_PARKED` → `queued`: not a failure, id **kept**, and it resumes straight to `styled` with no re-request and no re-upload |

**36 checks green, and the harness fault-tested two ways.** Breaking rule ② (a failure that keeps the spent id) goes **red on that assertion**; breaking rule ③ (treating `shrine_busy` as an error) goes **red on six**. The harness also asserts **its own aliveness** — a deliberately wrong belief must be reported as a failure, then the counters are restored, so a dead harness cannot print an unbroken column of ticks.

**Three defects the check caught in the first implementation** — worth recording because none was visible by reading the code:

1. **A stale sprite survived a failed generation.** `GENERATION_FAILED` cleared the capture id but left `spritePath`, so a failure after a previously-styled offering would have shown a sprite for an offering that no longer existed. Fixed: the whole offering resets.
2. **A spent offering reported an endless `wait`.** After three misses the state is `thrown`, and `nextAction` had no `thrown` branch — it fell through to `wait`, which would have left a screen spinning forever after the last legal throw. Fixed: a spent `thrown` is `done`.
3. **The identity assertions were testing the harness, not the machine.** Several checks compared `transition(x, e) === x` where `x` was built by a function *call* — so each side was a different object and every "illegal event is ignored" check failed for the wrong reason. Fixed by binding each fixture to a local first.

**Also:** the emulator question (the PM is waiting on a 10.10 sale for the Tier-F device, **SCRUM-52**) is filed as **SCRUM-64**. KVM was measured as **genuinely usable** on the dev laptop — `KVM_GET_API_VERSION → 12` and `KVM_CREATE_VM` succeeded, which is the real proof. The scope is honest: an emulator is a **development** target, so every *functional* acceptance criterion can be met on it and **no performance** one (N2/N3/N4/N10) can.

⚠️ **A near-miss recorded for the sake of the next session:** the first KVM probe used a malformed `ioctl` buffer and returned `EINVAL` — the *classic* signature of "nested virtualisation unavailable" — which would have justified dropping the emulator plan on a false premise. The device was fine; the test was wrong. **"The check failed" and "the thing is broken" are different claims, and the difference is worth one more attempt before abandoning a plan.**

---

---
### 12.6 · SCRUM-55 — the three unwritten ADRs, recorded (SCRUM-10 chain)

**The finding.** Three of the nine §6 decisions in [[05-concept-to-mvp-gap-analysis]] were **made in prose and recorded nowhere**: identity (§6.5), burn-limit semantics (§6.7) and ad posture (§6.9). They were already *binding* — encoded in doc 07, enforced by doc 10's quota rule, and pre-committed to the cultural reviewer in doc 16 §5 — but with no ADR, each one was one edit away from being re-litigated by someone who had not read the reasoning.

**What landed (2026-10-05, Session 29):**

| ADR | Decision | Status |
|---|---|---|
| [[ADRs/ADR-004-anonymous-identity-first-optional-account-later|ADR-004]] | **anonymous device identity first, optional account later** — no signup wall before the first burn; the upgrade *links* the same `user_id` (no data migration) | ✅ **Accepted** |
| [[ADRs/ADR-006-burn-limit-semantics-daily-quota-cost-per-burn|ADR-006]] | **daily quota** (10 photo / 20 store, local midnight, server-verified) · **cost per burn** differentiated ($0.09 vs $0.01) · **no per-burn cooldown** (the caps *are* the cooldown) · **hard global stop-rule** on the $0.10 floor | ✅ **Accepted** |
| [[ADRs/ADR-008-advertising-posture-never-inside-the-ritual|ADR-008]] | **ads never inside the ritual flow**; outer surfaces only; no ad while ancestor names are on screen; **no ad SDK at MVP** | 🟡 **Proposed — PM decision** |

**Why ADR-008 is deliberately *not* Accepted.** Its placement rule is already locked ([[10-economy-spec]] §1 · [[16-cultural-consultation-and-ritual-review]] §5 pre-commits that *"the placement rule itself stays"*), so engineering can build against "no ads in the ritual" today. But four sub-questions are a **product** call and are routed to the cultural review (**SCRUM-49**): **A** the rewarded ad-gated bonus photo (the sharpest edge — it puts the earning of a devotional act behind an advertiser) · **B** ad volume/frequency · **C** protected moments (festival days?) · **D** category exclusions. Marking it Accepted would have recorded a decision the PM has not made.

**The gate that stops it recurring — `npm run check:adrs`.** Writing the records is only half the fix; the register can drift from the files again by hand. The check parses the register **and** every ADR file and fails on: a registered row with no file · a file with no register row · a **status the two disagree on** · a row still saying *"record to write"* · a record missing the house sections. It runs in `npm run check` and CI.

**Fault-tested red** (a harness that cannot fail is not a check), each confirmed individually:

| Fault | Result |
|---|---|
| an ADR row removed from the register | 🔴 `ADR-006 … ON DISK BUT MISSING FROM THE REGISTER` |
| a register row → a file that does not exist | 🔴 `REGISTERED BUT THE FILE IS MISSING` |
| register says **Accepted**, file says **Proposed** (the ADR-008 trap) | 🔴 `STATUS DISAGREES — register says "accepted", file says "proposed"` |
| an ADR's `## Consequences` heading stripped | 🔴 `INCOMPLETE — missing "## Consequences"` |

One **real defect in the check itself** was found this way and fixed: the *"record to write"* scan initially matched the whole README and therefore **its own documentation prose** — a false red. It now scans table rows only.

**Status:** ✅ **ADR-008 Accepted** (SCRUM-62, 2026-10-05): A3 · caps 2 on app start / 3 in a row post-ritual · Singapore for now (structured for other diasporas) · D strong NO, detail in **SCRUM-63**. All nine §6 decisions recorded; all eight ADRs Accepted.

*Created 2026-10-03 (Session 27) — the stand-it-up plan for [[07-system-architecture]]: service build order · the complete API surface (3 Edge Fns · 11 RPCs · storage · realtime) · the 3-ring environment with the local toolchain audited · the exact SDK-57 package manifest + install traps · the build-vs-provision split (A–J ↔ #1–#10, filed as **SCRUM-57** / **SCRUM-56**) · and 4 doc-07 inconsistencies found while mapping the build against the architecture. Path C endpoints and prices verified live: **ADR-002's cost model still holds exactly.***
*Updated 2026-10-05 (S29c) — **§12.7**: SCRUM-53 started; the slice's three client rules are now a typed state machine with a fault-tested gate (`npm run check:slice`), and the emulator interim target is filed as **SCRUM-64**.*
*Updated 2026-10-10 (S37) — **§12.17**: `SCRUM-93` closed — the `0e3` role chip was a **role inversion** (`--gold-text` on a gold fill, 2.77:1), fixed to the approved pill treatment (ink on gold, **8.28:1**), and the real deliverable is that **`check:contrast` can now see a Penpot board**: a third part asserts the frozen `design-system/penpot-pairs.json` (incl. a control pair that **must stay green**), refreshed by a live sweep — fault-tested red four ways. ⚠️ **The component was on 4 boards, not the 2 the ticket listed.** ⚠️ **My own first sweep was wrong** — it ignored `fillOpacity`, so a 12 %-gold tint became a phantom "solid gold" backdrop and manufactured **191 false findings**; corrected to **16**, and the four traps are recorded in the sweep. Two adjacent findings filed as **`SCRUM-94`**. **US$0.00.***
*Updated 2026-10-09 (S36) — **§12.15**: the Home *"clan card"* is a **pill**, because the layout was finally **measured** instead of assumed — one empty rectangle on the whole board, the header row. Found and filed an **AA failure in a signed-off board** (`SCRUM-93`: `0e3`'s chip is 2.77:1, and `check:contrast` cannot see Penpot at all), and filed the build as **`SCRUM-92`**. **US$0.00.***
