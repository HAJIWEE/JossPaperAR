# 🤖 Context for the Next Session — Joss Paper AR

> **Re-contextualised 2026-11-29.** This file is the *live hand-off*: the mission, where the product
> actually stands today, what needs a human, and the decisions that are locked.
>
> **Read order:** §1 mission → §2 where we are → §4 what needs you. Everything after is reference.
>
> ⚠️ **The previous 513 KB of this file is intact** — every session log, from session 2 to session 84,
> every superseded queue and every dated change log — at **[[archived_2026-11-29/next-ai-context-2026-11-29|archived_2026-11-29/next-ai-context-2026-11-29]]**.
> It is history, and history is *evidence*, not context. Nothing was deleted.

---

## 1 · The mission — why this exists at all

**Joss Paper AR lets a family honour its ancestors when it cannot burn paper together.**

The product is one step in a long abstraction:

| era | what a family did | what it kept |
|---|---|---|
| ancient | buried valuables with the dead | the *value* |
| common practice | burned joss paper as a substitute | the *gesture* |
| **this app** | photographs an offering, watches it become a low-poly sprite, throws it into an AR fire | the *ritual* |

Each step keeps what mattered and drops what could not scale. Paper could not survive urban flats,
air-quality law, or a family scattered across three countries. **The ritual can.**

### Who it is for

- **Late 40s–50s**, the generation that still keeps the rites and is now the one holding the family together.
- Families honouring ancestors **remotely** — migration, distance, no accessible grave or columbarium.
- People with **no safe place to burn**.

### The long view (do not lose this)

A **family pass-down tradition**: the shrine is supposed to grow across generations — a virtual temple
that accumulates a family's dead rather than resetting every year. The 3-D temple is deferred
(`project-summary.md`, MVP scope), but **every schema decision should still be survivable by it** —
clan-owned tablets, append-only ledger, tombstones that do not erase history.

### Four things that must never break

1. **Cultural respect over engagement.** SCRUM-24 owns the review; the ritual is not a growth lever.
2. **No claim of spiritual efficacy.** The app prepares an offering; it never promises an ancestor received it.
3. **Family-safe only.** ADR-008: ads post-ritual only, and gambling / loans / alcohol / tobacco / Nutri-Grade-D are blocked as **our** policy where the law is silent (doc 21).
4. **Privacy by construction.** ADR-007: a coarse ~4-block cell, never precise GPS; a bounded photo window; one tap erases everything with a receipt.

---

## 2 · Where we are — 2026-11-30

**Status: alpha-shaped and running on a real device.** The vertical slice is complete end to end:
capture → crop → Path C stylise → throw → award → ledger → league. **PR #99 is open** with the
2026-11-29 review's server half plus `SCRUM-251`'s consent UI — three commits, all five checks green,
awaiting merge.

| layer | state |
|---|---|
| **App** | Expo **SDK 57** · Expo Router · React Native 0.86.3 · TypeScript 6.0.3 · Android first (iOS deferred) |
| **Backend** | Supabase, hosted **ap-southeast-1 (Singapore)** · **83 migrations** · **33 tables, every one with RLS** |
| **AI** | **Path C locked (ADR-002)**: moondream2 identify → nano-banana-2 generate → birefnet cut-out, **≈US$0.091/picture** |
| **Gates** | **1274** client-library checks · **46** SQL test files · `npm run check` **0** (30 steps) · `tsc` **0** · `check:doctor` **20/21** local (react-dom deno-shadow; lockfile pins 19.2.3 — CI installs from the lock) · `check:buildenv` **7** · `check:cicoverage` **33** |
| **CI** | 4 jobs in `ci.yml` (design-system · app-checks · edge-functions · sql-suite) · ✅ **app-checks green — dependency audit at 13 baselined advisories** (SCRUM-249, 2026-12-27; re-confirmed 2026-12-29 by **SCRUM-308** — lockfile-only `node-forge` 1.4.4 → 1.6.0 cleared 7 newly published GHSAs, no baseline entry) · **SCRUM-272**: the five local-only gates now run on every PR — build-env · capture-size · sprite-render · seed-guard + `check:cicoverage` in design-system-checks; framing in app-checks **before** the audit (a failed step skips what follows it) — and `check:cicoverage` fails if any chain step is ever unnamed in CI again. Superseded audit-baseline history: `follow-up-items.md` row 15. |
| **Proven on glass** | EAS build `8de806f2` on `HN…5386` — store, decorations, league, back-out; cold start 1971 ms · **2026-11-30: the consent notice, grant and withdrawal** |

### What is built

