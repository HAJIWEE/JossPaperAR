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
capture → crop → Path C stylise → throw → award → ledger → league. **PR #99 is open** with the
2026-11-29 review's server half plus `SCRUM-251`'s consent UI — three commits, all five checks green,
awaiting merge.

| layer | state |
|---|---|
| **App** | Expo **SDK 57** · Expo Router · React Native 0.86.3 · TypeScript 6.0.3 · Android first (iOS deferred) |
| **Backend** | Supabase, hosted **ap-southeast-1 (Singapore)** · **50 migrations** · **27 tables, every one with RLS** |
| **AI** | **Path C locked (ADR-002)**: moondream2 identify → nano-banana-2 generate → birefnet cut-out, **≈US$0.091/picture** |
| **Gates** | **1004** client-library checks · **25** SQL tests · `npm run check` **0** · `tsc` **0** · `check:doctor` **0** |
| **CI** | 5 checks, all green on `95fd0fe`: design-system · app-checks · edge-functions · **sql-suite** · workers |
| **Proven on glass** | EAS build `8de806f2` on `HN615L005386` — store, decorations, league, back-out; cold start 1971 ms · **2026-11-30: the consent notice, grant and withdrawal** |

### What is built

- **The ritual**: camera, crop/lasso, offline queue, idempotent awards, append-only ledger, four aim bands grading true.
- **Identity**: anonymous first; an **email is required to create or join a clan** (ADR-004 Amd 1).
- **Clans**: required (no non-clan altar), head / co-head / elder / member, 10-tablet cap, invite codes (31⁸, rate-limited).
- **League**: cohorts by tier, weekly roll on `pg_cron`, board scoped to **the caller's own cohort**.
- **Economy**: 400 base × band (2.0 / 1.5 / 1.0) × ground decay (0.75) + 50 streak, **capped 1,650/burn**; 10 photo + 20 store burns/day; the daily AI stop-rule **queues, never fails**. The 10/20 split is now **test-proven not to drain each other** — `supabase/tests/daily_budget_separation.sql` (SCRUM-244, 2026-12-26).
- **Store**: offerings **and** decorations, both priced from the catalogue server-side.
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
| **closed + proven** | 17 | `245` error leakage · `248` RLS gate · `251` consent, **both halves** · `252` privacy accuracy · `256` traditional ZH · `262`–`265` four access-control holes · `246` docs · `249` audit gate · `250` retention · `267` storage drain · `258` deno check · `266` SQL suite in CI |
| **withdrawn** | 1 | `255` — I measured it wrong; no defect existed |
| **open in Sprint 4** | 13 | see below |

**`251` closed 2026-11-30.** The service landed on 2026-11-29 (INSERT revoked, `record_consent()` the
only writer); the **UI half** landed the next day — onboarding asks doc 13 §5's notice and calls
`recordConsent()` for every kind it asks about, and Settings can **withdraw** analytics as its own
append-only row. `check:lib` §34 gained a **presence** check (a real caller exists), because the old
absence check passed for a day on a feature that did not exist. **Proven on glass the same day**
(`HN615L005386`, Expo Go over Metro 8084): the notice renders EN + 中文, granting made Settings read
**On** from the server, and withdrawing then re-entering Settings read **Off** — a fresh
`readConsent()`, not a local flag.

**The one thing that breaks the most, in one line** — worth more than any ticket:

> A `with check (user_id = auth.uid())` policy is an **identity** check, not a **rule** check.
> Every rule that must hold belongs in the policy, in a trigger, or behind a `SECURITY DEFINER`
> RPC over a table the client cannot write. **A rule that lives only in a `SECURITY INVOKER` RPC
> is advisory.**

That produced the critical finding: a forged `status='styled'` capture earned tribute with **no
photo, no AI spend and no credit fee**. It is fixed and fault-tested — and it is the shape to look
for whenever a new client-writable column appears.

**Sprint 4 is open** (`SCRUM Sprint 4`, 2026-11-29 → 2026-12-16, 14 tickets): `246` `247` `249` `250`
`251` `253` `254` `257` `258` `259` `260` `261` `266` `267`.

