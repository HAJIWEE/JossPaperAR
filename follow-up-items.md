# 📋 Follow-Up Items — Joss Paper AR

> **Re-scoped 2026-11-29.** ⚠️ **Jira is where open work lives** (`SCRUM`, sprint board). This file is
> now only what Jira *cannot* hold: repo-level notes, numbers that need re-deriving, and a record of
> what has been settled so it is not re-opened.
>
> **The previous 205 KB of this file** — every resolved narrative and dated queue — is intact at
> **[[archived_2026-11-29/follow-up-items-2026-11-29|archived_2026-11-29/follow-up-items-2026-11-29]]**.
> Nothing was deleted.
>
> **Pointers:** [[next-ai-context]] (mission + where we are) · [[review-2026-11-29]] (the review) ·
> `SCRUM Sprint 4` (14 tickets) · [[completed-work-archive]] (closed work).

---

## 1 · Open work → Jira, not here

**Sprint 4** (2026-11-29 → 2026-12-16): `246` `247` `249` `250` `251` `253` `254` `257` `258` `259`
`260` `261` `266` `267`.

The two that decide whether the *published promises* are true:

| ticket | what "done" means |
|---|---|
| **`251`** | ✅ **landed 2026-11-30** — onboarding **asks** (doc 13 §5 N1–N4) and `recordConsent()` is called for every kind it asks about; Settings records a **withdrawal**. ✅ **Proven on glass** (`HN615L005386`): grant → Settings reads **On** from the server; withdraw → re-entering Settings reads **Off**. |
| **`257`** | your decision on Cloudflare invocation logs (invite codes in a third-party log) |

**`267` closed 2026-11-29** — the storage drain is scheduled (`purge-storage-drain`, 03:50 UTC) *and has
erased a real object on production*, verified against the bucket listing rather than a cached GET.

**`259` closed 2026-11-30** — the three security headers are **live on the edge**, which is the only place
`public/_headers` can be proved: `/` and `/privacy` both answer `nosniff` · `DENY` · `no-referrer`, and
`/.well-known/apple-app-site-association` answers `application/json` (a filename with no extension — so only
`_headers` can produce that type, which is what proves the file is *parsed*). `npm run check:site:live`
re-asserts it; it is **not** in `npm run check` because it needs the network and asserts the *deployed* edge.

**`260` verified 2026-11-30 — `production` has never been built, so nothing *could* prove its env.** `eas.json`
carries **no `env` block at all** and `.easignore` excludes `.env`; the runbook's "both build routes load them"
quotes the **`preview`** environment, and `buildProfile: production` returns **zero builds**. Closed structurally
rather than by a note: `eas-build-post-install` → `src/lib/checks/build-env.ts` **fails the build** when
`EXPO_PUBLIC_SUPABASE_URL` or the client key is missing (printing the host, never the key), and
`npm run check:buildenv` asserts that wiring **offline**. ⚠️ The first production build settles the one remaining
assumption — that EAS exports *user* env vars to the hook; a build that fails there is the correct outcome until
it is proven.

⚠️ **Nothing else belongs in this file as a task.** If it needs doing and has no ticket, make the ticket.

---

## 2 · Repo-level notes that are NOT tickets

These are facts about the repo that need a *number re-derived* or a *line corrected* — the kind of
thing that rots quietly if it only lives in prose.