- **The ritual**: camera, crop/lasso, offline queue, idempotent awards, append-only ledger, four aim bands grading true.
- **Identity**: anonymous first; an **email is required to create or join a clan** (ADR-004 Amd 1).
- **Clans**: required (no non-clan altar), head / co-head / elder / member, 10-tablet cap, invite codes (31⁸, rate-limited).
- **League**: cohorts by tier, weekly roll on `pg_cron`, board scoped to **the caller's own cohort**.
- **Economy**: 400 base × band (2.0 / 1.5 / 1.0) × ground decay (0.75) + 50 streak, **capped 1,650/burn**; 10 photo + 20 store burns/day; the daily AI stop-rule **queues, never fails**. The 10/20 split is now **test-proven not to drain each other** — `supabase/tests/daily_budget_separation.sql` (SCRUM-244, 2026-12-26). **Ad-funded credit grant** (SCRUM-141, 2027-01-02): +1 photo credit per rewarded ad view, idempotent (idempotency key = ad job id, validated 8..200 and matched to `ad_job_id`), booked as `grant`, post-ritual only (ADR-008), honours monthly free-photo cap (15) and B volume caps (2 app start, 3 post-ritual), and calls `public.rail_closed_at('ads_closed_at')` — refused `P0001` while closed, zero writes, replay still returns its receipt. Blocked on SCRUM-142 until an ad SDK is bundled. The client call (`src/lib/ad-grant-api.ts`) lands with the P3 rework (`t_ed210852`, 2027-01-02): after `showRewardedAd()` resolves `true` the entry calls `submit_ad_grant` with a fresh `ad-` idempotency key and the receipt's `burn_id` as `ritual_id`, and shows the granted copy only once the server recorded the grant. Doc 19 §12.82.
- **Store**: offerings **and** decorations, both priced from the catalogue server-side.
- **Retention**: five nightly purges run (photo 7 d · cells 90 d · devices 90 d · flags 12 m · counters 24 h), and a **sixth job erases the bytes** at 03:50 UTC — the photo's *content* is deleted, not just its row (`SCRUM-267`). Since `SCRUM-300` the photo window also bounds an **abandoned `pending` capture**: 7 days after upload when no live job remains (a `queued` job counts as live only when it was created within the last 7 days — nothing advances a `queued` row server-side, so an older one is an abandoned request — and a `running` job only within `stale_job_grace()`; a fresh pending capture is kept, so retry remains possible) — closing the residual where a never-ready photo kept its bytes for ever. A capture's `storage_path` is pinned at the RLS boundary to `<auth.uid()>/<capture id>.jpg` and `purge_raw_captures()` only enqueues a path whose first segment is the row's own `user_id` (`t_74de0b12`), so a modified client cannot aim the drain at another user's photo. The window anchors on the **server-owned** `captures.created_at`: `authenticated` holds INSERT only on the four client-written columns (`id`, `user_id`, `storage_path`, `status`), so `created_at` falls back to the column default `now()` and a modified client cannot push its own capture's timestamp into the future (`20261229210000`, `t_dc5e616e`). The **AI-abuse throttle's 2-day bucket purge** (`purge_ai_abuse_buckets`, 03:40 UTC) also runs nightly and is named in doc 13 §2/§11; the client-address disclosure is on `privacy.html` §1/§3 (`t_hostrefusal_ip`).
- **One-tap delete**: `delete_my_data()` erases the ledger, tablets, photos, profile and the `auth.users` row (email included) — and since `SCRUM-268` **enqueues the user's `captures/<uid>/` and `styled/<uid>/` storage objects into `storage_purge_queue` before the cascade**; the receipt reports `storage_queued` instead of `storage_note`, and the same nightly drain erases the bytes. Since `t_136fa5e5` (2026-12-27) the receipt's `counts` also enumerate the user's `couplet_inscriptions` row and the zero-row verification includes that table (`20261227150000`; asserted by D12/D13). Since **SCRUM-303** the client shows that receipt as a user-dismissed step before first run (`src/components/delete-receipt.tsx`: "Account deleted · No records remained · N photos scheduled for deletion" / "Deletion incomplete · N records remain"; `storage_queued` parsed with an absent count as unknown).
- **Consent**: the first-run notice **asks** (doc 13 §5's N1–N4, EN + 中文) and records the answers
  through `record_consent()` — `first_run` and `ritual_data` on the acknowledge tap, `analytics`
  as an explicit opt-in — and **Settings can withdraw analytics**, which appends its own row
  (`SCRUM-251`, UI half landed and proven on glass 2026-11-30). Since **SCRUM-301** (2026-12-31,
  doc 19 §12.76) Settings reads `readConsentRecords()` and gates BOTH the analytics and ads toggles
  on `NOTICE_VERSION` (`consentKindStatus` → granted/refused/not-current; a stale grant renders
  `consent.update` and routes to `/onboarding?reconsent=1`, never ON). The `ads` consent moment is
  the post-ritual `RewardedAdEntry` (option (b): the notice does not ask ads; the first rewarded-ad
  offer is the single ask, "No thanks" records `ads:false` and stops re-asking) and the ad SDK
  initialises only per the `adsInitDecision` truth table (`check:ads` §8) — `initAdSdk()` loads
  the bundled AdMob SDK (`react-native-google-mobile-ads`, **SCRUM-142**, test IDs). Since the P2 rework (`t_043abd19`, 2027-01-02) the Watch handler calls `ensureConsentFormShown()` (UMP, fail-closed on `canRequestAds`) before any ad request, Settings' Privacy Options row calls `showPrivacyOptionsForm()`, and the offer card / Settings ads row / first-run notice name Google AdMob + advertising-identifier sharing in EN + ZH (`check:lib` + `check:site` pins), the first-run notice stating the UMP app-start contact unconditionally. Since the P3 rework (`t_ed210852`) the entry awaits `initialiseAdsIfConsented()` and gates `showRewardedAd()` on `INIT_PERSONALIZED`; a persisted `ads` grant re-shows the offer card (Watch only); `reward.adsGranted` (EN/ZH, "1 photo credit added") renders only after `submit_ad_grant` recorded the credit. A refused post-watch grant (`t_52927a5b`, P1) renders a `reward_not_credited` phase with reason-aware copy (monthly_cap / ads_closed hard; transient keeps the offer card for retry), never `unavailable`. The `loading` phase renders `RewardedAdSkeleton` (`t_2e9bdd3c`, P3: `rewarded-ad-loading` progressbar, reduced-motion pulse) instead of `null`. Screen-reader outcomes (`t_1e728183`, P2): the 6 result `<Text>` (`rewarded-ad-off`/`-problem`/`-unavailable`/`-granted`/`-not-credited` ×2) carry `accessibilityLiveRegion="polite"` + `role` (`alert` on problem, else `status`); iOS `Text` has no live region, so a `useEffect` on `resultOutcome(phase, notCreditedReason)` calls `AccessibilityInfo.announceForAccessibility`; `check:lib` pins it.
- **Couplet inscriptions** (`SCRUM-227`, built 2026-12-27, merged #113 `277b4d6`): the user writes their OWN
  text for the couplet trio — the 横批 (1–4 characters) and one line per side scroll (1–7 each) —
  stored per user in `couplet_inscriptions` and painted as a character layer over the ported art.
  The only writer is the `moderate-couplet-text` Edge Function (length, character set, profanity
  refusal); the RPC behind it is service_role-only. Personal by design (RLS own-read), like every
  other decoration row. Review round 2 (2026-12-27, code-reviewer findings): an empty field now
  refuses with its own `inscription_required` code + `inscribe.required` copy (it used to report
  "too long"); the blocklist is matched against a simplified, whitespace-free, lowercased form of
  each text — the Edge Function carries `supabase/functions/_shared/zh-script.ts`, a byte-identical
  twin of `src/lib/zh-script.ts` that check §36 ties — closing the traditional-character and
  inserted-whitespace bypasses. Benign traditional text still stores as sent: the UGC script stance
  stays open (SCRUM-277). Design notes (moved out of code comments per the comment standard): the
  rules module is React-Native-free so `check:lib` can load and assert it; couplet pieces are never
  mirrored (the inscription must read correctly, and the couplet art is symmetric); the client trims
  and simplifies but deliberately does not duplicate the server's validation.
- **Client feature-flag read** (`SCRUM-299`, built 2026-12-29, kanban `t_e0fa5f4e`): the client's
  half only — `src/lib/feature-flags*.ts` calls the authenticated `client_feature_flags()` RPC and
  parses the two boolean fields the RPC returns (`FLAG_KEYS`), boolean-`true` only,
  fail-closed: absent/malformed/error ⇒ `false` (cash rail and rewarded-ad entry hidden — the same
  disabled state). The Store gates its cash chip, cash price pills and confirm cash action on
  `cashRail`; the home `DecorSheet` gates an unowned row's state line the same way
  (`decor.stateNotOwnedPoints` when the rail is off, `kanban t_c92be3ac`) and the Store's
  Decorations intro carries no cash wording in either locale; the reward screen mounts its
  rewarded-ad entry seam inside `RewardedAdGate`
  (`REWARDED_AD_ENTRY` = `RewardedAdEntry` since SCRUM-301; AdMob bundled by SCRUM-142, test IDs only). App reads at launch, on
  screen/gate mount and on foreground resume — a server flip-off needs no app update and no deploy.
  Operator runbook: doc 23 §E; design record: doc 19 §12.67. **No migration ships here**: the
  server knob is PR #155's `20261229170000_cash_rail_closed_at.sql` (timestamp keys +
  `client_feature_flags()`; the grant gate is `20261229220000`'s) — the boolean `app_config`
  keys are retired there. `check:lib` §44 (26 client checks) is the client gate.
- **Operator-gate hardening + local key hygiene** (`SCRUM-275`, built 2026-12-27): the two
  `verify_jwt = false` gates (`weekly-roll`, `purge-storage`) now compare SHA-256 digests
  (`acceptsSecretKey()` async + migration `20261227190000_purge_storage_token_digest.sql`),
  throttle failed attempts per platform address before the key compare, reject non-token-shaped
  bearers before the Vault RPC, and answer with `operatorJson`/`operatorFail` (no wildcard CORS,
  no OPTIONS preflight). `check:opgate` (48 assertions) + `check:lib` §35 assert the wiring.
  The failed-attempt throttle tracks only an observed address — a null `cf-connecting-ip`
  is never throttled (fail open, matches SCRUM-270; doc 19 §12.63 residual 6).
  Local env files are owner-only (`check:buildenv` fails on a group/other-readable copy) and the
  hosted exercise harness writes its scratch files under a 0700 `HARNESS_TMP` directory
  (`supabase/checks/harness-tmp.sh`). Measured + recorded: session length vs the 2,000-byte
  SecureStore cap (hosted anonymous **1,135 B**; email-upgraded ≈ **2,007 B** — residual in
  doc 12 §A.3) and the hosted Auth settings diff vs `config.toml` (runbook §B.7; hosted MFA TOTP
  was ON at capture and is off on re-run). Rationale: doc 19 §12.63. **PM decisions 2026-12-28:**
  `SCRUM-281` (option A) closed the hosted MFA TOTP drift — TOTP stays off on hosted; `SCRUM-282`
  (option B) routes the email-upgraded session residual to follow-up build ticket `SCRUM-283`
  (backlog, not this sprint).

### What is NOT built — say so plainly

| gap | ticket |
|---|---|
| **Cash rail** (Google Play Billing) — the **SERVER half is built** (SCRUM-285: `verify-play-purchase` + `play_products`/`play_purchases` + `grant_play_purchase`; SCRUM-309: the refund / revocation rail — `play_revocations` + `record_play_revocation` + `play-rtdn` + `play-voided-sweep`, §2 2026-12-29 notes); what is still missing is the client purchase flow + cash UI (SCRUM-286 stage 2), the 14 Play Console products (SCRUM-292), the `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` secret, the kill switch inside the grant (SCRUM-299), and the **deploy handoff** for the revocation rail (GCP RTDN topic + push subscription, `PLAY_RTDN_AUDIENCE` / `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL`, the two Vault rows, `functions deploy` + `db push` — doc 19 §12.65) | `SCRUM-286` · `SCRUM-292` · `SCRUM-299` |
| **Ads** — ADR-008 is policy only; no SDK, by design (§1.3) | deferred |
| iOS | deferred (ADR-001) |

⚠️ **The honest line on the privacy policy:** it promises 7-day photo deletion, and as of
**2026-11-29 that is true in production**. The nightly `purge-storage` drain erases the object and
deletes its queue row **only after the bucket listing confirms it is gone** — proved on hosted with a
real uploaded object, which then vanished from `storage.objects`. Before that run it was an intention;
do not describe the *deletion audit trail* as done, because there is none (the queue row is deleted,
which is the correct trade — see `SCRUM-267`'s note on erasure proof).

### Dated change notes — older ones archived (2026-12-30)

Four earlier §2 change notes — the 2026-12-27 consent notice (`n4-2026-12`, SCRUM-271 · SCRUM-152), the
2026-12-29 SCRUM-285 cash-rail server note, its P3/P4 findings batch, and the 2026-12-27 consent `seq`
tie-break (`t_e844167c`) — are **archived** at
`archived_2026-11-29/next-ai-context-2026-12-30-dated-blocks.md`, moved there to hold this file under its
60.0 KB ceiling (`check:docs`). Nothing was deleted.

### 2026-12-31 · SCRUM-303: the delete-all receipt is rendered — counts from the RPC, user-dismissed (t_bb057d52)

The app promised a delete receipt and rendered none (`settings.deleteAllSub` "…receipt issued",
`privacy.html` §5 "you get a confirmation count", `runDelete` straight to `router.replace('/')`;
`storage_queued` parsed by nobody). Now: `account-api.ts` parses `storage_queued` (absent → **-1**,
never 0); `src/lib/delete-receipt.ts` maps the counts to states (`zero` only with
`verified_zero_rows`, a non-zero count or absent payload → `incomplete` / `unknown`);
`src/components/delete-receipt.tsx` renders the receipt (live region + alert role, focus to the
heading, no timer, no line caps, no `allowFontScaling={false}`); `settings.tsx` captures
`result.data` before `resetIdentity()` and shows the receipt instead of the rows — its Continue
calls `router.replace('/')`. Copy (uiux AC): "Account deleted" · "No records remained" · "N photos
scheduled for deletion"; incomplete "Deletion incomplete" · "%{count} records remain" · support
address; absent count "Photo count unavailable". `settings.deleteAllSub` → "…a receipt is shown" /
「…完成后显示回执」; `privacy.html` §5 EN + 中文 promise the same receipt. `check:lib` §48 (21
checks, fault-tested red → green). Not seen on glass (no emulator). Docs: doc 19 §12.81, doc 27
§6.3, doc 13 §8/§9.

### 2026-12-31 · SCRUM-306 P2: `slot_taken` split — the 23505 race gets retry copy, P0001 full-altar keeps the archive copy (t_2877a055, folds `t_71f7baa5`)

`slot_taken` was two different `save_ancestor` raises (23505 race with another member vs `P0001 no
altar slot is free in this clan`) sharing one Home sentence that told the player to archive a tablet.
Split: **`no_free_slot`** is the new `CLAN_REFUSAL_CODES` entry (P0001 rule); `slot_taken` keeps the
23505 rule. `HOME_SAVE_REFUSAL_KEY`: `slot_taken` → `ancestor.slotJustTaken` (retry copy, never says
archive), `no_free_slot` → `ancestor.noFreeSlot` (renamed from `ancestor.slotTaken`, same archive
sentence; removed from both locales). `CLAN_REFUSAL_KEY`: `slot_taken` stays `clan.slotTaken`,
`no_free_slot` reuses `ancestor.noFreeSlot`. Folded P4 fixes: `clanRefusalKey` own-property lookup;
`INSCRIBE_PROBLEM_KEY` + `inscribeProblemKey` moved into `clan-reason.ts` (index maps at the call site,
the sheet uses the same function) and §47's `RAW_REASON_SETTER` now matches `setInscribeProblem`; a
failed `readMyDecorations()` uses `homeReadRefusalKey` → new `home.readFailed` (EN "That could not be
loaded. Please try again." / 中文「无法加载，请再试一次。」), `not_authenticated` → `clan.signInNeeded`.
`check:lib` §47 extended and fault-tested red → green. Decision, tables and gates: doc 19 §12.79, doc 15
§8.2, doc 27 §5.4.

### 2026-12-30 · SCRUM-306: privacy page ancestor-name limit corrected 4 → 10 + `check:site` cap gate (t_92fb5a0a)

⚠️ **The ancestor-name limit on the privacy page (corrected 2026-12-30, SCRUM-306 / `t_92fb5a0a`).**
`public/privacy.html` §1 published "up to 4" — the altar's **display** cap — while the app enforces the
**clan** cap (`clans.ancestor_cap` default **10**, `ANCESTOR_CAP` in `src/lib/ancestor-sheet.ts`, asserted by
`check:lib`). The page now publishes "up to 10" and `check:site` reads `ANCESTOR_CAP` from the source and
pins the EN and ZH sentences to it (fault-tested red at 4 and at a changed constant). ⚠️ **If SCRUM-47
(PR #164) ships paid slots the cap rises to 100**: the published figure and that gate need a
compliance-approved update in the same release (also row 36, `follow-up-items.md`).

### 2026-12-30 · SCRUM-306: clan and Home refusals use stable codes, never raw Postgres text (t_d052aac1)

`src/lib/clan-reason.ts` (import-free, mirrors `purchase-refusal.ts`) classifies a server
error into the closed `CLAN_REFUSAL_CODES` union (`REFUSAL_RULES`: SQLSTATE + raised phrase,
`unknown` fallback) and maps codes to i18n keys — `CLAN_REFUSAL_KEY` for the clan screens,
`HOME_SAVE_REFUSAL_KEY` for the ancestor/decor sheets. `clan-api.ts` and `decorations.ts`
`reasonOf()` return a code, never `error.message`; `create.tsx`, `manage.tsx`, `book.tsx`,
`clan-join.tsx`, `scan.tsx` (camera `onMountError` → `invite.cameraUnavailable`) and
`app/index.tsx` render localised copy. Fallbacks: `clan.fallback` (EN "That did not go through —
nothing was changed. Please try again." / 中文「操作未完成——没有任何改动，请再试一次。」) and
`home.saveFailed` (EN "That could not be saved — nothing was changed. Please try again." / 中文
「未能保存——没有任何改动，请再试一次。」). `check:lib` §47 asserts the classifier, the maps,
both locale tables (no raise sentence) and the render sites; fault-tested red → green. Decision,
naming (`founder_protected`) and sibling-API notes: doc 19 §12.76. `follow-up-items.md` §3 row 91.
**Follow-up roll-up `t_c9f89d6c` (2026-12-31):** `tablet_not_in_clan` split out of `clan_not_found` →
`ancestor.tabletNotOnAltar` (EN "That tablet is no longer on this altar — nothing was changed." / 中文
「这座牌位已不在神龛上——没有任何改动。」); `clan.tooManyClans` is door-neutral (the same trigger raises
`too_many_clans` for `create_clan` and `join_clan`) and names both doors — EN "You have reached the most
clans you can belong to — leave one to create or join another." / 中文「你所在的宗族已达上限——请先退出一个宗族，再创建或加入另一个。」;
`not_permitted` gained a 22023 rule for `a head cannot remove themselves`; doc 15 §8.2 moved below §8.1.
Doc 19 §12.77–§12.78.

### 2026-12-30 · SCRUM-47: altar-slot cap guard trigger on direct `public.ancestors` writes (t_9ed332e2)

`20261230140000_ancestor_slot_cap_guard.sql` + `20261230150000_ancestor_slot_cap_transitions.sql` — `enforce_ancestor_slot_cap()` + trigger `ancestors_slot_cap_guard`: INSERT, a changed slot, unarchive or clan change at slot ≥ `clans.ancestor_cap` → `P0001`, cap read `for share`. Own function so `enforce_ancestor_cap()` re-declarations cannot clobber it (#182). Tests `supabase/tests/ancestor_slot_cap.sql` (54 assertions); doc 19 §12.73.

### 2026-12-29 · SCRUM-309: the Play refund / revocation rail — RTDN receiver + `voidedpurchases.list` sweep (t_13930cc0)

**Built (server half; the SCRUM-311 decision applied):** migration `20261229160000_play_revocation.sql` — `play_revocations` (ONE row per refunded token, UNIQUE `purchase_token_digest`, raw tokens never stored, RLS on / select-own), `record_play_revocation(...)` (SECURITY DEFINER, `service_role` only: duplicate = `{recorded:false, already_revoked:true}`, no grant → `no_grant_found`, granted → **credits Option A** `least(credits_granted, balance floored at 0)` as ONE ledger row `credit`/`refund` with `idempotency_key 'playrefund-'||digest` **only when credits_reversed > 0**, **items** = `inventory.qty` decremented (floor 0) + an emptied `equipped_decorations` slot deleted, outcome `clawed_back`), `grant_play_purchase` **re-declared in full** with the `purchase_revoked` refusal (`23514`) BEFORE the replay branch (409 via `playRefusalToHttp`), `play_voided_sweep_token_ok(text)` (own Vault secret, digest compare, fail closed), and the pg_cron job `play-voided-sweep` (`30 3 * * *` UTC, pg_net, Vault `play_voided_sweep_url` / `play_voided_sweep_token`, raises a warning when unset). Two new Edge Functions, both `verify_jwt = false`: **`play-rtdn`** (Google Pub/Sub push; OIDC verified in the new `_shared/googleoidc.ts` — RS256 via WebCrypto against Google's JWKS, cache ≤ 1 h + refetch on unknown kid, `iss` ∈ both spellings, `aud` = `PLAY_RTDN_AUDIENCE`, `email` = `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL`, `email_verified`, `exp` with ≤ 5 min skew; missing env → 503 `rtdn_not_configured`, bad token → 401 `rtdn_unauthorized`; `voidedPurchaseNotification` and `oneTimeProductNotification` type 2 (CANCELED) record, types 1/3 ignored, `testNotification` → `{test:true}`, other package / subscription / pending-refund → 200 ignored; a malformed payload → 200, a DB failure → 500 so Pub/Sub retries) and **`play-voided-sweep`** (secret key OR the Vault token + `createOperatorGateThrottle()`; `voidedpurchases.list` with **millisecond** `startTime`/`endTime` — last 30 days with a 60 s floor inset, overlapped daily — `type=0`, `maxResults=1000`, `tokenPagination.nextPageToken`; `event_id 'sweep:<voidedTimeMillis>'`). `fetchAccessToken` moved into `_shared/playpurchase.ts` (one implementation + cache for all three functions).

**Gates:** `npm run check` exit 0 (check:play **185/185**, was 86 — new §7–§13: migration contract (incl. the 11-job pg_cron comment), config.toml, RS256 sign+verify round trips incl. wrong aud/email/iss, expired, skew, unknown kid + the 30 s JWKS refresh floor, alg none, tampered; the notification table; sweep URL/window/pagination; Edge Function wiring (incl. a malformed payload → 200); the `fetchAccessToken` cache; 6 positive controls) · `npx tsc --noEmit` exit 0 · `deno check --frozen-lockfile --node-modules-dir=auto */index.ts _shared/*.ts` exit 0 · SQL suite **37/37 on an isolated local stack** (`JossPaperAR_13930`, ports 613xx): new `supabase/tests/play_revocation.sql` **139** assertions + `play_purchase_grant.sql` 109 · `npm run check:clanapi` **139/139** (§14 also pins `record_play_revocation` + `play_voided_sweep_token_ok` → 42501 for a client) · 10 fault injections red → green (see `completed-work-archive.md`).

**Not done (deploy handoff — doc 19 §12.65):** GCP RTDN topic + Pub/Sub push subscription, the `PLAY_RTDN_AUDIENCE` / `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL` secrets, Vault `play_voided_sweep_url` / `play_voided_sweep_token`, `supabase functions deploy play-rtdn play-voided-sweep`, `db push --linked`. No Play credential is configured; the sweep's Play API call is covered by URL/call tests against a mocked API. **SCRUM-312 (slot products) is NOT in this card** — `t_9a01e1a7` extends `record_play_revocation` in a new migration.

### 2026-12-29 · SCRUM-47: ancestor slots as a Play one-time product — the `slots` kind + cap-raise grant + revocation floor (t_9a01e1a7)

**Built:** migrations `20261229220000_play_slots.sql` (`play_products.kind = 'slots'` + `slots` column + `slot_1` seeded; `play_purchases.slots_granted` + `clan_id`; `ancestors.slot` CHECK 0..9 → **0..99** and `save_ancestor` searching 0..99 — the old 10-value slot range would have made a raised cap inert; `grant_play_purchase` re-declared IN FULL as the **complete latest definition** — the `20261229190000` body (`purchase_revoked` 160000, `cash_rail_closed` 170000, `consumable`/`consumed` 190000) plus the slots branch — with `rail_closed_at`, the two `app_config` closed-at keys, `play_products.consumable` and `play_purchases.consumed_at` re-declared idempotently) and `20261229240000_play_revocation_slots.sql` (`play_revocations.slots_reversed`; `record_play_revocation` re-declared with the slots branch — extends SCRUM-309's `20261229160000`). **Rules:** buyer must be `head`/`co_head` of an active clan → `42501 not_clan_head` otherwise, founder-first when several; `P0001 slot_cap_reached` past 100; `P0001 cash_rail_closed` at/after `app_config.cash_rail_closed_at` (replay still answers); entitlement per clan (`play_purchases.clan_id`); revocation: `new_cap = greatest(cap - slots_granted, least(cap, greatest(10, live_ancestors)))`, `slots_reversed = cap - new_cap`. Refusal map: `not_clan_head` 403 · `slot_cap_reached` 409 · `cash_rail_closed` 409 in `_shared/playpurchase.ts`. Client: `src/lib/clan-slots.ts` mirrors (`FREE_ANCESTOR_CAP = ANCESTOR_CAP`), `ClanSummary.ancestorCap`, `capReached(live, cap)`, clan settings (head/co-head only) `live / cap` readout **from `clan.ancestorCount`** (no separate tablet read; a failed count read fails `myClans()`, so no false `0`) + `Add a slot` `GhostButton` (prints `clan.slotsNotOpen` in the neutral `inkSoft` note, cleared on load/clan switch — Play client flow is SCRUM-286), Home add-tablet follows the clan's cap; copy doc 15 §8 **C19–C23** (C23 EN: "opens when Google Play billing goes live").
**Gates:** `npm run check` exit 0 (check:lib **1157/1157** — 4 new §23 readout/`GhostButton`/single-free-cap checks, fault-tested red→green; check:play **256/256** — main's consume/revocation sections + §4c, check:copy 23/23) · `tsc --noEmit` exit 0 · SQL **40/40 files** on the merged tree (main `c546984` = `20261229160000` + `20261229190000`, plus `220000`/`240000` in version order; isolated stack `JossPaperAR_slots`, ports 623xx): `play_slots.sql` 103/103, `play_revocation_slots.sql` 47/47, `play_purchase_grant.sql` 109/109, SCRUM-309's `play_revocation.sql` 139/139 **incl. R3g**, PR #156's `play_purchase_consume.sql` **102/102** after the A1b bump (the un-bumped main file fails at A1b, exit 3 — fault-tested) · `clan-api-contract.mjs` 148/148 (§15 + §14) · fault injections red→green (doc 19 §12.80).
**⚠️ Hotspot → resolved by consolidation:** `grant_play_purchase` is re-declared by FOUR migrations (309/299/285-consume/47); `20261229220000` now carries every branch and sorts last, so a fresh `db reset` lands them all. **Migration versions are unique (`schema_migrations.version` is the PK):** the revocation migration is `20261229240000_play_revocation_slots.sql` — `20261229230000` belongs to open PR #161 (`20261229230000_captures_storage_path_pinned.sql`, SCRUM-300 follow-up); `npm run check:sql` now fails on a duplicated 14-digit version prefix. Merge lane: **#156 merged (`c546984`)** — this branch merged main and applied the `play_purchase_consume.sql` A1b 9 → 10 bump; next is PR #164's own review chain. See follow-up row 22 + doc 19 §12.80.
**Revocation floor semantics (owner decision 2026-12-30, PR #164 P3 finding, card `t_f795ef65`):** the floor is evaluated **once, at revocation time** — a floor-held reversal records `slots_reversed = 0` and is **not** re-applied when tablets are archived later (the cap stays above 10 permanently). Wording corrected in doc 19 §12.80 "Revocation floor", doc 15 §10 row 8 and the `20261229240000` migration header (comment-only; non-comment SQL diff empty). PR #164 merged as `c7770f8`.

**SCRUM-47 P3/P4 (`t_b956d13f`) + merge-lane fix (`t_c722744e`, PR #179):** `20261230120000` now declares ONLY `save_ancestor` (no `enforce_ancestor_cap` — the trigger body is `20261230130000`'s; hosted `db push` would otherwise apply 120000 after 130000 and revert the UPDATE slot rule). Both apply orders proved; `check:play` §4d guards it. See doc 19 §12.80.

### 2026-12-29 · SCRUM-285 follow-up: consume consumable Play purchases — `credits_*` + `offering_*` (t_6cbc641c)

**Replay-resume budget charge — P3 finding `t_9b242833`, card `t_634ca23b` (2026-12-30):** `20261230160000_play_purchase_replay_budget.sql` re-creates **only** `begin_play_purchase(uuid, text, text)` (derived from `20261229190000`; `grant_play_purchase` is still `20261229220000_play_slots.sql`'s). A **settled** replay (consumable `consumed_at` set / decoration `acknowledged_at` set) stays free — no rate limit, no budget take, no provider call, `resume_allowed: true`. An **unsettled** replay charges `rate_limit_allow(p_actor, 'verify_play_purchase', 6)` then `play_api_quota_take(2)` and returns the recorded receipt with the new top-level gate field `resume_allowed: false` when either refuses (never a refusal — PR #156's rule). `verify-play-purchase/index.ts` computes `resumeAllowed = gate.resume_allowed !== false` and gates both provider call sites on it; no new response field. This closes the `t_333617cf` note below about a replay-resume provider call not being charged. Gates: `check:play` 298/298 (+22 checks, 4 positive controls, fault-tested red → green) · `supabase/tests/play_purchase_replay_budget.sql` 54 assertions · SQL suite 44/44 files. Recorded: doc 19 §12.66 "Replay-resume budget charge", follow-up row 21.

**What changed (supersedes the `acknowledge`-only settlement above):** the Play cash rail now settles by product kind. Migration `20261229190000_play_purchase_consume.sql` adds `play_products.consumable` (generated: `kind <> 'decoration'`), `play_purchases.consumed_at`, `begin_play_purchase(uuid, text, text default null)` (the 2-arg form is dropped), `grant_play_purchase` receipts with `consumable`/`consumed`, and `consume_play_purchase(actor, token)` (SECURITY DEFINER, `service_role` only; sets `consumed_at` + `acknowledged_at`; refuses a decoration `22023 not_consumable`). The Edge Function `verify-play-purchase` now: `begin_play_purchase(…, token)` → **replay receipt first** (same account + product → recorded receipt, no rate limit, no provider call) → otherwise `purchases.products.get` → verdict → `grant_play_purchase` → `purchases.products.consume` for consumables (consuming also acknowledges) or `purchases.products.acknowledge` for decorations → record the timestamp through the matching RPC. Receipt adds `consumable`, `acknowledged`, `consumed`. `nextSettlementAction` (`_shared/playpurchase.ts`) is the pure decision; the three Developer API calls live there with an injectable fetch. Repeated same token after consume returns the recorded receipt (no second grant, no failure); a fresh token after consume grants again. Those are the two SQL assertions that prove the repurchase path.

**Gates:** `check:play` 113/113 (settlement truth table, mocked Google consume/acknowledge call, migration + wiring checks); `supabase/tests/play_purchase_consume.sql` 84/84 + `play_purchase_grant.sql` 88/88 on the local stack (new migration applied by hand to the running local Postgres; `supabase db reset` applies it from the file); `clan-api-contract.mjs` §14 adds `consume_play_purchase`. Fault-tested red→green: flattened `consumable` column → SQL A1a red; `grant execute … consume_play_purchase … to authenticated` → SQL H1 red; `consumable = false` in the Edge Function → `check:play` classification red; `consumeProductPurchaseUrl` → `:acknowledge` → `check:play` URL + mock-consume red. Recorded: doc 19 §12.66. No credential changes, no real Play API called.

**Rebased onto `0292535` (PR #154) — 2026-12-30, card `t_333617cf` (unblocks the serialized merge queue):** the branch was replayed onto `origin/main` after PR #154 (`t_f5ee8cc7`) merged, which had touched the same two files. `be28b8c` → new head. Both sides' behaviour kept: `play-rail-check.ts` unioned (header, migration reads, the `4b` budget/composed_of block next to the consume-migration block, both positive-control blocks) **plus 2 new checks** — the re-created 3-argument `begin_play_purchase` must carry `play_api_quota_take` (refusing `rate_limited`), and the re-created `grant_play_purchase` must carry the `coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code])` guard (both false against the pre-rebase migration, true against the resolved one); `verify-play-purchase/index.ts` takes PR #154's token-safe log at all three provider catch sites (`{ failure: 'network' }`, never the raw `error`, the settlement catch branching so `acknowledge` stays a literal); `20261229190000_play_purchase_consume.sql` re-creates both RPCs so it **now carries** `c_provider_calls = 2` + `play_api_quota_take` in the 3-arg `begin_play_purchase` (after the rate limit) and the empty-`composed_of` guard in `grant_play_purchase` — **it is the LATEST definition of both RPCs; the SCRUM-299 kill switch (`t_8b66edca`) must re-derive from `20261229190000`, not `20261229150000`.** A replay still answers before the rate limit and spends no budget (the "a retry never fails the receipt" rule), so a replay-resume provider call is not charged to the daily budget — raised for the security/compliance reviewers. **Gates at the rebased head:** `npm run check` exit 0 (`check:play` 129/129) · `npx tsc --noEmit` exit 0 · `deno check --frozen-lockfile --node-modules-dir=auto */index.ts _shared/*.ts` exit 0 · SQL suite 37/37 files (`play_purchase_consume.sql` 84, `play_purchase_grant.sql` 109 assertions) on an isolated local stack (`JossPaperAR_333617cf`, ports 613xx) · `check:clanapi` 138/138.

**Rebased onto `fd67dbd` (PR #159, revocation rail) — 2026-12-30, card `t_333617cf` (code-reviewer changes):** `main` moved again (PR #159 merged the refund/revocation rail: `20261229160000_play_revocation.sql`, `play-rtdn`, `play-voided-sweep`) and code-reviewer flagged two merge-order hazards — `20261229190000` sorts last, so its re-created `grant_play_purchase` had dropped both PR #159's `purchase_revoked` refusal (before the replay branch) and PR #155's `cash_rail_closed` gate. Now carried in `20261229190000_play_purchase_consume.sql`: `grant_play_purchase` is re-derived from the `20261229160000` body with the **`purchase_revoked` refusal BEFORE the replay branch** (`23514`), the **`cash_rail_closed` refusal AFTER it** (`P0001`, `p_purchase_time >= public.rail_closed_at('cash_rail_closed_at')`, equality closed, zero writes, replay still returns its receipt), the `consumable`/`consumed` receipt fields and the empty-`composed_of` guard; the file also re-declares `public.rail_closed_at(p_key text)` (SECURITY DEFINER, `service_role` only) and seeds `app_config.cash_rail_closed_at` / `ads_closed_at` JSON null (`on conflict (key) do nothing`) so the predicate resolves without `20261229170000` (PR #155). **Merge order:** PR #155 first → this file supersedes its `grant_play_purchase` and keeps the gate; PR #156 first → PR #155's `20261229170000` sorts earlier and must be renumbered + re-derived from this body. This is still the **LATEST definition of `begin_play_purchase` and `grant_play_purchase`** — SCRUM-299 (`t_8b66edca`) re-derives from `20261229190000`. `verify-play-purchase/index.ts` now uses main's shared `fetchAccessToken`/`PlayNotConfiguredError` (local OAuth cache removed) while keeping this PR's replay + consume/ack settle wiring; `playpurchase.ts` holds main's RTDN helpers + this PR's consume helpers, and `playRefusalToHttp` maps `not_consumable` / `purchase_revoked` / `cash_rail_closed` → 409. `check:play` gained 3 carry-forward checks (revoked-before-replay, closed-after-replay, `rail_closed_at` re-declared + knobs seeded), all false against `94a58cb`'s migration and true here; `play_purchase_consume.sql` gained section I (14 assertions, 98 total). Doc 19: main's §12.65 (SCRUM-309) + §12.64 (cash-rail server) kept (the previous commit-tree merge had dropped §12.64 — restored), this follow-up moved to §12.66. **Gates at this head:** `npm run check` exit 0 (`check:play` 231/231) · `npx tsc --noEmit` exit 0 · `deno check --node-modules-dir=none */index.ts _shared/*.ts` exit 0 · SQL suite 38/38 files (`play_purchase_consume.sql` 98, `play_purchase_grant.sql` 110, `play_revocation.sql` 140 assertions) on an isolated local stack (`JossPaperAR_333617cf`, ports 643xx) · `check:clanapi` 140/140 · fault-tested red→green (revocation gate removed → I1a red; closed-at gate removed → I2b red; restored → green).

**Round 3 — security-engineer P1 fixed (card `t_333617cf`, 2026-12-30):** a revoked/refunded token was answered `granted:true` (HTTP 200) instead of `409 purchase_revoked`, because this PR moves the replay answer into `begin_play_purchase` (replay-first, before the rate limit) and the Edge Function returns `receipt = gate.receipt` on that branch **without calling `grant_play_purchase`** — so `grant_play_purchase`'s `purchase_revoked` refusal never ran. Now `begin_play_purchase` in `20261229190000_play_purchase_consume.sql` computes the token digest and refuses a `play_revocations` row (`23514`, `detail.refusal = purchase_revoked`) **before** its replay branch (`playRefusalToHttp` → 409). `supabase/tests/play_purchase_consume.sql` section I extended to 102 assertions (I1c–I1e: `begin_play_purchase` refuses a granted-then-revoked token and returns **no receipt**; I1f: an ungranted revoked digest is refused at the pre-flight too); `check:play` gains a `begin_play_purchase` revoked-before-replay carry-forward check via a shared `revokedBeforeReplay(sql)` predicate + a positive control (233/233). Migration header, `comment on function begin_play_purchase` and the `verify-play-purchase` contract comment corrected. **Gates at the head:** `npm run check` exit 0 (`check:play` 233/233, `check:lib` 1128/1128) · `npx tsc --noEmit` exit 0 · `deno check --node-modules-dir=none */index.ts _shared/*.ts` exit 0 · SQL suite 38/38 files (`play_purchase_consume.sql` 102 assertions) on an isolated local stack (`JossPaperAR_333617cf`, ports 643xx) · `check:clanapi` 140/140 · fault-tested: remove the `begin_play_purchase` revocation gate → SQL I1c red; restore → green; the new `check:play` predicate is false on `02b09f8`'s migration and true on the resolved file.

### 2026-12-29 · SCRUM-298: opt-in Sentry crash/ANR telemetry (t_4b86031a)

**What shipped:** `@sentry/react-native` `~7.11.0` (Expo SDK 57 resolver), `@sentry/react-native/expo` config plugin in `app.json` (`url: https://de.sentry.io/`, `organization: joss-paper-ar`, `project: joss-paper-ar`; auth from `SENTRY_AUTH_TOKEN` on EAS only — never inlined), `metro.config.js` with `getSentryExpoConfig`, root layout wrapped in `Sentry.wrap(RootLayout)`. Prepared from the current Expo guide (https://docs.expo.dev/guides/using-sentry/) and Sentry Expo guide (https://docs.sentry.io/platforms/react-native/guides/expo/, last_updated 2026-12-11), manual install path.

**Consent gating (SCRUM-304 Option B):** `src/lib/telemetry.ts` initialises Sentry only when the latest `analytics` consent row is `granted: true` under the current `NOTICE_VERSION` (`n5-2026-12`); `stopTelemetry()` calls `Sentry.close()` when analytics is withdrawn. Re-checked on boot and every foreground (`AppState` 'active') in `_layout.tsx`, after consent answers in `onboarding.tsx` and `settings.tsx`, and after every in-session identity transition via `resetTelemetryConsent()` (closes the client and awaits the close before re-reading consent, so a failed read leaves it stopped): sign-out and delete-everything in `settings.tsx`, OTP sign-in `confirmAccountCode` in `src/lib/account.ts`. DSN comes only from `EXPO_PUBLIC_SENTRY_DSN`; absent DSN ⇒ init no-ops (`false`) so CI/local checks pass. No new consent kind (reuses `analytics`).

**Privacy posture:** errors/crashes + tracing only — `tracesSampleRate` 1.0 development / 0.1 production; `enableLogs: false`; **no** Session Replay, Logs, Profiling or User Feedback. `sendDefaultPii: false`; `beforeSend`/`beforeBreadcrumb`/`beforeSendTransaction` scrub via `src/lib/telemetry-scrub.ts` (drops `user`, `request`, `server_name`, ancestor/capture/email/photo/uri/token keys; redacts UUIDs, capture IDs, emails, tokens, URIs, URL query strings in free text; redacts kinship-form ancestor names such as `Grandpa Tan` / `Ah Gong Tan` / `Mr Tan` in free text; scrubs transaction `spans[]` `description`/`op`/`data`/`tags`; scrubs `logentry` and `fingerprint` free-text fields; stack frames preserved for symbolication). No `setUser`, no user id/email. Residual risk: a bare personal name in free text with no kinship/honorific prefix cannot be pattern-matched; the app does not log ancestor names, structured fields are key-scrubbed, and `beforeSendTransaction` now covers storage-upload spans (doc 13 §1 row 15).

**Notice + privacy:** `NOTICE_VERSION` bumped `n4-2026-12` → `n5-2026-12` with migration `20261229250000_notice_version_n5.sql` (lockstep gate 34b); EN/ZH `privacy.firstRun` and `privacy.analyticsOptIn` now name Sentry, `de.sentry.io`, and 30-day retention; `public/privacy.html` §1/§2/§3/§4 updated (effective 29 December 2026) with the Sentry processor + transfer disclosure (Germany, 30 days, opt-in conditional) and crash/ANR retention row. Play Data Safety rows written in doc 23 §4b (handoff for SCRUM-290); doc 13 §1 row 15 / §2, doc 20 §7.2 updated.

**Gates:** check:lib §38 added (version/plugin/metro/init/consent/scrub negatives/disclosure/identity-transition re-checks) — fault-tested red→green (`sendDefaultPii: true`, an unscrubbed ancestor key, a missing identity-transition re-check and unscrubbed `logentry`/`fingerprint` each go red). `npx tsc --noEmit` exit 0; `npm run check` exit 0. P3 batch `t_5f1a32f0`: §38 comment-stripped slices + placement gates; SettingRow `disabled` (doc 19 §12.51).

**External handoffs (Sentry project settings, CLI cannot set):** 30-day retention (`Settings → Security & Privacy` / project retention), server-side IP strip ("Prevent Storing of IP Addresses"), Expo dashboard Sentry integration link — tracked in `follow-up-items.md` §2 rows 25–27 (Play Data Safety answers: row 28 → doc 23 §4b, SCRUM-290).

**On-device verification status:** the preview build `ca6b4e18` (commit `17306dc`, APK in the EAS artifact URL) contains the Sentry native libs and the DSN inlined from `EXPO_PUBLIC_SENTRY_DSN`; the live throw-and-arrive check could **not** be performed — no physical device attached and the local AVD is prohibited (qemu crash-loop / host freeze, PM directive 2026-12-29). The temporary `/sentry-test` trigger was removed after the build.

**Follow-up (2026-12-30, card `t_09beef1b`, finding `t_02793f2e`):** `stopTelemetry()` now bounds `Sentry.close()` with `Promise.race` at `CLOSE_TIMEOUT_MS = 2000` (the RN SDK `close()` takes no timeout argument — `ReactNativeClient.close()` calls `super.close()` with none, so core's `drain(undefined)` is unbounded); `runSignOut` holds `signingOut` through `resetTelemetryConsent()` → `clearCell()` → `router.replace(ACCOUNT_ROUTE)` and clears it after the replace, and the `settings-signout` row ignores presses while signing out — doc 13 §1 row 15 note, gates in `check:lib` §38.

**Follow-up (2026-12-30, roll-up card `t_e643d8c6`, finding `t_246396a1`):** the §38 comment stripper was hardened to remove **trailing** `//` comments on code lines — superseded on rebase (card `t_60174afc`): PR #190/#195's shared `stripComments()`/`codeOnly()`/`callSites()` scanner (doc 19 §12.72 · §12.74, guard in §46) already does this and the §38 gates now read `codeOnly`, so the local regex was dropped (doc 19 §12.75).

---

## 3 · The 2026-11-29 review, and Sprint 4 — archived

The 2026-11-29 review record moved **verbatim** to `archived_2026-11-29/next-ai-context-2026-11-29.md` (its section *Moved from
`next-ai-context.md` 2026-12-30*) when this file crossed the `check:docs` 60 KB
ceiling on the PR #178 rebase. Nothing was deleted. The review record is
**[[review-2026-11-29]]**; ticket status is read from Jira.

> The one line worth keeping in view: a `with check (user_id = auth.uid())` policy is an
> **identity** check, not a **rule** check. Every rule that must hold belongs in the policy,
> in a trigger, or behind a `SECURITY DEFINER` RPC over a table the client cannot write.
> **A rule that lives only in a `SECURITY INVOKER` RPC is advisory.**

## 4 · What needs YOU (PM)

Not build time — **a decision or an eyeball**. Everything else is in Jira.

- ✅ **Hosted credentials rotated — `SCRUM-294` DONE (2026-12-28).** 42 users and their artifacts wiped (all user rows 0; 43 storage objects removed via `purge-storage`; queue 0). Legacy `anon` / `service_role` keys **disabled 2026-12-28T14:33:36Z** → both answer **401 `Legacy API keys are disabled`**. Local `.env` + EAS `development`/`preview`/`production` moved to `app_publishable`; `server_scripts_dec2026` is the server/script secret; Edge Functions verified (`purge-storage` 200, `award-service` expected 401); pm-coordinator `consent_flag_flip_watch.py` updated to the secret key (`supabase projects api-keys --reveal`). If JWT Signing Keys still lists the legacy secret under *Previously used*, revoke it there too.
- 🎯 **`SCRUM-257` — mitigation is LIVE (decide whether to keep it).** Cloudflare's `invocation_logs: true`
  can write an **invite code** into third-party logs (it is in the *path*, so `redact_query_string` does
  not help). The one-line mitigation (`invocation_logs: false`) was committed (`6373177`) and is **now
  deployed and read back live** (`invocation_logs: false` on the Worker, 2026-12-26) — it rode along with
  the App-Links deploy below. Confirm you want it kept.
- 🔗 **`SCRUM-238` App Links — device-verified; ONE thing still needs you/PM (updated 2026-12-26).**
  `assetlinks.json` now carries **five** registered fingerprints — the EAS production cert, the local
  test-signing cert (`ED:5B:79:AC:…`) and the three Play certificates (see (b)); the Tier-F handset reports
  **`verified`** and a tap on `https://josspaperar.app/join/<code>` **opens the app to the Join-a-Clan
  screen** (was: Play Store).
  ✅ **(a) RESOLVED 2026-12-26** — `0fb7cfe` (and the `invocation_logs: false` commit `6373177`) are
  **in `main`** (`git merge-base --is-ancestor` ✓); `main` carries both fingerprints and matches the
  live URL, so the next deploy from `main` will **not** regress the device link. Nothing to merge.
  ✅ **(b) Play App Signing fingerprints ADDED (2026-12-27)** — three Play certificates (deployment + hybrid classical + hybrid PQC) were exported from Play Console and added to `assetlinks.json` as fingerprints `[2]`, `[3]`, `[4]` (PR #117, SCRUM-110). See `public/.well-known/README.md` for the derivation table. ✅ **Play-signed internal-testing build verified on glass 2026-12-27** (app installed from Play; App Links open the app — SCRUM-110 comments). The public store URL still 404s until the listing is promoted to Production (SCRUM-290).
- 🔐 **`SCRUM-269` assetlinks retired-signer cleanup + fingerprint registry — PR #103 (rebased onto `main` 2026-12-27)**
  (2026-12-26). The retired October preview key `4B:D8:B2:…` was already out of the repo **and** the
  live URL (verified by `curl` + `apksigner` on the old preview APK); this ticket's remaining half was
  the **gate**: `check:links` now enforces a fingerprint registry (`RETIRED_` / `KNOWN_` / `REQUIRED_`
  in `src/lib/app-links.ts`) — reconciled with #117 to the **five** live fingerprints (EAS production +
  local test + the three Play certificates): one-nibble mutation, retired-key re-add, unauthorised key,
  missing required signer, and a second statement object carrying a retired key all fail it,
  **fault-tested red against the real file** (53 → 62 checks). Runbook §A.4/§B.3/§B.4 corrected (they
  still claimed `4B:D8` was the current signer). Jira status/comment updates route to pm-coordinator.
- 📱 **Buy the Tier F floor device** (`SCRUM-52`) — Galaxy A05s / Redmi A5 / Nokia C-series, ~S$100–150.
  Repo + CI already landed; **this is now the blocking gate** because it becomes the named CI phone.
- 📋 **Play Data Safety form** (`SCRUM-234`) — the policy page is now accurate; the *form* still has to
  agree with it. One submission, two entries (email, approximate location) **plus** the opt-in
  crash/diagnostics rows added with SCRUM-298 (exact answers: doc 23 §4b → SCRUM-290).
- 👁 **Whole-file visual review** of the 47 boards changed by the S21 contrast tranche — an eyeball still owed.
- **Decision A** — Reward's *"Return to Shrine"* routes through the `5b` ad card but *"View League"* skips it. Should both?
- **Decision B** — a credits chip was added to two **signed-off** Capture boards; confirm the change.
- **Confirm the boot-flow wiring** — the file had `0b2 → 1a`, skipping `0b3 privacy notice`.
- **Save a named Penpot version** — File → Version history, in the UI (the plugin API has no version endpoint).
- ✅ **Schema-wide `TRUNCATE` privilege — RESOLVED (`t_12b38f21`, found via SCRUM-273).** `20261226150000_revoke_client_truncate.sql`: TRUNCATE revoked from `anon`/`authenticated` on every public table + default privileges changed; RLS does not gate TRUNCATE. **No further action.**
- ✅ **privacy.html effective date — 2 January 2027 (SCRUM-142; 29 December 2026 for SCRUM-298).** Sentry §4 disclosure + Google AdMob advertising-identifier disclosure (§1/§3/§4, EN + ZH); n5-2026-12.
- **Dependency audit (SCRUM-249)** — triaged 2026-12-27: 10/20 cleared by lockfile refresh, 10/20 accepted with revisit triggers; no CI red left.
- ✅ **SCRUM-291 compliance sign-off — completed 2026-12-28** (gate `t_55fde5f3`, PR #142 head `20cd3e2a`): pricing config + economy docs only, no PII/auth/RLS/processor path, CI 5/5 green.
- ✅ **PR #158 (SCRUM-298) — migration renumbered to `20261229250000_notice_version_n5.sql`; RESOLVED 2026-12-30 by rebase card `t_55d09161`** (finding `t_e71a07ed` · roll-up card `t_65ba902b`, 2026-12-30).
- 🔀 **Deploy ordering — `db push` BEFORE the next app release (`t_e844167c`).** The consent records read now orders by the new `seq` column (`src/lib/consent.ts` + migration `20261227180000`); an app release shipped before the column exists errors the read → empty consent state → lockout. The migration is safe to push any time (older clients ignore the column). Sequence the three consent-area merges: this PR, `t_9578f3e3` (clock_timestamp cherry-pick), `t_d352dff9` (teardown — same test file).

---

## 5 · Decisions that are LOCKED — do not re-litigate without a new ADR

| ADR | decision |
|---|---|
| **001** | Expo/RN + Supabase (hosted AI). Android first; iOS deferred. |
| **002** | **Path C**: identify → generate → **cut out**, one object rendered. ≈$0.091. |
| **003** | **Non-AR AR** — the fire is screen-fixed. ARKit/ARCore/Unity rejected. |
| **004** | **Anonymous first**, optional account later — *Amd 1: an **email is required for a clan***. |
| **005** | **Honest client, hard server bounds** — the throw is accepted with caps; band, award, quota, streak, ledger are all server-decided and append-only. |
| **006** | Burn limits + daily quota + the **AI-budget stop-rule** (queue, never fail-open). |
| **007** | **Minimal, windowed, one-tap.** Coarse cell only; bounded retention; delete-all with a receipt. |
| **008** | **Ads never inside the ritual**; five blocked categories, each with its researched legal basis (doc 21). |

**Economy is frozen**: 400 base · ×2.0 / 1.5 / 1.0 · ground decay 0.75 · streak +50 · **cap 1,650/burn** ·
10 photo + 20 store burns/day · `$1.80/1,000` credits with a `$1.19` floor (raised from `$1.55` on
2026-12-28, SCRUM-291; after the ~15% Play fee ≈ `$1.53/1,000`, so the floor holds — Play fee resolved).

---

## 6 · How we work

- **Jira (`SCRUM`) is the source of truth**, not the repo. Open work lives in tickets; a decision
  that is only in a comment is not a decision. **Anything in flight is in the sprint.**
- **Prove it with a real call.** `npm run check` · `npx tsc --noEmit` · `check:db` (docker) ·
  `check:clanapi`. A green claim without a run is not a claim.
- **A check that cannot fail is not a check.** Fault-test every new gate by breaking it once.
  *(`pr3_verification` sat red for three weeks because nothing ran it — `SCRUM-266` closed that by
  putting the whole suite in CI, and `SCRUM-258` by typechecking the Edge Functions with `deno check`,
  which before was done **nowhere**.)*
- **CI actions are pinned by commit SHA** (`check:actions`, SCRUM-274): a floating tag or branch is
  upstream's to move — `denoland/setup-deno@v2` was literally a *branch* — so every `uses:` must be a
  full 40-hex SHA (or an in-repo action / digest-pinned image), and the gate fails when its scan is
  EMPTY. To update a pin: resolve the tag → commit SHA via the GitHub API (`git/ref/tags/<tag>`,
  dereferencing annotated tags), keep the `# vX.Y.Z` comment, run `npm run check:actions`. The same
  ticket froze the two build-time movers: `supabase` is an exact devDependency (`3.8.0` — the version
  CI's SQL suite actually ran) and the Edge Functions' `npm:` deps are pinned by the committed
  `deno.lock` (`deno check --frozen-lockfile`; regenerate WITHOUT the flag when deps change).
  The 2026-12-27 follow-up (`t_scrum274`) closed the two runtime fetchers §12.61 deliberately left
  floating: `deno-version` is now **`v2.9.10`** — the exact release the committed lock was generated
  with — and `expo-doctor` is an **exact devDependency (`1.21.9`, zero transitive deps → zero new
  audit surface)** run via `npx --no-install` in `check:doctor` and the CI step, so CI executes the
  locked version, never a runtime registry fetch. ⚠️ `deno.lock`'s `workspace.packageJson` mirrors the
  root `package.json` (dependencies AND devDependencies): change either and regenerate the lock
  (`deno check` WITHOUT `--frozen-lockfile`), or the edge-functions job reads a stale lock.
- **Docs are part of "done"**: this file, `follow-up-items.md`, `project-costs.md`, and a Jira comment.
- **A new migration's 14-digit prefix must be free on `main` AND on every open PR.** `schema_migrations.version`
  is the primary key, so a shared prefix makes one of the two files silently never apply. `check:sql` rule 5
  catches a duplicate only after you rebase, so sweep first: `git ls-tree --name-only origin/main
  supabase/migrations/` for main's prefixes, then `gh api repos/HAJIWEE/JossPaperAR/pulls?state=open --jq
  '.[].number'` → `pulls/<n>/files` → `supabase/migrations/*.sql` for the in-flight ones (2026-12-30: #155
  `20261229170000`, #157 `20261229210000`, #161 `20261229230000`, and #158 to be renumbered to
  `20261229250000`). Take the lowest free slot above main's latest; when the migration supersedes a pending
  one, see §4 for the ordering constraint. `check:sql` **rule 6** also fails a `client_feature_flags()`
  definition that reads the boolean `app_config` keys and sorts at or after the closed-at definition — the
  closed-at body must be the last one applied. When you renumber a migration carried on a stale branch, pick
  a version BELOW the one that supersedes it: a renumbered file still executes when `db push` applies it, so
  merge order matters as well as the number.
- **Doc 19 `§12` numbers are first-merge-wins** (`SCRUM-299`): a new `§12.x` takes the next free
  number above the top of `§12` **at merge time**. A second PR claiming the same number rebases,
  renumbers its heading in place, and corrects its `doc 19 §12.x` cross-references in the same push.
  The rule is written at the top of doc 19 `§12`.
- ⚠️ **Read `AGENTS.md` before touching a device or the hosted project** — the worktree/`.env`/8081-port
  traps there each cost a session once already.

---

## 7 · Where the history lives

| what | where |
|---|---|
| **Every session S2→S84** | `archived_2026-11-29/next-ai-context-2026-11-29.md` (513 KB, intact; also holds the 2026-12-30 moved §3) |
| The old open-work list | `archived_2026-11-29/follow-up-items-2026-11-29.md` |
| Session-1 concept + this review's predecessor | `archived_2026-11-29/brainstorming-session-1.md` · `project-summary.md` |
| The review that produced Sprint 4 | `review-2026-11-29.md` |
| Closed work, dated | `completed-work-archive.md` |
| Design + architecture, numbered | `AppDesignConceptBoard/` (docs 01–26 + `ADRs/`) |
| Cost, SGD @ Mastercard rate | `project-costs.md` |

⚠️ **The prototype and the spike stay put** (`prototype/`, `spike/`) — the first is already labelled
retired in every reference to it, and the second is the **evidence for ADR-002**. Do not archive
evidence out from under a decision.

*Last rewritten 2026-11-29. Superseded content is archived, never deleted.*

