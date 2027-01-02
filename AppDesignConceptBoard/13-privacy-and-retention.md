# 13 · Privacy & data-retention posture — SCRUM-19

**Date:** 2026-09-27 (Session 19) · **Jira:** SCRUM-19 · **Status:** ✅ complete (decision recorded as [[ADRs/ADR-007-privacy-minimal-windowed-one-tap|ADR-007]])
**Depends on:** [[12-security-and-legal-scoping]] §B.5 (PDPA baseline · GDPR design target · D1–D10) · [[07-system-architecture]] §5.3 (schema) · [[05-concept-to-mvp-gap-analysis]] §7.5 (risk #5) · ADR-004 (anonymous first) · ADR-005/[[11-integrity-posture]] (flags)
**Feeds:** 07 → v2.5 · Play **Data Safety form** + **account-deletion** requirement (12 §B.5 hooks) · B.8 privacy policy · SCRUM-25 (analytics events) · SCRUM-33 (privacy hub screens) · SCRUM-12 (decay keeps `cell_burns`)

> **Posture in one line (ADR-007):** *collect the minimum, keep it for a bounded window, show the coarsest location that works, and let one tap erase everything — with a receipt.* The prototype's "everything in memory, gone on reload" survives as a **policy**, not an accident.

---

## 1 · PII inventory (D8 — one inventory, three consumers: this doc · Data Safety form · privacy policy)

| # | Data | Collected | Where it lives | Who can see it | Why |
|---|------|-----------|----------------|----------------|-----|
| 1 | **Raw capture photo** | always (photo path) | Storage `captures/{uid}/` (private bucket) | owner only (signed URL) | the stylization input |
| 2 | **Styled sprite** (AI output) | always | Storage `styled/{uid}/` | owner only | the offering — the product |
| 3 | **Ancestor names** (up to 10 per clan — `clans.ancestor_cap`; ⚠️ corrected 2026-12-30: "up to 4" was the altar's **display** cap) | optional | Postgres `ancestors` (RLS) | owner only | the digital tablets |
| 4 | **Coarse location** (geohash cell ≈4 blocks) | optional | `grid_cells` (no identity) · `cell_burns` (user+cell+day) | server only; value **hidden as UI** (S11) | new-ground multiplier + decay |
| 5 | **Tribute record** (points, image ref, visibility `private` default) | always | `tributes` (RLS) | owner only unless shared | the Book of Tributes |
| 6 | **Ledger / purchases / grants** | always | `ledger_events` (append-only) | server only | balances, the receipt trail |
| 7 | **Device/session id** (anonymous auth) · ⚠️ **and an EMAIL once an account is made** | always · ⚠️ **email is REQUIRED to create or join a clan** | `auth.users` · `devices` | server only | identity — anonymous first, ⚠️ **account required for clan create/join** (ADR-004 **Amendment 1**, 2026-11-01) |
| 8 | **`client_time`/tz** | always | on `burns` rows | server only | offline ordering (never for math — ADR-005) |
| 9 | **Integrity signals** (accuracy, cell hops, flags) | automatic | `burns` · `integrity_flags` | server only | anti-cheat, log-only at alpha |
| 10 | **Consent records** | on consent | `consent_records` (new, §11) | server only | proof of consent (PDPA/GDPR) |
| 11 | **Usage events** | **opt-in only, default OFF** | analytics provider | provider | SCRUM-25 — never #1–#4, #9 |
| 12 | **Ad id** (advertising identifier — **SCRUM-142**, 2027-01-02) | **opt-in only** — sent to Google AdMob only while the latest `ads` consent is `true` under the current `NOTICE_VERSION` (`n5-2026-12`) and you watch a rewarded ad; Google's consent check (UMP) contacts Google at every app start with the app ID, device and IP address | Google AdMob (Google) — not stored by us | Google (processor); never photos, ancestor names or location | show a rewarded ad; S9/ADR-008 |
| 13 | ⚠️ **The user's own name** (`profiles.chosen_name`, SCRUM-214A option B, **2026-11-08**) | optional — the person types it on their Profile | Postgres `profiles` (RLS: `user_id = auth.uid()`) | ⚠️ **owner only** — no RPC returns it, and it is **not** the league pseudonym | the user profile. ⚠️ **This is SELF-IDENTIFYING DATA**, and it is a name *they* chose — unlike `display_label`, which is generated precisely to avoid one (§4) |
| 14 | ⚠️ **Client address** (`ai_abuse_buckets.client_address`, **SCRUM-270**) | automatic — the platform-observed address (`cf-connecting-ip`, never a client-supplied header) | Postgres `ai_abuse_buckets` (RLS on, no policies — server-only) · one row per (address, account, burn day) | server only · readable by the AI-abuse gate in `request_cartoonize` only | the AI-abuse throttle: refuses the 6th distinct account from one address in one day |
| 15 | **Crash and ANR diagnostics** (**SCRUM-298**, 2026-12-29) | **opt-in only** — collected only while the latest `analytics` consent is `true` under the current `NOTICE_VERSION` (`n5-2026-12`); default OFF; re-evaluated on boot, foreground, consent answer, sign-out, delete-everything and sign-in; the client close is bounded to 2 s (`CLOSE_TIMEOUT_MS`), so a withdrawal never blocks a consent re-read | Sentry EU project `joss-paper-ar` (**`de.sentry.io`**, Germany), 30-day retention | Sentry (processor); payloads scrubbed in `beforeSend`: `sendDefaultPii: false`, no user id, email, ancestor names or capture IDs; transaction `spans[]` scrubbed; `logentry`/`fingerprint` scrubbed; kinship-form names redacted in free text (residual risk: a bare personal name with no kinship/honorific prefix in free text is not pattern-matchable; the app does not log ancestor names); IP stripped at Sentry ingestion | find and fix crashes and ANRs |

**Never collected:** NRIC · phone · contact lists · raw GPS trail · precise coordinates (only the coarse cell ever leaves the device) · payment cards (Play Billing handles money — we never see cards).

⚠️ **Row 13 is new (2026-11-08) and it is a DELIBERATE exception to §4's spirit, not an oversight.** The
pseudonym rule exists so the league never shows a real name; `chosen_name` exists so a person can put **their own**
name on **their own** profile, which is what a user profile is for. ⚠️ **The two must not be conflated:** no RPC
returns `chosen_name`, the client never writes `display_label`, and `check:lib` asserts both — a single
`.update({ display_label })` would put a chosen name into the privacy device and nothing else would notice.
⚠️ **Knock-ons:** erased by `delete_my_data` (it deletes the `profiles` row, so the column goes with it) · the
**Play data-safety declaration should now list a name** · §2's retention windows do not need a new rule because the
datum lives and dies with the account.

An email is collected when a user creates an account to create or join a clan (**ADR-004 Amendment 1, 2026-11-01** — superseding the earlier *"NRIC/phone only, no account wall"* row). It is the first data class in this product that identifies a **person** rather than a device: a contact identifier, not a session id. The email persists for the life of the account (not the 7-day photo window), the one-tap delete (ADR-007) erases it, and the Play Store **data-safety declaration must declare it**. This row is the authority over any older prose below that assumes a device-only identity.

⚠️ **Row 15 — the client close is bounded, and sign-out keeps its busy state (2026-12-30, SCRUM-298 follow-up `t_09beef1b`).**
`stopTelemetry()` in `src/lib/telemetry.ts` awaits `Promise.race([Sentry.close().catch(() => {}), setTimeout(CLOSE_TIMEOUT_MS)])` with `CLOSE_TIMEOUT_MS = 2000`, so a consent withdrawal or identity reset resolves within 2 s. ⚠️ **Why a race and not a timeout argument:** `@sentry/react-native@7.11.0` re-exports `close()` from its own `dist/js/sdk.js` as `close(): Promise<void>` and `ReactNativeClient.close()` overrides `@sentry/core`'s `Client.close(timeout)` calling `super.close()` with **no argument** — so `Sentry.close(2000)` does not type-check and, even cast, the timeout is dropped; core's `PromiseBuffer.drain(undefined)` then waits for the queue with no bound. `Sentry.close()` itself is kept as the call (it is what also closes the native SDK). The `resetTelemetryConsent()` order is unchanged: `await stopTelemetry()` before `syncTelemetryConsent()`, so a failed consent read still leaves the client stopped (fail-closed).
On the Settings sign-out path (`src/app/settings.tsx` `runSignOut`), `signingOut` now stays `true` through `await resetTelemetryConsent()`, `clearCell()` and `router.replace(ACCOUNT_ROUTE)`, and is cleared only after the replace — the "signing out…" line (`settings.signingOut`) no longer disappears while the telemetry close and navigation are still in flight. A failed sign-out (`!result.ok`) clears `signingOut` and then shows `settings.signOutFailed`. The `settings-signout` `SettingRow` `onPress` short-circuits while `signingOut` is true, so the confirm sheet cannot be reopened and a second `signOutAccount()` cannot fire during the await. `runDelete` is unchanged: `busy` already holds through `router.replace('/')`, and the bounded close caps the "Deleting…" wait. `src/lib/checks/run.ts` §38 asserts all three (bounded close, sign-out ordering, row guard), each fault-tested red.

---

## 2 · Retention windows (the core decision)

| Data | Window | Enforced by |
|---|---|---|
| **Raw capture photo** | **purged 7 days after the job reaches terminal state** (`styled`/`rejected`) — retry/appeal window, then gone; **an abandoned `pending` capture is purged 7 days after upload when no live job remains** (`SCRUM-300`; a `queued` job **created within the last 7 days** or one `running` within `stale_job_grace()` still counts as live so retry remains possible, and a fresh pending capture is kept — a `queued` job older than 7 days is an abandoned request nothing advances server-side, so its capture is purged). The window anchors on the **server-owned** `captures.created_at` — the client's INSERT column grant covers only `id`, `user_id`, `storage_path`, `status`, so a modified client cannot push its own capture's timestamp into the future (`t_dc5e616e`) | nightly cron `purge_raw_captures` (enqueues the path into `storage_purge_queue` before nulling `storage_path`; the 03:50 UTC drain deletes the object). ⚠️ `storage_path` is **pinned at the RLS boundary** (`captures_insert_own`) to `<auth.uid()>/<capture id>.jpg` — the only key the app derives — and `purge_raw_captures()` only enqueues a path whose first segment equals the row's own `user_id` (`SCRUM-300` follow-up, finding `t_74de0b12`) |
| Styled sprite · tribute image | **while the account lives** | delete-all (§9) |
| Ancestors · inventory · decorations · burns · ledger · streaks · quotas · tributes | **while the account lives** | delete-all (§9) |
| ⚠️ **Account email** (ADR-004 **Amendment 1**, 2026-11-01) | **while the account lives** — it IS the account's identifier; no shorter window still lets the user sign in. ⚠️ **It is NOT covered by the 7-day photo window** | delete-all (§9) — the `auth.users` row and the email go with it |
| `cell_burns` | **90 days rolling** (decay input only — SCRUM-12 needs recent history, not a trail) | nightly cron |
| `grid_cells` | **indefinite** — aggregate, no user identity in the table | n/a (by construction) |
| `rate_counters` | **24 h** (60s windows are the live data) | daily cron |
| `devices` | **90 days after `last_seen_at`** | daily cron |
| `integrity_flags` | **12 months**; survive account deletion **90 days as pseudonymous uuid** (fraud evidence — deliberate §7 exception) | manual/cron |
| App/edge logs | **30 days**, events only — no photo bytes, no names, no coordinates (12 §A.3 S7) | platform config |
| `consent_records` | while the account lives (proof of consent) | delete-all |
| Analytics events (if opted in) | **13 months**, aggregated where possible | SCRUM-25 |
| **Crash and ANR diagnostics** (`SCRUM-298`, opt-in) | **30 days** in Sentry (`de.sentry.io`, Germany) — only while analytics consent is current; `beforeSend` scrub + IP strip at ingestion | Sentry project retention setting (external handoff, `follow-up-items.md` §2) |
| Play purchase records | held **by Google**, outside our deletion — stated in the receipt (§9.6) | n/a |
| ⚠️ **Client address** (`ai_abuse_buckets.client_address`, SCRUM-270) | **2 days** — rows older than yesterday are deleted nightly at 03:40 UTC; the row also cascades with the account (`delete_my_data`) | nightly cron `purge_ai_abuse_buckets` (`20261226170000_consent_tripwire_merge.sql`) |

**Rule of thumb:** *if a window isn't in this table, it doesn't exist yet — no new data class ships without one.*

---

## 3 · Location rule (~4-block privacy, honoured exactly)

* Client sends **only `cell_hash`** (geohash ≈4 blocks); no GPS coordinates are stored anywhere, ever.
* `grid_cells` holds aggregate value with **zero identity**; `cell_burns` holds `user + cell + day` — enough for decay, **useless as a trail** (and purged at 90 days).
* The cell's value/`new_ground` is **hidden as UI** (S11 decision) — we don't render a map, and neither does the client.
* Anomaly detection uses cell *hops* server-side (11 §6.5) without exporting coordinates anywhere.
* ✅ **IMPLEMENTED 2026-11-15 — SCRUM-12 · SCRUM-233 option A.** ⚠️ Until this landed the four bullets above described a client that did not exist: `submit_burn` computed `new_ground` only inside `if v_cell is not null`, and `grep -rn 'cell_hash' src/` matched **nothing** — so the ×2.0 bounty had **never fired once** and the reward screen's `newGround` tag could not render.
  - **`domain/cell.ts` — the pure half.** A **0.005° grid (≈555 m**, several blocks), **two independent FNV-1a 32-bit hashes** (one 32-bit hash collides ~1 % across ~10 000 cells, and a collision silently refuses a legitimate ×2.0), **≤ 16 chars** because that is `submit_burn`'s own ceiling (`22023` above it). ⚠️ **No coordinate text can appear in the token** — the grid indices are hashed away, so it is not decodable even by us, and `(0,0)` is refused outright because that is what an *unfixed* GPS reports.
  - **`lib/cell.ts` — the device half.** Asks **once**, on the burn screen's mount. ⚠️ **`getLastKnownPositionAsync` first**, then `Accuracy.Lowest` under a 2.5 s cap: the SDK docs warn `getCurrentPositionAsync` *"may take several seconds… especially when you're inside a building"*, and a shrine is indoors by definition.
  - ⚠️ **A burn never fails, waits or prompts because of location.** `postBurn` reads a **synchronous** cache, so the award path cannot await a GPS fix and cannot throw; every failure path answers `null` = *"no cell, no bonus"*, which is exactly the state every build shipped in before this. Asserted from the source (`check:lib`), not assumed from a flag — this project has already been bitten by *"four screens each branched on `demo` — a chain of four guards, not a wall"*.
  - ⚠️ **NOTHING IS PERSISTED — no trail on the device either.** The cache is one module variable, cleared on the **account delete** and the **sign-out**; otherwise the next identity on that device would be paid ×2.0 for ground the previous one already burned.
  - ⚠️ **FOLLOW-UP, deliberately NOT done here.** The Android manifest still declares `ACCESS_FINE_LOCATION` (the library's default) even though only a coarse fix is ever used. `android.blockedPermissions` would narrow it, but that only takes effect **in a real build** — Expo Go cannot verify it — so it must be made **and checked on glass**, never assumed.

---

## 4 · Ancestor-names rule (standing)

**Names never reach:** analytics · crash reports · logs · store listing · any share surface. They live in `ancestors` under RLS, appear only on the owner's tablet UI, and are excluded from every export except the user's own (§5, §9). Legally the deceased are out of scope on both sides (12 D9) — the rule is ours for cultural reasons (SCRUM-24 owns sensitivity).

---

## 5 · Consent & notices — written for a 40–50s reader (EN / 中文)

**Design: no walls.** ADR-004 (anonymous first) means consent can't gate the first burn. So: **one honest first-run notice (acknowledge, not a maze) + a Settings toggle for the optional stuff (default OFF)** — hosted in the boot flow (12 D1/D2), rendered on the signed-off `0b` board vocabulary.

| # | Moment | EN | 中文 |
|---|--------|----|------|
| N1 | **First-run notice** (D2) — acknowledge, single tap | *Your photos, your ancestors' names and your approximate location stay in your account. We use them only to make your offering. Your photo is sent to our AI partner fal.ai (in the United States) to turn it into an ink-wash style picture. fal.ai does not keep a history of our requests. If you turn on analytics, crash and error reports go to Sentry (de.sentry.io, Germany) and are kept 30 days; they carry no photos, ancestor names, photo identifiers or account identifiers. We never sell your data, and your photos, ancestor names and approximate location are never used in ads. Google's consent check (UMP) contacts Google at every app start with the app ID, device and IP address, whether or not ads are on. If you turn on ads, your advertising identifier and device details go to Google AdMob (Google) to show a rewarded ad.* | *你的照片、先人姓名和大致位置只保存在你的账号中，仅用于制作供品。你的照片会发送给我们的 AI 合作伙伴 fal.ai（美国）来生成水墨供品。fal.ai 不会保存我们的请求记录。开启数据分析后，崩溃与错误报告会发送到 Sentry（de.sentry.io，德国）并保留 30 天；其中不含照片、先人姓名、照片编号或账户标识。我们绝不会出售你的资料；照片、先人姓名和大致位置也绝不会用于广告。Google 的同意检查（UMP）会在每次应用启动时收到应用 ID、设备与 IP 地址，无论是否开启广告。若你开启广告，广告标识符与设备信息会发送给 Google AdMob（Google）以展示激励广告。* |
| N2 | **Raw-photo note** (transparency on §2) | *Your original photo is deleted automatically a week after the offering is ready.* | *供品完成后，您的原始照片将于一周内自动删除。* |
| N3 | **Art. 9 ritual-data consent** (12 D1, GDPR) — shown before the first ancestor is saved | *This app records your ancestral tributes. Continue?* | *此应用将记录您的祭拜供品。是否继续？* |
| N4 | **Analytics opt-in** (default OFF, toggle in settings) | *Help us improve — share anonymous usage. Never your photos, names, or location.* | *分享匿名使用情况以帮助改进 — 绝不包含照片、姓名或位置。* |
| N5 | **Delete prompt** (§9) | *Delete everything? Your photos, tablets, and records are erased from our servers. This cannot be undone.* | *删除全部资料？您的照片、牌位与记录将从服务器移除，无法复原。* |
| N6 | **Ads consent** (12 D10) — **implemented (SCRUM-142, 2027-01-02; P2 rework `t_043abd19`)** | EEA: the Google UMP consent form, presented before any ad request (`ensureConsentFormShown()` → `AdsConsent.loadAndShowConsentFormIfRequired()`), with the UMP Privacy Options form in Settings (`showPrivacyOptionsForm()`). Outside the EEA the offer card + Settings ads toggle are the ads consent moment: *A short video from Google AdMob unlocks one extra photo… Your advertising identifier goes to Google only when you watch.* / Settings: *Optional · Google AdMob · advertising identifier to Google only while on* | EEA：由 Google UMP 同意表单在每次请求广告前展示（`ensureConsentFormShown()`）；设置内提供 UMP 隐私选项表单（`showPrivacyOptionsForm()`）。EEA 之外由供品卡与设置中的广告开关承担广告同意：*一段来自 Google AdMob 的短视频…只有你点击观看时，广告标识符才会发送给 Google。* / 设置：*可选 · Google AdMob · 仅在开启时将广告标识符发送给 Google* |

* **Analytics and ads are opt-IN; nothing else is** — location and photos are needed for the offering itself and are covered by N1+N2, not buried in checkboxes.
* Consent states are recorded in `consent_records` (§11) so withdrawal is as auditable as granting.

---

## 6 · Photo moderation posture (doc 03's open question)

1. **Provider-side moderation runs before stylization** — if fal/Google flags the capture, `captures.status → 'rejected'`, no generation, **no image retained beyond the 7-day raw window**.
2. Copy (never says "rejected for content" to this audience): *This offering cannot be prepared.* / *此供品無法製作。* — with the existing refund rule (economy §4: credits returned).
3. **Tributes are `private` by default** (already schema) — sharing is opt-in, so there is no public feed to moderate at alpha; family alpha = invite-only, PM sees flagged items directly.
4. If sharing goes public later → Play's UGC-moderation requirements kick in (12 B.2) — **explicitly out of MVP scope**, recorded so it gets re-checked before any share-surface ships.

---

## 7 · Region, transfers & the family alpha

* **Supabase region: `ap-southeast-1` (Singapore)** — matches the PDPA base posture (D5); chosen at repo milestone, recorded here so it isn't defaulted by accident.
* **fal.ai (US) receives images** — declared in the privacy policy; fal publishes a DPA (seen on their legal page, 12 D5) and does not train on Client Content (12 B.1).
* Analytics/ad providers: chosen *after* SCRUM-25/ADR-008, each with a DPA + transfer check — none exist yet.
* **Family alpha implication:** small and private ≠ exempt — it is *real* data under real law (PDPA applies from day one). What alpha changes: no automated deletion grace period, PM acts as DPO (12 D7), and the runbook (§9) is exercised **for real on the PM's own account before anyone else joins** — prove delete works by deleting your own data first.

---

## 8 · Delete-all — what happens, referential rules

**Entry:** Settings → Privacy hub (12 D3 → SCRUM-33) → *Delete everything* (N5) → one confirmation.

| Question | Decision |
|---|---|
| Immediate or grace period? | **Immediate, hard delete** at alpha (honest + simple); grace period (e.g. 30 days) = open for beta, §12 |
| What is deleted? | Everything in §1 (all 14 rows) **except** `integrity_flags` (90-day pseudonymous hold, §2/§7) and Google-side purchase records (§9.6) |
| **League points?** | **They vanish.** Board = `SUM(ledger)` → with no rows, the user disappears from the next recompute; `cohort_members` is **tombstoned** (`user_id → NULL`, `display_label → "已注销 · deleted"`, week's points kept for that roll's audit); written `weekly_rolls` rows are **never rewritten** (they hold labels, not FKs — no profile FK on historical audit tables, §11) |
| Streak/quotas/cells? | deleted with the account; `grid_cells` aggregates are unaffected (they never held identity) |
| The ledger? | **deleted too** — append-only means *no edits while alive*, not *immortal after consent withdrawal*; there is no legal bookkeeping need at hobby scale. Fraud evidence survives separately in `integrity_flags` (§7) |
| Receipt? | **yes** — returned by the RPC and shown on-device as a user-dismissed step before the app returns to first run (SCRUM-303): whether the erase verified zero rows left behind (`verified_zero_rows` / `rows_left_behind`), and how many stored photos were queued for deletion (`storage_queued`). The incomplete state reads "Deletion incomplete · N records remain" with the support address. The RPC also returns `deleted_at` and per-table `counts`; those are payload, not rendered. |

---

## 9 · 📋 Data-deletion runbook (deliverable 2)

**Trigger:** user taps *Delete everything* (in-app) · PM by hand (support case) · account-inactivity cleanup (post-alpha, §12).

1. **Authenticate** — the calling session must own the account (anonymous session or upgraded account); rate-limit: 1 delete attempt / 10 min / user.
2. **Client wipes local state first** — SQLite cache, queued offline captures (queued-but-unsent burns are dropped, not sent), image caches, i18n-independent.
3. **Storage purge** — delete all objects under `captures/{uid}/`, `styled/{uid}/`, `tributes/{uid}/` (list-then-delete; verify bucket listing returns empty for the uid).
4. **SQL transaction, children first:** `ancestors` → `equipped_decorations` → `inventory` → `cartoonize_jobs` → `captures` → `burns` → `ledger_events` → `streaks` → `quotas` → `cell_burns` → `devices` → `rate_counters` → `consent_records` → `tributes` → **tombstone** `cohort_members` (§8) → `profiles` → ⚠️ **the `auth.users` row itself (SCRUM-219)**.
   ✅ **`delete_my_data()` deletes the `auth.users` row directly** (`20261115120000_delete_my_data_erases_email.sql`) — `postgres` holds DELETE on it, **bypasses its RLS**, and every referencing FK is `ON DELETE CASCADE` (the single exception, `auth.scim_users`, is `SET NULL`). **No Admin API, no service key, no second step** — the erase is atomic with everything above it.
   ⚠️ **The history:** the runbook and the RPC's receipt both said *"that needs the Admin API"*. Both were wrong, and the gap was the one that matters — a delete that removes the ledger, the tablets and the photos but leaves the email looks complete and is not.
   ⚠️ **It runs LAST, after the probe counts**, so the receipt's per-table counts stay true; a delete placed first would cascade `profiles` away and then report `profiles: 0` for a delete that did remove one.
5. **Leave behind:** `grid_cells` (no identity) · `integrity_flags` (pseudonymous, 90-day purge) · `weekly_rolls` (label-only history).
6. **Receipt** — RPC returns per-class counts + ISO timestamp; the client captures the three counts before `resetIdentity()` and renders the receipt step (`src/components/delete-receipt.tsx`: "Account deleted · No records remained · N photos scheduled for deletion", or "Deletion incomplete · N records remain" + the support address); if the account has an email (upgrade case), send one confirmation line.
7. **Verify** — the same RPC re-runs a probe query across every personal table for that uid **and counts the `auth.users` row itself**; **0 rows** is the success condition; non-zero ⇒ abort-report to PM (and it's a bug, not a user problem).
   ⚠️ **SCRUM-219: the identifier is IN the probe.** Without it, "0 rows left behind" would be a claim about every table *except* the one holding the email — the exact shape of a fix that reports success while erasing nothing. `supabase/tests/delete_my_data_erases_email.sql` asserts it, fault-tested: removing the `delete from auth.users` line turns **D1 red**.
8. **Sign out** and drop the session; app returns to Splash → first-run (the boot flow, SCRUM-28/29 boards).
9. **Play-side** — after Play account integration: ensure the Play Console account-deletion URL/flow points at this in-app path (12 §B.5 hook 1) — submission blocker.
10. **PM drill:** run steps 1–8 on the PM's own account before the family alpha opens; re-run after any migration touching §1 tables.

---

## 10 · Task-by-task coverage (ticket checklist)

| SCRUM-19 task | Where |
|---|---|
| PII inventory | §1 |
| Retention windows | §2 |
| Location: cell-only, no trails | §3 |
| Names never in analytics/crash | §4 |
| Delete-all one tap + receipt + league referential rules | §8, §9 |
| Consent flow for 40–50s readers | §5 (N1–N6) |
| Photo moderation | §6 |
| Region + family-alpha implications | §7 |

---

## 11 · Schema impact → [[07-system-architecture]] (v2.5)

* **New `consent_records`** — `user_id`, `kind` (`first_run`|`ritual_data`|`analytics`|`ads`), `granted` bool, `at` — in the Identity group; withdrawal = new row (append-style), not an edit.
* **Tombstone rule on historical tables:** `cohort_members.user_id` nullable; `weekly_rolls` and other audit rows keep **labels, not profile FKs** (ON DELETE SET NULL where an FK must exist).
* **Retention crons (Edge cron):** `purge_raw_captures` (7d terminal / 7d abandoned pending with no live job — a `queued` job counts as live only within 7 days, SCRUM-300; a NULL `p_limit` clears 0 captures, locked by `retention_purges.sql` R10; the INSERT policy pins `storage_path` to `<auth.uid()>/<capture id>.jpg` and the function enqueues only a path whose first segment is the row's own `user_id`, finding `t_74de0b12`) · `purge_cell_burns` (90d) · `purge_rate_counters` (daily) · `purge_devices` (90d idle) · `purge_integrity_flags` (12m / 90d post-delete) · `purge_ai_abuse_buckets` (2d, SCRUM-270).
* **`rpc.request_account_delete()`** — the §9 flow, server-side, returns the receipt payload.

## 12 · Open items (deliberate)

| # | Item | Owner |
|---|---|---|
| 1 | Deletion **grace period** (30-day restore) vs immediate — alpha ships immediate | beta · revisit with real delete data |
| 2 | Account-inactivity auto-purge threshold (e.g. 24 months) — not needed before beta | post-alpha |
| 3 | Analytics retention detail (13 months stated — exact aggregation) | SCRUM-25 |
| 4 | Privacy policy + ToS drafting (B.8) — consumes §1/§2/§5/§7 verbatim | SCRUM-19 ✅ inputs ready → write at first submission prep |
| 5 | UGC sharing moderation (if tributes ever become public) | pre-share · 12 B.2 |
| 6 | DPIA-shaped checklist (12 D7 — likely-required for GDPR) — a one-pager overkill at alpha; do it if EU listing happens | pre-EU listing |

---

## 13 · The AI-abuse throttle — the IP record (SCRUM-270)

The anti-abuse throttle `ai_tripwire` / `request_cartoonize` refuses the **6th distinct account from one
address in one burn day**. The row it writes (`ai_abuse_buckets`) carries a **client address** next to the
account — the first location-adjacent datum since the coarse cell. Its controls:

* **Disclosed.** `public/privacy.html` §1 names the IP address and its purpose, and §3 carries the
  2-day row. `check:site` asserts both (the sentence + the table row), so a re-wording that drops the
  sentence goes red.
* **Bounded.** `purge_ai_abuse_buckets()` deletes rows older than yesterday, nightly at 03:40 UTC
  (`20261226170000_consent_tripwire_merge.sql:431/482`); the row also cascades with the account
  (`delete_my_data`).
* **Server-only.** RLS on, no policies; `client_address` is `cf-connecting-ip` as set by Cloudflare —
  **never a client-supplied header**.
* **Raw, not hashed.** A per-day salted hash would give the same distinct-account count without
  holding the address; the column is stored raw because the throttle needs to count rows per
  (address, day) across accounts. Recorded as the accepted shape for the 2-day window; revisit to a
  per-day hash if the window is ever widened.
* **Accepted false positive.** Shared carrier NAT puts unrelated users behind one address, so the
  N-accounts-per-address-per-day cap can refuse a legitimate user past the cap; the refusal carries its
  own code and copy rather than a generic retriable transient (`abuse_throttled`, `refused: true`).
* **The header is only unforgeable while Cloudflare is in front of the function.** With the header
  absent the address is NULL and the gate **fails open** (no bucket row) — a stated decision, not a
  defect. Re-check it if the function is ever reachable without the proxy. The operator-gate
  failed-attempt throttle follows the same decision: a null address is never throttled
  (doc 19 §12.63 residual 6).
* **The applied migration is not edited:** the disclosure + this record ship in the follow-up change;
  the SQL itself is unchanged.

### 13.1 · Host-refusal guards on the check scripts (same change)

`supabase/checks/run-sql-tests.sh` now runs only against a **loopback host** unless
`ALLOW_HOSTED_TESTS=1`; the four `supabase/checks/exercise-*.sh` scripts refuse the hosted project
unless `ALLOW_HOSTED_EXERCISE=1`.

* **Why.** Running the SQL suite with no argument reads `supabase/.temp/pooler-url` — the **linked
  hosted** project. `retention_purges.sql` runs an unscoped delete on the storage purge queue (the
  retention-obligation ledger) and `ai_budget.sql` rewrites `app_config` and restores it to a
  hard-coded value. The exercises mint users and mutate hosted rows. The default invocation was the
  dangerous one.
* **Parsing.** The host is read from the **last `@`** to the next `:` or `/`; no scheme, or an empty
  host, is refused. A substring check would be defeated by a password containing `127.0.0.1`.
* **Connection-string overrides are refused.** libpq accepts a host outside the URI authority, so the
  guard also refuses, unconditionally: a query-string key of `host`, `hostaddr` or `service`
  (case-insensitive), any percent-encoded query string, and a comma-separated (multi-host) authority.
  Refusing these is deliberate on both counts — a multi-host list passes the loopback check on its
  first entry and falls through to the next host, and a percent-encoded key can spell `host` past a
  literal match. `ALLOW_HOSTED_TESTS=1` does not bypass an override; put the host in the authority.
* **Fault-tested** (`t_hostrefusal_ip`): hosted pooler-url default ⇒ exit 2 · explicit hosted URL ⇒
  exit 2 · password containing `127.0.0.1` ⇒ exit 2 (host named `db.…supabase.co`) · keyword-form
  string ⇒ exit 2 (unparsable) · empty host ⇒ exit 2 · `?host=` / `?hostaddr=` / `?service=` ⇒ exit
  2 · `?HOST=` (uppercase) ⇒ exit 2 · percent-encoded query ⇒ exit 2 · loopback-first multi-host
  authority ⇒ exit 2 · `ALLOW_HOSTED_TESTS=1` does not bypass `?host=`; loopback
  (`127.0.0.1:1`, `localhost:1`, `[::1]:1`, and loopback with `?sslmode=disable`) passes the guard
  and reaches psql; `ALLOW_HOSTED_TESTS=1` passes the guard with a warning; all four exercise
  scripts exit 2 without `ALLOW_HOSTED_EXERCISE=1`.

---

*Updated 2027-01-02 (**SCRUM-142** · PR #237) — **§1 row 12 updated**: the AdMob rewarded ad is integrated (`react-native-google-mobile-ads@^17.6.1`, test IDs) behind the opt-in `ads` consent and the UMP `canRequestAds` gate; the advertising identifier and the UMP consent-check contact are now declared in `public/privacy.html` §1/§3/§4 (EN + ZH, effective 2 January 2027), with `check:site` and `check:lib` pins (positive + negative). Data Safety answers: doc 23 §4b/§4d.*
*Updated 2027-01-02 (**SCRUM-142** · PR #237 · P2 rework `t_043abd19`) — **N1 + N6 updated**: the UMP consent form is presented before any ad request and the UMP Privacy Options form is in Settings; the first-run notice scopes its ad negative to photos / ancestor names / approximate location and names Google AdMob + the advertising identifier, and the ads consent moment (offer card + Settings ads row) names Google AdMob and the advertising-identifier sharing in EN + ZH. "No custom copy needed" now applies only to the EEA UMP form itself; `check:lib` pins both copy points (positive + guard).*
*Updated 2027-01-02 again (compliance round 1757, `t_043abd19`) — N1 now records the shipped EN + ZH `privacy.firstRun` wording verbatim, including the standalone unconditional UMP app-start contact sentence (`whether or not ads are on` / `无论是否开启广告`); `check:lib` (`firstRunAdDisclosure` + guard) pins that wording and `check:site` pins the matching `public/privacy.html` §1 bullets, whose UMP sentence now stands outside the "only when you turn ads on" clause.*
*Updated 2026-12-30 (**SCRUM-306** · kanban `t_92fb5a0a`) — **§1 row 3 corrected**: "up to 4" was the altar **display** cap; the ancestor-name collection limit is the **clan** cap (`clans.ancestor_cap` default **10**, `ANCESTOR_CAP` in `src/lib/ancestor-sheet.ts`), settled by SCRUM-22 / [[15-clan-model-and-book-of-tributes|doc 15]] §6. `public/privacy.html` §1 now publishes "up to 10" and `check:site` pins the page's EN sentence — and the ZH sentence, once present — to `ANCESTOR_CAP` (fault-tested red at 4 and at a changed constant). The ZH section added by SCRUM-306's plain-language PR (#160) states the same figure.*
*Updated 2026-09-27 (**v1.1**, same session) — **§5 ZH copy converted traditional → simplified** to match the ZH design row (all 63 Penpot boards are simplified; this doc was the outlier) — applied verbatim to the new 0b3/1s3 boards (SCRUM-44)*
*Created 2026-09-27 (Session 19) — SCRUM-19 deliverable: privacy & retention one-pager (§1–§8, §10) + data-deletion runbook (§9). Decision recorded as [[ADRs/ADR-007-privacy-minimal-windowed-one-tap|ADR-007]]; schema impact → [[07-system-architecture]] v2.5. Built on the §B.5 PDPA/GDPR design inputs (12) verified earlier this session.*
