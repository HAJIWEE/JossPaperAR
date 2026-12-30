# `.well-known/` — the two files that make the invite link real

These are the **website half** of the two-way association that turns
`https://josspaperar.app/join/{CODE}` into a link that opens the app instead of
the browser (doc 07 §4.6 · **SCRUM-89**). Android reads `assetlinks.json`;
iOS reads `apple-app-site-association`. Expo's guides:
`docs.expo.dev/linking/android-app-links/` · `docs.expo.dev/linking/ios-universal-links/`.

⚠️ **A universal link configured wrong fails *silently and identically* to not
being configured at all** — Android just opens the browser. So verify with a
**real tap**, or `adb shell pm get-app-links app.josspaperar` reporting `verified`.
⚠️ `adb shell am start -a android.intent.action.VIEW -d "https://…"` does **NOT**
prove it — that bypasses the association check.

---

## The three-file contract

A universal link is not one file. It is **three files that must agree**, across
two platforms and two languages:

| File | Half it owns |
|---|---|
| `app.json` | `android.intentFilters` (with `autoVerify`) · `ios.associatedDomains` |
| `.well-known/assetlinks.json` | Android's half of the two-way association |
| `.well-known/apple-app-site-association` | iOS's half |

Nothing in the type system connects them — all three are JSON, and a typo in any
one is a **silent no-op on a device** (Android simply opens the browser). That is
why `src/lib/app-links.ts` holds the expected shape and `npm run check:links`
asserts the three files actually agree.

### What `check:links` proves vs. what needs a real tap

| `check:links` proves (the CONFIG) | Needs a real tap (the LINK) |
|---|---|
| the three files exist, parse, and agree — host, path prefix, package, relation, fingerprint format, appID shape, paths coverage | that Android actually opens the app: `adb shell pm get-app-links app.josspaperar` reporting `verified` |
| the deploy config serves both files (`wrangler.jsonc` assets-only, `_redirects` store fallback, `_headers` content types) | that the live domain serves them with no redirects (`curl` below) |
| `eas.json` + `expo.extra.eas.projectId` exist, so a signed build is possible | — |

⚠️ `adb shell am start -a android.intent.action.VIEW -d "https://…"` does **NOT**
prove the link — it bypasses the association check.

## Why the sentinels are all-zeroes, and what fills them

`src/lib/app-links.ts` exports two sentinel constants — `PLACEHOLDER_SHA256_FINGERPRINT`
and `PLACEHOLDER_APPLE_TEAM_ID`. A placeholder that silently ships is the exact
failure this contract exists to prevent, so the sentinels are **all-zeroes**: they
cannot be mistaken for a real value, `check:links` recognises them, and the gate
reports an unfilled sentinel as a **RELEASE GUARD** note rather than a build
failure (failing a build for something no one can fix before a signed build exists
would make the gate red for the wrong reason).

The chain that fills the Android fingerprint:

```
eas login → eas build --profile preview → an installable APK
  → the RELEASE cert SHA-256 → fills the sentinel
    → adb shell pm get-app-links app.josspaperar can finally report verified
```

**Current state:** the Android side is **filled** — `assetlinks.json` carries five
real fingerprints (table below). The iOS `appID` still carries the all-zero Team ID
sentinel, because iOS is deferred (architecture decision records ADR-001 and ADR-003,
in `AppDesignConceptBoard/ADRs/`).

## ✅ All five Android fingerprints are REAL — including Play's three

