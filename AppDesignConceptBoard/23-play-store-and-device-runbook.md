# 23 · Play Store registration & the device run — the two runbooks

**Date:** 2026-10-12 · **Jira:** **SCRUM-110** (the Play listing · the store fallback · the 2nd fingerprint) · **SCRUM-109** (the Tier-F floor-device delivery — the named lowest-spec Android phone — unblocks SCRUM-88, SCRUM-106, SCRUM-92 (acceptance criterion 6), SCRUM-51 and SCRUM-108) · **Status:** ⚠️ **partly executed** — §A.2 item 4a (the privacy policy page) is live since 2026-10-16, and §A.4 steps 1–4 were done 2026-12-27; the rest is still a runbook. The facts it cites are verified and dated; the clicks are not yet done.
**Depends on:** [[20-business-registration-and-compliance]] **§8 — the authoritative entity-facing Play section** (account type · fee · documents · **the D-U-N-S lead time**) · [[19-build-plan-services-api-environments]] §6.2 (#6 domain ✅ · #7 package id ✅ · **#10 Play = this document**) · `public/.well-known/README.md` (the live fingerprint, and the `apksigner` trap) · `public/_redirects` (§A.5 — the fallback is already built) · [[13-privacy-and-retention]] (the policy the listing must link)
**Feeds:** **SCRUM-110** · **SCRUM-109** → SCRUM-88, SCRUM-106, SCRUM-92 (acceptance criterion 6), SCRUM-51 · ⚠️ **SCRUM-76** owns the *account*; this document covers the *listing* on top of it

> **In one line:** these are two very different gates that look like one — **Play is paperwork you can finish in an evening but cannot compress** (a new **personal** account owes **12 testers, opted in continuously for 14 days**, before production access is even requestable), and **the device is a 20-minute setup that unblocks five tickets the automated gates structurally cannot check.**

---


## 0 · Do it in this order

| # | Step | Where | Time | Unblocks |
|---|---|---|---|---|
| 1 | ⚠️ **Decide the account type** — personal vs organization | Play Console, once | **5 min to decide · up to 3 weeks to *wait*** | everything in Part A |
| 2 | Create the account (**US$25**) + identity verification | Play Console | ~30 min + Google's review | the listing |
| 3 | Create the app with package **`app.josspaperar`** | Play Console | 5 min | the store URL |
| 4 | Fill the listing + the policy declarations — ✅ **the privacy policy is already live** at `https://josspaperar.app/privacy` (§A.2 step 4) | Play Console + repo | 1–2 h | submission |
| 5 | Upload a signed **AAB** (`production` profile) | EAS → Play Console | ~30 min | the closed test |
| 6 | ⚠️ Closed test: **12 testers × 14 continuous days** *(personal accounts only)* | Play Console | **≥ 14 days of calendar** | production access |
| 7 | ⚠️ **Add Play App Signing's fingerprint** to `assetlinks.json`, redeploy, re-verify | repo → Cloudflare | 15 min | the App Link on **Play-signed** builds |
| 8 | Install the dev build on the phone; run the device set | the phone | 20 min setup, then the run | **five tickets** |

⚠️ **Step 8 is completely independent of steps 1–7.** The device run uses a **dev build**, not a store install, so it needs nothing from Play — and if the phone is still in transit, **Part A is not blocked by it.** Do them in parallel.

---

## A · The Play Store — `SCRUM-110`

### A.1 ⚠️ Decide the account type BEFORE paying — it is the timeline, not a detail

Fetched from **Google Play Console Help** on **2026-10-12**, verbatim:

> *"Developers with **personal** accounts created after **November 13, 2023**, must run a **closed test** for their app with a minimum of **12 testers who have been opted in continuously for at least 14 days**. When you meet these criteria, you can **apply for production access** on the Dashboard…"*
> — and: *"Certain features in Play Console, such as **Production** … remain **disabled** until developers meet these testing requirements."*

| | **Personal** account | **Organization** account |
|---|---|---|
| Cost / fee | **US$25** one-time ≈ S$32 | same **US$25**, same |
| Testing gate before production | ⚠️ **12 testers, 14 continuous days — mandatory** | ✅ **none** |
| Identity documents | a personal ID | ⚠️ **two kinds of document + a D-U-N-S number** → [[20-business-registration-and-compliance]] §8.4–§8.5 |
| Lead time you cannot compress | **≥ 14 days** *after* a build is ready | ⚠️ the **D-U-N-S** lead time, **before** you can even apply |
| Needs a real Android device | ✅ yes — plus a separate **device verification** step | ✅ also |

⚠️ **The 14 days is calendar time, not effort.** It starts only once 12 real people are opted in **continuously** — drop below 12 and the clock is not met. So the choice is: **a personal account costs 2+ weeks of waiting that no amount of work can shorten**; an organization account costs paperwork *with lead time* (D-U-N-S) that should be started **now** if that is the route.

⚠️ **Both routes need a physical Android device** (Google lists a separate *"Device verification requirements for new developer accounts"* page). ⚠️ **So the Tier-F phone that `SCRUM-109` is waiting on helps *both* gates** — another reason it is worth chasing.

✅ **This decision is already owned** — the account itself is **`SCRUM-76`** and the reasoning is [[20-business-registration-and-compliance]] §8.1/§8.5. **This document does not re-open it**; it only states the cost of each branch so the choice can be made with the timeline visible. ⚠️ If you want it restated as a standalone decision ticket, say the word.

✅ **Done 2026-12-25** — the Play Console **organization** account is created and verified: D-U-N-S `599753293`, developer account ID `7858631140802994447`, developer name `superAdminJossPaperAR`, organisation **JOSSPAPERAR** (511 West Coast Drive #12-321 West Coast Vista, 120511, Singapore — matches the ACRA Business Profile), identity verification successful 25 Dec 2026, package name `app.josspaperar` registered 25 Dec 2026, fee US$25.00 charged **S$33.04** (logged in `project-costs.md`). Play-signed internal-testing build verified on glass 2026-12-27 (SCRUM-110). Remaining Play work: declarations + publish listing (SCRUM-290) and Play Billing products (SCRUM-292).

### A.2 The listing, step by step

**Step 1 — the account.** Play Console → *Create account* → choose *Personal* or *Organization* (§A.1) → pay **US$25** → complete **identity verification** (Google reviews this; expect a wait).

**Step 2 — create the app.** Console → *Create app*.
- **App name:** `Joss Paper AR` (matches `app.json`).
- ⚠️ **Package name: `app.josspaperar`** — it must equal `app.json` → `android.package` **exactly**, and ⚠️ **it is permanent**: it can never be changed or reused, and it is **painful to change after the first upload**. It is already frozen on purpose ([[19-build-plan-services-api-environments]] §6.2 #7).
- Default language: English (the app ships EN + ZH via `expo-localization`).
- Type: **App** (not Game). Free.

**Step 3 — the store listing assets.** ⚠️ The Console shows the current spec inline next to each field — **trust that, not this list** — but at the time of writing it is roughly: a **512×512** icon PNG, a **1024×500** feature graphic, and **≥ 2 phone screenshots**, plus a short and a full description.
- ✅ **The screenshots do not need the phone** — take them from the floor AVD (`systemctl --user start floor-avd`), which is exactly what it is for.
- ⚠️ Write the description as the **adult, cultural** product it is — a ritual companion, not a children's app (see *target audience* below).

**Step 4 — the policy declarations — ⚠️ this is the part that actually blocks submission**

**4a. ✅ The privacy-policy URL is LIVE — this step is done** (corrected 2026-10-16).

`https://josspaperar.app/privacy` → **HTTP 200**, a standalone page reachable **without** the app and without a login. ⚠️ Fault-tested rather than assumed: `/definitely-not-real-xyz123` → **404**, so the 200 is a real page and not a wildcard. Source is `public/privacy.html` (+ `public/index.html`), landed in `04913bd` (*"Site: Play Console one-pager + privacy policy on josspaperar.app"*) and `8f4e430`; ✅ **`npm run check:site` now asserts those files' values.**

⚠️ **Why this paragraph used to say the opposite — and why that is kept here.** On **2026-10-12** this was a *measured* claim: `public/` genuinely held only `_headers`, `_redirects` and the hidden `.well-known/`, so the page really did not exist. The deployment landed afterwards. A claim that was **checked** and later became stale is the easiest kind to keep trusting, which is why the correction is dated rather than silent.

✅ It covers what the app really does — **anonymous sign-in**, **photos sent for cartoonization**, **clan membership**, and the **retention window** (see 4b) — from [[13-privacy-and-retention]] plus [[20-business-registration-and-compliance]] §7 (the DPO duty).

⚠️ **What this does NOT settle:** `check:site` proves the **files** are correct — its own header states it does **not** prove the domain *serves* them. That half is the deploy + `curl`, also confirmed on 2026-10-16 (200, no redirect).

**4b. ⚠️ The Data Safety form — the one answer that needs care.** Play asks whether data is **collected** and **shared**. The honest answer turns on **retention**, not on transport: photos do leave the device and reach the server and the AI provider for cartoonization, so the real question is whether they are **stored, and for how long**. ✅ **Answer it from [[13-privacy-and-retention]] and [[ADRs/ADR-007-privacy-minimal-windowed-one-tap|ADR-007]] (minimal, windowed), never from memory** — a wrong declaration here is the classic cause of a post-launch strike. ⚠️ Declare **only what the app actually does**, and treat `package.json` as the source of truth for that: as of **2026-12-29** the app ships **`@sentry/react-native` `~7.11.0`** for crash/ANR telemetry (SCRUM-298), gated on the **`analytics`** consent kind (**opt-in, default OFF**). Exact Data Safety answers for the crash/diagnostics rows — handoff for **SCRUM-290**:

| Data type / question | Answer |
|---|---|
| Crash logs | **Collected** |
| Diagnostics (ANR, stack traces, device model, OS + app version, breadcrumbs) | **Collected** |
| Collected optionally / conditionally | **Optional — conditional on the `analytics` consent.** Only collected while the user's latest `analytics` answer is `true` under the current notice version (`n5-2026-12`). Withdrawing analytics closes the SDK; users who decline send nothing and rely on **Play Vitals** only |
| Is data processed ephemerally? | **No** — retained **30 days** in Sentry |
| Is data shared with third parties? | **Yes** — Sentry (Functional Software, Inc.) is the processor; project `joss-paper-ar` at **`de.sentry.io`** (EU, Germany), transferred outside Singapore |
| Purpose | **Analytics / App functionality** — finding and fixing crashes and ANRs |
| Encrypted in transit | **Yes** (HTTPS) |
| Users can request deletion | **Yes** — delete-everything control / contact email; plus the 30-day retention limit |
| Data not collected by the SDK | Photos, ancestor names, capture IDs, account email, precise location, user id (`sendDefaultPii: false` + `beforeSend` scrub) |

⚠️ **No other analytics SDK is installed.** Since **SCRUM-142** (2027-01-02, PR #237) the app ships **`react-native-google-mobile-ads` `^17.6.1`** (Google AdMob, config plugin in `app.json`, Google **test** app/unit IDs only) for the post-ritual rewarded ad — gated on the **`ads`** consent kind (**opt-in, default OFF**; the consent answer is recorded under `n5-2026-12`) and the UMP `canRequestAds` check (fail-closed: no ad until UMP says it can). The Google Mobile Ads SDK merges **`com.google.android.gms.permission.AD_ID`** into the app manifest (`app.json` declares no `blockedPermissions` for it — the block list holds only `ACCESS_FINE_LOCATION`). Exact Data Safety answers for the AdMob rows — handoff for **SCRUM-290** (tracker: `follow-up-items.md` row 40; also **SCRUM-234**):

| Data type / question | Answer |
|---|---|
| Device or other IDs (advertising ID) | **Collected** when ads are enabled |
| Collected optionally / conditionally | **Optional — conditional on the `ads` consent.** Only requested after the user agrees to ads under the current notice version (`n5-2026-12`) and watches a rewarded ad. Google's consent check (UMP) contacts Google at every app start with the app ID, device and IP address |
| Is data processed ephemerally? | **No** — held by Google AdMob under its own policy; not stored by us |
| Is data shared with third parties? | **Yes** — Google AdMob / Google (ad serving) |
| Purpose | **Advertising or marketing** — the rewarded ad |
| Data not sent to ads | Photos, ancestor names, precise location, account email |

The same answers are mirrored in `public/privacy.html` §1/§3/§4 and [[13-privacy-and-retention]] §1 rows 12 / 15 and §2.

**4c. Content rating.** The IARC questionnaire — answer it honestly for what ships: **ads are present** ([[21-ad-category-denylist]] · ADR-008), **user photos are captured**, and answer for any free text that can pass between clan members if the clan surface carries it.

**4d. Ads.** Declare **yes** — the AdMob rewarded ad is integrated (SCRUM-142; ADR-008: **never inside the ritual** — the offer is the post-ritual `RewardedAdEntry`). Complete the Data Safety Ads answers from the AdMob table in §4b; the manifest carries `com.google.android.gms.permission.AD_ID` via the Google Mobile Ads SDK. ⚠️ Replace the Google test AdMob app/unit IDs with the production IDs before release (doc 13 §1 row 12).

**4e. Target audience.** This is a **ritual tool for adults** (the ELDER tier). ⚠️ **Do not opt into the Families programme** — opting in changes the rules for ads, data and design.

**4f. ⚠️ App access — give the reviewer a way in.** The app bootstraps with **anonymous sign-in**, so a reviewer *can* open it — but the **join flow needs a valid invite code**. ⚠️ Put **test instructions plus a live invite code** in the *App access* field. A reviewer who cannot exercise a core flow is a rejection; and note the code is **elder-and-above, enforced server-side** (`SCRUM-86`, migration `0015`), so use a real elder's code.

**Step 5 — upload the AAB.**
- `npx eas-cli@latest build --profile production --platform android` → EAS produces the **AAB** Play wants (confirm the artifact type on the build page — ⚠️ Play takes `.aab`, not `.apk`).
- ⚠️ **EAS owns `versionCode`** — `eas.json` sets `appVersionSource: "remote"` and the `production` profile sets `autoIncrement: true`. **Do not hand-edit it.** ✅ Measured 2026-10-12: `npx expo config --type introspect` reports `versionCode: None`, i.e. it is deliberately absent from the repo.
- ⚠️ Check the **target API** first (§A.3) — a build that fails that gate cannot be submitted at all.

**Step 5a — ⚠️ Play Billing: one-time products need `com.android.vending.BILLING` in an uploaded AAB** *(added 2026-12-28, SCRUM-286)*

Play Console refuses to create **one-time products** until a build whose manifest declares the **`com.android.vending.BILLING`** permission has been uploaded: *"To add one-time products, you need to add the BILLING permission to your APK."* That blocked the Play Billing product setup (SCRUM-292).

- The permission comes from the Play Billing client library: **`expo-iap` 6.8.2** (config plugin `expo-iap`), listed by Expo's *Using in-app purchases* guide (https://docs.expo.dev/guides/in-app-purchases/) as working out of the box with CNG + config plugins. ⚠️ Pinned **exactly** `6.8.2` (not `^6.8.2`): the CI `Edge Functions (deno check)` job enforces Deno's 24-hour minimum-dependency-age policy, and `6.8.3` (published 2026-12-27T16:59Z) failed to resolve there with *"Could not find npm package 'expo-iap' matching '^6.8.3' … newer than the specified minimum dependency date"* — an exact pin keeps CI deterministic instead of waiting out the 24 h window (and `deno.lock` gains the matching entry). Its Android library manifest (`node_modules/expo-iap/android/src/main/AndroidManifest.xml`) declares `<uses-permission android:name="com.android.vending.BILLING"/>`, which the Android manifest merger folds into the app manifest.
- `app.json` lists `android.permissions: ["android.permission.CAMERA"]` explicitly. Library permissions are still merged — the list only adds app-level permissions, and `blockedPermissions` (the only removal list) holds only `ACCESS_FINE_LOCATION`. ⚠️ Verify in the artifact, do not assume.
- Verify in the built AAB: `java -jar bundletool.jar dump manifest --bundle <file>.aab | grep BILLING`.
- SDK 57 note: the OpenIAP Expo setup page (https://www.openiap.dev/docs/setup/expo) pins **Kotlin 2.1.20** for Expo SDK 57, which is the SDK 57 default toolchain — no `expo-build-properties` override is needed.
- ✅ **Measured 2026-12-28** — EAS build `02aaded4-3c7b-458a-a047-d623c2b86c95` (`production`, git `edec8df`, `versionCode 4`, `compileSdk 36`) produced the AAB (`yerDaJ7iB7E0qkseQYX-Ff2h2fliGpH5rJWFl_vtQYk.aab`, sha256 `54c521eec76a4fd0b8d386a5ada02c5ccdd03197367a3cadce663ec00af3211f`). `java -jar bundletool.jar dump manifest --bundle <aab>` (bundletool 1.17.2) prints `<uses-permission android:name="com.android.vending.BILLING"/>`, and `ACCESS_FINE_LOCATION` count is **0** (still blocked). Upload to Internal testing is a **user hand-off** (no Play service-account credential in the repo environment).
- **The native dependency surface — what Gradle pulls that no lockfile covers** *(added 2026-12-28, `SCRUM-286` P3 finding from the security-engineer gate on PR #148, card `t_c7035433`)*. The npm tarball is covered: `expo-iap@6.8.2` has integrity `sha512-8kgJ4FrgO7OdCfk745aAUE+wLpnd/TMaT2cv4WQ/PwNyXRhthLrRcOFx284Ddl+3CLkTBFiQjfVOq4/O9RP80Q==`, matching `package-lock.json` and `deno.lock`. **But `expo-iap/android/build.gradle` also reads `node_modules/expo-iap/openiap-versions.json` (`"google": "4.5.1"`) and adds a Maven coordinate at Gradle time:** `io.github.hyochan.openiap:openiap-google:4.5.1` (packaging `aar`) on the `api` configuration, through `openIapAddStoreDependencies('api', googleVersionString, ':openiap-google')`. `app.json` pins no store, so a release build resolves the default `play` store and pulls `openiap-google` (not `openiap-google-horizon` / `-amazon`). The artifact is on Maven Central — measured 2026-12-28: `https://repo1.maven.org/maven2/io/github/hyochan/openiap/openiap-google/4.5.1/openiap-google-4.5.1.pom` → HTTP 200. **Resolved native graph** (that POM, read 2026-12-28):
  - `com.android.billingclient:billing:9.1.0` — Google Play Billing **v9.1** (Google Maven) — the library that carries the BILLING permission
  - `io.github.hyochan.openiap:openiap-core:4.5.1`
  - `com.google.android.play:integrity:1.6.0` · `com.google.android.play:core-common:2.0.4`
  - `androidx.core:core:1.18.0` · `androidx.lifecycle:lifecycle-runtime:2.10.0` · `androidx.lifecycle:lifecycle-viewmodel:2.10.0` · `androidx.compose.runtime:runtime:1.11.4` · `androidx.compose.ui:ui:1.11.4`
  - `org.jetbrains.kotlin:kotlin-stdlib:2.2.0` · `org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0` · `org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0` · `com.google.code.gson:gson:2.14.0`
- **Why this is accepted, and what stays uncovered** *(measured 2026-12-28 on `expo-iap@6.8.2`)*: every version above is a fixed literal — no ranges, no snapshots — and the config plugin adds no repository of its own (its project-Gradle edit only normalises an existing JitPack URL to the `uri(...)` form; it also strips a stale `openiap:` line from the app Gradle file). ⚠️ **Not covered:** the repo ships no `gradle/verification-metadata.xml` (`android/` is generated at build time and not in git), so Gradle checks no checksum for these aars/jars — a republished or tampered Maven artifact would be accepted. **Evaluated for `SCRUM-286`'s P3 roll-up (`t_c7035433`) and deferred:** pinning them needs a config plugin that writes verification metadata into the generated `android/` project, which touches the release build path for a gap bounded by exact fixed versions. Re-open if a second native Maven coordinate arrives, if a build-integrity ticket is raised, or when the cash rail (`SCRUM-212` / `SCRUM-292`) ships its first production build on this dependency.

**Step 6 — the testing tracks.**
- **Internal testing** — optional, ≤100 testers, available within minutes. ✅ The fastest way to get a real **Play** install into your own hands.
- **Closed testing** — email lists / Google Groups. ⚠️ **On a personal account this IS the gate: 12 testers, 14 continuous days.** Recruit **12 real Google accounts** and keep them opted in.
- Then **apply for production access** from the Dashboard and answer its questions honestly (design, test process, production readiness).

### A.3 ⚠️ Target API — a hard gate that moved on 2026-08-31, and it has already moved

**Google Play Console Help**, fetched **2026-10-12**, verbatim:

> *"**Starting August 31, 2026:** New apps and app updates must target **Android 16 (API level 36)** or higher to be submitted to Google Play … You will be able to request an extension to **November 1, 2026** if you need more time."*

⚠️ **That deadline is already in the past** — so an app submitted **today** must target **API 36**. (The extension exists but is a form, not a default.)

⚠️ **This project does not set it in the repo** — `app.json` has no `android.targetSdkVersion`, so the value comes from the Expo SDK's prebuild defaults, and ✅ **measured 2026-10-12: `npx expo config --type introspect` does *not* surface `targetSdkVersion` either.** So **check it from an artifact or from a device — do not assume**:

```bash
# from the built APK/AAB base APK  (aapt2 lives in Android SDK BUILD-TOOLS,
# not platform-tools — the same directory as apksigner; see public/.well-known/README.md)
aapt2 dump badging base.apk | grep -i targetSdkVersion

# from an INSTALLED app, on the device
adb shell dumpsys package app.josspaperar | grep -i targetSdk
```

✅ **If it is below 36** it is a **code change, not a Play setting**: `npx expo install expo-build-properties`, pin `android.targetSdkVersion: 36`, rebuild. ⚠️ Expo SDK 57 defaults to a recent API, so this may already be satisfied — **which is exactly why to check rather than to assume it.**

### A.4 ⚠️ The step that fails SILENTLY — Play App Signing's re-signing certificates

**Why it is needed:** **Play App Signing re-signs the app.** The certificate on an **installed Play build is Google's**, not the EAS one. Android matches the *installed* certificate against `assetlinks.json`, so the file must carry **all of them** — the EAS signer, the local test signer, **and** Play's three certificates.

**Today's state (measured 2026-12-27, SCRUM-110 · PR #117):** `public/.well-known/assetlinks.json` carries **five** registered fingerprints — `93:0E:A6:35:…:1E:CD:F4` (the EAS **production upload** cert, credential `yaUJGKPovo`, derived with `openssl x509 -fingerprint` from `~/.josspaperar-secrets/eas-upload-key.pem`), `ED:5B:79:AC:…:E9:D7:5B` (the **local test-signing** cert of the sideloaded Tier-F handset build, SCRUM-238, derived with `apksigner verify --print-certs` from the installed base.apk), and Play's three — `29:72:17:E6:…:B8:80:6B:A3` (deployment / app signing key), `AC:3D:1F:B5:…:7C:90:C7:A6` (hybrid classical) and `6E:91:8D:35:…:57:08:09:54` (hybrid PQC), exported from Play Console → App integrity as DER and derived with `openssl x509 -inform DER -fingerprint -sha256`. The old October `preview` key `4B:D8:B2:…:AB:FF:A2` was **retired 2026-12-26** and must never return — `check:links` enforces a **fingerprint registry** (`RETIRED_` / `KNOWN_` / `REQUIRED_` lists in `src/lib/app-links.ts`): re-adding a retired key, a one-nibble mutation of a real cert, an unauthorised key, a missing required signer, or a second statement object smuggling one in all fail the gate (SCRUM-269, fault-tested red). ⚠️ `keytool -printcert -jarfile` cannot read these APKs at all — they are **v2/v3-signed** with no `META-INF/*.RSA`, so `keytool` prints nothing and looks like a different problem. Use `apksigner` from the Android SDK's **build-tools**.

**The steps (1–4 DONE 2026-12-27; step 5 waits on a Play-distributed build):**

1. Play Console → **Test and release → Setup → App integrity → certificates export** → the three DER certificates (deployment + hybrid classical + hybrid PQC).
   ⚠️ **These are Play's re-signing certificates, NOT the *upload key* one** (`93:0E:…` **is** the upload key — it is already in the file; adding only it leaves Play-signed installs failing verification silently).
2. Derive each with `openssl x509 -inform DER -fingerprint -sha256`, and add all three to the `sha256_cert_fingerprints` array **and** to the registry in `src/lib/app-links.ts` (`PLAY_APP_SIGNING_FINGERPRINTS` → `KNOWN_` + `REQUIRED_`) in the **same commit** — the SCRUM-269 registry then *requires* them in the served file. ✅ **Keep the other two** — a Play install, an EAS dev/preview install and the sideloaded handset are *different* installs, and all must verify.
3. Deploy the site (the Worker is built from this repo).
4. `npm run check:links` → green (the gate checks the registry and cross-file agreement; it cannot fetch Play's certificates for you, and does not pretend to).
5. ⚠️ **Verify on the Play-signed install — not the EAS one** (⚠️ still pending: no Play-distributed build exists yet):
   ```bash
   adb shell pm get-app-links app.josspaperar     # expect: verified
   ```
   Then **tap a real link** (from SMS/Notes/another app). ⚠️ `adb shell am start -a android.intent.action.VIEW -d "https://josspaperar.app/join/…"` **does NOT prove it** — that **bypasses** the association check and looks like success either way. Both traps are already written down in `public/.well-known/README.md`.

### A.5 ✅ The store fallback is ALREADY BUILT — only the listing is missing

`public/_redirects` already carries:

```
/join/*  https://play.google.com/store/apps/details?id=app.josspaperar  302
```

…with its own note: *"⚠️ Not yet published to Play — this 404s on Google's side until it is."* ✅ **So `SCRUM-110`'s first closing condition is a `curl`** — after the listing is live, re-run it and confirm it reaches the store page instead of a 404.

✅ The design reasoning is worth keeping, because it explains why a plain 302 is correct rather than lazy: **the OS intercepts a verified App Link *before any HTTP request leaves the device*.** So reaching `_redirects` **already means** the app did not take the link (not installed, or not yet verified) — which is precisely when the store is the right answer.

### A.6 ⚠️ What a listing does NOT solve — please do not promise this

⚠️ **A store install does not carry the invite code.** `public/_redirects` says it plainly: deferred deep-linking needs the code passed as a Play **`referrer`** and read back in-app via the **Play Install Referrer API** — *"a native capability this app does not have yet."* So a brand-new user who taps a QR **installs the app and then must re-enter the code** (or be sent a new one).

✅ That is a **designed, recorded gap — not a defect**, and it is **not** part of `SCRUM-110`. ⚠️ It deserves its own ticket; **say the word and I will open one.**

⚠️ **Adjacent, and the same shared surface:** the **domain renewal** — `josspaperar.app` renews **2027-10-10** ([[19-build-plan-services-api-environments]] §6.2 #6): *"if it lapses, every shared QR dies silently."* Not a Play issue; listed here because it is the other half of "the link works".

### A.7 ✅ The Play checklist — with the verification for each

| ☐ | Item | Owner | How to know it is done |
|---|---|---|---|
| ☐ | Account type decided (**§A.1**) | **PM** | the choice is made *before* paying |
| ☐ | Account created + identity verified | **PM** | Console shows the account as verified |
| ☐ | **Device verification** completed | **PM** | Google's device-verification step clears — ⚠️ needs a real Android device |
| ☐ | App created, package **`app.josspaperar`** | **PM** | the package matches `app.json` exactly |
| ✅ | **Privacy policy live at a public URL** | **code** | `curl -I https://josspaperar.app/privacy` → **200**, no login — ✅ **verified 2026-10-16** |
| ☐ | Data Safety + content rating + ads declared | **PM** | answered from doc 13 / ADR-007, not memory |
| ☐ | Test instructions + a live invite code in *App access* | **PM** | a reviewer could complete a join |
| ☐ | **Target API ≥ 36** (**§A.3**) | **code** | `aapt2 dump badging … \| grep targetSdkVersion` |
| ☐ | AAB uploaded (`production` profile) | **code** | the Console accepts it as a new release |
| ☐ | Closed test: **12 testers × 14 continuous days** | **PM** | the Dashboard's testing requirement shows **met** |
| ☐ | Production access granted | **PM** | Production is no longer disabled |
| ☐ | ⚠️ **Play App Signing fingerprint added + App Link re-verified** (**§A.4**) | **code** | `adb shell pm get-app-links app.josspaperar` → **`verified`**, plus a **real tap** |
| ☐ | The `curl` reaches the store, not a 404 (**§A.5**) | **PM** | the 302 resolves to the live listing |

---

## B · The phone — `SCRUM-109` → the device-gated set

### B.0 ⚠️ Two things to be clear about before touching the phone

1. **The phone must exist.** ⚠️ `SCRUM-52` is `Done`, but that ticket was the **purchase**; the **undelivered handset** is tracked in **`SCRUM-109`** — 1 × **POCO C81 Pro** — measured 2026-10-18: **Android 16 / SDK 36** · **≈3.6 GiB RAM (3,822,588 kB)** · 720×1600 @ 320 dpi · 64 GB + microSD · 6,000 mAh (see §B.3.1). **Nothing has run on it yet**, which is why `SCRUM-88` · `106` · `92` (AC 6) · `51` · `108` are "blocked in practice" while reading as done on paper.
2. ⚠️ **The emulator is not a substitute.** `SCRUM-64` says so itself: the floor AVD is *"a **development** target, **not** an acceptance target."* Everything below needs **glass**.

### B.1 What to set up on the phone — about 20 minutes

**On the handset:**
- Complete the out-of-box setup and put it on **the same Wi-Fi as your computer** (§B.3 has the fallback if that network isolates clients).
- **Settings → About phone → tap *Build number* 7×** → Developer options unlock.
- **Developer options → USB debugging = ON.**
- ⚠️ **HyperOS / MIUI carries an extra gate:** installing over USB usually needs **Developer options → *Install via USB* = ON**, and on some builds that switch demands a **Xiaomi account** and/or a **SIM**. ⚠️ **If it refuses to stay on, that is why** — and the dev build can be installed from a **download link opened on the phone itself** instead (§B.2), which sidesteps the USB-install path entirely. *(Xiaomi reshuffles these between releases — check it live rather than trusting a blog post.)*
- **Keep the screen awake** for long sweeps (Developer options → *Stay awake*, or `adb shell svc power stayon true` while plugged in).
- ⚠️ **Write down the Android version it actually reports** — *"Android 15 / HyperOS 3"* is a **Tier-F claim** in the ticket and worth confirming on the real unit.

**On the computer:**
```bash
adb devices          # the phone must appear as "device" — not "unauthorized"
```
⚠️ `unauthorized` means the RSA prompt **on the phone's screen** was not accepted. Accept it and tick *always allow*. (If `adb` is missing, it lives in the Android SDK's **platform-tools**.)

### B.2 The dev build — ⚠️ one package has to be added first

⚠️ **`eas.json`'s `development` profile sets `developmentClient: true`, but `expo-dev-client` is NOT in `package.json`.** Measured 2026-10-12. That profile will refuse to build until the package is added:

```bash
npx expo install expo-dev-client        # ✅ resolves the SDK-compatible version — never `npm install` for an Expo package
npx eas-cli@latest whoami               # confirm EAS is logged in first
npx eas-cli@latest build --profile development --platform android
```

- ⚠️ **Why a dev build rather than Expo Go:** the app depends on native modules (`expo-camera`, `expo-sqlite`, `expo-secure-store`, `expo-localization`), and **a project needs a development build as soon as it has native code**. It also lets you reload JS without rebuilding.
- **Install the result:** the build page offers a **QR code / URL** — ✅ **open it on the phone** to download and install the APK directly. That route also avoids the Xiaomi USB-install gate above.
- ✅ **Rebuild only when native code changes.** A JS-only change does not need one; adding a library with native code does.
- ⚠️ **For a DEMO — where the phone must run with no laptop at all — this is not the build you want.** Skip to **§B.3.1**.

### B.3 The dev loop

```bash
cd <worktree>
cp .env.example .env        # ⚠️ only if absent — a fresh WORKTREE needs its own (handover trap 19)
chmod 600 .env              # owner-only; check:buildenv fails on a 0644 copy
npx expo start              # then scan the QR from the dev build
```

- ⚠️ **The `.env` is small and load-bearing** — measured, the app-facing env is exactly **two** variables (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`), and they are read by **Metro**, not by the phone. So **which worktree you typed `expo start` in decides which backend the phone talks to.**
- ✅ **The phone talks to the HOSTED Supabase** (`yercgevebxvtzkgctfai`, `ap-southeast-1`) over HTTPS. **It does not need the local Supabase stack** — that exists for tests and the SQL suite, and nothing in it has to be running for a device run.
- ⚠️ **If the phone cannot see the dev server** (guest/corporate Wi-Fi often isolates clients): `npx expo start --tunnel`, or USB with `adb reverse tcp:8081 tcp:8081`.
- **The dev menu:** shake the phone, or press `Ctrl+D` in the terminal.
- ✅ `npm run bundle:android` (`expo export --platform android`) is a useful pre-flight — it proves the JS bundles **before** you carry a defect to the device.

### B.3.1 ✅ The standalone demo build — the phone runs with **NO laptop** *(added 2026-10-18)*

⚠️ **§B.2 + §B.3 describe a DEV build driven by `npx expo start`.** That is the right tool for *developing* — ⚠️ **and the wrong tool for a demo**: the phone is tethered to the dev server, so the laptop must be **on**, on the **same Wi-Fi**, with **Metro running**. Close the lid and the app is a blank screen. ✅ **`preview` is the profile that removes the laptop.**

**Why `preview` and not `development`:** `eas.json`'s `preview` sets `distribution: internal` and **does NOT set `developmentClient: true`** — so the artifact is a **standalone app**: the JS bundle is compiled **into** the APK (`assets/index.android.bundle`), there is **no dev-launcher**, and it talks to the **hosted** Supabase over the internet. ✅ **Nothing of ours has to be running** — not Metro, not the local Supabase stack, not the laptop.

```bash
npx eas-cli build --profile preview --platform android             # cloud · free tier · ⚠️ queues
npx eas-cli build --profile preview --platform android --local     # ⚠️ NO queue · same keystore · runs here
adb install -r <the .apk>                                          # or open the build URL on the phone itself
```

- ⚠️ **THE TRAP THAT MADE THE FIRST `preview` APK USELESS — and the green tick does not show it.** A cloud build is a **git archive**: ⚠️ **`.env` is gitignored, so it never travels**, and `EXPO_PUBLIC_*` is inlined by **Metro at bundle time** (§B.3). With **no EAS environment variables set**, `process.env.EXPO_PUBLIC_SUPABASE_URL` inlines to `undefined`, the client falls back to `''`, and `supabase()` throws *"Supabase is not configured"* (`src/lib/supabase.ts`). ⚠️ **The build still succeeds** — measured on build `bc92bdce` (commit `f9bd675`, finished 2026-10-18): its bundle contains **0** occurrences of `yercgevebxvtzkgctfai`.
  ✅ **Both variables are now set on EAS** (`eas env:set --name … --environment development|preview|production --visibility plaintext`) and **both build routes load them** — the build log says so verbatim: *"Environment variables … loaded from the 'preview' environment on EAS: EXPO_PUBLIC_SUPABASE_ANON_KEY, EXPO_PUBLIC_SUPABASE_URL."* ⚠️ **If either is ever deleted, every cloud build silently ships an app that cannot reach the backend.**
  ⚠️ **AND THAT QUOTE NAMES `preview` — production has never been built, so its environment is unproven by construction** (`SCRUM-260`, measured 2026-11-30: `eas.json` has **no `env` block** anywhere, and `buildProfile: production` returns **zero builds** — every Android build on the project is `preview`). So "both build routes load them" was true of the route that had run and silent about the one that had not.
  ✅ **Closed structurally rather than by hope: the build now FAILS if the values are absent.** `package.json` → `eas-build-post-install` → `src/lib/checks/build-env.ts`, which EAS runs after `npm install`/`prebuild`; on a build worker it prints the resolved **host** (never the key) and exits **1** when either value is missing. ⚠️ A build that cannot work should not finish — that is the only way this trap stops depending on a human reading a green tick. `npm run check:buildenv` asserts the hook is still wired **offline**, and that the guard covers every `EXPO_PUBLIC_*` key `src/lib/supabase.ts` reads.

- ✅ **The EAS keystore is reused on both routes** — each prints *"Using remote Android credentials"* — so the signer stays the **EAS** one and §B.4's `pm get-app-links` check still applies. ⚠️ **The credential was replaced 2026-12-25**: the October builds (`bc92bdce` era) printed *"Build Credentials Mskq6Qlqzm (default)"* and signed with the empty-DN test key `4B:D8:B2:…` — that key is **RETIRED** (SCRUM-269) and its fingerprint must never re-enter `assetlinks.json` (the gate rejects it). The live default credential is **`yaUJGKPovo`**, fingerprint **`93:0E:A6:35:…:1E:CD:F4`** (`~/.josspaperar-secrets/RECOVERY.md`, derived with `openssl x509 -fingerprint` from `eas-upload-key.pem`). ⚠️ **A hand-rolled `./gradlew assembleRelease` would sign with the *debug* keystore and silently break exactly that.**
- ⚠️ **Verify the artifact; do not trust the green tick.** Two commands — the first is the one that catches the trap above:
  ```bash
  unzip -p app.apk assets/index.android.bundle | grep -c 'yercgevebxvtzkgctfai'   # expect ≥1 · ⚠️ 0 = UNCONFIGURED
  unzip -l app.apk | grep -ci devlauncher                                         # expect 0 · a standalone build has none
  ```
- ⚠️ **`--local` is not free of prerequisites** (measured 2026-10-18): it runs **natively, not in Docker** — EAS CLI's build output contains **no** docker references. It needs a **JDK 17** (the system's **JDK 25 will not do** — Temurin 17 was installed under `~/.local/jdk17`), plus **NDK `27.1.12297006`** (RN 0.86.3's `libs.versions.toml`) and **CMake 3.22.1**, because `expo-sqlite` declares `externalNativeBuild { cmake { … } }`. It also **ignores `eas.json`'s `image`/`ndk` fields** and does not cache.
- ✅ **Use it when the cloud queue is long.** The cloud route's **Free** plan is a *low-priority* queue with **15 Android builds/month**: one measured build sat **2026-10-11 → 2026-10-18** before finishing, so ⚠️ **the queue, not the code, is the thing that can cost you a demo.**
- ✅ **The handset, measured 2026-10-18** (`adb`, while producing this build): a **POCO `25128PC17G`** on **Android 16 (SDK 36)**, `arm64-v8a`, **3,822,588 kB RAM (≈3.6 GiB)**, **720×1600 @ 320 dpi**. ⚠️ **That is Android 16 — not the "Android 15 / HyperOS 3" §B.0 still records**, and the floor is met either way. ⚠️ §B.1 asks for the version the unit *actually reports*, so **§B.0 is stale**; correcting it needs a human who can confirm this is the Tier-F handset.

### B.4 What to grant and check on the device

- ⚠️ **Camera permission.** The scanner (join) and the fire effect both need it. ✅ Grant it on the first prompt; if it was ever denied, re-enable it in Settings. ⚠️ **A denied camera permission looks exactly like a broken scanner** — check it *first* when the scanner "does not work".
- **The App Link, on this very install:**
  ```bash
  adb shell pm get-app-links app.josspaperar      # expect: verified
  ```
  ✅ **A dev/preview build CAN verify** — its signer is the **EAS** fingerprint that is *already* in `assetlinks.json` (`93:0E:A6:35:…:1E:CD:F4`, credential `yaUJGKPovo`; the retired `4B:D8:B2:…` October key is gone — SCRUM-269). The sideloaded Tier-F handset build verifies against the local test fingerprint `ED:5B:79:AC:…` (SCRUM-238). ⚠️ A **Play-signed** install is re-signed with **Google's** key and verifies against Play's **three fingerprints** (§A.4) — all in `assetlinks.json` since 2026-12-27 (#117); what is still pending is a **Play-distributed build** to verify on glass. This is how `SCRUM-88`'s cold-start clause and `SCRUM-108` get tested.
- ⚠️ **Battery optimisation:** HyperOS kills backgrounded apps aggressively. If long sweeps keep dying mid-run, set the app to **no restrictions**.
- ✅ **No extra permissions.** The app ships no notification SDK and no ad SDK; `@sentry/react-native` (opt-in crash/ANR telemetry, SCRUM-298) declares no additional runtime permission — it rides on `INTERNET` and sends nothing unless analytics consent is granted.

### B.5 ⚠️ What the run must actually produce — the *why* of all of the above

This is the list the device tickets are waiting on. Each row names the ticket it closes.

| # | What to do | How, honestly | Ticket |
|---|---|---|---|
| 1 | **Cold-start a real invite link → join preview** | ⚠️ **Tap a real link** for the *routing* question. `adb shell am start -W -a android.intent.action.VIEW -d "https://josspaperar.app/join/<CODE>"` is useful for the **timing** but ⚠️ **bypasses the association check** — it answers the speed question, never the routing one | `SCRUM-88` AC 1 · `SCRUM-108` |
| 2 | **Scan a QR while offline** | Aeroplane mode ON → scan a code shown on another screen → the decode must still work (the *join* may queue) | `SCRUM-88` AC 3 |
| 3 | ⚠️ **No invite code in logs** | `adb logcat -c` (clear), do a full join, then `adb logcat \| grep -i "<the code>"` → **must be empty** | `SCRUM-88` AC 4 |
| 4 | **The full walk:** tutorial → fork → create → join → manage → book | ✅ Then a **second** ritual as a real clan member. ✅ For the two-party join a **second identity** is needed — the **emulator** is a perfectly good second party (the app supports **anonymous** sign-ins), so a second handset is not required | `SCRUM-88` · `SCRUM-106` |
| 5 | **The six confirm dialogs** | Exercise each one explicitly | `SCRUM-106` |
| 6 | **The clan pill** | | `SCRUM-92` AC 6 |
| 7 | **The fire effect over a live camera** | On the real sensor, in real light — not a virtual camera | `SCRUM-51` |
| 8 | ⚠️ **The two timings** | **Cold start:** `adb shell am force-stop app.josspaperar` **first**, then `am start -W` — ⚠️ a warm start is not a cold start. **Camera-ready:** record the screen and read the time off the video; ⚠️ timing by eye is not a measurement | `SCRUM-109` (AC 4) |
| 9 | ✅ **Capture evidence** | `adb exec-out screencap -p > shot.png` · `adb shell screenrecord /sdcard/run.mp4`. ⚠️ **A device claim without evidence is only a claim** | all of them |

⚠️ **The server half of row 3** (whether the code reaches analytics/logs on the *server*) is checkable too, via the Supabase log stream — **ask and I will pull it.**

### B.6 ⚠️ Honest limits of this run

- ⚠️ **4 GB is the *top edge* of Tier F.** So this handset **cannot prove the strict 3 GB Go-class case** — already recorded against `SCRUM-52`, and it does not go away by running the phone.
- ⚠️ **Expect defects the gates structurally cannot see.** S32's first device run found **three**, all in a write path that had never executed. The paths that have never run are exactly the ones under test here — **the clan screens and the tutorial**.
- ✅ **The emulator is still the right tool for development** (§B.1 · `SCRUM-64`) — just not for acceptance.

---

### B.7 Hosted Auth settings — the record and the `config.toml` diff (SCRUM-275, 2026-12-27)

Recorded because the review (finding 9) found the hosted auth settings asserted nowhere, and
settings that drift between environments are invisible until something breaks in production.
Re-check with (read-only — `diff` does not write):

```bash
npx supabase config diff                 # needs supabase/.temp (linked project state)
npx supabase config diff --output-format json
```

`supabase config pull` was run against a **scratch copy** of the repo's `supabase/` (it rewrites
`config.toml`); the checked-in `config.toml` was not modified. `config pull` compares two fields
`config diff` does not (`auth.rate_limit.email_sent`, `storage.analytics.max_namespaces`), so it
reports two more rows than `config diff` on the same hosted state.

**The settings that MATCH the checked-in `config.toml` (not listed as a difference):**

| setting | value (both) |
|---|---|
| `enable_signup` | `true` |
| `enable_anonymous_sign_ins` | `true` (public `/auth/v1/settings`: `anonymous_users: true`, `disable_signup: false`, `mailer_autoconfirm: false`) |
| `minimum_password_length` | `6` |
| `enable_confirmations` | `true` |
| `double_confirm_changes` | `false` |
| `jwt_expiry` | `3600` (1 h) |
| `enable_refresh_token_rotation` | `true` |
| `auth.rate_limit.anonymous_users` | `30` / hour / IP |
| all external OAuth providers | disabled |

**The settings that DIFFER (hosted vs `config.toml`), from the 2026-12-28 00:03 capture —
`config diff` 16 (`update 8 · remote_only 7 · local_only 1`) · `config pull` 18 (`update 10`):**

| path | config.toml | hosted | reading |
|---|---|---|---|
| `auth.site_url` | `http://127.0.0.1:3000` | `https://josspaperar.app` | expected |
| `auth.additional_redirect_urls` | `["https://127.0.0.1:3000"]` | `["https://josspaperar.app/**","josspaperar://**"]` | expected |
| `auth.email.max_frequency` | `1s` | `1m0s` | expected (hosted anti-abuse) |
| `auth.rate_limit.email_sent` | `2` | `30` | expected — `config pull` only |
| `auth.mfa.totp.enroll_enabled` | `false` | **`true`** at capture · now matches `false` | ⚠️ **unintended drift — CLOSED 2026-12-28 (`SCRUM-281`, option A: TOTP off on hosted)** — re-run 00:20: row gone, hosted now `false` |
| `auth.mfa.totp.verify_enabled` | `false` | **`true`** at capture · now matches `false` | ⚠️ **unintended drift — CLOSED 2026-12-28 (`SCRUM-281`, option A: TOTP off on hosted)** — re-run 00:20: row gone, hosted now `false` |
| `auth.password_requirements` | `""` | unset | benign (Supabase default) |
| `auth.email.smtp.*` | absent | `smtp-relay.gmail.com:587` · `superadmin@josspaperar.app` · `JossPaperAR` | expected — doc 24 |
| `db.pooler.default_pool_size` / `max_client_conn` | `20` / `100` | `15` / `200` | hosted defaults |
| `storage.analytics.enabled` (+`max_namespaces`) / `storage.image_transformation.enabled` | `false` (5) / absent | `true` (10) / `true` | hosted defaults (unused) — `max_namespaces` is `config pull` only |

⚠️ `auth.sms.enable_confirmations` is **not** a comparison field in either command (`config pull`
reports `auth.sms.twilio.auth_token` masked and `account_sid` / `message_service_sid` unmanaged, and
emits no row for `enable_confirmations`) — the earlier draft's row for it is removed.

**Re-run 2026-12-28 00:20 (same commands, after the hosted MFA TOTP change):** `config diff` **14**
(`update 6 · remote_only 7 · local_only 1`) · `config pull` **16** (`update 8`) — the two
`auth.mfa.totp` rows are gone, so hosted TOTP now matches `config.toml`. Evidence:
`t_cce4f00a/evidence/02-hosted-auth-diff.json` (capture) · `04-hosted-auth-config-pull.json` ·
`06-hosted-auth-diff-rerun.json`.

**PM decision 2026-12-28 (`SCRUM-281`, Mr Gwee) — Option A: TOTP MFA stays OFF on hosted.** The app
ships no MFA enrolment UI, so `config.toml`'s `false` is the intended state and the repo is not
changed to declare a capability it does not implement. Re-checked by `fullstack-engineer` at
2026-12-28 00:31: `npx supabase config diff --project-ref yercgevebxvtzkgctfai --output-format json`
listed **14** changes (`update 6 · remote_only 7 · local_only 1`), **none** under `auth.mfa.totp.*` —
drift closed.

⚠️ **Re-run the diff before store submission** — the MFA drift was real when captured and is closed
on hosted today; only a re-run proves it stays closed.

**Session length against the SecureStore cap (measured 2026-12-27):**

| session | bytes stored (`JSON.stringify(session)`) | under 2,000 B? |
|---|---|---|
| hosted anonymous (`signInAnonymously`, `yercgevebxvtzkgctfai`) | **1,135** (access token 691, user 322) | yes — stays in SecureStore |
| local anonymous (same claim set, shorter `iss`) | 1,111 | yes |
| local email-account (`admin.createUser` + `signInWithPassword`) | **1,983** (access token 806, user 1,036 incl. 517-byte identities) | yes, 17 B of headroom |
| hosted email-account | ≈ **2,007** (local 1,983 + the measured +24 B hosted JWT delta) | **no — spills to AsyncStorage** |

The probe user on hosted was erased with `delete_my_data()` (`rows_left_behind: 0`,
`verified_zero_rows: true`); the local probe user was deleted with the local admin API. The residual
is recorded in doc 12 §A.3 — **PM decision 2026-12-28 (`SCRUM-282`, Mr Gwee) — Option B**: the
AsyncStorage spill is accepted until follow-up build ticket **`SCRUM-283`** (backlog, not this
sprint) shards the bulk session value into encrypted SecureStore.

## C · The order, on one screen

```
TRACK 1 — Play (Part A)                        TRACK 2 — the phone (Part B)
─────────────────────────                      ─────────────────────────────
1. Decide personal vs org   (§A.1) ⚠️ FIRST    1. Phone arrives (SCRUM-109)
2. Create account + verify  (§A.2)             2. Dev setup on the phone (§B.1)
3. ⚠️ Check target API ≥ 36  (§A.3)            3. npx expo install expo-dev-client
4. Listing + declarations   (§A.2)             4. Build + install the dev build (§B.2)
5. Upload the AAB           (§A.2)             5. npx expo start → the run (§B.3)
6. Closed test: 12 × 14 ⚠️  (§A.2)             6. Run §B.5, capture evidence
7. Listing live → the curl  (§A.5)             7. Comment the results onto
8. ⚠️ Add Play's fingerprint +                   SCRUM-88 / 106 / 92 / 51
   re-verify the App Link   (§A.4)
```

✅ **The two tracks never block each other.** ⚠️ Only two items sit on the critical path for *both*: a **real Android device** (Play device verification *and* the device run) and the **API-36 check** (which can fail a submission outright).

## D · What this document does NOT cover

- **The entity, tax, DPO and D-U-N-S work** — [[20-business-registration-and-compliance]], and the account ticket **`SCRUM-76`**.
- **Choosing an ad SDK** — `SCRUM-107`, gated on the publisher-control read.
- **The AR mechanic itself** — `SCRUM-13`, per ADR-003's non-AR approach.
- ⚠️ **Carrying the invite code through an install** (deferred deep-linking) — §A.6: a recorded gap with **no ticket yet**.

---

## E · The kill switches — closing the cash rail or rewarded ads without an app update

**What they are.** Two `app_config` timestamp keys (`SCRUM-299`). The server half is PR #155's
migration `20261229170000_cash_rail_closed_at.sql` (PR #155's server design record); this release
ships the client read only (doc 19 §12.67):

| key | what it closes | open state |
|---|---|---|
| `cash_rail_closed_at` | the Store's **cash chip**, the cash price pills beside the points prices, the cash line in the buy-confirm body, and the confirm's **Buy for cash** action — and the server refuses any purchase bought at or after the instant (`409 cash_rail_closed`) | JSON `null` |
| `ads_closed_at` | the post-ritual **rewarded-ad entry** on the reward screen (`SCRUM-141/142`) | JSON `null` |

The app reads both through the authenticated `client_feature_flags()` RPC, which returns two
booleans derived server-side from these timestamps with DB `now()` (closed when `now()` is at or past
the instant).

**Close the cash rail (Dashboard SQL editor or any `service_role` connection):**

```sql
update public.app_config set value = to_jsonb(now()), updated_at = now()
 where key = 'cash_rail_closed_at';
```

**Close the rewarded-ad entry:**

```sql
update public.app_config set value = to_jsonb(now()), updated_at = now()
 where key = 'ads_closed_at';
```

**Reopen either one:**

```sql
update public.app_config set value = 'null'::jsonb, updated_at = now()
 where key = 'cash_rail_closed_at';     -- or 'ads_closed_at'
```

**Verify the server state:**

```sql
select key, value, updated_at from public.app_config
 where key in ('cash_rail_closed_at', 'ads_closed_at');
```

⚠️ **Write the value — do not delete the row.** JSON `null` means open; an absent or malformed value
fails closed (`rail_closed_at` resolves it to `now()`), but a deleted row is a non-durable kill: a
fresh apply / `supabase db reset` re-seeds `null` from the migration. The timestamp is the instant
of the flip, so a purchase bought before it is still verified and granted.

**When the app sees the flip.** The client reads the flags on app launch, on mount of the Store
screen / the rewarded-ad gate, and whenever the app returns to the foreground. A flip-off takes
effect on the next launch, screen mount or foreground resume — **no app update and no deploy**.
Fail-closed: an absent or unreadable row, or an RPC error, resolves to the disabled state (the
same hidden control), never to a showing control and never to an error screen.

**What the switch is, and is not.** The client read is an **advisory UI gate**, the same posture as
`credits_visible` (`20261225120000_credits_visible_and_home_summary.sql`): it hides our shipped entry
points. The authoritative boundary for the cash rail is the server gate inside `grant_play_purchase`
(PR #155): a token bought at or after `cash_rail_closed_at` is refused `cash_rail_closed` before any
write. Rewarded ads have **no
server grant path yet** — when one lands it must call `rail_closed_at('ads_closed_at')` first
(PR #155's follow-up note). Writes to `app_config` are `service_role`-only
(`authenticated` holds no INSERT/UPDATE/DELETE/TRUNCATE and `app_config` has RLS on with no
policies); `client_feature_flags()` is authenticated-only.

---

**⚠️ Provenance.** Every claim above is sourced either to a file in this repo (section named), to a Jira ticket, or to a primary web source fetched **2026-10-12** (**Google Play Console Help**: *App testing requirements for new personal developer accounts* · *Target API level requirements for Google Play apps*). ⚠️ **The items marked as measured — the missing `expo-dev-client`, the single fingerprint, the absent privacy page, the two env variables, `versionCode: None` — were run against this working tree on 2026-10-12**, not recalled. ⚠️ **One of those has since changed: the privacy page now EXISTS** — ✅ corrected in **§A.2 step 4a** on **2026-10-16**. The list records what was measured *on that date*, **not** the current state.
