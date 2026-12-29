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

**Sprint 4** (2026-11-29 → 2026-12-16) held 14 tickets: SCRUM-246, SCRUM-247, SCRUM-249, SCRUM-250,
SCRUM-251, SCRUM-253, SCRUM-254, SCRUM-257, SCRUM-258, SCRUM-259, SCRUM-260, SCRUM-261, SCRUM-266 and
SCRUM-267 — check Jira for which are still open.

Two public promises were still in question — consent withdrawal (SCRUM-251, now landed) and invite-code
logging (SCRUM-257, needs a decision):

| ticket | what "done" means |
|---|---|
| **`251`** | ✅ **landed 2026-11-30** — onboarding **asks** (doc 13 §5 N1–N4) and `recordConsent()` is called for every kind it asks about; Settings records a **withdrawal**. ✅ **Proven on glass** (`HN…5386`): grant → Settings reads **On** from the server; withdraw → re-entering Settings reads **Off**. |
| **`257`** | your decision on Cloudflare invocation logs (invite codes in a third-party log) |

**`267` closed 2026-11-29** — the storage drain is scheduled (`purge-storage-drain`, 03:50 UTC) *and has
erased a real object on production*, verified against the bucket listing rather than a cached GET.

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

| # | note | owner / status |
|---|---|---|
| 1 | ⚠️ **`/tmp/keys.env`'s `SECRET` is stale** — `sb_secret_…` answers `401 Invalid API key` while the legacy service_role JWT still works. `exercise-budget.sh` proves the credential before mutating (a stale key once silently skipped a budget write and cost **US$0.09**), but the file itself needs refreshing. **PM action** — rotation or a new secret key. | PM |
| 2 | ⚠️ **The 30-day offline replay window is PROVISIONAL.** doc 11 §9 item 4 owns the real number (`SCRUM-20`). The queue never silently drops a burn: it stops retrying and hands the decision to the UI. | `SCRUM-20` |
| 3 | ⚠️ **`quotas` has ONE counter, not the per-kind columns doc 10 §7 promises** — the 10/20 split is derived from `burns`. Either doc 10 §7 or the schema should move. | `SCRUM-18` |
| 4 | ⚠️ **doc 07 §4.3 names `grid_cells` for new-ground, but only `cell_burns` carries identity** — the code reads `cell_burns`. The doc line should be corrected in the next architecture tidy. | next tidy |
| 5 | ⚠️ **`SCRUM-177` was closed with two ACs open** — the picker is built and wired to `/burn?itemCode=`, but **no price is rendered**. | `SCRUM-177` |
| 6 | 🔴 **`SCRUM-244` — the 10-photo / 20-store budgets are enforced and PROVEN BY NOTHING** — `daily_budget_separation.sql` passes on a local stack that was never linked to the hosted account, so the suite never actually read the remote `app_config` rows. Needs a hosted run + a CI job. | `SCRUM-244` follow-up |
| 7 | ✅ **`SCRUM-249` closed 2026-12-27** — GHSA triage SPLIT: lockfile refresh clears 10 advisories (cross-spawn/ws/terser/glob/semver/minimatch), baseline records 10 upstream-blocked (css-what/domutils/minimatch) with reason + revisit. PR #112 merged, CI green, kanban t_73a883ed approved (code-reviewer → security-engineer → compliance). | closed |
| 8 | ⚠️ **The Play fee vs the `$1.19` floor is unanswered** — the economy was derived from AI cost + 30 % margin and does **not visibly account for Play's cut**. Check before the cash rail ships. | `SCRUM-18` |
| 9 | ⚠️ **In a worktree, `npx expo install --check` LIES.** Its `node_modules` is a Deno-cached tree, not what `npm ci` builds from `package-lock.json` — measured 2026-11-30: it named `react-dom` while CI's `expo-doctor` named eight Expo packages. **Read the failing job's log**, then `npx expo install` exactly what it names. Also true separately: `package.json` keeps `"react-dom": "^19.2.3"` while the lock pins `19.2.3`, so `npm install` (not `ci`) can drift it to `19.3.1`, which the SDK does not expect. | repo |
| 10 | ⚠️ **main's `App checks` is RED on the dependency audit** — 20 GHSAs outside `npm-audit-baseline.json` (12 already at the 2026-12-25 run, run 51783438896; the list grows as new advisories publish — a **critical `cross-spawn`** advisory is among them). Pre-existing, NOT caused by SCRUM-274: verified 2026-12-26 that the newly pinned `supabase@3.8.0` devDependency touches **zero** advisories (`npm audit --json`, no supabase-touching entry). Needs triage + a baseline decision — **PM: file the Jira ticket**; a kanban follow-up card is on the board for security-reviewer. | `SCRUM-274` follow-up |
| 11 | ⚠️ **`deno check --node-modules-dir=auto` rewrites the npm tree.** Measured 2026-12-27: after `npm ci`, one local `deno check` replaced top-level `react-dom` 19.2.3 (the lock's pin) with 19.3.1 (its own range resolution) under `node_modules/.deno/` — `expo-doctor` then read Deno's tree and reported a mismatch the repo does not have. **Run `npm ci` after any local deno run**, before doctor/typecheck. CI is immune: the jobs run on separate fresh runners. | `SCRUM-274` follow-up |
| 12 | ⚠️ **PR #102 carries the audit-baseline fix via cherry-pick of `df51c43` → `0014301`** (code-reviewer round 174, finding 1): the required `App checks` gate was red at bf7ebe1 because the SCRUM-249 baseline commit existed only on branch `josspaperar/t_1c352def-…` (no open PR there). Cherry-picked fast-forward — no rebase, no force-push. **After PR #102 merges, `josspaperar/t_1c352def-…` is redundant — PM: close it or rebase onto main.** Same review round: re-added `bundle:android`, `seed:demo`, `seed:teardown`, `seed:starter` that the `f243f09` package.json hunk had deleted (finding 2), and dropped the deno-version why-comment (finding 3). | `SCRUM-274` / `SCRUM-272` review |
| 13 | ✅ **RESOLVED — client roles held `TRUNCATE` on 26 of 27 public tables** (Supabase default `ALL` grant; RLS does not gate it — a bare privilege check, so row policies never apply). SCRUM-273's devices probe proved the mechanism live. **Fixed schema-wide by `t_12b38f21` → `20261226150000_revoke_client_truncate.sql` (on main, 2026-12-26):** TRUNCATE revoked from `anon`/`authenticated` on every public table + default privileges changed so future tables never re-inherit it. SCRUM-273's devices-specific revoke is kept as a replay-safe, self-contained gate. (`DELETE` was never the same hole — RLS gates it; no DELETE policy ⇒ 0 rows.) | done — `t_12b38f21` |
| 14 | ⚠️ **`devices` + `purge_devices()` are now dead infrastructure** — the table has no writer (SCRUM-273 removed the client write path, and nothing server-side ever wrote it), so the 90-day retention purge is a no-op. Dropping the table/function/schedule is a separate decision, deliberately **not** part of SCRUM-273. | next tidy / PM |
| 15 | ⚠️ **Dependency-audit baseline re-reviewed 2026-12-27 — SCRUM-249 SPLIT landed**: of the 20 GHSAs outside the original baseline, 10 are cleared by a non-breaking lockfile refresh (cross-spawn/ws/terser/glob/semver/nested minimatch) and 10 are recorded in `npm-audit-baseline.json` with reason + revisit — build-time `minimatch` 10.2.6 behind `@expo/fingerprint ^10.2.6` (re-check when it moves to `minimatch >=11.0.8`), and nine `css-what`/`domutils` behind `react-native-svg -> css-select@5`, bundled but unreachable while `QRCode` gets no `logo`/`logoSVG` and `SvgXml`/`SvgCss` are unused (re-open the nine the moment either appears). Supersedes the 23-entry stopgap baseline PR #102 cherry-picked (row 12). Evidence: `/home/gweejiahan/.hermes/kanban/workspaces/t_06d57761/00-index.md`. The red CI window ran from the 2026-12-25 run until this split landed; the "workers" CI job that `next-ai-context.md` used to name no longer exists in `ci.yml`. | `SCRUM-249` |
| 16 | ✅ **RESOLVED — `delete_my_data()` now enumerates `couplet_inscriptions`** (SCRUM-227 reconciliation, 2026-12-27). SCRUM-268's rebuild (`20261227120000`) landed first; `t_136fa5e5` → `20261227150000_delete_my_data_couplet_inscriptions.sql` re-declares the function from that body with exactly two additions: the explicit `delete from public.couplet_inscriptions` + its `counts` receipt entry, and the zero-row VERIFY array entry. Asserted by D12/D13 in `supabase/tests/delete_my_data_erases_email.sql`; D13 is the source gate — the FK cascade erases the row either way, so only the live body proves the enumeration. | done — `t_136fa5e5` |
| 17 | ⚠️ **An email-upgraded session is expected to cross the 2,000-byte SecureStore cap** (SCRUM-275, 2026-12-27) — hosted anonymous 1,135 B stays encrypted; local email-account 1,983 B + the measured +24 B hosted JWT delta ≈ **2,007 B**, so `split-storage.ts` puts an email session's bulk value in **AsyncStorage** (unencrypted at rest, app sandbox, excluded from Auto Backup). Recorded in doc 12 §A.3 and doc 19 §12.63 residual 2; **PM decision 2026-12-28 (`SCRUM-282`) — Option B**: follow-up build ticket **`SCRUM-283`** (backlog, not this sprint) shards the bulk value into encrypted SecureStore, so the residual stands until that ticket lands. | `SCRUM-283` (backlog) |
| 18 | 🔑 **`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` is NOT configured** (SCRUM-285, 2026-12-29) — no Play service-account credential exists in Supabase secrets, so `verify-play-purchase` answers `503 play_not_configured` until the USER creates the Play Console service account (app access to `app.josspaperar`, *View financial data*) and runs `supabase secrets set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=@service-account.json --project-ref yercgevebxvtzkgctfai`. Nothing was downloaded/read/committed. Exact steps + the live-token verification recipe: doc 19 §12.64. | USER handoff · `SCRUM-285` |
| 19 | ⚠️ **The SCRUM-299 kill switch is NOT read inside `grant_play_purchase`** (SCRUM-285, 2026-12-29) — SCRUM-299 (`t_e0fa5f4e`, in flight) owns the flag; SCRUM-299 comment 10936 puts the authoritative flag read inside the same transaction as the grant. When SCRUM-299 lands, a follow-up migration must add the predicate to `grant_play_purchase` (and the `verify-play-purchase` pre-flight may short-circuit on it — never the other way round). | follow-up card → pm-coordinator |
| 20 | ⚠️ **Refund / revocation rail is NOT built** (SCRUM-285, 2026-12-29) — RTDN via Cloud Pub/Sub push with OIDC token verification is the primitive; the `voidedpurchases.list` sweep is the floor. A cancelled/pending token is refused (`purchase_cancelled` / `purchase_pending`, nothing granted); what a refund does to already-spent credits is a policy question (the SCRUM-285 Jira review bar pointed at SCRUM-291, which decided the price shelf only). | follow-up card → pm-coordinator |
| 21 | ⚠️ **Sentry project retention = 30 days is an EXTERNAL SETTING** (SCRUM-298, 2026-12-29). The SDK/plugin cannot set it (`sentry` CLI has no project-retention command — check `Settings → Projects → joss-paper-ar → Data Retention` or org `Settings → Security & Privacy` in the `de.sentry.io` UI). The privacy policy and Data Safety answers assume 30 days; set it to **30 days** before release and record the screenshot/date here. | PM / Sentry UI |
| 22 | ⚠️ **Sentry server-side IP stripping is an EXTERNAL SETTING** (SCRUM-298). SDK sends `sendDefaultPii: false` and scrubs payloads, but Sentry can still derive/strip IP at ingestion: enable **"Prevent Storing of IP Addresses"** in the project's Security & Privacy settings at `de.sentry.io`. Privacy policy §4 states "IP addresses are stripped at Sentry ingestion" — this toggle is what makes that true. | PM / Sentry UI |
| 23 | ⚠️ **Expo dashboard ↔ Sentry integration is NOT linked** (SCRUM-298). Source maps upload via `SENTRY_AUTH_TOKEN` already carry the release/dist; the EAS dashboard crash view needs Account Settings → Connections → Sentry + project link (docs: https://docs.expo.dev/guides/using-sentry/#sentry-integration-with-expo-dashboard). Optional for RC — link when convenient; dashboard link recorded in the SCRUM-298 PR body. | PM / Expo UI |
| 24 | 📋 **Play Data Safety — crash/diagnostics rows (SCRUM-290)** — exact answers are in doc 23 §4b (Crash logs + Diagnostics = Collected; optional/conditional on the `analytics` opt-in; not ephemeral, 30 days; shared with Sentry `de.sentry.io`, Germany; purpose Analytics/App functionality; delegated to `@pm-coordinator` for the form). | `SCRUM-290` |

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
| *"assetlinks.json may carry any well-formed fingerprint"* | **`SCRUM-269` (2026-12-26, rebased 2026-12-27)**: `check:links` now enforces a fingerprint registry (`RETIRED_`/`KNOWN_`/`REQUIRED_` in `src/lib/app-links.ts`) — the retired October preview key `4B:D8:B2:…` is deny-listed forever, one-nibble mutations, unauthorised keys and second-statement smuggling fail, and the registry is reconciled with #117 to the **five** live fingerprints (EAS production + local test + the three Play certificates; the four non-test signers required). Fault-tested red against the real file (53 → 62 checks). ⚠️ Adding a signer is a deliberate **two-file change**: JSON + registry. |
| *"main is behind live for App Links"* | **resolved 2026-12-26** — `0fb7cfe` (`ED:5B`) is in `main`; repo == live URL; the next deploy will not regress the device link. |
| *"`pr3_verification` red"* | it was **stale by three weeks** — the SCRUM-230 price swap; four assertions corrected, and **the real problem is `SCRUM-266`** (the suite is not in CI). |
| ⚠️ *"SCRUM-245 error leakage — closed 2026-11-29"* | **the claim was premature — it re-opened itself.** The merged commit (`9f0e2bf`) never carried the sixth site (`weekly-roll:59`'s `fail(…, error.message)`) and **no gate existed**, so the leak survived on `main` for a month until Sprint 5 re-filed it. **Closed for real 2026-12-26** (`cline/245-raw-errors`): `logDetail()` + stable code only, the `check:lib` §36 leak-class gate (fault-tested **red → green**, 1004 → 1012 checks), and a **behavioural A/B on the local stack** — a real Postgres `22007` through `roll_league_week` leaked from the old code's body and was sanitised by the new one, with the message still reaching the operator log. |
| *"clients could write — or `TRUNCATE` — `devices`, a table with no writer"* | **SCRUM-273 (2026-12-26)** — `devices_insert_own`/`devices_update_own` dropped; `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` revoked from `public`/`anon`/`authenticated`; `devices_select_own` + the SELECT grant kept; fault-tested red both ways (policy-only → catalog C1 red, grant-only → behaviour B1 red). The **schema-wide** client bulk-privilege concern this probe raised was resolved separately → §2 #12 (fixed by `t_12b38f21`). |
| *"Does fal.ai's 'not used for training' claim hold against their terms?"* | **Verified 2026-12-26** (kanban `t_4a619139`, evidence pack attached there): fal API Services Terms §2.4 = no-training commitment (except "Excluded Models" — none of our three endpoints carries that designation on its public page) + DPA with EU SCCs Module 2. The user's photo reaches only `moondream2/visual-query` (fal-hosted open-source); generate is text-only; cutout receives generated images. One nuance: ToS §6(c) lets fal use anonymized/aggregated **Usage Data** (may be derived from input) for AI-model development. Residual: written fal confirmation — email drafted in pack `02-analysis/fal-training-clause.md` §5 — **PM to send**. Follow-ups ticketed: `t_9f8a9290` (n3-2026-12 notice wording), `t_e39bd664` (retention hardening: `X-Fal-Store-IO: 0` + policy line). |
| *"the consent newest-row tie-break was a random uuid — same-transaction writes made 'latest row wins' a coin flip"* | **`t_e844167c` (2026-12-27)** — `20261227180000_consent_records_seq.sql`: monotonic `seq bigint` is the tie-break after `"at"` in `record_consent` + both consent gates; client + check:lib gate updated in lockstep; C8/E13 regression tests (the tie was CI-invisible under autocommit); fault-tested red→green, backfill proven on real rows. ⚠️ deploy ordering: db push before app release (next-ai-context §4). Merged 2026-12-27 as `6b5ed34` (PR #128). |
| *"a future `alter default privileges … grant` could silently undo the schema-wide client-role revokes"* | **SCRUM-281 follow-up (2026-12-28, `t_639854c5`)** — `supabase/tests/default_privileges.sql` (D1–D13) locks both schema-wide default-privilege revokes on `pg_default_acl` for (postgres, public, tables): no UPDATE/DELETE/TRUNCATE for anon/authenticated, no TRUNCATE/UPDATE/DELETE for PUBLIC; anon/authenticated keep SELECT+INSERT and service_role keeps TRUNCATE. Fault-tested red→green on the local stack (red: D2 fails without the `20261227221910` revoke; green: all 13 pass in a rolled-back transaction). Scope limit: both revokes are `for role postgres` only — `supabase_admin`-created tables in schema public still inherit `arwdxtm` (`supabase_admin | public | r`). |
| *"`consent_records` still granted UPDATE/DELETE to client roles"* | **SCRUM-281 (2026-12-27)** — finding `t_df4bc6e1` from security-engineer sign-off `t_aa81c416`. Migration `20261227221910_revoke_consent_update_delete.sql` revoked UPDATE/DELETE on `public.consent_records` from `public`/`anon`/`authenticated`; default privileges altered so future tables never re-inherit; test suite `consent_records_grants.sql` (10 assertions) proves privileges revoked while SELECT survives. PR #130. |

---

## 4 · What needs the PM

See **[[next-ai-context]] §4** — kept in one place so there is one list, not two.

|| *"consent_records still granted UPDATE/DELETE to client roles"* | **SCRUM-281 (2026-12-27)** — finding t_df4bc6e1 from security-engineer sign-off t_aa81c416. Migration `20261227221910_revoke_consent_update_delete.sql` revoked UPDATE/DELETE on `public.consent_records` from `public`/`anon`/`authenticated`; default privileges altered so future tables never re-inherit; test suite `consent_records_grants.sql` (10 assertions) proves privileges revoked while SELECT survives. PR #130. |