| Value | State |
|---|---|
| `sha256_cert_fingerprints[0]` = `93:0E:A6:35:…:1E:CD:F4` | ✅ **REAL** — the EAS **production** build credential `yaUJGKPovo` (the upload key registered with Play Console, 2026-12-25). Derived from `~/.josspaperar-secrets/eas-upload-key.pem` via `openssl x509 -fingerprint -sha256`, and recorded in that directory's `RECOVERY.md`. Signs future EAS **production** builds — and, after Play re-signing, is the **upload** key, NOT the certificate a Play install carries (see below). |
| `sha256_cert_fingerprints[1]` = `ED:5B:79:AC:…:E9:D7:5B` | ✅ **REAL** — the **local test-signing** certificate (`CN=JossPaperAR Test Signing (device install only)`) of the sideloaded build installed on the Tier-F handset (`HN…5386`, versionCode 2, 2026-12-25). Derived from the installed APK with `apksigner verify --print-certs`. Keeps that dev install verifying so the App-Link tap test can run on glass. ⚠️ Its keystore is **not** on this machine — a build signed with it cannot be rebuilt; future device builds should use an EAS credential (covered by `[0]`) or a new local key (then add it here). |
| `sha256_cert_fingerprints[2]` = `29:72:17:E6:…:B8:80:6B:A3` | ✅ **REAL** — Play App Signing **deployment certificate** (app signing key) — the Play app-signing certificate. From Play Console → Test and release → Setup → App integrity → certificates export (`deployment_cert.der`, 2026-12-27): `openssl x509 -inform DER -fingerprint -sha256` → `29:72:17:E6:45:CA:D9:08:45:5C:89:E7:54:C4:9E:FC:36:73:2E:F6:28:1C:36:EF:46:D4:21:56:B8:80:6B:A3`, subject `C=US,ST=California,L=Mountain View,O=Google Inc.,OU=Android,CN=Android`, valid 2026-12-25 → 2056. ⚠️ **NOT** the upload key (`93:0E:…` is the upload key; picking it here fails silently — see the runbook `AppDesignConceptBoard/23-play-store-and-device-runbook.md` §A.4). |
| `sha256_cert_fingerprints[3]` = `AC:3D:1F:B5:…:7C:90:C7:A6` | ✅ **REAL** — Play **hybrid classical** certificate (`hybrid_classical_cert.der`), same export & derivation: `AC:3D:1F:B5:3D:0C:1D:FF:1A:EC:26:0C:90:96:7A:61:A5:0B:DC:2B:91:82:73:45:7A:B9:76:B5:7C:90:C7:A6`. |
| `sha256_cert_fingerprints[4]` = `6E:91:8D:35:…:57:08:09:54` | ✅ **REAL** — Play **hybrid PQC** certificate (`hybrid_pqc_cert.der`), same export & derivation: `6E:91:8D:35:30:6D:4E:39:90:3A:BC:FE:D5:71:D3:14:7B:65:0F:11:F0:37:D4:BE:08:5F:FE:DD:57:08:09:54`. |
| `appID` in `apple-app-site-association` | ⚠️ **still the all-zero sentinel** — needs the **Apple Developer Team ID**, and iOS is deferred (`ADR-001`/`ADR-003`) |

**How each fingerprint was derived — from the actual signed artifact, not a dashboard readout.**

