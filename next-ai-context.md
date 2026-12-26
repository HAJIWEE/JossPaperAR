# 🤖 Context for the Next Session — Joss Paper AR

> **Re-contextualised 2026-11-29.** This file is the *live hand-off*: the mission, where the product
> actually stands today, what needs a human, and the decisions that are locked.
>
> **Read order:** §1 mission → §2 where we are → §4 what needs you. Everything after is reference.
>
> ⚠️ **The previous 513 KB of this file is intact** — every session log S2→S84, every superseded
> queue and every dated change log — at **[[archived_2026-11-29/next-ai-context-2026-11-29|archived_2026-11-29/next-ai-context-2026-11-29]]**.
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
capture → crop → Path C stylise → throw → award → ledger → league. **PR #99 is MERGED**
(`8f4dbf7`, 2026-11-30): the 2026-11-29 review's server half plus `SCRUM-251`'s consent UI — four
commits, all five checks green before the merge.

| layer | state |
|---|---|
| **App** | Expo **SDK 57** · Expo Router · React Native 0.86.3 · TypeScript 6.0.3 · Android first (iOS deferred) |
| **Backend** | Supabase, hosted **ap-southeast-1 (Singapore)** · **53** migration files · **27 tables, every one with RLS** |
| **AI** | **Path C locked (ADR-002)**: moondream2 identify → nano-banana-2 generate → birefnet cut-out, **≈US$0.091/picture** |
| **Gates** | **1004** client-library checks · **26** SQL tests · `npm run check` **0** · `tsc` **0** · `check:doctor` **0** · `check:site:live` **23/23** against the deployed edge · `check:buildenv` **6** |
| **CI** | 5 checks, all green on `95fd0fe`: design-system · app-checks · edge-functions · **sql-suite** · workers |
| **Proven on glass** | EAS build `8de806f2` on `HN615L005386` — store, decorations, league, back-out; cold start 1971 ms · **2026-11-30: the consent notice, grant and withdrawal** |

### What is built

- **The ritual**: camera, crop/lasso, offline queue, idempotent awards, append-only ledger, four aim bands grading true.
- **Identity**: anonymous first; an **email is required to create or join a clan** (ADR-004 Amd 1).
- **Clans**: required (no non-clan altar), head / co-head / elder / member, 10-tablet cap, invite codes (31⁸, rate-limited).
- **League**: cohorts by tier, weekly roll on `pg_cron`, board scoped to **the caller's own cohort**.
- **Economy**: 400 base × band (2.0 / 1.5 / 1.0) × ground decay (0.75) + 50 streak, **capped 1,650/burn**; 10 photo + 20 store burns/day; the daily AI stop-rule **queues, never fails**.
- **Store**: offerings **and** decorations, both priced from the catalogue server-side.
- **Credits chip (backend half, 2026-12-25 · kanban `t_6095c40f`)**: `home_summary()` now returns
  `photo_credits` — **NULL until the first credit ledger row lands, never 0** — so the boot chip's
  "omitted/NULL ⇒ render NOTHING" contract (frontend: four states `hidden`/`normal`/`low`/`empty`)
  makes the SCRUM-150 "Store Points 0" failure class structurally impossible for credits. The gate is
  `credits_visible()`: a fail-closed definer read of `app_config.credits_visible` (seeded `true`; a
  **global kill switch** — flip it in the Dashboard to hide the chip everywhere, no deploy). No RLS
  changes; the chip number and its visibility both arrive in the one boot call. Migration
  `20261225120000`, pinned by `supabase/tests/credits_boot_chip.sql`, applied + live-proven on hosted.