⚠️ **PR #99 carries three commits and one of them is not review work:** `9f0e2bf` (the review's
52 files) · `fa23b4f` (251's UI half) · `95fd0fe` (`chore(deps)` — the 8 Expo SDK 57 packages
`expo-doctor` flags, one **patch** behind). That third commit exists because `App checks` went red on
an untouched `package.json`/lockfile: the `SCRUM-120` treadmill, not a defect in the PR. ⚠️ **And it
taught a new trap** — see `AGENTS.md` → the worktree's `expo install --check` lies (its `node_modules`
is a Deno-cached tree, so it named `react-dom` while CI named eight Expo packages). Read the failing
job's log; it is the only source of truth about what CI sees.

---

## 4 · What needs YOU (PM)

Not build time — **a decision or an eyeball**. Everything else is in Jira.

- 🎯 **`SCRUM-257` — mitigation is LIVE (decide whether to keep it).** Cloudflare's `invocation_logs: true`
  can write an **invite code** into third-party logs (it is in the *path*, so `redact_query_string` does
  not help). The one-line mitigation (`invocation_logs: false`) was committed (`6373177`) and is **now
  deployed and read back live** (`invocation_logs: false` on the Worker, 2026-12-26) — it rode along with
  the App-Links deploy below. Confirm you want it kept.
- 🔗 **`SCRUM-238` App Links — device-verified; ONE thing still needs you/PM (updated 2026-12-26).**
  `assetlinks.json` now carries the EAS production cert **and** the local test-signing cert
  (`ED:5B:79:AC:…`); the Tier-F handset reports **`verified`** and a tap on
  `https://josspaperar.app/join/<code>` **opens the app to the Join-a-Clan screen** (was: Play Store).
  ✅ **(a) RESOLVED 2026-12-26** — `0fb7cfe` (and the `invocation_logs: false` commit `6373177`) are
  **in `main`** (`git merge-base --is-ancestor` ✓); `main` carries both fingerprints and matches the
  live URL, so the next deploy from `main` will **not** regress the device link. Nothing to merge.
  ⚠️ **(b) Add Play App Signing's *app-signing-key* SHA-256** as a third fingerprint once a Play build
  exists — a Play install is re-signed with **Google's** key (neither cert above), so Play installs fail
  verification until it's added. Source: Play Console → Test and release → Setup → App integrity →
  **App signing** key certificate (⚠️ NOT the *upload key* `93:0E…`). Needs Play Console access + a
  Play-distributed build. ⚠️ **SCRUM-269 made this a TWO-file change**: set `PLAY_APP_SIGNING_FINGERPRINT`
  in `src/lib/app-links.ts` **and** add it to `assetlinks.json` in the same commit — `check:links` then
  *requires* it in the served file. Full evidence in the kanban card `t_751cecd9` comment.
- 🔐 **`SCRUM-269` assetlinks retired-signer cleanup — DONE on branch `cline/scr-269-assetlinks`**
  (2026-12-26). The retired October preview key `4B:D8:B2:…` was already out of the repo **and** the
  live URL (verified by `curl` + `apksigner` on the old preview APK); this ticket's remaining half was
  the **gate**: `check:links` now enforces a fingerprint registry (`RETIRED_` / `KNOWN_` / `REQUIRED_`
  in `src/lib/app-links.ts`) — one-nibble mutation, retired-key re-add, unauthorised key, and missing
  production signer all fail it, **fault-tested red against the real file** (53 → 61 checks). Runbook
  §A.4/§B.3/§B.4 corrected (they still claimed `4B:D8` was the current signer). Needs: GitHub write to
  open the PR / merge — `gh` here is read-only. Jira status/comment updates route to pm-coordinator.
- 📱 **Buy the Tier F floor device** (`SCRUM-52`) — Galaxy A05s / Redmi A5 / Nokia C-series, ~S$100–150.
  Repo + CI already landed; **this is now the blocking gate** because it becomes the named CI phone.
- 📋 **Play Data Safety form** (`SCRUM-234`) — the policy page is now accurate; the *form* still has to
  agree with it. One submission, two entries (email, approximate location).
- 👁 **Whole-file visual review** of the 47 boards changed by the S21 contrast tranche — an eyeball still owed.
- **Decision A** — Reward's *"Return to Shrine"* routes through the `5b` ad card but *"View League"* skips it. Should both?
- **Decision B** — a credits chip was added to two **signed-off** Capture boards; confirm the change.
- **Confirm the boot-flow wiring** — the file had `0b2 → 1a`, skipping `0b3 privacy notice`.
- **Save a named Penpot version** — File → Version history, in the UI (the plugin API has no version endpoint).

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