The old entry (`4B:D8:B2:…:AB:FF:A2`, the October `preview` build's empty-DN test key, EAS build `bc92bdce`) was **removed 2026-12-26** — superseded by the five above — and now sits on `check:links`' **RETIRED deny-list** (`RETIRED_SHA256_FINGERPRINTS` in `src/lib/app-links.ts`, SCRUM-269): re-adding it fails the gate. The derivation method still applies:

```
apksigner verify --print-certs <the.apk>        # Android SDK build-tools — NOT platform-tools
# → V3.0 Signer: certificate SHA-256 digest: ed5b79ac… → colon-separated uppercase
```

⚠️ **`keytool -printcert -jarfile` CANNOT read these APKs.** They are **v2/v3-signed with no `META-INF/*.RSA`**, so `keytool` prints nothing — a silent-looking failure. Use **`apksigner`**, which lives in the Android SDK's **`build-tools`** (`/opt/android-sdk/build-tools/*/`), *not* `platform-tools`.

⚠️ **Play App Signing re-signs the app.** The certificate on an installed **Play** build is **Google's**, so the file must carry the EAS signer, the local dev signer, and Play's certificates — deployment + hybrid classical + hybrid PQC (all three added 2026-12-27).

`npm run check:links` **checks the structure, the cross-file agreement, and — since SCRUM-269 — the fingerprint registry** (`RETIRED_` / `KNOWN_` / `REQUIRED_` lists in `src/lib/app-links.ts`): a re-added retired key, a one-nibble mutation of a real cert, an unauthorised key, or a missing required signer all fail the gate (fault-tested red). It also prints a **RELEASE GUARD** while a sentinel is still in place. It cannot fill them for you, and it does not pretend to.

## Serving rules (both files)

Re-derived from Apple's own documentation (`developer.apple.com`, *"Supporting
associated domains"*) and Cloudflare's, not recalled:

* The file is named `apple-app-site-association` **without an extension**, and
  both live at `https://josspaperar.app/.well-known/<file>`.
* ⚠️ Apple, verbatim: *"You must host the file using `https://` with a valid
  certificate and with **no redirects**."* → **`public/_redirects` must never
  touch `/.well-known/`.** `npm run check:links` asserts this.
* Both files are served as **`application/json`** — pinned in `public/_headers`,
  because the AASA file has *no extension* for a host to infer a type from.
* Apple's CDN fetches the file **within 24 hours**, and devices re-check roughly
  **once per week** after install — so a change is not instant on existing devices.
* ⚠️ After changing either file, **rebuild the native app**.
* Long-standing guidance for this file: serve it **uncompressed** and keep it
  **≤ 128 KB**. Neither appears on Apple's current page; both are cheap to honour.


## The store fallback (the ticket's other half)

The link must land somewhere useful when the app is **not** installed:

* **iOS** — add to the site's `<head>`:
  `<meta name="apple-itunes-app" content="app-id=<ITUNES_ID>" />`
  (Apple's Smart Banner; it prompts the install and only shows when the app is absent.)
* **Android** — ✅ **implemented**: `public/_redirects` sends `/join/*` to the
  Play listing for `app.josspaperar` (302), and `check:links` asserts the target
  package is the **same one `app.json` declares**.
  ⚠️ A plain redirect *is* the correct fallback, not a shortcut: the OS intercepts
  an App Link **before** any HTTP request leaves the device, so reaching this rule
  already proves the app did not take the link.
  ⚠️ Deferred deep-linking (carrying `{CODE}` through the install) needs the Play
  Install Referrer read in-app — a native capability this app does not have yet.
  Deliberately **not faked**.

## The two prerequisites

1. **The domain exists and serves these files** — ✅ **DONE, proven live 2026-10-11.**
   `josspaperar.app` (registered 2026-10-10 via Cloudflare Registrar, renews
   **2027-10-10**) serves both files with a valid certificate and **no redirects**.
   Measured, not assumed:

   | Check | Result |
   |---|---|
   | `/.well-known/assetlinks.json` | **200** · `application/json` · `redirects=0` |
   | `/.well-known/apple-app-site-association` | **200** · `application/json` · `redirects=0` |
   | `/join/{CODE}` | **302** → the Play listing for `app.josspaperar` |
   | TLS | valid (`ssl_verify_result=0`) |

   ⚠️ **`redirects=0` is the load-bearing number** — Apple requires the file be
   hosted *"with no redirects"*, and a single `301` here breaks iOS silently.
   ⚠️ The root `/` returns **404 with an empty body**. That is **correct, not a
   fault**: this host exists to serve these two files and the store fallback, not
   a website. (`curl https://josspaperar.app/` legitimately prints nothing.)
2. **A signed build exists, so the Android fingerprint is knowable** — ✅ **DONE** (the five Android fingerprints in the table above). **One prerequisite remains:** the **Apple Developer Team ID** for the iOS `appID` (`apple-app-site-association` still carries the all-zero sentinel; iOS is deferred).

## Deploying it — the hosting config

⚠️ The deploy config lives **in this repo** and is asserted by `check:links`,
because a missing deploy config fails **exactly as silently** as a wrong one:

| File | What it does |
|---|---|
| `wrangler.jsonc` | tells `npx wrangler deploy` to publish `public/` as an **assets-only** Worker |
| `public/_redirects` | the **store fallback** — `/join/*` → the Play listing (302) |
| `public/_headers` | serves both association files as `application/json` |

The flow currently offered for this repo is **Workers Builds**
(`Worker → Settings → Build`). Its four fields:

| Field | Value |
|---|---|
| **Build command** | *(leave empty)* — no build step; the files are already static |
| **Deploy command** | `npx wrangler deploy` *(the default — keep it)* |
| **Preview command** | *(keep the default)* |
| **Path** | `/` — the repo root, where `wrangler.jsonc` lives |

⚠️ **`Path` must be the repo root, and the `name` in `wrangler.jsonc` must match
the project you created in the dashboard.** If they differ you get a **second,
empty Worker** and every `.well-known` URL 404s.

Then **Custom domains → Set up a domain → `josspaperar.app`**. Keep the project on
the **same Cloudflare account** as the zone — Cloudflare requires the apex domain
to be a zone on that account, and it writes the DNS record for you.

**Verify with a real call** — the only thing that settles it:

```bash
curl -sI https://josspaperar.app/.well-known/assetlinks.json             # 200 + application/json
curl -s  https://josspaperar.app/.well-known/apple-app-site-association
```

The two curl checks above (the assetlinks.json headers and the apple-app-site-association
body) are the only thing that settles the live state; `app.json` is correct and complete,
and the in-app path (QR · scanner · custom scheme `josspaperar://join?code=…`) already
works.

**Next:** run both curl checks above. If they pass, the Android side is complete; the
iOS side waits on the Apple Developer Team ID. See `SCRUM-89`.