- **Retention**: five nightly purges run (photo 7 d · cells 90 d · devices 90 d · flags 12 m · counters 24 h), and a **sixth job erases the bytes** at 03:50 UTC — the photo's *content* is deleted, not just its row (`SCRUM-267`).
- **Consent**: the first-run notice **asks** (doc 13 §5's N1–N4, EN + 中文) and records the answers
  through `record_consent()` — `first_run` and `ritual_data` on the acknowledge tap, `analytics`
  as an explicit opt-in — and **Settings can withdraw analytics**, which appends its own row
  (`SCRUM-251`, UI half landed and proven on glass 2026-11-30).

### What is NOT built — say so plainly

| gap | ticket |
|---|---|
| **Cash rail** (Google Play Billing) — the store names a cash price and cannot take it | `SCRUM-212` |
| **Ads** — ADR-008 is policy only; no SDK, by design (§1.3) | deferred |
| iOS | deferred (ADR-001) |

⚠️ **The honest line on the privacy policy:** it promises 7-day photo deletion, and as of
**2026-11-29 that is true in production**. The nightly `purge-storage` drain erases the object and
deletes its queue row **only after the bucket listing confirms it is gone** — proved on hosted with a
real uploaded object, which then vanished from `storage.objects`. Before that run it was an intention;
do not describe the *deletion audit trail* as done, because there is none (the queue row is deleted,
which is the correct trade — see `SCRUM-267`'s note on erasure proof).

---

## 3 · The 2026-11-29 review, and Sprint 4

A full code · document · **penetration** · compliance review ran on 2026-11-29. **23 findings.**
Full record: **[[review-2026-11-29]]** (coverage log · verified-clean tables · the 23-row register).

| outcome | count | notable |
|---|---|---|
| **closed + proven** | 18 | `245` error leakage · `248` RLS gate · `251` consent, **both halves** · `252` privacy accuracy · `256` traditional ZH · `259` security headers **live at the edge** · `262`–`265` four access-control holes · `246` docs · `249` audit gate · `250` retention · `267` storage drain · `258` deno check · `266` SQL suite in CI |
| **withdrawn** | 1 | `255` — I measured it wrong; no defect existed |
| **open in Sprint 4** | 12 | see below |

**`251` closed 2026-11-30.** The service landed on 2026-11-29 (INSERT revoked, `record_consent()` the
only writer); the **UI half** landed the next day — onboarding asks doc 13 §5's notice and calls
`recordConsent()` for every kind it asks about, and Settings can **withdraw** analytics as its own
append-only row. `check:lib` §34 gained a **presence** check (a real caller exists), because the old
absence check passed for a day on a feature that did not exist. **Proven on glass the same day**
(`HN615L005386`, Expo Go over Metro 8084): the notice renders EN + 中文, granting made Settings read
**On** from the server, and withdrawing then re-entering Settings read **Off** — a fresh
`readConsent()`, not a local flag.

**`259` closed 2026-11-30 — the headers are LIVE, and that is now a gate rather than a memory.**
`public/_headers` landed with the review's config half; the half that was missing is the only one that can be
*falsely* believed, because `_headers` is a Cloudflare convention the repo cannot enforce and the build log
never mentions. Measured on the edge the same day — `curl -sSI https://josspaperar.app/` and on the policy:

```
HTTP/2 200                      HTTP/2 307  → /privacy → HTTP/2 200
x-content-type-options: nosniff   x-content-type-options: nosniff
x-frame-options: DENY             x-frame-options: DENY
referrer-policy: no-referrer      referrer-policy: no-referrer
```

⚠️ **The proof that the host READS the file** is not the headers — it is
`/.well-known/apple-app-site-association` answering **`application/json`**: that filename has no extension, so
nothing but `_headers` can assign the type. `server: cloudflare`, `cf-cache-status: HIT` and `MISS` both carried
the three headers, so they are not a cache artefact. **`check:site:live`** (`npm run check:site:live`, 23 checks)
now asserts all of it — and ⚠️ **deliberately NOT in `npm run check`**: it needs the network, and it asserts the
*deployed* edge, so it is correctly red on any PR that edits `_headers` until that PR ships.
Note `/privacy.html` **307s to `/privacy`** (Workers' `html_handling` default) — harmless, one hop, headers on
both, and the live check follows and reports the chain rather than hiding it.

**`260` verified 2026-11-30 — nothing *could* prove it yet, so the build now fails closed.** `eas.json` has **no
`env` block at all**, `.easignore` excludes `.env`, so a cloud build has no source for the two
`EXPO_PUBLIC_SUPABASE_*` values except EAS's own environment — and the runbook's proof quotes the **`preview`**
environment, because **`buildProfile: production` returns zero builds**: every Android build on the project is
`preview`. The production route was never wrong; it was never *run*. ⚠️ The failure mode is the bad one — a **green
build** shipping an APK that opens and cannot reach Supabase (measured on `bc92bdce`, 2026-10-18: bundle held **0**
occurrences of the project ref). So the fix is not a doc: `eas-build-post-install` → `src/lib/checks/build-env.ts`
**exits 1** when either value is absent, printing the resolved **host** and never the key; `check:buildenv` (**6**
checks, inside `npm run check`) asserts the hook is still wired and that the guard covers every key
`src/lib/supabase.ts` reads. ⚠️ **One assumption only the first production build settles**: that EAS exports
*user* env vars to the hook — Expo's docs guarantee `EAS_BUILD_PLATFORM`, not user vars. If that is wrong the build
fails **loudly**, which is one wasted attempt instead of a silent store release. Quota resets **2026-12-01**.

**The one thing that breaks the most, in one line** — worth more than any ticket:

> A `with check (user_id = auth.uid())` policy is an **identity** check, not a **rule** check.
> Every rule that must hold belongs in the policy, in a trigger, or behind a `SECURITY DEFINER`
> RPC over a table the client cannot write. **A rule that lives only in a `SECURITY INVOKER` RPC
> is advisory.**

That produced the critical finding: a forged `status='styled'` capture earned tribute with **no
photo, no AI spend and no credit fee**. It is fixed and fault-tested — and it is the shape to look
for whenever a new client-writable column appears.

**Sprint 4 is open** (`SCRUM Sprint 4`, 2026-11-29 → 2026-12-16, 14 tickets · **`251` and `259` now closed**):
`246` `247` `249` `250` `251` `253` `254` `257` `258` `259` `260` `261` `266` `267`.

**`253` — PROVEN on a compiled APK 2026-11-30; no EAS build was needed.** `blockedPermissions` (`9f0e2bf`) makes
`check:links` assert it, `expo prebuild` shows the merge directive `ACCESS_FINE_LOCATION tools:node="remove"`, and a
**real Gradle build** (`:app:assembleDebug` under a userspace JDK 17 — see `AGENTS.md`) produced an APK that
`aapt2 dump permissions` reports as carrying **`ACCESS_COARSE_LOCATION` and no `ACCESS_FINE_LOCATION`**; the packaged
manifest has **0** occurrences of FINE. Two caveats, both stated on the ticket: the APK is **debug-signed**, so it cannot
`adb install -r` over the EAS install (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) — device `dumpsys` was therefore not
obtained, and uninstalling to get it would destroy the device's local data; and the build installed on `HN615L005386`
(`6a9d5709`, 2026-11-21, `d5467aa`) still requests FINE only because it **predates** the fix. An EAS preview rebuild is
belt-and-braces, pending the Free-plan quota reset on **2026-12-01**.

⚠️ **PR #99 carried four commits, and one of them was not review work:** `9f0e2bf` (the review's
52 files) · `fa23b4f` (251's UI half) · `95fd0fe` (`chore(deps)` — the 8 Expo SDK 57 packages
`expo-doctor` flags, one **patch** behind) · `3216c03` (the docs that recorded it). The dependency
commit exists because `App checks` went red on an untouched `package.json`/lockfile: the `SCRUM-120`
treadmill, not a defect in the PR. ⚠️ **And it taught a new trap** — see `AGENTS.md` → the worktree's
`expo install --check` lies (its `node_modules` is a Deno-cached tree, so it named `react-dom` while CI
named eight Expo packages). Read the failing job's log; it is the only source of truth about what CI
sees. **Merged as `8f4dbf7`; `cline/503da` is pruned.**

---

## 4 · What needs YOU (PM)

Not build time — **a decision or an eyeball**. Everything else is in Jira.

- 🎯 **`SCRUM-257` — decide.** Cloudflare's `invocation_logs: true` can write an **invite code** into
  third-party logs (it is in the *path*, so `redact_query_string` does not help). Real mechanism,
  unquantified exposure. One-line mitigation (`invocation_logs: false`) or accept.
- ✅ **`SCRUM-52` is `Done`** — the floor device was bought, so this is *not* the blocking gate §4 used to call it.
  ⚠️ What remains unproven is narrower: that it is **registered as the named CI phone**. Check that, not the purchase.
- 📋 **Play Data Safety form** (`SCRUM-234`) — the policy page is now accurate; the *form* still has to
  agree with it. One submission, two entries (email, approximate location).
- 👁 **Whole-file visual review** of the 47 boards changed by the S21 contrast tranche — an eyeball still owed.
- **Decision A** — Reward's *"Return to Shrine"* routes through the `5b` ad card but *"View League"* skips it. Should both?
- **Decision B** — a credits chip was added to two **signed-off** Capture boards; confirm the change.
- **Confirm the boot-flow wiring** — the file had `0b2 → 1a`, skipping `0b3 privacy notice`.
- **Save a named Penpot version** — File → Version history, in the UI (the plugin API has no version endpoint).
- ✉️ **Send the fal.ai confirmation email** (drafted in kanban `t_4a619139` evidence pack `02-analysis/fal-training-clause.md` §5, to support@fal.ai): confirms our three endpoints are not "Excluded Models" (API Services Terms §2.4), that photo bytes are not retained beyond request processing, and that `X-Fal-Store-IO: 0` can be the account default. The n3 notice wording is accurate under either outcome; fal's reply goes in the compliance file.
- 📄 **ToS still unwritten** (doc 12 §B.8 — open, pre-Play-submission) — and fal's API Services Terms §2.5 *requires* end-user agreements "as protective as" fal ToS §3. Route before submission; the "you must have the right to upload photos containing other people" flow-down clause belongs there.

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
10 photo + 20 store burns/day · `$1.55/1,000` credits with a `$1.19` floor (**⚠️ the Play fee question on `SCRUM-18` is still open**).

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
- **Docs are part of "done"**: this file, `follow-up-items.md`, `project-costs.md`, and a Jira comment.
- ⚠️ **Read `AGENTS.md` before touching a device or the hosted project** — the worktree/`.env`/8081-port
  traps there each cost a session once already.

---

## 7 · Where the history lives

| what | where |
|---|---|
| **Every session S2→S84** | `archived_2026-11-29/next-ai-context-2026-11-29.md` (513 KB, intact) |
| The old open-work list | `archived_2026-11-29/follow-up-items-2026-11-29.md` |
| Session-1 concept + this review's predecessor | `archived_2026-11-29/brainstorming-session-1.md` · `project-summary.md` |
| The review that produced Sprint 4 | `review-2026-11-29.md` |
| Closed work, dated | `completed-work-archive.md` |
| Design + architecture, numbered | `AppDesignConceptBoard/` (docs 01–25 + `ADRs/`) |
| Cost, SGD @ Mastercard rate | `project-costs.md` |

⚠️ **The prototype and the spike stay put** (`prototype/`, `spike/`) — the first is already labelled
retired in every reference to it, and the second is the **evidence for ADR-002**. Do not archive
evidence out from under a decision.

*Last rewritten 2026-11-29. Superseded content is archived, never deleted.*