| # | note | owner |
|---|---|---|
| 1 | ⚠️ **`/tmp/keys.env` NO LONGER EXISTS** — checked 2026-11-30: `ls` says *no such file*. The note used to say its `SECRET` was stale (`sb_secret_…` answered `401` while the legacy service_role JWT worked) and needed refreshing; `/tmp` is wiped on reboot, so the item is now **re-create or retire**. Whatever replaces it must pass `exercise-budget.sh`'s own credential proof — a stale key once silently skipped a budget write and cost **US$0.09**. **PM action.** | PM |
| 2 | ⚠️ **The 30-day offline replay window is PROVISIONAL.** doc 11 §9 item 4 owns the real number (`SCRUM-20`). The queue never silently drops a burn: it stops retrying and hands the decision to the UI. | `SCRUM-20` |
| 3 | ⚠️ **`quotas` has ONE counter, not the per-kind columns doc 10 §7 promises** — the 10/20 split is derived from `burns`. Either doc 10 §7 or the schema should move. | `SCRUM-18` |
| 4 | ⚠️ **doc 07 §4.3 names `grid_cells` for new-ground, but only `cell_burns` carries identity** — the code reads `cell_burns`. The doc line should be corrected in the next architecture tidy. | next tidy |
| 5 | ⚠️ **`SCRUM-177` was closed with two ACs open** — the picker is built and wired to `/burn?itemCode=`, but **no price is rendered**. | `SCRUM-177` |
| 6 | 🔴 **`SCRUM-244` — the 10-photo / 20-store budgets are enforced and PROVEN BY NOTHING.** Split out of `SCRUM-176` so Sprint 3 could close. | `SCRUM-244` |
| 7 | ⚠️ **The Play fee vs the `$1.19` floor is unanswered** — the economy was derived from AI cost + 30 % margin and does **not visibly account for Play's cut**. Check before the cash rail ships. | `SCRUM-18` |
| 8 | ⚠️ **In a worktree, `npx expo install --check` LIES.** Its `node_modules` is a Deno-cached tree, not what `npm ci` builds from `package-lock.json` — measured 2026-11-30: it named `react-dom` while CI's `expo-doctor` named eight Expo packages. **Read the failing job's log**, then `npx expo install` exactly what it names. Also true separately: `package.json` keeps `"react-dom": "^19.2.3"` while the lock pins `19.2.3`, so `npm install` (not `ci`) can drift it to `19.3.1`, which the SDK does not expect. | repo |

---

## 3 · ✅ Settled — do not re-open these

Recorded because each was carried as "open" for weeks, and a closed item that vanishes gets re-filed.

| was open | settled by |
|---|---|
| *"`pg_cron` is NOT enabled"* | **7 jobs run**: `weekly-roll`, `stale-cartoonize-sweep`, and the five retention purges (`SCRUM-250`). |
| *"The league has no spec / `weekly-roll` reports `stub`"* | the roll engine, `get_league_board()`, and a **15-assertion** cohort-scope test (`SCRUM-247`). |
| *"PR-4 must generate the capture id BEFORE the upload"* | implemented and **asserted** — `check:wire` guards the route contract (`route-params.ts`). |
| *"A failed generation cannot be retried for the same capture"* | deliberate: `unique(capture_id)` is the cost guarantee; the UI asks for a **new** capture, and `check:slice` asserts it. |
| *"`shrine_busy` is an error"* | it is a **queue** — `200 {code:'shrine_busy', queued:true}`; the stop-rule queues, never fails open. |
| *"Four league tables are readable by all authenticated users"* | **cohort-scoped** (`SCRUM-247`), owner's decision. |
| *"`consent_records` is never written"* | the **service** is server-written and unforgeable, and the app now actually **asks**: onboarding records `first_run` + `ritual_data` (+ the analytics opt-in) through `record_consent()`, and Settings withdraws analytics as its own append-only row (`SCRUM-251`, UI half 2026-11-30). |
| *"Retention windows are unimplemented"* | five purges run (`SCRUM-250`); ⚠️ the **photo bytes** still need `SCRUM-267`. |
| *"`pr3_verification` red"* | it was **stale by three weeks** — the SCRUM-230 price swap; four assertions corrected, and **the real problem is `SCRUM-266`** (the suite is not in CI). |
| *"Does fal.ai's 'not used for training' claim hold against their terms?"* | **Verified 2026-12-26** (kanban `t_4a619139`, evidence pack attached there): fal API Services Terms §2.4 = no-training commitment (except "Excluded Models" — none of our three endpoints carries that designation on its public page) + DPA with EU SCCs Module 2. The user's photo reaches only `moondream2/visual-query` (fal-hosted open-source); generate is text-only; cutout receives generated images. One nuance: ToS §6(c) lets fal use anonymized/aggregated **Usage Data** (may be derived from input) for AI-model development. Residual: written fal confirmation — email drafted in pack `02-analysis/fal-training-clause.md` §5 — **PM to send**. Follow-ups ticketed: `t_9f8a9290` (n3-2026-12 notice wording), `t_e39bd664` (retention hardening: `X-Fal-Store-IO: 0` + policy line). |

---

## 4 · What needs the PM

See **[[next-ai-context]] §4** — kept in one place so there is one list, not two.
