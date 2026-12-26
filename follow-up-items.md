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

⚠️ **Nothing else belongs in this file as a task.** If it needs doing and has no ticket, make the ticket.

---

## 2 · Repo-level notes that are NOT tickets

These are facts about the repo that need a *number re-derived* or a *line corrected* — the kind of
thing that rots quietly if it only lives in prose.

| # | note | owner |
|---|---|---|
| 1 | ⚠️ **`/tmp/keys.env`'s `SECRET` is stale** — `sb_secret_…` answers `401 Invalid API key` while the legacy service_role JWT still works. `exercise-budget.sh` proves the credential before mutating (a stale key once silently skipped a budget write and cost **US$0.09**), but the file itself needs refreshing. **PM action** — rotation or a new secret key. | PM |
| 2 | ⚠️ **The 30-day offline replay window is PROVISIONAL.** doc 11 §9 item 4 owns the real number (`SCRUM-20`). The queue never silently drops a burn: it stops retrying and hands the decision to the UI. | `SCRUM-20` |
| 3 | ⚠️ **`quotas` has ONE counter, not the per-kind columns doc 10 §7 promises** — the 10/20 split is derived from `burns`. Either doc 10 §7 or the schema should move. | `SCRUM-18` |
| 4 | ⚠️ **doc 07 §4.3 names `grid_cells` for new-ground, but only `cell_burns` carries identity** — the code reads `cell_burns`. The doc line should be corrected in the next architecture tidy. | next tidy |
| 5 | ⚠️ **`SCRUM-177` was closed with two ACs open** — the picker is built and wired to `/burn?itemCode=`, but **no price is rendered**. | `SCRUM-177` |
| 6 | 🔴 **`SCRUM-244` — the 10-photo / 20-store budgets are enforced and PROVEN BY NOTHING.** Split out of `SCRUM-176` so Sprint 3 could close. | `SCRUM-244` |
| 7 | ⚠️ **The Play fee vs the `$1.19` floor is unanswered** — the economy was derived from AI cost + 30 % margin and does **not visibly account for Play's cut**. Check before the cash rail ships. | `SCRUM-18` |
| 8 | ⚠️ **In a worktree, `npx expo install --check` LIES.** Its `node_modules` is a Deno-cached tree, not what `npm ci` builds from `package-lock.json` — measured 2026-11-30: it named `react-dom` while CI's `expo-doctor` named eight Expo packages. **Read the failing job's log**, then `npx expo install` exactly what it names. Also true separately: `package.json` keeps `"react-dom": "^19.2.3"` while the lock pins `19.2.3`, so `npm install` (not `ci`) can drift it to `19.3.1`, which the SDK does not expect. | repo |
| 9 | 🔴 **Client roles hold `TRUNCATE` on 26 of 27 public tables** (Supabase default `ALL` grant) and **RLS does not gate `TRUNCATE`** — it is a bare privilege check, so the row policies never apply. SCRUM-273's devices probe proved the mechanism live (`TRUNCATE` as `authenticated` succeeded pre-fix); `devices` is now the only table revoked (2026-12-26). A client holding the app key could empty `profiles`/`clans`/`captures`/`ledger_events`/…. **Needs a security ticket: validate schema-wide + revoke `TRUNCATE` from `anon`/`authenticated`.** (`DELETE` is *not* the same hole — RLS gates it; no DELETE policy ⇒ 0 rows.) → follow-up card `t_bf18634b`. | `security-reviewer` |
| 10 | ⚠️ **`devices` + `purge_devices()` are now dead infrastructure** — the table has no writer (SCRUM-273 removed the client write path, and nothing server-side ever wrote it), so the 90-day retention purge is a no-op. Dropping the table/function/schedule is a separate decision, deliberately **not** part of SCRUM-273. | next tidy / PM |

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
| *"clients could write — or `TRUNCATE` — `devices`, a table with no writer"* | **SCRUM-273 (2026-12-26)** — `devices_insert_own`/`devices_update_own` dropped; `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` revoked from `public`/`anon`/`authenticated`; `devices_select_own` + the SELECT grant kept; fault-tested red both ways (policy-only → catalog C1 red, grant-only → behaviour B1 red). ⚠️ The **schema-wide** client `TRUNCATE` privilege is a *separate* open concern → §2 #9 + follow-up card `t_bf18634b` (security-reviewer). |

---

## 4 · What needs the PM

See **[[next-ai-context]] §4** — kept in one place so there is one list, not two.
