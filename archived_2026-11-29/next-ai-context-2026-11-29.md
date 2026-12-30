# 🤖 Context for Next AI Session — Joss Paper AR

> **Newest first.** This file is the **live hand-off** — current state, what's next, and the open questions.
> **History has moved out:** the full session log (S2 → S27), the superseded review queues and the dated change log now live in **[[completed-work-archive]]**. Open work lives in **[[follow-up-items]]**.
> **Read at session start:** *Quick Reference → Start Here → Open follow-ups*. Everything after that is stable reference material.

---

## 📌 Quick Reference

- **Project** — Joss Paper AR, an AR app that replaces physical joss-paper burning with a digital ritual
- **Session S83 · 2026-11-21 — ✅ the BOARD was reconciled, and the decorations tab finally SELLS.** Branch `cline/241` → **PR #95**. `npm run check` **EXIT 0** (977 client-library · 19 copy · 241 framing) · `tsc` **0**. ⚠️ **US$0.00 AI spend** — no Path C run. ✅ **AND VERIFIED ON GLASS afterwards:** EAS `preview` build **`8de806f2`** (profile `preview`, commit `19d99fc`, env from EAS's `preview` environment) installed on **`HN…5386`** — `lastUpdateTime=2026-11-21 16:55:56` read off the device, not from the install script. ⚠️ That build consumed **1 Android build** of the EAS free-tier allowance; no money moved.
  - 🐛 **SCRUM-241 — TWO STORE DEFECTS THE OWNER FOUND BY LOOKING.** ⚠️ **Every decoration card was `onPress={() => undefined}`** — the tab was a LAYOUT that sold nothing, while the offerings beside it bought normally. ⚠️ **The server was never the obstacle:** `purchase_item` reads `decorations_catalog.price` **first** and sets `v_kind := 'decoration'`, and `20261109110000` already routes the Festive Set's composition from the right catalogue — so this was a **client-only** gap, not an economy one. ⚠️ **And the buy confirm named only Store Points** while every card that opened it drew a **cash pill** — the dialog contradicted the screen behind it.
  - ✅ **What changed:** one **shared opener** (`openBuy`) for both tabs, so the two halves cannot drift apart again; the `buying` state widened from `OfferingCode` to **`string`**; `findOffering`/`findDecoration` added because `getOffering` **THROWS** on a decoration code (opening the Festive Set's card would have crashed the screen); a **decoration body** (*"becomes yours to place on the shrine"* — *"lands in your offerings, ready to burn"* is false for a permanent decoration) and a **decoration title**; and **cash variants** of all three bodies, chosen from the ITEM's own `cashPrice` so the **House** — whose `cashPrice` is `null` because the board draws it OWNED — keeps a Points-only body instead of being handed a price the catalogue does not have.
  - ⚠️ **Both new gates were FAULT-TESTED, not just written:** reinstating `onPress={() => undefined}` turns the INERT check **RED (exit 1)**; routing the cash case back to `store.buyBody` turns the cash check **RED**. Restored to green, `diff`-confirmed identical.
  - ✅ **Walked on the device, not inferred:** Store → Decorations → **Zhong Kui Print** opened `confirm-card`, and the dialog read **"Buy this decoration?"** · *"Zhong Kui Print — 1000 Store Points **or $1.29**. It becomes yours to place on the shrine."* · **Buy** / **Buy for cash** / *"Cash purchases open when Google Play billing goes live — use Store Points for now."* — i.e. the decoration title, the decoration promise, and **both prices**, which are exactly the two defects. ⚠️ Bounds were read from `uiautomator dump` rather than eyeballed from a screenshot.
  - 📱 **`157` — a PARTIAL gate run on that same build** (`8de806f2`, `HN…5386`, hosted): cold start **1971 ms** (was 2187). ✅ **1 · 2 · 3 · 8 · 10 · 11 · 12 · 13 PASS** — the camera mounts with its zoom presets, league shows its honest empty state, back-out traps nothing. 🔴 **4 BLOCKED, not failed:** the picker opens and marks all four offerings **"Not owned"**, so there is nothing to select and **5–6 are NOT SEEN**. ⚠️ **7 was not walked and is recorded as not walked, never as passed.** 🟡 **9 and 14 are PARTIAL on `242`** — both currencies draw correctly, but the refusal is English and off-screen.
  - 🔑 **`157` needs THREE things and only one is mine:** the **service-role key or hosted DB password** (⚠️ **verified absent today** — the vault `.env` is URL + anon only, `functions/.env` is `FAL_KEY` only, and `pooler-url` carries **no password**), **a person holding an offering in front of the camera** (adb cannot aim a phone), and **`242`** before step 9 / 203 can pass. ⚠️ The ≈US$0.091 Path C spend is inside the pre-approved budget — **blocked, not unauthorised**.
  - ⚠️ **`241` is `Done` but PR #95 is still OPEN and unmerged** (`state: open`, `merged: false`) — so the store fix is on `cline/241`, **not on `main`**. Flagged, not assumed away; merging is the owner's call.
  - ✅ **`242` — THE REFUSAL IS TYPED BY THE SERVER NOW** (option **B**, the owner's call). New migration `20261121120000`: ⚠️ **the MESSAGE is left byte-identical** and the reason moves into Postgres `DETAIL` as JSON — `{"refusal":"insufficient_funds","needed":400,"available":0,"short_by":400}` — which PostgREST returns as `error.details`. The client maps *that*, never the sentence; **prose-as-contract was the rejected option A**, because a reworded `raise` would silently degrade the copy.
  - ⚠️ **`src/lib/purchase-refusal.ts` is a module that imports NOTHING, on purpose.** Importing `offerings-api` into `check:lib` drags in `react-native-url-polyfill` and **crashes the whole runner** — measured 2026-11-21, exit 1 with `url: 'file://…/react-native-url-polyfill/auto'`. The pure parser has to sit where plain Node can load it.
  - ⚠️ **And the second half, which is not about the message at all:** the refusal now renders **above the switcher**, not under the item grid. On glass it had been *absent from the uiautomator tree* until a swipe, so the confirm closed and **nothing visible happened** — silent failure, and the reason step 9 asks for *explicitness*.
  - 🔒 **Gates:** **6 new `check:lib`** checks (parser shape · malformed→null · every kind has copy · no copy is the database sentence · the screen never sets `res.reason` · the message renders above the switcher), **two of them fault-tested RED**. `supabase/tests/purchase_item_refusal.sql` — **14 assertions green against a real Postgres 17** on the local stack, and **fault-tested RED** by relabelling the refusal (`✗ R2 … got wrong_label`, exit 3). `npm run check` **EXIT 0 · 2081 ✓** · `tsc` **0** · `check:sql` **40 migrations**.
  - ⚠️ **NOT on glass yet** — the installed APK (`8de806f2`) predates this change, so the 中文 silent-failure screenshot still describes the build that shipped.
  - ✅ **ALL THREE PRs ARE MERGED.** `main` = **`d5467aa`** (`658566f` #95 · `12bfde0` #96 · `d5467aa` #97). ⚠️ **The merge check hit the documented prune trap AGAIN** — `git merge-base --is-ancestor origin/cline/241 origin/main` answered **"NOT merged"** because `fetch --prune` had already deleted those remote refs; run against the **local** branches all three answer MERGED. The independent proof is the files: `src/lib/purchase-refusal.ts` and `supabase/migrations/20261121120000_…` are **on `main`**.
  - ✅ **`242`'s SERVER HALF IS LIVE ON HOSTED.** The owner ran the `db push` themselves (⚠️ **the DB password never left their shell** — this worktree's `.env` is still URL + anon only, and `pooler-url` still carries no password). Verified **on the remote, not from the CLI's exit code**: `prosrc like '%insufficient_funds%'` → **true**, `prosrc like '%short_by%'` → **true**. ⚠️ **Order is now known to be safe:** the migration is additive, so the OLD client on the phone ignores `details` — but the CONVERSE bites: a new server with an **old client** still prints the English message, so both halves are required for the fix.
  - ✅ **`157` → `Done`, `200` → `Done`, `201` → `Done`** on the owner's own run: History reads **"2 burned · +2400 tribute · 1 day"** — a **Photo offering · 5:59 PM · Graze ×1 · +800** and a **Joss Paper Stack · 6:01 PM · Bullseye ×2 · +1600**. ⚠️ **Steps 3–6, `NOT SEEN` on every earlier run, are now executed for real.** ⚠️ **`203` is HELD `In Progress`** (the 中文 pass cannot pass on a build that still prints the English refusal) and **`243`** is filed for the History letter tiles ("J"/"P").
  - 🔑 **`npm run seed:starter -- <email>`** (PR #97) is the secret-free way to give an account stock. ⚠️ **Why it was needed:** `demo_seed.sql` creates five `demo-*@example.invalid` identities, and **those addresses can never receive a sign-in code**, so seeding them fills the database and leaves the test phone empty — 155's premise was wrong, not the credential.
  - ⚠️ **The cash RAIL is still unbuilt** (`SCRUM-212` — Play Billing + a native module + a Play Console). This ticket adds **no payment path**; it stops the dialog hiding a price the card already displayed, and `store.cashNotOpen` still says the rail is closed.
  - ✅ **Jira reconciled the same session, each with its own evidence comment and a read-back:** **`202`** → Done (PR #93 merged `091c508`, `main` `792d8ff`); **`219`** → Done **as a SPLIT** — AC 2 (the Play data-safety declaration) is **NOT met** and is carried by **`234`**, while the code half is deployed and **verified on the remote**; **`215`** → Done — ⚠️ **`222` had resolved SIX MINUTES after 215 was parked waiting on it** (`14:29:56` vs `14:35:42`), and the owner then confirmed a **real email arrived in a personal inbox**; **`150`** → Done **as a SPLIT** once the owner closed its four subtasks — ⚠️ **AC 3 and AC 5 were NOT met**, and both moved whole to a new **`242`** (the store renders `error.message` verbatim, so a 中文 player reads an English Postgres error). ⚠️ **`242` is in the backlog and NOT started**, so nothing should read the error copy as fixed; it also breaks **demo-script rule 4** and is checked by **step 9**.
  - ⚠️ **`155` is `Done` at the owner's instruction, and its hosted seed never ran** — flagged rather than assumed, because its own last comment still says *"Nothing has been written to hosted."* ⚠️ **So `157`'s stated blocker now has no open ticket pointing at it**, and the acceptance gate's steps 3–6 still cannot complete without the demo data and a physical offering in frame.
  - ✅ **DELETE EVERYTHING — TESTED ON GLASS, and the erase is real.** A pre-delete snapshot, then the device flow (EAS `6a9d5709` off `d5467aa`) against hosted, then the screens: **clan pill gone** (header bare) · altar **"Your altar is empty — tap + to add a tablet."** · CTA now **Clan** · History **`0 burned · +0 tribute`** · Collection **`0 · 0`** · **0-day streak** (was 1) · profile **"Add your name"** with **no email**. ⚠️ A **fresh anonymous identity** is minted, so the app reads *empty*, not *signed out*. Recorded as **doc 19 §12.59**.
  - ⚠️ **A POST-DELETE TABLE IS UNTRUSTWORTHY IF IT WAS BUILT BY-EMAIL.** `SCRUM-219` **deletes the `auth.users` row**, so a query that resolves the uid *by email* matches nothing and **every table reads `0` — including tables that are not empty**. An all-zero "after" table is therefore consistent with a *vacuous* check. The uid survives only in a Storage object (`<uid>/…`), so the re-count must keep the uid **inside the SQL** — ✅ **DONE 2026-11-21: `uid_candidates = 1`, every table `0`, `auth_users` `0`**, across **13 of the 17** public tables measured directly. The other four are **accounted for, not rounded up**: `equipped_decorations` · `devices` · `consent_records` were **already `0`** at baseline, and `cartoonize_jobs` is deleted **explicitly and first** (`where capture_id = any(v_caps)`, line 107) *before* `captures` (line 123), so with `captures = 0` no orphan job can exist.
  - ⚠️ **STORAGE IS NOT PURGED — and that is now an ACCEPTED LIMITATION, not a bug.** Measured after the delete: **28 `captures` + 26 `styled`** objects remained, and the receipt says it outright — `storage_note: "NOT purged here — the Storage API (service key) must remove these objects; a SQL row delete would orphan the bytes"`. **Owner decision 2026-11-21: leave it.** The reason is structural — the path is `<uid>/<captureId>.jpg` over a **v4 UUID** (no email in it, none derivable) **and a re-signup with the same email is minted a NEW uid**, so `<old-uid>/…` can never be re-attached *through the product*. ⚠️ True only while the auth row stays deleted: a backup restore would resurrect the pair, and only backups/logs can join them — both age out. **Not to be re-filed as a bug.**
  - ⚠️ **Two traps measured, both worth keeping.** (1) `select … where bucket_id = 'captures'` answered **"No rows returned"** while `count(*)` on the **same table** said **28** — a conclusion was briefly built on the false one, so **never conclude from a single result when a count is available**. (2) **`clans_founded = 3` pre-delete while only ONE clan was visible** in the app — two invisible clans were destroyed and are unrecoverable, so a screen is not an inventory of what a delete will destroy. Also: take post-delete counts **before** signing back in, or the new `auth.users` row pollutes them.
  - ⚠️ **A MIS-ATTRIBUTION found and corrected:** `follow-up-items.md` pointed the Storage gap at **`SCRUM-33`** — which is *"Design + wire: Profile, Settings & Collection"*, a **Penpot design** ticket **`Done` since 30 Sep**. A live gap pointed at a closed design ticket has **no owner** and reads as tracked. The same line also still claimed the **`auth.users` row survives**, which `SCRUM-219` (`delete from auth.users where id = v_uid`) had already fixed. Both halves corrected in place.


  - ⚠️ **`149`'s five children sat `To Do` under a `Done` parent — four were STALE, one is a REAL GAP.** Verified against the code rather than the titles, 2026-11-21: **`173`** (burn-key gates, `src/lib/checks/run.ts:299-303` — prefix · deterministic · fresh · the server's 8..200 window), **`174`** (`offerings.tsx:48` keeps *"the read failed"* and *"you own nothing"* apart — `picker-problem` vs `picker-none`), **`175`** (`submitBurnItem`, key `burn:item:<code>:<throw>`, `ritual.ts:395/413`) and **`177`** (the picker + the `/burn?itemCode=` wire) were **all built** → **closed `Done`** with file:line evidence on each. ⚠️ **`176` could not be closed as built — it was closed as a SPLIT → `SCRUM-244`** (owner's instruction 2026-11-21, so Sprint 3 could close; `244` is a standalone **Task in the BACKLOG**, for the next sprint), and the gap is not bookkeeping: the two budgets ARE enforced (`c_photo_day := 10` · `c_store_day := 20` · `v_kind` split at line 179 · counted from `burns` at 268-269 · gated at 275/278), but its second AC — *"prove one does not drain the other"* — has **NO TEST ANYWHERE** (`supabase/tests/` holds only `ai_budget.sql` and `purchase_item_refusal.sql`). **The remaining work is one SQL test, now owned by `SCRUM-244`.** ⚠️ **`177` was closed with two caveats written down, not silent:** prices are *read* from the catalogue (`picker.ts:75` → `baseValueOf(offering.price)`) but **never rendered**, and the "your photo vs an item" contrast lives at the shrine, not on the picker — either reading could justify reopening it. **The parent `149` was NOT reopened** and now has **no open children** — with `176` split out, `SCRUM-244` carries the residual independently of the Done parent, so `149`'s Done is defensible on the code and the early close stays recorded on `149` itself.

  - ✅ **SESSION WRAP-UP — everything from S83 is committed on `cline/docs-242` and sitting in [PR #98](https://github.com/HAJIWEE/JossPaperAR/pull/98), unmerged, awaiting the owner.** Five commits: `bd620ff` (the merged state + the Path C estimate) · `d6f00d5` (the delete test and the two doc corrections) · `87b18c4` (the re-count, scope stated as 13 measured · 4 argued) · `13029ab` (`149`'s children reconciled) · `fae048f` (`176` split → `244`). ⚠️ **Still OPEN, and deliberately so:** the **merge of #98** (owner's call), **closing Sprint 3 / opening Sprint 4** (Jira actions — Sprint 3 is still `active` and past its **2026-11-17** end), and **`SCRUM-244`** in the backlog for the next sprint. ⚠️ **US$0.00 AI spend this session** — `project-costs.md` carries a $0.00 line rather than an absent one.

- **Session S82 · 2026-11-15 — ✅ THE DEMO STATE CAN BE BUILT **AND** DESTROYED, and the acceptance gate now has a script — ⚠️ but the gate itself was **started, not passed**.** Branches `cline/197-198` → **PR #92** and `cline/200-203` → **PR #93**, both open. `npm run check` **EXIT 0**. ⚠️ **US$0.00 AI spend** — no Path C run, no EAS build.
  - ✅ **SCRUM-198 — the demo family, built through the REAL RPCs.** `npm run seed:demo` (guarded) → `supabase/seed/demo_seed.sql`: **10 tablets** via `save_ancestor`, **20 burns** via `submit_burn`, **3 purchases** via `purchase_item` **paid from tribute those burns earned**, a **5-member league cohort**, and a **second, EMPTY-Book clan** so `SCRUM-122`'s empty state is reachable. ⚠️ **No `ledger_events` INSERT anywhere** — the only raw writes are `auth.users` (the Admin API's job) and the **starter inventory `grant`** (`acquired_via` has a value for exactly that). It **asserts itself**: `DEMO READY — tablets 10 · Book 19 · cohort 5 · inventory 7`.
  - ✅ **SCRUM-197 — the teardown.** `npm run seed:teardown` (⚠️ **the same guard**) removes by **four markers** — `code LIKE 'DEMZ%'` · `display_label LIKE 'DEMO ·%'` · `cohort_no 99` · `email LIKE 'demo-%@example.invalid'` — sweeps **storage by PATH** (`{"prefixes":[…]}` answers 200 and deletes nothing), and is idempotent. ⚠️ **Order is load-bearing:** `clans.created_by → profiles` is **NO ACTION** while every other FK to profiles cascades, so **clans must go before identities** or the delete fails. Measured: `seed` twice → **identical counts**; `teardown` → *removed 2 clans · 5 members · 1 cohort · 1 week · 5 identities*; second run → *nothing to remove*; query → **all zeros**.
  - ✅ **SCRUM-202 — the demo script** (`AppDesignConceptBoard/22-demo-run-script.md`): 14 steps, each with the **testID** that drives it and the **observable** that decides pass/fail, plus the build/commit fields that make a result attributable.
  - 🟡 **SCRUM-200/201/203 — a PARTIAL run, recorded as partial.** Cold start **2187 ms** (`COLD`); steps **1, 2, 8–13 PASS** (shrine · League · Store · confirm card · Profile · Settings · back-out), **no dead ends**, **no raw error text**; **中文 PASSES on six screens** (`族长`/`功德点`/`连续 0 天`/`本周你尚未分组…`/`供品`/`现金购买将于 Google Play…`), with **zero English** except the user's own clan name and the `EN` language label. ⚠️ **Steps 3–6 (capture → styled → burn → reward) and 7 (Book) were NOT SEEN** — the phone cannot be aimed at an offering from a desk and Path C costs ≈ **US$0.091** — so **the sprint's acceptance gate cannot be signed from here**.
  - ⚠️⚠️ **FOUR TRAPS, three of them new:** ① **Clan codes are exactly 8 chars from an alphabet that EXCLUDES `O`** — so `DEMO…` is *impossible*; the marker had to become `DEMZ`. ② **Clan names are 2–20 chars.** ③ **The altar's ten slots are 0–9, not 1–10** — the obvious loop fails on the tenth. ④ ⚠️ **I repeated S81's own trap**: two shell commands in one tool call **ran concurrently** and a count query raced the teardown, so the row counts looked like the teardown had failed. Sequentially they were zero.
  - ⚠️ **One finding worth keeping:** `_layout`'s `LocaleProvider` note claimed a language change *"restarts navigation at the shrine"*. Measured: it **stays on the current screen** and re-renders in place. The comment is corrected in this docs PR; **the behaviour was always the better one.**
  - ⚠️ **What still blocks the gate:** **SCRUM-155** needs the **service-role key** (or DB password) to seed the **hosted** project — nothing has been written there — and someone must **aim the phone at an offering** and authorise ≈ US$0.091 for the Path C run.
- **Session S81 · 2026-11-15 — ✅ the ×2.0 DECAYS, "nearby" is POINTS, the intro shows ONCE, the seed guard REFUSES hosted — and the splash was finally judged on an APK.** Branch `cline/236-237` → **PR #89 merged `83f7203`**. `npm run check` **EXIT 0** (2,070 ✓ · 83 domain · 973 client-library · 9 seed-guard) · `tsc` **0**. ⚠️ **US$0.00 AI spend** — no Path C run; one **EAS preview build** (build minutes, not AI).
  - ✅ **THE PM ANSWERED SCRUM-235, AND THE ANSWER WAS NOT WHAT THE TICKET SAID.** *"users can only see nearby competitors"* means **the dimension of their accumulated points range not in terms of geographic location*** — and the second and third bullets are **one mechanic**: *"per cell the first burn starts at 2x then decays per burn to a minimum of 1x so to encourage exploration… exponential… e.g. 0.25 for the first drop then slowly reduce the rate of dropping."* ⚠️ **The 2026-09-23 phrase "4-Block Radius" was a misnomer**, and SCRUM-235's first draft repeated it; both are now corrected.
  - ✅ **SCRUM-237 — the decay, server-authoritative.** `multiplier(n) = 1 + min(2.0 − 1, 0.75^(n−1))`, `n` = **lifetime** burn number for that user in that cell → **2.000 · 1.750 · 1.563 · 1.422 · 1.316 … → 1.000** (fixed at burn 20). ⚠️ `cell_burns` is keyed per DAY, so the lifetime total is **`sum(burn_count)`** — **no new table**, and a **daily** reset would let a user re-earn ×2.0 in one spot every day. ⚠️ **`burns.new_ground` stays truthful** (it is exactly `n = 1`), and **`MAX_AWARD` 1,650 is unchanged**. New migration `20261115130000` replaces `submit_burn`. **Proof:** `supabase/tests/ground_decay.sql` **8/8 — 1600/1400/1250/1138/1053**, floor **800**; fault-tested by setting the ratio to 1.0 (D2 red).
  - ⚠️ **A latent receipt bug fell out of it:** `clamped` was computed **after** `::integer`, so a fractional raw (853.125 → 853) reported as clamped though nothing was clamped. Decided **before** rounding now, in **both** the SQL and `award.ts`.
  - ✅ **SCRUM-236 — "nearby" is a POINTS band.** Checked first, as its own ticket asked: `get_league_board()` was **already cohort-scoped** (one week, one tier, ~30 by weekly points), so this became the **definition + the gate**, not an invented percentage. `pointsBandOf()`/`isNearbyBand()` in `src/domain/league.ts`; `check:domain` **fails on any location identifier** entering `league.ts`/`league-api.ts` (an unreadable file is RED, not a skip); `league_nearby_band.sql` **8/8** proves a **tier-2 rival never leaves the database** (fault-tested by making the RPC pick tier 2 → red).
  - ✅ **SCRUM-169 — the intro shows once, from the ROOT only.** `shouldShowIntro(pathname, seen)` is pure; `/clan` and `/account` are never interrupted, and it lives in the **SAME** boot hook as the identity gate because two redirecting effects race (the sign-in wall wins). `onboarding.tsx` still does **not** read the flag. `check:lib` 967 → **973**, fault-tested **twice** (table → red; read replaced by a constant → **2** wiring checks red).
  - ✅ **SCRUM-199 — the seed guard.** Default **REFUSAL**; only the local stack or a target named in `SEED_ALLOW_TARGETS`. **Fault-tested against the REAL hosted ref** `yercgevebxvtzkgctfai` → **REFUSED, exit 2**; local URL → allowed. `check:seedguard` **9/9**, now part of `npm run check`.
  - ⚠️ **SCRUM-155 IS NOT RUN — and the reason is a credential, not a choice.** It needs **real `auth.users` rows** on the HOSTED project; this checkout has only the **anon** key and `FAL_KEY` (**no service-role key, no DB password**). **Nothing was written to hosted.** 199 (its prerequisite) is Done.
  - ✅ **SCRUM-172, JUDGED ON THE APK — the thing Expo Go cannot show.** Build `46d68f02…` → `g3YOXYK…apk` from `c0a6872` (the merged tree), installed on **HN…5386**. Cold start `am start -W`: **2255 ms** first, **1718 ms** after. Frames: splash → **a frame where the splash fades over an ALREADY FULLY-RENDERED Home** → Home. ⚠️ **There is no scaffold frame**; the tree is complete *underneath* the cover. ⚠️ Recorded caveat: the native splash is **`#1b1613`** and Home is **`#F5F0E8`**, so the handover is a **dark→cream crossfade** — not a flash, but not an invisible handover either.
  - ⚠️⚠️ **THREE MEASURED TRAPS, all new:** ① **`Expo` MCP `build_run` fails with *"No repository found for appId …"*** — the EAS project has no linked GitHub repo, so start builds with **`npx --yes eas-cli@24.12.1`** (the version `eas.json` requires; `eas-cli@latest` dies with `Invalid Version:` here). ② **`adb exec-out screencap -p > f.png` produced truncated PNGs** (*"improper image header"*) — use `adb shell screencap -p /sdcard/f.png` then `adb pull`. ③ ⚠️ **Parallel shell commands in ONE tool call RAN CONCURRENTLY and raced**: a `input tap` fired against a `force-stop` that ran at the same moment, so the tap was swallowed and the intro looked broken. **Run dependent device steps sequentially, and confirm with `uiautomator dump`** (`intro-skip` was `[565,96][690,184]` — tapping its centre worked first time).
- **Session S80 · 2026-11-15 — ✅ THIRTEEN tickets closed, TWO opened, and THREE features that had never once worked now do.** Branch `cline/3b2cf`. `npm run check` **EXIT 0 · 2034 checks** · `tsc` **0** · **two SQL suites, both fault-tested**. ⚠️ **US$0.00 AI spend** — no Path C run this session.
  - ✅ **THE ×2.0 "NEW GROUND" BOUNTY HAD NEVER FIRED — not once, since it was written.** `submit_burn` computes `new_ground` only inside `if v_cell is not null`, and **`grep -rn 'cell_hash' src/` matched nothing**: `burns.new_ground` was always false, `cell_burns`/`grid_cells` were never written by a real burn, and `reward.tsx`'s `newGround` tag could not render. ⚠️ **The ticket's own earlier review said the opposite** — *"already ships, server-side… the client does not need a location notion for the award to work"* — and that clause was wrong. ✅ Owner answered **SCRUM-233 → option A** (GPS → coarse hash); `SCRUM-12` built and verified on glass, and the server half proved **800 → 1600** in `supabase/tests/new_ground_cell.sql`.
  - ✅ **THE ONE-TAP DELETE LEFT THE EMAIL BEHIND. It does not now.** `delete_my_data()` deletes the `auth.users` row itself, so the only field that identifies a **person** goes with the rest (`20261115120000`). ⚠️ **The function had documented this as impossible** — *"that needs the Admin API"* — and **four measured facts say otherwise**: every FK → `auth.users` is CASCADE (`scim_users` is SET NULL) · `postgres` holds DELETE · **it has BYPASSRLS** and the table has zero policies · the function is `SECURITY DEFINER` owned by `postgres`. ⚠️ **Without BYPASSRLS the delete would match 0 rows and report success** — the shape of a fix that erases nothing, which is why the receipt's `verified_zero_rows` now **counts the identifier**.
  - ✅ **`site_url` was `http://localhost:3000`; it is now the apex.** ⚠️ **The apex, not a subdomain, and `app.json` decides it, not taste:** `applinks:josspaperar.app` + Android `host: josspaperar.app` with `autoVerify` — and domain association is **per-host**, so a subdomain redirect would open a *browser*. ⚠️ `bundleIdentifier`/`package` are `app.josspaperar` and that `app.` is an **app-id namespace, not a hostname** — the trap that points at the wrong answer.
  - ✅ **Three first-run screens built from the Penpot boards.** `SCRUM-171`'s copy was **extracted from the shapes** (`EN · 0b Onboarding` ×3 + the ZH trio), palette mapped to existing tokens (`#f5f0e8`=paper, `#1a1a1a`=ink, `#4a463f`=inkSoft, `#fff8e8`=onCream); `SCRUM-170` fixed a **dead camera button** (a permanently-denied permission made `requestPermission()` a silent no-op — now it opens Settings); `SCRUM-172` holds the splash at **module scope** per the SDK's own instruction and hides it on a frame, never on the bootstrap.
  - ⚠️⚠️ **FOUR TRAPS, all measured, all now recorded where they will be read:** ① `cp -r "$V/supabase/.temp" supabase/.temp` **nests the directory into itself** when the target exists — use `.temp/.`; the symptom is `ls` showing one file instead of nine. ② A **`stripComments` helper used outside its scope throws `ReferenceError` at runtime and `tsc` does not catch it** — the gate suite crashed mid-run. ③ **Expo Go's dev FAB sits exactly over a top-right control** — the onboarding `Skip` could not be tapped on glass (`[565,96][690,184]`), so *"the screen has a Skip"* had to be proven by the shared callback, not by tapping it. ④ **Since SDK 52 Expo Go cannot show the real splash** (it shows the app icon), so splash *timing* is unverifiable outside a release build.
  - ✅ **Jira was reconciled, not just edited.** 13 → `Done` (`143 148 149 166 167 181 210 213 216 218 220 223 233`), and **two tickets were found sitting in `To Do` with their code already merged** (`149`, `218` — `218` had shipped inside another ticket's commit). `SCRUM-141`/`142` moved to the **backlog** as Play-Console-gated; `SCRUM-234` created there for the Play data-safety declaration (**email + approximate location — one form, one sitting**).
  - ⚠️ **Still open on the owner, and it is the one drift that matters: production is AHEAD of `main`.** `20261115120000` is applied and verified on hosted, and the branch was uncommitted at the end of the session. **The PR is what closes that gap.**
- **Session S79w · 2026-11-09 — ✅ PR #85 MERGED (`1bcb234`), NINE tickets closed, and the "4 tablet" myth killed at its last three hiding places.**
  - ✅ **The merge, verified rather than announced:** `git merge-base --is-ancestor cline/8d819 origin/main` → **exit 0**, `origin/main` = `1bcb234 "Merge pull request #85"`. ⚠️ **The same `git fetch --prune` deleted `origin/cline/8d819`** — which is exactly why the check must run against the **local** branch, never `origin/<branch>`.
  - ✅ **Jira brought in line, each with its own evidence comment:** `204` · `162` · `163` · `230` → **Done** (all four sat at `In Review` solely on this merge). Earlier in the session `151` + children `182`–`186` closed, and `231` was filed *and* answered. **Every status read back, sequenced after its write.**
  - ⚠️⚠️ **THE "4 TABLETS" WAS NEVER REQUESTED AND NEVER RENDERED.** The owner: *"i do not remember requesting for a 4 tablet layout."* He was right twice over — it was transcribed from **the board's own name** (`EN · 1c Home / full (4 tablets)`), and `ALTAR_DISPLAY_SLOTS = 4` was **imported by no screen**: `carouselStage()` draws **three**, `pageStep()` moves **one**. ✅ `SCRUM-231` (🎯 Decide) asked; the owner answered *"i believe its already correct at 3"*; the constant is **deleted** (`71c690d`).
  - ⚠️ **It had three hiding places, and the third was a GATE TITLE.** `check:lib` §25 was named *"…and the altar holds **4**"* while **three of its own checks guarded the dead constant** — a gate naming a number in its title had been quietly certifying it. All three fixed: the constant, the section title, and `SCRUM-162`'s title (retitled to *"(3 on the stage)"*, deliberately **not** "the 3", because at that moment the **board still drew four**).
  - ⚠️⚠️ **AND THEN THE BOARD CHANGED UNDER THE RECORD — the owner renamed `EN · 1c` to `(3 tablets)`, and measuring it settles the artwork but NOT the word.** Measured by layer name and bounds: `1c` draws **two** tablets (`tablet · left (陈德海)` **93×221 @rel57** · `tablet · centre (陈秀英)` **129×307 @rel131**) while `1b` draws **three** (`tablet · right (陈氏)` at **rel240**). ⚠️ **That difference is CORRECT, not an omission:** `1c` is the **full** board — the last tablet — and `carouselStage` returns `right: index < count - 1 ? … : null`, so **the last tablet has no right neighbour**. `1b` is the middle state, where both exist. ⚠️ **I called it half-finished off the layer count alone, and had to retract it** — **a layer count is only evidence once the board's state is known.** ⚠️ **What the rename does NOT settle is now its own ticket — `SCRUM-232` (🎯 Decide, Sprint 3):** does **"3"** mean *three on screen* (the display — what the app does) or *the altar holds three* (**capacity**, which would move `ancestor_cap` off 10, doc 15 §148 and `SCRUM-47`)? The old name was equally ambiguous — `full (4 tablets)` never said which — **and that ambiguity is what let the number travel.** ⚠️ `ZH · 1c 首页 / 牌位已满` still carries the old name and copy. ✅ **Resolved the same day:** the ZH twin is now **`ZH · 1c 首页 / 牌位已满 · 3 位祖先`** — the file's own `·` qualifier convention (**no ZH board uses a parenthetical**; EN's `(3 tablets)` style is EN-only) and the app's own measure word (`已安奉 %{count} 位祖先`, `i18n.ts`). ⚠️ **Renamed with the old name asserted first** — exactly one match required, 39 children verified intact afterwards — so a drifted board could not be silently overwritten.
  - 🐛 **A real defect found by driving the app, not reading it:** the **Language** row rendered *"Not built yet" / 尚未实现* beside a **working** `EN ↔ 中文` toggle — the only *live* row still carrying `settings.notBuilt`, when the rule two lines away (`settings.tsx:240`) says a live row names its **consequence**. Fixed in both locales; **fault-tested** — deleting the Chinese half turned **3 of 940 red** (the three locale-parity checks) → restored **byte-identical** (`sha256 03421b96`) → **940 green**.
  - ✅ **`SCRUM-182`'s cold restart — the one clause no source could settle — PROVEN ON GLASS:** EN → tap 中文 → every string switched → `am force-stop` (focus fell back to the launcher, so the app was genuinely dead) → relaunch → **Chinese at first paint, no English flash**. ⚠️ **That absence is the proof:** a flash would mean `resolveInitialLocale` ran in an effect after paint.
  - ⚠️⚠️ **THE TRAP OF THE SESSION: a worktree does not own port 8081.** `adb reverse tcp:8081` pointed at a Metro owned by **`worktrees/3bdcf/`**, so the device was running a **sibling tree** and *every* "verified on glass" was about code this session had not edited. ✅ The tell: `ss -ltnp | grep ':8081'` → `readlink /proc/<pid>/cwd`; now in **`AGENTS.md`**. ⚠️ **And a stale Metro module graph made a correct fix look broken FOUR times** (Fast Refresh · relaunch · `--clear` · `pm clear host.exp.exponent`) until a **fresh Metro on a new port** rendered it first time — ⚠️ **a change that does not appear is not evidence the change is wrong.**
  - ⚠️ **Two smaller traps, both cost real time:** the Jira connector **silently mangles compound JQL** — `parent in (…)` returns *parents as if they were children*, and `issuetype = Subtask` returns Tasks — so only **single-clause** filters are trustworthy; the board audit became a per-ticket sweep of all **37** `To Do` tickets. And **a read-back batched in parallel with the write races it**: `SCRUM-151` read back `In Progress` because the `GET` ran alongside the transition; sequenced, it was `Done`.
  - 📊 **Gates:** `check:lib` **940** · `tsc` 0 · `npm run check` **EXIT 0**. Fault tests this session: `pageStep` stepping by 4 → **2 of 940 red**, a missing translation → **3 of 940 red**; both restored byte-identical. **Spend US$0.00** — no provider call was made.
  - ✅ **Then `PR #86` merged too** (`3c29f2e`, verified by ancestry → exit 0) — the docs wrap-up. And the one thing the board's rename did **not** settle was pulled out of a comment on a Done ticket into **`SCRUM-232`** (🎯 Decide, Sprint 3): *does the board's "3" mean the display or the capacity?* ✅ **Answered the same day — option A: "3" is the DISPLAY, not the capacity.** `ancestor_cap` stays **10**; doc 15 §148 and `SCRUM-47` are untouched; **no code changed**, because the app already did exactly that. ⚠️ **The word is now pinned**, which is the point: `full (4 tablets)` had been read as a *capacity* by at least two sessions, and that is how the number reached three places in the code, a gate's title and a ticket title.

- **Session S79v · 2026-11-09 — ✅ PR #83 MERGED, `SCRUM-205` → Done, and one question MOVED OUT of a comment into a ticket.**
  - ✅ **The merge, verified rather than announced:** PR #83 merged by the owner at `06:33:24Z`, merge commit **`14e2f0d`**. ⚠️ The remote branch was **already deleted**, so `git fetch origin main` + **`git merge-base --is-ancestor 8a051c7 origin/main` → YES** (and `a4c603e`) is the check that proves the code landed — *not* the merge API, and not `origin/<branch>`, which `fetch --prune` removes.
  - ✅ **Jira brought in line:** `SCRUM-205` → **Done** (transition id **41**), read back for **status *and* resolution** (both `Done`), still in Sprint 3. Closing comment carries the merge evidence, the delivered state and what is carried forward. `SCRUM-206` / `SCRUM-225` were already Done.
  - ⚠️⚠️ **NEW `SCRUM-228` — 🎯 *Decide: should Door Gods have a top-middle (横批) piece at all?*** That question had been living in **comments** on `SCRUM-226`, which is exactly where the house rule says decisions go to die. Filed as a Task · Sprint 3 · `decision` `pm-action` `decorate`, with options **A** (make them a pair), **B** (draw a real 横批 for them) and **C** (keep the slot empty), what each costs, what it blocks (`SCRUM-226`), and what deferring costs. ⚠️ **Option A contradicts the owner's earlier *"the door Gods is also a trio one"***, so it needs an explicit change of mind rather than an inference — that is quoted in the ticket.
  - ⚠️⚠️ **THREE JIRA WRITE TRAPS, all caught by reading back:** (1) `JIRA_EDIT_ISSUE` needs `fields` as a **JSON string**, not an object — an object returns `400 Input should be a valid string`; (2) a label write returned **`success: true` while the read-back still showed `labels: []`** — the labels landed **a moment later**, so ⚠️ **a success flag is not state**; (3) the `{"update":{"labels":…}}` form is **not on this project's Edit screen** and fails outright, while plain `{"labels":[…]}` works.
  - 🧹 **Sprint gate clean after the move** (`sprint is EMPTY AND statusCategory = "In Progress" AND issuetype != Subtask` → nothing). `SCRUM-226` and `SCRUM-227` stay **To Do** deliberately — neither was started. ✅ **US$0.00.**


- **Session S79u · 2026-11-09 — 🔲 THE CTA IS THE BOARD'S SHAPE NOW (owner: *"the 'Begin an offering' button style doesn't match the penpot design. the corner radius and the border"*).**
  - ⚠️ **Read off `EN · 1b`, not guessed:** `btn · Make an Offering · 献供` `20,676 350×66` — **radius 18**, fill `#c23b22`, **stroke `#1a1a1a` 2.5 INNER** — plus a separate `btn · Make an Offering (shadow)` at `20,680` filled `#9a2b18`, i.e. a **solid lip 4 board px lower**, not a blur.
  - ⚠️ **The app had `radius.pill` (999) and NO border at all** — exactly the two things the owner named. The colours were already the tokens' (`cinnabar` #C23B22 · `cinnabarDeep` #9A2B18 · `ink` #1A1A1A), so only the SHAPE was wrong.
  - ✅ `radius.xl = 18` (new scale step, board-sourced) · `ctaShape(s)` = radius + `borderWidth 2.5` + `brand.ink` · `styles.ctaLip` = `cinnabarDeep` at `cta.y + 4`. ⚠️ **RN's `borderWidth` paints INSIDE the box**, which *is* the board's `strokeAlignment: inner`, so the button keeps its `350×66` and nothing below moves.
  - ⚠️ **Both** CTA variants got it (`home-begin` and the no-clan `home-clan-entry`) — they share the band, and one bordered primary beside one pill primary would read as a bug.
  - ⚠️ **The board's drop-shadow effect (`0 12 26` @ 20 %) is NOT reproduced** — RN has no cross-platform blur without a library, and the design already draws the visible edge as that solid lip. Recorded rather than faked.
  - ✅ **On glass:** the left edge scans paper → **4 device px of `#1A1A1A`** → cinnabar (the 2.5 stroke ≈ 2.3 dp), corners are the 18 radius instead of a pill. Gates **899 → 900**, fault-tested (restoring `radius.pill * s` → red).


- **Session S79t · 2026-11-09 — 👆 SWIPE REPLACED THE ARROWS, THEN TWO BUGS THE OWNER FOUND IN IT.** ⚠️ **`gestureState` IS RESET AFTER RELEASE — never read it inside a deferred state updater.**
  - ✅ **The arrows are gone** (`nav · carousel prev/next` and `touch · carousel next` — both deleted at the owner's instruction, `HOME_BANDS.carousel*` removed with them) and paging is a `PanResponder` on a view that is an **ANCESTOR** of the tablets, so taps still reach the tablet sheet and the ＋. ⚠️ Claiming needs **capture** (`onMoveShouldSetPanResponderCapture`) as well as bubble: with bubble only, the FIRST swipe after load was lost — the touch starts on the tablet's own `Pressable`, which owns the responder from touch-down. ⚠️ The hint is the **board's own copy**: `1b`'s `hint · cta` is *"Swipe to bring a tablet forward"* where `1a` has *"Offer something meaningful, once a day"*; it shows only for 2+ tablets.
  - ⚠️⚠️ **BUG 1 — "toggling thru the same 2 sets": THE GESTURE STATE WAS READ TOO LATE.** `setPage((p) => pageStep(p, count, g.dx < 0 ? 1 : -1))` looks equivalent to reading `dx` first and is not: React runs the updater LATER, and RN **reuses and resets one `gestureState` per gesture**, so `g.dx` was **0**, the direction was always −1, and forward swipes clamped at the first tablet. ⚠️ **Device logcat proof: `[swipe] page 0 -> 0 of 6 dx=0`.** ✅ Fixed by `swipeStep(dx, commit)` + `pageAfterSwipe(page, count, dx, commit)` — **pure and gate-tested** — with the page computed once from the release's own dx.
  - ⚠️⚠️ **BUG 2 — "no + Ancestor UI on the left": THE GHOST WAS ONLY EVER IN THE THIRD SLOT.** At the FIRST tablet (the state you reach by swiping right) the left slot stood empty. ✅ Now each **empty** side gets a ghost (`!hasPrev` left · `!hasNext` right); with a single tablet both sides are empty and only the right one renders, because two identical controls would be a puzzle rather than a choice.
  - ✅ **On glass, by frame signature:** pages **0,1,2,3 all distinct** after three left swipes, then right swipes returned to **exactly** pages 2 and 1 (identical md5 per frame) — a reversible walk, not a toggle. Page 0 shows the ghost in the left slot.
  - ✅ **Gates 897 → 899**, three faults: inverting `swipeStep` → red · hiding the left ghost → red · restoring `setPage((p) => …)` → red on *"never inside a state updater"*. ⚠️ The direction check **walks the sequence** (`[0,1,2,3].reduce(...) === 4`), so the owner's report is a regression test rather than prose.
  - ⚠️ **Two measure-found non-bugs, recorded not "fixed":** the FIRST touch after a reload is swallowed by **Expo Go's dev overlay** (logcat shows no event at all — a production build has no overlay), and a stale bundle without `--clear` failed to resolve `@/lib/blob-polyfill`, which reads as a missing file but is a resolver cache miss. ⚠️ And the check file hit `Cannot access 'flatHome' before initialization` **twice** — a crash that reports as ~570 "passes" instead of a red, the worst shape of failure; each check now reads what it needs, or the declaration is hoisted above first use.


- **Session S79s · 2026-11-09 — 👻 THE ADD-TABLET ＋ IS NOW A GHOST TABLET (owner: *"redesign the '+' … so that its following the tablet shape"*).**
  - `TabletGhost` in `components/home/tablet.tsx` reuses **`TabletPlate`'s outline path verbatim** (crown · shoulders · body · plinth) and changes only the paint — translucent paper fill, dashed ink stroke, dashed gold name frame. The control that promises a tablet is drawn as a tablet.
  - ⚠️ **The control IS the slot now**: `peerSlot(slot,'right')` — 66.9×159.2 board (~61×147 dp) — instead of the 48×48 pill; `addTabletSlot()` deleted with it.
  - ⚠️⚠️ **THREE GLASS-ONLY CORRECTIONS:** (1) the ＋ mark was **invisible** — its arms were multiplied by `width / VB.w` *inside a viewBox-scaled `<Svg>`*, so a 123 px ghost got a 5 px plus; it is in **viewBox units** now, because the `<Svg>` already scales. (2) the dashed edge **crossed the current tablet's face** — the ghost now paints **between `DecorBack` and the centre tablet**: above the print (no stolen taps) and below the tablet (the 13.7 px overlap is covered, like a peer's). (3) the "clear of every decoration ART rect" clause is **gone** — a slot-sized control necessarily overlaps the print; **paint order** is the thing that keeps it usable, and that stays asserted.
  - ✅ **Gates 899, five faults tested**: LEFT slot → red · no `<TabletGhost` → red · ghost moved after the centre → red on paint order · a `fontSize` in the ghost → red · no `strokeLinecap` → red. ⚠️ The old two-bars assertion **followed the mark into `tablet.tsx`** rather than being deleted — the font-metrics lesson survives the redraw.


- **Session S79r · 2026-11-09 — ➕ THE ADD-TABLET ＋ MOVED INTO THE THIRD TABLET'S SLOT.**
  - `peerSlot(band, side)` gives a neighbour's slot whether or not a neighbour exists · `addTabletSlot(band)` places the ＋ inside it · `carouselStage()` is now built on `peerSlot()`, so the ＋ and the peers share one geometry and cannot drift.
  - ⚠️⚠️ **The slot OVERLAPS the centre tablet (`13.7` board px) — fine for a PEER, which is drawn behind it, but the ＋ is drawn ON TOP**, so centring it in the raw slot put its edge `4` px into the current tablet's border. It is centred in the **VISIBLE** part of the slot instead (`53.3` wide against a `48` control), and it stands on the slot's **floor** so it sits exactly where a tablet would. `HOME_BANDS.addTablet` is **deleted** — it was a second source of truth for the same control.
  - ⚠️⚠️ **A GATE THAT AGREED WITH ITSELF, CAUGHT BY ITS OWN FAULT TEST:** the first version derived both the slot and the ＋ rect from the same call, so it **stayed green with the ＋ on the LEFT**. It now also pins `addTabletSlot(slot, 'right')` in the source. ⚠️ And the clearance comparison **dropped the print's zone** (kept the ART rects) — the ＋ now overlaps that zone, which is harmless because a zone is a **customise-mode** target and this control renders only when *not* customising; the art rects are the normal-mode Pressables that could actually swallow the tap. Relaxed narrowly, reason written at the check.
  - ⚠️ **A crash is worse than a red:** the check read `homeSrc` before its declaration → `Cannot access 'homeSrc' before initialization`, and the suite reported 570 "passes" instead of a failure. Each check now re-reads what it needs.
  - ✅ **On glass:** last of three tablets (`陳建國`) with its left peer (`陳玉蘭`), and the ＋ standing in the empty third slot on the table line, clear of the tablet (`/tmp/plus_last.png`).


- **Session S79q · 2026-11-09 — 🖼️ THREE TABLETS AT ONCE (`EN · 1b`), not one.**
  - ⚠️ **The board draws `tablet · centre (陈大文)` `131,285 129×307`, `tablet · left (陈德海)` `57,369 93×221`, `tablet · right (陈氏)` `240,369 93×221`.** One centred tablet was a layout miss, not a paging one.
  - ⚠️⚠️ **KEPT AS RATIOS, NOT SIZES:** `93/129 = 0.721` · `221/307 = 0.720` · `92/129 = 0.713`. ⚠️ `1b`'s centre is **full-band** size, but this app's centre is `TABLET_SCALE = 0.72` because the owner shrank it separately — copying the board's absolute `93×221` would have drawn **three equal tablets** and destroyed the hierarchy. So `NEIGHBOUR_SCALE = 0.72` and `NEIGHBOUR_OFFSET = 0.713` are applied to the *drawn* centre: **92.9×221.0 board with peers at 66.9×159.2**.
  - ⚠️ **Bottom-aligned, not top** — the board's feet are `590` vs the centre's `592`: all three stand on the table line. ⚠️ **Ends are ends**: no left peer on the first tablet, no right on the last. ⚠️ Peers paint **before** the centre and carry `pointerEvents="none"` — `1b` gives only the centre a `touch · tablet` layer, so a peer is art, not a control.
  - ✅ **`carouselStage(band, index, count)`** is the one pure function behind all three rects; gates **896 → 899**, all fault-tested (scale `0.9`, `left: null` always, top-aligned peers → each red on its own assertion). ✅ **On glass:** `陳大文 / 陳玉蘭 / 陳建國` on one stage, feet on the table (`/tmp/stage_p1.png`).
  - ⚠️ **Measurement honesty:** the tablet widths could NOT be pixel-verified — the gold inscription panels break any single-row colour run, so the 0.72 is asserted against the board's ratios in `check:lib` and the composition eyeballed, not "measured" on glass. Say which of the two it is.


- **Session S79p · 2026-11-09 — 🎠 THE TABLET CAROUSEL, BUILT TO `EN · 1b` (owner: *"Refer to En -1b on penpot… there should be a carrousel to scroll thru, build this"*).**
  - ⚠️ **The board was READ, not remembered** (Penpot, `EN · 1b Home / tablets (carousel)`, 390×844): `nav · carousel prev` `26,412 24×40` · `nav · carousel next` `340,412 24×40` · **`touch · carousel next` `330,410 44×44` (invisible)** · `touch · tablet centre` `125,279 141×319`.
  - ⚠️⚠️ **THE MISSING PIECE WAS THE TOUCH TARGET, not the arrows.** The Pressable *was* the glyph's box, so the hit area was **24 dp wide** — the narrowest control on the screen. It is now the board's `44×44`, centred on the glyph (`330+22 = 352` = the glyph's centre). ⚠️ `prev`'s layer is the board's rect **mirrored** to `16,410 44×44`; `1b` draws only `next`'s, and an asymmetric pair is a bug either way — recorded in the constant.
  - ⚠️⚠️ **THE PAINT ORDER WAS WHAT ACTUALLY BROKE PAGING.** The arrows mounted **before** `DecorFront`, so a side couplet covered them and a tap meant for *next* opened the **customiser**. They now mount after the decorations (with the ＋). ✅ **Verified on glass with couplets equipped: tapping next paged the tablet, and the `uiautomator` dump contained ZERO `decor-slot-` ids** — it did not enter customising. Pages 1→2→3 captured (`/tmp/sheet_pages.png`).
  - ⚠️ **One deliberate deviation: a soft paper chip behind each arrow** (`paperDeep` @ 82 %). `1b` draws bare glyphs because that board carries no decorations; on a decorated altar a bare chevron vanishes into the red couplet. The board's geometry is untouched — only contrast added. Flagged for the owner rather than assumed.
  - ✅ **Gates 894 → 896**, fault-tested: a `24×40` next touch band → red (`next 342/352`); the carousel block moved back before `DecorFront` → red on the paint-order assertion. ⚠️ The zh copy for the new labels first went in **traditional** (上一個) and **the i18n gate caught it** — this app's `zh` locale is simplified; the gate is doing real work, not decoration.
  - ⚠️ **Capture trap, third variant — worth internalising:** the "loaded" probe for the *shrine* cannot test for red pixels, because the **splash icon is red and gold** and passes. The only reliable signature used so far is the **gold table bar** (`x 60–680, y 1100–1170`, absent on the splash). Assert the *data you need*, not "something drew".


- **Session S79o · 2026-11-09 — ➕ THE ADD-TABLET ＋ NOW EXISTS ON A POPULATED ALTAR (owner: *"GO WITH 1"*). `HOME_BANDS.addTablet = 330,494 48×48`, rendered on the LAST tablet.**
  - ⚠️ **The gap it closed:** `home-add-slot` renders only for `view.kind === 'empty'`, and `openSheet(null)` had exactly one call site — that ＋. So from the first enshrined ancestor onward there was **no add control anywhere** while `clans.ancestor_cap` is 10.
  - ⚠️⚠️ **TWO PLACEMENT RULES, both learned from this week's sweep:** it renders **after `DecorFront`** (the arrows are painted before the decorations and are covered by a side banner — a tap on *next* opens the customiser), and the band is **asserted clear of all six `SLOT_ART` rects + the print's zone** so a future band edit cannot bury it. Also gated: normal mode only, `mayEdit`, and `!capReached(view.count)` — the same helper the server's `ancestors_enforce_cap` mirrors.
  - ✅ **Gates 892 → 893, fault-tested three ways:** band at `y 470` → red naming `side_right`; band at `30×30` → red on the 44 dp floor; `!customize` removed → red on the two-modes check. ⚠️ One check **rewritten**: *"customising HIDES the ＋ and the carousel"* counted `!customize && view.kind === 'tablet'` and expected exactly **2** — a number that broke on a third control without saying whether it was guarded; it now pins each control's own clause by shape.
  - ✅ **On glass:** ＋ visible below the banner / above the table with couplets equipped; tap → **"Add an ancestor"** sheet with the surname + given + relationship form and a live tablet preview; in customise mode the pill is gone (its black ring pixel becomes the zone's colour).
  - ⚠️ **Still open (recorded, not fixed):** the carousel arrows remain covered by a side banner — the ＋ avoided that defect but did not repair it.
  - ✅ **The ＋ is now DRAWN, not typed** (owner: *"The center alignment of the + is off"*). ⚠️ A `Text` glyph is centred by its **font metrics**, and a fullwidth `＋` plus Android's font padding disagree — the mark sat up and left whatever the box alignment said. (The empty altar's ＋ works around the same metrics with a measured `paddingTop 40` — a per-size hack, which is why it was not copied.) Two `View` bars positioned from `(side − stroke) / 2`: no font in the arithmetic. ✅ **Measured on glass: the pill ring's centre and the gold ink's centre are the same pixel, `(653,956)` vs `(653,956)`, off by +0.0/+0.0.** Gate **893 → 894** (no `fontSize` inside the control + the inset formula present), fault-tested by restoring the glyph → red.
  - ✅ **Carousel eyeballed with SIX tablets** (`陳大文 · 陳玉蘭 · 陳建國 · 陳淑貞 · 陳志明 · 陳小龍`, slots 0–5, cap 10). Paging by the arrows works **when no side set is equipped**, the first tablet shows no `‹`, the last shows no `›` and shows the ＋. Sheet: `/tmp/sheet_carousel.png`. ⚠️ **A capture trap repeated itself and was caught by the sheet, not the shutter:** the chrome-readiness probe fired while the bundle was still loading, so tile 1 was the **empty altar** (with `home-add-slot`'s big ＋). Readiness for a *data* screen must assert the DATA — the retry gate now requires cinnabar pixels in the tablet band, and all six captures report `loaded=1`.


- **Session S79n · 2026-11-09 — 📐 BANNERS GREW (+20 % sides, +15 % top, tops held) and ⚠️ **THERE IS NO ADD-TABLET UI ONCE ONE ANCESTOR EXISTS.**
  - ✅ **The size change is `BANNER_GROWTH = { top: 1.15, side: 1.2 }` + `growTopCentre()`** — top edge and centre-x held, width and bottom move. ⚠️ Measured on glass vs the pre-change render: sides 53→63 wide / 261→314 tall (×1.19, ×1.20), top 235→271 / 49→57 (×1.15, ×1.16), **both top edges unmoved**.
  - ⚠️⚠️ **THE TAP ZONES HAD TO FOLLOW, and the fix is structural.** The invariant *"a piece outside its tap zone cannot be tapped"* was already gated, and +20 % on a `41×160` scroll inside a `46×160` zone breaks it on every side. So `SLOT_HIT` is now **derived**: `zoneFor(BOARD_HIT[slot], SLOT_ART[slot], pad 3)` — the board's `1f` rect widened only as far as a grown piece needs, **never narrowed** (new gate: no zone smaller than the board's own). `BOARD_HIT` / `BOARD_ART` keep the board's numbers as the base, so provenance survives the arithmetic.
  - ⚠️ **One gate re-pointed, not deleted:** *"every second drawing is the board's own box"* asserted `SLOT_ART === the ported box`; the growth breaks that on purpose. It now compares `BOARD_ART`, which is its real intent (the drawing was traced at the board's measurement, not invented).
  - ⚠️⚠️ **THE ＋ IS RENDERED ONLY ON AN EMPTY ALTAR.** `src/app/index.tsx:514` — `view.kind === 'empty' ? <Pressable testID="home-add-slot" …>` — so the moment ONE ancestor is enshrined the centre band shows the tablet and the ＋ disappears. ⚠️ `openSheet(null)` (the create path) has **exactly one call site, that ＋**; `src/app/clan/manage.tsx` shows `ancestorCount` but offers no add control; there is no ancestors route. **`clans.ancestor_cap` is 10 and the app can only ever show 1.** That is a real gap, not a bug in the render — flagged for a ticket rather than silently patched.


- **Session S79m · 2026-11-09 — 🎨 A FULL RENDER SWEEP OF EVERY DECORATION AND ALL THREE TABLETS (on glass, local stack, US$0.00). ⚠️ Looking at all of it found two defects that no gate was watching.**
  - ✅ **What was rendered:** `none · Lanterns · Spring Couplets · Door Gods · Zhong Kui · ALL(couplets) · ALL(door gods)` — every set alone and both complete combinations (couplets and door gods **share** the trio slots, so "all" needs two variants) — plus three tablets, the customise overlay, and the side picker. Files: `/tmp/render_d1..d7*.png`, `/tmp/render_tab1..3.png`, `/tmp/render_picker_side.png`; contact sheets `/tmp/sheet_decorations.png` · `/tmp/sheet_tablets.png` · `/tmp/sheet_overview.png`.
  - ⚠️⚠️ **DEFECT 1 — A SIDE DECORATION MAKES THE TABLET CAROUSEL UNREACHABLE.** `home-tablet-next` is at device `628..672 × 761..834`; `SLOT_ART.side_right` is `317,300 41×160` → device `634..716 × 600..920`. **The chevron sits inside the side couplet's art**, and every drawn decoration is a `Pressable` (`SCRUM-225`), so a tap meant for *next tablet* enters **customise mode**. Measured: tapped `(650,797)` with couplets equipped → customise + Side picker opened. ⚠️ Paging by tap is impossible with a side set on; the sweep had to archive two ancestors and re-render to get all three tablets.
  - ⚠️ **DEFECT 2 — DOOR GODS IN THE 横批 SLOT READ AS A SQUASHED CARD.** `top_middle` is `141×40` (a 横批). The couplets motif tolerates it; **two door panels do not** — they stretch into an unreadable frame with the pair's small red block floating beside it. Visible in `render_d4_doorgods.png` / `render_d7_full_doorgods.png`. Same gap the couplets caveat records: `1e` has no ported 横批 art, so a motif that is not a 横批 is borrowing the slot.
  - ⚠️ **Method traps that produced FALSE renders first — all caught, none shipped:** the app's tab pill + cream background is **not** proof the *shrine* drew (splash and app drawer both passed an "ink" test); readiness needs a colour probe **and** a data check. ⚠️ A **swipe** on the tablet opens *Edit ancestor*, not paging. ⚠️ Xiaomi's `com.mi.appfinder` "Ask AI" dialog steals the deep-link intent and must be force-stopped. ⚠️ `pgrep -f render_all.sh` **matches the shell that launched it** (killing my own command twice) — kill by recorded PID, or `ps`-filter on `$2 == "bash"`.
  - 🗄️ **Local data left as found, plus the two new tablets:** ancestors `陳大文 / 陳玉蘭 / 陳建國` all live (slots 0/1/2 — a 4th would hit nothing, the cap is 10); decorations restored to `top_left=lanterns` + `background=zhong_kui`.


- **Session S79l · 2026-11-09 — 🖼️ THE ALTAR CAN BE DECORATED: the six-slot surface, the picker and the draw plan (`SCRUM-205` In Review · `SCRUM-206` Done — ⚠️ **SUPERSEDED: PR #83 merged, `SCRUM-205` is `Done`, see S79v**). ⚠️ US$0.00 — boards read through Penpot, no paid call, NOT verified on glass.**
  - ⚠️ **The last piece of SCRUM-156 that had no caller.** `readMyDecorations`/`equipDecoration` existed and nothing used them; the shrine now re-reads ownership on focus, paints the equipped pieces, and `equip` calls the RPC then **re-reads** instead of patching state — the altar follows without a restart.
  - ⚠️⚠️ **THE TAP ZONE IS NOT THE ART RECT, and that is the whole geometry.** `1f` draws the six hit zones (66–320 px); `1d`/`1e` draw the PIECES inside them at their own sizes — a couplet is **41 × 160** in a 46 × 160 zone, the background print **190 × 161** behind the tablet in a 190 × 320 zone. One rect for both would either shrink the art or leave it a 159 px invisible margin to hit. Both tables live in `lib/decorate.ts`, and a gate asserts the art always sits INSIDE its zone.
  - ⚠️ **The art is STRETCHED, deliberately** (`preserveAspectRatio="none"`, a new optional `box` prop on `DecorationArt`): every motif's source box is **85.1 × 72** while the board draws couplets 41 × 160 — the board stretched them too, so the rect is the design's answer to *"what shape is this here"*.
  - ⚠️ **The picker sheet has TWO heights and both are the board's:** `1f2` (2 options) = panel 520, rows 598/682; `1f3`/`1f4` (3) = panel 440, rows 518/602/686. It is **derived** (`164 + 80n`, anchored to 844), so a frozen height cannot be right on one board and 8 px wrong on the other. ⚠️ The 80 is *not* the 84 row pitch — rounding it to the pitch is how that 8 px arrives.
  - ⚠️⚠️ **THE FESTIVE SET LIGHTS FIVE SLOTS.** `1e` is titled *decorated (festive set)* and draws Zhong Kui behind the tablet, a lantern in each top corner and a couplet down each side — so equipping the set expands into its components' slots instead of squeezing four motifs into one 41 × 160 side slot. ⚠️ An explicitly equipped piece **keeps its slot**: a set must not overwrite a choice. ⚠️ Flagged, not fixed: the catalogue gives `festive_set` ONE category (`side`), while the board decorates the whole altar — that tension is recorded for review, not silently resolved.
  - ⚠️ **THE ENTRY POINT IS NOT DESIGNED, so it is `SCRUM-225` (a 🎯 decision, in Sprint 3).** No `1f` board draws a way in and the file carries no interaction to them, so the chip that already promised it — `zone · customizable temple (label)`, *"Everything here is customizable"* — is now the toggle. It adds **nothing** to a signed-off Home, which is the S36 constraint, but it is undiscoverable; option B (give the chip the ink stroke every other tappable pill has) is the recommendation.
  - ✅ **Gates:** `check:lib` **857 → 872**, fault-tested **four ways** — an art rect outside its zone · the category filter removed · the sheet height frozen · the set's expansion removed — each red on exactly its own assertion, then restored green. `npm run check` **EXIT 0** · `npm run bundle:android` exports clean.
  - ✅ **VERIFIED ON GLASS 2026-11-09** (POCO C81 Pro · Expo Go + Metro over `adb reverse`, the fast loop): the six zones render with their labels, `1f5`'s empty line shows, a slot opens the picker at the board's own height, and **the prices on it are the corrected ones** — Door Gods **$1.49 / 1200 pts**, Couplets $0.99/800, Festive Set $3.99/3000. Ownership was seeded on the **local stack** (a fresh hosted account owns nothing and cannot buy at 0 tribute) and the pieces then painted on the shrine: lanterns in both corners, couplets down both sides, Zhong Kui **behind** the tablet.
  - ⚠️⚠️ **THE GLASS RUN FOUND A REAL DEFECT NO GATE COULD: a set is a PAIR, and I drew only the stored slot.** `equip_decoration` stores ONE row (S14k clears the other slot in the category), so a lit `top_left` produced **one** lantern while `1d` draws **two**. Fixed by `SET_SLOTS`: lanterns → both top corners · couplets/door gods → both sides · Zhong Kui → the background · the Festive Set → the five slots its components live in. ⚠️ `check:lib` **872 → 873**, and the new assertion was fault-tested red (*"a TOP set lights BOTH corners"*).
  - ⚠️ **Two more found on glass and fixed the same session:** the picker's 64 dp icon well **clipped** the Festive Set (a composed code draws ≈ 2.08 × its `size` wide — `isComposed()` now exists so a caller with a square box asks first), and the side sub-line read *"Both sets are yours"* over **three** rows — the board's line was written for a two-option sheet, so it is now count-neutral NEW COPY (flagged).
  - ⚠️⚠️ **AND THE OWNER'S EYEBALL CORRECTED THE COMPOSITION — it was not written down anywhere:** *"the Spring Couplets consist of a trio of objects as a set one for the top middle of the shrine, one for the left of the shrine and one for the right of the shrine. Similarly the lanterns is also a pair one for each side, The door Gods is also a trio one."* ⚠️ **The board corroborates the third couplet and I had missed it:** `1e` draws `decor · 横批 (top-middle) @125,213 141×40`, and 横批 *is* the horizontal banner of a couplet set — `1d` omits it, which is why the first pass read the set as a pair.
  - ✅ **So `SET_SLOTS` is now:** couplets **trio** (`top_middle` + both sides) · door gods **trio** (assumed to share that shape — the only inference in the table) · lanterns **pair** (one each side, the upper corners) · Zhong Kui one print · the Festive Set **all six slots**. `check:lib` **873 → 878**, with red-on-fault assertions for the trio and the single lantern.
  - ⚠️ **TWO DRAWINGS WERE MISSING, and the glass made them obvious:** the 横批 banner (the pair motif stretched into 141 × 40 read as two squashed scrolls) and a **SINGLE** lantern — `1d`'s corner group is one lantern, so drawing the pair motif twice put **four** lanterns on a two-lantern set. Both ported from the boards (`COUPLET_CROWN` 141 × 40, `LANTERN_SINGLE` 52 × 66, the latter needing a new `pathsFirst` because its hexagon body must be painted under its own rib/bead).
  - ⚠️ **AND THE COUPLET *SIDES* WERE STILL THE WHOLE TRIO** (owner, second look: *"the side banners still show all 3 banners in the couplets"*). ⚠️ `COUPLET` is the **store card's** illustration — plaque + two strips — so stretching it into the 41 × 160 side rect drew a plaque and both strips down *each* side. `COUPLET_SCROLL` (41 × 160, one scroll: strap, cinnabar body, four gold panels) is now the sides' drawing, ported from `1d`'s `decor · couplet (side-left)`. ⚠️ **The pattern is now unmistakable: three of the five "motifs" in this file are CARD illustrations, not altar objects** (couplet trio, lantern pair, and `festive_set`'s four-in-a-row) — so every altar slot needs its own object drawing, chosen by SLOT.
  - ⚠️ **Still visible, and it is `SCRUM-225`'s evidence:** the temple chip's band (`28,214 224×22`) sits **inside** the top-left decoration's (`37,210 52×66`), so on a decorated shrine the lantern runs through the label — and `1d`/`1e` draw no chip at all. The chip stays because it is the only entry (it now paints LAST, on top of the zones, with a solid fill while customising).
  - ⚠️ **Owed, not faked:** the **door gods** have no altar art — no board draws them on an altar — so their sides borrow the pair motif and their top-middle borrows the couplet's, stretched. The store and picker keep the card illustrations, which is right for a card.
  - ✅ **THE FESTIVE SET IS A BUNDLE, NOT AN ALTTARPIECE** (owner, 2026-11-09): *"it should not be a selectable item for the decorations. when a user buys the Festive set he is getting all the other decorations in one shot."* ⚠️ It had been sitting in `decorations_catalog` as a **plain priced decoration**, and the composition read only ever looked at `offerings_catalog` — so a purchase would have written a **`festive_set` inventory row nobody can place**. Fixed the way `wealth_bundle` already was: `decorations_catalog.composed_of` names its four, `purchase_item` reads the composition from **whichever catalogue the item came from** (migration `20261109110000`, function EXTRACTED from the applied file rather than retyped), the client's `Decoration.composedOf` mirrors it, `optionsForSlot()` never offers a composed set, and `SET_SLOTS.festive_set` is `[]` so it draws nowhere. ⚠️ Verified: `check:lib` **878 → 879** (two new assertions, both fault-tested red), `supabase/tests/purchase_bundle.sql` **B6/B7** prove the purchase grants the four and **never** a `festive_set` row, and on glass the side picker now shows exactly **two** rows.
  - ⚠️ **Two product decisions recorded, deliberately not built:** the **couplets will let the user write their own text** (`SCRUM-227`), and the **door gods' art must be generated** (`SCRUM-226`) — the current reused art stands until then.
  - ✅ **`SCRUM-225` ANSWERED AND BUILT** (owner): *"If that position is empty then show the Chip, else clicking on the decoration enters the customizing workflow too."* ⚠️ Implemented as a **rule over the draw plan**, not a style flag: `chipBandClear(plan, band)` shows the chip only when nothing runs through its band — and always while customising, because it is the exit — and the piece that DOES run through it is wrapped in a `Pressable` (`decor-piece-<slot>`) and becomes the way in. ⚠️ Verified on glass: with a lantern equipped the chip is **gone**, tapping the lantern opens the six zones, and the hint switches to `1f`'s *"Tap a slot to place a decoration"*. `check:lib` **879 → 883** (the overlap itself is asserted too — if a future decoration stops intersecting the band, the check says so instead of passing quietly).
  - ✅ **AND THE TWO MODES ARE SEPARATE** (owner, 2026-11-09: *"the shrine customization for the Background and the Add new tablet UI now overlaps… in customization mode, the add tablet interface should be hidden from sight"*). ⚠️ The numbers are the reason: the background zone (`101,288 190×320`) sits **on top of** the ＋ slot (`131,285 129×307`) — `1f` draws both because it is the *empty-altar* board. So while customising: the **＋ is not rendered**, the **carousel is hidden**, and the **tablet stays visible but INERT** (hiding the art would empty the shrine, and an active tablet under a zone would open the ancestor sheet). ⚠️ `check:lib` **883 → 885**: the overlap itself is asserted (so a re-measure cannot silently un-justify the split) plus the three render rules. Verified on glass: normal mode keeps the ＋, customising removes it and the background zone is clean.
  - ⚠️ **FIXED THE SAME DAY — only the LEFT lantern entered customising.** The first cut made a piece tappable only when it overlapped the chip's band (`28–252`), so the right lantern (`301,210`) was inert. ⚠️ **Every drawn piece is the way in now** (owner: *"the mode change needs to work on all components of decorations"*): `piecesIn` hands `onEnter` to every piece and the layer no longer tests the band at all — asserted on the source, so the filter cannot creep back. ⚠️ Pieces are still **inert while customising** (the zones are the controls then), and the tablet — mounted after `DecorBack` — still wins inside its own bounds. `check:lib` **887 → 888**; verified on glass from the **right** lantern, both ways.
  - ⚠️⚠️ **AND THE EYEBALL FOUND A BUG OF MINE THE GATE HAD BLESSED.** Asked to render *a background AND a tablet* to check scaling, the frame showed the **tablet had vanished in customise mode**. ⚠️ Cause: the two-mode guard was written `{customize ? null : view.kind === 'empty' ? (＋) : (tablet)}` — an **outer** guard that short-circuits **both** branches, so entering customising deleted the tablet instead of making it inert. ⚠️ **The check passed anyway because it matched source STRINGS**; it now whitespace-flattens and pins the structure (`{view.kind === 'empty' ? ( customize ? null : (`), forbids the broken shape by name, and re-asserts `testID="home-tablet"`. ⚠️ **Lesson for the file: a source-string gate on JSX does not prove a ternary's SHAPE** — and the owner's eye has now caught two defects my gates blessed (S36b was the first).
  - 📐 **Alignment, measured while eyeballing** (board px, one tablet + the Zhong Kui print): the print was `101..291 × 367..528` and the tablet `131..260 × 285..592` — so the print sat **entirely within the tablet's vertical span**, with ~30 px each side. That is why a full background print read as two dark slivers. ⚠️ **Both fixed the same day, on the owner's instruction:**
    - **the print now IS the marked zone** — `SLOT_ART.background = SLOT_HIT.background = 101,288 190×320`, and the motif was **re-based to its ink bounds** (`53.7 × 62.2`, everything shifted `−15.7, −3.9`). ⚠️ That second half was the real defect: the board's group is 190×161 but the art occupies only `x 35..155, y 9..139` of it — an invisible `base-background` — so stretching the group's box stretched the **margin**, and the print still floated in a ring of paper. ⚠️ **A box with internal margins cannot be stretched to fill anything**; the store card and the picker row also gain from the tight box.
    - **the tablet draws at 80 %** (`TABLET_SCALE` · `tabletBox()` in `lib/altar.ts`): 129×307 → **103.2×245.6**, centred horizontally and **bottom-anchored**, so its plinth still rests on the table (`y 588`). ⚠️ The BAND is untouched — it is also the ＋ slot's tap target and the carousel's anchor; only the art shrinks.
    - ⚠️ **Trade-off recorded, not hidden:** the tight print box is `0.86` w/h and the zone is `0.59`, so the print is stretched ~45 % taller to fill it. Undistorted would need a zone of the print's aspect, or letterboxing (which reintroduces the margin). `check:lib` **888 → 890** (art === zone; 80 % + centred + floor-anchored).
    - **Then, on the owner's next look: print +10 %, tablet −10 % (→ 72 %), and the print BEHIND the altar.** `BACKGROUND_OVERSHOOT = 1.1` + a pure `overshoot()` that grows about the rect's centre (5 % overhang every side; the containment rule now carries one deliberate exception). `TABLET_SCALE` 0.8 → **0.72** (129×307 → 92.9×221.0). ⚠️ **The z-order was the real defect:** the print mounted *after* `home-shrine-base`, so an enlarged print painted **over the table** — a poster pasted on the altar. It now mounts before the offerings and the table, after the halo. ⚠️ **The board puts the print AFTER the table** (`1e`) — harmless while the group stopped at `y 528`, wrong once it fills `288..608`; the size change is the reason, recorded in the comment rather than silently reversed.
    - **Then: print −20 % and raised 10 %, tablet kept** (*"shrink the background decoration size by 20% and bring it up another 10%"*). ⚠️ **Two knobs, because they are two quantities in one sentence:** `BACKGROUND_OVERSHOOT` 1.1 → **0.88** (size) and a new `BACKGROUND_LIFT = 0.1` (height, 10 % of the print's own height, `lift()` beside `overshoot()`). Folding them into one 0.968 would have been a 12 % shrink wearing the owner's words. ⚠️ **Shrinking about the centre is not neutral:** the print's bottom rose clear of the table (~116 px) but its **top fell ~13 px** (`(352−281.6)/2 − 28.2 = −7` board) — worth saying out loud rather than letting the owner discover it.
    - **Then: another −20 %, with the top edge HELD** (*"maintain top center alignment but reduce the background decoration another 20%"*). `BACKGROUND_OVERSHOOT` 0.88 → **0.704**. ⚠️⚠️ **The anchor was the real work:** shrinking about the centre moved the top every time the number changed (the previous cut dropped it ~13 px while the body rose), so the print is now `hungFrom(zone, factor, topOffset)` — centred, with its top held at **`BACKGROUND_TOP_OFFSET = 0.028` of the ZONE's height**. ⚠️ **A fraction of the ZONE, never of the print**, or the top drifts on the next size change; `0.028` is *measured* (`35.2 − 28.16 = 8.96`, `8.96/320`), i.e. the top edge the previous instruction produced. ⚠️ `BACKGROUND_LIFT` is **deleted**, not zeroed — one way to place this print, not two that disagree. ✅ **On glass: the print's top row is 515 px before *and* after — pixel-identical — with width 308 → 246 (×0.80).** The containment gate keeps its rule universal by allowing the background a **declared top allowance** (exactly `BACKGROUND_TOP_OFFSET`) instead of skipping the slot; fault-tested three ways (overshoot 0.8, top 0.05, overshoot 1.1 — the last red via containment, proving the allowance did not neuter the side rule).
    - ⚠️ **Side effect to expect:** the backdrop is now shorter than the tablet, so the tablet's plinth stands on the table *below* the print's bottom edge (print ends `y 504`, table `588`). Correct arithmetic, but a look worth a second opinion.
    - **Then: +15 % (size), top still held** (*"Bring up the background decoration another 15%"*). `BACKGROUND_OVERSHOOT` 0.704 → **0.8096**; `BACKGROUND_TOP_OFFSET` unchanged. ⚠️ **Read as SIZE, not a raise** — chosen because *"maintain top center alignment"* is broken by exactly a raise. ✅ **On glass: top row 515 px before *and* after, width 246 → 282 = ×1.146.**
    - **And then the owner corrected that reading** (*"bring the whole background decoration box up 15% so the art is still top center aligned"*): it is a **TRANSLATION**. `BACKGROUND_RAISE = 0.15` (of the print's own height), applied *after* the alignment: `raise(hungFrom(zone, OVERSHOOT, TOP_OFFSET), RAISE)`. ⚠️ **The order is the meaning** — `hungFrom()` decides the alignment, `raise()` moves the whole box, so width and centring are untouched and *"still top center aligned"* holds by construction. ✅ **On glass: width 282 px identical before and after, top 515 → 443 = −72 against −71.1 predicted.**
    - **Then it was too high: −15 % and the lift reverted** (*"further reduce the size … by 15% and bring it down back 15% cos now its encroaching on the top banner"*). `BACKGROUND_OVERSHOOT` **0.68816**; **`BACKGROUND_RAISE` deleted** (reversing the lift), so `SLOT_ART.background` is a single `hungFrom()` again. ⚠️ **The revert is the fix, not the shrink:** the top returns to the alignment edge (`279.04`); −15 % size alone would have left it `38.86` board px high. ⚠️ **Diagnosis worth keeping: two vertical controls (an anchor AND a lift) fought over one edge, and the lift lost** — one control per edge is the rule. ✅ **On glass: top 443 → 515 px (−72, back on the edge), width 282 → 240 (×0.851), and the BOTTOM edge unmoved at `499.25` board px both ways** — the lift and the shrink are both 15 % of the same height, so the print shrank with its bottom pinned and the altar line stayed put.
    - ⚠️⚠️ **THE TRAP THAT MADE THIS EXPENSIVE: this worktree's Metro did NOT notice THIS turn's edit.** The device kept serving the previous bundle — the new screenshots were **byte-identical apart from the clock**, which `ImageChops.difference(...).getbbox()` proves in one line (`(110,35,598,58)` = the status bar and nothing else). ⚠️ **A "verified on glass" claim is only as good as the bundle**, and the tell is a diff, not a look. ✅ **The rule: after editing, restart Metro and prove the screenshot MOVED.** A `force-stop` + `am start` is not enough when the server predates the edit. ⚠️ **Grepping the bundle for an identifier is not a usable check** — dev bundles come back minified, so `BACKGROUND_OVERSHOOT` reads **0 hits while the code is present**; diff the *pixels*, not the JS. ⚠️ **And do not over-correct: the stale one was this turn's edit, not last turn's.** The pre-change shot measured the print at **209 board px = 1.1 × 190**, which is proof the earlier +10 % *had* reached the glass — the measurement is what distinguishes the two cases.
  - ✅ **TAP OUTSIDE TO LEAVE** (owner: *"Tapping outside of the customization options should return me to normal mode with the tablets and tablet controls"*). An **invisible full-board catcher** is painted FIRST inside the overlay, so the six zones sit above it — a slot tap opens its picker, never the exit — and the chip and the sheet paint after it, so both stay live. ⚠️ The catcher lives in the `altar` region, so the **CTA and tab bar paint above it**; that is why leaving the screen also resets the mode (on blur), otherwise navigating away and back would return to a screen still wearing zones. `check:lib` **885 → 887**, both assertions fault-tested red. Verified on glass: tapping the table area leaves customising and the ＋/tablet controls come back.
- **Session S79k · 2026-11-09 — 🖼️ under `SCRUM-204` (the customisation workstream; that ticket's own scope is the `equip_decoration` wiring) · THE DECORATION PRICES WERE A TRANSPOSITION: DOOR GODS and LANTERNS were swapped, and THE GATE AGREED WITH THE DEFECT. ⚠️ US$0.00 — no AI call.**
  - ⚠️ **`EN · 7b` was authoritative all along, and it states the pairing in its own layer NAMES:** `card · Door Gods cash = $1.49` / `points = 1,200 pts`, `card · Lanterns cash = $1.99` / `points = 1,600 pts`. `ZH · 7b` agrees (门神 $1.49 / 1,200 · 灯笼 $1.99 / 1,600). ⚠️ The first pass paired the four cards by their **POSITION** in the 2 × 2 grid and swapped the two that share a row — so the **lanterns charged 400 points too much** and the **door gods 400 too little**.
  - ⚠️⚠️ **`check:lib`'s `BOARD_DECOR_PRICES` was transcribed from the same wrong pass, so it PASSED over the defect** — *a table that restates its input cannot catch a transposition*. Corrected, plus **a new control: no two decorations may share a price pair**, so a swap necessarily changes which code carries which number. Fault-tested three ways — full transposition → **RED** · one row duplicated → **RED** (the price check **and** the new guard) · restored → **857 green**.
  - ✅ **Corrected in four places at once, because they are ONE decision:** `src/domain/catalogue.ts` · `supabase/seed.sql` · **new migration `20261109100000_decoration_price_swap`** (never an edit to the applied `20261108160000`) · the gate table.
  - ⚠️ **AND THE SEED WAS A SECOND, BIGGER DEFECT.** It inserted every decoration price as **NULL** *after* the migrations that priced them, so a fresh `supabase db reset` produced a database where **no decoration could be bought** (`purchase_item` → *"has no price yet"*, so `equip_decoration` was unreachable) while hosted could — ⚠️ and `pr3_verification.sql`'s *"an unpriced decoration fails loudly"* assertion **passed for a reason that did not exist in production**. The seed now carries the prices *and asserts them*; that test buys **Lanterns for 1,600** instead, with the NULL guard moved to its own fixture row.
  - ✅ **Proven with real calls:** local `db reset` → 800 / 1000 / 1200 / 1600 / 3000 → `pr3_verification.sql` green and **all 16 `supabase/tests` files green**; `db push` → hosted `migration list` shows `20261109100000` applied → **PostgREST read-back through an anonymous session: `door_gods 1200 · lanterns 1600`** (the temporary anon user was then removed with `delete_my_data`). `npm run check` **EXIT 0**.
- **Session S78 · 2026-11-07 — 📧 THE ACCOUNT'S EMAIL DELIVERY IS HALF-BUILT AND PROVEN END-TO-END LOCALLY: the two templates that carry `{{ .Token }}` now exist and BOTH roads complete (`SCRUM-215` · commit `d8b7e74` on `cline/b5206` — PR #79). ⚠️ US$0.00 — local stack only, no AI call.**
  - ⚠️ **THE ROOT CAUSE WAS TWO LOCAL FLAGS THAT HID THE WHOLE FLOW** (they were UNCOMMITTED, left by the previous session): `double_confirm_changes` was `true` — an **ANONYMOUS** user has no OLD address, so GoTrue answers **200**, writes a pending token and **sends NOTHING**; and `enable_confirmations` was `false` — GoTrue **auto-confirms**, so no mail is sent and `verifyOtp` can only ever fail. Both are now fixed and committed.
  - ⚠️ **AND THE SHIPPED TEMPLATES CARRY A LINK, NOT A CODE.** Measured on the stack: the default `email_change` body was *"Confirm your new email address"* → **one URL, no `{{ .Token }}`** — which the six-box code entry can never match. Two templates now surface the code: `supabase/templates/email_change.html` (sign-up road) · `magic_link.html` (sign-in road), wired in `supabase/config.toml`.
  - ✅ **PROVEN END-TO-END on the local stack (Mailpit), BOTH roads:** sign-up → `PUT /user` **200**, SAME user id (the in-place UPGRADE), `email_change_sent_at` set → email code **`915649`** → `verifyOtp(email_change)` **200**, session, **email confirmed**; sign-in → `POST /otp` **200** → email code **`323470`** → `verifyOtp(email)` **200**, session. `tsc` **0** · `npm run check` **EXIT 0** (framing 241 · lib 755 · copy 19 · sprite 9).
  - ✅ **Also pushed `20261107120000_wealth_bundle_composition.sql`** — hosted was still minting the `wealth_bundle` instead of its four contents.
  - ⚠️ **STILL BLOCKED ON HOSTED, and it is CONFIG ONLY — no code left:** ① a **custom SMTP** (the built-in mailer **refuses addresses that are not project-team members** and hard-caps at **`over_email_send_rate_limit`** — measured live: `POST /auth/v1/otp` to the owner's own address → **200**, a non-team alias → **429**); ② the SAME two template bodies pasted into **Dashboard → Authentication → Email Templates**; ③ **`double_confirm_changes = false`** on hosted. The owner has **Google Workspace SMTP** ready.
  - ⚠️ **The template copy is a DRAFT for PM review** — `SCRUM-217` owns the account strings, and these two are new copy.
  - 📄 **Runbook:** [[AppDesignConceptBoard/24-hosted-email-delivery-runbook|doc 24]] (the four Dashboard steps A→D, the Google Workspace SMTP routes, how to verify) · **the PM action is `SCRUM-222`** (🎯, in Sprint 3).
  - 🔜 **PLAN — NEXT SESSION, in order:** ① **the owner does `SCRUM-222`** — the four steps in **doc 24** (SMTP → paste the two templates → `Secure email change` OFF → raise the rate limit); ② **re-run the hosted flow to a REAL inbox** and mark `SCRUM-215`'s success path (⚠️ use a **fresh** address — `hajiwee94.11@gmail.com` is now taken by a test user, and that address correctly routes to **sign-in**); ③ **`SCRUM-217`** — the account + email-template **copy** wording (PM); ④ **`SCRUM-214(A)`** — the `FAMILY NAME` field; ⑤ **`SCRUM-219`** — `delete_my_data` must erase the email + the Play data-safety declaration. ⚠️ AI budget untouched this session (local stack only).


- **Session S67+13 · 2026-10-31 — 🎯 `SCRUM-144` ANSWERED (option A): the Book's empty-state copy is **SIGNED OFF**, **doc 15 §8 gains row `C18`**, and `check:copy` rule 4 now holds the two together (`check:copy` **15 → 30**). ✅ **`SCRUM-122` → `Done`** — so **Sprint 34 has no open work left**. ⚠️ US$0.00.**
  - ✅ **The decision**: the proposed wording ships **exactly as written** — ⚠️ **not one character changed**. What option A bought is that the strings moved from *"my proposal"* to *"the signed-off copy"*; ⚠️ **no generation, no device run, no EAS build.**
  - ✅ **`SCRUM-122` was parked `In Review` on precisely this answer** — its AC 3 says the copy is doc 15 §8's and *"do not invent the ZH string"*, and §8 had **no empty-state row** (C14 · C15 · C16 only). **C18** closes it, so the ticket is **`Done`**.
  - ⚠️ **The real defect was the INVISIBLE gap**: the AC pointed at §8, §8 had no row, and the only thing that noticed was a human reading a description. ⚠️ **A proposal no gate can see is one edit away from rot** — the next session re-derives the same question. So **`check:copy` rule 4** reads the Book's four keys back **out of doc 15 §8** and compares them **character for character, both locales**: `book_header`→C14 · `book_outside`→C15 · `book_window`→C16 · `book_empty`→**C18**.
  - ✅ **Fault-tested both directions**: delete the C18 row → **RED** (*"§8 carries no C18"*); change **one word** of the shipped EN → **RED** (*"its EN is C18's, character for character"*). ⚠️ **Restored byte-identically, proven by `sha256sum -c`** — not by eye.
  - ⚠️ **STATED SCOPE, not implied**: **four** keys against **four** rows — **not** a whole-table parity check. §8's rows carry **no key column**, so a row→key map for all 18 would be a guess dressed up as a gate. **The Book is where the gap actually happened**; another §8 row still needs its own assertion. ⚠️ And the rule parses **markdown italics**, so re-formatting that table is a gate-visible event rather than a silent skip.
  - ✅ **Sprint hygiene**: `144` was **already in sprint 34** (checked, not assumed), and the **in-flight-backlog audit returned empty** both before and after.

- **Session S67 wrap · 2026-10-25 — PR [#73](https://github.com/HAJIWEE/JossPaperAR/pull/73) opened against `main`** (branch `cline/59ca4`, **12 commits**). Sprint open items: **122 · 127 · 144 · 145**; in-flight-backlog gate **empty**. ⚠️ **`144` is the only thing blocking `122`, and `127` needs the owner's wording** — everything else in the session is either `Done` or verified on glass. AI spend **US$0.00**. *(→ ⏭ all four are now `Done`; see S67+13 above.)*

- **Session S67+12 · 2026-10-25 — 🐞 `SCRUM-145` (owner-found on glass): `/burn`'s "Throw again" button rendered but did nothing after a SECOND miss — and fixing it exposed TWO more defects (`check:throw` **47 → 55**). ⚠️ US$0.00 in AI spend; one EAS build.**
  - ⚠️ **THE ROOT CAUSE WAS A COUPLING, NOT A TYPO**: the **render gate** asked `!canThrow(throwNumber)` while the **handler** required `!canThrow(throwNumber + 1)`. `canThrow(n)` is `n < MAX_THROWS` (⚠️ asserted by `check:throw` §③ = *"is there room for another throw after throw n"*), so the two sites **agreed for the FIRST rethrow and disagreed for the SECOND** — visible, inert, and the player had **no way off the screen**. ⚠️ **The same class as `fireBoxTop` (§④): two correct-looking calls whose COUPLING was wrong.**
  - ✅ **THE FIX — ONE predicate, read by both**: `landedAction(outcome)` in `src/domain/throw.ts` → `'rethrow' | 'confirm' | 'rest'`. miss → `rethrow` while `canThrow(throwNumber)`; **hit → `confirm`, ALWAYS**.
  - ⚠️⚠️ **AND IT EXPOSED TWO MORE, BOTH FIXED — because leaving them would have made things WORSE:**
    1. ⚠️ **A HIT on the LAST throw could not be claimed** — `exhausted` included `spent` (`throwNumber >= MAX_THROWS`), so a third-throw hit rendered *"The offering rests."* with **no confirm**, and `confirm`'s own `canThrow` guard would have refused it anyway. **The award would have been LOST.** ⚠️ Unreachable only because the inert button blocked the third throw.
    2. ⚠️ **`rest` was a DEAD END** (text only, no button) — ⚠️ **already live** at the second miss. Now offers `common.done` → the shrine, the destination `/reward` already uses, **no new copy**.
  - ✅ **Gate `check:throw` §⑥, +8**: ⚠️ *a SECOND miss also offers a rethrow* (*the report*) · ⚠️ *a HIT on the last throw is confirmable* (*the masked one*) · ⚠️ *`spent` alone must never decide the action* · ⚠️ *a `rethrow` action IMPLIES `canThrow(throwNumber)`* (*the coupling*). **Fault-tested** — the original `+ 1` turns **exactly** the reported assertion red.
  - ⚠️ `tsc` caught a real typing error mid-fix (`/burn`'s `Preview` is not a `ThrowOutcome`) → `landedAction` takes a **structural** `LandedOutcome`.
  - ✅ **THE FIX IS ON THE DEVICE** — EAS `preview` build `b6786875` (from `0c1137a`) is installed on `HN…5386` (`lastUpdateTime` moved 15:01 → 17:56). ⚠️ **The FIRST `adb install` was REJECTED by the phone** (`INSTALL_FAILED_USER_RESTRICTED`) while the download had succeeded — so ⚠️ **a failed install can look like a finished one: confirm with `dumpsys package … lastUpdateTime`, never with the script's exit.** The retry went straight through.
  - ⏳ **`In Review`, not `Done`** — installed but **not yet glass-verified**: the pass needs a real ritual run (a capture + a Path C generation, ≈ US$0.09) **and two deliberate misses**.

- **Session S67+11 · 2026-10-25 — 🐞 `SCRUM-122` FIXED AND GATED (the Book's empty state had no copy, so it borrowed the window line), and a `preview` APK was built for an on-glass review of it and `SCRUM-127` (`check:lib` **409 → 416**). ⚠️ US$0.00 in AI spend; one EAS build.**
  - ✅ **The defect**: an empty Book rendered *"Showing the last month."* **twice** (as the Hint *and* the body) under an **unconditional** section title — a heading over nothing. ⚠️ **The cause was an ABSENCE, not a mistake**: the table held exactly three book keys and **no empty-state key existed**.
  - ✅ **The fix**: a new `book_empty` key, and the section title renders **only when there ARE entries** (above its list).
  - ⚠️ **THE STRUCTURAL HALF**: `bookView(entryCount, hasProblem)` → `problem | empty | list` in `src/lib/clan-roles.ts`, plus `showsBookSectionTitle(view)` — **pure, so both defects are assertable**. The same move as `SCRUM-127`'s `PREPARING_COPY`, for the same reason: *a defect nothing can read is a defect a gate cannot hold.*
  - ✅ **Gate — `check:lib` +7**: ⚠️ *an empty Book has its OWN body key — not the window line* · ⚠️ *an empty Book renders NO section title* · plus a positive control and the `with entries` control. **Fault-tested** (reverting to `book_window` → RED).
  - ⚠️ **AC 3 COULD NOT BE MET FROM THE TABLE — and the ticket predicted it.** It says the copy is **doc 15 §8's** and *"do not invent the ZH string"*; ⚠️ **§8 has no empty-state row** (C14 · C15 · C16 only). So the key ships as a **clearly-marked PROPOSAL**, **`SCRUM-144`** was filed as the **🎯 Decide:** ticket (**in the sprint**), and **`SCRUM-122` stays `In Review`**, as AC 3 requires.
  - ⏳ **On glass**: EAS `preview` build **`13007fa6`** — ⚠️ **the EAS `preview` environment carries both `EXPO_PUBLIC_SUPABASE_*` vars**, which is what makes a cloud APK work from a worktree that has no `.env`. Installed on `HN…5386` to review `/clan/book`'s empty state **and** `/preparing`'s new per-phase copy.
  - ✅ **ON GLASS (2026-10-25, `HN…5386`, APK from `be43d0e`, 139,399,865 B, `adb install -r` → Success).**
    - ✅ **`SCRUM-127` VERIFIED**: `/preparing` with no params renders **"The offering could not reach the shrine."** + **"Nothing has been used — your offering is safe."** + `Check again` — ⚠️ **and neither *"being prepared…"* nor *"cannot be prepared"* appears anywhere in the frame.** Option B is confirmed on the device. ⚠️ The `spent` phase was **not** exercised (it needs a genuinely unusable upload).
    - ✅ **`SCRUM-122` PARTIAL**: the **list** path renders with the window note **once** and the section title **above** six entries — AC 2's second half proven. ⚠️ **The EMPTY state was not seen**: it needs a clan with no offerings in 30 days and this device's clan has six — reaching it would mean **creating a test clan in the hosted DB**, which is residue and was **not** done.

- **Session S67+10 · 2026-10-25 — 🐞 `SCRUM-127` ANSWERED (OPTION B): the `/preparing` copy is per-phase, the mapping is now DATA, and the collision is an assertion (`check:slice` **36 → 44**). ⚠️ US$0.00 — no AI call, no device run.**
  - ✅ **The defect**: one screen showed **three contradictory claims at once** — a permanent *"being prepared…"* title, *"This offering cannot be prepared."*, and a *"Check again"* button — because `spent` and `offline` **shared one body key**. ⚠️ A photo that never left the phone was told its offering *"cannot be prepared"*.
  - ✅ **Option B shipped**: a new retriable body key **and** a **phase-aware title**. ⚠️ **`working` and `parked` legitimately KEEP the preparing title** — only the **failure** phases had to stop claiming it.
  - ⚠️ **THE STRUCTURAL HALF — the part worth keeping: the mapping is now DATA.** `PREPARING_COPY` in `src/domain/slice.ts`, a pure table of `titleKey · bodyKey · buttonKey · action` that the screen reads. ⚠️ **The ACTION is in the table too**, so the copy and what the button does cannot disagree.
  - ✅ **New gate — `check:slice` §4, 8 assertions**: ⚠️ **no two phases share a BODY key** (*the defect itself, as an assertion*) · ⚠️ **the failure phases never claim the offering is being prepared** (**option B, asserted**) · plus a **positive control** that a collision *is* detectable, and the control that `parked` **legitimately** claims the preparing title.
  - ⚠️⚠️ **AND THE FAULT TEST CAUGHT ME FIRST.** My first injection made the bodies **distinct** and the check correctly stayed **green** — **that is not the defect**. Injecting the real one (**both** phases on `ritual.cannotPrepare`) went **RED** (`3 bodies, 2 distinct`). ⚠️ **A fault test that does not reproduce the fault proves nothing.**
  - ⚠️ **`In Review`, NOT `Done`** — three new strings are a **DRAFT awaiting the owner's wording** (marked in `i18n.ts`; the 中文 reuses existing vocabulary — 制作 · 神龛 · 安然无恙).

- **Session S67+9 · 2026-10-25 — 🐞 `SCRUM-121` FIXED AND GATED: the join preview's raw placeholders, and the `check:copy` rule that should have caught them (`check:copy` **7 → 15**). ⚠️ US$0.00 — no AI call, no device run.**
  - ✅ **The defect**: `src/components/clan-join.tsx:129` called `t('clan_preview')` — a **three-placeholder message with no args** — so a player read `[MISSING "%{NAME}" VALUE] · …` **above the correct line**. ✅ **The fix removes the stray `<Label>`** (and the now-unused import), ⚠️ **inventing no copy** — doc 15 §8 owns the words, and the interpolated line below already carries the name and both counts. A ⚠️ comment marks the spot so it is not re-added.
  - ⚠️ **WHY EVERY GATE STAYED GREEN — the lesson worth keeping:** `check:copy` rule 2 asserts copy sits **inside `t()`**, and **this string does**. **The rule was satisfied by the exact thing that was broken: a gate that checks the wrapper cannot see a broken call.**
  - ✅ **New rule 3** — for every literal-key `t(key, …)` call the message's declared `%{…}` must be supplied: **both locales read** (the ZH message carries the same placeholders, so an `en`-only guard would pass a key that leaks in 中文), an **inline object checked key by key** (a partial object fails too). ⚠️ **Blind spots PRINTED, not implied**: **28** dynamic-key call sites listed as *NOT statically checkable*, and a check **fails if any `t()` is split across lines** — so the last blind spot is provably empty rather than assumed.
  - ✅ **FAULT-TESTED BOTH WAYS**: before the fix ✗ (`clan-join.tsx:129 … passes NO args`) · reverted ✗ (same line, same message) · after ✓ (`(0)`, and the literal-call count drops **153 → 152**). ⚠️ **It found exactly ONE such bug in the tree** — the other 152 literal-key call sites were already correct, so this was a **single leak, not a pattern**.
  - ⚠️ **Not seen on glass** — the repro needs a **valid clan code** (the preview renders only once a code resolves). ⚠️ **The gate is the stronger evidence**: fault-tested both ways, where a screenshot proves one frame of one screen.
  - ⚠️ `check:copy` **now imports `i18n.ts`** to read the table, so it needs `node_modules` — it already runs in CI's `app-checks` job *after* `npm ci`, and that job's comment now records why.

- **Session S67+8 · 2026-10-25 — 🧹 THE SPRINT'S To Do COLUMN REVIEWED: ONE CLOSED, FIVE MOVED TO THE BACKLOG, AND THE NEXT ITEM PICKED (`SCRUM-13` · `12` · `51` · `106` · `109` · `117` · `121` · `122` · `127`). ⚠️ US$0.00 — Jira plus one `adb` check.**
  - ✅ **`SCRUM-13` (the AR fire mechanic) → `Done`** — every mechanic it lists is built (`/burn` over the live camera · swipe-aim with the four bands in `domain/aim.ts` · `fire-art.tsx` · the rethrow cap), and its **AR framing was superseded by ADR-003**. ⚠️ Its one unbuilt line (*"test AR performance on different devices"*) belongs to **`SCRUM-51` / `SCRUM-109`**, which are tracked.
  - ⚠️ **`SCRUM-12` (GPS value system) is STALE, not merely unbuilt**: there is **no location code at all** (`grep` for `expo-location|geolocation|GPS|latitude|longitude` → nothing), and the mechanism it implies (`new_ground`, ×2.0) **already ships server-side** as a receipt flag — so it needs **re-scoping into one question**, not building. Filed 2026-09-23, before ADR-003 and the economy lock.
  - ⚠️ **`SCRUM-51` is now UNBLOCKED — both blockers cleared**: repo+CI ✅, and **the Tier-F floor device ✅** (`HN…5386`; `adb devices` sees it, verified 2026-10-25). ⚠️ **It is the only ticket that can record doc 14's A1–A7 verdicts** — ≥ 30 fps on Tier F · input→render ≤ 100 ms · no throttle in 5 min · ≤ 8 % battery per 10 min · aim bands · sunlight · sprite budget — and **those numbers have never been measured**. A FAIL reopens ADR-003.
  - ⚠️ **`SCRUM-106`'s SUBJECT MOVED.** It asks about the **six Penpot boards'** dialogs; `SCRUM-123` then shipped a **new component** measured *after* the 54 px fix. So the outstanding device question is now about **the shipped `ConfirmCard`** — which has never been seen on glass.
  - ⚠️ **`SCRUM-109` is two-thirds done**: phone ✅ · **AC 1 end-to-end ✅** (glass runs) · **AC 5 sprite ✅** — but ⚠️ **AC 4 (cold start ≤ 5 s · camera usable ≤ 7 s) is NOT measured**. Take it in **one session with `SCRUM-51`**, which is what the ticket itself asked for.
  - ✅ **`SCRUM-117`'s blocker cleared**: the billing migration needed a business account, and **`SCRUM-70` closed today** with the accounts confirmed working for payments. ⚠️ Time-sensitive — the **Play Console card must be on file *before* `SCRUM-110`** so the US$25 does not land on a personal card.
  - ✅ **`SCRUM-121` VERIFIED AND PICKED → `In Progress`.** `src/components/clan-join.tsx:129` calls `t('clan_preview')` with **no args** (a three-placeholder message) while the **correct** interpolated line sits at `:131`. The fix is **one line** and ⚠️ **invents no copy**; the valuable half is the **missing gate** — nothing asserts that a `t(key, …)` call supplies the placeholders its message declares, which is precisely why `check:copy` passed it.
  - 📌 **`SCRUM-122` and `SCRUM-127` stay in the sprint** (small, one copy answer away). **Five moved to the backlog** (`12` · `51` · `106` · `109` · `117`) — none was in flight, and the sprint must not claim work that is not. Sprint open items are now **exactly three**: `121` (In Progress) · `122` · `127`.

- **Session S67+7 · 2026-10-25 — 🎯 `SCRUM-140` ANSWERED (STAGED): **D NOW, A AFTER B11** — AND `SCRUM-123` CLOSES WITH ITS TWO CONFIRMS SPLIT OUT (`SCRUM-142` · `SCRUM-143`). ⚠️ US$0.00 — no AI call, no device run.**
  - **The owner's words:** *"for 140 before i get the duns and play console go with option d then A when i get the duns and play console setup"*. ✅ **Nothing is lost today** — **D** changes nothing, because the **MVP has no ads at all**; the ad revenue line simply stays **$0**.
  - ⚠️ **The gate is `SCRUM-76` (B11)** — the **D-U-N-S number and the Play Console organization account** — with **`SCRUM-110`** (the Play Console listing; the store fallback 404s today) as a **likely co-gate**, since an AdMob app must be **verifiable on a store**.
  - ✅ **Three tickets now carry what the answer defers, each with ONE gate:** **`SCRUM-142`** (AdMob + the reward confirm · ⏸ B11 + 141) · **`SCRUM-143`** (the store confirm · ⏸ a store screen) · **`SCRUM-141`** re-gated to B11 + 142 — and ⚠️ **141 is a prerequisite, not a follow-up**: without the grant a rewarded ad pays **nothing**.
  - ✅ **`SCRUM-123` → `Done`.** The card and the three migrated clan `Alert`s are delivered; the two confirms are split out. ⚠️ **And a record corrected:** `SCRUM-123` was described as *"blocked on the ad SDK"* and that was only **half** true — the **store** confirm needs a **screen**, not an SDK.

- **Session S67+6 · 2026-10-25 — ✅ `SCRUM-107` ANSWERED: THE AD-SDK READ IS DONE, AND IT FOUND A THIRD BLOCKER NOBODY HAD TRACKED (`SCRUM-123` · `SCRUM-140` · `SCRUM-141`). ⚠️ US$0.00 — web research only; no AI call, no device run.**
  - ⚠️ **Neither read said what the ticket expected.** **Unity LevelPlay** has the **widest** publisher controls — but its **Ad Quality rules engine only NOTIFIES** (*"you'll be notified by email (once daily)"*), it does **not** block; Ad Review is **impression-gated** (*"not yet eligible for review"*); and Age designation does **not** auto-set the age limits. **Meta Audience Network** has **no publisher controls to read at all** — its docs cover **app bidding only**, and ⚠️ **the earlier 404 was a URL MOVE**, so **FAN is a demand source, not an SDK candidate**.
  - ⚠️ **THE DECIDING FACTOR WAS NOT IN THE TICKET'S QUESTIONS:** this app is **Expo/CNG — no `ios/`/`android/` dirs, and a rule against hand-editing native projects** — and **only AdMob ships a config plugin** (the library calls it *the recommended install for Expo*); LevelPlay and AppLovin MAX document **no Expo path at all**. ⚠️ AdMob's prerequisites are **met** (RN **0.86.3** ≥ 0.86.0 ✅ · New Architecture · iOS 15.1 · minSdk 24) — ⚠️ **but Expo Go cannot run it: wiring ads needs a development build.**
  - ⚠️ **Two dated corrections found on the way:** **AdMob removed `Consumer Loans` (with `Downloadable Utilities` and `Astrology & Esoteric`) on 2026-10-23**, so `loans` now has **no category on any network** (doc 21 §8 item 4 → RESOLVED); and **consent no longer separates the candidates**, because **LevelPlay consumes Google UMP too** — voiding doc 21 §4.4's tie-breaker.
  - ⚠️⚠️ **AND A THIRD BLOCKER ON `SCRUM-123` WAS UNTRACKED.** The reward confirm pays **+1 photo for watching an ad**, and that payout has **no server-side path** (no grant RPC, no `sign_in_grants`, `funding_source` still a planned column) — deferred to beta citing **`SCRUM-18`, which is `Done`**, so nothing open owned it. ✅ **Filed `SCRUM-141`** (split out, not cut): the schema is already ready (`ledger_type`/`acquired_via` both carry `'grant'`) and the invariant is named — the ad credit **must** be a `grant`, never an `award`.
  - 📌 **Filed `SCRUM-140`** — 🎯 **Decide: the ad SDK**, recommending **AdMob** (option A: one network at v1, mediation later), **in the sprint**. **`SCRUM-107` → `Done`**; **`SCRUM-123` stays `In Review`**, its remainder now **three dependencies**. ⚠️ **Doc 21 gained §4.3/§4.3b/§4.3c and deliberately NO new gate** — vendor facts are per-country and mutable, which the **2-day-old** removal proved.

- **Session S67+5 · 2026-10-25 — 🎯 `SCRUM-137` ANSWERED (OPTION B): THE LAST TWO CONFIRM COPY SETS ARE DRAFTED FROM THE BOARDS, AND THE COPY WAS NEVER THE ONLY BLOCKER (`SCRUM-123`). ⚠️ US$0.00 — no AI call, no device run.**
  - ✅ **The owner chose option B** — *"a proposed draft is written and the owner edits it. Faster, and the draft is a starting point rather than a commitment."* — so the deliverable is **copy, not code**, and it now sits on **`SCRUM-137`** for review.
  - ✅ **THE DRAFT WAS READ OFF THE PENPOT BOARDS, NOT INVENTED.** `5b Reward / one more offering` carries *"Watch to prepare one more offering."* / 观看以再备一份供品。 with its body (*"A short video unlocks one extra photo. Always after the ritual — never during."* / 一段短视频，多一次拍照供品。仅在仪式之后 — 绝不在仪式之中。) and both labels (`▶ Watch` · `No thanks` / `▶ 观看` · `不用了`); `9b Buy offerings · confirm` carries *"Confirm — Wealth Bundle"* / 确认 — 财富套装 with `Buy with Google Play` / 通过 Google Play 购买 and `Cancel` / 取消. ⚠️ **The reward TITLE is double-signed-off** — it is also verbatim in `doc 10`'s UX-copy table (the ad-gated offer row). ✅ The board ZH is already **Simplified**, so it matches the shipped table without a SCRUM-95 pass.
  - ⚠️ **ONE SLOT GENUINELY NEEDS THE OWNER: the store's BODY is a WIRE ANNOTATION and says so** — *"IAP sheet = placeholder in this wire."* / *"（示意：内购表单占位。）"*. The draft proposes the shipping form with that parenthetical dropped, and **marks it as a proposal** rather than quoting it as copy.
  - ⚠️⚠️ **THE FINDING WORTH MORE THAN THE DRAFT: the words do NOT unblock the wiring.** ① **The store confirm has NO SURFACE** — `src/app/` has no store route; the offerings are data only (`src/domain/catalogue.ts`), so there is nothing to mount the card on. ② **The reward confirm IS the ad-gated offer** (`doc 10`: *"Ad-gated offer (opt-in, post-ritual)"*, `+1 photo`) and the ad SDK is **unchosen** — **`SCRUM-107`**, deferred by **ADR-008** — so a `▶ Watch` confirm today renders a button that **cannot watch anything**. ⚠️ **So `SCRUM-137` is `In Review`, not `Done`** (option B makes the owner's edit the last step), and **`SCRUM-123` stays `In Review`**: its card and the three clan migrations are delivered; the last two confirms wait on copy **and** their surfaces.
  - ⚠️ **Three questions went back with the draft:** which wallet the store confirm names (the ticket said "jade", but the board's confirm is the **cash** path and the board note says the store takes **cash OR store points** — so the points path has no confirm on the board); whether the `▶` glyph ships (the `zoom` numerals precedent); and the store's inconsistent wallet vocabulary (board 商店积分 / 积分 · shipped table 功德点 · `doc 10` three wallets).

  - ✅ **THEN THE OWNER APPROVED THE DRAFT AND THE COPY LANDED** (`src/lib/i18n.ts`, **both** locales): `reward.oneMoreTitle/Body/Watch/Decline` + `store.buyConfirmTitle/Body/WithPlay/Cancel`, with `%{item}` / `%{price}` on the store pair (`OFFERINGS[].name` through `localized()`, so the five items need no per-item string). ⚠️ **PROVED WITH A REAL CALL, NOT BY READING THE DIFF**: a throwaway script resolved **all 8 keys in BOTH locales** with interpolation (`Confirm — Wealth Bundle` / 确认 — 财富套装); `npm run check` **EXIT 0** (397 lib · 238 framing · 74 pathc · 34 ADR · 7 copy · 9 sprite) and `npx tsc --noEmit` **0**. ⚠️ **The log carries TWO `✗` lines — both are DELIBERATE negative controls** (*"DELIBERATE WRONG BELIEF — must FAIL"*), which is why the **exit code**, not a `grep` for the glyph, is what proves the suite. The assertions covering the new keys are `✓ EN and 中文 still define the same key set` and `✓ every message RESOLVES in both locales`.
  - ⚠️ **STILL NOT WIRED, DELIBERATELY — AND NOW FOR A SECOND REASON.** The copy was the ticket's blocker but never the only one: **both confirms' ACTIONS are missing too.** `grep -rn 'purchase|redeem|spend' src/app src/lib` finds **only prose** — there is **no client purchase path at all** — and `src/app/` has no store route, so the store confirm has nothing to confirm and nothing to mount on; the reward confirm's action is the ad-gated offer, whose SDK is unchosen. Shipping the strings is what makes the wiring *"a few lines once the words exist"*; wiring it today would ship a `▶ Watch` button that cannot watch anything. ✅ **`SCRUM-137` → `Done`** (its ask was the strings, and they exist); **`SCRUM-123` stays `In Review`** — card + three clan migrations delivered, the last two confirms waiting on their **surfaces**. ⚠️ **Two questions stay open for whenever the store screen is built:** which wallet that confirm names (the board's is the cash path; the points path has no confirm on the board) and the store's inconsistent wallet vocabulary.
- **Session S67+5 · 2026-10-24 — ✅ ALL FOUR PRs MERGED (`#68`–`#71`), `main` IS `b0d1256`, AND THE THREE BUILT TICKETS ARE SETTLED: `SCRUM-132` and `SCRUM-126` CLOSED `Done`, `SCRUM-123` HELD `In Review` ON A COPY DECISION THAT NOW HAS ITS OWN TICKET (`SCRUM-137`). ⚠️ US$0.00 in AI spend — no fal.ai call this session.**
  - 🔒 **THE MERGED TREE WAS RE-VERIFIED, NOT ASSUMED — the project's standing lesson.** ⚠️ **A merge commit is never the head CI ran on**, so `b0d1256` was checked independently: `tsc` **0** · `npm run check` **exit 0** (20 suites) · `check:sql` **25** migrations sound. ⚠️ **And one number proves the merge COMBINED rather than clobbered:** `check:framing` reads **238** = **217** base **+ 3** from `SCRUM-123` **+ 18** from `SCRUM-132` — had either branch silently won, it would read 220 or 235.
  - ✅ **`SCRUM-132` → `Done`** (PR #71 · checks **3/3**). ⚠️ **The closing evidence is the GLASS RUN, not the merge:** `zoom_ceiling: device max=10 (native said 10)`, `source: 'device'`, and **dragging the strip to the far right reads `10×`, not `8×`** — the measured ceiling reaching the **UI**, not just the log. ⚠️ **So the defect is now measured, not theoretical:** this device is **10×**, so the old label read **`8×` at a true `10×`** — **under-stating the zoom by 20 %**, on a screen where the label *is* the affordance. ⚠️ **iOS stays written-but-UNMEASURED** — one device, and it is Android.
  - ✅ **`SCRUM-126` → `Done`** (PR #70 · checks **3/3**). ⚠️ **The closing evidence is the TEST, not the merge:** **13 assertions green** after `db reset` applied the migration, **fault-tested** (`if exists` → `if not exists` turns **R2 red**), and the schedule **verified present in `cron.job`** beside `weekly-roll`.
  - ⚠️ **`SCRUM-123` IS DELIBERATELY *NOT* CLOSED — the rule working, not an omission.** Its ask is **half delivered**: the card and the three clan `Alert`s are merged, but the **reward and store confirms need NEW signed-off bilingual strings** that exist in **neither locale**. ⚠️ **Per the project rule, a decision that lives only in a comment will not be answered — so it now has a ticket: `SCRUM-137`** (`🎯 Decide:`, labels `decision · pm-action · copy`). ⚠️ **And it had to be put in the sprint EXPLICITLY: the create returned `customfield_10020: null`** — the documented trap firing live, because a newly created issue is **not** in the sprint, and only the **read-back** proves it now is. ✅ **`SCRUM-137` names `SCRUM-127` as sharing the same blocker — two tickets now wait on ONE bilingual copy pass.**
  - ⚠️ **`Sprint 2` re-derived again: it carries THIRTEEN open tickets** — not the twenty-two the docs claimed, and not the fourteen of an hour earlier, because `SCRUM-126` and `SCRUM-132` have since closed and `SCRUM-137` has joined. ✅ **Read it from the JQL, never by arithmetic** — that line's own instruction.

  - ⚠️ **ONE COMMIT MISSED THE MERGE — caught by asking, not by luck.** `cline/a5bac` reported **not merged** despite PR #68 having landed, because `004eb0e` (the `SCRUM-88` deferral docs) was **pushed after the merge**. It is re-applied as `cline/docs-88` → **PR #72**. ⚠️ **The lesson: a merged PR is not proof the branch is on `main` — `git merge-base --is-ancestor` is.**

- **Session S67+4 · 2026-10-24 — ✅ THE THREE PM-ANSWERED TICKETS BUILT: `SCRUM-132` (the real zoom ceiling, natively) · `SCRUM-123` (the designed confirm card, half) · `SCRUM-126` (the stale-job sweep, done). ⚠️ US$0.00 in AI spend — no fal.ai call; one EAS dev build was made.**
  - 🎯 **`SCRUM-132` → option C, read the real zoom range natively — BUILT, and THE GLASS RUN FOUND A BUG NO GATE COULD.** A local Expo module (`modules/zoom-range`) exposes `maxZoomRatio`: **Android** reads Camera2's `CONTROL_ZOOM_RATIO_RANGE` — the same characteristic **CameraX** derives `maxZoomRatio` from (`ExpoCameraView.kt:649`) — and **iOS** reads the back camera's `activeFormat.videoMaxZoomFactor`, the format the LIVE session committed. The ceiling is threaded into **every** derivation in `capture.tsx` and read on `onCameraReady`, because on iOS the value only exists once a session has committed. ⚠️ **The assumed constant does NOT go away**: a local module is **absent in Expo Go**, so the resolver returns the documented constant AND reports `source: 'assumed'` — a silent fallback would reproduce the exact defect the ticket exists to fix. `check:framing` **217 → 235**, fault-tested **four** ways. ⚠️ **AND ON GLASS IT ANSWERED `Received 1 arguments, but 0 was expected`** — the Kotlin `AsyncFunction` declared **no parameter** while the Swift one declared `(position: String?)`. **The fallback did its job** (`zoom_ceiling_failed` logged, the assumed ceiling used, the app kept working), the fix is **`a959856`**, and a new check now asserts **both native modules declare the SAME argument** — the cross-language signature `tsc` is structurally blind to. ⚠️ **AND IT IS NOW VERIFIED ON GLASS** (`a959856`, rebuilt APK): Metro logged **`zoom_ceiling: device max=10 (native said 10)`** — `source: 'device'`, not `'assumed'` — and **dragging the strip to the far right reads `10×`, not `8×`**, which is the proof the measured value reaches the **UI** and not only the log. ⚠️ **So the defect is measurable, not theoretical**: this device's real maximum is **10×**, so before this change the far-right label read **`8×` while the camera was actually at `10×`** — the label **under-stated the zoom by 20 %**. ⚠️ **iOS is still unmeasured** (one device, Android) and is recorded as written-but-unmeasured.
  - ⚠️ **`SCRUM-123` → option A, the designed modal card — HALF BUILT, and the other half is blocked on COPY, not code.** The card was **measured off the Penpot boards** (read through the plugin, shape by shape, from `EN · 9b Buy offerings · confirm`): card 350 × 284 r16 `#f5f0e8`, paddings **16 h / 24 top / 20 bottom**, title 17/700 `#2b2420`, body 12.5/400 `#5a5048`, primary 56 tall r18 `#c23b22` with a `#fff8e8` 17/700 label, cancel 13/400 `#4a463f`, scrim `#1a1512` @ **50 %** — the `#88837d` the SCRUM-104 record names. ⚠️ **The 20 px bottom padding is load-bearing**: it is exactly what SCRUM-104 fixed so the cancel label sits ON the card instead of escaping onto the scrim at 2.50:1. The **three clan `Alert`s** now route through **one** `pending` slot and **one** mount point, and it is `Modal` rather than an overlay so Android's **BACK** dismisses the card instead of falling through to the screen behind it. ⚠️ **Two deviations, both documented**: the title/body hexes are **NOT tokens**, so `penpot-pairs.json` cannot cover them and `check:lib` §17 **computes** their contrast instead; and the cancel keeps a **44 dp TOUCH target** though its label is 20. `check:lib` **388 → 397** · `check:framing` **217 → 220**, fault-tested **four** ways. ⚠️ **The reward + store confirms need NEW signed-off bilingual strings** — neither exists in `i18n.ts`, the same reason `SCRUM-127` is unbuildable — so the card is built to carry them (`run` is a thunk) and they need the board copy, not more code.
  - ✅ **`SCRUM-126` → the owner's *“C and D, do not requeue”* was QUERIED, not guessed, and the answer is `C only`: pure detection — DONE.** `reconcile_stale_cartoonize_jobs()` marks a stale `running` row **`styled`** when the styled object EXISTS (the paid sprite is recovered) and **leaves it alone** when it does not. ⚠️ **Never requeued** (no second ≈US$0.09) and **never `failed`** (never discards a paid sprite); the signal is the styled-object existence check, which resolves the one ambiguity A and B each *guess* at. ⚠️ **The residual is stated, not hidden**: a genuinely-dead row stays `running` for ever and that offering is unusable — what the policy guarantees is that **no money is lost in either direction**. ⚠️ **`pg_cron` was ALREADY ENABLED** by the league roll — the ticket's *“deliberately not enabled”* went stale the day that shipped — and the new job registers alongside `weekly-roll` (verified in `cron.job`). ⚠️ **The anchor is `created_at`**, because `cartoonize_jobs` has **no `updated_at` trigger** so a running row's `updated_at` is still the INSERT default. ⚠️ **`cost_micros` is left NULL** on a recovered row rather than inventing a figure: the run spent, the row that recorded the amount is the one that was lost. **13 assertions green**, **fault-tested** (`if exists` → `if not exists` turns **R2 red**), and the fixture carries **four** rows on purpose so *“recovers everything”* and *“leaves everything alone”* cannot both pass. ⚠️ **A harness trap recorded**: `storage.objects`' `protect_delete` trigger refuses direct deletes, so the fixture uses **session-scoped** `set session_replication_role = replica` (not `SET LOCAL` — it does not survive across statements here) and **restores it at the foot of the file**.
  - ⏸️ **`SCRUM-88` WAS DEFERRED OUT OF SPRINT 2 — the owner's call, 2026-10-24, because the Play Console needs a D-U-N-S number that will not arrive until END NOVEMBER.** ⚠️ **The STATUS had to move with the sprint, not just the sprint:** the project rule is that work **in flight** must be in a sprint, so a ticket cannot be `In Progress` *and* out of one — `SCRUM-88` went **`In Progress` → `To Do`** and sprint → **backlog**, with `customfield_10020` empty **verified by READ-BACK**, not by trusting the write. ⚠️ **A conflict with the project's own records, kept rather than smoothed over:** `follow-up-items.md` had `SCRUM-88` **deliberately NOT flagged** as D-U-N-S-blocked, on the reasoning that the device run uses a **dev build, not a store install**. **Both records stand** — and the deferral is recorded as the owner's **judgement** rather than a hard blocker, because on the dev-build reasoning the ticket *could* have been run on the phone. ✅ **The re-derivation that came with it: Sprint 2 carries FOURTEEN open tickets, not the twenty-two the docs claimed** — and **`SCRUM-108` / `SCRUM-110` are in the BACKLOG**, so `SCRUM-88` was the **only** ticket in the whole D-U-N-S chain that was both in flight *and* committed to a sprint.
  - 📌 **THREE PRs are open and each is independently reviewable: #68 (docs) · #69 (`SCRUM-123`) · #70 (`SCRUM-126`)**; `SCRUM-132` sits on `cline/scrum-132` awaiting the rebuilt APK. ⚠️ **A worktree lesson, learned the hard way**: `git checkout -- <file>` reverts **ALL** uncommitted changes to that file, not just the one a fault test made — it wiped `capture.tsx`'s wiring, and **the gate going red is what caught it**. **Commit before fault-testing, or back the file up with `cp`.**



- **Session S67+3 · 2026-10-24 — ✅ FOUR PM DECISIONS ANSWERED, AND ONE OF THEM WAS ALREADY BUILT (`SCRUM-123` · `126` · `130` · `132`). ⚠️ US$0.00.**
  - 🎯 **The owner answered all four, and three chose the expensive option their ticket had recommended against** — recorded faithfully, with the costs each had priced marked **accepted**. ⚠️ **Every answer was checked against the CODE before being written down** — recording “build X” when X already ships is worse than recording nothing.
  - ✅ **`SCRUM-130` → option B (a true masked selection) — ALREADY BUILT, so it is CLOSED `Done`.** ⚠️ **The ticket's cost estimate was wrong and is corrected:** B is defined there as *“a NEW NATIVE DEPENDENCY”* (`react-native-view-shot` / `@shopify/react-native-skia`) — **neither is installed**, because the rasterizer already on hand is **`react-native-svg` 15.15.4** via `Svg.toDataURL()`. **B's outcome came for free**, verified on glass in S65. ⚠️ This also closes the *“answered while still `To Do`”* inconsistency S67+2 flagged.
  - ⚠️ **`SCRUM-132` → option ③, read the real zoom range natively. NOT built** — `src/lib/zoom.ts:83` still reads `ASSUMED_MAX_ZOOM_RATIO = 8`. The ticket recommended A; the owner judged the stops a product feature, so **native work + a dev build for every tester + a dependency we own are accepted**.
  - ⚠️ **`SCRUM-123` → option A, the designed modal card. NOT built** — `reward.tsx` still has *“no confirm of any kind”* and *“Leave this clan”* still renders the platform dialog. The ticket recommended C (the split); the full route is accepted (**~6 surfaces**, both locales, a `penpot-pairs` re-derivation). **This unblocks `SCRUM-106`'s glass half.**
  - ⚠️ **`SCRUM-126` → *“C and D, do not requeue”* was ambiguous (C is a detector, D is “ship nothing”), so it was QUERIED rather than guessed — the answer is `C only`, a PURE-DETECTION sweep.** Mark `running → styled` **when the styled object exists**; otherwise **leave the row untouched**: **no requeue (never re-spends ≈US$0.09) and no `failed` write (never discards a paid sprite).** ⚠️ **The residual:** a genuinely-dead row **stays `running` for ever** and that offering is unusable. **Build-ready; needs `pg_cron` enabled.**

- **Session S67+2 · 2026-10-24 — ✅ SEVEN TICKETS CLOSED `Done` AFTER THE MERGES (`SCRUM-92` · `128` · `129` · `131` · `133` · `134` · `135`), AND ONE PM DECISION TICKET CREATED (`SCRUM-136`). ⚠️ US$0.00 — no AI call, no device run.**
  - 🔒 **THE MERGE MOVED NO TICKET — the board was understating what had shipped.** All six had their code on `main` (`--is-ancestor` against `origin/main`), and the **merged tree** was re-verified independently (`npm run check` **exit 0**, `tsc` **0**) — ⚠️ **necessary, because the merge commits `51c2016` / `5345d09` were never the head CI ran on** (CI tested `65f4794`).
  - ✅ **Closed against each ticket's OWN evidence, not as a batch:** `SCRUM-134` (merged · orchestrator **v9** · the glass run's own selection log) · `SCRUM-135` (merged · full-screen on glass, re-confirmed in the same run) · `SCRUM-131` (PR #62 · device run S64) · `SCRUM-128` (PR #61 · verified on glass) · `SCRUM-129` (**ADR-002 Amendment 2**, re-proved today: **alpha 0 at all four corners, 80.9 % transparent**) · `SCRUM-92` (**AC 6 was the only gap** — *“the phone has not arrived”*; it has arrived, and **AC 5 is resolved by `SCRUM-95`, which is `Done`**).
  - ⚠️ **`SCRUM-133` exposed a real gap, and it is now `Done` — closed by the OWNER.** Its four asks are built, merged and verified on glass; the one thing left was its **open owner question** — whether the hint chip belongs on *both* hints or only the bottom one — which lived **only in the ticket description, with no ticket carrying it**. Per the rule *PM decisions go to Jira, never just a comment or a doc*, **`SCRUM-136`** was created (`🎯 Decide:`, labels `decision · pm-action · ui`, Sprint 2 **id 34 read live**). ⚠️ **The owner then verified the cosmetics on glass themselves and moved `SCRUM-133` to `Done`** — the build ticket is closed by the person whose call it was, and **`SCRUM-136` is the surviving record of the chip question** — ⚠️ **which was closed `Done` BEFORE the answer was recorded**, a contradiction that was **flagged rather than assumed** (reopening it *or* guessing A would each have been a unilateral change to a PM decision). ✅ **The owner has now confirmed the answer is A: keep the chip on both hints** — the shipped state, **no code change** — so the ticket is legitimately `Done`, the board and the record now agree, and **nothing is built or reverted**.
  - ⚠️ **Two stale claims recorded, not silently rewritten — and both are now closed out.** `SCRUM-133`'s description still says *“NOT verified on glass”* (S66 superseded it); ⚠️ **that line is deliberately LEFT in the description** — it is the record of what was known *at build time*, and **the correction is a dated comment on the ticket**, because editing it would erase the fact that the verification came **later**. And the docs' claim that **`SCRUM-130`** was *“answered”* while the ticket still read `To Do` is **resolved: `SCRUM-130` is now `Done`**.

- **Session S67+1 · 2026-10-24 — ✅ PR #67 INDEPENDENTLY VERIFIED AND MADE MERGE-READY: the gates re-run and FAULT-TESTED, ONE ADR DEFECT FOUND AND FIXED, and CI REPAIRED. `SCRUM-134` · `SCRUM-135` · ⚠️ US$0.00 — no AI call, no device run.**
  - 🔒 **THE GATES WERE RE-RUN, NOT TRUSTED FROM THE PR BODY.** `tsc` **0** · `npm run check` **exit 0**, 20 suites · `check:pathc` **74** and `check:framing` **217** — both exactly as claimed · `check:adrs` **34/34**. **Fault-tested independently of the ticket's own claim:** `pathc.ts` → `stylePrompt(objects)` (the array form returning) → **2 of 74 RED**; `burn.tsx` → a bare `<CameraView` → **2 of 217 RED**. ⚠️ The ticket cites **3 red** for the `/burn` break; it restores `style={absoluteFill}` **as well as** the component, and I swapped only the component — so **2 is the expected count for my break, not a discrepancy.**
  - ⚠️ **THE ONE DEFECT FOUND WAS IN THE ADR ITSELF — `ADR-002` Amendment 3 documented the REJECTED WEIGHT SET.** Its table still read `stated 0.5 / order 0.4 / count 0.1` — the set the ticket says a smoke test **disproved** with a **dead tie (0.650 vs 0.650)** — and it never recorded the revision. `next-ai-context.md`, `follow-up-items.md` and doc 19 §12.40 **all already carried `0.6 / 0.35 / 0.05`**, so the ADR was the **only** stale one — and ⚠️ **`check:adrs` validates status agreement, not numbers, so no gate could see it.** Corrected in **`c7c6444`**, with the dead-tie revision recorded in the ADR. ⚠️ **Left alone deliberately:** the Guards section headlines `check:pathc 48 → 72` where the suite reports **74** (its parenthetical does give 74) — I could not reconstruct which three fault-tests were the extra ones without **inventing** them.
  - ⚠️ **AND CI WENT RED FOR A REASON THAT HAD NOTHING TO DO WITH THE CHANGE — the third occurrence of the `expo-doctor` patch-drift class.** `App checks (typecheck · expo-doctor)` failed on a **docs-only** commit (`c7c6444`, one markdown file) having **passed on the same PR on 2026-10-19**: `expo` expected `~57.0.31`/found `57.0.30`, `expo-router` expected `~57.0.29`/found `57.0.28`. **Remedy as documented, two commands, no investigation** — `npx expo install --fix` → `check:doctor` **21/21** (was 20/21) → `npm run check` exit 0 · `tsc` 0. Fixed in **`b7ffdb2`**; **all 3 CI checks green** and the PR is **`mergeable_state: clean`**. ⚠️ **Correction to the recorded shape of that fix:** this occurrence moved **`package.json`** as well as the lockfile (the declared ranges went `~57.0.30 → ~57.0.31` and `~57.0.28 → ~57.0.29`), whereas `48f0865` touched **only** `package-lock.json` — so *"commit the lockfile"* is the **usual** shape, not the guaranteed one. Recorded on **`SCRUM-120`**.
  - ✅ **AND THE DEPLOY IS DONE — the "one command from the owner" was NOT needed, and the note that said so was WRONG.** The `89ebb` worktree **is** authenticated (`npx supabase projects list` succeeded; the token is simply not in `~/.supabase/access-token` or `~/.config/supabase/`, so a *file listing* looked like "no token" — **absence of a file is not absence of a credential**). `npx supabase functions deploy cartoonize-orchestrator --project-ref yercgevebxvtzkgctfai --use-api` ran and **succeeded**: **version 8 → 9**, `updated_at` **2026-10-18 02:07 UTC → 2026-10-24 05:46 UTC**, bundle hash **`a7db5d46…` → `f85d7d7f…`**, **`verify_jwt` still `true`**. ⚠️ **`--use-api` handles multi-file** — it uploaded `index.ts` **plus all four `_shared/*` dependencies**, so the earlier "single file or a pre-built zip" reasoning was a **non-problem**. ✅ **AND THE GLASS RUN IS DONE TOO — the last open item on `SCRUM-134`.** The full ritual ran on `25128PC17G` (Android 16, 720 × 1600 @ 320 dpi) in Expo Go against the **hosted** project with a **real** Path C generation, and the deployed orchestrator's **own log** recorded `subject: "Glass" (0.41) chosen from 3 detected — "Glass" 0.41, "Spoon" 0.33, "Computer Mouse" 0.26` — a probability distribution summing to **1.00**, argmax rendered. The stored sprite (`styled/…d399f504….webp`, **39,578 B**, **1408 × 768 RGBA WebP**) shows **ONE** object — a low-poly glass — with **alpha 0 at all four corners** and **80.9 % of pixels fully transparent**, and **neither** the spoon **nor** the "Computer Mouse" (the transparent-cased circuit board) present. Job `cb6771c9-…`: `styled` · **91,000 micros** · **15,351 ms** · **0 retries**. Ritual completed end to end: `Devout ±17.73 px` → **600 tribute**, Balance 600. ⚠️ The photo deliberately held **three** candidate objects, because a one-object scene would not have exercised the selection stage at all.

- **Session S68 · 2026-10-19 — 📷 THE CAMERA OVERLAY RENDERED AS A SQUARE: `expo-camera` LATCHES ITS OWN MEASURE, and the JS layout was never wrong. Reproduced, fixed, verified 6/6 on glass. `SCRUM-135` · ⚠️ US$0.00 — client-only, every device run in `demo=1`.**
  - 🎯 **THE OWNER'S REPORT, AND THE THING IT TURNED OUT TO BE.** *"the camera overlay would only take up half the screen with the controls still taking the full screen. Its not always replicable."* On `/burn` the preview was a **720 × 720 px SQUARE** — **360 × 360 dp** on a 360 × 800 dp screen — with the controls over the full screen and **pure black** below. ⚠️ **This is the S66 finding that could not be filed** (the Jira connector had answered *"the Cline account changed, start a new session"* mid-run) — now **`SCRUM-135`**, with the reproduction *and* the fix.
  - ⚠️ **"NOT ALWAYS REPLICABLE" WAS REALLY "DEPENDS HOW YOU ENTER THE SCREEN".** Measured on `HN…5386` / **25128PC17G · Android 16 / SDK 36 · 720 × 1600 px @ 320 dpi**, Expo Go 57.0.9: a **direct deep link** to `/burn` measured **FULL 12/12**, while the **real flow** (`capture → shutter → crop → preparing → burn`) measured **CLIPPED at exactly `y = 720` — 2/2**. ⚠️ **And the FIRST detector was wrong:** it looked for rows with high colour variety, but the **offering itself is camera content**, so its box below the clip kept the reading alive and reported FULL on a clipped screen. The working detector reads the **left 60 px strip**, which carries no overlay. *A detector that can be fooled by the thing it is measuring is not a detector.*
  - 🔬 **THE MECHANISM — A MEASURE LATCH INSIDE `expo-camera`, NOT A LAYOUT BUG.** `ExpoCameraView.onMeasure` resolves its size **from its child `PreviewView`** (`resolveSize(previewView.measuredHeight, heightMeasureSpec)` — `h` under EXACTLY, `min(x,h)` under **AT_MOST**), and its `init` installs a `setOnHierarchyChangeListener` that **re-measures and re-lays the PreviewView with EXACTLY specs taken from the parent's own `measuredWidth/measuredHeight`** the moment CameraX adds its SurfaceView. So a first pass whose height spec is not EXACT **latches the PreviewView to the child's own square** — and nothing re-lays it, because the parent's bounds never change again and `onLayout`'s `if (width != lastWidth || height != lastHeight)` guard therefore never fires. ⚠️ **A one-line probe settled it:** forcing `/burn`'s root background to **magenta** left **no magenta anywhere on screen** — so the black is the **camera view's own background over a FULL-SCREEN view**: the view is right and its *child* is square. That is the **opposite** of the S66 note's reading and is what pointed at the PreviewView.
  - 🔒 **THE FIX — MOUNT AT AN EXPLICIT MEASURED SIZE, FROM THE FIRST RENDER.** New **`src/components/full-bleed-camera.tsx`**, mounted by all three camera screens (`/capture` · `/burn` · `/clan/scan`): the wrapper measures itself and the `CameraView` is **not mounted until the box is known**, then pinned with an explicit pixel `width`/`height`. ⚠️ **The two-pass form was tried FIRST and was NOT enough** — `absoluteFill` for one pass then corrected still clipped on **2 of 3** runs, because the latch can already have happened. Mounting one frame later costs one frame of the screen's own near-black background. ⚠️ The wrapper is `pointerEvents="none"` deliberately: `/burn`'s whole screen is one `PanResponder`.
  - ✅ **VERIFIED: `/burn` via the real flow FULL 6/6** (was CLIPPED 2/2) · **`/capture` FULL** — no regression · **SurfaceFlinger corroborates** — the camera layer moved from a **square** (`bounds={0,0,720,720}`) to the **full screen in buffer space** (`bounds={0,0,1600,720}`, the 720 × 1600 screen rotated).
  - 🔒 `check:framing` **205 → 217** — a new section ⑥ asserts all three screens mount the shared component, that **no bare `<CameraView` remains**, and that the camera is not mounted before measurement — **fault-tested 7 times (7 breaks → 7 reds, 0 survivors)**. `tsc` 0 · `npm run check` exit 0 · ⚠️ **US$0.00** (client-only; `demo=1` throughout, so no Path C generation).
  - ⚠️ **TWO UNKNOWNS, RECORDED RATHER THAN GLOSSED.** ① **One device** (`25128PC17G`, Android 16) and **only in Expo Go 57.0.9** — whether the latch is device- or Expo-Go-specific is **unverified**; re-check in a development build. ② **`/clan/scan` was NOT exercised on glass** (it needs a clan) — it mounts the same component, so the fix applies, but that is reasoned, not measured.
  - ⚠️ **AND A TOOLING TRAP THAT COST A VERIFICATION ROUND: METRO SERVED 1-MODULE DELTAS.** A run that "tested the fix" had in fact run a **stale bundle** — the log carried `ReferenceError: Property 'FullBleedCamera' doesn't exist` from a hot update, and the first post-fix verification (real-2 CLIPPED) was therefore invalid. ⚠️ **`npx expo start --clear` and a full re-bundle is the only trustworthy way to verify a NEW MODULE on glass** — a plain restart is not enough.
  - ⚠️ **Also reverted, as the repo's notes require:** Metro rewrote `tsconfig.json` on boot — reverted, not committed.

- **Session S67 · 2026-10-19 — 🎯 DETECT UP TO THREE, CARTOONIZE ONE: the extra objects were not wanted, so Path C gains a SELECTION stage that assigns every detected object a probability and renders only the argmax (ADR-002 Amendment 3). `SCRUM-134` · ⚠️ US$0.00 — no AI call.**
  - 🎯 **THE OWNER'S DECISION, AFTER DEMO + USER FEEDBACK.** *"3 objects generated max is not representative of the user's intent … we will only have 1 object cartoonized … we should still detect if there is more than one object up to 3 objects but we should apply an analysis that assigns a probability factor to the objects and only cartoonize the one object with the highest probability."* The pipeline used to hand **every** detected object to the generator (`Subject: A; then B; then C.`), so one offering on a cluttered desk came back as a low-poly **diagram of the desk**. ⚠️ **The contradiction was already on the record and left standing:** `STYLE_TEMPLATE_V3.output` has always said *"One object only, centred"* while the composed prompt named three subjects (noted in S66 as *"the template contradicts itself … Framing is a design decision, not a bug fix"*). The template was right; the pipeline was wrong.
  - 🧮 **THE PROBABILITY IS AN ANALYSIS THE CODE OWNS — NOT A NUMBER WE ASK THE MODEL FOR.** A VLM's self-reported confidence is uncalibrated and often absent (`moondream2` is a VQA model that answers in prose; the spike saw bare arrays), so making it the only signal would hand the decision to whichever field the model happened to emit. `rankObjects()` sums three terms and **only one is the model's**: `stated` **0.6** (the model's *optional* `prominence`, 0–1) · `order` **0.35** (**position in the answer** — the prompt already asks for *"largest and most central first"*, so position is a **measurement**, object 0 → 1.0 down to 1/n) · `count` **0.05** (`count > 1`, a **tie-break**: the narrowest order gap is 0.35/3 = 0.117, so it can never out-rank a better-positioned object). The weights sum to 1, the set is **normalised into a probability distribution that sums to 1**, and `selectSubject()` takes the **argmax**. When nothing is stated the neutral default **0.5** applies to *every* unstated object — a constant that cannot change the argmax among them, so the ranking falls through to `order`.
  - ⚠️ **THE FIRST WEIGHT SET WAS WRONG, AND A SMOKE TEST FOUND IT — NOT REVIEW.** `0.5 / 0.4 / 0.1` looked reasonable. Run against a realistic answer it produced a **DEAD TIE**: two objects, the second explicitly ranked **0.9** by the model, scored **0.650 vs 0.650** against the unstated first — the model's own ranking was worth *nothing* and array order decided. The cause is structural: at n=2 the `order` gap is `order_weight × 0.5`, so `order` could out-shift a `stated` swing of the same size. `0.6 / 0.35 / 0.05` fixes it (**0.715 vs 0.650**), and both halves are now assertions — *a strong hint WINS, a weak hint does NOT.* **A weight is a claim; it has to be run, not reasoned.**
  - 🔒 **THE DECISION IS ENFORCED BY THE TYPE, NOT BY THE DOC.** `stylePrompt(subject)` now takes **one** object instead of an array, so there is no expression that can hand the generator a list. ⚠️ **A decision enforced only by prose is a decision that drifts** — and the array form is asserted **ABSENT** in the gate, because that is exactly the defect being fixed. `check:pathc` **48 → 74**, **fault-tested 13 times (13 breaks → 13 reds, 0 survivors)**: render cap · neutral default · count weight · prominence dropped by a merge · the hint removed from the prompt · the count multiplier restored · normalisation removed · `stylePrompt(objects)` restored · selection removed · the schema made strict · the weight set reverted · and two weight retunes that break the tie-break invariant and the weak-hint rule. **Four of the new checks read `pathc.ts`** and assert the pipeline really calls `selectSubject(objects)` and really passes `stylePrompt(subject)`.
  - ⚠️ **TWO CONSEQUENCES FLAGGED, NOT ASSUMED.** ① **A subject's `count` is RECORDED but NO LONGER RENDERED** — the prompt used to read `3 × candle`, and with one object that would contradict the clause the whole decision rests on; it stays on the identified object for diagnosis and for the `count` term. *If a multi-instance subject should render as multiple items, that is a one-line change to `stylePrompt`.* ② **`prominence` is OPTIONAL and loosely typed** (`z.union([z.number(), z.string()])`, normalised by `prominenceOf()`, which **drops** anything non-finite and **clamps** the rest) — a malformed cosmetic field must never fail the whole answer and buy a **≈US$0.09** re-probe.
  - 📋 **The choice is LOGGED with every candidate's probability**, and returned as `subject` (the one rendered) + `objects` (all detected, ranked) on both `PathCResult` and the orchestrator response. ⚠️ **A silent substitution is the failure mode to fear** — if the sprite shows the wrong subject, the log and the response must say what the pipeline believed and why. The client reads neither field. **Cost and latency are UNCHANGED** (still exactly one identify + one generate + one cutout), so the ≈US$0.091/run figure and the daily stop-rule stand.
  - ✅ **VERIFIED WITH A REAL CALL — ONE Path C run, ≈US$0.091, and the sprite was LOOKED AT.** The hosted orchestrator could **not** be redeployed from this worktree (no Supabase access token), so the run was driven **through the worktree's own `runPathC`** by a **Deno harness** against the real fal API, on the spike's own multi-object input **`S09.jpg`** (587,913 B, uploaded to fal and byte-verified). **Measured:** the identifier returned **3** objects (`Orange [orange, yellow]` · `Lemon [yellow, green]` · `Apple [red, pink]`); the pipeline logged `subject: "Orange" (0.38) chosen from 3 detected — "Orange" 0.38, "Lemon" 0.33, "Apple" 0.29`; the stored sprite is **1408 × 768 RGBA WebP · 49,704 B · 78.5 % fully transparent · alpha 0 at all four corners** and shows **ONE low-poly orange with a leaf** (composited on magenta: clean). **The "before" cost nothing** — the spike's own `S09__pathC_v3_t2i.jpg` is the **same input** through the old pipeline, and it shows **three** fruits. **91,000 micros · 17,894 ms · 0 retries.**
  - ⚠️ **AND IT FOUND SOMETHING NO OFFLINE TEST COULD: the model returned `prominence: 1` for ALL THREE objects.** The hint **saturated**, so the `stated` term was a constant, it cancelled out, and **`order` decided** — which is exactly the case `PROMINENCE_WEIGHTS` was designed for, now **measured rather than argued**. Had the design trusted the model's number alone, this run would have had **nothing** to rank on. *(Implies the model's hint often carries no weight in practice — re-derive if the prompt is ever tuned to produce a spread.)*
  - ⚠️ **NOT verified ON GLASS — a DEPLOY blocker, not a code one.** The hosted orchestrator still runs the **old** code, so a device run *today* would still produce three objects. Redeploying needs `npx supabase functions deploy cartoonize-orchestrator --project-ref yercgevebxvtzkgctfai --use-api`, which needs a Supabase access token **this worktree does not have** (`~/.supabase/access-token` absent; `supabase login` is interactive). ⚠️ **The connector's deploy was deliberately NOT used as a workaround** — it takes a single file or a pre-built zip, while the orchestrator is **multi-file**. **One command from the owner unblocks the glass run.** **`tsc` 0 · `npm run check` exit 0 (74 Path C · 205 framing · 388 lib · 34 ADR · all others unchanged) · ⏳ PR [#67](https://github.com/HAJIWEE/JossPaperAR/pull/67) awaiting merge.**
  - 🎯 **FOUR ASKS, TWO SCREENS, ONE PRINCIPLE.** *"zoom controls … right above the camera shutter button … the 1x 2x 4x buttons are too big"* · *"the hint … white font with no background … add a background with rounded corners … it has to be floating. Do not use full opacity"* · *"the offering size on the ritual page is still too small — make it twice as big"* · *"the Fire is too dead — add some subtle animation … slightly swaying, slightly growing and shrinking, slow pulsing of brightness"*.
  - 📐 **THE ZOOM STRIP — ONE FLEX BOX DID IT, NOT ABSOLUTE POSITIONING.** The controls used to stack under the hint at the **top** of the window, the far corner from the thumb. `styles.hud` now carries **`flex: 1`** and the shutter row gives its own `flex: 1` up: the HUD absorbs every leftover dp, so the read-out, the analogue track and the presets land at the bottom with the shutter directly under them, and the hint stays pinned to the HUD's top edge. `check:framing` asserts the **ORDER** (`styles.hud` < `styles.zoomRow` < `styles.shutterRow`) rather than a pixel, so a tidy-up that reorders the tree goes red.
  - ⚠️ **THE PILLS: HALF THE SIZE, NONE OF THE TARGET.** The owner asked for half; halving the `Pressable` would have halved the **touch area** too, and **44 dp is this project's floor for the 40–50s audience** (doc 15 §8). So the Pressable keeps its 44 dp box and the visible pill is a **child** at `ZOOM_PILL_SIZE = TOUCH_TARGET / 2` (22 dp), label `body` → `caption`, row gap `md` → `xs` (the gap is between TARGETS, not between the pills the eye sees). ⚠️ **`hitSlop` could not have done this** — RN clips it to the parent's bounds, so a slop crossing the row's own height silently does nothing. Two checks pin the relationship, one pins the nesting.
  - 💬 **THE HINT CHIP — FLOATING, ROUNDED, AND DELIBERATELY TRANSLUCENT.** Cream text with no background over a live camera vanishes against a pale wall or in daylight. Both hints on the screen now sit in `hintChip`: `radius.pill`, `opacity: 0.72` (the camera stays visible through it — the owner's "do not use full opacity"), `marginHorizontal: space.lg` + `maxWidth: '88%'` so a long line **wraps instead of reaching the glass**, and it never reaches the bottom edge. ⚠️ **The label is no longer faded ON TOP of it** — the two alphas used to stack (0.85 over 0.72) and the words would have gone grey; composited over a blown-out white scene the cream text still lands at **≈7:1** against its own chip. ⚠️ **Open, and the owner's call: the chip went on BOTH hints** (the top aim hint and the bottom drag hint). If only the bottom one was meant, the top reverts in one line.
  - 🔥 **THE OFFERING — ONE NUMBER, 132 → 264.** Twice the board's own measured 132 × 96 (`EN · 4 Burn`, centred (133, 686)); the board is the **floor, not the ceiling**. Every flight transform is relative to that box's centre, so the drag, the arc and the return needed **no** change — and nothing is painted behind it, so the cut-out stays transparent (`check:sprite` still green).
  - 🌊 **THE FIRE — IT ONLY EVER MOVED WHEN AN OFFERING LANDED, SO IT READ AS A STICKER.** One endless loop (2.6 s each way, `Easing.inOut(Easing.sin)`) now drives a slow **sway** (`rotate`, ±2°), a **breath** (`scale`, ±3 %) and a **brightness pulse** (`opacity` on the glow 0.78→1 and on the flame 0.94→1). ⚠️ **Three deliberate choices, each pinned:** it runs on the **native driver** (an endless JS-driver loop would compete with the throw's JS-driven flight for the whole ritual) · **`isInteraction: false`** (an endless loop that claimed the InteractionManager would starve the screen's own `runAfterInteractions` sprite signing) · and the idle motion is **`Animated.multiply`ed into** the flare/smoulder reaction rather than replacing it, so a throw landing mid-breath still flares. ⚠️ **The fire is TWO views now: only the FLAME sways.** The ember bed is the ground the fire stands on — tilting the pit would look like the ground tilting. ⚠️ **The graded point moves ≈0.4 dp** at the extremes (the pivot is 12 dp from the heart), far below the bands' resolution (±14.55 / ±39.40 / ±96.97 art units), so no throw can change band.
  - 🔒 **`check:framing` 193 → 205 — 12 new checks, and EVERY ONE was fault-tested** (12 breaks → 12 reds → 0 survivors, in three rounds, each restored to green): the shutter rendered before the strip · the HUD's `flex: 1` reverted · the pill's `minWidth` made a literal · the pill inlined into the Pressable · both hints returned to bare `<Text>` · `maxWidth` dropped · the chip made opaque · the label faded again · `IDLE.swayDeg` literalled · `isInteraction: false` dropped · the multiply replaced by a plain scale · the bed given the sway.
  - ✅ **Also verified:** `tsc` 0 · `npm run check` exit 0 (205 framing · 388 lib · 59 capture-size · 117 contrast · all others unchanged) · **`expo export --platform android` succeeds**. ⚠️ **NOT verified on glass — no device was available this session.** The layout is reasoned from the flex tree and the ORDER is gated, but the eye is the final judge of "does it look right", and that is the owner's.
  - ⚠️ **A stale figure found while logging the cost:** `AGENTS.md`'s budget line reads *"US$5.43 spent as of 2026-10-18"* while `project-costs.md`'s own last two rows read **US$5.80**. The AGENTS.md line is the one that has gone stale — and it is the same failure its own text warns about ("re-derive this figure rather than trusting its line"). Not changed here; flagged.
  - 📱 **THEN TESTED ON GLASS — a real device, `adb`-driven, and it found one pre-existing bug (not this work's).** Device **25128PC17G · Android 16 / SDK 36 · 720 × 1600 px @ 320 dpi = 360 × 800 dp**, running the app in **Expo Go 57.0.9** (`expo-blob` *is* bundled in Expo Go for SDK 57, so no dev build was needed) against a Metro dev server on the worktree, `adb reverse tcp:8085`, `adb shell input` for taps/swipes, `screenrecord` + `ffmpeg` for the flight. ⚠️ **The whole chain ran with `demo=1` via a deep link, so nothing was spent** — and no real ritual was ever started.
  - ✅ **What the device run CONFIRMS about the S66 work:** the zoom strip sits **directly above the shutter** and the pills are visibly halved (the accessibility dump lists the hint, `1×` read-out, `1× · 2× · 4×`, and the shutter at y 1428); the camera preview on `/capture` is **FULL-SCREEN in 6/6 controlled runs** (3 cold launches + 3 in-app navigations, both with the change and without it); the fire is **animating** — measured: the flame's bright core **swings 7 px horizontally** and its pixel count **breathes ±3 %** across 1.2 s frames, while a camera-only control region is **byte-identical (0.00 mean diff)**; the offering's box measures **264 × 264 dp** (the JS probe) inside a 360 × 800 screen; the throw is **measured frame-by-frame from a screen recording** — the offering leaves the hand at t≈1.4 s (65 % of the hand box changes), arrives at the fire at t≈1.9 s (fire box 77 % → 87 %), the fire **flares**, and the grade lands as **"Graze ±52.21 px" with a Confirm button**, the offering left charring on the coals at the scripted 28 % opacity. `capture → crop → preparing → burn → reward` all render, and **logcat shows no JS errors or warnings**.
  - 🐞 **And one thing it found that is NOT ours:** the `/burn` preview renders as a **360 × 360 dp SQUARE** (720 px of 1600), so the ember bed draws over black. ⚠️ **A/B measured: it clips identically on HEAD~1**, so it predates this work — it is the owner's S65 report, which S65 could not reproduce. Filed in the docs with its evidence; ⏳ **the Jira ticket could NOT be created — the Jira connector answered *"the Cline account changed, start a new session"* mid-run.** See [[follow-up-items]] for the exact summary/labels/body to file.
- **Session S65 · 2026-10-18 — 🐞 THE OWNER'S SECOND GLASS RUN: the lasso's masked offering reached the styler at a FIFTH of the linear detail. Fixed, measured, gated. ⚠️ US$0.00 — no AI call.**
  - ⚠️ **THE REPORT, AND WHAT IT ACTUALLY WAS.** *"the lassoed image was not cartoonized"*. The lasso was not broken: the mask view renders correctly and the rasterized PNG was **CORRECT** — but it was **280 × 280 px**, because `Svg.toDataURL()` with no size renders the **VIEW**, and the view is laid out in **dp**. The rect path cuts the same selection from the photo's own **1313 × 1313** pixels, so a masked offering was **≈22× coarser** and came back a smear. ✅ **Fixed: the raster is now requested at the region's size IN THE PHOTO'S PIXELS**, capped at the upload budget's own 1080 px ceiling (`maskRasterSize`, pure). Measured on glass: `region 140 × 140 dp` → `maskPixels 1313 × 1313` → **raster 1080 × 1080**, base64 **114,880 → 962,464 chars**.
  - ⚠️ **AND THE DEFECT WAS HIDDEN BY A FALSE "HONEST LIMIT".** `crop-frame.ts`'s header claimed the screen-sized raster was *"still at or above the upload budget's own 1080 px ceiling"*, and `crop.tsx` deliberately passed **no** `options`, believing the view's bounds meant *"as big as the photo is drawn"*. **Measured: 280 × 280 px — BELOW the ceiling.** A false limit is a defect with a permission slip; both comments are now corrected against the measurement.
  - ⚠️ **THE PLATFORM TRAP THE OLD COMMENT DID IDENTIFY IS REAL — so the fix CONVERTS rather than ignoring it.** Android reads `options` as PIXELS; iOS as POINTS × the screen scale. `rasterRequestSize` (in the screen, where `Platform`/`PixelRatio` are importable) divides on iOS. Android is measured; the iOS branch is reasoned and marked unverified.
  - ✅ **HOW IT WAS FOUND WITHOUT SPENDING ANYTHING:** a temporary probe that **rendered the raster ON SCREEN** (and logged its size + PNG header) instead of sending it, so it could be compared with the mask preview at **US$0.00**. ⚠️ **The mask was already right; only the resolution was wrong** — which is why looking first paid: three earlier hypotheses (an inverted mask, an unrendered `SvgImage`, a mis-computed `region`) were each disproved by a screenshot.
  - 📐 **AND THE OWNER'S TWO OTHER ASKS, TAKEN FROM THE BOARD RATHER THAN FROM TASTE.** `EN · 4 Burn` (390 × 844) draws `art · held offering · car D` at **132 × 96, centred (133, 686)**, with the swipe hint at **y 790–810**. So `OFFERING_SIZE` **72 → 132** and `REST_AT.y` **0.74 → 0.81**: the offering's centre moves **1184 → 1296 px** on this 360 × 800 dp device — **bigger, and near the hint instead of floating mid-screen**. ⚠️ **Honest consequence, recorded not hidden:** moving the resting point alone lengthens the hand→heart gesture (**296 dp** here, where the board's own pairing of 0.813 with a heart at 0.557 gives **216 dp**); the grade is untouched, because every band is a RADIUS from the heart measured at RELEASE.
  - 🔒 **Gates: `check:framing` 185 → 193 · `npm run check` exit 0 · `tsc` clean.** ⚠️ **Fault-tested TWICE** — the cap removed → **3 of 193 red**; `toDataURL(finish, undefined)` restored → **2 of 193 red** — then restored green. ⚠️ **An existing gate CAUGHT the change:** `cropSrc.includes('rasterizeMask()')` went red the moment the call took an argument, which is how that assertion got upgraded rather than deleted.
  - ✅ **NO LONGER OPEN — REPRODUCED IN S66, AND IT IS `/burn`.** The owner's *"the ritual camera overlay is not full screen"* was **real**: on `/burn` the preview renders as a **SQUARE 720 × 720 px** on a 720 × 1600 px / 320 dpi device (**360 × 360 dp**), with the screen's own dark background below it — the ember bed and the bottom of the flame draw over **black**. ⚠️ **The JS layout is NOT wrong** (an `onLayout` probe reads `screen 360 × 800`), and ⚠️ **it is NOT the S66 cosmetics** — A/B measured: `/burn` clips at 720 px on **HEAD 2/2 AND HEAD~1 2/2**, while `/capture` is **full in 6/6** controlled runs and also full after a re-mount. S65's "not reproduced" was a look at the wrong screen. Full detail, the likely mechanism and the Jira filing note → **[[follow-up-items]]**. ⚠️ One MEASURED discrepancy does still exist and remains the owner's call: the board puts the fire's heart at **0.557** (`art · aim sight` centred at y 470 of 844) while the code has **`HEART_AT.y` 0.44**, raised 12 % on the owner's own S64 instruction. **Asked, not changed.**
- **Session S64 · 2026-10-18 — 🟠 THE OWNER RAN #62 ON GLASS AND FOUND FOUR DEFECTS. All fixed; the whole chain re-verified end to end. ⚠️ US$0.091 (one Path C run).**
  - ⚠️ **THE THREE REPORTS, AND WHAT EACH ACTUALLY WAS.** ① *"the zoom now only does 1x 2x 4x, it should still retain a slider for analogue zooming"* → the screen stored a **stop**; it now stores the **fraction** (the one value `<CameraView zoom>` takes), the numeral is **derived** through the natives' arithmetic, and the pills are **presets**. ② *"inside the crop rectangle selected area is actually getting darker than the outside unselected area"* → ⚠️ **the screen spread a bare `Rect` into a style, and React Native has no `x`/`y` STYLE property** (`LayoutProps` has `left`/`top`; `ReactNativeStyleAttributes` has **no `'x'`/`'y'` entry at all**) — so all four scrims lost their POSITION, kept their size, and stacked at the stage's top-left corner. Fixed by `rectToViewStyle()`, and the gate asserts the emitted keys. ③ *"the Lasso tool currently is effecting a rectangle area which defeats the purpose"* → **`SCRUM-130` answered (free-form) and built**.
  - ✅ **THE LASSO IS NOW A TRUE FREE-FORM MASK — AND NO NEW NATIVE DEPENDENCY WAS NEEDED.** `react-native-svg` (already a dep, MIT) is the rasterizer: the outline is validated as a closed/simple/non-degenerate loop (`src/lib/lasso.ts`), an **even-odd path** paints everything outside it (`dimPathPolygon`), and `Svg.toDataURL()` rasterizes **the very view the player is looking at** → `data:image/png;base64,…` → `expo-image-manipulator` → JPEG. ⚠️ **The preview and the sent file are ONE view at two resolutions**, so "what you see is what is sent" is structural. **Refused by name — four faults, four sentences (EN + 中文):** `crop.lassoTooShort` · `lassoDegenerate` · `lassoOpen` · `lassoCrosses`. ⚠️ **A hand-closed loop must be ACCEPTED** — a real closure lays its tail back over its head, which the naive crossing test called a figure-eight; the fix is a junction guard measured **along the path** (a spatial radius would wrongly accept a real crossing near the start — both halves are gated).
  - ⚠️ **A REAL DEFECT THE GATE FOUND IN ITS OWN LOGIC:** the crossing tolerance was applied as a fraction of each segment, so on the **2 px** segments this app actually produces (`PATH_MIN_STEP_PX`) `eps = 1/2` excluded **every** crossing — most of a hand-drawn figure-eight would not have registered at all. The fraction is now **clamped** (`MAX_ENDPOINT_EPS`) and the tolerance is a sub-pixel numerical margin, not a jitter allowance.
- ⚠️ **AND THE GLASS RUN EXPOSED TWO MORE URI-ENCODING DEFECTS — the same class, both SILENT, both this ticket's own scope.** ① **`/crop` drew the dark stage instead of the photo**: on this hop the param arrives **RAW** (`%40…`), not decoded, so `nativeLoaderUriFromDecoded` (the S60 answer) was a **no-op** and every decoder answered `ENOENT` — ⚠️ **and it looked like a working screen**, because `Image.getSize`'s failure fell back to the DECLARED capture size and the overlays still laid out. ② **Every upload was `unusable`, so no offering could be prepared**: `/preparing` receives the **DECODED** form from `/crop` — the *opposite* of what `/crop` gets from `/capture` — and `boundedJpegBlob` used the one-form `escapeForNativeLoader`, a no-op on it (`renderAsync` rejected: *"Could not load the image: …/@josspaperar/…"*). ✅ **Fixed at the root: `nativeLoaderUriFromAnyForm` dispatches on the form actually present** — ⚠️ it must **dispatch, not compose**: form 2 is a **fixed point**, so `escape(nativeLoaderUriFromDecoded(x))` would double-escape it. Both screens and `boundedJpegBlob` use it; the form-specific helpers are no longer called outside `native-path.ts`.
  - 🔒 **Gates: `check:framing` 90 → 185 · `check:capturesize` 50 → 59 · `npm run check` exit 0 · `tsc` clean.** ⚠️ **Fault-tested ELEVEN times** (each new gate broken once, confirmed red, then restored green) — including the two the owner's reports produced. ⚠️ The gates caught **two of my own mistakes** mid-session (a wrong rule ORDER that called a flat stroke "not closed", and the short-segment trap above); the numbers are recorded in each gate's header.
  - 📱 **VERIFIED END TO END ON GLASS** (HN…5386 · Android 16 · Expo Go 57.0.9 · **hosted** `yercgevebxvtzkgctfai`): the photo draws · the mask works · confirm → raster → `data:` URI → file → upload → orchestrator → `/burn` showing the sprite. New capture `1e0e1aa9…` = `styled`; the uploaded object is **27,924 bytes** (vs a ~874 KB raw photo); job `ec628ec3-…` = `styled`, **91,000 micros**, 44,670 ms, retries 0. ⚠️ **The mask's flat fill was cut away by stage ④ and the offering came back FITTED** — so the JPEG-has-no-alpha limit is real but does not reach the player.
  - ⚠️ **`/preparing` now LOGS why it failed** (`prepare_offline: <reason>`). A real failure showed the generic copy and left **no trace anywhere**, which is how this session's first hour went. ⚠️ **The first failure was `network_error` — the phone had no internet** (Metro reaches it over USB, so the device looked connected); the second was the `renderAsync` defect above. ⚠️ **Carry-over `SCRUM-127`:** that screen still shows *"This offering cannot be prepared"* for a **retriable** failure.
  - ⚠️ **The run was driven entirely by `adb`** (`input motionevent DOWN/MOVE…/UP` for the lasso stroke, and the Metro log read back for the probes) — recorded because that is how a device defect gets diagnosed without a human holding the phone.
- **Session S63 · 2026-10-18 — 🟠 THE SHUTTER SCREEN HAD NO ZOOM INDICATOR, AND A SHOT COULD ONLY EVER BE SENT WHOLE. Both built (`SCRUM-131`); ✅ gated · **PR #62** · CI **3/3 green** (incl. `App checks`) · ✅ **device run DONE in S64 — and it found four defects, all now fixed. ⚠️ Superseded by S64 above: the lasso is NO LONGER a bounding box (`SCRUM-130` answered), and the zoom is NO LONGER stops-only.** US$0.00 — no AI call.**
  - ⚠️ **What was actually wrong, said precisely.** `/capture` set **no `zoom` prop at all** and drew nothing, so a pinch had no on-screen answer; and the slice hopped **shutter → `/preparing` with the WHOLE FRAME** (`capture.tsx` pushed `photo.uri` straight on). So the ≈US$0.09 styler call restyled the table, the hand and the wall as well as the offering — and the frame had to be shrunk hard to fit the 300 KB bucket at all. ✅ **The slice is now `capture → CROP → preparing`.**
  - ⚠️ **THE ZOOM PROP IS NOT A MULTIPLIER, AND THE TWO PLATFORMS DISAGREE — so "2×" is a SOLVE, not a constant.** expo-camera SDK 57 documents `zoom` as *"a value between `0` and `1` being a percentage of device's max zoom"* and exposes **no API for that maximum**; and the natives convert it differently — **Android `ratio = fraction × max`** (`ExpoCameraView.kt:649`) versus **iOS `ratio = max ^ fraction`** (`CameraSessionManager.swift:221`). `src/lib/zoom.ts` mirrors **both** formulas, and the gate asserts **our fraction, fed through the native arithmetic, yields the ratio on the label** — per platform. ⚠️ **The honest limit is recorded rather than hidden:** the stops are solved against `ASSUMED_MAX_ZOOM_RATIO = 8`, which is **not measured** → PM decision **`SCRUM-132`**.
  - ⚠️ **THE BLACK SCREEN, AND WHY THIS SCREEN WAS WRITTEN NOT TO REPEAT IT.** The owner's report was a crop/lasso step that showed **black instead of the photo**. That is the measured `file://` class (SCRUM-124, and again on `/burn` in S60): a route param arrives **decoded** (`…/ExperienceData/@scope/slug/…`), the on-disk directory is **literally** `%40scope%2Fslug`, and every native loader decodes a URI **exactly once** — so the raw form and the once-encoded form both `ENOENT` and only the **double-encoded** form resolves. `/crop` draws **and** crops from `nativeLoaderUriFromDecoded(uri)`, derived **once** so the picture and the manipulator cannot disagree.
  - ✅ **A NEW COMPOSITION, `uploadableUri`, BECAUSE THIS SCREEN MADE THE PROBLEM THREE-SIDED.** The photo can now be held in **three** forms — RAW (`takePictureAsync`), LOADER (any native-loader form), DECODED (a route param) — and `uploadCapture` consumes exactly **one**. `uploadableUri` collapses all three onto the raw form by **composing the two measured helpers** (never a fresh `decodeURIComponent`, which loses form 3). `check:capturesize` 44 → 50, all three forms.
  - ⚠️ **~~THE LASSO CAN ONLY BE A BOX~~ — ⚠️ SUPERSEDED IN S64 (see above): the PM answered `SCRUM-130` and the TRUE free-form mask is built and verified on glass. Kept as the record of what S63 believed and why.** The reasoning was: `expo-image-manipulator` (SDK 57) does crop / resize / rotate / flip and nothing else — `ActionCrop` is *"top-left corner and dimensions of a crop rectangle"*, with no polygon or alpha mask — so the outline was applied as its **bounding rectangle**, drawn over the stroke (dashed + gold versus the solid cream stroke) and stated in words (`crop.lassoNote`). ⚠️ **The one thing that was right and is worth keeping: the screen never quietly sent something the player could not see.** S64 kept that principle and dropped the limit — the mask is now the drawn shape itself.
  - 🔒 **NEW GATE `check:framing` (90 checks, in `npm run check`).** ① the per-platform zoom solve, plus the two platforms proven to give **different** answers (or the platform parameter is decoration); ② the crop geometry — `containRect` letterboxing, a selection **dragged into the letterbox** clipping to the PHOTO and not the container, a quarter-box mapping to exactly a quarter of the image, a sub-64 px crop **refused**, a lasso measured by **path travel** (a tap is not a selection), the scrim proven **never** to cover the selection, and the mode proven to **select** (lasso ignores a rect and vice versa); ③ **source assertions** that the screens consume the pure modules, with a negative control; ④ the fifteen new message keys in **both** locales. ⚠️ **FAULT-TESTED TWICE, both MEASURED:** Android's mapping changed to `1 + f × (max − 1)` → **2 of 90 red**; `manipulate(nativeUri)` → `manipulate(uri)` → **2 of 90 red**; restored → 90/90 green.
  - ⚠️ **A GATE CAUGHT A REAL MISTAKE, mid-session.** The first `zoom.stopA11y` used `{{label}}` — and **`check:lib` treats only `%{…}` as a placeholder**, so the key failed *"every placeholder-free message returns its OWN copy verbatim"*. The house style is **`%{name}`**. Fixed, and `check:framing` now asserts the label **actually interpolates** (a screen reader announcing the literal `%{label}` would be worse than no label).
  - ✅ **Also verified:** `tsc` 0 · `npm run check` **0** (388 lib · 50 capture-size · **90 framing** · 7 copy · all others) · **`expo-doctor` 21/21** (run *before* pushing, per the standing rule) · **`expo export --platform android` succeeds** — a real bundle with the new screen, stronger than `tsc` for import shape. ⚠️ **No `.env`/`FAL_KEY` was needed and none was spent: this is client-only work. US$0.00.**
- **Session S62 · 2026-10-18 — 🟠 #60's OFFERING CARD RE-FILLED THE ALPHA, AND `cover` CROPPED THE SPRITE — found on glass seconds after the merge (`SCRUM-128`). ✅ FIXED · GATED · ON GLASS; PR #61. US$0.00.**
  - ⚠️ **Stage ④ was never the problem; two lines in the CLIENT undid it.** `burn.tsx` mounted the sprite on a `backgroundColor: surface.paper` card — **#F5F0E8, within a shade of the #F3EDD8** cream stage ④ had just cut away — so the transparent WebP landed on an opaque rectangle. And `resizeMode="cover"` filled a **72 × 72** box: fal's `birefnet/v2` output is **1408 × 768** (confirmed in the account's request history, `05:14:41Z`, `200`), so `cover` scales it to 132 × 72 and **crops ~45 % of the width**. ⚠️ **Both measurements came from a real call, not from reading the code**: the request history proves the cut ran and gives the aspect ratio; the token's hex proves the "cream card" was ours, not the generator's.
  - ✅ **Fix:** the `offering` style is bare (no `backgroundColor`, no gold border, no `overflow: hidden` — each one framed or filled a cut-out), and the image is **`contain`**, so the whole sprite fits and keeps its aspect. The sprite's own ink outline is what keeps it legible over the camera.
  - 🔒 **New gate `check:sprite`** (wired into `npm run check`) is the **client half** of stage ④ — `check:pathc` asserts the server *asks* for alpha, and nothing asserted the client *preserves* it. ⚠️ **It asserts its own extraction found `offering: {` and the `<Image>` FIRST**, because a source-scanning gate that matches nothing passes vacuously. **Fault-tested: `surface.paper` + `cover` → 3 RED, exit 1; restored → 9/9 green.**
  - 📱 **Glass:** the demo offering now draws **card-free and whole** — all three objects visible where `cover` had shown only the middle one. ⚠️ **The tutorial asset is a wide multi-object sprite, so `contain` makes it read small (~62 dp wide) — that is the honest whole image, not a regression; enlarging `OFFERING_SIZE` is a design call, not a crop fix.** `tsc` 0 · `npm run check` 0 · **US$0.00 — no generation was needed** (the sprite was already stored from the owner's own run).

- **Session S61 · 2026-10-18 — 🟠 THE SPRITE HAD NO ALPHA. Path C's "clean background by construction" was never true: every stored sprite was an opaque cream card over the live camera. Fixed with **stage ④** (`SCRUM-129`); ✅ **VERIFIED ON GLASS**; `check:pathc` 38 → 48 · `tsc` 0 · **≈US$0.09**.**
  - ⚠️ **The claim was prose, and prose has no test.** ADR-002 §Decision 1 dropped the edit path's bg-removal stages because Path C's "blank rice-paper background" made the sprite *"clean by construction"*. ⚠️ **TRUE OF THE CONTENTS, FALSE OF THE ALPHA CHANNEL** — `nano-banana-2` **paints** the background it is asked for, and a text-to-image model emits no transparency. The sprite arrived on a solid **`#F3EDD8`** card (sampled off the burn screen) which `/burn` drew over the camera as a floating rectangle. ⚠️ **`spike/results/RESULTS.md` round 4 had already written the answer** (*"the pipeline needs a second bg-removal (stage ④, post-stylization)"*) — it simply never reached the accepted pipeline.
  - ✅ **Fix:** `pathc.ts` now runs **`fal-ai/birefnet/v2`** on the generated frame and returns *that* url as the sprite (`generatedUrl` is kept for diagnosis and **never stored**). `model: 'General Use (Light)'` @1024, **`output_format: 'webp'` explicitly** — the endpoint defaults to PNG, which is 1.3 MB-class against the 150 KB bucket budget; webp keeps the MIME and the `.webp` key, so **the cutout's container is now the sprite's container** (`check:pathc` asserts the two agree). **A cutout failure fails the job — it does not fall back to the uncut frame**, which would ship the defect while reporting success.
  - 📐 **Measured on the real sprite cropped off the burn screen (280 × 153), not on a sample:** Light @1024 → **71.2 % fully transparent**, RGBA, **20.7 KB**, **1.09 s**, ≈US$0.0006; Heavy @1024 → 70.5 %, visually identical on magenta — so Light (fal's default) is what runs. `COST_MICROS.cutout = 1_000` is an **upper bound on the measured call** (birefnet bills $0.000575/compute-second), which makes a picture **91,000 micros — still "≈US$0.09"**, so the economy model and the daily stop-rule are untouched.
  - 🔒 **The gate now reads the PIPELINE, not just its constants.** `check:pathc` **38 → 48**: ten assert stage ④'s data, and **four read `pathc.ts`** and assert it actually calls `falRun(CUTOUT_MODEL, …)` and returns `cut?.image?.url`. ⚠️ **That distinction is the whole lesson** — deleting the call would leave every constant intact and every other assertion green, which is exactly how "clean by construction" survived into production. Fault-tested: call replaced by the generator → **1 RED**; format left at PNG → **2 RED**.
  - 🩹 **Also fixed, found by adding a third paid stage:** a FAILED run recorded no cost (`paid` was only set after `runPathC` returned), so a cutout failure after a successful generate would have hidden US$0.09. `runPathC` now attaches `spent` to its own errors, and the orchestrator records it on the **failed** *and* the **moderation** path.
  - 📱 **Glass:** HN…5386 · Android 16 · Expo Go 57.0.9 · **hosted** project (orchestrator deployed with `supabase functions deploy … --use-api`). Fresh capture → burn: **no cream card** — the table texture shows through the gaps between objects. `cartoonize_jobs` (02:11:10Z): `styled · 91,000 micros · 13,584 ms · retries 0` (the two runs before it: 90,000 / 14,590 and 90,000 / 13,171).
  - ✅ **RESOLVED 2026-10-19 (S67 · ADR-002 Amendment 3): the template no longer contradicts itself — DETECT UP TO THREE, CARTOONIZE ONE.** The owner's decision after demo + user feedback (*"the extra objects aren't wanted"*): the identifier still returns **≤3 objects**, but a **selection stage** ranks them and only the **argmax** is rendered, so `STYLE_TEMPLATE_V3.output`'s *"One object only"* is now simply true. `rankObjects()` scores each object from the model's *optional* `prominence` (0.6), its **position** in the answer (0.35 — the prompt asks for *"largest and most central first"*, so position is a measurement), and a `count > 1` tie-break (0.05); the set is normalised to a probability distribution and `selectSubject()` takes the top. `stylePrompt(subject)` now takes **one object**, so the compiler enforces the decision. ⚠️ **The first weight set (0.5/0.4/0.1) was WRONG and a smoke test found it** — a second object the model ranked **0.9** dead-tied the unstated first at 0.650, so the model's own ranking was worth nothing; `0.6/0.35/0.05` fixes it and the case is now asserted. `check:pathc` **48 → 74**, **fault-tested 13×**. ⚠️ **NOT yet on glass.** See §12.40 · **US$0.00**.


- **Session S60 · 2026-10-18 — 🐛 THE BURN SCREEN WAS SHOWING THE WRONG THING, IN THREE WAYS (TWO AT ONCE, ONE FOUND AFTER). All fixed, and ✅ **VERIFIED ON GLASS** (`SCRUM-128`); `tsc` 0 · `npm run check` exit 0 · **≈US$0.18** (two real generations, across the two device runs).**
  - ⚠️ **BUG 1 — the cartoonized sprite was never rendered.** The pipeline *generated and stored* it (the orchestrator uploads to the private `styled` bucket before `/preparing` resolves), then handed the player a live camera feed. **Two independent faults had to both be present:** `BurnParams`/`toBurnParams`/`readBurnParams` had **no `spritePath` field at all**, so `preparing.tsx` had nothing to pass; and `burn.tsx` had **no `<Image>`** to receive one. ⚠️ **`uri` is the ORIGINAL camera photo — passing it would have *looked* like a fix and shown the wrong picture.** Fixed end-to-end: `spritePath` is now a contract field, `toBurnParams(captureId, uri, spritePath, demo)` makes the third argument **required** (a caller must say `null`, not forget), the key is extracted by the pure **`styledPathOf(outcome)`** in `ritual-map.ts` (never rebuilt — the generator picks the extension), and `/burn` signs it with `createSignedUrl` because **`styled` is private** (`styled_read_own`, migration 0006). ⚠️ **The signer can answer with a RELATIVE path** — the same trap the orchestrator documents at `cartoonize-orchestrator/index.ts:119`; normalised the same way. Signing failure is **non-fatal** (the throw is still gradeable/awardable) and only logged.
  - ⚠️ **BUG 2 — the flame was drawn 60 px below the point it was GRADED against.** `burn.tsx` positioned the fire box by its **TOP EDGE** at `height × HEART_AT.y`, but `HEART_AT.y` is the heart's **CENTRE** and `gradeThrow` measures against exactly that. ⚠️ **Both numbers were individually correct; only their COUPLING was wrong** — no type could see it, and a screenshot looks plausible either way. Measured consequence: a **dead-centre throw was scored 60 px low and graded 擦边 Graze instead of 正中 Bullseye — two bands, ×2.0 lost.** Fixed by moving `HEART_AT` / `REST_AT` / `heartPoint` / `restingPoint` / **`fireBoxTop`** into `src/domain/throw.ts` (one source of truth beside the grading maths) and gating both overlays on `size.height > 0` — the fire previously **snapped to `top: 0` on the first frame** before `onLayout` landed. The 火 glyph is now absolutely centred instead of nudged with `marginTop: -72`.
  - ⚠️ **AND A DEAD CHECK, FOUND WHILE EXTENDING THAT SUITE:** `src/domain/checks/throw.ts` ran **six assertions AFTER its own pass/fail verdict**, so they printed ✓ and could never change the exit code — a check that cannot fail is not a check. Verdict block moved last; **`check:throw` 33 → 47, and now all 47 gate.**
  - ⚠️ **BUG 3 — the TUTORIAL drew NO offering at all (found on glass, same day, after the first two looked "done").** The demo hop carries **no `spritePath` on purpose** — it must not spend (`TUTORIAL_CONSEQUENCES`) — and the `<Image>` drew only from the signed sprite, so a first-run player photographed something and then saw an **empty place** where their offering belonged. ⚠️ **"The sprite renders" was not the same claim as "the offering renders".** Fixed by drawing the captured photo for the **demo only** (`offeringUri = spriteUrl ?? demoOffering`); a real hop still shows **nothing** if signing fails, because drawing the un-styled photo would present it as the thing the player paid to transform.
  - ⚠️ **AND THAT PATH HIT THE SCRUM-124 TRAP ONE LAYER DEEPER.** The route param arrives **decoded** (`…/ExperienceData/@scope/slug/…`), the sandbox directory on disk is **literally** `%40scope%2Fslug`, and every native loader decodes a URI **exactly once** — so raw → `ENOENT`, encoded once (`%40…`) → `ENOENT` (decoded straight back), and only the **double-encoded** form (`%2540…%252F…`) resolves: `Image.getSize` returned **3000 × 4000**. `escapeForNativeLoader` cannot help — it assumes the escapes are still present — so a new pure **`nativeLoaderUriFromDecoded`** in `native-path.ts` rebuilds them. **`check:capturesize` 39 → 44**, including the no-op cases (`@`-less path, non-file url, scope with no leaf).
  - ✅ **Fault-tested, all RED:** `fireBoxTop` reverted to the top-edge form → **3 throw checks fail** · the `spritePath` spread removed from `toBurnParams` → **`check:wire` fails** · `styledPathOf` made to leak a key for a PARKED job → **`check:wire` fails** · the demo's `uri` dropped from the burn hop → **`check:wire` fails**. **`check:wire` 85 → 94.**
  - ⚠️ **Tooling side effect, reverted:** `npx expo lint` **bootstrapped `eslint` + `eslint-config-expo` into `package.json`/`package-lock.json` and created `eslint.config.js`** — this repo has **no lint config**, so that was not a project change. Reverted. (`tsconfig.json` was also reverted — Expo's dev server rewrites it.)
  - ✅ **VERIFIED ON GLASS — 2026-10-18, `25128PC17G` / Android 16 / Expo Go 57.0.9, app pointed at HOSTED `yercgevebxvtzkgctfai`.** This closed the one thing S60 could not claim, and the two fixes were measured rather than eyeballed:
    - ✅ **THE SPRITE RENDERS, END TO END.** One **real** ritual (capture → upload → `request_cartoonize` → `/preparing` → `/burn`, ≈25 s, **≈US$0.09**) and the cartoonized offering appeared as the held item — so `styledPathOf` → `toBurnParams` → `createSignedUrl` → `<Image>` all work against the **real private bucket**, not just the typechecker. Measured bbox **x 220–499** (exactly **280 px = 140 dp** wide, centred at 359.5) with the container's bottom edge at **y 1376 = 0.86 × 1600 (`REST_AT`)** — i.e. exactly where `restingPoint` puts it.
    - ✅ **THE FLAME IS NOW DRAWN WHERE THE THROW IS GRADED.** Drawn centre measured **895.5 px**; expected **0.56 × 1600 = 896**. ⚠️ **The old top-edge form would have drawn it at 1016 px.** Confirmed **two independent ways**: the gold ring's pixel bbox (`y 777–1014`) *and* the 火 node's own layout bounds (`[320,837][400,954]` → centre 895.5) — and the sprite measurement above pins the layout height with a **different** constant (0.86), so the agreement is not one number checking itself.
    - ✅ **R3 aim sweep on glass — all four bands, at the corrected geometry:** dead centre → **正中 Bullseye ±0.00 px** (⚠️ **this is the exact throw that used to grade 擦边 Graze**) · in flame → **虔诚 Devout ±30.00** · on coals → **擦边 Graze ±70.00** · past pit → **偏失 Miss ±150.00**.
    - ✅ **The non-fatal signing path was proved too, not assumed:** a bogus `spritePath` logs `sprite_sign_failed: Object not found`, draws **no** sprite (the previous offering's artwork is dropped rather than shown), and the screen **stays gradeable**. ⚠️ In a **dev** build that `console.warn` surfaces as a LogBox toast — production is unaffected, but it is why a failure is worth looking for on glass rather than in a log only.
    - ✅ **AND THE TUTORIAL'S OFFERING WAS VERIFIED SEPARATELY, FOR US$0.00.** The demo hop writes **no `captures`/`cartoonize_jobs` row at all**, so it can be replayed freely — confirmed by counting rows before and after. The captured photo now draws in the **same** `[220,1096][500,1376]` box (140 dp wide, bottom = 0.86 × screen height), and the **real** path was re-run afterwards into the **same** box, so the demo branch did not disturb the paid one. ⚠️ **It took five attempts, and the four wrong ones are the evidence** (all recorded in `native-path.ts` / `burn.tsx`): a **magenta background showed through the whole 140 dp box** (so `<Image>` was drawing nothing) · `Image.getSize` → `ENOENT` on the param as given · `fetch` on that **same string** → **200, 858,274 bytes** (so the file was there and the string was right) · `expo-image-manipulator` → `Loading bitmap failed` · and only the **double-encoded** form resolved → **3000 × 4000**. ⚠️ **The magenta test is why this is not a guess:** a transparent/failed image is invisible against a live camera view of the same object, and the first "it renders" reading was wrong.
    - ⚠️ **Found on glass, NOT caused by these fixes and NOT fixed here:** right after the capture→burn transition the camera preview letterboxes to the top **~46%** of the screen for a moment, then corrects itself on the next mount. `CameraView` is `StyleSheet.absoluteFill` on **both** screens and was untouched — a pre-existing presentation glitch, recorded for its own ticket. **Also noted:** the generated WebP carries a **cream background**, so the sprite reads as a floating card rather than a cut-out offering (a design question about the generator's output, not this screen).

- **Session S59b/c · 2026-10-17 — 📱 THE DEVICE RUN: the capture path ran on glass, found a THIRD upload defect, then COMPLETED THE WHOLE RITUAL. ✅ MERGED (PRs #55 · #56 · #57). ≈US$0.09 (one generation).**
  - **Device** Xiaomi `25128PC17G` (`arctic`) · **Android 16 / API 36** · 3.6 GB · 720×1600 — **floor-class**, the target this project names. **Env:** the **local Supabase stack** + **Expo Go 57.0.9** over USB port-reverse. ⚠️ **No dev build was needed** — `expo-blob` ships *inside* Expo Go for SDK 57.
  - ✅ **PROVEN ON GLASS:** the upload lands a **real sensor photo** — `captures` row → `storage.objects` row, `image/jpeg`, **101,873 B** against the **307,200 B** bucket limit, where **the raw photo is 874,762 B**. That is **SCRUM-124's original 413 defect verified fixed on the hardware that exposed it.** ✅ **`expo-blob` loads in Expo Go with no native-module error and NO base64 warning**, so `Response.blob()` took the fast branch. ✅ **The anti-hang works** — the screen never stuck. ✅ **The whole pipeline reached the orchestrator** (`serving the request with …/cartoonize-orchestrator`, and a `cartoonize_jobs` row was created).
  - ⭐ **FOUND ON GLASS — the retry could never succeed.** The upload sent **`upsert: true`**, an upsert needs **UPDATE** on `storage.objects`, and the `captures` bucket has **only INSERT + SELECT**. So the second upload answered `403 AccessDenied / new row violates row-level security policy`. **Fixed by sending NO upsert and treating the `409 KeyAlreadyExists` as SUCCESS** — the object is present with the same bytes. ⚠️ **Not fixed by widening storage permissions**: a client that can rewrite its own raw capture is a far bigger change than an upload that declines to rewrite identical bytes. ⚠️ **Same idempotency lesson as `registerCapture`'s `23505`, on the other half of the step — both had to be fixed together for a retry to work at all.**
  - ✅ **THE ANTI-HANG, MEASURED — not just "it didn't stick".** A forced `status = 'running'` job (the exact hang state) produced **20 consecutive orchestrator requests ~3.08 s apart, then nothing** — matching `MAX_PROBES = 20` at `PROBE_DELAY_MS = 3000` exactly. ⚠️ **The count matching the constant is what proves it: 20 probes, no 21st.** A loop that merely "didn't hang" could still have been unbounded.
  - ⚠️ **Fixing it exposed a DEAD CHECK in my own §12.37 code:** the measured too-large refusal is **HTTP 400 with `statusCode: "413"`**, *not* an HTTP 413 — so `status === 413` was near-dead and the **message patterns** were what actually saved the classifier. `statusCode === '413'` is now asserted as the measured shape.
  - ⚠️ **Environmental, not a defect:** `FAL_KEY` is unset locally, so the orchestrator failed **after** creating its job row (*"FAL_KEY is not set"*) — correct behaviour, nothing reached the provider, **nothing spent** — and the client classified the 502 as **retriable** (*Check again*, not *Offer a new photo*). The alternates were exhausted first at US$0.00.
  - ✅ `tsc` 0 · `npm run check` exit 0 · `check:wire` **76 → 85** (§8 fault-tested **both ways**) · ⚠️ the app's `tsconfig.json` was **modified by Expo's dev server** (it drops `.expo/types` + `expo-env.d.ts` from `include`) and was **reverted, uncommitted**. *(→ doc 19 §12.38)*
- 🏆 **AND THEN IT COMPLETED THE WHOLE RITUAL — `capture → cartoonize → burn → award → persist`, on a real sensor.** ⚠️ **The local stack structurally CANNOT finish Path C:** `createSignedUrl` returns the orchestrator's own base URL, which inside `supabase start` is **`http://kong:8000/...`** — a Docker-internal hostname the public internet cannot resolve. fal.ai answered `422 file_download_error` and the job failed **with `cost_micros` NULL (nothing charged)**. ⚠️ **That trap is documented NOWHERE in the repo**, so **a Path C device run must target the HOSTED project.** Switching to the PM's hosted `.env` (the vault has the real `FAL_KEY` — ⚠️ **the worktree copies held a 10-char placeholder**), the ritual ran end-to-end: `cartoonize_jobs` **`728e1904… status=styled, cost_micros=90000, latency_ms=13065, retries=0`** · sprite **`styled/…webp` 44,680 B image/webp** · graded swipe **`Graze` ±41.45 px** · reward screen **Graze · 400 · tribute · Balance 400**. ⚠️ **So the earlier "US$0.00, no AI call" was true only of the LOCAL run — the hosted run cost ≈US$0.09 / ≈S$0.12 (one generation), logged in `project-costs.md`; fal total ≈S$6.85 / US$5.34.**
- **Session S59 · 2026-10-17 — ⚠️ SCRUM-124'S CLIENT HALF: the `Response.blob()` dev-warning IS the base64 path, and `/preparing` could hang FOREVER. US$0.00.**
  - ⚠️ **`expo-blob` alone changes NOTHING — read from the SDK 57 source, not assumed.** `expo/fetch` is also the GLOBAL `fetch` here (nothing sets `EXPO_PUBLIC_USE_RN_FETCH`), and its `FetchResponse.blob()` branches on `isReactNativeBlobGlobal()`, literally `globalThis.Blob === require('react-native/Libraries/Blob/Blob').default`. True → `createReactNativeBlobAsync` (native `BlobManager` + base64), and Expo's own `createBlob.ts` says why the package is not enough: `TODO(kudo,20260706): remove this when we install expo-blob as globalThis.Blob`. So `src/lib/blob-polyfill.ts`, imported FIRST by `_layout.tsx`, does the swap. It removes the SECOND base64 copy too: `@supabase/storage-js` wraps a Blob in a `FormData`, and `expo/fetch`'s `convertFormData` reads that part via `blobToArrayBufferAsync` → `blob.arrayBuffer()` — native for expo-blob, `FileReader`→`BlobManager` for React Native's. ⚠️ **`main`'s `boundedJpegBlob` is `(await fetch(uri)).blob()`, so this is live on every real photo.**
  - ⚠️ **Version trap, measured:** `expo-blob` is **absent from SDK 57's `bundledNativeModules.json`**, so a bare `npx expo install expo-blob` installed **58.0.3 — an SDK 58 NATIVE module** — into this SDK 57 app. Pinned **`~57.0.2`**. ⚠️ **`expo-doctor` does NOT flag it at either version (checked both ways)**, so no gate can see this.
  - ⚠️ **`/preparing` could spin FOREVER — and it is NOT SCRUM-124's 413.** The screen had **no branch** for `CART_DRAFT` (a job that already exists and is still `running`, i.e. `already_requested`), so `phase` stayed `working`: no poll, no timeout, no error, no way out but killing the app. ⚠️ `ritual-map.ts` documents *"the offering waits; the UI polls"* and `check:lib` asserts *"a processing job is a DRAFT the UI waits on"* — **nothing polled.** Reachable whenever a run dies without writing a terminal status. Fixed by the PURE `probeVerdict` in `ritual-map.ts`: every outcome resolves, and `'again'` only while a bound remains (`MAX_PROBES = 20`, ≈60s). ⚠️ **`check:wire` §6 — 52 → 63 checks, fault-tested (forcing the CART_DRAFT arm to `'again'` turns 4 RED).**
  - ⚠️ **And a retry could not retry:** `registerCapture` refused a duplicate-key insert, so every retry after a transient error re-ran the very insert that had just been refused. A `23505` can only mean *"this offering is already registered"* — the state the caller wanted; now tolerated. ⚠️ `upsert: true` is NOT available: `captures` deliberately has no client UPDATE policy, so `ON CONFLICT DO UPDATE` is refused by RLS.
  - ⚠️ **REBASED FIRST, and that mattered: the worktree was 2 merges behind and PR #54 had ALREADY merged SCRUM-124's 413 fix.** The work was re-applied onto `origin/main` (`2b98127`) rather than patched onto the stale base — ⚠️ **a blind patch would have reverted `expo` `~57.0.30` / `expo-router` `~57.0.28` and dropped `expo-image-manipulator`.** ⚠️ The lesson is the S35 one, again: **a checkout's health is TWO facts — the commit and the install — and only one is visible in `git status`.**
  - ⚠️ **AND THE UPLOAD-FAILURE CLASSIFICATION — SCRUM-124's own AC 3, which the old code got backwards.** `preparing.tsx` had **ONE** branch for every upload failure, so a momentary **network blip** set `spent` (whose own comment reads *"offering a retry would be a lie"*) and told the player to photograph the object again — **throwing away a good offering.** `uploadCapture` now returns a discriminated **`UploadResult`** (`ok` · `unusable` · `transient`) instead of throwing, and the PURE **`uploadFailureVerdict`** separates *these bytes can never be accepted* (413 — a new capture really is the only way on) from *the network blinked* (nothing is wrong; re-running is free, and `registerCapture` now tolerates the duplicate key). ⚠️ **The default is `retry` on purpose** — an unclassifiable failure must never destroy an offering. ⚠️ The message patterns are asserted **alongside** the codes because **the 413 we actually saw arrived with its code absent** — keying only on `EntityTooLarge` would have called the one real failure retryable. ⚠️ The screen's side is **compile-time enforced** by a `never` guard (fault-tested: replacing the `unusable` branch gives *`TS2322: … not assignable to type 'never'`*).
  - ✅ **PR #55 is OPEN into `main`** (`cline/e97e0`, commit `9b0b735` on top of `2b98127`). ✅ `tsc` 0 errors · `npm run check` **exit 0** (19 suites; `check:wire` **63 → 76**) · `expo-doctor` **21/21** · **US$0.00**. ⚠️ **Fault-tested THREE ways:** the `CART_DRAFT` arm forced to `'again'` → 4 RED; `uploadFailureVerdict` forced to `'unusable'` → 6 RED; forced to `'retry'` → 8 RED.
  - ⚠️ **Left open, and it is a MONEY decision — filed, not built: `SCRUM-126` (`🎯 Decide`).** A `cartoonize_jobs` row stuck at `running` (an Edge Function killed mid-pipeline writes no terminal status) makes `request_cartoonize` answer `already_requested` **for ever**. The client now fails *honestly and escapably* after ≈60 s, but **cannot advance it** — and every fix either **spends ≈US$0.09 again** (auto-requeue) or **risks discarding a sprite that was paid for** (failing the row). Options A–D with the spend consequences are in the ticket, with a recommendation of **C** (a sweep that checks whether the styled object already exists) and a free first step (counting stale rows). *(→ doc 19 §12.37 · `follow-up-items.md`)*
- **Session S57 · 2026-10-16 — ✅ THE B-SERIES CLOSED WHERE IT COULD, THE PAYNOW QR WENT LIVE, AND TWO DOCS THAT HAD GONE FALSE WERE CORRECTED. ⚠️ No fal.ai call — US$0.00.**
  - ⚠️ **`SCRUM-70` (B5) COULD NOT BE CLOSED — and that is the session's headline: the whole Play Console pathway is D-U-N-S-blocked.** Its evidence requires *"the account confirmed usable for a Play payout"*, and the Play payments profile is verified against a **D-U-N-S number that does not exist**. It went `To Do` → **`In Review`**, into **Sprint 2**, and was **flagged Impediment** — as were **`SCRUM-110`** (the Play listing), **`SCRUM-108`** (**clause 2 only**: the store fallback cannot stop 404-ing) and **`SCRUM-43`** (**the Data Safety form only**: it lives inside Play Console). ⚠️ **The PM stated the rule generally: every ticket that needs Play Console is blocked by the D-U-N-S.** ✅ **`SCRUM-76` (B11) carries the full list and is deliberately NOT flagged — it is the unblocker, not the victim**, and flagging it would hide the one action that should start today.
  - ⚠️ **FOUR tickets are stalled on ONE request nobody has made.** Doc 20 §8.5 calls the D-U-N-S *"the epic's only long-latency item"*: a small sole proprietorship is frequently **not yet in D&B's database**, so the record must be **requested and created**, and the lead time runs from the **request**. ⚠️ It is **free from Dun & Bradstreet** — Google explicitly warns about third parties charging for a free process — and the **legal name/address must match ACRA exactly** (`53533816C`).
  - ✅ **`SCRUM-71` (B6) → `Done`** (closed from the backlog with **no sprint**, matching B3/B4). The three details are published and live — `superAdmin@josspaperar.app` · `+65 9783 0688` · `https://josspaperar.app` — **verified by `curl` and fault-tested** against paths that must fail (garbage path → 404, fake host → DNS), so the 200s are real. ⚠️ **doc 23's *"the privacy-policy URL does not exist"* was false**: it is live at `/privacy` (200), and `check:site` now asserts those files.
  - ✅ **`SCRUM-68` (B3) — the UEN `53533816C` recorded for the first time.** ⚠️ That ticket had been **`Done` with its own evidence item still unticked**: a green ticket whose evidence did not exist. Recorded on both B3 and B5.
  - ✅ **`SCRUM-118` → `Done`, PR #48 MERGED.** doc 23's three stale privacy claims corrected — **dated, with the reason kept**, because a claim that was *checked* and later went stale is the easiest kind to keep trusting — and `AGENTS.md`'s **hard-coded CLOSED sprint id** replaced by *"read it every time, never carry it forward"*.
  - ✅ **`SCRUM-119` → `Done`, PRs #49 + #50 MERGED — the PayNow donation section is LIVE at `https://josspaperar.app`.** ⚠️ **The QR was DECODED before it was published**, because a wrong payment QR renders *identically* to a correct one: `SG.PAYNOW` · proxy type **2 → UEN** · **`53533816C`** · open amount · **EMVCo CRC recomputed to `4278` = the value on the QR**. The PNG is committed **verbatim** (sha256 `2eec7dc5…`) and **frozen by hash** in `check:site` (**22 → 30 checks**). ⚠️ **`tag 59` is literally `NA`** → a donor's app may show **"NA"** as the payee; the page therefore states the UEN so the payer can check. **Unresolved — worth one real scan.**
  - ⚠️ **`main` WAS RED, AND NOT BECAUSE OF ANY CHANGE.** `App checks` failed while `package.json` · `package-lock.json` · `app.json` were **byte-identical to `main`**, and the **same check had passed on PR #47 the day before** — Expo published an SDK-57 patch and `expo-doctor` compares against a target that **moves**. Fixed with `npx expo install --fix`.
  - ✅ **`SCRUM-120` → `Done`, PR #51 MERGED: the recurring CI trap.** `npm run check` **structurally cannot see** that failure, which is why a green local run said nothing. It adds **`npm run check:doctor`** (deliberately **not** in `npm run check` — it needs the **network**, same reason `check:db` needs docker), the trap in **`AGENTS.md` → Known traps**, and a **ci.yml annotation** carrying the remedy. ⚠️ **Fault-tested — and the first reading was wrong:** `npx expo-doctor | tail` printed `EXIT: 0`, which was **`tail`'s** status; without the pipe it **exits 1** on failure. That pipe hid a real failure and is now written down.
  - ⚠️ **THE PM'S IMMEDIATE ACTIONS:** **(1) request the D-U-N-S** — it is the critical path for four tickets; **(2) `SCRUM-117`** — move the project's payments onto the business card, **due 2026-10-21** (the ClinePass charge lands the 22nd); **(3)** scan the PayNow QR once and say whether the payee reads as "NA".
  - ⚠️ **Still offered, not done:** recording the D-U-N-S rule in `AGENTS.md` → Project rules (needs its own PR), and the donations-are-business-income note (Form B · GST watch) belongs with **B9 (`SCRUM-74`)**.
- **Session S56k · 2026-10-12 — ✅ THE TWO STANDING BLOCKERS GOT RUNBOOKS: [[AppDesignConceptBoard/23-play-store-and-device-runbook|doc 23]] — written AHEAD of the actions, and it says so.** ⚠️ **Nothing in it is executed.** What it settles is what a list of steps could not:
  - **Part A — Play (`SCRUM-110`).** ⚠️ **The account type IS the timeline:** a **personal** account (created after 2023-11-13) owes **12 testers opted in continuously for 14 days** before **production is even requestable** — Google's own wording, fetched **2026-10-12** — while an **organization** account has no such gate but carries the **D-U-N-S** lead ([[20-business-registration-and-compliance]] §8 owns that decision; **`SCRUM-76`** owns the account). ⚠️ **The privacy-policy URL Play requires DOES NOT EXIST** — measured: `public/` holds only `_headers` · `_redirects` · `.well-known/` → a page to add to the Worker, with its content **already fixed** by doc 13 + ADR-007 (§A.2 4a). ⚠️ **API 36 is mandatory** (Google's deadline **2026-08-31** has passed; the 1 Nov extension is a form) and ⚠️ **the current value is invisible from both `app.json` and `expo config --type introspect`** (measured) → the doc gives **two checkable commands**, `aapt2 dump badging` and `adb shell dumpsys package`, rather than a guess (§A.3). ⚠️ **Play App Signing re-signs the app**, so a **second** fingerprint must join the one EAS fingerprint already in `assetlinks.json` — and the *app-signing-key* vs *upload-key* mix-up fails **silently** (§A.4). ✅ **The store fallback itself is already built** (`public/_redirects` → a 302 to the listing), so `SCRUM-110`'s first closing condition is literally **a `curl`** (§A.5). ⚠️ **And §A.6 states what a listing does NOT fix:** the invite code is **not carried through an install** (that needs the Play Install Referrer API) — a recorded gap with **no ticket yet**.
  - **Part B — the phone (`SCRUM-109` → `SCRUM-88` · `106` · `92` AC6 · `51` · `108`).** ⚠️ **A measured prerequisite: `eas.json`'s `development` profile sets `developmentClient: true`, but `expo-dev-client` is NOT installed** (measured 2026-10-12) — that profile refuses to build until it is. Setup: Developer options · USB debugging · ⚠️ **HyperOS's extra `Install via USB` gate** (with the on-phone-download route that sidesteps it) · camera permission ⚠️ (**a denied camera looks exactly like a broken scanner**). ✅ **§B.5 maps every step to the AC it closes** — including `adb logcat` for the *no-invite-code-in-logs* clause, ⚠️ **`am force-stop` before `am start -W`** for a genuine cold start, and **the emulator as the second identity** for the two-party join (anonymous sign-ins make a second handset unnecessary). ⚠️ **Honest limits kept:** 4 GB is the **top edge** of Tier F so the strict 3 GB case stays unproven, and S32's precedent says expect **three** defects in paths that have never run.
  - ✅ **Spend US$0.00** — no fal.ai call; read-only everywhere. ⚠️ **The measured facts are labelled as measured** ("the missing `expo-dev-client`, the single fingerprint, the absent privacy page, the two env vars, `versionCode: None`"), because a guide that cannot be told apart from a guess is worse than no guide.
  - ⚠️ **THE PM IS ACTIONING DOC 23 BEFORE THE NEXT SESSION** — both setups are **PM-side**, and ⚠️ **no ticket status was changed for them** (the guides are not the work). ⚠️ **Two artifacts are owed by the CODE, and each blocks one half:** the **privacy-policy page** (§A.2 4a — Play cannot accept a submission without it) and **`expo-dev-client`** (§B.2 — the `development` profile refuses to build without it). ✅ **PR #45 is the only open PR, CI 3/3 green, `origin/main` = `e922aaa`** — ⚠️ **the vault sees none of this until it is merged** (`ff-only` pull after). ✅ **Sprint audit empty.**
- **Session S56 · 2026-10-12 — ✅ SPRINT 1 CLOSED OUT: PR #40 merged off-session, the league + streak migrations pushed and VERIFIED LIVE on the hosted project, and the half that `db push` does NOT cover found and fixed.** ✅ **Pulled:** `cline/5994d` fast-forwarded `f9bd675 → feb2cab` (PR #40 merged by the PM at 10:31 SGT); `npx tsc --noEmit` **0 errors**; `npm run check` **all 16 gates green** (897 ✓). ✅ **Verified rather than assumed:** `schema_migrations` **23/23, matching the local filenames exactly** — no drift, no gap · the **11 new functions** present with real bodies (`roll_league_week` 8,066 B · `league_fill_week` 3,202 B · `get_league_board` 3,386 B · `league_broadcast_award` 1,273 B …) · **the 23 h floor is IN the live bodies** (`pg_proc.prosrc` carries the 23-hour interval in both `streak_period_end` and `first_streak_period_end`) · **RLS on all four league tables** · the **`league_broadcast_award` trigger on `ledger_events`** · **`pg_cron` job `weekly-roll` ACTIVE** (`0 0 * * 1`) · **grants exactly as specified** — `anon` DENIED on all eleven (and on `submit_burn`/`request_cartoonize`), `authenticated` on `get_league_board` only, the roll/fill/open/streak helpers `service_role`-only. ⚠️ **THE FINDING THAT MATTERED: `db push` is only HALF the deliverable.** PR #40 also rewrote the **`weekly-roll` Edge Function**, and **`db push` does not deploy functions** — the hosted copy was still **v2 from 2026-10-04 (the old stub)**. Deployed **v3** and proved it with a **real call**: a `POST` **without** the secret key returns **`403 forbidden`**. ⚠️ **A SECOND FINDING, filed rather than narrated — `SCRUM-115` (Sprint 2 · `bug`·`backend`·`league`): `open_league_week()` is called by NOTHING.** The cron calls `roll_league_week()`, which returns `no_week` when no week exists — yet `get_league_board()`'s **deployed** note claims *"the first roll opens one"*, so **the league is inert on a cold database while the copy says the opposite**. Engineering fix (recommended: self-bootstrap inside the roll), **not** a PM decision. ✅ **`SCRUM-11` → `Done`** on the merge — same precedent as `SCRUM-87` closing on PR #32 — and **Sprint 1 is 100 % `Done`** (the audit `sprint is EMPTY AND statusCategory = "In Progress"` returns nothing). ⚠️ **CORRECTION: the S55 docs recorded *"PR #39 is CLOSED, unmerged"* — PR #39 WAS MERGED (`33d1137` is on `main`)** and its branch was deleted, so its S53/S54 doc edits are already there and the *"re-land deliberately"* instruction is moot. ✅ **Vault (`main` worktree) synced to `feb2cab`** — its uncommitted `app.json`/`eas.json` churn was tool-generated and fully superseded, backed up to `/tmp/vault-backup-s56/`. 💰 **S$0.00 / US$0.00 this session** — no fal.ai call, Penpot read-only.
✅ **＋ THE SAME SESSION, `SCRUM-115` (Sprint 2) WAS BUILT — the roll now BOOTSTRAPS ITSELF.** ⚠️ **Live, the hosted `weekly-roll` cron would have no-opped forever:** `open_league_week()` is the only thing that creates a `league_weeks` row and **nothing called it**, while `roll_league_week()` returns `no_week` with no week — and the board's note claims *"the first roll opens one"*. ✅ **Migration `20261012040000` (a NEW version — an applied one is never edited):** when the caller names **no** week **and** no active week exists, the roll opens the week containing **its own clock** (`p_now` — in the signature and **never read** before this) and fills it, returning `status: "bootstrapped"`; it **RANKS NOTHING** (a just-opened week has no points, so ranking and closing it would promote nobody and consume the week), and an **explicit** `p_week_start` is **never** bootstrapped — an operator who names a week must not be handed a different one. ✅ **`supabase/tests/league_bootstrap.sql` — 26 assertions, GREEN**, covering the bootstrap, the tier-1 fill, *"nothing ranked"*, the explicit-week refusal, that the next roll **rolls** rather than re-bootstrapping, idempotence, and **the ACLs surviving the re-emit** (`anon`/`authenticated` denied, `service_role` allowed — the default-PUBLIC-grant trap asserted from *outside*). ✅ **Fault-tested RED by restoring the OLD body** (fails at *"the roll BOOTSTRAPS when no week exists"*), then green on restore · **the whole 9-file SQL suite green** · `check:sql` **24/24 migrations structurally sound** · `npm run check` **exit 0**. ⚠️ **The 8 KB body was re-emitted VERBATIM with the patch anchor asserted to match EXACTLY ONCE — and the first attempt proved why: it silently dropped the original `no_week` early return (falling through with a NULL `v_week`), and the DIFF caught it, not the eye.** ⚠️ **The hosted push is DONE and VERIFIED LIVE, the same day** — `db push` → *"Remote database is up to date"*, and the deployed body was read back rather than trusted: `roll_league_week` is **9,738 B** (was 8,066) · `bootstrapped` **and** the bootstrap branch present · ⚠️ **the OLD note text is GONE (`position` 0) while the renamed note is present** — a two-way check a version string cannot give · **24 local / 24 remote, no drift** · still **`service_role`-only**. ✅ **`SCRUM-115` → `Done`** (and its record moved to [[completed-work-archive]] §6). ✅ **＋ THEN `SCRUM-114` (Sprint 2) — THE PROMOTION MOMENT GOT ITS DESIGNED SURFACE.** Four new Penpot boards (`EN · 6c League / promotion moment` · `EN · 6d League / demoted · held` · `ZH · 6c League / 联赛 · 晋升时刻` · `ZH · 6d League / 联赛 · 降级与留级`, at x=5400, revn 367), drawn by **CLONING** the live board's header, tier badge (**scaled 70 → 110 px**) and three league rows — so the moment cannot drift from the artwork it grew out of. ⚠️ **The three states now have three DIFFERENT treatments instead of one surface reused three ways:** PROMOTED takes `--surface-row-zone` at **26 px/700** (296 of 844 px — stated on the sheet, `spec · screen share`) with the rung named **THREE times** (badge label · title · the `IRON → JADE` delta); DEMOTED takes `--surface-paper-deep` at a deliberately **smaller 17 px/700, with no badge, no tier art, no gold and no animation**; HELD is **one line on plain paper with no card of its own**. The motion is designed on the sheet too: **0.92 → 1.0 scale + 420 ms fade, UI thread, PROMOTED ONLY** (doc 04 — stated, never played). ✅ **`design-system/penpot-pairs.json` 29 → 62 pairs — and the LEAGUE half (45 pairs, 8 boards) was then RE-MEASURED LIVE at revn 369 by running the sweep's part 1b verbatim, with the transcription verified against a DIGEST of that output — and `check:contrast` is 85 checks GREEN, fault-tested RED twice (a 6c title, and a `ZH · 6b` `empty · title`) then green on restore.** ⚠️ **TWO FINDINGS, both fixed or recorded rather than left: (1) the sweep filtered BOARDS by `/League/i` — ASCII-only — so `ZH · 6b 联赛 / 第一周` had NEVER been measured while that same file claimed the board did not exist; it does, and the filter is now `/League|联赛/i`.** ⚠️ **The first attempt at that fix wrote 联**赐** (U+8D50) instead of 联**赛** (U+8D5B) — caught by comparing the codepoints against the REAL board name, not by eye.** ⚠️ **(2) gold on `--surface-paper-deep` measures only 4.52 — a 0.02 margin — which is exactly WHY the demoted card carries no gold at all.** ⚠️ **Honest limit: the extended sweep has still not been run end-to-end (the plugin tab suspends mid-run), so the 22 pairs were measured by reading the new boards' shapes and recomputing the ratios with the sweep's own formula.** ✅ **`SCRUM-114` → `Done`** and **`SCRUM-116` → `Done`** (2026-10-12): the PM reviewed the 中文 copy with **no changes requested** and merged **PR #42** — verified with `git merge-base --is-ancestor HEAD origin/main` (⚠️ **not** `origin/cline/5994d`, which `fetch --prune` had already deleted, so the obvious check would have lied). ⚠️ **If 段位 / 功德点 / the demoted line's tone ever need revisiting, that is a NEW ticket** — the demo no longer shows 翡翠, so the 玉/翡翠 question lives only on `SCRUM-111`. ❗ **Carry this lesson: a heavy Penpot call outlives the tab heartbeat** — `findShapes()` in a loop timed out, the write silently never applied, and only a re-read caught it. **Verify with a single snapshot.** ✅ **AND THE EXTENDED SWEEP FINALLY RAN END-TO-END (2026-10-12, S56j · revn 382)** — parts 1 + 1b + 2, via the plugin, against the live file: 165 top-level boards, **266 shape records → 79 unique pairs, `failures: []`, `leads: 0`** (the boards are AA-clean). ⚠️ **The headlines: it was worth running, and the result was not the one the file promised.** The manifest held **63 entries and was NOT the measured set**: **32 pairs had been measured and never frozen** — 17 chips, and **7 created by this very ticket's caption move** — while **6 frozen entries were no longer measured**, of which **one was a hand-written entry of MINE keyed to a layer name that does not exist** and **five are real pairs the sweep structurally CANNOT rediscover** (`btn · cancel` · `btn · no thanks` · `card · House owned` · `card · glyph` · `link · back` — names matching neither discovery convention, all confirmed still on their boards with the same fills). That is the script's own **trap 6** live: *a filter is a scope decision, and scope by accident is the defect.* So the asserted half of the file had been **under-scoped** — the SCRUM-93 hole class, found this time by the sweep rather than by a defect. ✅ **The manifest was rebuilt from the measured set (63 → 94 entries), the diff re-run, and `check:contrast` went 86 → 117 checks, green.** ⚠️ **Next colour change: generalise part 1 to assert EVERY text shape on every top-level board** (part 2 shows it is safe here — 0 leads). ✅ **And the three follow-ups from it, done in the same session:** (1) the **twins check** — a per-pair shape-inventory diff, the same check that found the EN 6c stray — is now **clean on all four league pairs**: 6 **13/13** · 6b **20/20** · 6c **38/38** · 6d **36/36**, **zero diffs**; (2) the pair my own caption move CREATED (`--muted-text` #69655e on the deep paper #eae2d2) — which the pairs file's own `_limits` warns stays **invisible until the sweep re-runs** — is **measured and frozen**: **4.5002:1**, a **0.0002** margin, exactly the token's documented worst 4.50 → `penpot-pairs.json` **62 → 63**, `check:contrast` **86 green**; ⚠️ (3) **and a check I wrote and then abandoned: a PAGE-WIDE stray scan is not a valid check.** It returned **191** 'strays' — every one a **nested board frame** (whose nearest board ancestor is the container `Root Frame`) or a deliberately parked `comment · …` / `label · …` shape. **Off-board residue is only meaningful within a screen board's own contents** — that scoped form found the real one; the page-wide form cries wolf, and a gate that cries wolf is worse than none. ✅ **The first review pass then caught ONE real defect, fixed at its cause:** the hero title was **cloned from the screen title**, inheriting `gfont-noto-serif-sc` — ⚠️ **whose Latin advance is asymmetric, so a CENTRED Latin line lands ~20 px left**, while the ZH twin (full-width CJK, no side bearings) centred exactly. ✅ **Fixed by the FACE, not a nudge** — the hero titles are now `sourcesanspro` 26/700 (the face the card's other three lines use) — and re-verified with a **separate** bounds read: all four lines offset **0** on both 6c boards. ⚠️ **`EN · 1c Home / full (4 tablets)` was checked too, since the board name in the report was ambiguous: everything there centres correctly.** ✅ **AND THE SAME PASS TIGHTENED THE MOMENT'S COPY** — ⚠️ **the three bodies restated the mechanism the title and the tier delta already carry** (*"three families rise each week — yours is one of them"*, *"your family stays in %{tier}"*). Each body now says only what the title cannot: **`A new week begins a rung higher.`** (promoted) · **`A new week begins today.`** (demoted, still no fault) · **`Points reset every week.`** (held — the cycle), and **`held` no longer takes `%{tier}`** because the title names the rung. ✅ **EN + ZH moved together** in `src/lib/i18n.ts` and the **six board texts** follow, so the boards cannot drift from the app; all gates green (`check:lib` 388 with parity + the ZH-script scan · `check:copy` 7 · contrast 85). ⚠️ **THEN THE PM ASKED FOR THE IMAGE — and that corrects doc 04.** *"the demotion page is too dull no image... showing not telling"*: *stated, never played* bans the **animation**, not the **art**, and stripping both left a demoted card that was not dignified but **empty**. The states now **show** it: **DEMOTED** = the badge dropping one rung on a visible track (the left rung ghosted at `--muted`×0.45, a `▼`, the new rung drawn drained with `--ink-soft` outline, no gold); **HELD** = the same badge undimmed and still with a single level rule; **PROMOTED** keeps full colour + gold. **Colour is the celebration; grey is the fact.** ⚠️ Two things the pass caught: `BRONZE` at 11 px is **48 px inside a 44 px badge (109%)** — the tier labels moved out to a 10 px legend column; and ⚠️ **EN and ZH show different rungs** (EN Iron→Bronze, ZH 翡翠→玉), flagged on SCRUM-116. ⚠️ **THE PM SETTLED IT: "yes align them"** — one ladder, both languages: promoted rises **IRON → JADE** (铁 → 玉), demoted falls the **same pair** the other way (**JADE → IRON** / 玉 → 铁), held sits still on Iron. ⚠️ **That changes the ZH promoted card as well** (翡翠 → **玉**, delta 铁 → 玉) and EN's demoted title (**Moved to Bronze → Moved to Iron**). ⚠️ Collateral: no board demos the **玉/翡翠 adjacency** any more — `SCRUM-111` owns that rename. ⚠️ **AND THE DIRECTION WAS WRONG: DOWN IS A REPROACH.** The PM: *"a downward image and animation is too straight forward and rude in the demotion, instead make it left to right."* The demoted pair is now **horizontal on a level line** — the ghosted rung on the left, `→`, the drained rung on the right — which matches **6c, which already read left to right**, and now rhymes with the **held** card's level rule instead of contradicting it. **What separates the three states is treatment and naming, not direction.** The demotion still has **no animation** (doc 04 was never about the picture). `art · descent glyph` → **`art · step glyph`**. ✅ Verified (S56g, revn 380): arrow ink **12×15**, captions **28/12** in 60 px boxes, the pair spans the track's **140 px**, nothing past either frame (1910 / 3745 vs 1944 / 3784). ✅ **AND THE LAST LOOSE THREAD WAS MINE, NOT A MISSING ZH LABEL:** the `IRON` badge label on EN 6c sat at **x 5000** while the board starts at **x 5400** — a **stray parked outside the board**; and EN has only **one** badge group, so a label inside it would have labelled nothing. *"Fix 3 — align to the English version"* would have copied the defect, so the fix was to **delete** the stray. ✅ Both 6c boards are now **identical shape for shape (38 each, inventory diff empty)**; the scan covered all **12** boards matching `/League|联赛/`, not the 8 first claimed. Version `S56h`, revn 381. ⚠️ **Lesson (third time on this ticket): a heavy plugin call outlives the tab heartbeat** — `findShapes()` in a loop (16 scans) timed out, the removal never applied, and only a re-read caught it. Verify with a **single snapshot**.
- **Session S54 · 2026-10-11 — 🏆 `SCRUM-11` STARTED — the last thing in Sprint 1, its one open question found and answered, and the league schema landed in its own PR.** ✅ **The PM's framing checked out:** `project = SCRUM AND sprint IN openSprints() AND statusCategory != Done` returned **exactly one row** — SCRUM-11. ⚠️ **THE FINDING: doc 07 §7's question table carries an open question OWNED BY THIS TICKET.** Q1–Q4 and Q7 all carry `~~strikethrough~~` + an answer; **Q6 — *"Cohort size, tier bands, what 'promotion' shows to a 40–50s audience"* — was unstruck**, and it existed **only as a row in a design table**, never asked anywhere the PM could answer it. ✅ **Filed as `SCRUM-111` (`🎯 Decide:`, Sprint 1, `decision`·`pm-action`·`economy`·`cultural`) rather than deciding it myself** — it is a cultural/presentation judgement about the audience, not an engineering trade-off. The PM answered: **A cohort ≈ 30 · B *"start with wood, bronze, iron — and go up into valuable gems"* → 木 Wood · 銅 Bronze · 鐵 Iron · 玉 Jade · 翡翠 Jadeite · 鑽石 Diamond (6 rungs) · C a FULLER animated promotion moment.** ✅ **`SCRUM-111` → `Done`, and doc 07 §7 Q6 struck through and answered** in the same style as its neighbours. ✅ **Step 1 landed and was split into its own PR (#40, 5 files, 422 insertions):** the four league tables (`league_weeks` · `cohorts` · `cohort_members` · `weekly_rolls`) + RLS, and the ladder as **data**. ⚠️ **Three decisions recorded in the files rather than left implicit:** RLS is **SELECT-only with no write policy anywhere** (every write is the roll's, with the secret key — the `ledger_events` shape); `cohort_members.user_id` is **nullable with NO FK to `profiles`**, the ADR-007 §8 tombstone rule; and `tier` is a **numeric rung, not a named band**, which is *why* the vocabulary could be answered later without a migration. ✅ **Proven, not asserted:** `check:sql` **17** · `migration up --local` **applied it for real** · `supabase/tests/league.sql` **GREEN** against the live local DB · **four fault tests** (ladder inverted · cohort size changed · tombstone expectation broken · RLS read broken — each RED, then restored green). ⚠️ **THE ASSERTION WORTH THE INK:** deleting an account tombstones `user_id` to NULL, so `unique (cohort_id, user_id)` must permit **many** NULLs — Postgres does treat NULLs as distinct, but if it did not, the whole delete path would break the league. ✅ **`check:domain` 45 → 53**, because **the ORDER of `LEAGUE_TIERS` is load-bearing**: the roll promotes by incrementing `tier`, so a reordered array silently **inverts** promotion and demotion and *nothing else looks wrong*. ⚠️ **A mistake I made and fixed: I inserted the league block BY LINE NUMBER and — because the same batch had already added an import two lines above — it landed INSIDE an unterminated `check()` call and broke `run.ts`.** The suite went red for a reason unrelated to the league. Reverted and redone **anchored on exact text**. **A line number is not an anchor when the same change edits earlier lines.** ⚠️ **Flagged, not decided: 玉 Jade and 翡翠 Jadeite are both jade-family**, so rungs 4–5 read as neighbouring stones; the one-word swap is `翡翠 → 金 (Gold)`, and it is data. ✅ **PR #39 was SPLIT on the PM's word:** the two league commits were cherry-picked onto a branch off `main`, and the docs branch was reset to drop them (**force-with-lease** — my own PR branch). ⚠️ **The two PRs are FILE-DISJOINT** (league artifacts vs the three running-log files), so they merge in **either order** with no conflict. ⏭️ **Next: step 2 — `pg_cron` + the roll engine** (rank from the ledger · top 3 / bottom 3 · the `weekly_rolls` audit row · the next week · the **346,500** line flags rather than pays). **US$0.00.**
- **Session S53 · 2026-10-11 — 🧹 `SCRUM-53` and `SCRUM-56` audited, split BY BLOCKER, and closed `Done` — and the device-delivery gap is now visible on the board for the first time.** PM: *"separate out those blocked by actual device and play store into new scrums, and record work already done as done."* ✅ **Created `SCRUM-109` (THE DEVICE BLOCKER, Sprint 2)** and **`SCRUM-110` (THE PLAY STORE BLOCKER, backlog — M4 by decision)**, with **`SCRUM-53` → `Done`** and **`SCRUM-56` → `Done`**, each carrying a comment that **defines what `Done` means** so the board cannot be misread later. ⚠️ **THE FINDING THAT MATTERED MOST: `SCRUM-53`'s blocker as written pointed at a CLOSED ticket.** Its 2026-10-09 comment ends *"What closes it: SCRUM-52"* — and **`SCRUM-52` is `Done`**, correctly, because that ticket was the *purchase* (POCO C81 Pro, S$157.73, 2026-10-10). **But the phone has NOT been delivered**, and **nothing open represented that**, while `SCRUM-53`, `SCRUM-88`, `SCRUM-108` and `SCRUM-56 #5` all hinged on it — **the board read "waiting on nothing" when the truth was "waiting on a courier."** `SCRUM-109` now carries it. ✅ **`SCRUM-56`: all eleven settled** — and **#4 EAS closed today** (the build · `eas.json` · `projectId` · the live fingerprint), which doc 19 §6.2 had called *"the last item on this list that blocks anything"*. ⚠️ **CORRECTION of my own verdict: #9 is MOOT, not "unverifiable".** I had recorded it as unverifiable because `gh api …/actions/secrets` → **403** (the documented read-only-PAT trap) — **that was the wrong conclusion. Checked in the repo instead: `.github/workflows/ci.yml` contains ZERO `secrets` references**, so nothing consumes the item, and doc 19 itself calls it *"optional · nice-to-have · blocks nothing"*. **"I can't see it" is not "it's unknown" — the consumer may simply not exist, and THAT is checkable.** ⚠️ **`SCRUM-53`'s AC 5 splits in two, and neither half was obvious:** the *fire sprite sheet ≤ 400 KB* is ✅ **satisfied by construction** (`src/app/burn.tsx` draws a **fixed code overlay** per ADR-003 and **no sprite asset ships**, so there is no bitmap to measure), while the *styled sprite ≤ 150 KB* is ❓ **unmeasured and NOT device-blocked** (it is a Path C `.webp` output) — carried in `SCRUM-109` **labelled as such** rather than folded into a device ticket where its blocker would be wrong. ✅ **Verified rather than trusted:** `PR #27` is merged (`git merge-base --is-ancestor a076b88 origin/main`, **not** the PR state), and the four aim bands exist in code carrying the exact values. ✅ **BOTH DESCRIPTIONS REWRITTEN on the PM's word, and the rewrite was verified by READING THE ADF BACK — not by the write returning success.** Each now leads with a STATUS blockquote that **defines what `Done` means**, carries the criteria/ledger as a **state table**, and names the ticket that owns the remainder. ⚠️ The old text was actively misleading: `SCRUM-53` showed every criterion `[ ]` with no mention the code had shipped, and `SCRUM-56`'s `2026-10-03` blockquote still read *"Still open: #2 fal.ai · #5 device · #6 domain · #4 EAS · #9 · #10"* — **four of which were settled**. **The comments were accurate; the descriptions were not** — which is how a reader of the description alone would conclude nothing had been done. ⚠️ **Four tickets now wait on the same phone** — `SCRUM-88` · `SCRUM-92` · `SCRUM-108` (clause 1) · `SCRUM-109` — flagged for consolidation into **one device session**. **US$0.00.**
- **Session S52 · 2026-10-11 — 🚀 THE DEPLOY IS LIVE AND SERVING THE REAL FINGERPRINT, and the device verification is now EXPLAINED rather than blocked.** ✅ **PR #38 MERGED** (`6132851`), verified with `git merge-base --is-ancestor de6cd4d origin/main` — ⚠️ **NOT** `origin/<branch>`, because `fetch --prune` deletes that ref after a merge and `--is-ancestor` then reports a misleading "not merged". ✅ **The Worker redeployed: `curl https://josspaperar.app/.well-known/assetlinks.json` — the PLAIN url, no query string, 3/3 — now serves the REAL fingerprint** (`4B:D8:B2:…`), not the sentinel. ⚠️ **My FIRST curl showed the SENTINEL and read exactly like a failed deploy.** It was a stale edge copy: merged `08:35:43Z`, curl at `08:36:24Z` — **41 seconds later** — `cf-cache-status: HIT`. A cache-busted fetch showed the new content on the origin at once. **The lesson: re-check the PLAIN URL, not just a cache-buster — Android fetches the plain one.** ✅ **`cache-control: public, max-age=0, must-revalidate`** — correct, and load-bearing: a long `max-age` would have pinned a device to the sentinel for the whole TTL. ✅ **ALL THREE LEGS OF THE CONTRACT PROVABLY AGREE — checked against the SHIPPED artifact, not the config:** ⓐ **client** — `aapt2 dump xmltree --file AndroidManifest.xml` on the APK shows **`autoVerify=true` + `scheme=https` + `host=josspaperar.app` + `pathPrefix=/join` in the BUILT manifest** (package `app.josspaperar`, versionCode 1, compileSdk/targetSdk **36**); ⓑ **server** — the live file's fingerprint; ⓒ **the bridge** — **Android's OWN read of the installed package**, `pm get-app-links` → `Signatures: [4B:D8:B2:…:FF:A2]`, **byte-identical** to the published fingerprint. ✅ **`SCRUM-89` CLOSED `Done`** — PM: *"split out the remaining tasks blocked by device and play store listing into a new scrum and mark the done work as done"* — the two unmet clauses moved to **`SCRUM-108`** (Sprint 2; linked to SCRUM-89 and SCRUM-88, and carrying the explicit warning that SCRUM-88 already owns the device half). ✅ **THE EMULATOR BOOTS — and I got this WRONG first, in a committed doc.** I wrote *"all six variants segfault, environment regression"*; the fix was **already in `SCRUM-88`'s own description**, which passes **`--setenv=XAUTHORITY=…`** — my units set only `DISPLAY=:0`, so X auth failed *inside the unit*. With `XAUTHORITY` set: **`Boot completed in 21403 ms`**, `adb` → `device`, APK installed, `pm get-app-links` present on the API 37 AVD. ⚠️ **The `XAUTHORITY` filename is per-session** (`/run/user/1000/xauth_XXXXXX`) — read `echo $XAUTHORITY`, never copy it. ⚠️ **BUT Android's verifier CANNOT succeed here, and that is PROVEN, not assumed:** `IntentFilterIntentOp: Verification 0 complete. Success:false. Failed hosts:josspaperar.app.` and `pm get-app-links` → `josspaperar.app: 1024` — i.e. **not** `verified`. The cause is **egress**: a control of guest→host (`10.0.2.2:8080`) returns **`HTTP/1.0 200 OK`**, while `example.com:80`, `neverssl.com:80` and `josspaperar.app:80` **all** time out identically — the emulator has **no route to the public internet**. ⚠️ **So this is a SANDBOX network limit, not an App Links defect** — verification needs a device with real internet. ⚠️ **Two further findings, both silent-failure class:** the store fallback **lands on a 404** (`/join/*` → **302** ✅, but the Play listing itself 404s — **SCRUM-56 #10**), and **Play App Signing will re-sign the app**, so a **second** fingerprint becomes necessary. ⚠️ **Three diagnostic traps, all of which cost real time:** `pgrep -f 'qemu-system-x86_64'` **matches your own shell command** (use `ps -C`); `/dev/kvm` present **and** `emulator -accel-check` answering *"KVM (version 12) is installed and usable"* does **not** mean it boots; and **a crashed launch writes a snapshot**, so the next run fails *differently* (`Failed to load snapshot`) — cold boot is the only honest test. ⚠️ **Disclosed:** `-wipe-data` was requested on `floor_api30` (a disposable AVD; its state was server-side, and SCRUM-64 records how to rebuild it). ⏭️ **Device verification now lives in `SCRUM-108` / `SCRUM-88`.** **US$0.00.**


- **Session S51 · 2026-10-11 — 🎯 THE FINGERPRINT IS REAL: the universal link's last code-side unknown is closed.** The PM's `eas build --profile preview --platform android` **finished** (`bc92bdce-0504-4115-9bd6-47fd0568ddf7`, versionCode 1), so the signing cert exists and `assetlinks.json` no longer needs a sentinel. ✅ **Extracted from the ACTUAL SIGNED ARTIFACT, not a dashboard readout:** downloaded the 138 MB APK and read its v2 signer with **`apksigner`** → `4bd8b24e…05abffa2` → **`4B:D8:B2:4E:60:6A:14:82:4A:43:0F:2E:9B:DD:7C:FC:3B:70:40:27:FD:A4:6E:88:C6:FD:F1:24:05:AB:FF:A2`**. ⚠️ **`keytool -printcert -jarfile` returned NOTHING — because the APK is v2-ONLY signed** (`v1: false`, so no `META-INF/*.RSA`); the obvious tool fails silently. ⚠️ **And `apksigner` lives in the SDK's `build-tools`, NOT `platform-tools`** — I hunted under `$HOME/Android/Sdk` and missed it; it was at **`/opt/android-sdk/build-tools/37.0.0/`**. ⚠️ **The generated `eas.json` was BETTER than mine, so mine was replaced.** `eas build:configure` wrote `cli.version`, **`cli.appVersionSource: "remote"`** — ⚠️ **the exact key I had refused to guess** because the docs truncated mid-table twice, now supplied by the tool itself — and `production.autoIncrement: true`. ✅ **`appVersionSource: "remote"` also resolves my earlier caution**: `autoIncrement` bumps `expo.android.versionCode`, which `app.json` does **not** carry — because with a *remote* version source EAS tracks it server-side. ✅ **Filled and gated:** the fingerprint in `assetlinks.json` · **`extra.eas.projectId` = `b4b28ad0-f302-438a-9c46-e784b488c1c5`** (which existed ONLY in the vault, uncommitted) · the generated `eas.json`. ✅ **`check:links` 47 → 52** — the projectId is now asserted too, fault-tested red-on-removal, because its absence blocks the entire chain. ⚠️ **`SCRUM-89` still cannot close: the new `assetlinks.json` must DEPLOY first** (merge → the Worker redeploys), and *then* `adb shell pm get-app-links app.josspaperar` is the proof. ⚠️ Also flagged: **Play App Signing re-signs the app**, so a **second** fingerprint becomes necessary once item #10 lands. **US$0.00.**

- **Session S50 · 2026-10-11 — 🔑 `SCRUM-56` reviewed against reality, then continued — and the review found both kinds of drift at once.** ✅ **Sprint first, per the rule:** `customfield_10020` already → **SCRUM Sprint 1** (`active`), so no move was needed. ✅ **All eleven items re-verified rather than trusted:** **#1 Supabase project + anon key into `.env`** ✅ — `.env` exists in the main checkout, ⚠️ **gitignored so a worktree never has it** (the same class as the missing `node_modules`), both vars filled, and `GET /auth/v1/settings` → **200** on `yercgevebxvtzkgctfai` · **#2 fal.ai** ✅ **while the ticket still called it open** — `FAL_KEY` is a live **Supabase Edge secret** · **#3** ✅ · **#6 domain** ✅ **live** (also still called open) · **#7/#8/#11** ✅ (`anonymous_users: True`) · **#5** 🟡 PARTIAL — `/dev/kvm` **present**, so the emulator works **today**, but `adb devices` is empty · **#9** ❓ **unverifiable from here**: `gh api …/actions/secrets` → **403**, the documented read-only-PAT trap, so a *visibility* gap not a known gap · **#10** ❌ open (deferred M4; the Play listing **404s**) · **#4 EAS** ❌ **OPEN — and the only live one**. ⚠️ **Fourth instance of board-vs-reality drift:** the description's *"Still open"* line named **#2 and #6**, both long done. ✅ **Continued it:** added **`eas.json`**, taken from Expo's docs (*"the default configuration for eas.json generated in a new project"*) rather than memory — exactly `development` (dev client · internal) · `preview` (internal → **an installable APK, which is what actually yields the signing fingerprint**) · `production`. ⚠️ **`eas.json` is STRICT JSON — comments are rejected**, which is why its rationale lives in `app-links.ts` instead of the file. ✅ **Gated it:** `check:links` asserts `eas.json` exists and carries the three profiles (**41 → 47**), fault-tested red-on-removal / green-on-restore, with a control asserting an `eas.json` **containing comments IS reported** — the trap encoded rather than remembered. ⏳ **Only `eas login` remains** (interactive, PM): then `eas build --profile preview` → the RELEASE cert SHA-256 → fills the sentinel → `adb shell pm get-app-links app.josspaperar` can finally report `verified`. ⚠️ **THEN THE FIRST RUN FAILED, and it was a STALE `node_modules` — not EAS.** `eas build:configure` failed because it shells out to **`expo config --json`**, which died with *`PluginError: Failed to resolve plugin for module "expo-camera"`*. ✅ **The config was right** (`expo-camera` in `package.json`, in `app.json` plugins, and in `package-lock.json` — lockfile in sync); the **vault's install was 43 of 369 packages behind** — installed **2026-10-06**, while `package.json` had moved on **2026-10-11**. ⚠️ **THE TRAP, and it is the inverse of the fresh-worktree one: `git fetch` + fast-forward does NOT reinstall `node_modules`.** I verified the vault's *git* state and called the checkout healthy — **the commit was current, the install was not, and nothing I looked at would have shown it.** ✅ **Fixed and verified:** `npm ci` in the vault → `expo config --json` **exit 0** (was 1), resolving `app.josspaperar` with all 6 plugins. *(The 9 packages still "absent" are `lightningcss-*` binaries for darwin/freebsd/arm — correctly not installed on linux-x64.)* ⚠️ **The lesson to carry: a checkout's health is TWO facts — the commit, and the install — and only one of them is visible in `git status`.** And a second, my own: I had told the PM to read the fingerprint from `eas credentials` **before any build** — wrong, because **the keystore does not exist until the first build generates it**. `eas credentials` is a *post-build* command; the SHA-256 is printed by the build itself. **US$0.00.**

- **Session S49 · 2026-10-11 — 📊 WORKERS LOGS enabled, then MEASURED — and the measurement contradicted TWO of my own claims.** The PM asked for the observability block; it was added exactly as specified, every key verified against Cloudflare's **published** config schema (`definitions.Observability`) rather than memory — which mattered, because that definition sets **`"additionalProperties": false`**, so a guessed key is **not ignored, it fails the deploy**. (The one key I doubted, `logs.persist`, is real, default `true`.) ✅ `redact_query_string: true` added as hygiene, and the schema allow-list is now **enforced** by `check:links` (37 → 40, fault-tested: a misspelled `"logz"` goes red with the exact reason). ⚠️ **Then I measured instead of assuming — twice, and both assumptions were WRONG.** ① The live Worker had **`observability.enabled: false`** — contradicting Cloudflare's own *"All newly created Workers will come with the observability setting enabled by default"* — so **nothing had ever been logged**, and the config was not cosmetic but **the switch**. ② After the merge auto-deployed it (`enabled: true`, confirmed via the API), a telemetry query over an hour that contained **real traffic to both `.well-known` paths AND `/join/{CODE}`** returned **0 events** — on the *events*, *invocations* **and** *traces* views alike. ⚠️ **CAUSE: [`cloudflare/workers-sdk#8724`](https://github.com/cloudflare/workers-sdk/issues/8724) — requests served by the static-assets layer never reach Workers Logs or tail events.** Closed Apr 2025 as not-reproducible, then **re-reported Oct 2025 · Feb 2026 · Jul 2026** (*"Console logs work UNTIL I add `[assets]` … directory"*). Every request here is served by that layer, and it is an assets-only Worker (`has_modules: false`) — so there is no script invocation for a log to describe. ⚠️ **So BOTH claims I had made were wrong, and the file now says so:** the **PRIVACY** warning (invite codes would land in log storage) **does NOT materialise** — doc 07 §4.6's *"excluded from analytics/logs"* holds here **by construction, not by policy**; and the **DIAGNOSTIC** benefit I claimed on PR #35 (watching Apple's CDN and Android fetch the association files) **does not materialise either**. Left enabled regardless: zero cost, zero capture, and it starts working by itself if Cloudflare fixes #8724 or a Worker script is ever added. ✅ **PRs #33 · #34 · #35 all merged** (`4900a06`); the Obsidian vault fast-forwarded. ⚠️ **Also caught here: a branch cut BEFORE #34 merged, so committing onto it would have DELETED the S48 entry** — the fix was to branch from current `origin/main` and re-apply, not to merge. ⚠️ **AND THEN THE REAL LESSON ARRIVED — I had been reporting "CI green" while a SECOND, independent check was RED.** The PM reported `PR #36` failing Cloudflare's deployment check: `npx wrangler preview` (the default **Preview command**, which runs on every non-production branch — i.e. every PR) aborted with *"Your Wrangler configuration is missing a `previews` block to run this command"*. ✅ Fix: `"previews": {}` — docs verbatim, *"The `previews` block is required, but it can be empty"*, schema-confirmed as a real `RawConfig` key (`additionalProperties: false`, so worth checking). ⚠️ **The check-run history is the damning part: `Workers Builds: josspaperar-links` had FAILED on `479c39b` (#34) and `e2d9bdc` (#35) — BOTH MERGED, BOTH REPORTED BY ME AS "CI GREEN"** — because I read `.github/workflows/ci.yml` and never once read the check-runs. **Two green reports were wrong, and nothing in this repo could have caught it: that failure exists ONLY as a GitHub check-run.** `check:links` now asserts `previews` (**41 checks**), so the blind spot is closed rather than remembered. ⚠️ **And the first fault-test of that new assertion went red for the WRONG reason** — my edit left a dangling comma (invalid JSON), a different failure entirely; re-run properly it reports the intended *`"previews" is missing`*. **A red for the wrong reason proves nothing.** ⚠️ **AND THEN THE POST-MERGE HEALTH CHECK OVERTURNED THE OVERTURNING — a THIRD position, and the pattern is the real lesson.** It found **4 events where I had measured 0**: genuinely captured requests whose message is literally `GET https://<host><path>` — **the full URL**. So the **mechanism is REAL** — a captured `/join/{CODE}` *would* record the code, against doc 07 §4.6 — and capture is demonstrably **PARTIAL**: dozens of my probes (curl *and* browser-like headers, across the custom domain, the workers.dev host **and** a preview alias) were dropped, all 4 events coming from **one browser visit to a preview hostname** at 07:19Z, with **nothing at all** captured from the production deployment. ⚠️ **So I warned that codes would leak, then retracted it saying nothing is logged — BOTH wrong, each from a single measurement.** The honest state is **REAL mechanism, UNQUANTIFIED exposure**, which is what `wrangler.jsonc` now says. **The transferable lesson: a NULL result from a demonstrably unreliable instrument supports almost nothing — "0 events" was evidence that *nothing had been captured yet*, never that *nothing can be*.** That is the same error this project keeps finding in gates: generalising from one observation. **US$0.00.**

- **Session S48 · 2026-10-11 — ✅ THE DOMAIN IS LIVE, verified by a real call rather than by the dashboard.** **PR #33 merged** (`2911916`); the PM created the Cloudflare Worker **`josspaperar-links`** from `main` and attached `josspaperar.app`. Measured on `https://josspaperar.app`: **both `.well-known` files → 200 · `application/json` · `redirects=0`**, **`/join/{CODE}` → 302** to the Play listing, **TLS valid** (`ssl_verify_result=0`). ⚠️ **`redirects=0` is the load-bearing number** — Apple requires the file be hosted *"with no redirects"*, and one `301` here breaks iOS silently. ✅ **Two risks I had explicitly logged as UNPROVEN are now settled, both in our favour:** ① the **`.well-known` dot-directory IS served** — Cloudflare's known-issues lists no exclusion, and in practice the only exclusion mechanism is the opt-in `.assetsignore`; ② the **AASA — which has no file extension — came back as `application/json` because of our `public/_headers`**, which would have had nothing to infer from otherwise. ⚠️ **A third thing looked like a failure and was not:** `curl https://josspaperar.app/` returns **404 with a 0-byte body**, which reads exactly like *"the deploy didn't work"* — the root is **deliberately** empty (this host serves two files and one redirect, not a site). **An empty response is not a failed one: check the status code.** ⚠️ **NEW operational item: the domain renews 2027-10-10** — if it lapses every shared QR dies silently, the same class as the ACRA renewal. ⏳ **`SCRUM-89` stays `In Review`**: two prerequisites remain and neither is code — the **real cert fingerprint** (needs a signed build) and the **verified real tap** (device). Both association files ship **all-zero sentinels on purpose**, so publishing them is harmless but the link is **not yet working**. **US$0.00.**

- **Session S47 · 2026-10-11 — 🌐 `SCRUM-89`'s *deploy* half: the walkthrough found the repo could not deploy at all, and that missing piece failed SILENTLY — the ticket's own failure mode, one layer down.** The PM asked how to attach a host + publish `public/`. ⚠️ **The UI did not match the docs I had quoted** — the fields are **Build command · Deploy command · Preview command · Path**, i.e. the newer **Workers Builds** flow (Cloudflare is folding Pages into Workers), whose deploy step runs **`npx wrangler deploy`**. ⚠️ **That command reads a Wrangler config to learn what to publish — and this repo had NONE** (`no wrangler.toml`/`wrangler.jsonc`), so it would have published **nothing** and every `.well-known` URL would 404. **A missing deploy config fails exactly as silently as a wrong one**, so it is now asserted, not documented. ✅ **Added:** `wrangler.jsonc` (**assets-only** — `assets.directory = ./public/`, no `main`) · `public/_redirects` (**the store fallback**: `/join/*` → the Play listing for `app.josspaperar`, 302) · `public/_headers` (both association files as `application/json`). ✅ **`check:links` 22 → 37 checks**, fault-tested **4 ways red** (no `wrangler.jsonc` · a `/.well-known/*` redirect · a fallback pointing at a *different* app · AASA as `text/plain`) then restored **green**; full suite **838 ✓, exit 0**. ⚠️ **`"The domain" was NOT the whole prerequisite, and "unblocked" was too generous:** measured, `josspaperar.app` was **registered 2026-10-10** (Cloudflare Registrar, renews **2027-10-10**), its zone is **live and authoritative** on `cory`/`noor.ns.cloudflare.com` — **but it carries ZERO records** (no `A`/`AAAA`/`CNAME`/`MX`/`TXT`/`CAA`), so it serves nothing. **Registered ≠ serving.** ⚠️ **Apple, fetched verbatim rather than recalled: *"You must host the file using `https://` with a valid certificate and with **no redirects**."*** → the gate now asserts `_redirects` **never touches `/.well-known/`**, and the README's serving rules were re-derived (Apple's CDN fetches **within 24 h**; devices re-check **~weekly**). ⚠️ **Three traps recorded that would each have broken it silently:** ① **`.assetsignore`** — Cloudflare's *own example* lists `_redirects`/`_headers`, so copying it would disable the fallback and the headers (noted in `wrangler.jsonc`); ② **a dot-directory is not blanket-excluded** — the docs say assets upload *unless* listed in `.assetsignore`, so `.well-known/` is fine, but it is **unproven until the live `curl` returns 200**; ③ **`.app` is HSTS-preloaded** (Google Registry), so plain HTTP is impossible — a *feature* here. **US$0.00.** *PR #33 carries it, unmerged.*

- **Session S46 · 2026-10-11 — 🔍 VERIFICATION FIRST: `SCRUM-11` was checked against the code *before* a line of it was written, and the answer was not *"already done"* but *"a third of it already ships"*.** ⚠️ **`SCRUM-100`'s lesson (a ticket whose content reality had already matched) was applied BEFORE the work rather than after.** **Tasks 1 (Tribute Points), 5a (burn limits) and 6 (alternative items) ship today:** `src/domain/award.ts` · `src/domain/quota.ts` + the **server-enforced per-kind caps** in `submit_burn` · the `v_kind='store'` no-capture path — and **`ADR-006` is `Accepted`** (the register and file agreed; this doc's own ADR line did not — see below). ✅ **The real remainder is the LEAGUE: cohorts · the weekly roll (top-3/bottom-3) · the live board** — because **two shipped functions are deliberate stubs whose own comments name this ticket as their only blocker**: `supabase/functions/weekly-roll/index.ts` is titled **"AN HONEST STUB … SCRUM-11, which has no spec yet"**, and `get_league_board()` returns an empty board with `note: 'league cohorts arrive with SCRUM-11'` — ⚠️ **which `pr3_verification.sql` ASSERTS**, so landing the league must replace that assertion. ✅ **`SCRUM-11` was RE-SCOPED** (new summary, description and AC; tasks 1/5a/6 recorded as shipped; decay → `SCRUM-12`) and the verification is on the issue as a comment. ⚠️ **THREE STALE DOC LINES WERE FIXED, and the pattern is the point: each had gone false silently, because nothing reads these files.** ① **this file's ADR line** claimed *"accepted (5) … open: `004` · `006` · `008`"* — **all three were accepted on 2026-10-05**, and `check:adrs` guards the *register*, not this line. ② `follow-up-items.md` still opened with **"MERGE PR #28"** — ⚠️ **`git merge-base --is-ancestor b81a86e origin/main` proved it had merged long before.** ③ `handover-prompt.md` still said **`main` = `92ad0d0`** (now **`c7cb1cd`**). ✅ **Also recorded: a fresh worktree has NO `node_modules`** — every Node gate fails until `npm ci`, the same class as the missing `.env`. **Gates: all green** (15 reporting suites · `lib` 387 · `copy` 7). **US$0.00** ⚠️ **THEN THE SAME CHECK CAUGHT `SCRUM-63` — the INVERSE case, and the worse one:** the ticket read **`To Do` for six days** while its deliverable sat **on `main`** — doc 21 (268 lines, every legal claim sourced and dated) + `src/domain/adCategories.ts` + **`check:ads` (51 assertions, enforced in `.github/workflows/ci.yml`)**; `git merge-base --is-ancestor 7407244 origin/main` proves it shipped. ✅ **Closed `Done`** (resolution `Done`), and its **one unsatisfied deliverable** — the **Unity/LevelPlay + Meta publisher-control read**, recorded as *"unverified rather than guessed"* when the doc pages 404'd — was **split out, not cut**, to **`SCRUM-107`** in the **backlog**, ⏸ gated on SDK selection (ADR-008 defers the SDK). ⚠️ **Two tickets in one session, both invisible from Jira alone: the board and `main` disagreed, and only reading the tree found it.** ⚠️ **THEN `SCRUM-89` — and this one was REAL work: the universal-link config genuinely did not exist.** `app.json` had the scheme and the package but **no `intentFilters`**, and there was **no `.well-known/` anywhere**. ✅ **Built:** `android.intentFilters` (`autoVerify: true` — **Expo SDK 57: *"required for Android App Links"***, without it the OS never runs the association check) + `ios.associatedDomains`, plus `public/.well-known/assetlinks.json` and `apple-app-site-association` (the **website half**, which this repo does not own) — and a **new dependency-free gate `check:links` (22 checks), wired into `check` AND CI**, so `npm run check` now reports **16 suites**. ⚠️ **It is a gate and not a code comment because the ticket's own warning is that the failure is INVISIBLE:** *"a universal link configured wrong fails silently and identically to not being configured at all."* ✅ **Fault-tested 3 ways, all red** — a wrong host turned **2** checks red **including the code↔config tie** (`inviteLink()` vs the `intentFilter`), a malformed fingerprint, and an AASA path that does not cover `/join`. ⚠️⚠️ **AND THE VERIFICATION FOUND A SECOND PREREQUISITE THE TICKET DOES NOT NAME: the Android fingerprint can only come from a SIGNED BUILD** (Expo: *"if you're using EAS Build … after creating a build"*) — and there is **no `eas.json`**, with **EAS login still open (`SCRUM-56`)**. So the cert SHA-256 and the Apple Team ID are **all-zero SENTINELS, not guesses**. The ticket is therefore **`In Review`, blocked on TWO things — the domain (`SCRUM-56` #6, PM) and a signed build** — and its acceptance (*a real tap*, or `adb shell pm get-app-links app.josspaperar` reporting `verified`) is **NOT met, and is stated as not met** rather than implied.


- **Session S45 · 2026-10-10 (same day) — WRAP-UP: `SCRUM-103.3` confirmed → `SCRUM-103` and `SCRUM-96` both closed `Done`, and the hand-over rewritten for the next session.** The PM: *"i checked the price 103.3 is good"*. ✅ **All three of `SCRUM-103`'s calls are now ruled:** **103.1 `Joss Paper Stack`** — ⚠️ **and it needed NO work, because the ruling ratified REALITY:** `SCRUM-100` had already corrected the boards (**5 visible names + 22 layer names**) on the strength of the README changelog, so **`Cash Bundle` is confirmed stale rather than a pending rename** — the good version of a naming ticket ✓. **103.2 `楼房` stands**, with **`祖屋` explicitly DECLINED** — so the ancestral-home reading **should not be re-raised as an open question**. **103.3 confirmed.** ⚠️ **The sequencing the PM asked for was honoured exactly:** they said *"after you fix scrum 101 i will have to check again"*, so 103.3 was **brought back for the re-check rather than decided** — ✅ and **the consequence is the one that matters: doc 10, a LOCKED economy document, is NOT moved.** The alternative was editing a locked spec to match a design board. ✅ **`SCRUM-96` therefore closes the same day** — its bug (the mixed-script ZH boards) was **already fixed and verified** (**zero traditional characters**, swept from the **vendored OpenCC table, not a hand-typed list**: exactly **6** — `誠·對·準·邊·拋·鍾` — on **15 layers / 6 boards**, version **`S37i`**, all **1:1** so no reflow was possible), and `SCRUM-103` was, in its own words, *"the only reason `SCRUM-96` is parked `In Review` rather than `Done`."* ⚠️ **One limitation is RECORDED, not implied: the Penpot file remains a MANUAL sweep.** CI cannot reach Penpot, so the durable guard is the **code** (`check:lib` §15, from `src/lib/zh-script.ts`) and the **design file is verified by hand** — ⚠️ **a board is not a source of truth for script**, which is exactly how the `i18n.ts` mismatch survived for months. ✅ **THE SPRINT IS NOW CLEAN AND ALMOST EMPTY:** S43–S45 closed **seven** tickets (`SCRUM-79` · `87` · `94` · `96` · `103` · `104` · `105`); what remains is **`SCRUM-53`** · **`SCRUM-56`** (`In Progress`), **`SCRUM-87`** (`In Review` — closes on the **PR #32** merge) and **`SCRUM-11` · `SCRUM-63` · `SCRUM-89`** (`To Do`) — ⚠️ **every one gated by something not doable from a session**: the device, the PM's provisioning, a research pass, or the merge. ⚠️ **PR #32 is OPEN and the PM reviews it OFF-SESSION** (it carries the `SCRUM-87` fix, the `SCRUM-79` correction, and the S44 + S45 docs) — **verified state: `main` = `92ad0d0`, branch `cline/scrum-94` = `3910166`, both CI jobs green.** ✅ `npm run check` **exit 0** · sprint audit **returns nothing** · **US$0.00**.


- **Session S44 · 2026-10-10 (same day) — ✅ ALL THREE PM VISUAL CONFIRMATIONS GIVEN: `SCRUM-94` · `SCRUM-104` · `SCRUM-105` ALL CLOSED `Done` — and 104's deferred half became a NEW TICKET, not a note.** The PM: *"for 104 i can accept it for now, will decide again on actual device, 105 is also fine, 94 is also fine."* ⚠️ **104's `on glass` criterion is DEFERRED, NOT waived.** It changes the height of **six signed-off boards** and the fix has never been *seen* — the sweep's surface resolver is an approximation (it models no groups, shadows, gradients or masks, and walks siblings in paint order rather than rendering), so **the geometry is objective and the appearance is not**. Because a **future PM decision must live in Jira, not a comment**, it is now **`SCRUM-106`** — 📱 *Device re-check: the six confirm dialogs after the 54px card growth* — in **`SCRUM Sprint 2`** with the other device work (labels `device` · `pm-action` · `ui` · `penpot` · `verification`), **linked to `SCRUM-104`**, carrying **AC 1 VERBATIM** (*"Confirm on the board(s) — and ideally on glass — whether the cancel/no-thanks label really sits on the scrim"*) plus AC 3's re-check. **Split out, not cut** — the discipline `SCRUM-88`/`89`/`90` used for `SCRUM-50`. ✅ **Before closing anything I checked the deliverable was actually SHIPPED, not just built:** `git diff origin/main HEAD -- design-system/ src/` is **empty** and `penpot-pairs.json` reads **17 pairs in BOTH** `origin/main` and the worktree — so `Done` describes the shipped state rather than a branch's state. ⚠️ **`SCRUM-105`'s AC 3 is satisfied by a RECORD, not a comment:** doc 19 **§12.22** holds the `Tan Family` ruling and its reasoning, and doc 19 **§931** lists it under *"Legitimate Latin — recorded so a future sweep does not mangle it"* — i.e. **where the boards are built from**. ⚠️ **And the ratification is option (a): `陈氏` survives ONLY as a create-name hint chip** — ⚠️ **it is ALSO a tablet name** (the matriarch), which is exactly why the tablets were excluded by layer name rather than by a search-and-replace. ⚠️ **`SCRUM-103.3` is now the one open PM re-check** (unblocked when `SCRUM-101` landed; **`SCRUM-96` closes with it**). ✅ `npm run check` **exit 0** · **US$0.00** — Jira + docs + a read-only git verification.


- **Last session (S43) · 2026-10-10 — `SCRUM-87` ✅ THE SQL SUITE IS GREEN: `pr3_verification.sql` now 87 checks, exit 0 — and the ticket's TWO defects were FOUR.** ⚠️ **The two it could not see are the ones that matter**, because `assert_true` RAISES: the file aborts at its FIRST failure, so *a pre-existing red MASKS a new red* and **nothing downstream had ever executed**. **(a)** `set local role authenticated` is a **no-op** under psql autocommit → the `$auth$` block ran as the **owner**, and *"an authenticated INSERT into `ledger_events` is DENIED"* saw it **succeed**; ✅ **fault-tested, not assumed** — reverting reproduces `✗ FAIL: authenticated INSERT into ledger_events — expected an error, but the statement succeeded`, ⚠️ **at the ticket's own line 483, which `git show HEAD:` proves is `$auth$;`** (psql reports a failure *inside* a block at its terminator — so the ticket's diagnosis was right). ⚠️ **And its stated fix was INCOMPLETE:** `set_config('request.jwt.claims', …, is_local := true)` on its own statement is the SAME transaction-scoped trap, so it evaporated before the block ran → both are now **session-scoped** (`set role` · `false`); the `perform set_config(…, true)` calls INSIDE the blocks are correct and were left alone. **(b)** `SCRUM-79`'s cap made `正中 + new ground + streak = 1,650` **unreachable** — the file burned FIVE times on ONE capture, so the 3rd+ throw graded **Devout, 1,250** → a **fresh capture** for the first-throw case, and ⚠️ **the shared-capture burn was KEPT rather than deleted: it is now an assertion of the NEW rule** (`a RETHROW sending accuracy 0 is CAPPED at 虔诚 Devout — never 正中`). **(c)** ⚠️ **NEW: `select id from public.clans where code = …` ONLY EVER WORKED AS THE OWNER.** `0015` grants SELECT **column-by-column** and `code` is deliberately **not** granted (`SCRUM-86`), so the **filter itself** is refused — it could not fail while the role switch was broken, and it **appeared the moment (a) was fixed**. Now resolved through **`preview_clan` → `clan_id`**, i.e. the only path a client actually has. **(d)** ⚠️ **NEW: the harness counted its OWN leftover residue.** `count(… integrity_flags … 'daily_award_ceiling') = 1` read **2**, because `integrity_flags.user_id` is `ON DELETE SET NULL` — the pre-clean deletes the **profiles**, which **orphans** a previous run's flags instead of removing them; and that is not hypothetical, because a run **succeeded through `$svc$` (committing its rows) and then died at the auth trap**, so the foot's teardown never ran (the flag was found as `proposed: 1650, already: 49400`, `user_id` NULL). ✅ **The durable fix is not another delete list: the pre-clean and the teardown are now LITERALLY THE SAME FUNCTION** (`pg_temp.pr3_teardown()`, hoisted above the fixtures) — *"undo a previous run"* and *"undo this run"* are the same job, and the pre-clean had **already drifted**: it re-implemented 3 of the 4 deletes and was missing exactly this one. **(e)** The cap's new burns pushed the section testing the **DAILY** ceiling to its **7th** `submit_burn` in the minute → refused as `shrine is busy`, **a different rule's failure wearing the mask of the one under test**; that section now clears `rate_counters` first, as the 6/min section below it already did. ✅ **Proved, not asserted:** **87/87, exit 0** · **three consecutive runs from a deliberately DIRTY database, all exit 0** — the re-run safety the file claims in its own header and did not have · ⚠️ **AND BOTH RUNNERS: autocommit (as `run-sql-tests.sh` runs it) AND `psql -1` single-transaction (as the documented throwaway-migration path runs it) both exit 0** — which **closes the ticket's last open note**: its *"`psql -1` is not a drop-in fix, it then fails at *the ceiling breach is LOGGED to integrity_flags*"* was **the RESIDUE and nothing else** (that stale flag is what the pre-clean now sweeps), so the file is genuinely runner-independent · **the full suite in glob order: 246 assertions, one pass** (ai_budget 17 · clan_management 109 · invite_sharing 25 · pr3 87 · rethrow_cap 8), so *"one red file makes a second, unrelated file look broken"* is gone too · **fault-tested twice** (1650→1601 → RED; `set local` → RED) · **zero residue afterwards** (`auth.users` · `profiles` · `clans` · `integrity_flags` · `burns` all 0) · `npm run check` **exit 0** (16 migrations · 34 ADR · 387 lib · 40 contrast · 13 credits-ladder). ⚠️ **CI does NOT run the SQL suite** — it needs a local stack, so CI covers only the **structural** `check:sql` (16/16); these 87 assertions are proven **locally**, which is the ticket's scope. **US$0.00** — local stack, local runs, no fal.ai call, nothing deployed. ⚠️ **Lesson: when you change behaviour a red file asserts, diff the failure LINE, not red-vs-green — and distrust a harness whose clean-up is written twice.**


- **Session S39 · 2026-10-10** — ✅ **`SCRUM-94` CLOSED (`In Review`) — the two findings the SCRUM-93 sweep left behind, and the emoji question ANSWERED BY TEST.** ⚠️ **It began BLOCKED:** both Penpot tools answered *"No Penpot instance connected for user token"*, and since **both** findings are artwork changes it needed Penpot open — recorded in Jira rather than worked around. **Finding 1 — the `0e8` success disc.** `card · disc` was **`#d4af37` (`--gold`) carrying a `--on-color-cream` glyph = 1.99:1** (36 px → the **3:1** large bar). Fixed to **`--disc-gold #887023` = 4.52** on **EN + ZH** — the value `tokens.css` L95 documents for exactly this pair, and the value the file **already uses on four League avatar discs**; the `0e8` disc was the outlier. ⚠️⚠️ **THE EMOJI CAVEAT IS NOW A MEASUREMENT, NOT A GUESS: the 🧧 glyph's fill is NOT rendered.** Exporting that layer with its own `#fff8e8` and with `#ff0000` returns **byte-identical PNGs** (same hash, same length), while **the same test DOES change a normal text layer's bytes** — so the **1.99 is NOMINAL on screen**; the emoji paints in its own colours. The disc is darkened **anyway**, on the ticket's own *"the disc's fill is wrong either way"*: the **declared** pair must be compliant for any renderer without a colour-emoji font, and the disc had drifted off the design system's disc token. ⚠️ **My first version of that test was FLAKY and I nearly shipped its verdict** — with no tick between the fill write and the export, one control shape reported `rendered:false` and another `true`; redone with a delay + **two** controls + a repeat, all consistent. **Finding 2 — the `7 Store` "Owned" chip.** `#07795c` (**`--malachite-deep`**, a **DISC** colour — it is in `tokens.css`'s `DISCS_ALREADY_OK`) used as **TEXT** on a 12 %-malachite tint = **4.42:1**, 0.08 short. Swapped to **`--malachite-text #0a7359` = 4.77** — the value the file already uses for green-on-light text (four League "weekly move" labels). ⚠️ **Same role inversion as SCRUM-93**, whose real content was that a **disc** colour is not a **text** colour. ⚠️ **And the backdrop is NOT `--paper`:** the chip's `#0e9b78 @ 0.12` sits on the CARD `#fbf7ee`, compositing to **`#dfece0`** — over `--paper` it would be `#d9e6db` / **4.18**, which is *worse* and is the wrong surface (the ticket warned about exactly this). ✅ **Saved as named Penpot version `S39 · SCRUM-94 — 0e8 disc + 7 Store Owned chip (revn 358)`** via `penpot.currentFile.saveVersion()` — ⚠️ **the version endpoint EXISTS**, and my first pass repeated the three-session-old claim that it did not (corrected in the manifest `_source` and `follow-up-items.md`). **The gate grew 7 → 11 pairs** in `design-system/penpot-pairs.json`, **fault-tested both ways**: disc → `#d4af37` = **2 failed / 1.99** · chip → `#07795c` = **2 failed / 4.42** · restore → **12/12 green**. ✅ Whole-file sweep after the edits: **126 chip pairs, 0 failures**. ⚠️ **I ran the three fault-test commands CONCURRENTLY first and got a muddled, self-contradicting result — re-run sequentially with `grep -c` proving each edit actually applied.** ⚠️ **And a NEW finding, filed not fixed: `SCRUM-104`** — on **6 modal boards** the `btn · cancel` / `no thanks` label sits **below its own dialog card** (paint order 33 scrim → 34 dialog → 39 label; the label's box is **14 px past** the card's bottom edge), so it composites onto the scrim at **≈2.4–2.6:1**. That is a **LAYOUT** fix, not a colour swap, and it is **reported-not-asserted** by the sweep, so it needs an eyeball first. ⚠️ **Left `In Review`, not `Done`:** the disc change is visible on two **signed-off** boards and buys **no on-screen contrast** (the emoji is colour), so a PM may prefer the bright gold — a one-line revert. ⚠️ **SUPERSEDED — closed `Done` in S44:** the PM confirmed (*"94 is also fine"*) and **kept the darkened disc**.

- **Session S41 · 2026-10-10 (same day)** — ✅ **THREE PM INSTRUCTIONS ACTIONED: `SCRUM-79` option A BUILT, the DEVICE TICKETS DEFERRED to a new Sprint 2, and the DOMAIN BOUGHT.** **(1) `SCRUM-79` → `In Review` — the rethrow cap is now SERVER-side.** ⚠️ **Option A as written said *"pass a per-capture attempt count into `submit_burn`"*, and THAT WOULD HAVE BEEN BYPASSABLE BY CONSTRUCTION** — a tampered client just sends `1`. It turned out not to be needed: **a MISS still writes a `burns` row** (S9), so *"a prior burns row exists for this (actor, capture)"* **≡** *"this is a rethrow"* — **nothing the caller can lie about**, which is the whole point of ADR-005. Migration **`0016`** — ⚠️ **a NEW version number: plpgsql has no partial replace and an applied migration is never edited**; the body is **0007's byte-for-byte, plus the cap**, signature and GRANTs unchanged. ✅ `check:sql` **16/16 structurally sound** · `db reset` **16/16 applied from the files** · ⚠️ **a NEW self-contained test `supabase/tests/rethrow_cap.sql` — 8/8, exit 0** — **self-contained ON PURPOSE: `pr3_verification.sql` is RED on the unrelated pre-existing `SCRUM-87`, and `assert_true` RAISES, so a red run aborts before any later assertion — a test that cannot run is not a test.** ⚠️⚠️ **FAULT-TESTED: re-applying 0007 (the pre-cap body) turns R2 RED with `got bullseye`, while R1 (the control) stays GREEN** — so it is not "always devout" and it fails for the right reason. ⚠️ **My first `R7` row was WRONG and the failure WAS the finding:** I asserted another member burning my capture would be uncapped — the server refused it outright (*"is not a styled capture owned by the actor"*), so the per-actor scope is belt-and-braces and the **ownership** check is what holds; the row now asserts that. ✅ **PUSHED AND VERIFIED LIVE — `SCRUM-79` CLOSED `Done`.** The PM ran the deploy, and the cap was verified **three ways via the Supabase connector**: the history row exists (`20261010100000`), the remote is **16** with **NO drift** against the 16 local files, ⚠️ **and `pg_proc.prosrc` for `submit_burn` actually CONTAINS the cap** (the comment at offset 9271, `capture_id = v_capture_id` at 10283, `v_band := 'devout'` at 10326). ⚠️ **That third check is the one the CLI cannot do, and the one that matters: `migration list` proves a version STRING is recorded, not that the function BODY changed** — a history row can exist while the body is the old one, which is the false-green S35b hit. ⚠️ **So a tampered client on the deployed backend can no longer farm bullseyes, and the promise to the cultural reviewer is now kept by the SERVER** rather than by a client a cheater controls. **(2) THE DEVICE TICKETS ARE DEFERRED.** ⚠️ **There was no Sprint 2 — it had to be CREATED** (`SCRUM Sprint 2`, id **34**, 2026-10-16 → 10-30, board 1). ⚠️ **The only open `device`-labelled ticket is `SCRUM-88`** (`SCRUM-64` is Done) — **and `SCRUM-92` went with it**, because its one outstanding item is also a device screenshot (AC 6). Both **read back** in Sprint 2. ⚠️ **`SCRUM-53` was NOT moved** — it is a build ticket, and its device half is `SCRUM-88`/`SCRUM-52`. **(3) THE DOMAIN `josspaperar.app` IS BOUGHT** → **`SCRUM-56` #6 done**, **`SCRUM-89` unblocked**. ⚠️ **Unblocked ≠ done: `SCRUM-89` still needs a HOST, the app's signing-cert SHA-256 (⚠️ it differs debug vs release), and a REAL TAP** — and the tap is device-gated, so **89 cannot close in Sprint 1 either.** ⚠️ And the domain unblocks **only** the canonical `https://` link — the custom scheme and the in-app QR path already worked. ✅ `npm run check` **exit 0** · `tsc` **0 errors** · **US$0.00**.

- **Session S40 · 2026-10-10 (same day, SCRUM-104)** — ✅ **`SCRUM-104` RESOLVED (`In Review`): on six confirm dialogs the "Cancel" / "No thanks" label had ESCAPED its dialog card, and the fix was LAYOUT — every card grew 54px.** The ticket was filed as a **LEAD** (the sweep *reports* `otherFindings` and does not assert them), so the first job was to CONFIRM it — done three ways: **geometry** (the label's top sits **exactly 14px below the card's bottom edge, on all six boards identically**), **paint order** (`overlay · scrim` 33 → `dialog (bg)` 34 → title/body/button → **the label 39**), and an explicit check of the **resolver's blind spots** (no gradients, images or shadows over it). ⚠️ **My first pass carried a FALSE POSITIVE I had to catch:** I tested for a mask with `!!s.isMask`, but **`isMask` is a FUNCTION, not a boolean** — so it read `true` for **everything**, and my initial "the scrim is masked" note was worthless. **Root cause, uniform:** the card's bottom padding below its **last content** is **exactly 20px on all six boards**, and the label sits **14px past** that edge. ✅ **Fix: each card grew by exactly 54px = the label's height (20) + the card's OWN 20px padding + the 14px gap** — 230→**284** · 279→**333** · 340→**394**. ⚠️ **The label's COLOUR was not touched** (it stays `--ink-soft #4a463f`, which is right on a light surface) — a colour swap would have been the wrong fix, exactly as the ticket said. ✅ **`#4a463f` on the card `#f5f0e8` = 8.27:1** (was **2.37–2.60**), and the **whole-file sweep now reports 0 below-threshold findings** (was 6). ✅ **The gate: `penpot-pairs.json` 11 → 17 pairs**, fault-tested (the six put back on the scrim `#88837d` → **✗ 6 failed at 2.50** → restore → **✓ 18/18**). ✅ Penpot version **`S40`**. ⚠️ **Parked `In Review`, not `Done`: the fix has never been SEEN** — it changes the dialog height on **six signed-off boards**, and AC 1's *"ideally on glass"* is still unmet (the device has not arrived). ⚠️ **SUPERSEDED — closed `Done` in S44:** the PM accepted it (*"for 104 i can accept it for now, will decide again on actual device"*), and **the `on glass` half is now `SCRUM-106`** (Sprint 2), not a waiver. ✅ `npm run check` **exit 0** · `tsc` **0 errors** · **US$0.00**.

- **Session S39b · 2026-10-10 (same day, after the PM's batch)** — 🎯 **SIX PM RULINGS ACROSS FOUR DECISION TICKETS, ALL RECORDED IN JIRA, AND ONE OF THEM SHIPPED.** **(1) `SCRUM-90` → `Done`:** *"option A is fine"* — **hold + resume stands, no automatic drain is built**, and the ticket is explicit that this does **not** claim doc-14 queue semantics (the join resolves **with one tap**, not by itself). **(2) `SCRUM-101` → `In Review`, IMPLEMENTED:** the PM: *"we should follow doc 10 … USD1.55 per 1000 credits should be the lowest floor price which should be the BEST VALUE which is the 10000tokens offer price."* ⚠️ **That overrules the ticket's own premise** — it asked whether to rewrite doc 10 §3 so `$1.55` becomes a **CEILING**; the answer is **no, doc 10 stands and the SHELF was under-charging it** (base `$1.20`). So `credits-ladder.json` base **120 → 155**: **1,000 `$1.60` · 3,000 `$4.75` · 6,000 `$9.40` · 10,000 `$15.50`** at **1.600 / 1.583 / 1.567 / 1.550** — a **unique** BEST VALUE on the 10,000 carrying **exactly `$1.55/1,000`**, which is also the **lowest rate in the shelf**. ⚠️ **The old `$1.55` CEILING check had to go and the replacement is STRONGER:** with the best rate pinned at the spec, every smaller bundle is necessarily **above** `$1.55`, so the gate would have failed a *correct* shelf; it now asserts **the largest bundle carries doc 10's rate AND that rate is the cheapest credit in the shelf**. **Fault-tested both ways** (10,000 → `$12.00` = **3 failed**; the 1,000 → `$1.50` = **4 failed**; restore → **13/13 green**), all **16 board prices** re-drawn and **read back**, badge still the formula's winner on all four, Penpot version **`S39b`**. ⚠️ **Two things were left to the PM and BOTH ARE NOW ANSWERED (2026-10-10):** *"1.55 is our economic floor pricing for economic viability so that is the lowest we can charge"* — ⚠️ **so the shelf is CORRECT as built** (`$1.55` is the **floor**, the cheapest anyone may pay, and the `$1.19` in doc 09/10 is the *cost break-even*, not the price floor); and the **+$0.02/step is retained** unchanged. ✅ **`SCRUM-101` closed `Done`.** **(3) `SCRUM-102` → `Done`:** the 15 中文 strings are **accepted for now**; **`功德点` is correct** so the board's `功德` was fixed (`ZH · 8c 历史`); and ⚠️ **CLAN NAMES ARE NOT LOCALISED** — *"if they input english clan name while the app language is chinese do not translate"*. The app already obeyed it (`isValidClanName` is script-blind; names render pass-through), and **`check:lib` §9 now asserts it** (中文 / English / mixed all accepted; 中文 measured by **character**; the rule is **script-blind**) — `lib` **382 → 387**. **(4) `SCRUM-103` → `In Review`:** **`Joss Paper Stack`** ✓ (already the shipped name) · **`楼房`** ✓ (declined `祖屋`) · ⚠️ **103.3 DEFERRED** — the PM re-checks it **after 101**, so `SCRUM-96` **stays `In Review`**. ⚠️ **(5) `SCRUM-105` — FIXED (`In Review`), and the PM's ruling extended the rule to TABLET names:** *"Clan names and tablet names should just show whatever the user inputed language agnostic."* ⚠️ **My first description was an over-generalisation and I corrected it on the ticket** — the demo clan's name was not locale-mapped, it was **inconsistent board-by-board in BOTH locales** (the `SCRUM-98` class: *same-state proves the state, not the quality*). ✅ **Standardised to `Tan Family`** — the file's own recorded convention (`SCRUM-98`'s *"legitimate Latin — do NOT fix"* list) and what the **newest** boards already used: **10 layers / 8 boards, `陈氏` → `Tan Family`**, each edit **asserting its previous value first** so a drifted layer could not be silently overwritten. Read-back: **22 layers / 16 boards**, and the **only** remaining `陈氏` are the create-name **hint chips**. ⚠️⚠️ **AND `陈氏` IS ALSO A TABLET NAME** (`tablet · right (陈氏)`, the matriarch) — a naive search-replace would have **renamed a dead ancestor**; the tablets were located by their own layer names and **excluded**. ✅ **The tablets already obeyed the rule**: `EN · 1s2` renders **Chinese** tablet names (陈德海 · 陈大文 · 陈氏) — the input, untranslated — ⚠️ **which looks like a defect to a copy sweep and is the rule working.** ✅ `npm run check` **exit 0** · `tsc` **0 errors**.

- **Session S37 · 2026-10-10** — ✅ **`SCRUM-93` FIXED, AND THE GATE GAP CLOSED — the fix was 4 boards, not the 2 the ticket listed.** The PM bought the **floor device** (**POCO C81 Pro, S$157.73** → `SCRUM-52` closed, doc 14 §1 named; ⚠️ **not a shortlisted model, S$7.73 over budget**, so the floor **stands** and no ADR applies — but ⚠️ **4 GB is the band's *top edge*, so the strict 3 GB Go-class case stays unproven**) — ⚠️ **and it had NOT BEEN DELIVERED at session close**, so the hardware gate is satisfied **on paper only** and `SCRUM-88`/`SCRUM-51` stay blocked in practice. Then `SCRUM-93`: the `0e3` role chip was **`#7b621f` (`--gold-text`, a *cream*-backdrop token) on a `#d4af37` gold FILL = 2.77:1** — the exact role inversion `tokens.css` warns about. Fixed to the treatment **the PM-approved S36 pill already used** — ink `#1a1a1a` on gold = **8.28:1** (re-derived, never copied). ⚠️ **The sweep found the SAME component on 2 more boards the ticket never listed** (`EN/ZH · 0e12 Clan / state · already a member`), also 2.77 — so **all 4** were fixed; fixing "the two `0e3` chips" would have been a half-fix. **The durable half is the gate:** `check:contrast` reads `tokens.css` + the app and **cannot see Penpot**, so a new **part 3** asserts **`design-system/penpot-pairs.json`** (a frozen snapshot of the board pairs, incl. a **control** pair — `#7b621f` on cream at 5.13 **must stay green**, because this is a role inversion, not a bad colour), refreshed by **`penpot-sweeps/penpot-contrast-sweep.js`**. **Fault-tested four ways, all red:** manifest fg → `#7b621f` (1 failed) · `min` quietly lowered (rejected — the requirement is *derived* from the text size) · manifest gutted (1 failed, 0 passed) · and **live in Penpot** (2.77 FAIL → restore → 8.28 PASS). ✅ Live sweep over the whole file: **122 chip pairs, 8 role chips, 0 failures**. ⚠️⚠️ **My own first sweep was WRONG and produced 191 false findings** — it read `fillColor` but **ignored `fillOpacity`**, so a **12 %-gold tint on paper** became a phantom "solid gold" backdrop (trap 1 in the sweep). ⚠️ **Two adjacent findings are filed, not silently fixed** (they change the artwork, and one is an emoji whose fill may not render): **`SCRUM-94`**. **US$0.00** (Penpot + local gates). ✅ **THEN `SCRUM-92` — THE HOME CLAN PILL IS BUILT** (`src/lib/clan-pill.ts` + `src/components/clan-pill.tsx` + a Home header row, on **real `myClans()` data**, at the geometry **measured** off Penpot: 236×44 · r14 · ink-on-gold chip · **one glyph, two states**). **34 new `check:lib` assertions (321 total)**, fault-tested red twice; ⚠️ it routes to the **existing** switcher — no second one. ⚠️ **It is `In Review`, NOT `Done`: AC 6 needs a device screenshot and the phone has not arrived.** ⚠️ **AC 5 could not be met as written** — it wants the board's *simplified* ZH while the shipped table is *traditional*, so the pill reuses the shipped keys (no mixed-script screen, no forked vocabulary) and the choice was filed as **`SCRUM-95`** (⚠️ it had **no ticket at all** before). ⚠️ Also corrected the same day's own docs: the device is **purchased, NOT delivered**. ✅ **THEN `SCRUM-95` — SIMPLIFIED CHINESE, decided and GATED** (PM: *"Simplified Chinese. Has a significant larger market."*). The **whole** `zh` table moved at once — a partial flip would have made a mixed-script screen — plus the ZH copy in `burn.tsx` · `aim.ts` · `catalogue.ts` · `quota.ts`: **11 files, 24 lines**. ⚠️⚠️ **My first conversion used a hand-typed list that missed 13 characters, and the check I wrote to verify it grepped only for characters the list already knew — it reported clean over a broken table.** Redone from **OpenCC's** mapping, vendored as **`src/lib/zh-script.ts`** (2,965 pairs), with `check:lib` **section 15** enforcing it (**321 → 335**; fault-tested red twice). ⚠️ **Two word-level fixes the *spec* caught, not the tool:** `連結`→**链接**, `身分`→**身份**. ✅ **`SCRUM-92` AC 5 is now satisfied** — the pill's `role_head` key resolves to **族长**, matching its board. ⚠️ Filed **`SCRUM-96`**: the Penpot boards were only *mostly* simplified (**7 strings still traditional** — I over-claimed otherwise), and that sweep was **incomplete** at the time (plugin tab unreachable) — ✅ **COMPLETED LATER THE SAME SESSION: the boards now hold ZERO traditional characters** (exactly 6 chars — `誠·對·準·邊·拋·鍾` — on 15 layers / 6 boards, version `S37i`; swept from the **vendored OpenCC table, not a hand-typed list** — ⚠️ and my hand-typed attempt reported **58 hits of which ~4 were real**). ✅ **THEN `SCRUM-97` — the reviewer found 中文 panels showing English, and NO GATE COULD SEE IT** (`tsc`, `check:lib` 382 and `check:contrast` were all green). Three causes: `burn.tsx`/`capture.tsx` **never imported `t`** (18 literals, several *bilingual* — `开始 · Begin`); four sites rendered **`{value.zh} {value.en}` — both languages in every locale**; and ⚠️ **the catalogue had no Chinese at all**. Fixed with a **`localized()`** picker + **21 keys** (ZH from the boards where they exist — `上滑对准火心抛入` · `三次已尽。` · `功德点`) + the five store names from `ZH · 7 Store / 商店`, and a **new `check:copy` gate** wired into `check` **and CI**. ⚠️⚠️ **My first version of that gate was BLIND — it skipped any line with `style=` (nearly every JSX line) and printed "✓ all 3 copy checks passed" over the defect it had been handed.** It now carries a **positive control**; fault-tested red three ways. ⚠️ **AND `SCRUM-98` — the reviewer followed up: *"Zh-1g is still bilingual at least."* ⚠️ It was not bilingual, it was an UNTRANSLATED CLONE of its EN board** (10 pure-English strings, only the offline banner in Chinese) — and *"at least"* was right: **24 ZH boards, 107 strings.** The method refuses to invent: every string was **copied from a same-state twin** — a same-named layer on a sibling ZH board *whose own EN counterpart carries the identical English*, because **layer names alone are not enough** (`1` and `1a` differ under the same `hint · cta` name). **98 strings across 14 boards done** (versions `S37f`/`S37g`); ✅ **`1g` verified 17/17 — characters AND ink identical to its twin, zero Latin left.** ✅ **CLOSED — 104 strings / 14 boards — and ✅ the verification finished after the tab was restarted:** 924 layer-pairs compared with EN · **888 equal · 34 MORE COMPACT · only 2 taller, neither a defect** ⇒ **zero wraps introduced**. ⚠️ **AND THE 6 "NO TWIN" STRINGS WERE MY OWN BUG**: the token→board map indexed **ZH and EN boards into one lookup**, so a ZH board was sometimes compared **against itself as the EN board** and a valid twin was rejected — *it looked like principled caution*; twins `供品`/`装饰`/`没有实物？选一件` exist at the **same layer names**, same state **PROVED**, all 6 now byte-identical **including box geometry**. ⚠️ **`textBounds` is STALE in the call that sets `characters` — read bounds in a SUBSEQUENT call.** The **legitimate Latin must not be "fixed"** (invite codes, `AR`, `Tan Family`); ⚠️ **`Xiao Chen` left for a human.** ⚠️ **AND `SCRUM-99`'s THREE DECISIONS ARE ANSWERED AND APPLIED — House = `楼房`, `积分` = Store Points with `点数` = credits, and the credits cash shop survives as its own Credits page.** ⚠️ **That last answer exposed MY OWN ERROR: board `9` ALREADY WAS the Credits page** (the `9c`/`9d` Credits tab pointed at it) and my standardisation had converted it to an offerings store — which is why the PM said the page was "missing". ⚠️ **The proof was in the interaction DESTINATIONS, which I had never read: `EN · 9 / switcher · Decorations` was labelled "Daily gift" and correctly linked to `9c` — the LAYER NAMES were stale, not the labels, and I "fixed" the labels and inverted a correct link.** ⚠️ **THE TWO LESSONS ARE MIRRORS — with the offering name the BOARD was right and the code stale; with the switcher the LABELS were right and the layer names stale. A layer name is not evidence about the label; the interaction destination is. Read the interactions BEFORE editing.** ✅ **Built (`S38c`–`S38g`): the Credits page CREATED (`9e`/`9f`, EN+ZH, content restored verbatim from the board's own pre-conversion text), the Daily gift ORPHAN WIRED FROM THE HOME STREAK (`inbound 2 → 36`, all 34 streak layers), two more wrong links fixed (the `Decorations` tab → `7b`; Daily gift's back → Home), 4 boards renamed off "credits", 10 House edits, 11 currency edits.** ✅ **doc 10 §3 unchanged — the Credits page IS its cash shop.** ⚠️ **OPEN: the Credits page's value lines still show `≈20 photos` (flagged — photo counts were the reported defect), and the non-featured bundles read `price TBD`.** **US$0.00**. Board `9`'s card **titles were credit amounts**, its prices read `price TBD`, its yellow "value" slot showed **photo counts**, and it had **no cash chip** — while ⚠️ **board `7 Store` already did it right**, so the fix was a **COPY**: **104 edits** on `9`/`9b` (EN+ZH) → offering **names** as titles, **cash + Store Points** as prices, **photo counts gone**, the credits chip → **cash** chip. ✅ **84 layers verified byte-identical in ink AND box to the source board — zero reflow.** ⚠️ **AND IT FOUND A YEAR-OLD NAME: the boards said `Cash Bundle`, which the README changelog (2026-09-25) records was renamed to `joss-paper stack` — the BOARDS were stale, not the code.** ✅ **5 names + 22 layer names fixed.** ⚠️ **Lesson: when a board and the code disagree, check the changelog — do not assume the board is newer.** ⚠️ **`SCRUM-99` IS A `🎯 Decide:` TICKET AND IT BLOCKS `SCRUM-100`: (1) the House is 4-way inconsistent (`House`/`Family House`/`楼房`/`祖屋`); (2) ⚠️ `点数` means BOTH currencies in 中文 (Store Points on `7d`/`7e`, credits on `3c`/`9c`/`9d`; `积分` is the other word for Store Points); (3) ⚠️⚠️ `doc 10 §3 LOCKS 'photo_credits in: cash shop ($1.55/1,000)'` — and board `9` WAS that shop, so converting it leaves the credit source with NO SCREEN; if the cash shop stays, `SCRUM-100`'s board-9 work REVERTS.** **US$0.00**. Swept **from the vendored OpenCC table, not from memory** (1,364 ZH layers → distinct characters → intersect): **exactly 6** (`誠·對·準·邊·拋·鍾`) on **15 layers / 6 boards**, converted (`S37i`), re-dumped, **0 remaining** — all 1:1, so no reflow is possible. ⚠️ **My own hand-typed scan reported 58 hits of which ~4 were real** (it MISSED `拋`, and invented five false positives — `分`·`身`·`馗`·`擦`·`虔` are identical in both scripts): **`SCRUM-95`'s missed-13 reproduced on a new surface. Load the reference set; never type it.** ⚠️ **And a real limit of `SCRUM-98`'s method surfaced here: copy-from-a-twin copies the twin's SCRIPT too** — the traditional `4 Burn` propagated `對準火心 —` into the `4b`/`4s` clones. **Same-state proves the STATE, not the quality.** **US$0.00**. — **previous (S36) · 2026-10-09** — 🎨 **THE HOME "CLAN CARD" IS A PILL — the premise was MEASURED, and it changed the answer.** `SCRUM-91` asked whether a scaffold entry satisfies *"Home is clan-scoped (clan card / switcher)"* or whether the card must be **designed + built**; the PM took the **design pass** first. ⚠️ **The pass killed the *card*.** Rasterising all **35** Home layers and solving for the largest empty rectangle returns exactly **one** region — **`x 230–486, y 180–280`**, the **header row** between the app mark and `btn · settings`; every other band is occupied (tribute/streak 280–328 · altar-state caption 332–350 · art 340–760 · CTA 856–922 · tab bar 944–1024). So the honest answer is a **header PILL** — `240,234` · **236×44** (≥44 px target) · r14 · `#eae2d2` + 2.5 px `#1a1a1a` inner stroke (the **`btn · settings` treatment**, so it reads as chrome) — chosen because it occupies space that is *already empty* and **moves nothing signed off**. Four new boards (**EN + ZH** × one-clan / 2+-clan), each a **clone** of its own Home board so **no signed-off board was mutated**; Penpot named version **`S36 · Home clan pill (SCRUM-91 option A)`**. ⚠️ **My FIRST placement was WRONG and a collision check caught it** — I put a full-width bar at y 282–338 on the strength of a **truncated** layer dump that hid the tribute/streak panels: the same failure class as the "12/12" migration count and the doc-15 misquote, saved only because the check was cheap enough to run. ✅ **0 collisions** on all four boards · inner boxes strictly sequential · contrast **re-derived** (name **13.52** · affordance **7.28** · chip label **8.28**). ⚠️ **A SIGNED-OFF BOARD CARRIES AN AA FAILURE:** `0e3`'s role chip (`EN · 0e3` **and** `ZH · 0e3`, `👑 …` 13 px/700) is `#7b621f` on `#d4af37` = **2.77:1** — failing AA (4.5) *and* the 3:1 large-text floor. It is **not propagated** into the pill (`#1a1a1a` on gold = 8.28); filed as **`SCRUM-93`**. ⚠️ **The durable half is the gate, not the chip: `check:contrast` reads `tokens.css` and the app, so it structurally CANNOT SEE a Penpot board** — a chip can fail AA there forever while every gate stays green, *despite* S21 having cleared 132 AA failures in this same file. Filed **`SCRUM-92`** (build the pill — `blocks` `SCRUM-46`) + **`SCRUM-93`**, **both moved into Sprint 1 and read back to confirm** the sprint field took. ⚠️ **Nothing was marked `Done` on the strength of the design pass alone** — the PM's call (*build now vs close `SCRUM-46` and split*) is what `SCRUM-91` still carries. **US$0.00** (Penpot only). — **previous (S35b) · 2026-10-09** — 🎯 **`SCRUM-86` ANSWERED AND BUILT: the invite code is now ELDER-AND-ABOVE, enforced by the DATABASE.** PM: *"limit link sharing to elder and above seniority."* ⚠️ **THE SPEC DID NOT CHANGE** — doc 15 §3's matrix has always read `| Invite new members (link · code · QR) | ✅ | ✅ | ❌ |` (Head ✅ · **Elder ✅** · Member ❌). **Two things had drifted from it:** `canInvite` returned `hasHeadPower`, justified by a comment that **MISQUOTED doc 15** as saying "Elder ❌" (⚠️ I repeated that misquote in my first Jira comment *before reading the document* — a claim about a doc is not the doc, the same failure as the "12/12" count earlier today); and **the database never enforced the row at all** — `clans_select_member` is TABLE-level RLS, so **any member could `select code from clans`**. Migration **`0015`** (new): the column becomes unreadable to clients, **`clan_invite_code(p_clan_id)`** (SECURITY DEFINER, elder+) is the only client path to it, and **`reroll_clan_code` had to be REPLACED** because its `returning code, name` reads a column the role no longer has. ⚠️ **RE-ROLL STAYS HEAD-ONLY — which is also the spec** (doc 07 §4.6 "re-rollable by a head" · doc 15 §5.1 "Head can re-roll it"): sharing a link and **retiring** it are different acts. **Client:** `canInvite` → `ELDER_PLUS_ROLES`; `fetchClanCode` now calls the RPC. **Tests:** new self-contained `supabase/tests/invite_sharing.sql` (**25 assertions**) + **11 new contract checks** (`check:clanapi` **81 → 92**) — a member refused, an elder/co-head/head allowed, ⚠️ **the member can read the ROW but not the COLUMN** (the pair is the point), ⚠️ an **elder is denied the column too** (unilateral), and ⚠️ **a grant-list guard** so a future column cannot silently vanish. **Fault-tested: the column-only revoke turns S7+S8 RED.** **Verified live after `db push` (now 15/15, no drift):** `/rpc/clan_invite_code` is exposed and `GET /rest/v1/clans?select=code` answers **401 `42501`**. ⚠️ **TWO TRAPS worth more than the change — see doc 19 §12.14:** **(A)** a **column revoke on top of a table-wide grant is a SILENT NO-OP** (column ACLs are additive) — the table-wide grant must be dropped and every other column re-granted, and that list is now **fail-CLOSED**; **(B)** ⚠️ **`supabase start` does NOT apply new migrations to an existing volume** — the persisted `supabase_db_JossPaperAR` made the first "it applied cleanly" a **FALSE GREEN**, caught only by reading `schema_migrations` instead of the exit code (**`npx supabase db reset`** is the fix; **verify STATE, not status**). ⚠️ **FOUND, NOT CAUSED:** `pr3_verification.sql` is **RED locally with or without this change** (proved by removing the migration) — it uses **`set local role`**, a **no-op** under a non-transactional psql run, so its "authenticated INSERT is denied" assertion runs as the owner; its failure also leaves residue that broke a later file's C7 until a reset. ⚠️ **Side effect, deliberate and pinned:** `anon` now loses the whole table (not just the column) — tighter, and PR-3's R4 already treats "not readable at all" as *"also reads nothing"* (asserted by S13). **Spend US$0.00.** ✅ **SPRINT BOARD RECONCILED the same day** (4 tickets had been **merged for days while the board still said `In Review`**): **`SCRUM-80` · `SCRUM-81` · `SCRUM-82` · `SCRUM-85` → Done**, each with the merge commit named and verified as an ancestor of `main` (`7161f4f` · `de18ee1` · `a076b88` · `b81a86e`). ⚠️ **The verification CHANGED two verdicts rather than rubber-stamping them:** **`SCRUM-46` stays `In Review` despite being merged** — its own Scope requires *"Home is clan-scoped (clan card / switcher)"* and `src/app/index.tsx` has only a **scaffold entry**, so marking it Done would cut an acceptance criterion; and **`SCRUM-53` stays `In Progress`** — two of its acceptance criteria (the run **on the Tier-F floor device**, and the cold-start/camera timings) cannot be met by the emulator, which `SCRUM-64` itself says *"is a **development** target, **not** an acceptance target"*. ✅ `SCRUM-80`'s summary was also rewritten — it still read as an **open question** after being answered. ✅ **`SCRUM-86` and `SCRUM-64` were then CLOSED Done the same day** — the bar was corrected: **a ticket's own acceptance criteria define done, not merge state** (86's enforcement is **live server-side**; 64's interim target has been *used* three times). ✅ **`SCRUM-50` was then CLOSED Done too** — with its residuals **split out, NOT cut**, each carrying the original wording verbatim: **`SCRUM-88`** (the device run + the ELDER sweep) · **`SCRUM-89`** (universal links + the store fallback) · **`SCRUM-90`** (🎯 hold+resume vs a real join queue). ⚠️ **Left: the Home clan card (the `SCRUM-46` scope call) · `SCRUM-52` (the gate on `SCRUM-53`) · `SCRUM-88` · `SCRUM-89` · `SCRUM-90` · `SCRUM-87`.**

- **Last session (S35) · 2026-10-09** — 🎯 **`main` was pulled (PR #28 merged) — and the first real finding was that the LIVE BACKEND WAS THREE MIGRATIONS BEHIND.** Verified, not assumed: `supabase migration list` read **remote 11 / local 14** — `0012`, `0013` and `0014` had **never been pushed**, so the entire merged clan system (`set_member_role` · `remove_member` · `leave_clan` · `rename_clan` · `delete_clan` · `clan_book`) **did not exist on the hosted project**. ⚠️ **The S34 handover claimed "12/12" — that was wrong.** `db push` applied all three; **`migration list` is now 14/14 with no drift**, and it is **proved by a real call** — the live PostgREST OpenAPI now exposes the full clan surface (`create_clan` · `join_clan` · `leave_clan` · `set_member_role` · `remove_member` · `rename_clan` · `delete_clan` · `clan_book` · `clan_role_of` · `is_clan_head` · `is_clan_member` · `preview_clan` · `new_clan_code` · `reroll_clan_code`). **Spend US$0.00.** ✅ **`SCRUM-50` BUILT — the QR invite** (branch **`cline/7421e`**, commit **`e3823fb`**): new pure **`invite-flow.ts`** (**+50 assertions**; `lib` **242 → 292**) · **`invite-qr.tsx`** (a RUNTIME QR — never the design's deliberately non-scannable placeholder) · **`clan-join.tsx`** (**one** join body for two entry points) · **`clan/scan.tsx`** (`expo-camera` `CameraView` + `barcodeScannerSettings: ['qr']` — **no new native module**) · **`join/index.tsx`** + **`join/[code].tsx`** (both link shapes) · **`invite-entry.tsx`** + **`held-invite.ts`** — **the HELD invite** doc 07 §4.6 names · `InviteCard` wired into create **and** manage. **Deps verified Expo-Go-safe BEFORE use** (`react-native-svg` pinned to SDK 57's **15.15.4** + `react-native-qrcode-svg`; **`bundle:android` exports clean at 4.5 MB** · **`expo-doctor` 21/21**) — which matters because there is **no `expo-dev-client`**. ⚠️ **THREE DEFECTS FIXED, each by writing the intent down as a test:** `invites.ts` **TRUNCATED a nine-character code** (`/join/ABCDEFGHJ` returned `ABCDEFGH` — the very guess its own contract forbids) · the scan duplicate check compared **raw payloads**, so the same code arriving as a link and then as a paste read as **two** scans · the join screen **collapsed "bad code" into "offline"**, telling a user their family's code was wrong when the shrine was simply unreachable — and the invite was **never retried**. Also fixed: the manage invite surface read `clan.code` from `myClans()`, which returns **`code: null` on purpose**, so a head **could never see their own code** — now an explicit `fetchClanCode`, gated by the pure `canInvite(role)`. **Both new gates fault-tested RED, then restored green.** **Left: the first DEVICE RUN of the clan screens, the tutorial AND the scanner (still nothing on glass) · the Home clan card (needs a Home design pass) · `SCRUM-52` · `SCRUM-86` (the invite-code posture — a PM call).** ✅ **PR #29 is OPEN into `main`** (`cline/7421e`, 3 commits) — ⚠️ **opened with the GitHub MCP server, NOT the `gh` CLI**, which answers **403** on this repo (trap 26 already said so; it is not a token-permission problem). ⚠️ **The universal link still needs the domain** (doc 19 §6.2 item 6): the route and the QR payload are already correct, and `josspaperar://` works today.

- **Last session (S34 wrap) · 2026-10-08** — 🎯 **`SCRUM-46`'s clan system is built END TO END on `cline/c1292`, and PR #28 is OPEN — `main` is still `a076b88`.** Three migrations: **`0012`** (role ladder + Book read path + RLS + anti-abuse) · **`0013`** (the head-exit ramp) · **`0014`** (⚠️ **the successor INHERITS the departing rank** — a departing `head` hands over to a new `head`, a departing sole `co_head` to a `co_head`, and a head leaving a co-head behind promotes **NOBODY**). Plus `clan-api.ts` · `clan-flow.ts` · `clan-ui.tsx` · **five clan screens** · a new gate **`check:clanapi`** · and **`SCRUM-85`** (the first burn is a **tutorial** — no clan, no points, **no AI spend**). ✅ **`SCRUM-84` answered and built** — *"hand over to a new head if no co-head, co-head if co-head already exists"*; ⚠️ this **deliberately reverses `0013`'s own rationale** that `head` was the founder's immutable fact — `clans.created_by` is still never rewritten, but headship now has a **line of succession**. Proved on a **real Postgres 17.11** by `clan_management.sql` (C1–C13, **109 assertions, exit 0**) — ⚠️ fixtures **A + H** are a deliberate **PAIR**: hard-coding `co_head` fails A, hard-coding `head` fails H, and only `set role = v_role` passes both. `check:clanapi` **81/81** · `lib` **242** · `check` reports **14 migrations** · **CI green on all 13 commits**. **Spend US$0.00.** ⚠️ **No device run** — nothing on glass — and **no `db push`**: the hosted project was last verified at **12/12**, so `0013`/`0014` are probably unapplied there. **Left: merge PR #28 · the first device run · `SCRUM-50` (QR, ⚠️ still in the backlog) · the Home clan card (needs a Home design pass) · `SCRUM-52`.**
- **Earlier in S34 · 2026-10-08** — **S34 · 2026-10-08**: **`SCRUM-46`'s clan management API — built, applied and proved against a real Postgres 17.11 — plus the post-merge docs reconciliation.** Verified against the repo, not asserted: `origin/main` = **`a076b88`**, and every PR through **#27** is an ancestor of it (**PR-1 → PR-4** = #9 · #11 · #13 · #14 · #18 · #20 · #21 · #23; then the device-found fixes #24 · #25 · #26 · #27). `npm run check` **green** — incl. `check:lib` **105**, whose new group covers the clan bootstrap. Corrected the stale claims that PR #27 was still unmerged and that PR-3 / PR-3b / PR-4 were "awaiting review" (see the PR table below). ⚠️ **One product decision is still open — `SCRUM-83` — and it was not answered before the merge.** 🎯 **`SCRUM-46` — the clan management API (migration `0012`, 12/12, no drift).** The spec's other half: the **role ladder** (`set_member_role` · `remove_member` · `leave_clan` · `rename_clan` · `delete_clan`) and the **Book of Tributes** read path (`clan_book`). All five management RPCs are **SECURITY INVOKER** — the real gap was **RLS**, not logic (`clan_members` had a SELECT policy only, so role changes and leaving had *no path at all*); only `clan_book` is elevated, RULE B's **fifth** named exception, because a non-member must read the anonymised projection. **Three decisions the ticket owned:** Book window = **HIDE not purge** (§10.5) · anti-abuse = **10 clans/user · 3 joins/hour** (§5.2) · head exit = **promote-first** (⚠️ PM confirmation filed as **`SCRUM-84`**). ⚠️ **The verification found two real defects in its own first cut:** the joins-per-hour limb was **dead logic** at 10/10 (a membership *is* a clan, so the clan cap always bound first), and the `≥1 head` invariant would have **blocked a GDPR deletion** (`delete_my_data` erasing a non-founder co-head orphans a clan) — both fixed, both now gated. Verified by **`supabase/tests/clan_management.sql`** (C1–C12 + teardown, driven as real signed-in users so RLS is in the path) against a **real Postgres 17.11** on the local Docker stack. `lib` 105 → **153** · `sql` 11 → **12**. **Spend US$0.00** — no AI call, no deploy. **⚠️ Left for SCRUM-46: the frontend** — the first-run fork, create, join, invite/share and the Home clan card per the **SCRUM-48** boards (**SCRUM-50** owns the QR scanner). *(Previous)* — **S33 · 2026-10-07**: 🎉 **The slice completes a full ritual — `SCRUM-82` fixed (PR #27).** The award was blocked: `submit_burn` is clan-scoped (migration 0004 §226/§252) and the client sent no `clan_id`, so `award-service` returned **400** and `burns` stayed 0. The slice now stands up an altar on first use — `ensureClan()` (pure `clan-rules.ts` + device `clan.ts`) reuses the caller's clan or creates one via the existing **`create_clan`** RPC (no migration needed) — and `submitBurn(..., clanId)` sends it. **Proven on the emulator:** the *whole* ritual — capture → cartoonize (**styled, US$0.09**) → burn (**虔誠 Devout ±28.57 px**) → **award → persist** → `clans: 1` ("My Altar") · `clan_members: 1` · `burns: 1` (devout, **600**) · `ledger_events: 1` · `tributes: 1`, with the receipt on screen (**600 / Balance 600**). `check:lib` 97 → 105. ⚠️ The auto-create is a slice *shortcut* for the real "four taps to head" flow → **`SCRUM-83`** (🎯 Decide). *(Previous)* — **S32 · 2026-10-07**: **`SCRUM-80` built (PR #25) — and the slice ran on glass for the first time (PR #26).** 🎯 **ADR-004's client half now exists**: `ensureAnonymousSession()` (single-flight) runs at app start *and* before the ritual's first authenticated call, with a pure decision module (`session-map.ts`) and a **17-check gate** (`check:session`, fault-tested red); proven by a real sign-in (**200**, `is_anonymous`) and a real authenticated write. Then the **first device run** (emulator `floor_api30`, driven over `adb`) took **capture → cartoonize → burn** — and found **three defects in the write path that had never executed** (**`SCRUM-81`**, fixed): the photo was read as a `data:` URI though `takePictureAsync` returns a `file://` one; the Blob had no MIME type so the bucket rejected `text/plain`; and `captureStoragePath` put the **bucket name in the object key** so RLS refused it. After the fix the **full Path C pipeline completed** — `styled`, **US$0.09**, 16.1 s, sprite persisted — and the throw graded **虔誠 Devout ±22.94 px**. ⚠️ **Still blocked at the award**: `submit_burn` requires `clan_id` + clan membership and the client sends neither → **`SCRUM-82`**. Also: **main's red CI fixed** (PR #24) and the worktree/vault **synced**. *(Previous)* — **S31 · 2026-10-06**: **The emulator target is live — and the first end-to-end attempt found three things.** Built and verified a **floor-shaped AVD** (`floor_api30`: Android **11 / sdk 30** · **720×1280** · **320 dpi** · **2.92 GB** — read off the running device, not from config), alongside the flagship-shaped `Medium_Phone_API_37.0`. Runbook corrections, each verified: **`sdkmanager` is deprecated** (the CLI is now `android sdk …` / `android emulator …`) · **Watchman is NOT needed** (SDK ≤ 55 only) · **JDK 17 is NOT needed** (no `expo-dev-client` → Expo Go compiles nothing locally) · and **`platforms;android-36` ≠ `android-36.1`** (a minor-version platform is not a drop-in — Google's QPR2 page requires `minorApiLevel = 1` **and AGP 8.13+**, and actions/runner-images #13859 is that exact mismatch failing live) → `platforms;android-36` installed. ⚠️ **The emulator SEGFAULTS when headless** (`qemu-system-x86`, `status=11/SEGV`, ~26 s into boot, every GPU mode) — it needs a real display; the working recipe runs it as a detached `systemd-run --user` unit. Then the first end-to-end attempt **stopped at `preparing` in its error state**, and the cause is **not** the emulator: 🚨 **the app never creates a session** — `signInAnonymously` / `setSession` occur **zero times** in `src/`, so `registerCapture` → `auth.getUser()` throws `not_authenticated`, and RLS confirms it is fatal, not a misconfiguration (an anon insert into `captures` → **401 `42501`**). ADR-004 is **provisioned server-side and absent client-side**, and **no PR in doc 19 §8 owns the step** → filed **`SCRUM-80`** (🎯 Decide, Sprint 1) for the PM. **Found on the way and fixed:** the worktree had **no `.env`** (only `.env.example`), so `supabase()` threw *"Supabase is not configured"*; and a genuine **i18n bug** — `i18n-js` reads `.` as a *scope separator*, so **all 16 dotted keys** (`ritual.cannotPrepare`, `common.retry`, every `clan.*` …) rendered `[missing "en.…" translation]`, which is exactly why the failure screen was unreadable. Fixed in `src/lib/i18n.ts` and **now gated**: `check:lib` asserts every message **resolves** *and* returns its own copy verbatim (**97 checks**, fault-tested — restoring the bug turns precisely those two red). Full suite green (`tokens 36 · domain 45 · slice 36 · throw 33 · ads 51 · wire 40 · pathc 38 · sql 11 · adrs 34 · contrast 22 · responsive 21 · lib 97`). **PR #23 updated** with the fix; **no spend — no Path C run was made**. *(Previous)* — **S30 · 2026-10-06**: **PR #22 merged** (SCRUM-63 ad-denylist + doc 20). Then **the slice's write path was repaired — two dead wires**, both found by reading the code rather than trusting the ticket: **(1)** `burn.tsx` read *no route params at all*, so `captureId` was dropped on the way to `/reward` and **the reward screen could never show a receipt** (every completed ritual ended at *"This offering cannot be prepared."*); **(2)** `requestCartoonize` reported **every non-2xx as `GENERATION_FAILED`** (with a fake `jobId: 'x'`), so a 500 or an exhausted daily quota told the player to photograph a **new** offering when nothing had been spent. Both are now fixed and pinned by a new **dependency-free** gate — **`npm run check:wire`** (40 checks, **fault-tested red on both**; it also asserts the *counter*-fact that a 2xx `failed` **still** spends the capture, so the fix cannot buy green by blunting rules ②/③). Also: **ADR-008 clause D applied** (the sync finally brought the ADR), **SCRUM-79 moved into Sprint 1**, and every other gate still green (`tokens 36 · domain 45 · slice 36 · throw 33 · ads 51 · wire 40 · pathc 38 · sql 11 · adrs 34`). ⚠️ **No end-to-end run yet** — the live ≈US$0.09 Path C burn is the next step; the device acceptance test still waits on **SCRUM-52**. *(Previous)* — **S29 · 2026-10-05**: **PR-3 (#13) and SCRUM-59 (#14) merged; SCRUM-54 → Done (as SCRUM-54b) and SCRUM-59 → Done**, each with an evidence comment. Then **SCRUM-55 built and merged (PR #16)** — the three decided-but-unwritten ADRs are written **from** the specs that already decided them: **ADR-004** (anonymous identity first, optional account later) and **ADR-006** (daily quota · cost per burn · no cooldown · hard global stop-rule) **Accepted**; **ADR-008** (ad posture) drafted 🟡 Proposed, then **Accepted the same day** when the PM answered A–D on **SCRUM-62** → **A3** (rewarded photo, never framed as a reward on a ritual screen) · **B** caps 2 on app start / 3 in a row post-ritual · **C** Singapore practice now, modelled as data for other diasporas · **D** strong NO (gambling/loans/alcohol), detail split to **SCRUM-63**. Also: **SCRUM-41 closed** (Mastercard **1.2808** — no overrun, ≈ **S$6.38 / US$4.98** of the approved US$10–20), and a new **standing rule in `AGENTS.md`**: a decision needing the PM goes to **Jira + the active sprint**, never only a PR comment. **All nine §6 decisions recorded; all eight ADRs Accepted** — guarded by **`npm run check:adrs`** (in `npm run check` + CI), fault-tested red on four cases. *(Previous: S28 — PR-3 built and exercised; S28b — the AI-budget stop-rule live.)*
- **Current phase** — style locked · **Penpot design signed off, 153 boards** · stack locked (**ADR-001**) · architecture authoritative (**07 v2.9**) · **scope + timeline locked (doc 18)** · repo + CI live (**PR-1 ✅**) · **schema live (PR-2 ✅)** · **the backend of record is live and exercised (PR-3 ✅)** · **all nine §6 decisions recorded — all eight ADRs Accepted (ADR-008 signed on SCRUM-62)** — ✅ **THE SLICE IS NOW VERIFIED ON A REAL PHONE: `capture → cartoonize → burn → award → persist` completed end-to-end on a real sensor** (**`SCRUM-124`** and **`SCRUM-125`** both closed `Done` 2026-10-17, S59) — a **874,762-byte** raw photo resized to **~100 KB**, hosted `status=styled`, **`cost_micros=90000`**, **`latency_ms=13065`**, a **44,680 B `image/webp`** sprite, the swipe graded **`Graze` ±41.45 px** and the reward showing **Balance 400**. ⚠️ **`SCRUM-64`'s emulator target is now for DEVELOPMENT only** — the acceptance evidence is glass. ✅ **the whole build track is MERGED (`main` = `b8ecaa1`; PRs #24–#28, plus **#55 · #56 · #57** on 2026-10-17)** · ✅ **the live backend carries ALL 24 migrations** — ⚠️ **three stale migration counts have now been corrected across these docs (S34's "12/12", the later "15/15", and `AGENTS.md`'s "12/12"); verify with `select count(*) from supabase_migrations.schema_migrations`, NEVER from a line in a doc** · ✅ **`SCRUM-50`'s QR invite is MERGED** · ⚠️ **what has STILL never been on glass: the clan screens, the tutorial and the scanner** — **`SCRUM-88`** is the ticket that carries that run
- **Active sprint** — **SCRUM Sprint 2** (id **34**, 2026-10-12 → **2026-10-29**) · ⚠️ **read the id, never hard-code it** (`project = SCRUM AND sprint IN openSprints()`) — Sprint 1 is **closed**, and a line here once carried a closed sprint's id
- **Backend** — ✅ **live, exercised end-to-end 2026-10-04 (S28)**: Supabase project **`yercgevebxvtzkgctfai`** · region **`ap-southeast-1` (Singapore)** · Postgres **17.11** · CLI **v2.119.0** — logged in **and linked** · ⚠️ **15 migrations applied — corrected 2026-10-09 (S35 + S35b)**: the S34 handover's **"12/12" was wrong**; `0012`–`0014` were **still unpushed** until S35, and **`0015`** (`SCRUM-86`, the invite-code grant) was pushed the same day — `migration list` now reads **15/15, no drift** (each proved by a real call: the live PostgREST OpenAPI exposes the clan RPC surface, and `GET /rest/v1/clans?select=code` answers **401 `42501`**) · buckets `captures` (300 KB jpeg) + `styled` (150 KB · **webp**+png) private · **3 Edge Functions deployed and run** · **anonymous sign-ins proven again** (`POST /auth/v1/signup` → 200, `is_anonymous: true`, `role: authenticated`). ✅ **Proven by real calls:** `POST /rest/v1/rpc/submit_burn` → **403 `42501`** (a client cannot reach the money path) · `POST /rest/v1/ledger_events` → **403** · `GET /rest/v1/profiles` as `anon` → **200 `[]`** · a real burn through `award-service` → **1,600 tribute**, replay → `idempotent_replay: true` · a forged `band` → **ignored, graded miss** · a full Path C run → **a persisted sprite at $0.09 and 15.0 s**. ✅ **The AI-budget STOP-RULE is live (SCRUM-59, 2026-10-04):** the budget is a server-only `app_config` knob (**$5/day**); with the shrine unable to afford one more photo the offering is **QUEUED** — 200 `code: shrine_busy` in **0.5 s** with `cost_micros` NULL, never a failure and never a charge (the spec's **$0.10 floor** makes it a hard ceiling), and a parked job does **not** consume one of the ten daily attempts.
- **Next milestone** — **SCRUM-17 vertical slice** (camera → cartoonize → burn → award → persist) — build-tracked as **SCRUM-53**, now **unblocked on the backend (PR-3 ✅ + SCRUM-59 ✅)** and gated only by the hardware (**SCRUM-52**, Tier-F floor device); the AR-fire spike (**SCRUM-51**) shares that gate. **Before PR-4's first write path lands, read doc 19 §12 and §12.5** — they record the five places the live project disagreed with the notes plus **the three rules the client must follow**: ① the capture id is generated **before** the upload (`captures` has no UPDATE policy) · ② a **failed** generation means a **NEW capture** (one job per capture is the cost guarantee) · ③ **`200 {code:'shrine_busy'}`** is a **queue, not an error** — show `ritual_busy` ("the shrine is receiving many offerings…") and keep the offering.
- **Design source of truth** — **Penpot** (PM decision 2026-09-28): file `JossPaperAR`, page *"New-user tutorial · Core loop"*, **153 boards**, EN + 中文, wired
- **ADRs accepted (8/8 — nothing open)** — `001` platform+backend · `002` Path C · `003` non-AR AR · `004` identity · `005` integrity · `006` burn limits · `007` privacy · `008` ad posture → [[AppDesignConceptBoard/ADRs/README|ADR register]]. ⚠️ **Corrected 2026-10-11 (S46): this line claimed "accepted (5) … open: 004 · 006 · 008" and had been stale since 2026-10-05, when all three were accepted.** `check:adrs` guards the register against the ADR *files*, but it does **not** read this line — which is why the drift survived.
- **User role** — Product Manager/Project Manager, AI vibe-coding · hobby project with family-legacy vision, no timeline pressure
- **JIRA** — SCRUM → https://hajiwee9411.atlassian.net
- **Index** — [[AppDesignConceptBoard/README|App Design Concept Board]] · [[project-costs]] · [[completed-work-archive|archive]] · [[follow-up-items|open items]] · [[handover-prompt|📋 hand-over prompt]] (paste-in, for starting a fresh session)

---

## 🚩 Start Here — Current State & What's Next

### What exists

- **Style locked** — low-poly 3D × ink brush, fidelity **variant D** (37 faces = 31 body + 6 wheel), fixed palette + type stack → [[AppDesignConceptBoard/01-joss-paper-styles]] · [[AppDesignConceptBoard/ADRs/ADR-002-path-c-describe-then-generate|ADR-002]]
- **Prototype v4** — the full core loop, machine-checked (144 markup + 20 render + 16 aim assertions). ⚠️ **Retired 2026-09-28** — it is a *spec*, not code; Penpot governs the design.
- **Penpot design signed off** — **153 boards**, EN + 中文, wired: core loop · splash/store/collection · altar family · boot flow · app mark · customization system · privacy/consent · economy flows · clan block
- **Decisions closed** — miss → rethrow (never the top tier) · altar-first Home sizing · tablet naming as-built · platform **Option A** (ADR-001) · **Path C** cartoonization (ADR-002) · **non-AR AR** (ADR-003) · integrity (ADR-005) · privacy (ADR-007)
- **Architecture authoritative** — [[AppDesignConceptBoard/07-system-architecture]] **v2.9**: service boundaries, the capture → cartoonize → burn → award → league API sketch, ~20-table data model · **now realised as 21 live tables** (PR-2) **plus the RPC/Edge layer that writes them** (PR-3)
- **Backend of record (PR-3, live)** — **`submit_burn`** (the one transaction that writes a burn: server-derived band · award clamped 0–1,650 · the derived 49,500/day ceiling · replay-safe on `idempotency_key`) + **10 more RPCs** + **3 Edge Functions** (deployed and run) + **5 client libs** (`supabase.ts` · `queue.ts` + a SQLite driver · `idempotency.ts` · `invites.ts` · `i18n.ts`) → [[AppDesignConceptBoard/19-build-plan-services-api-environments|doc 19]] §12
- **Machine-readable gates (6)** — `check:pathc` (the ADR-002 lock) · `check:sql` (a truncated migration cannot pass) · `check:lib` (keys · invites · EN/中文 parity · split storage · the queue · the clan ladder · **the ZH script** · **the screens' copy**) · **`check:copy`** (no user-visible literal outside `t()`/`localized()`, and **no site rendering both languages at once** — wired into CI *and* `check`, with a **positive control** so it cannot go blind) · `supabase/tests/pr3_verification.sql` (the DoD list, against a real database) · **`supabase/tests/ai_budget.sql` + `supabase/checks/exercise-budget.sh`** (the SCRUM-59 stop-rule — **fault-tested red at the $0.10 boundary**; the live one **spends nothing by default**). `supabase/checks/run-sql-tests.sh` runs the SQL files. ⚠️ **`check:contrast` gained a THIRD part (S37):** `design-system/penpot-pairs.json` is a **frozen snapshot of Penpot board colours** that CI asserts, and **`penpot-sweeps/penpot-contrast-sweep.js`** is the live sweep that refreshes it — because parts 1–2 read `tokens.css` and the app, so they **structurally cannot see a Penpot board**. That is the exact gap `SCRUM-93` exposed: a chip can fail AA on a *signed-off* board while every gate stays green.
- **Specs written** — economy `10` · integrity `11` · security/legal `12` · privacy `13` · NFRs `14` · clan `15` · cultural consultation `16` · AR-fire PoC `17` · **MVP scope & timeline `18`** · **build plan `19`**
- **Spike executed** — style-D: 133 runs ≈ **US$4.49** of the US$20 cap → Path C locked

### What's next — ENGINEERING (the critical path)

> **Re-ordered by [[AppDesignConceptBoard/18-mvp-scope-and-timeline|doc 18]] (S27).** Two *one-PM-action* gates now open the path: the **floor device (SCRUM-52)** and **ADR-008**. Measure nothing on a dev machine and call it done — `N1` says a milestone completes on the named Tier-F device.

1. **SCRUM-54 — Supabase backend of record** — ✅ **DONE (PR-2 + PR-3, both applied to the hosted project)**: 21 tables · 25 policies · RLS everywhere · private buckets · catalogue seeded · **11 RPCs** · **3 Edge Functions deployed and run** · the client libs. *Proven with real calls, not asserted — see [[AppDesignConceptBoard/19-build-plan-services-api-environments|doc 19]] §12.* **Its four follow-up decisions were all ratified 2026-10-04 (doc 19 §12.4)** — three need no work, and the fourth, **`SCRUM-59` (option B) — the daily AI-budget stop-rule — is ✅ BUILT (2026-10-04, its own PR #14; doc 19 §12.5)**, so no outstanding build item remains from PR-3.
2. **SCRUM-52 — Buy the Tier F floor device** — ✅ **DONE 2026-10-10: POCO C81 Pro, S$157.73** — the named test device (doc 14 §1) · **unblocks SCRUM-53's device check + SCRUM-51**. ⚠️ Not one of the 3 shortlisted candidates and **S$7.73 over budget**; ✅ specs meet/exceed Tier F so **the floor stands** (⚠️ 4 GB = top edge, strict 3 GB case unproven).
3. **SCRUM-53 — Build the vertical slice** (SCRUM-17 execution): camera → cartoonize → burn → award → persist on the floor device. Thin by design — one object type, a hard-coded clan. Acceptance test = **the four aim bands**, not fps. **⚠️ Read doc 19 §12 before writing the first client call**: the capture id must be generated CLIENT-side before the upload (the client cannot UPDATE `captures.storage_path` by design — it has no UPDATE policy), and the client reaches the money path through the two Edge Functions, never `supabase.rpc('submit_burn')`. **✅ 2026-10-07 — the slice runs on glass to the burn.** `SCRUM-80` (client anonymous sign-in, ADR-004) and `SCRUM-81` (the upload path's three defects) are fixed; the emulator took capture → cartoonize → **burn** and graded a throw (**虔誠 Devout ±22.94 px**). **✅ 2026-10-07 — the ritual COMPLETES.** `SCRUM-82` fixed (PR #27): the slice stands up an altar via `create_clan` (`ensureClan()`) and passes `clan_id`; a full run awarded **600 devout tribute** and showed the server's receipt. ⚠️ The auto-create is a slice shortcut for the real clan flow → **`SCRUM-83`**.
4. **SCRUM-51 — AR-fire spike** (doc 17, gate A1–A7), sharing the device gate.
5. **SCRUM-46 — clan build** (backend + frontend): doc 15 §9 = the schema, §10 = open build items. ✅ **2026-10-08 — the BACKEND half is done (migration `0012`):** the role ladder + the Book read path, all SECURITY INVOKER, with the three §10 decisions taken (Book window **hide-not-purge** · **10 clans/user · 3 joins/hour** · head exit **promote-first** → PM confirm as **`SCRUM-84`**). ⚠️ **Remaining: the QR half (SCRUM-50) · the Home clan card (needs a Home design pass) · first-run routing (`SCRUM-83`).** ✅ **2026-10-08 (later) — the frontend is built:** `clan-api.ts` (11 RPC wrappers) · `clan-flow.ts` (pure screen rules) · `clan-ui.tsx` · screens `clan/index` · `clan/create` · `clan/join` · `clan/manage` · `clan/book`. `lib` → **200**; new gate **`check:clanapi`** (55 checks) pins the client↔server contract. ✅ **AND `SCRUM-84` IS ANSWERED — the head-exit ramp (migration `0013`).** The PM specified a **hybrid**: a sole head is **prompted to name a successor**, and failing that the **OLDEST ELDER by `joined_at`** is auto-promoted to **co-head** — no longer refused (which **supersedes** `0012`'s pure promote-first). Refused only when there is no co-head, no elder **and** nobody named. ⚠️ **AND THE RANK IS ANSWERED TOO** (same day, migration `0014`): *"hand over to a new head if no co-head, co-head if co-head already exists"* — the successor **INHERITS the departing rank** (`set role = v_role`), so a departing `head` hands over to a new `head` and a departing **sole `co_head`** to a `co_head`. A head who leaves a **co-head** behind promotes **NOBODY**. ⚠️ `head` is therefore **no longer only the founder's** — `clans.created_by` still records the founder and is **never rewritten**, but headship now has a **line of succession**; `set_member_role` still refuses `head`. Proved by `clan_management.sql` **C13**, where fixtures **A + H** are a deliberate **PAIR** (hard-coding *either* rank fails the *other*; **109 assertions, exit 0**) + `check:clanapi` **81/81** (incl. `p_successor` omitted *and* named, and the promoted role read back from `clan_members`) + `lib` **242**. ⚠️ **Fault-tested both ways.** ✅ **AND `SCRUM-83` IS ANSWERED — option E: THE FIRST BURN IS A TUTORIAL (built as `SCRUM-85`).** The PM's call: *"the first burn should be a tutorial, a demo to the user. so no clan involved and no real points … after the tutorial build the PATH C mentioned in the ticket."* So first-run is now **tutorial → the fork**. ⚠️ **The demo must not spend AI money** — a live Path C call would cost ≈US$0.09 for *every* new user, invisibly (it happens before any quota or clan exists to bound it) — so the tutorial **skips registerCapture/uploadCapture/requestCartoonize** and waits on a local timer; `TUTORIAL_CONSEQUENCES` states that as **data a gate asserts**. **No new asset was needed** — `burn.tsx` never renders the sprite. `DemoReceipt` is a **different type** from `BurnReceipt` (so demo money cannot render as real) and uses the **real award maths** with no bonuses (Devout demos **600**). **`ensureClan` is DELETED** with `planClan`/`SLICE_CLAN_NAME` — not deprecated. `wire` 43 → **52** · `lib` 210 → **229**; fault-tested (callsAi:true → 2 red; a dropped flag at a hop → 2 red). Then **SCRUM-50 — QR invite** (generation · scanner · deep links) — `clans.code` capability, payload = the invite deep link; architecture in 07 §4.6.
6. **SCRUM-11** (points/league/streaks — *spec still to write*) · **SCRUM-12** (location value) · **SCRUM-13** (fire mechanic, after the spike).
7. **SCRUM-55 — write ADR-004 + ADR-006 + ADR-008** *from* [[AppDesignConceptBoard/10-economy-spec]]; **ADR-008 (ad posture) is a product question** and it blocks the ad SDK + the rewarded photo.
8. **SCRUM-49 — cultural consultation**, parked until the app is functional (it is the pre-public gate, not a blocker).
9. **SCRUM-43** (legal long-tail, awareness only) · **SCRUM-47** (ancestor slots, Low).

**The calendar is effort-driven, not date-driven (doc 18 §5):** ~50 focused sessions to beta; **beta ≈ Feb 2027**, **public ≈ Qingming (5 Apr) 2027** at a realistic ~4 sessions/week. No milestone may be met by cutting an acceptance criterion.

**The build order is set by [[AppDesignConceptBoard/19-build-plan-services-api-environments|doc 19]] §8:**

| PR | Ticket | Contents | Status |
|---|---|---|---|
| **PR-1** | **SCRUM-57** | expo-router shell · theme bridge · domain modules (aim/award/catalogue) · **the T2 acceptance test** · CI · docs | ✅ **merged** (PR #9) |
| **PR-2** | SCRUM-54a | Supabase config + **migrations (21 tables · RLS) + seed** — *applied to the hosted project* | ✅ **merged** (PR #11) |
| **PR-3** | SCRUM-54b | the 3 Edge Functions + the 11 RPCs + client libs | ✅ **merged** (PR #13) |
| **PR-3b** | **SCRUM-59** | the **AI-budget stop-rule** (migration `0011` + the queue path + its own tests) | ✅ **merged** (PR #14) |
| **PR-4** | **SCRUM-53** | the ritual screens wired end-to-end → **the slice on glass** | ✅ **merged — the ritual completes** (PR #18 · #20 · #21 · #23; the three device-found defects fixed in #25 · #26 · #27) — ⬜ **only the four-band acceptance test remains (`SCRUM-52`)** |

**The build track is fully merged — nothing is awaiting review.** PR-1 → PR-4 (**#9 · #11 · #13 · #14 · #18 · #20 · #21 · #23**) are all on `main`, and each defect the device runs found is fixed and merged (**#24** the red CI · **#25** SCRUM-80 auth · **#26** SCRUM-81 upload · **#27** SCRUM-82 the clan-scoped award). The slice **completes a full ritual** on glass. The only gate left is the **hardware (`SCRUM-52`)** — the named Tier-F floor device and its **four-band acceptance test**; anonymous sign-ins are already enabled and proven. ⚠️ One **product** decision stays open: **`SCRUM-83`** (how the slice gives a new user a clan).

**The whole backend runs locally on Docker too — no account needed.** The accounts (SCRUM-56) bought the *live AI call* and the *device truth*, not the ability to start.

### What's next — DESIGN (awaiting PM)

- **🟡 PM whole-file visual review** — the 47 boards changed by the S21 contrast tranche still need an eyeball. *(It no longer gates anything: `SCRUM-42` and `SCRUM-33` are **Done** in Jira since 30 Sep, so there is no live colour hold — the old wording is in the archive.)*
- **✅ Save a named Penpot version** — **DONE (S36), and the old note was WRONG.** ⚠️ Three sessions carried *"must be done **in the Penpot UI** (File → Version history); the plugin API exposes undo blocks only"* — but `penpot.currentFile.saveVersion(label)` **exists and works**: version **`S36 · Home clan pill (SCRUM-91 option A)`** was saved straight from the plugin on 2026-10-09. **A claim about an API is not a call against it.**
- **🟡 Two design decisions from the S19 economy boards** (Decision A · Decision B) — see *What needs you (PM)* below.
- **Home clan pill** — ✅ **the design pass is DONE (S36, 2026-10-09) and the answer is a PILL, not a card.** The signed-off Home has no free band — now **measured**, not asserted: rasterising all **35** layers and solving for the largest empty rectangle returns exactly **one** region, the **header row `x 230–486, y 180–280`** — so the control sits **between the app mark and `btn · settings`** and moves **nothing** signed off. Four boards (**EN + ZH** × one-clan / 2+-clan), Penpot version **`S36 · Home clan pill (SCRUM-91 option A)`**. ⚠️ **DECIDED (PM, 2026-10-09): `SCRUM-46` CLOSES, and the pill becomes `SCRUM-92`'s own work** — chosen explicitly *because the pill still needs the PM's review, and that takes time*. ⚠️ **Nothing was cut:** the Scope item transfers to `SCRUM-92` **verbatim**. ⚠️ **`SCRUM-92` was then NOT ready to build — it waited on that review** (now **approved**; see the S36c note at the end of this bullet). ⚠️ **The switcher half already exists** — in `clan/manage.tsx`, **not on Home** — so the pill only has to *say* that it opens it: **do not build a second switcher**. ⚠️ **And a signed-off board fails AA** — `0e3`'s role chip is `#7b621f` on `#d4af37` = **2.77:1** (EN **and** ZH) → **`SCRUM-93`**. ✅ **S36b — the PM reviewed the pill (2026-10-09) and found THREE defects; all three are fixed.** ⚠️ **Two of them had one root cause, and it was mine: I had measured LAYOUT boxes, not ink.** The name was **WRAPPING** ("Tan Family" needs **84.2 px**, not the 80 it was given), the chip had only **3.3 px** padding, and the streak panel sat **1.8 px from its top vs 10.4 px from its bottom**. ⚠️ **The panel defect was on 35 boards** (one component copied everywhere) — fixed **136 shapes across 34 boards** (streak +4, tribute −3) → re-measured **68 panels, max deviation 0.3 px, 0 still off**. The arrow is now **ONE glyph family**: `›` U+203A, open state = that same glyph **rotated 90°**. Named version **`S36b · Home alignment fixes (pill ink + panels + one chevron)`**. ⚠️ **Six Penpot traps recorded in `penpot-sweeps/home-alignment-audit.js`** — the sharpest: **`rotate()` is INCREMENTAL** (two 90s = 180°), and a **freshly created `Text` reports `textBounds` as all zeros**, which silently placed a sibling at `x=0`. ⚠️ **And the file has 161 real boards, not 162** — every count this session included the **"Root Frame"**, which holds 157 boards. ⚠️ **Then S36c: three of the four boards came back BROKEN** — the name was recreated at absolute `x = 254`, which is correct for board 1 **only**, so on the other three it rendered **outside the board** and the pill looked **empty to the PM**. ⚠️ **My checks passed anyway**: they compared siblings *to each other* and used hardcoded `254`/`444` literals. Re-seated from the pill's **own background** and re-verified with an explicit `OUTSIDE_PILL` assertion → **0 offenders on all four**. Version **`S36c`**; trap 7 in the sweep's header. ⚠️ **The PM's eye has now caught two defects my gates blessed** (the wrapping name that passed `0 collisions`, and this) — **prefer a check that compares a shape to its CONTAINER over one that compares shapes to each other.** ✅ **APPROVED (PM, 2026-10-09: *"looks good"*) — the pill is SIGNED OFF and `SCRUM-92` is UNBLOCKED.** ⚠️ **Build from version `S36c`**, not `S36`/`S36b` — both of those carry defects.
- **Tap-target / proportion pass** — grow the touch area with an invisible rect rather than the artwork (40–50s hands); decision was closed S9, execution pending.

### Open questions

- **Home feel** — meditative shrine vs festive celebration.
- **Prep tasks** (user, ~10 min before a session): which phone/platform do you actually carry? · who in the family would pilot it, and are they comfortable entering ancestors' names? · may ads ever appear inside the ritual flow? · optional 5–10 joss-paper photos.

---

## 🕐 Recent sessions (one line each)
- **S55 (2026-10-11)** — `SCRUM-11` **steps 1–6** (the league schema · the roll engine · `pg_cron` proven by a REAL firing · the real `get_league_board()` under a 111-check contract · the streak spec `doc 22` · the Penpot league pairs · the CLIENT board + its LIVE channel + answer C's moment) **plus the whole streak-timezone chain**: `SCRUM-112` answered (Done) and `SCRUM-113` answered **and DELIVERED** (Done) — the streak, the quota, the decay tick and the derived ceiling now key off the user's **LOCAL** day, forward-only and **≥23 h**. `SCRUM-114` raised (a **Penpot surface** for the moment — the one thing still owed). ⚠️ **PR #40 OPEN (13 commits); PR #39 was CLOSED unmerged, so its S53/S54 doc edits live only on `cline/9059b-eas-docs`.** `SCRUM-11` → **In Review**.

| # | Date | What landed |
|---|---|---|
| **39** | 2026-10-10 | ✅ **`SCRUM-94` closed (`In Review`) — the SCRUM-93 sweep's remainder, and the emoji question answered by TEST.** ⚠️ **It started BLOCKED** — both Penpot tools answered *"No Penpot instance connected"*; recorded in Jira, not worked around. **F1:** the `0e8` disc was **`--gold #d4af37` under a cream glyph = 1.99** (36 px → the 3:1 large bar) → **`--disc-gold #887023` = 4.52** (EN + ZH; the value the file already uses on four League avatar discs). ⚠️⚠️ **The 🧧 emoji's fill is NOT rendered** — exporting the layer with `#fff8e8` vs `#ff0000` gives **byte-identical PNGs** while the SAME test changes a normal text layer's bytes, so 1.99 is **NOMINAL**; the disc is darkened anyway (*"wrong either way"* — latent failure + disc-token drift). ⚠️ **My first test was flaky (no tick before the export) and its two controls disagreed with each other** — redone with delays + 2 controls + a repeat. **F2:** `7 Store`'s "Owned" chip used **`--malachite-deep` — a DISC colour — as TEXT** = **4.42** → **`--malachite-text #0a7359` = 4.77**; the same **role inversion** as SCRUM-93. ⚠️ **The backdrop is the CARD `#fbf7ee`, not `--paper`** (`#0e9b78@0.12` → `#dfece0`; over paper it is `#d9e6db`/4.18, the wrong surface). ✅ Gate **7 → 11 pairs**, **fault-tested both ways** (2 failed/1.99 · 2 failed/4.42 · restore 12/12), whole-file sweep **126 pairs / 0 failures**. ⚠️ **Filed `SCRUM-104`** — on 6 modal boards `btn · cancel`/`no thanks` sits **below** its dialog card, on the scrim (~2.4–2.6:1) — a LAYOUT fix, needing an eyeball. ✅ `npm run check` exit 0 · `tsc` 0. ⚠️ **Left `In Review`** — the disc change is visible on two signed-off boards and buys no on-screen contrast. **US$0.00** |
| **37** | 2026-10-10 | ✅ **`SCRUM-93` closed — the chip was the symptom, the GATE was the defect.** The `0e3` role chip was `#7b621f` (**`--gold-text`**, a *cream* token) on a `#d4af37` **gold fill** = **2.77:1** — a **role inversion**, not a bad colour; fixed to the treatment the **PM-approved S36 pill already used** (ink on gold = **8.28:1**, re-derived). ⚠️ **The component was on 4 boards, not the 2 the ticket listed** (`0e12` carried the identical 2.77) — found by a sweep that matches the chip by **naming convention, not a board list**. ✅ **`check:contrast` gained a THIRD part**: it asserts **`design-system/penpot-pairs.json`** (frozen board pairs, incl. a **control** that must stay green) refreshed by **`penpot-sweeps/penpot-contrast-sweep.js`**. **Fault-tested 4 ways, all red** (manifest fg · lowered `min` · gutted manifest · **live in Penpot**, 2.77 FAIL → restore → 8.28 PASS). ⚠️⚠️ **My own first sweep was WRONG — it ignored `fillOpacity`, turning a 12 %-gold TINT into a phantom solid-gold surface and manufacturing 191 false findings**; corrected to 16 (6 on a solid fill). Adjacent findings filed as **`SCRUM-94`**, not silently fixed. Also closed **`SCRUM-52`** (the POCO C81 Pro, S$157.73 — ⚠️ **purchased, NOT delivered**, so `SCRUM-88` is still blocked). ✅ **THEN `SCRUM-92`: the Home clan PILL is BUILT** — pure rules + component + a Home header row at the measured geometry, **34 new `check:lib` assertions (321)**, ✅ **THEN `SCRUM-95`: SIMPLIFIED CHINESE — decided, swept and GATED.** The PM chose simplified (*"significant larger market"*), so the **whole** `zh` table moved at once (a partial flip would have made a mixed-script screen) — plus the ZH copy in `app/burn.tsx`, `aim.ts` (band labels), `catalogue.ts` and `quota.ts`: **11 files, 24 lines**. ⚠️ **My first pass used a hand-typed list that missed 13 characters (`來·碼·設·誠·邊·輸·線·內·…`) — and the check I wrote to verify it grepped only for the characters the list already knew, so it could not have found them.** Re-done from **OpenCC's** mapping, vendored as `src/lib/zh-script.ts` (2,965 pairs) with `check:lib` **section 15** asserting no traditional character ships (**321 → 335**; fault-tested red twice). ⚠️ **Two word-level fixes the *spec* caught, not the tool:** `連結`→**链接**, `身分`→**身份**. ✅ **And it satisfies `SCRUM-92` AC 5 without touching it** — the pill's `role_head` key now resolves to **族长**, matching its board. ⚠️ Filed **`SCRUM-96`**: the Penpot boards were only *mostly* simplified (**7 strings still traditional** — I over-claimed that in the 95 comment), and that sweep was **incomplete** because the plugin tab was unreachable — ✅ **then COMPLETED the same session: 0 traditional characters remain** (6 chars on 15 layers / 6 boards, `S37i`). **US$0.00** ✅ **THEN `SCRUM-97` (reviewer-reported): 中文 panels showed English labels — and no gate could see it.** `burn.tsx`/`capture.tsx` **never imported `t`** (18 literals, several bilingual); four sites rendered **both languages at once**; ⚠️ **the catalogue had no Chinese**. Fixed via a **`localized()`** picker + 21 keys + a **new `check:copy` gate** (wired into `check` **and** CI, with a **positive control** because ⚠️⚠️ **my first version skipped every `style=` line — i.e. nearly all — and passed a defect it had been handed**). **15 gates now.** ⚠️ **AND `SCRUM-98` (reviewer follow-up: *"Zh-1g is still bilingual at least"*): `ZH · 1g` was an UNTRANSLATED CLONE, and the class is 24 boards / 107 strings.** 98 fixed across 14 boards by **copying a same-state twin** (never inventing); ✅ `1g` verified characters + ink identical. ✅ **Then FINISHED the same session: 104 strings / 14 boards (the 6 "no-twin" strings had twins — my same-state guard had a bug), and the ink check closed across 924 layer-pairs with ZERO wraps introduced**; ✅ **and `SCRUM-96`'s script half too — 0 traditional characters remain.** ⚠️ **THEN `SCRUM-99`/`SCRUM-100` (reviewer, on the store): board `9` was a CREDITS SHOP WEARING AN OFFERINGS-STORE TITLE** — card titles were credit amounts, prices `price TBD`, photo counts in the yellow value slot, **no cash chip** — while ⚠️ **board `7 Store` already did it right**, so the fix was a **COPY: 104 edits** on `9`/`9b` (EN+ZH) → offering names as titles, cash + Store Points, photo counts gone, credits chip → cash chip. ✅ **84 layers verified byte-identical in ink AND box to the source board (zero reflow), 0 credits/photo mentions left.** ⚠️ **AND IT FOUND A YEAR-OLD NAME: the boards said `Cash Bundle`, which the README changelog (2026-09-25) records was renamed to `joss-paper stack` — the BOARDS were stale, not the code** (5 names + 22 layer names fixed). ⚠️ **`SCRUM-99` is a `🎯 Decide:` ticket BLOCKING `SCRUM-100`:** the House is 4-way inconsistent; ⚠️ `点数` means **both** currencies in 中文; and ⚠️⚠️ **doc 10 §3 locks a credit cash shop that board `9` WAS — if it stays, `SCRUM-100`'s board-9 work reverts.** ⚠️ **THEN THE PM ANSWERED ALL THREE — and #3 exposed MY OWN ERROR. Board `9` ALREADY WAS the Credits page** (the `9c`/`9d` Credits tab pointed at it) and my standardisation had converted it to an offerings store, which is why it looked missing. ⚠️ **The proof was in the interaction DESTINATIONS: `EN · 9 / switcher · Decorations` was labelled "Daily gift" and correctly linked to `9c` — the LAYER NAMES were stale, not the labels, and I had "fixed" the labels and inverted a correct link.** ⚠️ **MIRROR LESSONS: with the offering name the BOARD was right and the code stale; with the switcher the LABELS were right and the layer names stale. Read the interactions BEFORE editing.** ✅ **BUILT (`S38c`–`S38g`): House = `楼房` everywhere; `积分` = Store Points with `点数` = credits; the Credits page CREATED (`9e`/`9f` EN+ZH, content restored verbatim); the Daily gift ORPHAN WIRED FROM THE HOME STREAK (`inbound 2 → 36`); two more wrong links fixed; 4 boards renamed off "credits".** ✅ **doc 10 §3 needed NO change — the Credits page IS its `$1.55/1,000` cash shop.** ⚠️ **OPEN: the Credits page's value lines still read `≈20 photos` (photo counts were the reported defect) and the non-featured bundles read `price TBD`.** ✅ **THEN THE PM MADE `9e`/`9f` CREDITS-ONLY — and ⚠️ THE OFFERINGS WERE IN THE ARTWORK, NOT THE COPY:** **5 visible art groups per board** (`art · Cash Bundle/House/Phone/Gold Bar/wealth bundle`) + a **card-sized `House owned` overlay** + **8 stale `(bg)` names** → **24 hidden, 40 renamed**; the `(bg)` pairs were matched by **geometry (41–49 px)**, and ⚠️ **the 165×150 overlay was measured against its siblings BEFORE hiding**, because a card-sized rect could have been the *card background* — it was not (those already carried credit-numbered names, ⚠️ **which is further proof the page was designed as a credits page**). ⚠️ **And the UNIT was wrong: `about 6 photos` → `about 6 offerings`** — that was the whole "photos are wrong" report. ⚠️ **The Store Points chip became the CASH chip**: doc 10's *"credits ← money + deliberate grants ONLY"* means a points balance on a credits purchase page advertises a route that does not exist. ⚠️ **OPEN NOW: the five hidden art slots need CREDIT-TOKEN artwork (a drawing job, deliberately not invented), and the non-featured bundles read `price TBD` — shown twice per card.** ✅ **THEN RE-DESIGNED FROM SCRATCH (`S38k`–`S38o`): the page is a PURSE HERO + PRICE LIST, not a store grid** — ⚠️ **the grid failed because it was a product grid with no product.** Gold-stroked hero panel (`CREDITS BALANCE / 1,750 / ≈ 11 offerings`) + five `N credits → ≈ N offerings → price` rows + a `BEST VALUE` badge. ⚠️ **The build caught four of its own defects:** it inherited the *title* serif for data (⚠️ **`sourcesanspro` is this file's data face; the serif is display only**); ⚠️ **`toLocaleString` silently produced `1000`** (no ICU in the plugin runtime); **the credits balance appeared twice** (chip + hero); an **orphaned empty pill** survived on three boards (found by geometry, not names — ZH names layers differently); and on the confirm boards the new content landed **above the scrim** → restacked, verified by index. ⚠️ **`≈ N offerings` is arithmetic from the locked 150-credits-per-offering** (500→3 · 1,000→6 · 3,000→20 · 6,000→40 · 10,000→66), **not invention**; prices stay `TBD` except `$1.55/1,000`. ⚠️ **I CANNOT SEE IMAGES — the aesthetic judgement is the PM's**; structural checks (bounds, ink fit, collisions, z-order) all pass. ✅ **THEN THE `TBD` PRICES WERE FILLED FROM THE LOCKED RATE — they were derivable, not unknown:** doc 10 line 13 / doc 09 §7.7 lock **US$1.55 per 1,000 credits** (155 cents; floor **$1.19/1,000**, *"bundles must average ≥ floor"*). ⚠️ **500 = `$0.78` · 1,000 = `$1.55` · 3,000 = `$4.65` · 6,000 = `$9.30` · 10,000 = `$15.50`** — ⚠️ **average $1.552/1,000, clearing the floor** ✅ — computed in **INTEGER CENTS** (155¢ × 500 = 77.5¢ → $0.78) because `1.55 × 500 ÷ 1000` in floats is exactly where a rounding error hides, and the 500 bundle lands a half-cent **above** the rate rather than below ✅. ⚠️ **TWO CALLS LEFT, NEITHER MINE TO INVENT: (a)`BEST VALUE` on the 1,000 row is now a MARKETING claim, not a maths one** — at linear pricing every bundle costs the same per credit, so a literal best-value needs a **volume discount**, which doc 10 permits **down to the $1.19 floor** (10,000 as low as **$11.90**) and lists as still open (*"concrete shelf ($4.99/$9.99 tiers) when IAP is specced; floor $1.19 binding"*); **(b) these are the spec's RATE, not app-store price points** — Play/App Store sell at fixed tiers, so they will snap to a tier at IAP. ✅ **AND THE `BEST VALUE` LABEL IS NOW A GATED FORMULA — because there IS no unique best value:** the ladder is linear, so **four bundles tie at $1.55/1,000** and **the 500 is the only one WORSE than the rate ($1.56 — 155¢ × 500 rounds UP)** ⚠️ — so a hand-placed badge was a tie-break's answer, and a price change would have made it a **silent lie**. Now: `winner = min(price/credits)`, tie-break = smallest credits (one line to flip; nothing hard-codes 1,000) ✅. **New 16th gate `check:credits`** over a frozen `credits-ladder.json` (CI cannot reach Penpot), **fault-tested 4 ways — the key one being a LEGAL discount that moves the winner and MUST fail the build until the label follows** ✅. ⚠️ **My own first version of that gate was wrong:** it asserted *priced AT the locked rate*, which would have **blocked the discount doc 10 permits** — ⚠️ **and it would have been fault-tested GREEN, because my fault tests only broke things toward failure.** ⚠️ **Still open: a volume discount (permitted down to $1.19) is what would make the winner unique — a pricing decision.** ✅ **AND THE PM SET IT (`S38r`): `baseCentsPer1000` $1.20 at the LARGEST bundle, `premiumStepCents` $0.02 per step DOWN** → 500 **$0.64** · 1,000 **$1.26** · 3,000 **$3.72** · 6,000 **$7.32** · **10,000 $12.00 = $1.20/1,000 ← the unique BEST VALUE** ✅. ⚠️ **All five prices are EXACT** (`rate × credits ÷ 1000` is whole cents — nothing rounds), averaging **$1.22/1,000**: above the **$1.19 floor**, below the **$1.55 ceiling** ✅. **The winner is now a FACT, not a tie-break's preference** — the badge moved to the 10,000 row, ⚠️ **and the list was reordered ascending** (it had jumped 1,000 → 500). ⚠️ **The gate is now 9 checks and enforces the RULE rather than the numbers**, fault-tested four ways — including ⚠️ **the assertion that matters: an APPRECIATING PREMIUM, so a smaller bundle may never undercut a larger one.** ⚠️ **Two open notes: $0.64 is below Play/App Store's minimum price point (~$0.99), and doc 10 §3's `$1.55/1,000` is now the CEILING rather than what anyone pays — a locked economy doc was NOT edited unprompted.** ✅ **THEN THE PM CUT IT TO FOUR (`S38s`): *"we should not offer the 500 credits option just offer the 4 left"*** — ⚠️ **no surviving price moved** (the step is indexed from the **largest** bundle): 1,000 **$1.26** · 3,000 **$3.72** · 6,000 **$7.32** · 10,000 **$12.00** ✅, and it removes the only unsellable price ($0.64 < Play/App Store's ~$0.99 minimum ✅). Row pitch **82 → 100** so four rows keep the footprint. Weighted average **$1.22** ✅. ⚠️ **AND THE PM FOUND WHAT SIX GATES COULD NOT: `BEST VALUE` was painting BEHIND its own row** — the pill was **created on the old 1,000 row and later RENAMED** onto the 10,000 row, and ⚠️ **renaming does not move paint order**; nothing I checked looked at **z between a badge and what it labels**. Fixed into a **band** (in front of its row, **under the scrim**), **27/29/30/31** vs scrim **33** ✅, verified on all four boards. ⚠️ **Three Penpot z-traps:** `children.indexOf` returns **-1** (read **`parentIndex`**); `setParentIndex(N)` lands a forward move at **N+1** (nudge + **read back** — it caught my text landing above the scrim); never `bringToFront()` under a scrim. **The sweep now asserts all three** — CI cannot see Penpot. ⚠️ **My control went RED and was right to:** it **hard-coded** the 500, so removing that tier made it vacuous ✅ — **a hard-coded control stops biting when its subject vanishes.** Both are **data-derived** now. ✅ **THEN THE PM ROUNDED THE SHELF TO 5¢ (`S38t`)**: 1,000 **$1.26 → $1.25** · 3,000 **$3.72 → $3.70** · 6,000 **$7.32 → $7.30** · 10,000 **$12.00** → **1.250 / 1.233 / 1.217 / 1.200** ✅. ⚠️ **Rounding moves the SMALL bundle's rate most** (1¢ on 1,000 credits is a whole cent per 1,000), so it is the one step that could **invert the premium** — it doesn't, and the gate now asserts the premium on the **ROUNDED** prices, not the rule's ideal ✅. ⚠️⚠️ **AND I INVERTED THE LADDER FIRST, WITH A GREEN VERIFIER** — an ascending loop handed the **base rate to the 1,000** (`$1.20/$3.65/$7.45/$12.60`, the biggest bundle as worst value), and ⚠️ **my verifier asserted "rates ascend as credits ascend" — the inverse of the rule** — so it reported `premiumSurvived: true` over a backwards shelf. ⚠️ **Seventh sighting of the recurring class, worst form: a check that cannot fail the right way, whose output looks positive.** ✅ Caught in the same turn by re-reading the numbers. ⚠️ **`S38t` is the bad version — build from `S38t2`+.** `check:credits` **12 checks** ✅.

⚠️ **AND THE S38 WRAP FILED THREE DECISION TICKETS (`SCRUM-101` · `102` · `103`, all in `SCRUM Sprint 1`, each verified by read-back)** — ⚠️ **each had been living only in a comment or a doc, which is invisible to the PM's workflow**: **101** = doc 10 §3's `$1.55/1,000` is now a **ceiling** not the shelf + the real app-store tiers ⚠️ (**a locked economy doc was not edited unprompted**) · **102** = the **15 newly-written 中文 strings** (no board to copy from → never culturally reviewed ⚠️) + `功德点`/`功德` + `Xiao Chen` · **103** = `SCRUM-96`'s residuals (**Cash Bundle** vs **Joss Paper Stack** · **楼房** vs **祖屋** · the boards' base values vs doc 10). ✅ **Sprint audit: EMPTY** — 4 in flight, all legitimately open: `SCRUM-53` · `SCRUM-56` · `SCRUM-92` · `SCRUM-96` (the last parked `In Review` on 103 ✅). ✅ **`SCRUM-100` closed `Done` with its one open spec question in `SCRUM-101`** — the build ticket does not stay open for the PM's decision ✅. |
| **36** | 2026-10-09 | 🎨 **`SCRUM-91` design pass: the Home "clan card" is a PILL — because the layout was MEASURED.** Rasterised all **35** Home layers → exactly **one** empty rectangle on the board (`x 230–486, y 180–280`, the header row), so a *card* was never placeable without unzipping a signed-off layout. Four new boards (**EN + ZH** × 1 / 2+ clans) on **clones**, so nothing signed off was mutated; Penpot version `S36 · Home clan pill (SCRUM-91 option A)`; geometry `240,234` 236×44 r14 (`btn · settings` treatment). ⚠️ **My first placement was wrong and a collision check caught it** (a truncated dump hid the tribute/streak panels) — 0 collisions after the fix, contrast re-derived (13.52 · 7.28 · 8.28). ⚠️ **Found an AA failure in a signed-off board** (`0e3` chip = **2.77:1**, EN + ZH) → `SCRUM-93`, whose real content is that **`check:contrast` cannot see Penpot at all**. Filed **`SCRUM-92`** (build, `blocks` `SCRUM-46`) + **`SCRUM-93`**, both sprint-committed and read back. **US$0.00** |
| **27c** | 2026-10-03 | **PR-2 ✅ merged + applied to the hosted project** — the slice schema (**21 tables · 25 policies · RLS on every one**) · `config.toml` (anonymous sign-ins ON — the `init` default contradicted ADR-004; 2 private buckets with the doc 14 §3 budgets as hard guards) · 3 migrations pushed via `db push` · `seed.sql` · **verified: `anon` reads 0 rows, `authenticated` cannot write the ledger**. Also: **CLI link working** · **fal.ai key verified (API scope)**. Caught 4 bugs by *running* it |
| **27b** | 2026-10-03 | **Build plan written** → **[[AppDesignConceptBoard/19-build-plan-services-api-environments\|doc 19]]**: service build order · the complete API surface (3 Edge Fns · 11 RPCs · storage · realtime · trust boundary) · 3-ring envs with the toolchain audited · SDK-57 manifest + 4 install traps · **build-vs-provision split** → **SCRUM-57** / **SCRUM-56**. **Path C prices re-verified live — ADR-002's $0.09/picture still exact.** Found 4 stale doc-07/README lines |
| **27** | 2026-10-03 | **SCRUM-14 ✅ Done (planning)** → **[[AppDesignConceptBoard/18-mvp-scope-and-timeline\|doc 18]]**: MVP scope (12 essentials vs deferred) · gates G1–G6 + dependency map · effort in **focused sessions** (~50 to beta) · **M0–M5 timeline** (beta ≈ Feb 2027 · public ≈ Qingming 2027) · 12-risk register · T1–T4 testing plan; filed **SCRUM-53** (build the slice) · **SCRUM-54** (Supabase backend) · **SCRUM-55** (ADR-004/006/008) |
| **26** | 2026-10-02 | **SCRUM-8 ✅ Done (planning)** → **[[AppDesignConceptBoard/ADRs/ADR-003-non-ar-ar-mvp-ar-framework\|ADR-003]]** (non-AR AR; ARKit/ARCore/Unity rejected) + **[[AppDesignConceptBoard/17-ar-fire-spike-plan\|doc 17]]** AR-fire PoC plan; execution → **SCRUM-51** |
| **25** | 2026-10-02 | **SCRUM-48 clan boards ✅ Done (PM-marked)** — 22 boards (`EN · 0e Clan` + `ZH · 0e 宗族`), both rows wired (96 interactions); boot hand-off `0d3` → fork rewired; boards **131 → 153**; doc 15 → **v0.3** |
| **24** | 2026-10-01 | **SCRUM-24 ✅ Done (planning)** → doc **16** cultural consultation (advisor list · bilingual 10-question sheet · change policy · outcome template); execution → **SCRUM-49**; found the ZH copy mixing scripts |
| **23** | 2026-09-30 | **SCRUM-22 ✅ Done** → doc **15** clan model (clan-scoped offerings · no non-clan altar · roles Head/Elder/Member · cap 10) + 07 → **v2.7**; filed SCRUM-46/47/48 |
| **22** | 2026-09-30 | **SCRUM-45 responsive criterion ✅ Done** → `design-system/responsive.css` + `responsive-check.js` **21/21**; `contrast-check.js` **22/22** |
| **21** | 2026-09-29 | **SCRUM-45 contrast tranche 2 ✅ complete** — 132 AA failures cleared by 120 shape edits; re-audit `clip 0 · occl 14 · lowc 0 · lowcAA 0 · largeLow 0`; Penpot `revn 229` |

> Sessions **2 → 27**, plus every older working note, are in **[[completed-work-archive]]**.

---

## 🩹 What needs you (PM)

> A subset of **[[follow-up-items]]** (the master open list) — the items that need a *decision or an eyeball*, not more build time.

- [x] 🎨 **REVIEW THE HOME CLAN PILL — ✅ APPROVED (PM, 2026-10-09: *"looks good"*); `SCRUM-92` IS UNBLOCKED.** ⚠️ **The sequencing is settled too** (PM, 2026-10-09): `SCRUM-46` **closes**, and the pill is **`SCRUM-92`'s own work**. **The artefact:** four boards (**EN + ZH** × 1 / 2+ clans), Penpot version **`S36c · pill re-seated per board frame`**; the pill is `240,234` · **236×44** · r14, between the app mark and `btn · settings`. ⚠️ **Build from `S36c`** — `S36` and `S36b` both carry defects.
- [ ] **Whole-file visual review of the 47 boards changed by the S21 contrast tranche** — an eyeball still owed. *(Not a gate: `SCRUM-42` / `SCRUM-33` are **Done** in Jira since 30 Sep, so no colour hold remains.)*
- [ ] **Save a named Penpot version** — File → Version history, **in the Penpot UI** (the plugin API exposes undo blocks only, no version endpoint).
- [ ] **⚠️ Decision A** — Reward's *"Return to Shrine"* now routes through the `5b` ad card but *"View League"* still skips it. Should both exits pass it?
- [ ] **⚠️ Decision B** — a credits chip was added to both **signed-off** Capture boards (tap → cash shop); confirm the visual change to signed-off boards.
- [ ] **Confirm the boot-flow wiring** — `0b2 permissions → 0b3 privacy notice → 1a`. The file's real wiring had `0b2 → 1a` directly; the file beat the ticket — confirm that is intended.
- [ ] 👁 **Re-check `EN · 3d` (Transform / failed) for the obscured icon** — the S21 full-file re-audit reports `clip 0` / `occl 14 (swatch-only)`, so only re-test if it is still visible to the eye.
- [ ] **Buy the Tier F floor device** — 1 of 3 (Galaxy A05s · Redmi A5 · Nokia C-series, ~S$100–150); repo+CI already landed (**SCRUM-15 ✅**), so this is now the **blocking** gate (**SCRUM-52**) — it becomes the named CI phone (doc 14 §1).
- [x] **ADR-008 — may ads ever enter the ritual flow?** ✅ **Answered (SCRUM-62)**: post-ritual only, and the categories are a strong NO — **five** classes, with the compliance basis researched in **SCRUM-63** ([[AppDesignConceptBoard/21-ad-category-denylist|doc 21]]). The **ad SDK selection is unblocked**; nothing here needs the PM until an SDK is picked.
- [ ] **Tap targets on Home for 40–50s hands** — decision closed S9 (grow the hit area with an invisible rect, not the artwork); execution pending.

---

## 📘 Stable reference

> Unchanged standing material — design system, working notes, decisions, priorities. Detail lives in the concept-board docs.
## 🧭 The Design System (locked)
- **Boards**: 390×844 · **Fonts**: display **Noto Serif SC**, body **Noto Sans SC** (both cover CJK + Latin)
- **Background rule (S14b)** — **only the Splash is dark** (`#1b1613` + black vignette); every other screen sits on paper `#f5f0e8` with the gold radial wash (the Home halo's gradient) — cloning a Splash board brings the dark with it, so re-set the fill and delete the vignette layer
- **App mark (S14c)** — **AR framing brackets over the joss sheet**: bright-gold sheet, **cinnabar-framed foil square** with the stamped diamond, three **embers rising**; brackets ink on paper, cream on cinnabar/ink. The mark alone sits on the Splash (above the wordmark, 190 px) and top-centre on Onboarding (76 px); the **tile** (rounded square, radius 46/200) is the launcher face. Spec board: `ICON · app mark + tile` (tile variants paper · cinnabar · ink + the 64 / 32 / 24 px ladder). **No lanterns** anywhere (removed S14c/14d)
- **Header mark (S14d)** — the app mark **replaces the "Joss / Paper AR / JOSS PAPER AR" labels**: **44 px of ink at (20, 54)** — solved from the mark's own 17/200 inset so the ink lands **exactly on the 20 px page margin** and matches the settings button (326, 54, 44, 44) — on the 12 Home-family boards (the secondary screens keep their back-button + screen-title header). The header is now language-neutral — one less translated string per row; the simplified no-embers variant keeps the sheet square and everything concentric
- **Palette**: cinnabar `#C23B22` (deep `#9A2B18` · soft `#D9644B`) · gold `#D4AF37` (bright `#F0C75E` · deep `#A8862A`) · azurite `#4A6FA5` · malachite `#0E9B78` · ink `#1A1A1A` · rice paper `#F5F0E8` (deep `#EAE2D2`) · dark screens `#121418`
- **♿ Accessible text tokens (S20 cont., applied in Penpot S21) — `design-system/tokens.css`, machine-checked 21/21**: the brand palette above is for **fills**, not text. Tokens are split by *role* — `--<colour>` keeps the brand value for decorative use, `--<colour>-text` is verified ≥4.5:1 on **all five creams**, and `--disc-<colour>` darkens the *fill* so the cream avatar glyph `#FFF8E8` never has to change. **Text:** `--gold-text #7B621F` 4.52 · `--gold-bright-text #77632F` 4.52 · `--malachite-text #0A7359` 4.52 · `--azurite-text #446698` 4.53 · `--cinnabar-text #B73820` 4.53 · `--ink-text #1A1A1A` 13.52 · `--muted-text #69655E` 4.50 *(added S21)*. **Discs:** `--disc-gold #887023` 4.52 · `--disc-gold-deep #8B6F23` 4.51 · `--disc-malachite #0C8265` 4.51 · `--disc-jade-facet #188164` 4.55; `--azurite`/`--cinnabar` and their `-deep` variants already carry the glyph unmodified (4.83–7.91). ⚠️ **the brand values all fail as text** — on `#EAE2D2`: `#A8862A` 2.67 · `#F0C75E` 1.25 · `#0E9B78` 2.73 · `#C23B22` 4.14 · `#A39D92` 2.09. ✅ **RESOLVED in Session 21 tranche 2 (2026-09-29) — Penpot now uses these tokens for ALL text.** The 4 tranche-1 swaps were driven by the audit's `lowc` findings, so they cleared only the pairs below 3.0; tranche 2 then cleared the remaining **132** AA body-text failures via **120 shape edits** (`--gold-text` 112 · `--cinnabar-text` 4 · `--malachite-text` 2 · `--disc-malachite` 6 · `--disc-gold-deep` 2), leaving brand gold **`#a8862a` at 0 residual text usage** and the palette internally consistent. Verified live: **`clip 0 · occl 14 · lowc 0 · lowcAA 0 · largeLow 0`** over 2,453 text shapes; every body text is now ≥4.51. ⚠️ **The audit's `lowc` bucket is still `<3.0` — read `lowcAA` (4.5), never `lowc`, as the AA signal.** The 4 legitimate large-text passes (`logo · Joss` 40/800 · `miss · glyph` 90/700, cinnabar on near-black) were deliberately left at `#c23b22`; darkening them would make light-on-dark *worse*. Decorative brand fills remain (234 / 50) and are correct — the ratios above are the record of why they must never be used for text. Tracked as **`SCRUM-45`** (→ **Done** 2026-10-01; the residual build-CSS lint criterion stays *unverifiable* — it reports `skipped`, never `passed`, until a build stylesheet exists).
- **EN ↔ ZH copy pairs (as shipped)** — Shrine/神龛 · League/联赛 · Profile/我的 · Make an Offering/献供 · Use this offering/使用此供品 · Retry/重试 · Offering Complete/礼成 · Tribute League/供奉联赛 · Jade Tier/翡翠段位 · Bullseye·Devout·Graze·Miss / 正中·虔誠·擦邊·偏失 · **Add an ancestor/添加祖先 · Edit ancestor/编辑祖先 · Place on altar/安放 · Remove/移走 · Tablet preview/牌位预览 · SURNAME ＊/姓氏 ＊ · GIVEN NAME (OPTIONAL)/名字（选填） · RELATIONSHIP/称谓 · Grandfather·Grandmother·Father·Mother / 祖父·祖母·父亲·母亲 (S12)**
- **Ancestor-sheet pattern (S12)** — bottom sheet 400→844 on paper `#F5F0E8` + ink top rule, scrim `#1A1A1A` @42%, grab + ✕, chips (selected = gold bg + gold-deep border), live tablet preview 96 wide, actions pinned at the bottom; the hint teaches 姓＋氏 fallback; state boards: `1` empty · `1b` partial carousel · `1c` full · `1s` add · `1s2` edit
- **Altar customization space (S14e)** — the **nameplate plaque above the tablet is removed** from all Home-family boards, and the space (Home y 206–248) is **reserved**: clean breathing room now, purchasable nameplates / plaques / decorations later (monetization). The altar's base is just the table + offerings + the warm halo
- **Decoration store (S14h)** — the store has two categories behind a **350×38 segmented switcher (Offerings | Decorations)**; `EN/ZH · 7b` carries the decoration catalogue: **春联 / Spring Couplets · 鍾馗像 / Zhong Kui Print · 门神 / Door Gods · 灯笼 / Lanterns** + **新春套装 / Festive Set** (the four, wealth-bundle pattern); metas read *Decoration · permanent* / 装饰 · 永久 — no base value, since decorations never burn: they're a **points sink**. Reusable art: `storage.ART.decorCouplets` · `decorZhongKui` · `decorDoorGods` · `decorLanterns` · `decorFestiveSet`
- **Decoration slots (S14j)** — **6 slots in the temple zone, three categories**: **top** = top-left 66×66 · top-middle 154×46 · top-right 66×66 (灯笼 in the squares, 横批 in the wide slot) · **side** = side-left / side-right 46×160 (春联 — 门神 is the alternative) · **background** = 190×320 centred **behind the tablet** (鍾馗像 · screens · scrolls). Board `EN/ZH · 1f Home / customize · 6 slots` shows the dashed grid + category labels + *Tap a slot to place a decoration* / 轻点格子，安放装饰; `1d`/`1e` place pieces in the slots
- **One set per category (S14k)** — the bundle **keeps both** overlapping sets (春联 + 门神 in the 新春套装) but the **display shows one per category**; the other stays owned-but-not-displayed and can be switched free. Built as `EN/ZH · 1f2 Home / customize · choose a set` — the side slots highlighted + a picker sheet (Side decorations / 侧边装饰 · two option rows with Equipped/展示中 vs Owned/已拥有 · **Equip this set / 展示此套**). Generalises to every category: top · side · background
- **Home layout (S14f/S14g)** — the **CTA is pinned to the bottom** (y 676; 22 px above the dock); the league position lives as a **9 px gold-deep subtext on the League tab** (**#4**, y 824); and **the whole temple scene is the customization zone** — a dashed zone (14, 206 → 362×450) drawn **behind** the temple art and labelled *Everything here is customizable* / 此处一切皆可自定义. In the product **everything inside is replaceable**: backdrop/niche · frame · table · offerings · nameplate · tablet finish (the dashed zone + chip are review annotations and come off once the customization system is specced)
- **Offering icons (S13)** — one shared set, flat low-poly + ink outline + soft ground shadow: **joss-paper stack** (gold sheet, red-framed foil square, tie) · **LBMA-tapered gold bar** (trapezoid: wider base, narrower top) · **modern house** · **smartphone**; the **wealth bundle is the four composed into one**; drawn **72 px** tall in store cards, **78 px** in the collection, **220×106** as the featured bundle

## 🔧 Working Notes (tools & practice)
- **Penpot MCP** — changes apply live, but **autosave can lag**: save named versions at milestones (`file.saveVersion`); keep the tab awake; `export_shape` can be flaky (retry with the tab focused); the plugin's **`storage` helpers can reset** between sessions — re-seed `C` / `F` / makers if `storage.mkSvg` etc. are missing; for symbols, prefer **vector icons** over font glyphs (fallback fonts sit off-centre)
- **Penpot cloning gotchas (S12)** — `clone()` **copies interactions and text wrapping**: rewire every cloned layer that already meant something else (a cloned CTA label quietly kept "→ Capture", ZH chip labels kept "→ EN Home"), and **reflow cloned text** (set the box first, then re-set the characters — `chars + ' '` then back) or a long string wraps against the clone's old, narrow box; hit-testing does **not** fall through to shapes underneath, so every clickable surface needs its own link — put taps on **invisible rects above the art** (the ≥44 px habit) and keep the button **labels** wired too
- **SVG art in Penpot (S13)** — `createShapeFromSvg` ignores the SVG's width/height and lands at **viewBox size** (call `resize()` after), and shapes appended to a board take **absolute page coordinates** (add the board's x/y — the Store sits at x 3040); emit plain primitives from JS with transforms/rotations **baked into the point lists** and avoid `opacity`/`rgba()` — the whole icon set is stored as `storage.ART` builders
- **Prototype checks** (`prototype/tools/`) — `validate-fidelity.js` (markup) · `render-check.js` (real pixels + tap probes) · `aim-check.js` (four scripted throws). ⚠️ **the prototype is retired** — these are kept as the *pattern* for the real build's automated viewport/layout checks, not as a live gate
- **Design-system checks** (`design-system/`) — `contrast-check.js` (WCAG checker + CSS lint) against `tokens.css`. Run `node design-system/contrast-check.js --only=tokens` (expect **21/21**) and the full run before claiming a color change is safe. The lint targets the future real build stylesheet and **reports `skipped` when it does not exist** — never a false green; point it with `--css=path/to/styles.css` once the build CSS exists
- **Cartoonization target D** — 3D-consistent faceting, ~37 faces, one ink weight, wheels round on all four corners — the spec for the first real AI experiment

---

## 🎯 What We've Decided (stable)
- **Core concept** — burial of valuables → burning joss paper → **AR abstraction**; **audience**: late 40s–50s, family-legacy vision
- **MVP features** — AR fire + throw accuracy · object capture & **cartoonization (KEY)** · location-based value · Tribute Points + league · streaks · burn limits · **alternative (standard) items**
- **Deferred** — Virtual Temple · advanced AR fire collection/exchange · battle pass · social features
- **Closed decisions** — rethrow penalty (S9) · altar-first Home sizing (iterate later) · tablet naming as-built · fidelity **D** (S5/6) · aim bands & pay (S8) · **location-value hidden (S11)** · **chips are state, not navigation · full = 4 tablets, ＋ hidden · the carousel dims its forward chevron at the edge (S12)** · **store: base value = 1.2 × redemption price (S13d) — 400/480 · 600/720 · 800/960 · House 1,440 · bundle 2,000/2,400; the 20% Store-Point accrual is intended (it keeps the store a sink, so photo capture stays the cheap path)**

## 🔑 Key Technical Priorities
1. **Cartoonization** — first real build against **D** (SCRUM-6/7)
2. **AR fire** — fixed position + aiming throw ✅ **decided (ADR-003, SCRUM-8, S26)** — PoC plan = [[AppDesignConceptBoard/17-ar-fire-spike-plan|doc 17]] (spike deferred to repo+CI + floor device)
3. **Points / league** — ledger + Duolingo-style cohorts (SCRUM-11)
4. **Location value** — GPS/triangulation, ~4-block privacy, decay on repeat (SCRUM-12)

## 💰 Monetization
MVP free + family-safe ads (never inside the ritual flow) → advertising revenue → cash shop / battle pass (the shop screens are now in design: SCRUM-32)

## 📚 Resources to Explore
Existing joss-paper designs & cartoon styles · AI cartoonization APIs (background removal, style transfer) · AR frameworks & tutorials · Pokémon GO AR patterns · Duolingo league mechanics · family-oriented ad platforms

## ⚠️ Important Context
Software developer (not a mobile specialist) · AI vibe-coding · no timeline pressure — hobby project with family-legacy vision · cultural sensitivity is non-negotiable · competition & progression drive engagement
**💳 Standing cost commitments** (see [[project-costs]] — all costs in SGD @ Mastercard rate): **ClinePass bills monthly on the 22nd** → dated Jira action items **SCRUM-39** (22 Oct) · **SCRUM-40** (22 Nov) = log the actual charge in `project-costs.md` + create the next month's item; **SCRUM-41** (due 2026-10-06) = log the approved style-D spike spend (US$10–20). *If a date has passed unactioned, handle it first — then roll the calendar forward.*

---

*Updated 2026-10-05 (**S29 wrap**) — **`SCRUM-55` built and merged (PR #16)**: the three decided-but-unwritten ADRs are now recorded — **ADR-004** ✅ · **ADR-006** ✅ · **ADR-008** ✅ **Accepted** after the PM answered A–D on **SCRUM-62** (A3 · caps 2/3 · SG-for-now · D strong NO → **SCRUM-63**). **All nine §6 decisions recorded, all eight ADRs Accepted**, guarded by `npm run check:adrs` (fault-tested red on four cases). **`SCRUM-41` closed** — Mastercard **1.2808**, ≈ **S$6.38 / US$4.98** of the approved US$10–20, **no overrun**. New standing rule in `AGENTS.md`: a decision needing the PM goes to **Jira + the active sprint**. Hosted project **11/11 migrations, no drift**. Cost this session: **S$0.00**.*
*Previous (2026-10-04, S28b) — `SCRUM-59` built: the AI-budget stop-rule is LIVE (migration `0011`; queue, never fail; the spec's $0.10 floor kept) with its own fault-tested test and a live proof (0.5 s / `cost_micros` NULL) → [[AppDesignConceptBoard/19-build-plan-services-api-environments|doc 19]] §12.5. Unsigned AI-session commits accepted ([[CONTRIBUTING]] § Commits).*
*Purpose: context hand-off for the next AI session. Session history, superseded review queues and the dated change log moved to [[completed-work-archive]] (2026-10-02, S26); open work lives in [[follow-up-items]].*

## 2026-10-31 (later) — the tab bar, and 4 defects the board comparison found

**`SCRUM-164`** (a **subtask** — it takes its parent's sprint; ⚠️ `customfield_10020` cannot be
set on it, and a JQL `sprint = X` will never list it). Committed `7d6479c`.

### Shipped
- **Tab bar** `nav · …` → `src/components/home/tab-bar.tsx`: 390×80 `paperDeep`, 3 px `ink` top
  rule, tabs at **12 · 106 · 199 · 293** (86×62, r12 active). Wired **Shrine → /**, **League →
  /league**. **Store / Profile render DISABLED** — their screens are `SCRUM-150` / `SCRUM-151`, and
  a dead link or an inert live-looking tab are both worse.
- **The three Home lines the owner found missing against `EN · 1`**: `caption · altar state`,
  `hint · cta`, `zone · customizable temple (label)` — all now keyed (`home.altarEmpty`,
  `home.ctaHint`, `home.templeChip`) in EN + 中文.
- **The `＋` in the empty slot** (44 pt, `text.gold`) — drawn, still **not** a `Pressable`.

### ⚠️ Four things worth remembering
1. **The board's active tab is 1.44 : 1** — `#9A2B18` on `#C23B22`. Unreadable. The build ships
   `#FFF8E8` (**4.90 : 1**) and §22 pins **both** ratios. Filed **`SCRUM-208`**.
2. **The coordinate trap, again — in new code.** Tabs at board `top: 774` inside a band already at
   764 → **the bar drew with no tabs at all**. §22 now asserts `topInBar === tab.y − band.y` —
   *the relationship, not the bound*.
3. **A centred `＋` landed on the incense smoke** and read as a cross in it. It sits **40 board px
   down**. Only glass showed this.
4. **A route's existence is now a gate**: §22 `existsSync`s every tab route against `src/app/`.

### 中文 verified on glass
神龛 · 联赛 · 商店 · 我的 · 功德点 600 · 连续 1 天 · 尚未安奉牌位 — 轻点 ＋ 安放 ·
每日供奉一件有意义之物 · 此处一切皆可自定义 · 开始供奉 · 族长 — one baseline per row, no clipped
glyph, no Latin. ⚠️ Glyphs render in the **system** sans; the boards' serif is not applied.

### Still open on 164
**A Book entry from the shrine** and **a way back from each destination** — the ticket asks for
both, the tab bar supplies neither. Do not read "164 done" into the commit.

`check:lib` **482** · `npm run check` EXIT 0 · `tsc` 0.

## 2026-10-31 (later still) — the shrine now FILLS the screen (`4aebbd0`)

**Owner feedback on glass:** the shrine floated as a 390 × 844 rectangle with a strip of paper on
all four sides, worst under the tab bar where a `paperDeep` bar sat on a `paper` page.

### ⚠️ The measurement — this is the one to remember
`uiautomator` on the POCO C81 Pro (**720 × 1600 px = 360 × 800 dp**):

| node | bounds | meaning |
|---|---|---|
| app root | `[0,0][720,1600]` | the app **does** span the full screen |
| shrine canvas | `[15,53][705,1547]` | **345 × 745 dp** — a window inside the screen |

⚠️ **`useWindowDimensions()` answers 345 × 745 on this device, not 360 × 800.** Sizing to it is
what produced the letterbox. **Size compositions to `Dimensions.get('screen')`.**

### Fixed
- canvas + screen both take `Dimensions.get('screen')` → `min(0.923, 0.948) = 0.923` → board
  **exactly 360 dp wide**, no side gap;
- canvas anchored **top-left**, not centred;
- `shrineBleedDp()` stretches the tab bar's own `paperDeep` over the 21 dp strip below the board —
  bar now `[0,1410][720,1600]`, to the physical edge.

### ⚠️ Contain-fit is KEPT — cover would clip the CTA
At cover the board is 800 dp tall against 746 dp above the bar, which cuts the **offering button**
off the bottom. Full width **and** nothing clipped beats obeying "cut it off" literally. A shorter
screen that forces the choice is a **design decision**, not a silent one.

### §18 now pins the defect
`check:lib` **482 → 487**: the width rule fills exactly, plus a **positive control** that
window-fit loses >10 dp per side, plus `shrineBleedDp(844, 1) === 0` so a correct screen shows no
phantom strip.

⚠️ 中文 re-checked at the ~4 % larger scale — that is where `numberOfLines={1}` would ellipsize:
none of the seven strings truncated.

## 2026-10-31 — the locale-length alignment bug class (`b5ba052`)

**Owner:** *"in Chinese the 族長 is now too far left. Make sure to check all these alignment
issues that arise due to different character lengths."*

### ⚠️ The shape of the bug — recognise it on the next badge
**An element whose LEFT EDGE is pinned to a fixed x while its WIDTH comes from the label.**

`clan · pill` on the boards: the role chip is at **dx 106 in both locales**, but **94 wide in EN**
and **58 in ZH**. Left-anchored, 中文 therefore ends at 164 and leaves a **40 px hole** before the
`›` at 204. ⚠️ **EN was correct BY LUCK** — its label is exactly 94 wide, the space available — so
the bug is invisible in the language you build in. Faithfully porting the board reproduced it.

### Fixed
`PILL_SPEC.chip.slotWidth = 94` (the board's EN width) + the chip **centres** in the slot.
EN is pixel-identical; 中文 shifts **18 px right**.

| | chip | centre | `›` |
|---|---|---|---|
| EN `👑 Clan Head` | 346 – 516 | **431** | 524 |
| 中文 `👑 族长` | **376** – 486 | **431** | 524 |

**Assert the CENTRE, not the edge.** The centres agree; the left edges must not.

### Audit — every other bilingual surface is clean
· tab labels centred in a fixed 86 tab · panel labels both at x **57** · `1-day streak` and
`连续 1 天` both centre at **579** · CTA/caption/hint/temple chip centred or left-aligned.
Only the chip pinned a left edge to a fixed x with a variable width.

`check:lib` **487 → 492** — the defect is asserted as arithmetic (58-wide label ⇒ 40 px hole).

## 2026-10-31 — the tablet sheet: the altar can hold someone (`8e560b5`)

`SCRUM-146` **Done** (+ children 165 cap · 168 sheet · 166 read · 167 display). `SCRUM-148` stays
**In Progress** — `163` (geometry gate) and `164` (Book entry + way back) are still open.

### ⚠️⚠️ TWO TRAPS, both invisible to every gate
**1 · A `<Stack.Screen>` declaration can become the INITIAL ROUTE.**
`<Stack.Screen name="ancestor" options={{presentation:'modal'}} />` made the app boot **straight
onto the sheet**, Home never mounted, and `router.back()` said *"the action GO_BACK was not
handled by any navigator"*. ⚠️ **Do not declare screens in `_layout` to set presentation.** A
route file is enough. (If a modal is ever needed, verify the boot path on glass.)

**2 · A ROUTE PARAM IS A COPY OF A FACT, AND A COPY CAN ARRIVE EMPTY.**
`role` and `count` travelled as params for one build; with no push they arrived `null`, and the
sheet told a **clan HEAD** that only a head may edit. It now reads `myClans()` +
`clanAncestors()` itself, and renders **nothing** until they land (no refusal flash).

### ⚠️ The RLS failure mode that matters
`ancestors_update_elder` **filters** rather than raises: a member's archive returns **zero rows
and no error**. So `archiveAncestor()` ends in `.select('id')` and treats an empty result as a
refusal. ⚠️ Any new write path needs the same treatment, or the app will report success over a
row it never touched.

### Rules module (pure, gateable)
`src/lib/ancestor-sheet.ts` — every constant is a **MIRROR** of the DB (`EDIT_ROLES` ↔ RPC +
policies · `ANCESTOR_CAP` 10 ↔ `clans.ancestor_cap` · 20/40/20 ↔ the `CHECK`s). §23 asserts
**`btrim` first** (three spaces ⇒ `surname_required`), `nullif` (blank ⇒ `NULL`), that the cap is
**not** the display cap of 4, and `capReached` uses `>=` (fault-tested).

`check:lib` **515** · `npm run check` EXIT 0 · `tsc` 0.

### ⚠️ Seen on glass and NOT fixed
A **Latin** surname renders one letter per line in the vertical name slot (`C h e n`) — the board
is drawn for 中文. Needs an owner decision: rotate for Latin, or keep vertical everywhere.

## 2026-10-31 — Latin names are ROTATED on the tablet (`c168f55`)

A 牌位 is written top-to-bottom, one char per line — right for 陈秀英, and it drew `Chen` as four
lines of one letter on glass.

**Rule** (`src/lib/tablet-name.ts`): **any** CJK char ⇒ vertical; **none** ⇒ one line, rotated 90°.
⚠️ `陈 Chen` is **vertical** — a stele does not rotate half a name. An empty name ⇒ vertical.

⚠️ **A rotated view LAYS OUT at its unrotated size**, so rotating in place hangs the name off one
end. The inner view is the frame with **axes swapped** and centred, so its centre == the frame's
centre and 90° maps exactly onto it.

⚠️ **Two size limits**: across the frame (`width × 0.62`) and along it (`height × 0.92 / len`).
Without the second, `Bartholomew` runs out of the plaque's ends. `0.58` em advance is pessimistic
on purpose — RN cannot measure text without a layout pass.

`check:lib` **515 → 524** (§24), fault-tested (forcing `vertical` turns two checks red).

---

# 📍 SESSION WRAP — 2026-10-31 (S71)

## Where the build is
**Step 1 of the full-app plan is built.** Home is no longer a scaffold: shrine base, app mark,
settings gear, halo, offerings, the tablet, the tribute/streak panels and the tab bar are all
ported from the boards and on glass — and the altar can finally **hold a tablet**.

```
`SCRUM-146` ✅ Done   the tablet sheet (+ 165 cap · 168 sheet)  ⚠️ its own TITLE still says "4-then-overflow"
`SCRUM-161` ✅ Done   tribute + streak panels live
`SCRUM-164` ✅ Done   Book + League entries, each with a way back
`SCRUM-163` ✅ Done   the geometry gate (§25) — fault-tested, on `main` since **PR #85**
`SCRUM-162` ✅ Done   the Penpot port / altar art — ⚠️ NOT "4 tablet slots": the stage shows **three**
`SCRUM-204` ✅ Done   the owned-decorations read — `items: code · qty · category`
`SCRUM-230` ✅ Done   the Gold Bar / Phone transposition — catalogue + seed + migration, applied to hosted
`SCRUM-231` ✅ Done   🎯 Decide: **the altar shows three** — `ALTAR_DISPLAY_SLOTS = 4` deleted as dead code
`SCRUM-208` ✅ Done   the Home board's active tab (decided)
`SCRUM-151` ✅ Done   ⚠️ **step 6 COMPLETE** — children **182**–**186** all Done; ★ **none of it was waiting on a
                      branch.** ⚠️ All five had sat at `To Do` for shipped work whose briefs had gone stale
                      (*"the route does not exist at all today"*, *"`delete_my_data()` has never had a caller"* —
                      both false for weeks).
`SCRUM-167` ⏳ To Do    ⚠️ **re-scope or close** — "4 visible + an honest overflow" is superseded by three-and-swipe
`SCRUM-148` 🔄 In Progress   the shrine umbrella — 162 + 163 are Done; 167 wants re-scoping before this can close
```

★ **PR #85 is merged** (`1bcb234`) — everything above is on `main`.

⚠️ **That block was four statuses out of date until 2026-11-09** (162 said ✅ Done when it was `In Progress`,
164 and 208 said not-started when both were `Done`). ⚠️ **Read it from Jira, do not trust it** — it is a
hand-kept snapshot and it drifts.

**Pushed to glass:** EAS `preview` build **`de4c1df9`**, commit **`89d15cd`**, project
`josspaperar/joss-paper-ar`. ⚠️ Verify the install off `dumpsys package app.josspaperar | grep
lastUpdateTime`, not off `adb`'s exit code — a rejected install reports success (`SCRUM-145`).

## ⚠️ THE FOUR DEFECTS THAT NO GATE CAUGHT
Every one was found by **looking at the phone**, with `tsc` and 515+ checks green:

1. **A `<Stack.Screen>` declaration became the stack's INITIAL route** — the app booted onto the
   tablet sheet, Home never mounted, `router.back()` answered *"GO_BACK was not handled"*.
   ⚠️ Do not declare screens in `_layout` to set `presentation`.
2. **A route param arrived EMPTY** — `role`/`count` as params meant a **clan HEAD** was told only
   a head may edit. ⚠️ **A param is a copy of a fact.** Read the fact.
3. **Tabs positioned at board `top: 774` inside a band already at 764** — the bar drew **no tabs
   at all**. The fourth time this class has shipped.
4. **`useWindowDimensions()` answers 345 × 745 on a 360 × 800 device** — sizing to it letterboxed
   the whole shrine. ⚠️ **Size compositions to `Dimensions.get('screen')`.**

## ⚠️ Two rules that keep paying
· **Assert the RELATIONSHIP, not the bound** — `topInBar === tab.y − band.y`, not `topInBar === 10`.
· **Pin both numbers when the board is wrong** — §22 asserts the board's 1.44:1 *and* the build's
  4.90:1, so neither "copy the board" nor "nudge it back" passes silently.

## Next, in order
1. **`SCRUM-226`** — the door gods' generated art (two leaves drawn at **41 × 160**). ⚠️ If the two leaves turn
   out to be **genuinely different drawings**, `side_right`'s `mirror` flag must be dropped **in the same
   commit** — the gate asserts the flag, not the art under it.
2. **`SCRUM-167`** — **re-scope or close**: its "4 visible + honest overflow" brief is superseded by what the
   app now does (three on the stage, the swipe reaching all ten — `SCRUM-231`).
3. **`SCRUM-147`** onboarding → **`150`** store → **`149`** item burn → **`155`** seed → **`157`** demo run.
   ⚠️ **Each already has 3–4 sub-tasks and every one is `To Do`** — verified exhaustively 2026-11-09: **no
   `To Do` parent in the project has finished children**, so nothing was promoted to `In Review`.

⚠️ **`SCRUM-12`** is still blocked on the **`SCRUM-159`** decision. ✅ **`SCRUM-232` is answered** (option A, 2026-11-09): the board's "3" is the **display**, not the capacity — `ancestor_cap` stays 10. ⚠️ **What that leaves** is `SCRUM-167`'s *"4 visible + honest overflow"* wording to re-scope, which is now the only stale copy left in the altar thread.

### 📲 The APK for the off-session review
⚠️ EAS `preview` builds sit in the queue for **30–40 min** (measured twice). The build was still
`IN_PROGRESS` when the session ended, so a **watcher is left running** — it polls every 30 s, then
downloads and installs when the build finishes:

```
tail -f /tmp/install.log          # the state, one line per poll
```

If that process died with the session, do it by hand:

```bash
cd /home/gweejiahan/.cline/worktrees/62e49/JossPaperAR
eas build:view de4c1df9-5b81-492f-b10a-ccfb22b51271 --json \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['artifacts']['buildUrl'])"
curl -sL -o /tmp/josspaperar.apk "<that url>"
adb install -r /tmp/josspaperar.apk
# ⚠️ confirm from the DEVICE, not from adb's exit code:
adb shell dumpsys package app.josspaperar | grep -i lastUpdateTime
```

⚠️ `SCRUM-145`'s lesson: an install can be **rejected** (`INSTALL_FAILED_USER_RESTRICTED`) *after*
a successful download and still print success. `lastUpdateTime` is the only proof.

### ✅ UPDATE (2026-11-01 08:26) — the APK IS ON THE GLASS
The build finished overnight and is installed on `HN…5386`:

| | |
|---|---|
| `lastUpdateTime` | **2026-11-01 08:26:31** (read off `dumpsys`, not `adb`'s exit code) |
| `versionName` | 1.0.0 · `versionCode` 1 · targetSdk 36 |
| code | commit **`89d15cd`** — ⚠️ `git diff 89d15cd..HEAD` touches **only `.md` files**, so the APK carries the current code |

⚠️ **The overnight watcher's install FAILED** (`adb: no devices/emulators found`) — the phone was
disconnected. Re-run by hand once it is attached; `adb install -r` took ~5 s for the 133 MB APK.

✅ **Verified in the RELEASE bundle, not just Expo Go:** home renders (`home-add-slot`,
`home-tabbar-band`), the clan pill resolves, and tapping `＋` opens the sheet with all five
controls — so the role read works outside the dev client too.
⚠️ The altar reads **empty** on this device because the standalone app is a **different account**
(`Gwee`, 3,850 tribute, 2-day streak) from the Expo Go test clan (`Ba`, 600, 1-day) where `Chen`
was added. Not a defect — different data.
✅ **And the Expo Go dev FAB is gone**, so the settings gear is finally unobstructed.

---

# 📍 SESSION — 2026-11-01 (S72)

## What this session did

**The tablet sheet now matches the board, and the shrine's League entry has a way back.**

```
`SCRUM-210` 🔄 In Review   ⚠️ NEW — the sheet rebuilt as the board's bottom sheet (under SCRUM-148)
`SCRUM-209` ⏳ To Do        ⚠️ NEW — 🎯 Decide: where the Book entry lives (no board draws one)
`SCRUM-164` 🔄 In Progress  League half DONE · Book half BLOCKED on SCRUM-209
`SCRUM-163` 🔄 In Review   ⚠️ the geometry gate — §25, and it is fault-tested
`SCRUM-151` 🔄 In Progress  ✅ switcher · ✅ History (migration) · ✅ Profile + the Profile tab · ⚠️ Collection open
`SCRUM-148` 🔄 In Progress  the umbrella
```

### ⚠️ The sheet was a SCREEN; the board draws a SHEET

`SCRUM-146` shipped the tablet sheet as a **full-screen form on `/ancestor`**. `EN · 1s Ancestor
sheet` draws something else: a **bottom sheet over the shrine**, with the halo, the panels and the
tab bar all visible behind a scrim.

✅ **So it is state on `src/app/index.tsx`, painted AFTER the footer** — which is why it covers the
tab bar (the panel runs 400→844, the bar sits at 764). `/ancestor` is **deleted**.
⚠️ **Not a route, deliberately:** a pushed route covers the shrine, and forcing
`presentation: 'transparentModal'` from `_layout.tsx` is the exact declaration that once made the
sheet the stack's **initial route**.

### ⚠️ TWO defects the FIRST build shipped — and NO gate saw either

Both were caught by **looking at the phone**, with `tsc` and 559 checks green:

1. **The close button drew a PLUS.** Two bars at `0°` / `90°` — that is a `＋`. An **X needs ±45°**,
   and the bars are the *diagonals* of the board's 14×14 box (14√2 ≈ 19.8 long).
2. **The chips ran underneath the preview.** One wrapping row put `Father` **under the preview
   tablet** (x 288). The board splits **3 then 2** — `—` · Grandfather · Grandmother / Father ·
   Mother. That split is now `RELATIONSHIP_CHIP_ROW_BREAK`, asserted.

### New pure rules (all gated, all fault-tested)

| rule | what it decides |
|---|---|
| `tabletName()` | the name **PAINTED**: surname+given cut to 3 · no given name → **姓 + 氏** (the board draws `陈氏`) · ⚠️ a **LATIN** surname takes **no 氏** |
| `altarCaption()` | empty / **singular** / plural — the screen used to render the EMPTY line unconditionally |
| `RELATIONSHIP_CHIPS` + `chipSelected` / `chipValue` | the first chip clears the field; a hand-typed relationship lights up **no** chip |
| `HOME_BANDS.sheetPanel` / `sheetPreview` | the sheet's geometry moved into `home-layout.ts` so the gate can hold it |

⚠️ **Why a Latin surname takes no 氏 — and it is not pedantry.** 氏 is a clan suffix, so `Chen氏`
means nothing; **and 氏 is CJK**, so appending it flips `nameOrientation` to `vertical` and stacks
`C h e n` one glyph per line — **the exact defect the 90° rotation exists to prevent** (SCRUM-146).
A bare `Chen` is Latin, so it rotates onto one line. Fault-tested: the first version appended 氏
unconditionally and `check:lib` caught it.

⚠️ **The two clauses of the board's hint are SEPARATE.** *"Surname + given name paint up to 3
characters. No given name → 姓 + 氏…"* — the limit is stated for the first clause only, so
`欧阳` + *(none)* paints `欧阳氏` and is **not** cut to three.

### Gates

`npm run check` **EXIT 0** · **581** lib checks (up from 515) · 17 copy checks · `tsc` 0 ·
`expo-doctor` **21/21**. Fault-tested: break `tabletName` → **3 red**; `altarCaption` → **3 red**;
`sheetPanel.h` 444→440 → **2 red**.

### ⚠️ §25 — the geometry gate, and the class §18 could not see (SCRUM-163)

**`check:lib` 559 → 581.** §18 asserts every band **fits the canvas** — ⚠️ **and a band dragged into
the wrong place still fits.** So §25 asserts **PAIRS**: `a` is above `b`, or two regions do not
overlap. New pure helpers: `bandAbove` · `bandsOverlap` · `HOME_REGION_TOPS` · `regionsStackDown`.
⚠️ **`ALTAR_DISPLAY_SLOTS = 4` was listed here and has since been DELETED** — it was a constant **no
screen imported**, guarded by three §25 checks, transcribed from a board's NAME (`EN · 1c Home / full
(4 tablets)`) rather than requested (owner, 2026-11-09: *"i believe its already correct at 3"*). The
altar stage draws **three** (`carouselStage`) and pages by **one** (`pageStep`); the clan cap is **10**.
Those three checks now read the functions the screen calls.

⚠️ **`bandsOverlap` is deliberately NOT applied inside the altar** — `halo` (160→580) and
`offerings` (434→604) overlap because the offerings are painted IN FRONT of the halo. A gate
demanding no overlap there would fight the design.

**Fault-test:** `HOME_BANDS.cta` moved from `y 676` into the header band (`y 54`) → **7 red**, each
naming the pair (`…altar@152 → cta@54 → footer@764`; `settings ends 98, cta starts 54`). Restored
from backup, `sha256sum -c` → **OK**, back to 581 green.

⚠️ **The control that proves the gap was real**: `⚠️ guard: …and the FIT check does NOT — which is
why §18 could not catch it` stays **green** under the corruption. §18 was blind; there is now an
assertion that says so.

### ✅ Verified on `HN…5386` (Expo Go over `adb reverse`, port 8082)

EDIT sheet over the shrine · ADD sheet with the board's `姓` placeholder · a chip selecting gold ·
the **live preview** updating to `Tan` · the **keyboard lift** · **archive → empty altar + ＋ → add**
→ the caption back on the filled line · **shrine → League → Return → shrine with exactly ONE
`shrine-canvas`** (no double-push).

⚠️ The test clan `Ba` now holds **`Tan`** — `Chen` was archived to exercise the empty-altar path.

## Next, in order

1. **`SCRUM-151`** — the last gap is **Collection**: the cards need a per-item aggregate
   (`burned ×N`) that **no RPC returns**, so the row stays **disabled** rather than showing an
   invented count. It needs a migration. Everything else on the ticket has landed.
2. **`SCRUM-150`** the store → **149** item burn → **155** seed → **157** demo run. ⚠️ **`157` is the
   sprint's acceptance gate.** ⚠️ And the store is now the most **visible** gap: the nav bar shows
   four options with **Store dimmed**, and `SCRUM-143` is blocked on it.
3. **`SCRUM-147`** onboarding.

✅ **Answered 2026-11-01:** `SCRUM-209` (Book entry → **Option 4**, the clan-pill path) and
`SCRUM-208` (the board's 1.44:1 active tab → **the current implementation is accepted**). Both closed;
⚠️ `208` leaves the **board** owed — see this session's section below.

⚠️ `SCRUM-12` is still blocked on the **`SCRUM-159`** decision. ⚠️ `SCRUM-164` and `SCRUM-163` are
**Done**.

---

# 📍 SESSION — 2026-11-01 (S72, continued)

## ⚠️ The app had NO language switcher — and now it does

Measured: **`setLocale` was called from no screen and no component**, and neither was `detectLocale`.
Every string was translated and `check:lib` §15/§16 held both tables — **and a reviewer could not
reach 中文.** That is the kind of defect no gate was looking for: the *translation* was complete, the
*switch* did not exist.

✅ **On glass:** shrine → gear → Settings · tap 中文 → **every string switched** · force-stop and
relaunch → **still Chinese** (`神龛` · `联赛` · `商店`, `功德点`, `连续 1 天`) · tap EN → back.

### ⚠️⚠️ THE TRAP: `setLocale` CHANGES NO PIXELS

`t()` reads `i18n.locale` at **call** time, so changing it re-renders **nothing** — React cannot see
the dependency. ⚠️ **And the obvious fix does not work either**, which is worth remembering:

· screens do not **consume** the context (they call `t()`), so a context change never reaches them;
· a provider re-rendering with the **same** `children` element makes React **bail out**;
· react-navigation **memoises its descriptors**, so re-rendering the navigator returns the **same
  element** for the screen.

✅ So `LocaleProvider` remounts the subtree via **`key={locale}`** — load-bearing, not cosmetic.
⚠️ **The cost, stated rather than hidden:** a language change restarts navigation at the shrine.

### Rules (pure, `src/lib/locale.ts`)

| rule | decides |
|---|---|
| `normaliseLocale` | a stored value is **untrusted**: `ZH`→`zh` · `zh-Hans-SG`→`zh` · `fr`→default |
| `resolveInitialLocale` | **stored > device > default** — ⚠️ even when the stored choice disagrees with the device |
| `LOCALE_LABELS` | **endonyms** (`EN` / `中文`), never `t()` keys — a switcher written in a language you cannot read is useless |

### ✅ Delete-all is wired — and the sign-out is the subtle part

`delete_my_data()` existed since PR-2 with **no caller**. It now runs behind the SCRUM-123
`ConfirmCard`, then clears the tutorial record → **signs out and mints a fresh identity** → lands on
the shrine.

⚠️ The RPC's own payload says *"the auth.users row is not removed by SQL — that needs the Admin
API"*, and `ensureAnonymousSession()` only signs in when there is **no session at all** — so without
the sign-out the device would keep a **profile-less** identity and the next write would fail.

⚠️ **The destructive delete was NOT run** — it would erase the owner's test clan. The confirm path
(card · consequences · cancel) is verified.

### ⚠️ What is NOT done, and is visible rather than hidden

**History and Collection have no server read** — the RPC surface has none, and `public.tributes` is
unread. ⚠️ Adding it is a **migration**, so it is not in this pass. Both rows render **disabled**
(the `tab-bar.tsx` pattern), as do the Settings rows with nothing behind them (notifications ·
analytics · export · policies · sign out). ⚠️ `Original photos` is a **statement** — its sub IS the
retention policy, and it has no chevron because it has no destination.

⚠️ **`SCRUM-151` stays In Progress, not Done.**

### Gates

`check:lib` **581 → 603** (§26) · `npm run check` **EXIT 0** · `tsc` 0 · 17 copy checks.
**Fault-tested:** `normaliseLocale` losing its tag fallback → **1 red**; `resolveInitialLocale`
letting the device beat the stored choice → **2 red**; restored byte-identical (`sha256sum -c` OK).

---

## 📍 SESSION — 2026-11-01 (S72, continued again) — the migration

### ⚠️ HISTORY COULD NOT BE BUILT FROM THE CLIENT

`EN · 8c History` draws the user's own burns, and **nothing in the RPC surface returned them**.
`home_summary` returns two aggregates; `clan_book` returns the **clan's** entries. ⚠️ `public.burns`
and `public.tributes` have RLS enabled with **no policy**, so a plain client select answers `[]`
with **no error** — and the screen would have read *"Nothing here yet"* over a hundred rows.

✅ **Migration `20261101101000_my_offerings.sql` — APPLIED to the hosted project** (`db push`), and
applied locally by `supabase db reset` (⚠️ **`supabase start` restores a BACKUP and does NOT apply a
new migration file — `db reset` is what re-applies from disk**).

| function | returns |
|---|---|
| `my_offerings(p_limit)` | the caller's own burns, newest first |
| `my_offerings_week()` | burns + award over the **trailing 7 days** + the stored streak |

⚠️ Both **`SECURITY DEFINER`**, scoped to `auth.uid()` **in the WHERE clause** — not by a policy the
caller could widen. That is the board's own footnote: *"Only your offerings — nothing about others."*

⚠️ Both return the burn's **STORED** band and award, never a re-derivation — recomputing the award
would silently rewrite history the moment a multiplier changes.

⚠️ `my_offerings_week` is a **second function**, not a fold of the first: the client holds a PAGE, so
a heavy week would report a total **smaller than the list beneath it**.

⚠️ **"Week" is a trailing 7 days** because the league week (Mon–Sun) and the streak period (local
day) already disagree; picking either would invent a third meaning.

### ⚠️⚠️ THE BUG `check:clanapi` CAUGHT — and `tsc` could not

A `returns table (…)` function comes back from PostgREST as an **ARRAY OF ROWS, even for one row**.
`myOfferingsWeek` read it as an **object**, so every field was `undefined` and the `?? 0` rendered
**"0 burned · 0 tribute"** over a real week. ⚠️ **There are no generated DB types, so `tsc` is blind
to it.** The contract test now asserts the LIST shape explicitly.

### ✅ Verified on glass

**Profile:** the clan · `Clan Head` · 600 tribute · 1-day streak · three rows.
**History:** `THIS WEEK 0 burned · +0 tribute · 🔥 1 day` · **ALL OFFERINGS with a real burn row**
(*"Photo offering · 24 Oct · 2:00 PM · Devout ×1.5 · +600"*) · the board's footnote.

⚠️ **`"🔥 1 days"` was caught ON GLASS** — the board draws only the 12-day case, so the singular is
ours (`streakDayKey`, asserted).

### Gates

`check:lib` **603 → 619** · `check:clanapi` **111 → 122** · `check:sql` **27/27** ·
`supabase/tests/my_offerings.sql` **O1–O6 all green** · `npm run check` **EXIT 0** · `tsc` 0.

### ⚠️ Still open on SCRUM-151

**Collection** needs a per-item aggregate (`burned ×N`) that no RPC returns — the row stays disabled
rather than showing an invented count. ⚠️ And the destructive **delete has still never been run**
(it would erase the owner's test clan).

---

## 📍 SESSION — 2026-11-01 (S72, continued once more) — three nav/ritual corrections

Three things the owner hit on glass, all now fixed and gated.

### ⚠️⚠️ 1. Tapping the tab you are ALREADY ON re-rendered the page

`TabBar`'s press handler was `router.push(tab.route)` **unconditionally**, so tapping **Shrine while
on the shrine** pushed a **second `/`** onto the stack. The screen re-mounted (a visible re-render)
and the stack grew **one duplicate per tap** — silently, because the top of the stack looks identical.

⚠️ **The `disabled` prop covered the other half** (`route === null` → Store), which is why the bug
looked like "Shrine is special" rather than "the handler never checks state":

```tsx
if (isActive || tab.route === null) return;   // ⚠️ isActive is the new half
router.push(tab.route);
```

⚠️ **How it was proved** — not by eye, because a re-render looks the same. **Back-stack accounting:**
tap Shrine 3×, then press BACK. The app exits to the launcher. ⚠️ **Pre-fix the three duplicates
would have absorbed those pops and left us on the shrine** — so "we left the app" is the evidence
that nothing was pushed. The control that makes it meaningful: a **real** push (League) *does*
survive a BACK and returns to the shrine.

⚠️ **`active` is a hardcoded `"shrine"` prop today** (`<TabBar active="shrine" …>`), so this guard is
only *exercised* on the shrine until the other tabs share the bar. The guard is correct either way.

### ⚠️ 2. The ritual's way out — and when it must NOT be there

**The owner's ruling:**
> *"Transform and burn should not have a back button. When entering the ritual after the picture starts
> on the pipeline — after the user lassos or trims the picture and sends it into the pipeline — do not
> have a back function unless it fails the pipeline."*

⚠️ **This overrules the boards**, which draw a back on `EN · 3 Transform` / `3b` / `3d` **and**
`EN · 4 Burn`. The reason it matters: **`working` and `parked` both hold an offering that has already
been PAID FOR**, so a back there abandons a paid operation with no trace. The two states where nothing
more happens without the user — **`spent`** (a lost capture) and **`offline`** (never left the phone) —
are the only ones that get a way out.

Implemented as a **pure predicate**, not a JSX condition, for the project's standing reason — *"a
structure nothing can read is a structure no gate can hold"*:

```ts
export function pipelineFailed(phase: PreparingPhase | 'done'): boolean {
  return phase === 'spent' || phase === 'offline';
}
```

⚠️ `'done'` answers `false` deliberately: that phase routes away immediately and renders nothing, so a
back would flash on a screen the user is leaving.

### ⚠️ 3. And a rule about ABSENCE needs a source scan

⚠️ **A gate cannot see a component that is not rendered** — the only thing that can hold *"Burn has no
back button"* is reading the file. §26 now does exactly that:

| assertion | why |
|---|---|
| `burn.tsx` contains **no** `<ScreenHud` | the owner's ruling; ⚠️ the board draws one |
| `preparing.tsx` has `<ScreenHud` **and** `pipelineFailed(` | an *unconditional* HUD would trap a paid offering |
| `settings.tsx` **does** contain `<ScreenHud` | ⚠️ **positive control** — proves the scan can find one |

### ✅ Verified on `HN…5386` (Expo Go over `adb reverse`, port 8081)

* **Tab fix** — 3 Shrine taps → BACK → launcher (nothing pushed); League → BACK → shrine (a real push
  still pops). Profile and League both navigate.
* **The failed pipeline draws the back.** Deep-linking `/preparing` with **no params** lands in
  `offline` — *"The offering could not reach the shrine." / "Nothing has been used — your offering is
  safe." / "Check again"* (`prepare_offline: bad_params`), and the **paper back disc** is there.
  ⚠️ The **LIGHT** tone, matching `EN · 3d`'s `btn · back (ink)` — a paper disc reads on
  `surface.camera`; the dark tone would not.
* **⚠️ Fault-tested the negative.** Forcing `pipelineFailed` to `return false` → **0 back nodes while
  the failure copy stayed on screen** (so the absence was about the button, not a navigation change).
  Restored → 1 node. ⚠️ **This is the check that proves the button is genuinely conditional** — a
  gate that only ever sees "present" cannot tell a condition from a constant.

### ⚠️ 1b. …and the fix had to be GLOBAL, not a shrine special-case

The first cut guarded on the `isActive` **prop** — but `active` was a **literal supplied by the
caller** (`<TabBar active="shrine" scale={s} />`). That is an answer the *caller* gives, and it was
correct for exactly the one screen that rendered the bar. ⚠️ **The moment the bar appears anywhere
else the answer is wrong and the rule silently stops holding** — which is how a "global" rule stays
shrine-specific.

The owner's follow-up: *"it should be global behaviour … this is common sense how the nav bar should
work for all pages."* So:

* ⚠️ **The bar derives `active` from `usePathname()` and takes NO `active` prop** — there is no
  longer a caller that *can* get it wrong. §27 scans the source to hold both halves.
* ⚠️ **The destinations moved to `lib/nav.ts` as DATA** (`NAV_TABS`), so §27 walks the **real routes**
  and a **cross-product** of paths rather than a fixture that could drift from the component.
  `Store`'s `route: null` is in that data, so "a tab with no screen is a no-op anywhere" is asserted
  too.
* ⚠️ **The rule is one expression over a path** — `tabPressIsNoop(route, currentPath)` — so *League on
  League* is covered by the same line as *Shrine on Shrine*, with no per-tab branch to forget.
* `activeTabKey` returns **`null`** for a path that is not a tab (Settings, History), rather than
  defaulting to the shrine.

### ✅ The bar now renders on ALL its own destinations (owner's ruling, 2026-11-01)

> *"Nav bar should be accessible for the 4 options it displays."*

⚠️ **That was the real defect.** The bar rendered on the **shrine only**, so tapping League landed you
on a screen with a back arrow and **no bar** — the bar's own League and Profile buttons were
**one-way pushes**, and *"tap League while on League"* was not even reachable. The bar advertised four
destinations and three of them were dead ends.

**`TabBarBand`** is the band as a component — height, the `paperDeep` bleed to the physical bottom,
and the bar. Two placements, one implementation:

| | shrine | League / Profile |
|---|---|---|
| placement | absolute (`bandRect(HOME_BANDS.tabbar, s)`) | flex child, below a `flex: 1` ScrollView |
| band | `TabBarBand` with a `style` | `TabBarBand` |
| height | **computed inside `TabBarBand`** | **the same** |

⚠️ The shrine used to recompute that height from the same two helpers — the duplication is exactly
how two placements drift. It passes `testID="home-tabbar-band"` so its id is unchanged.

⚠️ **The boards draw a back button and no bar on `EN · 6 League` / `8 Profile`** — so this is a
deliberate, owner-directed board deviation. Settings/History/Collection/clan/ritual screens are
*reached through* a destination and keep `ScreenHud`, which is what the boards draw for them.

⚠️ **Store is still disabled** — it has no screen (`SCRUM-150`), so the 4th option is visibly
unavailable rather than a dead link. It becomes reachable the day that screen lands, with no change
here.

### ✅ Verified on `HN…5386`

* League dumps **`home-tabbar` + `tabbar-band` + `league-*`**; Profile the same.
* **The active tab is derived, not passed:** `home-tab-league selected="true"` on `/league`,
  `home-tab-profile selected="true"` on `/profile`, `home-tab-shrine selected="true"` on `/`.
* **The band is `[0,1410][720,1600]` on every screen** — it does not move or resize when you navigate.
* ⚠️ **The decisive test:** on the League page, **3 taps of the League tab, then ONE BACK → the
  shrine.** Pre-fix those three duplicates would have absorbed the pop and left us on League.

### Gates

§22 now walks `NAV_TABS` and asserts, per tab, that **the screen exists** *and* **renders the bar** —
so a fifth tab is covered the day it is added, and a destination you can reach but not leave fails
the suite. `NavTab` gained `screen`, so the route→file mapping is data rather than a table in the
check. Fault-tested by deleting `<TabBarBand` from `league.tsx` → red.

`check:lib` **619 → 640 → 651 → 657** (38 new, incl. 6 positive controls) · `npm run check`
**EXIT 0** · `tsc` 0.


---

## 📍 SESSION — 2026-11-01 (S72) — the two open decisions, answered

Both PM decisions from the previous session's list are now closed. ⚠️ **Neither needed new product
code — and that is the point of both.**

### ✅ `SCRUM-209` — the Book entry: **Option 4, "leave it on the clan pill path"**

⚠️ **No Home board draws a Book entry.** Every Home board was searched for `book` / `簿` / `ledger` /
`tribute` / `entry`; the only hits are `panel · tribute`. The four options were: replace a tab · a
fifth tab · make the tribute panel the entry · **leave it on the clan-pill path**. The owner took the
fourth and declined to change a signed-off board.

⚠️ **`SCRUM-164`'s acceptance was AMENDED, not met.** It said *"tapping Book reaches `/clan/book`"*.
That is now **struck** — the ticket's description was edited so a `Done` ticket does not claim a
control that does not exist, and its scripted pass is **shrine → League → shrine**, not
`shrine → Book → …`.

⚠️ **The accepted cost, stated so it is not rediscovered as a bug: the Book stays three taps deep**
(`clan pill → /clan/manage → Book`).

**Verified against the code, not assumed:**

| claim | evidence |
|---|---|
| the shrine has no Book entry | `index.tsx` contains **no** `'/clan/book'` — it never did |
| the Book is still reachable | `clan/manage.tsx:391` is the **only** push to `/clan/book` |
| nothing to remove | the shrine's routes are `'/capture'`, `'/clan'`, `'/settings'` |

⚠️ **And a gate, because the decision is about an ABSENCE** — which is exactly what a future session
would helpfully fill in. §22 now asserts the shrine carries no Book affordance, **with a positive
control** so the scan is proven able to find a route link where one really exists. Same class as §26's
*"Burn has no back button"*. Fault-tested: appending `const BOOK = '/clan/book'` to `index.tsx` → red.

### ✅ `SCRUM-208` — the board's 1.44:1 active tab: **the current implementation is accepted**

The build renders `onColorCream` `#FFF8E8` on the `#C23B22` pill — **4.90 : 1**, comfortably AA.
⚠️ **§22 already pins BOTH ratios**, so the decision is enforced in both directions: copying the
board's `#9A2B18` fails the suite, and so does "fixing" the build to match it.

⚠️ **Still owed, and it is the BOARD's, not the code's:** `nav · tab <name> icon` / `… label` for the
**active** tab are still `#9A2B18` on `#C23B22` on all four Home boards. ⚠️ **The same token will
recur on every other active-state surface** — the League screen and the Store are next — until the
board is corrected. That is the residue this ticket leaves behind, and it is recorded in
`follow-up-items.md` rather than closed silently.

⚠️ **How it was caught, and why it mattered:** only by **porting it and looking at the phone**. No
gate compares a Penpot board to a token set — so the *board* has nothing holding it, which is the gap
this ticket named.

### Board status after this session

| ticket | was | now |
|---|---|---|
| `SCRUM-164` | 🔄 In Progress (Book half blocked) | ✅ **Done** — acceptance amended |
| `SCRUM-208` | ⏳ To Do (PM decision) | ✅ **Done** — implementation accepted, board owed |
| `SCRUM-209` | ⏳ To Do (PM decision) | ✅ **Done** — Option 4 |

### Gates

`check:lib` **657 → 660** (3 new, incl. a positive control) · `npm run check` **EXIT 0** · `tsc` 0.
⚠️ **US$0.00** — no AI call, no EAS build.


---

# 📍 SESSION — 2026-11-01 (S72, final) — THE STANDARD ITEMS' ART, AND THE ITEM BURN

⚠️ **Read this section before touching `components/offering-art.tsx`, `assets/offerings/`, or the
burn path.** Three things changed shape in ways that are not obvious from the diff.

## ⚠️⚠️ 1 · THE STANDARD-ITEM ART IS NOW A RASTER, NOT 82 SVG SHAPES

**Owner's finding:** *"the standard items' Art Style is not consistent with the art generated thru
the pipeline."* **Confirmed** — the five items were hand-ported Penpot vectors (flat fills, hard
outlines) while a Path C capture is a **very coarse low-poly 3D cartoon**. Two visual languages on
one screen.

**What was done:**

1. **Regenerated in the pipeline's OWN style** — `fal-ai/nano-banana-2`, the endpoint
   `_shared/pathc.ts:366` calls, from `STYLE_TEMPLATE_V3` **verbatim** (`_shared/pathtemplate.ts`).
   Two variants each, **all ten kept** in `design-system/standard-item-art/`.
2. **The owner picked:** `gold-bar-v1` · `house-v2` · `joss-paper-stack-v1` · `smartphone-v1` ·
   `wealth-bundle-v1`.
3. **Cut out with `fal-ai/birefnet/v2`** — the pipeline's **own stage ④** — because a generated image
   sits on the warm rice-paper background the template *asks for* and the app draws **over the camera**.
4. **Cropped to the alpha bbox + 2%**, so the subject FILLS its box rather than floating in
   1024×1024 padding. ⚠️ **This is why the aspects now differ** — 0.50 (phone) against 1.44 (bundle).
5. **Bundled as `<Image>`** at `assets/offerings/<code>.png` — **option 2**, the owner's call.

⚠️⚠️ **THE TRADE-OFF IS NOW PERMANENT AND ACCEPTED:** the art **cannot be recoloured** and **does not
scale losslessly**, and it costs **~2.4 MB of bundled assets**. ⚠️ **If the style changes again these
are REGENERATED, not edited.** Option 1 (re-trace as `react-native-svg`, which is what every OTHER
illustration here does — `fire-art.tsx`, `altar-halo.tsx`) was declined.

⚠️ **Static `require`s, one per code.** Metro resolves those at BUILD time; a computed path
(`require(\`…/${code}.png\`)`) bundles **nothing** and fails only on a device.

## ⚠️ 2 · THE ITEM BURN EXISTS NOW — and it is TWO route readers, not one

**`submitBurnItem(itemCode, accuracy, throwNo, clanId)`** is the half the client never had.
`submit_burn` has accepted `item_code` since it was written and `award-service` forwards the payload
untouched, but the only caller sent a `capture_id` — so an item burn was reachable by **no screen**.

**The chain, all verified on glass except the last step:** buy → own → pick → burn.

| piece | where |
|---|---|
| inventory read + purchase | `lib/offerings-api.ts` — ⚠️ **`inventory` is the ONE economy table with a client SELECT policy** (`inventory_select_own`), so this needed **no migration** |
| the picker | `src/app/offerings.tsx` + `lib/picker.ts` — ⚠️ **an unowned item is DRAWN and drawn as unavailable**, because the board does exactly that (`card · Wealth Bundle (bg)` is `fill=none` with an outline) |
| the item submit | `lib/ritual.ts` — the shared POST is `postBurn()` so the two paths cannot drift |
| item mode on the burn screen | `src/app/burn.tsx` — draws the **same `OfferingArt`** the Store and picker draw |
| the buy flow | `src/app/store.tsx` — a `ConfirmCard`, **one idempotency key per CONFIRM** |

⚠️⚠️ **TWO PARALLEL ROUTE READERS — `readItemBurnParams` / `readItemRewardParams` sit BESIDE
`readBurnParams` / `readRewardParams`, never widened.** `burns` XOR-enforces which id a burn carries
and the server refuses a payload with **both or neither**; a single reader accepting either could
express a state the server rejects, **and would make `captureId` optional on the photo path** — the
defect `toRewardParams`' doc records.

⚠️ **§30's FIRST VERSION LIED.** It asserted a payload carrying **both** ids would be refused by the
photo reader. It is not — `readBurnParams` has never heard of `itemCode`. That is a **fact about the
reader, not a bug in it**, so §30 now asserts the cross-checks that are *true*.

## ⚠️ 3 · THREE TRAPS, ALL REAL, ALL RECORDED IN THE GATES

1. **A COMMENT THAT QUOTES A LOCATOR BECOMES A SECOND OCCURRENCE OF IT.** `check:sprite` finds the
offering `<Image>` by its literal source attribute; an item-mode comment *quoted* that attribute, so
`indexOf` found the **comment** first and the `resizeMode` assertion failed **with the element sitting
right there**. ⚠️ Do not quote a locator in a comment.
2. **`ItemRewardParams` had to be a TYPE ALIAS, not an `interface`** — TypeScript gives implicit index
signatures to aliases but not interfaces, and expo-router types `params` as an index-signature record.
⚠️ **That rule was ALREADY documented in `route-params.ts` and was broken anyway.**
3. **`check:copy` caught a `t()` call split across lines** — the extractor's blind spot, exactly what
that check exists for.

## ⚠️ 4 · THE STORE'S POINTS CHIP READ THE WRONG NUMBER — ✅ FIXED 2026-11-01 (S73)

* the chip reads `home_summary()` → **`sum(tributes.points)`**
* `purchase_item` checks **`public.balances`** → **`sum(ledger_events.amount)`**

⚠️ **They are different sources.** With 5000 in the ledger the chip showed **"Store Points 0"** and the
purchase went through anyway — a player sees "0 points" beside a working Buy button. ⚠️ **There is no
client read for the ledger balance** (`ledger_events` is RLS-on with no policy, like `burns`), so the
fix needs a `SECURITY DEFINER` read, i.e. **a migration**. ⚠️ **This is the top of the next session.**

> ✅ **RESOLVED 2026-11-01 (S73) — see the S73 section at the foot of this file.** `home_summary()` now
> reads the **`balances` view** — *the same read `purchase_item` makes* — so the number shown and the
> number enforced cannot drift. Migration `20261101150000_home_summary_tribute_wallet.sql`, applied to
> the local stack **and** hosted, with `supabase/tests/tribute_wallet.sql` fault-tested.
> ⚠️ **AND THE "no policy" REASON ABOVE IS WRONG — corrected by measurement:** `pg_policies` carries
> **`ledger_select_own`** for `authenticated`, and `has_table_privilege('authenticated',
> 'public.ledger_events','SELECT')` is **true**. A client *could* read its own ledger rows. The RPC is
> still the right fix — it returns ONE **aggregate** row and is the same source the spend uses — but not
> for the reason written here. ⚠️ `burns` carries `burns_select_own` too, so the same sentence in
> `history.tsx` and `my_offerings.sql` is likewise stale.

## ⚠️ 5 · PRODUCTION DATA WAS WRITTEN, ON THE OWNER'S SAY-SO

The test account **`a27627ad-d703-4606-87e1-7283a1e57ccc`** — identified from `auth.users` as the only
identity signed in that day, ⚠️ **not guessed** — was credited with **+5000 tribute** via an
`adjustment` `ledger_events` row (`seq 1`, reason *"SCRUM-149 and SCRUM-150 test credit…"*). ⚠️ **The
ledger is APPEND-ONLY — a correction is a compensating row with a `reason`, never an `UPDATE`**, and
the `ledger_adjustment_needs_reason` CHECK enforces it. The account then bought a Joss Paper Stack
(−400 tribute, +80 store accrual) and now holds **4200 tribute · 80 store points · 1 × joss_paper_stack**.

## ⚠️ NEXT SESSION — IN ORDER

1. **LOOK AT THE NEW ART ON GLASS.** ⚠️ **This was NOT done.** The gate proves the sizes match the
   files; it **cannot** prove they *look right* at 110×80 (Store/Collection/picker) and in the 72 px
   burn box. ⚠️ **Expected problem: `smartphone` may read too small** — at 0.50 aspect it is tall and
   thin, so in a wide box it contains to about half the height. `adb reverse` + Metro, then Store →
   Collection → picker → burn, screenshotting each.
2. ✅ **DONE 2026-11-01 (S73)** — the points chip defect (§4 above). Migration
   `20261101150000_home_summary_tribute_wallet.sql`, applied and read back on the local stack **and**
   hosted; `supabase/tests/tribute_wallet.sql` fault-tested (old body → **RED**).
3. **`7d` item detail and `7e`'s own buy sheet** — the buy is a `ConfirmCard` on the storefront, not
   the board's shape. ⚠️ **The cash rail remains native**: Google Play Billing, an EAS build, Play
   Console, with no read for a cash balance anywhere.

## Gates

`check:lib` **697 → 708 → 723** · `check:clanapi` **122 → 134** · `npm run check` **EXIT 0** · `tsc` 0 ·
`expo-doctor` 21/21 · **US$0.41 spent this session** (US$0.40 of images + US$0.01 of cutouts), all
**estimates at published rates**, flagged as such in `project-costs.md`. fal.ai ≈ **US$6.39 / S$8.18**
of the approved US$10–20.

# 📍 SESSION — 2026-11-01 (S73) — THE TRIBUTE WALLET, AND A RED GATE FOUND IN THE SUITE

⚠️ **Two defects closed, both by measurement, both with a gate. US$0.00** — no fal.ai call, no device
run, no EAS build.

## ⚠️⚠️ 1 · `home_summary()` READ THE RECORD WHERE THE SPEND READS THE WALLET

**SCRUM-150 AC 1** is *"Balance shown; a purchase **drops it** by the documented price."* It did not.

| who | source | what it is |
|---|---|---|
| the Store chip | `home_summary()` → **`sum(tributes.points)`** | the **Book of Tributes** record of offerings MADE (doc 15 §7.1) — **lifetime earned, never falls** |
| `purchase_item` | **`public.balances`** → `sum(ledger_events.amount)` | the ledger — the view's own comment: *"the ONLY thing a balance is"* |

⚠️ **TWO SOURCES FOR ONE FACT.** Measured on glass 2026-11-01: with **5000** tribute in the ledger the
chip read **"Store Points 0"** — that account's credit was an `adjustment` row, which writes **no**
`tributes` row — and the purchase **went through anyway**.

✅ **THE FIX: one source.** `home_summary()` now reads `balances`, `where user_id = v_uid and
currency = 'tribute'` — **character for character the read `purchase_item` makes before it refuses a
purchase** (`20261004094000:86`). The number shown and the number enforced cannot drift.

⚠️ **WHY THE WALLET IS RIGHT FOR EVERY SURFACE, not just the chip.** Doc 10 defines `tribute` as a
**WALLET** — *"in: burn awards … out: store redemption"* — and the ZH label is **identical** on both
surfaces (shrine panel and store chip are both **功德点**). So the **shrine panel and the Profile row
track the wallet too**; they were reading a record. ⚠️ **Product-visible: the shrine's number now FALLS
when tribute is spent.** That is what a balance does — recorded here so a future session does not read
it as a regression.

## ⚠️ 2 · `stale_job_grace()` WAS EXECUTABLE BY `anon` — AND `pr3_verification.sql` WAS RED ON THE TREE

⚠️ **Found by RUNNING the suite, not by reading it.** `pr3_verification.sql`'s trap-#1 assertion —
*"NOTHING in public is executable by anon"* — **failed on the tree as this session opened**, and
**still failed with the old `home_summary` restored**, so it was not mine.

`20261024160000_stale_job_sweep.sql` revoked its **sweep** from `public`/`anon`/`authenticated`
(that file's lines 134-136) and **omitted the same three lines for the helper beside it**. So
`stale_job_grace()` kept the default `EXECUTE TO PUBLIC`, and ⚠️ **PostgREST exposes every executable
function in `public` as an RPC endpoint** — `POST /rest/v1/rpc/stale_job_grace` answered with no JWT.

⚠️ **MEASURED 2026-11-01, local stack AND hosted, identical:** `stale_job_grace` anon=**t** ·
`reconcile_stale_cartoonize_jobs` anon=**f**. Fixed by
`20261101160000_stale_job_grace_revoke.sql`, re-measured **anon=f** on both.

⚠️ **The blast radius was small and that is not the point.** The body is `select interval '15 minutes'`
— immutable, no table access, nothing to leak. The defect is the **posture**: a rule with one silent
exception is a rule the next function is written against by accident. ✅ Its only caller is the sweep,
which is `SECURITY DEFINER` and keeps execute as its owner.

## ⚠️ 3 · TWO MEASURED CORRECTIONS TO THE S72 NOTES

1. ⚠️ **"`ledger_events` is RLS-on with no policy, like `burns`" is FALSE — measured.** Both tables
   carry a SELECT policy (`ledger_select_own` · `burns_select_own`) **and** `authenticated` holds the
   grant (`has_table_privilege(...) = true`). A client *can* read its own rows. The RPC is still the
   right fix — an **aggregate**, and the same source the spend uses — but not for that reason.
   ⚠️ The same stale sentence sits in `history.tsx` and `my_offerings.sql`; **not** corrected there yet.
2. ⚠️ **A second, silent defect on the same read path:** `offerings-api.ts` asked for
   `row.balance_after`, but `purchase_item` returns the key **`balance`** — so `balanceAfter` was
   **always 0**. Nothing rendered it, which is why it survived. Fixed.

## ✅ 4 · ON GLASS, 2026-11-01 — THE ART RENDERS, AND THE WALLET IS PROVEN LIVE

⚠️ **Expo Go + Metro over `adb reverse`**, on the **hosted** project with the **real** account
(`a27627ad-…`, clan "gwee"). ⚠️ US$0.00 — `demo=1` was **not** needed: no generation was run.

**① The new standard-item art IS on glass and reads correctly.** The Store draws the **featured Wealth
Bundle** (220×106) and the four cards — Joss Paper Stack · Gold Bar · Smartphone · House — all in the
**pipeline's own low-poly style**, which is the whole point of the S72 regeneration: the storefront and a
Path C capture now speak ONE visual language. ⚠️ **The predicted `smartphone` problem did NOT appear** —
at 0.50 aspect it is the narrowest card art, but it reads unambiguously as a phone; no re-crop needed.

⚠️⚠️ **CORRECTION — MY FIRST SCREENSHOT WAS NOT THE NEW ART.** The 19:11 capture showed **flat vector
shapes with hard outlines**: that is the **OLD 82-SVG build**, because the resumed app was running a
**stale BUNDLE** as well as stale state (§③). ⚠️ **The authoritative capture is the COLD-LAUNCH one** —
shaded low-poly paper stacks with red bands, a gold ingot, a blue phone with a camera bump, a
tiled-roof house. ⚠️ **A resumed Expo Go app can be showing the previous session's CODE, not merely its
data** — which is why the first shot looked plausible and was wrong. It is the same trap as §③, one layer
deeper.

**⑤ ⚠️⚠️ IN EXPO GO, BUNDLED IMAGES COME FROM METRO — SO STOPPING THE DEV SERVER BLANKS THEM.** The
owner reported *"the images for the store items are not rendered"* while looking at the device. ⚠️ **Not
an app defect.** The Expo docs are explicit: *"Locally stored assets are served over HTTP in development.
They are **automatically bundled into your app binary at the build time for production apps** and served
from disk on a device."* ⚠️ So with Metro stopped, **every `require()`d PNG renders BLANK while the text,
cards and prices still render** — which reads exactly like *"the art is broken"*.
⚠️ **Reproduced and fixed by A/B:** Metro down → **all five art wells empty**; Metro up → **all five
render**. ⚠️ **A production/EAS build embeds them, so this cannot ship** — but ⚠️ **leave Metro running
for any on-glass review of bundled art**, and do not diagnose a blank image as a code defect before
checking the dev server.

**② The chip is the WALLET, proven on glass.** The same account has a **tributes RECORD of 0** and a
**wallet of 4600**:

| surface | reads | which is |
|---|---|---|
| the Store chip | **"Store Points 4600"** | the **wallet** ✅ |
| the shrine panel | **"TRIBUTE POINTS 4,600"** | the **wallet** ✅ |

⚠️ **Under the old body BOTH would have read `0`** — this account's credit is an `adjustment` row, which
writes no `tributes` row. **This is SCRUM-150 AC 1 confirmed on the device, not just in a test.**

**③ ⚠️⚠️ A DEVICE-VERIFICATION TRAP WORTH KEEPING.** The **FIRST** launch showed the shrine at **`0`**.
Nothing was wrong: **Expo Go had RESUMED the previous session's running app**, still holding the value it
fetched *before* the migration. A focus re-read and a **cold launch** (force-stop → relaunch) both show
**4,600**. ⚠️ **So a single screenshot of a RESUMED app can show a stale number** — force-stop and
relaunch before believing one. ⚠️ And the app's own pattern is *re-read on focus*, which is what
corrected it.
⚠️⚠️ **AND IT WAS STALE IN TWO DIMENSIONS, NOT ONE.** The same resumed app rendered the **OLD 82-SVG
art** (§①) — so it was running the **previous session's BUNDLE** as well as holding its data. ⚠️ **A
resumed Expo Go app can be executing code from before your change**, which is far more dangerous than a
stale number: the screenshot looks entirely plausible and is of the WRONG BUILD. ⚠️ **Force-stop,
relaunch, and re-check that what you are looking at is the bundle you just edited.**

**④ Collection's empty state is CORRECT, not a defect.** It reads *"0 offerings burned · 0 items
collected · Nothing here yet"* — and that is **TRUE**: a burn is either an item or a photo (the XOR), and
this account has only ever **bought**, never **burned**. ⚠️ So the Collection did **not** exercise
`OfferingArt`; the **Store** is what proves the art.

⚠️ **Two Expo Go artefacts, not app bugs:** the grey gear bubble is **Expo Go's own dev FAB**, and
Expo Go's **LogBox intercepts taps** — the first tap on the tab bar opened a log overlay instead of
navigating (`zoom_ceiling: assumed max=8 (native said undefined)` is SCRUM-132's designed fallback,
correct in Expo Go). Dismiss it before navigating. ⚠️ Metro also **rewrites `tsconfig.json`** on boot —
reverted, not committed.

## ⚠️ 6 · THE OWNER'S FINDING — THE "PROFILE NAME" IS THE **CLAN** NAME, AND A DESIGNED LOGIN FLOW WAS NEVER BUILT

**Reported from the device:** *"in the tutorial flow, we are taking the clan name as my profile name as well. Check if this is just for the demo version, or did we neglect to include a sign in flow?"* → **`SCRUM-214`** (🎯 Decide, in sprint 3). ⚠️ **No code changed.**

⚠️ **IT IS NOT THE DEMO.** The tutorial (`SCRUM-85`) is a deliberate no-cost demo — `TUTORIAL_CONSEQUENCES`
is `createsClan:false · awardsPoints:false · callsServer:false` — and its own copy says *"The demo needs no
clan."* It never touches a clan. The clan name is the profile name for **every** user, always.

⚠️ **THE BUILD MATCHES THE BOARD — checked in Penpot, not inferred.** `EN · 8 Profile` draws the name slot
as **"The Song Family"**. And ⚠️ **the design has NO personal name anywhere**: `EN · 0d Sign-up` asks for
**FAMILY NAME · PHONE OR EMAIL · LANGUAGE**, and nothing else. So *"your profile name is the family name"*
is the **design's** answer, not a build omission. ⚠️ And the app has no name for a person at all —
`profiles.display_label` is auto-generated (`'devotee-' + first 6 hex of the uuid`) and shown **only** on
the league board.

⚠️⚠️ **BUT THE REAL FINDING: A FULL LOGIN + SIGN-UP FLOW IS DESIGNED, SIGNED OFF, AND UNBUILT.** The Penpot
file carries `EN · 0c Login` (*"Sign in to return to your shrine." · "Send code" · "Use a password
instead"*), `EN · 0d Sign-up` (*"Create your account" · FAMILY NAME · PHONE OR EMAIL · "Your number is only
used to sign you in — never for ads or messages."*) **plus their error states** (code sent · verifying ·
wrong code · no network · validation · account exists), in **both locales**. `SCRUM-28` (Login) and
`SCRUM-29` (Create account) are both **`Done` — as DESIGN tickets**.
⚠️ **NEITHER HAS A BUILD TICKET.** `SCRUM-147` (build onboarding) is `To Do` and its own acceptance ends at
the **clan fork** — *"splash → panels → permission → fork"* — with no account step; it also states the rule
outright: *"Anonymous-first (ADR-004). **No sign-in wall before the first burn — nothing in onboarding may
introduce one.**"*
⚠️ So the position is: the account is **deferred by design** (ADR-004, *"anonymous device identity first,
optional account later"*) and the *"later"* half is **unbuilt and untracked**. The visible marker is
Settings' **"Sign out"** row, which renders **disabled** with the sub-line *"Not built yet"* — there is no
sign-in to sign out of.
⚠️ **ADR-004 names the natural prompt itself:** *"Clan and invite flows are the first place this hurts — an
anonymous device cannot be shared across a family's phones, so doc 15's shared altar genuinely wants an
account."*

### ✅ THE DRAFT — SIX BOARDS ON PENPOT, APPROVED 2026-11-01 (S73)

⚠️ **The owner answered (B):** *"first build a email based account sign up, then expand it to google
services later."* Then, on seeing the draft: *"Yes its fine."* → **`SCRUM-215`** is the BUILD.
⚠️ **(A) is still open** (the profile name), and it blocks the sign-up board's `FAMILY NAME` field.

**Added — nothing signed off was touched, all at x −320:**
| board | y | phase |
|---|---|---|
| `EN · 0d6 Sign-up · email` | 9320 | 1 |
| `EN · 0d7 Sign-up · email / verify code` | 10200 | 1 |
| `EN · 0d8 Sign-up · email + Google (phase 2)` | 11080 | 2 |
| `ZH · 0d6 注册 · 邮箱` | 11960 | 1 |
| `ZH · 0d7 注册 · 邮箱 / 输入验证码` | 12840 | 1 |
| `ZH · 0d8 注册 · 邮箱 + Google（第二阶段）` | 13720 | 2 |
| `EN · 0e13 Clan fork · account required` | 14600 | **1 — the GATE** |
| `ZH · 0e13 宗族入口 · 需要账号` | 15480 | **1 — the GATE** |

⚠️⚠️ **ADR-004 WAS AMENDED, 2026-11-01 — THE ACCOUNT IS NOW REQUIRED FOR CLAN CREATE/JOIN.** Owner's words:
*"The user has to make an account to create or join a Clan, It will not be optional, The 'Account is
optional' rule is only for the MVP. Now that we are building out the App we should be clear about that."*
→ `## Amendment 1` now sits in `ADR-004`, the register row is updated, and **`check:adrs` passes 34/34**.

**⚠️ WHAT THE AMENDMENT CHANGES — rules 2, 3 and 6; rules 1, 4 and 5 stand:**
- **Rule 2** NARROWED — the ritual, quotas, streaks, ledger, league and Book of Tributes still work
  anonymously; **clan create/join** now requires an account.
- **Rule 3** NARROWED — the clan flow is a **gate**, not an in-context offer. *"No screen nags, no banner,
  no interstitial"* still governs **the ritual**.
- ⚠️⚠️ **Rule 6 AMENDED — THE CLAUSE WITH TEETH.** It said *"no NRIC, no phone, no contact list — the
  identity data class is the device/session id alone"*. **The app now collects an EMAIL**, which is a
  **contact identifier**: it identifies a person and can reach them. ⚠️ **This is the first data class in
  this product that identifies a PERSON rather than a device** — a real posture change, not paperwork.
- **Rule 4** moves from convenience to **LOAD-BEARING** — the user burns anonymously first, so the upgrade
  must **LINK the same `user_id`**. ⚠️ **A second user orphans the wallet, streak and history.**
- ✅ **RULE 1 STANDS, DELIBERATELY:** the first burn (the tutorial) still needs **no account**. The ruling
  names clan create/join, not the ritual. ⚠️ Gating the ritual would need its own ruling.

**✅ doc 13 IS UPDATED WITH IT:** row 7 and the *"Never collected"* line (which read *"NRIC/phone (no
account wall — ADR-004)"*), **plus a new `Account email` row in §2's retention table** — doc 13's own rule
of thumb is *"no new data class ships without a window"*.

### ⚠️⚠️ AND A SECOND RULING THE SAME DAY — THE FIRST BURN IS **JUST A DEMO**, ON A **STANDARD OFFERING**

Owner, 2026-11-01: *"the FIRST BURN should be JUST A DEMO and use standard offerings to prevent cost runoff
from people just doing the demo and not signing up after."* → **`SCRUM-216`**. Recorded in
**`ADR-004 Amendment 1`** (a *"WHAT THE FIRST BURN IS"* section) **and** `src/lib/tutorial.ts` — the file
that owns the demo's invariants.

1. **It is JUST a demo** — no clan, no points, no ledger, no server call, no AI.
2. ⚠️ **It uses a STANDARD OFFERING — the bundled catalogue art — NOT the player's photograph.**
3. **It ENDS with the account creation workflow**, which then hands off to the clan fork.

⚠️⚠️ **WHY (2) IS A COST RULE, NOT A STYLE CHOICE.** The demo is free **today** — but only because
**four screens each branch on `demo`** (`/capture` → `/crop` → `/preparing` → `/burn`) and skip the upload
and the generation. ⚠️ **That is a CHAIN of four guards, not a wall:** one falling through is the
**≈US$0.09-per-user** Path C bill, spent on the people who do the demo and **never sign up**.
⚠️ **A demo that takes no photo has NOTHING TO SEND** — the guarantee stops depending on four branches
agreeing with each other. ⚠️ Strictly stronger, and it is the owner's call.

⚠️ **NOT YET BUILT.** The shipped demo still opens the camera, crops, and draws the player's own photo
(`burn.tsx`'s `demoOffering` — whose three-form URI encoding trap exists *only* because of the photo).
⚠️ **AND NO LYING FLAG WAS ADDED:** `TUTORIAL_CONSEQUENCES` deliberately does **not** carry
`capturesPhoto: false` yet — a flag asserted before the behaviour lands is a gate that passes while the code
does the opposite, which is worse than no gate. The flag goes in **with** the change that removes the camera.

### 📋 END-OF-SESSION — JIRA (all in **sprint 3, id 67**, each verified by read-back)

| ticket | what | status |
|---|---|---|
| **`SCRUM-214`** | 🎯 the identity decision — the account, the profile name, the demo, the entry point | **In Progress** ⚠️ *(A) the profile name is STILL OPEN* |
| **`SCRUM-215`** | 📧 build the email-first sign-up + sign-in (phase 1); Google is phase 2 | To Do |
| **`SCRUM-216`** | 🎬 the first burn is JUST A DEMO on a STANDARD OFFERING — remove the camera | To Do |
| **`SCRUM-217`** | 🎯 Decide: **three copy strings** need the owner's wording | To Do |
| **`SCRUM-218`** | 🌐 the sign-up boards' `LANGUAGE` caption has **no control** (EN + ZH) | To Do |
| **`SCRUM-219`** | 🔒 the email's privacy knock-ons — `delete_my_data` + the Play declaration | To Do |
| **`SCRUM-213`** | the anon-executable `stale_job_grace` (fixed earlier today) | In Review |
| **`SCRUM-150`** | the Store — AC 1 met (the wallet fix), `7d`/`7e` still owed → `SCRUM-212` | **In Review** |

⚠️ **Order that matters:** `217` (copy) blocks `215` (the build); `216` and `215` touch the same
demo→account handoff, so agree that seam before either lands; `219` lands with `215`.
⚠️ **Sprint gate** (`In Progress` outside the sprint) returned **EMPTY** before and after all of today's
Jira writes.

### 📱 THE APK IS ON THE DEVICE — and it runs STANDALONE (2026-11-01)

| | |
|---|---|
| build | **`a1e226db-f7f5-42a6-8d60-811f83453773`** · profile `preview` · **FINISHED** in **19 m 51 s** |
| commit | `24560c6` — read off the build record, so it is provably the tree that was built |
| artifact | `https://expo.dev/artifacts/eas/3s7H0MRNvH-4HwXbPRDtyh9d74-7K5SpSsV3kV3hQTk.apk` (**142 MB**) |
| install | `adb install -r` → **Success**, and ⚠️ **verified ON THE DEVICE**: `dumpsys package app.josspaperar` moved `lastUpdateTime` **08:26:31 → 21:43:13** |
| standalone | ✅ **Metro was STOPPED**, then the app was launched — `app.josspaperar/.MainActivity` is top-resumed and the shrine renders |

⚠️ **`app.josspaperar` IS A SECOND INSTALL, NOT EXPO GO.** The device now carries **both**: Expo Go
(`host.exp.exponent`) with the account it has held all session, and the standalone APK with its **own**
anonymous session (a different clan, a different wallet). ⚠️ **`adb install -r` keeps app data**, so the
standalone app kept the session it already had — which is why it shows state rather than a first run.

⚠️⚠️ **THE TRAP I HIT, WORTH KEEPING: `eas build` PRINTS THE BUILD PAGE, NOT THE ARTIFACT.**
My first watcher grepped `/tmp/eas.log` for `expo.dev/artifacts/*.apk` and **never fired** — the CLI prints
`…/projects/joss-paper-ar/builds/<id>` and nothing else. The artifact URL only comes from the **EAS API**
(`build_info` → `artifacts.applicationArchiveUrl`). ⚠️ **A watcher that greps for the wrong string fails
silently and looks like a slow build** — it sat "waiting" for 25 minutes after the build had finished.
⚠️ **Poll `build_info`, not the CLI's stdout.**

⚠️ **And the build is ~142 MB / ~20 min because the archive is 178 MB** — EAS's own log says so and points
at `.easignore`. Not a problem today; worth knowing before the next one.

⚠️ **THE ENTRY-POINT BOARDS WERE REWORKED, because the earlier shape was wrong.** They were drafted as a
tappable **offer row** — but a *required* account is not an offer, and ADR-004 rule 3's own reasoning
rejects a soft wall (*"a hard wall with worse manners"*). So the row is **gone**; the two boards are now
clones of the signed-off fork with the **note stating the gate**: `An account and a clan are required to
tend this altar together.` / `需要账号与宗族，才能共同打理这座祭坛。`
⚠️ **Both are PROPOSALS** — doc 15 §8 carries neither.
⚠️ **Still the PM's call: WHERE the account sits** — before the fork (one gate) or after the choice
(the fork's value explained first). The amendment is written placement-neutral.

⚠️ **All six built by CLONING** `EN · 0d` / `ZH · 0d` / `EN · 0d3` / `ZH · 0d3` — geometry, tokens, type
scale and the app-mark header are identical to what was signed off.

**⚠️ COPY CHANGED — the signed-off flow is PHONE-first, so this is not a one-field reskin:**
`PHONE OR EMAIL` → `EMAIL` · `Phone or email` → `you@example.com` · `手机号或邮箱` → `邮箱` · the privacy
notes reworded for email · `Sent to +65 9123 4567 by SMS` → `Sent to you@example.com` ·
`Wrong number? Edit` → `Wrong email? Edit` · `号码有误？修改` → `邮箱有误？修改`.
⚠️ **TWO ZH STRINGS ARE PROPOSALS, NOT SIGNED-OFF WORDS** (doc 15 §8 owns copy): the note's
`邮件推送` half (SMS cannot be carried over verbatim) and `使用 Google 账号继续`.

⚠️ **PHASE 2 IS ONLY TWO SHAPES:** an `or`/`或` divider and `Continue with Google` as a **secondary**
button (paper `#f5f0e8`, ink stroke 2.5, r18 — the file's own secondary style). ⚠️ **But the primary
button MOVES, 690 → 560**, to make room — phase 1 does *not* reserve the space.

⚠️⚠️ **FOUND IN THE SIGNED-OFF BOARDS: a `LANGUAGE` caption with NO control under it** — on **`EN · 0d`
AND `ZH · 0d`** (both checked). A label with nothing to label. ⚠️ Not invented into the draft: a control
that no board specifies would be the same class as inventing a store price.

⚠️ **GEOMETRY-VERIFIED, NOT EYEBALLED:** a collision sweep over all six boards found **no off-board shape
and no unintended overlap**, and caught **one real bug of mine** — the phase-2 right rule overlapped the
`or` label by 8px (fixed: 20..172 · 180..210 · 218..370).
⚠️ **I cannot render a Penpot PNG export in this session** — the tool returns base64 inside a text block,
so there is no image for me to look at. **The aesthetic call is the PM's**, which is this file's
established division of labour.

⚠️ **AND THE ENTRY POINT IS UNDRAWN.** The boards exist, but *where* the account is offered is not on any
of them. ADR-004 and SCRUM-147 both forbid a sign-in wall before the first burn and name the **clan /
invite flow** as the natural prompt — so `SCRUM-215` needs that decided before the screens can be placed.

## Gates

`check:sql` **29 → 30** migrations · `check:lib` **723** · `npm run check` **EXIT 0** · `tsc` 0 ·
⚠️ **the full local SQL suite is 14/14 GREEN — it was 13/14 before** (`pr3_verification` RED).
New `supabase/tests/tribute_wallet.sql` (**W1–W5**), **fault-tested**: restoring the old body turns
**W1 RED** (the record reads 1000 where the wallet reads 6000). Both migrations applied to the local
stack **and** hosted, verified by read-back. ⚠️ `league_bootstrap.sql` failed once mid-session against
a **dirty** local DB and passes on a clean one — residue, not order-sensitivity; a `db reset` before
trusting a suite run remains the rule.

## ✅ S74 (2026-11-07) — TWO DEVICE-RUN DEFECTS FIXED: the picker CTA covered the zoom presets, and the Wealth Bundle minted itself

The owner ran the standalone APK on the floor device and reported two things. Both are fixed on
**`cline/b5206`**, tracked as **`SCRUM-220`** (sprint 3, id 67, `In Review`). ⚠️ **US$0.00** — no AI
call, no device run.

1. ⚠️ **THE PICKER CTA SAT ON THE ZOOM PRESETS.** `src/app/capture.tsx` positioned
   `capture-choose-offering` at `position:'absolute', bottom:132` — a number written **before** the zoom
   strip moved to the thumb (S64). The cluster (read-out · track · presets) now fills the bottom
   **~120–164 dp** and **rises with `insets.bottom`**; the button's fixed `bottom` did not, so on glass it
   landed **on** the preset pills. ⚠️ **A fixed `bottom` cannot be correct on every device — only the
   FLOW can.** ✅ It is now a **flex child above the read-out** (the HUD's `flex:1` pins it there) and
   `CHOOSE` carries no `bottom`. 🔒 **3 new `check:framing` assertions** (source order · not-absolute ·
   no `bottom` constant), **fault-tested**. `check:framing` **238 → 241**.

2. ⚠️ **THE WEALTH BUNDLE WAS AN ITEM, NOT A BUNDLE.** `purchase_item` always wrote the **purchased**
   `item_code` into `inventory`, so buying `wealth_bundle` minted one `wealth_bundle` row. The catalogue
   already knew better in TypeScript (`composedOf`), but the **SQL mirror had no such column** — the
   server had nothing to act on. ✅ Migration **`20261107120000_wealth_bundle_composition.sql`** adds
   `offerings_catalog.composed_of text[]`, marks the bundle **`burnable = false`**, and rewrites
   `purchase_item` to grant **one of each of the other four** and **never the bundle**. `seed.sql`
   mirrors it (and its sanity check now asserts the composition). 🔒 New
   **`supabase/tests/purchase_bundle.sql` (B1–B5)** — green, and **fault-tested** (breaking the
   composition → **B1 RED** `granted:["wealth_bundle"]` → restore → green).

**Gates:** `tsc` 0 · `check:framing` **241** · `check:lib` **726** · `check:sql` **31 migrations** · the
new SQL test green.

**✅ ON GLASS, 2026-11-07 (S74).** Both fixes ran on the floor device (**720×1600 · Android 15**) via
**Expo Go + Metro** (`adb reverse 8081`) against the **LOCAL Supabase stack** (`adb reverse 54321`) —
pointed there **because the new migration is not deployed to hosted**, so the hosted server would still
mint the bundle itself.

* ① **Picker CTA** — `uiautomator` bounds: `capture-choose-offering` **[196,935][524,1023]** sits ABOVE
  `zoom-readout` **[343,1087]** and the presets `zoom-stop-*` **[…,1240][…,1328]** — **217 px** of
  clearance, no overlap (the old `bottom:132` would have placed it at ~1468, ON the pills). Screenshot
  confirms it reads on the live camera.
* ② **Wealth Bundle** — the app's own `purchase_item` for the device user returned
  `granted:["joss_paper_stack","gold_bar","smartphone","house"]`; `inventory` held **exactly those four,
  no `wealth_bundle` row**; tribute **5000 → 3000** (−2000). The app **rendered** it: the picker showed
  all four **`×1`** and the **Wealth Bundle "Not owned"**; the Store chip read **3000**.
* ②b **THE FULL APP FLOW — tap → confirm → Buy → grant (after the owner's SCRUM-221 answer).**
  Relaunched on the new bundle: the featured card read
  `FEATURED, Wealth Bundle, base value 2400, 2000 pts`, `clickable="true"`; the confirm read *"Wealth
  Bundle — 2000 Store Points. It lands as one of each standard offering, ready to burn."*; after **Buy**,
  Store Points **3000 → 1000** and `inventory` held **2 of each** of the four with **0 `wealth_bundle`
  rows** (two bundle buys on the ledger, both `actor: store`). The picker rendered all four **`×2`**.
* ⚠️ **FINDING → FIXED the same day (owner, 2026-11-07).** The **featured** card was a plain `<View>` —
  tapping it did nothing, so **the bundle could not be bought from the UI at all** (only the four
  "More bundles" cards were `Pressable`). ⚠️ **The owner settled it:** the bundle **IS buyable** —
  *"it can be bought with both points and cash… when bought it gives one of each of the rest of the
  standard offerings, NOT a Wealth Bundle object."* ✅ So `store-featured` is now a **`Pressable`**
  opening the same buy confirm, with an **added points-price pill** (`2000 pts`), and a
  **composed-specific confirm body** (`store.buyBodyBundle`: *"…It lands as one of each standard
  offering…"*) so the confirm cannot promise a bundle OBJECT. 🔒 **2 new `check:lib` assertions** (the
  featured opener must be a `<Pressable`; a composed buy must use the bundle body), **fault-tested**
  (View→red, generic body→red; restored→green). ⚠️ **The CASH rail is NOT built** — it is Google Play
  Billing, a native module this build lacks, with **no read for a cash balance**; so the card draws
  **no cash price** (inventing one is a product decision). Tracked with **`SCRUM-212`**.
  ⚠️ **The new `store.buyBodyBundle` ZH string is MY translation** — flagged for the owner's review.
* ④ **THE PICKER NO LONGER OFFERS THE BUNDLE — the owner's follow-up (2026-11-07).** *"the wealth bundle
  should not show up at all NOT Disabled"* — it is **not an item**, and the picker was drawing it as a
  permanently-unavailable card. `pickerGrid` now filters to **standard items** (`composedOf === undefined`),
  so the grid is **the four**; ⚠️ the bundle is **absent, not disabled**. ⚠️ This **overrides the board's
  own six-item drawing** (which includes a `card · Wealth Bundle` in the unavailable state) and
  **retires** `picker.ts`'s old rationale (*"no migration has ever set `burnable` false, so filtering
  would be a client-side copy"*) — migration `20261107120000` **did**. 🔒 New **§31** in `check:lib`
  (+5), fault-tested (filter removed → **4 red**; restored → green). ✅ On glass: the picker listed
  **only** `joss_paper_stack · gold_bar · smartphone · house` — **no `wealth_bundle` testID at all**. ⚠️
  The only surface the bundle still appears on is the **Store**, where it is purchasable — by design.
* ⑤ **`SCRUM-216` — THE FIRST BURN NO LONGER OPENS THE CAMERA (owner's ruling 2026-11-01, now BUILT).**
  The demo offers a **standard catalogue offering** (`DEMO_ITEM_CODE = joss_paper_stack`) instead of
  photographing the room. ⚠️ **WHY IT MATTERS:** the old demo was free only because **four** screens each
  branched on `demo` — *a chain of four guards, not a wall* — and one falling through was the
  ≈US$0.09-per-user Path C bill, spent on users who **never sign up**. A demo that takes no photo has
  nothing to send. ✅ `capture.tsx` returns **EARLY** on `demo` and mounts no camera — it shows the
  catalogue art and the copy **names the item** (from the catalogue, so no invented one); `/crop` is
  **skipped**; `preparing.tsx` **keeps its `TUTORIAL_WAIT_MS` beat** (deliberate — the fake wait is what
  makes the demo feel like the ritual); `burn.tsx` draws the catalogue art and its `demoOffering` /
  `nativeLoaderUriFromAnyForm` photo block is **deleted**. 🔒 New **`toItemBurnParams`** carries the
  itemCode + the `demo` flag (`check:wire` §5, **+3**) · **5 new `check:lib` §12 assertions** — the
  `capturesPhoto` flag **and, crucially, the SOURCE** (capture returns early on `demo`; the demo branch
  draws `OfferingArt`), because a flag alone *"passes while the code does the opposite"* (the ticket's own
  trap) · 3 §③ framing assertions **updated** (they pinned the old flow). **Fault-tested:** flag→`true` →
  2 red; demo guard removed → 2 red; restored → green. ✅ **On glass** (Expo Go + Metro, `/capture?demo=1`):
  the demo screen shows **no camera feed**, the Joss Paper Stack art, and *"…you offer a Joss Paper
  Stack…"*; **Offer it** → *"The offering is being prepared…"* → `/burn` drawing the catalogue art.
  ✅ **THE ONE QUESTION IS ANSWERED (owner, 2026-11-07):** *"the 'never opens the camera' is only for the
  capture phase of the demo, the burn stage should still be what it is currently."* So the `/burn`
  backdrop camera **STAYS** — the acceptance's *"never opens the camera"* is scoped to the **CAPTURE**
  phase, and the build is correct **as-is**. ⚠️ No change, and the ticket's acceptance is fully met.




## 2026-11-07 (S77) — the ACCOUNT is built, and the chain is demo → ACCOUNT → clan fork

**`SCRUM-215`'s screen is on glass** (`src/app/account.tsx`), built to `EN · 0d6` / `0d7` / `0c` and their
ZH twins. ⚠️ **The chain moved**: `AFTER_TUTORIAL_ROUTE` is now `/account` (`/clan` before) and the
account hands off to `/clan` — both hops asserted in `check:lib`, because a chain is only coherent as a
chain. The account screen also carries the **real `LocaleToggle`** under the board's `LANGUAGE` caption
(SCRUM-218), so 中文 is now reachable without a probe.

**Proven, not assumed** (HN…5386 · local stack, so mail lands in Inbucket and never an inbox):

- all **8 testIDs** render, board-faithful to ~1% — title 276 px, field 521, button 1246, link 1383;
- ⚠️ **`PUT /user` answered 200 and the SAME `auth.users` id gained `demo@example.com`** — the in-place
  **UPGRADE** the ADR-004 rule requires, **not** a second user. `POST /otp` 200 on the same id is the
  returning-user road. This is the one thing the ticket calls a failure if broken, and it holds;
- the code step, the six boxes and the confirm path all ran.

**Two defects the glass caught** (every gate was green, again): `AppMark` is
`Svg width/height="100%"`, so an unsized parent let it **fill the screen** and pushed every element below
the fold; and a failed `verifyOtp` printed the raw **`sign_in_failed`** — a reason is not copy, so
`issueKeyFor(reason, step)` now maps it to the board's sentence.

⚠️ **NOT done, and not claimable:** the **SUCCESS path** needs SMTP plus two templates that carry
`{{ .Token }}` — the local stack runs confirmations **disabled**, which is exactly why Inbucket stayed
empty — and `20261107120000` is still **unpushed**, so hosted mints `wealth_bundle`.

⚠️ **Two deviations from the board, recorded rather than guessed:** `field · name` (FAMILY NAME, `0d6`
@20,250) is **omitted** — SCRUM-214(A) is open and `profiles.display_label` is the natural column, but no
write path is agreed; and `0c`'s `Use a password instead` / `Forgot or need help?` are omitted because
phase 1 is code-only.

⚠️ **And `check:copy` was flagging CORRECT code**: it could not read object **shorthand** (`{ email }` has
no colon), so every shorthand placeholder read as unsubstituted — the mirror of the blind first
`check:copy`. Fixed, with two controls (one that is quiet on shorthand, one that still bites).

## 2026-11-08 (S79) — SIGN OUT is built, and the account flow stops being one-way

**Built.** `settings-signout` — drawn on `EN · 8b Settings` and **disabled with `settings.notBuilt` since
SCRUM-151** — is now live: row → `ConfirmCard` → `signOutAccount()` → `/`, as a **fresh anonymous device**.
⚠️ **The retest it unblocks is the point:** before this, a device that took on an account could never leave
it without wiping the install, so the **email-link path** could not be tried on glass at all.

**⚠️ A bare `signOut()` would have been the real bug.** ADR-004 gives every install an anonymous session
and `ensureAnonymousSession()` signs in **only when there is none** — so one `signOut()` leaves the device
**session-less** while the shrine keeps rendering, and the next authenticated read answers **`42501`**. So
`signOutAccount()` is **sign out → re-mint anonymous** (the pair `resetIdentity()` already makes), and the
gate slices the **function**, not the file — a file-wide `includes` would have passed on `resetIdentity`'s
code and proved nothing. That was a real mistake in my own first draft of the check: `signOutSrc.length > 0
|| accountSrc.includes(...)` passes on the SCREEN handler existing, i.e. a check that cannot fail. Fixed
before it shipped.

**⚠️ It erases nothing, and the tutorial does NOT replay.** `resetIdentity()` is *"back to first run"* and
the only caller of `clearFirstRun()`. Sign-out keeps tributes, ancestors and streak **on the server**, so
the handler calls neither `deleteMyData` nor `clearFirstRun` — replaying the walkthrough would describe an
erasure that did not happen. Both absences asserted, **with a control** proving the slicer does find
`clearFirstRun` in `runDelete`.

**`scope: 'global'` — read from the installed `GoTrueClient.d.ts`, not memory:** `signOut(options?:
SignOut)` defaults to global; `SIGN_OUT_SCOPES = ['global','local','others']`. ⚠️ Multi-device would want
`'local'`, since global also signs the user out of their **other** device.

**Gates.** `check:lib` **761** green, each new gate **fault-tested red** individually (1 of 761 each time).
⚠️ `tsc` shows **3** pre-existing errors — `expo-image-manipulator` / `expo-blob` are missing from the
local `node_modules`, in files this session never touched. ⚠️ **A fresh worktree has no `node_modules` at
all**; borrowed here with `cp -al` from the main checkout. **US$0.00** — no fal.ai call, no install.

✅ **ON GLASS — measured 2026-11-08 (`HN…5386`, Expo Go + Metro over `adb reverse`, HOSTED).**
`Android Bundled 5524 ms (2141 modules)` from the worktree; reached via **Profile → Settings** because the
header gear sits under **Expo Go's own dev FAB** (tapping it opened the dev menu). The row is
**`enabled=true` `clickable=true`** with sub *"This device goes back to anonymous"*; the card draws
**"Sign out?"** + the body verbatim + **Sign out / Cancel**; **Cancel** dismisses and stays on Settings;
**Confirm** leaves Settings for the shrine as a **genuinely new anonymous identity** — clan pill **gone**,
altar *"Your altar is empty"*, tributes **0**, streak **0-day**, CTA flipped to **Clan** — and **Profile
renders with no error copy**, so the re-minted session really authenticates (no `42501`). That last row is
the whole reason sign-out is two steps, now **measured** instead of argued.

⚠️⚠️ **Two traps, each of which nearly produced a FALSE NEGATIVE:**

1. **Expo Go resumed a CACHED bundle.** The first launch showed the **old** code (`enabled=false`,
   *"Not built yet"*) while Metro logged **no bundle request** — it reads exactly like "the change did not
   work". ⚠️ **`adb shell am force-stop host.exp.exponent` before relaunching**, and confirm
   `Android Bundled …` in the Metro log before believing any on-glass result.
2. **The borrowed `node_modules` was INCOMPLETE** — `expo-blob` and `expo-image-manipulator` are declared
   in `package.json` but absent from the main checkout's install, so Metro answered **`Unable to resolve
   "expo-blob"`** and every bundle failed (same cause as the 3 `tsc` errors). ⚠️ Fixing it takes
   **`--no-save` and an EXACT version**: `expo-image-manipulator@~57.0.21` resolves to **57.0.22** and
   **rewrites `package-lock.json`**; `--no-save … @57.0.21` leaves the lock byte-identical.

⏳ **Still open — the sign-back-in.** That the account's tributes/clan/ancestors survived is asserted by
the card's copy, **not yet observed**: signing in with the email and watching the altar refill is what
closes it, and it needs the email (SCRUM-222 / doc 24).


## 2026-11-08 (S79b) — ANONYMOUS IS FIRST-INSTALL ONLY: the sign-out is a WALL, and the device broke the first design
## 2026-11-08 (S79d) — email is CODE-ONLY (confirmed), and GOOGLE will be the primary road — recorded before it is built

**The owner closed the one-tap question:** *"its ok to remove the link as this is for email based logins only.
Once we get the google console I expect 99% of users to be using their google accounts to login automatically."*

⚠️ **So one-tap is not "unbuilt" — it is CLOSED.** The three blockers in §S79c are recorded for the record and
are **not** a work item: building the return would be work spent on the road Google replaces. ⚠️ A future
session reading *"one-tap — NOT BUILT, all three needed"* would have gone and built it; the follow-up now says
**"NOT to be rebuilt"**, in those words.

⚠️⚠️ **AND GOOGLE SIGN-IN WAS RECORDED NOWHERE IN THE REPO** — not in a doc, not in an ADR, not in a ticket. It
just became the intended **primary** sign-in path, so it is written into **ADR-004 Amendment 2 item 6** and a
follow-up item, with the trap that matters:

- ⚠️ **On first install, Google must be LINK-then-verify** — `linkIdentity` / `signInWithIdToken` against the
  **existing anonymous session** — because the demo's ledger has to survive. `signInWithOAuth` **replaces the
  session**, which is correct **only** at the sign-in wall for a returning user.
- ⚠️ That is the *same* distinction `ACCOUNT_MODES` already encodes for email (`updateUser` vs
  `signInWithOtp`) — **the exact mistake this session's §S79b was about.** Rule 4 gets broken by a plausible
  one-liner, so it is written down before anyone writes it.
- ⚠️ A successful Google sign-in must write **`onboarded`**, or the wall will not know the device is past
  onboarding and would go on minting anonymous sessions.
- ⚠️ It cannot be verified in Expo Go (the OAuth return needs a real scheme/build), same as one-tap.

**US$0.00** — docs only; no code change, no AI call.


## 2026-11-08 (S79c) — THE EMAIL'S "ONE TAP" LINK WAS A PROMISE THE APP COULD NOT KEEP — removed, and gated

**The report.** *"The link in the email for the one tap log in does not work."* ⚠️ It never could, and
**doc 24 §6 had already said so** — *"one-tap links appear in both templates as a convenience, but the app has
no deep-link handler for them… They open the Supabase verify endpoint, not the app."* ⚠️ The note was accurate
and the link shipped anyway, which is the defect class this project already refuses for dead rows and dead
toggles.

**Three causes, and all three are needed for a fix — no two are enough:**

1. `sendAccountCode()` sends **no `emailRedirectTo`** (`emailRedirectTo` appears **nowhere** in `src/`), so
   `{{ .ConfirmationURL }}` targets the project's **Site URL** — a web address, never the app.
2. **Nothing handles the return.** `app.json` declares the `josspaperar` scheme, but the only intent filter is
   `https://josspaperar.app/join`, and no code parses `#access_token=…&refresh_token=…`;
   `detectSessionInUrl: false` means the SDK will not either.
3. The **hosted Redirect URLs allowlist** must contain the scheme — a Dashboard setting only the owner can
   change; without it Supabase silently falls back to the Site URL and the browser dead-ends.

**What was done.** ⚠️ **The link is removed from both templates** — the email now offers exactly what works,
the six-digit code — with the three blockers written into the template header, doc 24 §6, and
`follow-up-items.md`. **`check:lib` (781) now asserts both templates carry `{{ .Token }}` and NO
`{{ .ConfirmationURL }}`**, fault-tested by putting the link back (**1 of 781**).

⚠️ **And the new gate caught the same trap as last session's:** the note explaining the removal has to *name*
`{{ .ConfirmationURL }}`, so a raw `includes` failed on the very file that fixed it. It **strips HTML comments
first**. ⚠️ **The rule, now twice earned: assert on what RENDERS, not on what EXPLAINS.**

⚠️ **The hosted emails keep the dead link until the templates are pasted into the Dashboard** (doc 24 §B) —
that is the owner's step, and the reason a repo-only fix does not change the next email received.

⏳ **One-tap is a ticket, not a tweak:** (1)+(2) are code, (3) is the Dashboard, and ⚠️ **it cannot be verified
in Expo Go** — Expo Go will not route `josspaperar://`, so proving it needs an **EAS build**.
**US$0.00** — no AI call.



**The owner reversed the MODEL, not the button.** *"Anonymous shrine is only for the MVP demo. Now that we are
building the actual app, the Demo should only be on first install of the App and signing out does not return
us to anon status but require a sign in every time."* ⚠️ So the section above is **superseded in part**: its
two-step sign-out (*sign out → re-mint anonymous*) is **gone**. The row was right; the identity model behind it
was the MVP's. ⚠️ **Every gate was green because the code did what it was told** — the spec moved.

**What landed.** `signOutAccount()` no longer mints. **`useIdentityGate()`** (`_layout.tsx`) sends a
session-less device that is past onboarding to a **sign-in wall** at `/account`, keyed on
**`sign_in_required` alone** — ⚠️ never on a network failure, which would read as *"you have been logged out"*.
`planBootstrap()` (pure, `session-map.ts`) decides reuse / mint / require-sign-in / skip and is applied in
**one** place (`session.ts`), so none of its four callers can mint quietly. Sign-out now says *"You will need to
sign in again"* and lands on the wall. **ADR-004 gained Amendment 2.**

**⚠️⚠️ THE FINDING WORTH KEEPING: the device falsified the design, and 775 green checks could not see it.** The
first cut keyed *"may this device have an anonymous session?"* on **`needsTutorial()`** (the demo flag),
reasoning that a device still owed its demo had never onboarded. ⚠️ **On glass, signing out and restarting came
back to an anonymous shrine** — because that flag is written by **exactly one screen** (the demo branch of
`reward.tsx`), so a user whose first burn was a **real** one reads *"demo owed"* forever. ⚠️ **Fix:**
`onboarded.ts`, a dedicated record written where the fact actually becomes true (**an account linked** or **a
sign-out**), cleared **only** by the delete. ⚠️ **An existing flag that looks like "first install" is not
evidence that it is** — the demo flag was answering a different question.

**On glass (hosted, `adb reverse`):** sign-out → `/account`; the wall reads *"Sign in to return to your
shrine"* with **Send code** disabled until a valid email; ⚠️ **restart while signed out → the WALL**, with no
session minted. That restart is the decisive test, and it is the one that failed before `onboarded.ts`.

**⚠️ And the wall had a second defect, found the same minute.** It opened on **"Create your account"**, whose
road is the in-place **UPGRADE** (`updateUser`) and therefore needs *an anonymous session to upgrade* — which a
signed-out device has not got; the tap would have failed with the provider's *"not authenticated"*. ⚠️ So the
**road is chosen by the session** (`isAnonymousSession()`), the screen opens on **sign in**, the *"New here?
Create an account"* link is **withheld** where it cannot complete, and `sendAccountCode` refuses the upgrade
**by name** (`no_anonymous_session`) so `meansSignInInstead` turns it into sign-in instead of printing it.

**Gates: 778** green · `tsc` **0** errors · 20/20 suite steps. New checks **fault-tested red** (mint while
onboarded → 2 of 778 · a sign-out that forgets `markOnboarded` → 1 · the delete clearing the record *after*
re-minting → 2). ⚠️ **One gate was defeated by its own comment** — `indexOf('resetIdentity')` matched the words
in the explanatory comment above the call, so the order check passed for the wrong reason; it now compares the
**`await` calls**. ⚠️ A gate a comment can satisfy is not a gate. **US$0.00** — no AI call, no new dependency.

⏳ **Open — the sign-back-in** (email + code → the clan and ancestors return) is still **unobserved**. A
signed-out user who wants a **different** account has no in-app path (recorded in the amendment as a
follow-up, not a defect). ⚠️ And consider hiding **Sign out** while the session is anonymous: it abandons a
throwaway identity for a wall that user cannot pass without an account.


## 2026-11-08 (S79f) — the SIGN-IN road had two defects, and the gates could not see either

**Found by the owner on the installed APK**, minutes after the first build landed. Both are in the road the
gate suite never walked: the gates test the *functions*, and nothing tested *which route a returning user
takes* or *what a 429 says*.

**1 · A temporary refusal read as a broken sign-in.** *"when i used the 'resend the code' then 'wrong email?
edit' it prevents me from logging in with the same email again."* ⚠️ `signInWithOtp` answers **429** when the
address was mailed moments ago; that maps to `rate_limited`, which fell through to **`account.genericIssue`**
— so *"wait a minute"* rendered as *"something went wrong"*. ⚠️ And **"Resend a new code" stayed live**,
inviting the one action that could not succeed.
**Fix:** `rate_limited` → **`account.tooMany`** (*"A code was just sent… give it a minute"*), ⚠️ **email step
only** — on the code step a 429 is a different limiter and claiming "we just mailed you" there is a lie — and
a 429 now **re-arms the 42 s countdown** so the affordance matches the state.
⚠️ **The other half is not code:** the hosted **email rate limit** is still default (doc 24 §4 step D). The app
now says *wait* instead of *broken*; the limit is a Dashboard setting.

**2 · Every returning user was sent back to the clan fork.** *"After i re-login, it asked me to create or join a
clan again, so i created the same clan…"* ⚠️⚠️ **The data was perfect and the workflow was wrong — and the
workflow is the dangerous one**, because the prompt makes a user create a clan they did not want. ⚠️ **The extra
clan is not the fault: duplicate clans and duplicate NAMES are allowed by design** (doc 15 §2.1 · §5.2 — clans
are keyed by **UUID**, names display plain, one person may belong to several). **The fault is the PROMPT.**
Cause: `confirm()` ended with `router.replace(AFTER_ACCOUNT_ROUTE)` — the **first-run** handoff — for
**everyone**; the user's clan was never looked at.
**Fix:** pure **`routeAfterAccount(hasClan)`**; `confirm()` reads `myClans()` → **with a clan, `/`** · clan-less,
the fork · **unchecked** (`null`, read failed), the fork — preserving the documented chain
`demo → account → clan fork`. ⚠️ `busy` stays true across the check so a second confirm cannot fire.

✅ **And this report is the proof the project did not have:** *"the tablet i create was still there"* — **the
sign-back-in returns the account's data.** That was the one claim §S79b and §12.49 both left open.

**Gates: 788** (from 781) · `tsc` **0** · 20/20 suite steps, each new check **fault-tested red**
(route always fork → 2 of 788 · 429 mapping deleted → 1 · routing blind again → 1).
**US$0.00** — no AI call.

✅ **CONFIRMED ON GLASS the same day** — the owner: *"yes it lands back at the shrine"*, on the installed APK
(`ed196c6c…`, commit `7d64b4e`). ⚠️ That is the **sign-back-in end to end**: wall → email code → **shrine**.
⚠️ **The 429 half stays gate-proven only** — reproducing it live spends the owner's email quota to watch a
message, and the hosted limit (doc 24 §4 step D) is still unraised.

⚠️ **Also settled here, after I got it wrong:** duplicate clans and duplicate NAMES are **allowed by design**
(doc 15 §2.1 · §5.2) — the second clan from that report was never the fault; **the prompt was**. The clan model
is now **gated** in `check:lib` (UUID identity · no unique name · multi-clan membership), because a later
`unique (name)` or `unique (user_id)` would forbid it in silence.

⏳ **Open for the owner:** ⚠️ **does the account now hold a SECOND clan** from that re-creation? The fix
prevents the prompt, not a duplicate already made — and it is worth knowing whether duplicate clan **names**
are even allowed.


## 2026-11-08 (S79g) — bilingual emails, a 97 % smaller upload (secrets checked), and 214(A) decided

**1 · Both languages in every email.** *"supabase can't change it per recipient just include both in the email
templates."* ⚠️ GoTrue renders **one** template for every recipient — no per-user locale — so a single-language
email guesses. Both templates now carry **EN → divider → 中文**, with the **code once** and described twice.
⚠️ Uses a CJK-safe serif stack (`'Songti SC'`, `'Noto Serif CJK SC'`) — Latin fonts render 中文 as tofu.
⚠️ **Needs the Dashboard re-paste again** (doc 24 §B) or the next email is unchanged.

**2 · ⚠️⚠️ `.easignore` — 178 MB → 5.5 MB, and the trap that mattered.** **`.easignore` REPLACES `.gitignore`
for EAS uploads**, so the moment it exists every secret `.gitignore` protected becomes **uploadable** — and
⚠️ **nothing fails**: the build succeeds and the key sits on a build server. Secrets therefore come first in the
file, and a gate holds them there. **Verified both directions** with `rsync --exclude-from=.easignore` (a faithful
simulator): **164 files / 5.5 MB**; build inputs present; `.env` · `supabase/functions/.env` (the live `FAL_KEY`) ·
`supabase/.temp/` · `node_modules` · `spike/` (73 MB) · `design-system/` (14 MB) · docs · `android/` · `ios/` all
absent. **Sweep result: no live secret is committed** — only `.env.example` is tracked, and the key-shaped hits are
role names in comments or scripts that read keys from `supabase status` at runtime.

**3 · ⚠️ SCRUM-214(A) DECIDED: the FAMILY NAME field is DROPPED.** *"Profile should be a User Profile as we already
have a Clan page where the Clan details are shown."* A family name is a **clan** concept, named on the Clan page.
⚠️ **And the column recorded earlier was the wrong one:** `profiles.display_label` is the **league pseudonym**
(`pseudonym_for(user_id)`), and the schema says *"NEVER the ancestor name"* (doc 13 §4) — a family name there would
have broken the privacy record. ⏳ **Flagged, not guessed:** a true *user* profile needs a **user-chosen name** and
the schema has none, so Profile's header still shows the clan name + role (now duplicating the Clan page). Options
are in `follow-up-items.md`.

**Gates: 800** (from 792) · `tsc` **0** · 20/20 suite steps. Fault-tested red: `.easignore` losing its `.env` rule
(1 of 800) · a template stripped of all CJK (1 of 800) · controls proving the un-ignore detector fires on `!.env`
and that an English-only body fails the bilingual check. **US$0.00**, and **no new APK** (templates aren't in the
bundle, `.easignore` is build-side, the account change is a docblock).


## 2026-11-08 (S79h) — the USER's own name, and the split that a crash proved is load-bearing

**SCRUM-214(A) option B** (owner: *"b"*): the Profile is a **user** profile, so it needs a name that is the
person's own.

**⚠️ NOT `display_label`.** That is auto-generated by `pseudonym_for(user_id)` and its own comment says *"NEVER the
ancestor name"* (doc 13 §4) — writing a chosen name there would put a real identity into a privacy device built to
avoid one. So `chosen_name` is a NEW nullable, **non-unique** column (duplicates allowed; identity is `user_id`),
1–24 after `btrim`, added by `20261108120000_profile_chosen_name.sql` — ⚠️ **PUSHED to hosted**, and it was the only
pending migration (verified, so no drift rode along).

**⚠️ No RPC, deliberately:** `profiles_select_own` / `profiles_update_own` are `user_id = auth.uid()`, so PostgREST
reads/writes exactly the caller's row; a `SECURITY DEFINER` function would add privilege where RLS suffices.
**Verified first:** no RPC selects `p.*` (so it cannot leak) and `delete_my_data` deletes the `profiles` row (so it is
**erased for free**).

**The screen:** header is now *the user* — their name (or *"Add your name"*) + the signed-in address. ⚠️ The clan
name + role are **gone** (they duplicated the Clan page) and `myClans()` went with them. A *"Your name"* row opens a
`Modal` editor with a visible `n/24` counter, and a failed save **keeps the editor open**.

**⚠️⚠️ Two lessons, both paid for.** ① The first version put rules + Supabase calls in ONE file and **`check:lib`
 died**: `ERR_MODULE_NOT_FOUND: react-native-url-polyfill/auto` — the gate runs under plain Node and the device half
imports `supabase.ts`. So the pure/device split is **load-bearing, not ceremony**; it is now `user-name.ts` beside
`user-profile.ts`. ② The import was named **`setChosenName`**, which is ALSO the React state setter — the call
resolved to the setter and type-checked as *"Property 'ok' does not exist on type 'void'"*, two frames from the
cause; the import is now aliased `saveChosenName`.

**Gates: 807** (from 800) · `tsc` **0** · 20/20. Fault-tested red: `unique` on the column (1 of 807) · a client
writing `display_label` (1) · the clan block back in the header (1). **US$0.00**.


## 2026-11-08 (S79i) — the ICON and SPLASH ship from the boards (they were Expo's defaults)

⚠️ **The owner caught it on the APK: a generic icon.** `app.json` used Expo's template assets and
`adaptiveIcon.backgroundColor` was **`#E6F4FE`** (Expo's blue). ⚠️ Nothing failed — a default is not a decision, and
no gate looked at an image.

**The design was already in Penpot** (`ICON · app mark + tile`, `EN · 0 ZH · 0 Splash`). ⚠️ The splash is **DARK**:
`#1b1613` ground, a 190 px mark, cinnabar + paper wordmark, a loading bar.

**Shipped:** `assets/app-mark.svg` transcribed from the board's **own SVG export** + a dark-ground recolour, and six
generated assets — `icon.png` (1024², **RGB no alpha**, Play rejects alpha), adaptive foreground (transparent, inside
the safe zone), flat background, **monochrome flattened to white** (Android tints the alpha), `splash-icon.png`,
`favicon.png`. ⚠️ **`expo-splash-screen` was not installed at all** — hence no splash; now a dependency + plugin at
the board's colours.

⚠️⚠️ **The first render exposed a REAL bug:** building from `header-art.tsx`'s `AppMark` gave a black slab, because
the board's `strokeWidth 8` is in a **170** space and `AppMark` uses `8` in a **53** space — **~3.2× too thick**.
The icon is built from the board so it is right; ⚠️ **the in-app mark is still wrong** (follow-up).

**Gates: 814** (+7) · `tsc` 0 · 20/20. They read **PNG headers** (no image lib in CI) + the wiring, and fault-tested
red on: adaptive colour → `#E6F4FE` (1 of 814), splash plugin deleted (1). **US$0.00.**


## 2026-11-08 (S79j) — the in-app mark was a BLACK SLAB; the strokes were never scaled

⚠️ Building the launcher icon at 1024 exposed it: `AppMark` rendered a black slab, `assets/app-mark.svg` (from the
170 board) a clean gold tablet.

**Cause:** the header export is the 170 board in **53.012**. x/y/width/height were divided correctly, but the tablet
and ring **stroke widths `8 · 9`** and their **`rx 8 · 3`** were copied **verbatim** → the tablet's border was
**22.9 %** of its own edge instead of **9.0 %**.

⚠️ **Nothing could see it:** the numbers WERE the board's, and a stroke has no invariant except relative to its own
shape. **Measured by rendering** all three at 512 px: old **61 px (22.9 %)** · new **24 px (9.0 %)** · board **24 px
(9.0 %)**.

**Fix:** `MARK_SCALE = 53.012 / 170`, every size-derived value expressed through it.

⚠️⚠️ **The first gate was WRONG** — it evaluated the `const` declarations, so replacing `strokeWidth={TABLET_STROKE}`
with a literal `8` left it green while the app drew a slab. It now parses the **rendered elements** and compares
stroke ÷ its own edge against the ratio parsed from the board SVG. Fault-tested red: `pair0 (8): 29.0 % vs 9.0 %`.

**Gates 821** (+4) · `tsc` 0 · 20/20. **US$0.00.**


## 2026-11-08 (S79k) — the profile name defaults from the email; changeable once a week (SCRUM-223)

⚠️⚠️ **THE PATH THAT MATTERS IS THE UPDATE, NOT THE INSERT.** Anonymous-first (ADR-004) means `handle_new_user`
sees `email = NULL`; the address arrives later as an **UPDATE** on `auth.users`. A default written only into the
insert trigger would look implemented and never fire for a real user. Two triggers: insert + `on_auth_user_email_set`.

**Derivation lives in SQL ONLY** (`simplified_name_from_email`) — the client displays the stored value. `hajiwee94.11@`
→ `Hajiwee94` · `gwee+work@` → `Gwee` · `张.伟@` → `张伟` · nothing → NULL.

**The limit** raises `name_change_too_soon` inside 7 days AND owns `name_changed_at` (RLS is column-agnostic — a
client could otherwise reset its own cooldown). **A default starts no clock** (INSERT, and the `joss.name_defaulted`
flag) or the upgrade would spend the user's first change.

⚠️ **Backfill MUST precede the trigger** or every existing account is locked out over a name it never chose — gated.

⚠️ **The SQL test found two real bugs**: a reversed-split that derived the DOMAIN (`Example`), and a CJK branch that
kept the dot (`张.伟`). `supabase/tests/profile_name.sql` S1–S7; fault-tested by deleting the flag branch → S5 red.
**Hosted after push: 20 profiles · 3 named · 0 clocks started.**

**Gates 831** (+10) · `tsc` 0 · 20/20. **US$0.00.**


## 2026-11-08 (S79l) — the limit warning rendered as `{days}`, and i18n-js wants `%{days}`

⚠️⚠️ **Owner: "i dont see one when i go to change the name."** He was right, and the cause was not layout — it was a
placeholder **the library never substitutes**. The app uses **`i18n-js`**, syntax **`%{name}`**; I wrote `{days}`,
so the sheet printed *"once every {days} days"*. ⚠️ **Nothing could see it**: `tsc` fine, key in both locales, string
rendered. `check:lib` only compared key SETS.

**Fixed:** the limit is its **own bordered notice** above the field (not a clause in the hint paragraph), and there is
now a gate on the **CLASS** — no bare `{placeholder}` in either locale — plus a sweep that RENDERS every `%{…}`
message **through the app's own instance** and fails on a surviving brace or `[missing]`.

⚠️ **My first sweep was a FALSE GREEN**: the probe built `new I18n(...)` WITHOUT `defaultSeparator`, printed
`[missing … translation]`, and a brace-only detector passed it. Render through the real instance or don't claim it.

**Gates 838** (+7) · fault-tested red 3 of 838. **US$0.00.**


## Next, in order

1. **`SCRUM-215`'s remaining half** — the SMTP provider + the two templates carrying `{{ .Token }}`, then
   `supabase db push` for `20261107120000` (**hosted still mints `wealth_bundle`**). ⚠️ Both are blockers,
   not polish: the success path cannot be verified without them.
2. ⚠️ **SCRUM-214(A)** — FAMILY NAME: include the field (writing `profiles.display_label`) or drop it
   from the boards? The account screen currently omits it, which is a **deviation**.
3. ✅ **DONE 2026-11-01 (S73) — the new art IS on glass** (S72-final §1). The Store draws the featured
   Wealth Bundle and all four cards in the pipeline's low-poly style, and the predicted `smartphone`
   problem did **not** appear. ⚠️ **Still unseen: the picker and the 72 px burn box**.
4. **`7d` item detail and `7e`'s own buy sheet** — the cash rail is native (Play Billing · EAS · Play
   Console). `SCRUM-212`.
5. ⚠️ **Correct the stale "no policy" sentence** in `history.tsx` and `my_offerings.sql` (§3.1).

## 📍 2026-11-09 — the store switcher's caps now NEST (the radius is derived from the padding)

⚠️ **Owner on glass: *"the corner radius of the border and the buttons do not align well, please use the padding
value to properly adjust the corner radius of the inner buttons."*** Two defects in one geometry, and **both were
invisible to every gate** — `tsc` does not know what a rounded corner looks like.

- **The radius was nested for the wrong inset.** The track (`switcher · category (bg)`) is **r19** with a **2.5 ink
  stroke**, and the segments were hard-coded at **r16.5** — i.e. `19 − stroke`. ⚠️ But the row also carried
  `paddingHorizontal: 2.5`, so RN *drew* them at a **5** px inset: each cap sat too round for its gap and left a
  crescent of `paperDeep` between itself and the stroke.
- **The row OVERFLOWED.** `171 + 171 = 342` inside a **340** content box (350 − 2×2.5 border − 2×2.5 padding), so the
  right segment ran **2 px over the track's own stroke**.
- ⚠️ **And `STORE.switcher.radius` said `10`** — a number that is **not on the board**. Read back off Penpot, the
  board's `switcher · active segment` is **171×33 r16.5** (a full pill).

**Fixed by deriving, not typing.** `STORE_SWITCHER` (in `src/lib/store.ts`, mirroring the existing `LOCALE_PILL`
convention: `inset` + `segmentRadius`) computes **every** number from one padding:
`inset = stroke + pad` → `segmentRadius = radius − inset` → **r14**, `segmentH = h − 2·inset` → **28** (so it is a
pill again, `14 = 28/2`), and `segmentW = (350 − 2·inset − gap)/2` → **168.5**, which with the board's own 3 px gap
fills the content box **exactly**. Both caps are then concentric.

✅ **Proved on the floor device**, not by arithmetic alone: `uiautomator dump` reads the track at `[40,341][686,411]`
and the active segment at `[49,350][360,402]` — an inset of **9 device px on ALL FOUR sides** (5 board px × 1.846),
which is exactly the concentric condition; the Decorations side measures `[366,350][677,402]`, inset 9 on its right.
⚠️ **Before the fix that inset was 9 horizontally and 5 vertically.**

✅ `check:lib` §29 gained **5 checks** (905 total, all green): the nesting rule, the pill rule, the exact width
budget, a **positive control** that the shipped r16.5/171 geometry FAILS both, and one that `store.tsx` really
renders `STORE_SWITCHER` (a literal typed back in would otherwise pass). **Fault-tested three ways, all red** —
hard-coding `segmentRadius: 16.5` (4 red) · `segmentW: 171` (width budget red) · `borderRadius: 16.5 * s` in the
screen (spec check red). `npm run check` green across all suites. **US$0.00.**




## 📍 2026-11-09 (later) — the store's cards: the cash rail, the pill on the border, and bare text where a pill belonged

⚠️ **Three owner findings on ONE screen, all the same shape: the price existed in the catalogue and not on the
glass.** `tsc` cannot see a missing pill; every gate was green through all three.

- **The offerings had no cash rail at all.** `catalogue.ts` said the cash prices *"are the next read"* — and an
  unread price looks exactly like an undecided one. ⚠️ **`EN · 7 Store` and `ZH · 7 商店` both draw TWO pills on
  every card and NAME the item in the layer** (`card · Gold Bar cash` = `$1.99`). Read: **$0.99 · $1.99 · $1.49
  · featured $2.99**, in cents. ⚠️ **The House is the one price on this rail that is DERIVED, not read** — its card
  is drawn OWNED (`card · House owned`) on both boards, so there was nothing to transcribe. **The owner answered
  `SCRUM-229` the same day** (*"Use the rest of the objects cash price vs their points and calculate an
  appropriate value"*): the three singles sit at **404.04 · 402.68 · 402.01 pts/$** → mean **402.9117** →
  `1,200 ÷ 402.9117 = $2.9783` → **`$2.98`**, carrying `cashSource: 'derived'` so it never passes for a
  transcription. ⚠️⚠️ **AND THE DERIVATION EXPOSED THE DEPENDENCE ON `SCRUM-230`:** calibrated on the
  CATALOGUE's *transposed* points the same sum gives **414.1536 pts/$ → $2.90**, so the two pairings differ by
  exactly **8¢**. `$2.98` ships (every other cash price on the rail is the board's, and it is the value that
  survives the swap); `check:lib` recomputes BOTH and asserts the 8¢ delta, so fixing `SCRUM-230` makes them
  converge instead of silently changing the House's price.
- **The featured card's last child sat on its own stroke.** It had `paddingHorizontal` + `paddingTop` and no
  bottom inset. `card · featured` leaves **14 px** under the pill row (row ends 518, card ends 532) — on BOTH
  store boards, and both tabs had the defect.
- **The decorations drew their "buy" figures as bare `<Text>`** while the offerings drew gold pills. Same
  numbers, two treatments, because each block hand-rolled its own row. There is now **one `PricePill`** used 8
  times, at the board's two sizes: small **68×24 r12** gap 5, featured **72/74×30 r15** gap 6 right-aligned.

⚠️⚠️ **AND ONE DEFECT WAS MINE, CAUGHT ONLY BY MEASURING.** The first pass at the pills **overflowed the card**
and the screenshot looked fine. ⚠️ **My own budget gate was arithmetically TRUE and modelled the WRONG BOX** —
it asserted the board's `12 + 68 + 5 + 68 + 12 = 165`, but **RN draws `borderWidth` INSIDE the width**, so the
content box is `165 − 2×2.5 = 160` for 141 of pill. Measured: the right pill sat **18** device px from the border
while its twin sat **27**. Fixed with `card.padH = pad − stroke = 9.5` and the gate now asserts the **border-box**
sum (`2·stroke + 2·padH + 2·pill + gap`). ⚠️ **Eighth sighting of the recurring class**: a check that cannot fail
the right way because it trusts a model instead of the rendering model.

✅ **Measured on `HN…5386`** (`uiautomator dump`, after a fresh Metro bundle — ⚠️ CI-mode Metro served a
STALE bundle first and the numbers did not move; `--clear` + a restart is what made the fix observable): small
card **left 22 / right 23**, gap 9; featured **32 device px** under the pill row (14 board px + 3 stroke).

✅ `check:lib` **905 → 916**, **fault-tested four ways, all red** (cash `199→189` · a featured card losing
`paddingBottom` · `gap 5→8` · `padH 9.5→12`). `npm run check` green, `tsc` clean.

⚠️⚠️ **FOUND AND DELIBERATELY NOT FIXED: the offerings' POINTS pairing is transposed vs both boards.** The
boards say **Gold Bar 800 pts (base 960)** and **Phone 600 pts (base 720)**; this catalogue has `gold_bar` 600 and
`smartphone` 800 — so the app charges **600 for a gold bar and 800 for a phone**. Same class as the decoration price transposition (Door Gods ↔ Lanterns, fixed under `SCRUM-204`), same
cause: a `priceSource: 'derived'` pairing assigned by list position. ⚠️ It is what `purchase_item` charges, so it
needs the catalogue + `seed.sql` + the `offerings_catalog` mirror + a NEW migration + a re-push, plus a product
call — **not a ride along a layout change.** Recorded in `catalogue.ts`; raised as **SCRUM-230**.

**US$0.00** — boards read through the Penpot MCP, device verified over the local Metro loop.


## 📍 2026-11-09 (S80) — the header was see-through, and it was never a Store bug

⚠️ **Owner on glass: *"when i scroll up the Title bar is not opaque so the Store title overlaps with the content."***
He was right about the symptom and the cause was structural, not local.

**Why it happened.** `ScreenHud` is absolutely positioned **above** the `ScrollView` — and it has to be, or it never
receives a tap (the `2026-11-01` defect: a perfect-looking back button that did nothing). ⚠️ It had **no ground of its
own**, so every screen that scrolls let its cards run straight through the title and the back circle. ⚠️ **Nine
screens, not one** — the owner noticed it where he was scrolling.

**The fix** — the owner's second option (keep the title, hide what goes under it), because the first (scroll the header
away) would take the back button with it:
- `ScreenHud` gained an **opt-in `band`**: a full-width, **opaque** strip at `surface.paper`, declared **before** the
  circle and title so it paints under them and over the scroll view. ⚠️ **No `elevation`**: a raised strip would cast a
  shadow line the board does not draw.
- `HUD_BAND_HEIGHT = touch.y + touch.size + 15` — **not a taste call.** Every screen already reserves exactly that at
  the top of its content, so the band's lower edge is where the content begins: it hides everything that scrolls up
  and **never clips the first line at rest** (verified: at scroll 0 the Store's intro sits immediately below it).
- ⚠️ **Opt-in, NOT derived from `tone`**: `preparing.tsx` is a dark `surface.camera` screen that deliberately draws the
  LIGHT hud (*"a paper disc reads on this screen's `surface.camera` background"*), so `light` does not imply paper.
  `capture.tsx` likewise — and it carries a paper `gate` PANEL, so "the file mentions `surface.paper`" is not the test.

✅ **`check:lib` §26 makes the rule DERIVED, not a list**: it reads every screen that renders `<ScreenHud` and requires
`band` on any whose ROOT style (`screen:` / `root:`) is `surface.paper` — **7/7**. A hand-maintained list is what let
the HUD order drift across five screens; this covers the next screen automatically.

⚠️⚠️ **AND MY FIRST DETECTOR PASSED VACUOUSLY.** The `rootIsPaper` regex only matched **multi-line** style objects, and
every paper ground here is written `screen: { flex: 1, backgroundColor: surface.paper },` on **one line** — so it found
**no** paper screens and "no screen is missing a band" was true for the wrong reason. ⚠️ **The positive control caught
it** (ninth sighting of the class); the detector is now brace-balanced AND the check asserts the **denominator**
(`=== 7`), so a detector that stops recognising paper grounds goes red instead of silent.

✅ **Measured on `HN…5386`**: `hud-band` = `[0,0][720,200]` — 200 px = 100 dp × density 2, exactly the content's
`paddingTop`; the title (`[132,102][214,148]`) and back circle sit inside it. Scrolled, the featured card crops cleanly
at the band edge with no bleed-through; at rest nothing is clipped. Profile and History carry the band and show **no**
visible bar — it is the page's own colour.

✅ `check:lib` **920 → 926**, **fault-tested three ways, all red**: Store losing `band` · the band made unconditional
(a cream strip would land on the viewfinder) · the height off by one. `npm run check` green, `tsc` clean, CI green.

**US$0.00.**


## 📍 2026-11-09 (S80, cont.) — SCRUM-204's last criterion, and a citation that pointed at the wrong ticket

**SCRUM-204 is the `equip_decoration` WIRING ticket, not the price transposition.** ⚠️ Seven places in the repo said
"SCRUM-204" while meaning the Door Gods ↔ Lanterns swap — `catalogue.ts` ×2, `checks/run.ts`, two doc lines and the
cost row. ⚠️ **The citation was not invented**: that swap really was fixed *inside 204's comment trail*, which is how
`project-costs.md` attributed it — but read cold, it says the wiring ticket *is* the price ticket, which it is not.
Reworded to *"the decoration price transposition (…, fixed under SCRUM-204)"* everywhere, and the two citations that
**are** correct (`decorations.ts`'s header, the shrine-customisation gate) were left alone. ⚠️ There is still **no
ticket of its own** for that swap — a JQL search for Door Gods / Lanterns / decoration price / transposition returns
only SCRUM-228 and SCRUM-226.

**204's one open acceptance criterion is now met:** *"a read of owned decorations returns quantity and category per
item."* ⚠️ `qty` **was selected and then thrown away** (the old map took `item_code` alone) and the category was never
carried — ⚠️ **and no static type can see either**, because `owned: readonly DecorationCode[]` compiles perfectly while
discarding what it just fetched. `MyDecorations` now carries `items: OwnedDecoration[]` = **`code · qty · category`**,
with `owned` **derived from it** so the two cannot disagree.

⚠️ Two traps built in: the category comes from the **catalogue** (`CATEGORY_BY_CODE`), never from `inventory`, which is
`(user_id, item_code, qty)` — selecting a `category` there would fail at runtime on a column that does not exist; and
**composed SKUs are excluded**, so `festive_set` (a bundle, `purchase_item` never writes a row for it) can never read
as an altarpiece you own.

✅ `check:lib` **926 → 931**, fault-tested three ways, all red: the select dropping `qty` again · asking `inventory`
for a `category` · removing the composed-SKU guard. Verified on glass that Home still loads and the shrine's read
returns. **US$0.00.**



## 📍 2026-11-09 (S80, cont.) — SCRUM-230: the Gold Bar / Phone point prices were transposed, and now they are not

⚠️ **Owner: *"yes you should do 230 and fix that as well"*** — so the fourth price defect of the week is closed.

**THE DEFECT.** `catalogue.ts` paired `gold_bar` with **600** (base 720) and `smartphone` with **800** (base 960).
Both boards say the opposite, in EN and ZH, **in layer names that state their own item**:
`card · Gold Bar points` = **800** · `card · Phone points` = **600** (`ZH · 7 商店`: 金条 800 / 手机 600).
⚠️ So a player paid **600 for the more valuable item and 800 for the less** — 200 points each way, in the wrong
direction — and it survived because the pairing was assigned by **list position** under a `priceSource: 'derived'`
that said it *"still needs a PM confirmation"* and never got one.

**FOUR PLACES HAD TO MOVE TOGETHER** — points are what `purchase_item` charges, and a client/server disagreement
would mean the card says 800 while the server bills 600:
1. `src/domain/catalogue.ts` — the swap (+ the PROVENANCE block, which asked the question the board has now answered).
2. `supabase/seed.sql` — the mirror rows **and its own `base_value` self-check** (720/960 → 960/720), which would
   otherwise have failed the next `db reset`.
3. **A NEW migration** `20261109163000_offering_price_swap.sql` — an applied one is never edited — then
   `npx supabase db push --yes`. ⚠️ **A fresh worktree has no `supabase/.temp`, so every remote command dies with
   *"Cannot find project ref"*;** copied from the vault first, then `migration list` **read before pushing** (it was
   aligned — the new file was the ONLY pending one).
4. The Store's gates — `BOARD_OFFERING_POINTS` already held the board's pairing, and ⚠️ **the tolerance that let it
   pass while the defect was live is now GONE**: it asserts **zero drift**, so a re-transposition fails immediately.

✅ **The House's $2.98 needed no change** — and that is the gate doing its job: it recomputes the price from BOTH
pairings, so the **8¢ gap it asserted yesterday flipped to "identical"** on its own. `boardRate === catalogueRate`
is now an assertion, not a hope.

✅ **VERIFIED IN THREE PLACES, not one.** `check:lib` **931 green** (the `pointsPrice(gold_bar) === '800'` assertion
moved with it); **hosted rows read back** with a read-only SQL query — `gold_bar 800/base 960 · smartphone
600/base 720`, `base_value` following because it is a GENERATED column; **on glass** (`HN…5386`) the cards now
read **Gold Bar `base 960 · $1.99 · 800 pts`** and **Smartphone `base 720 · $1.49 · 600 pts`**.
⚠️ An **anon PostgREST** read of `offerings_catalog` answers `[]` — that is RLS, **not** an empty table; do not read
it as "the push did nothing".

⚠️ **And `cashPrice` deliberately did NOT move** — the cash rail is a separate pairing and it was already right.

**US$0.00.**
## 📍 2026-11-09 (S80, cont.) — the right-hand door god is MIRRORED

⚠️ **Owner: *"The right one is mirrored"*** — a request, and I checked first: **nothing in the code mirrored anything**
(`scaleX`/`transform` appeared nowhere in the decor path), and a pixel comparison of the two sides from the shrine
screenshot showed them **identical**. So both sides were drawing the *same* leaf, which is wrong for a 門神 pair —
they are **matching but opposite** (weapon on opposite sides, matched faces).

**WHAT SHIPPED**
· `MIRRORED_SLOTS` in `decorate.ts` — **data, not a `slot === 'side_right'` test buried in the renderer**, so a gate can
assert it. `side_right` is the only slot with a partner; ⚠️ the top corners hold the same **symmetric** lantern, so they
must NOT flip.
· `drawPlan` marks each piece `mirror: true|false`.
· `decor-layer.tsx` flips the **art** (`scaleX: -1` on an inner wrapper), ⚠️ **not the box**: flipping the pressable's
own rect would make the hit area and the drawing two things that can drift, and the rect is the board's measurement.

✅ `check:lib` **938 → 940**, fault-tested **both ways**: nothing mirroring reports
*"side_left:mirror=false side_right:mirror=false"* and a blanket flip reports *"side_left:mirror=true"* **plus** the
lantern guard — each red, then green on restore.

⚠️ **Verified on glass**, not by assertion: the crop of both sides now shows the spear running the other way on the
right. ⚠️ The preview used to see it was again a **temporary client override** (no rows written to the account) and is
**reverted** — `git status` shows only the three real files.

✅ **ACCEPTED AS TEMPORARY — owner, 2026-11-09: *"For now this is fine. but mark it down."*** It is marked in
**`follow-up-items.md`** under `SCRUM-226` as three bullets: the pair has no top piece · the card motif's third leaf is
deleted (and its right leaf is now plainer, because that drifted body *was* its robe) · the altar draws one ported,
**stretched**, mirrored leaf per side. ⚠️ **The trap that mark records:** the mirror is a **flip**, so if two genuinely
different drawings are ever generated, `side_right`'s `mirror` flag must be turned off **in the same commit** — the gate
asserts the flag, not the art underneath it.

**US$0.00.**


## 📍 2026-11-09 (S80, cont.) — door gods render ONE leaf per side on the shrine

⚠️ **Owner, after eyeballing the shrine: *"door gods should be 1 per side not 2 per side"*** — and the render he was
looking at showed **four** door gods with their spears crossing.

**WHY IT HAPPENED.** `MOTIFS.door_gods` is the **store card's illustration** — `DOORGODS`, **85.1 × 72, two leaves side
by side**. A side slot's art rect is **41 × 160**, and `artVariantFor` gave the couplets a `'scroll'`, the lanterns a
`'single'`… and **door gods nothing**, so each side stretched the PAIR into the strip. ⚠️ **Same defect the couplets had
before `COUPLEt_SCROLL`** — the lesson is already in this file: *a slot needs its own object drawing, chosen by SLOT*.

**THE FIX.** `DOORGOD_LEAF` — the **left leaf of `DOORGODS`**, re-based to its own **22.4 × 56.3** frame box, carrying
its own spear. **Ported, not redrawn**, so the altar and the card cannot disagree about the figure. `artVariantFor` now
returns `'leaf'` for `door_gods`, and `ArtVariant` gained the member.

⚠️ **I rendered the leaf on its own before wiring it** (throwaway SVG from its own numbers → ImageMagick), then rendered
the **shrine** through the real path. Both looked right; the shrine now shows exactly two door gods, one a side.

⚠️ Still **stretched** into the slot's 41 × 160 — that rect is the design's own shape. A leaf **drawn at** 41 × 160, and
whether the right side should be a **mirror**, is SCRUM-226's generated art.

✅ `check:lib` **934 → 938**, fault-tested: deleting the variant reports
*"side_left:pair-motif side_right:pair-motif"* and turns **two** checks red (the plan, and the guard).

⚠️ **The preview was a temporary client override** — `readMyDecorations` pretended the door gods were owned and equipped
rather than writing rows to the owner's account (they own none; 1,200 pts). **Reverted and verified** (`git status` shows
only the three real files). **US$0.00.**


## 📍 2026-11-09 (S80, cont.) — the door gods motif's THIRD leaf deleted

⚠️ **Owner: *"The door gods object has 3 objects it should only have 2, the 2 from the left. the 3rd should be
removed."*** — the drawing, not the slot map (that was the previous fix).

**WHAT IT WAS.** `DOORGODS` carried a **third panel's** robe (`x 70.5 w 14.6`) and gold torso (`x 67.7 w 12.3`).
At the trio's **32.5 pitch** that is a third leaf, and its FRAME falls outside the **85.1** box — so it was clipped
mid-shape and drew as a **red-and-gold block floating beside the pair**. ⚠️ The last ghost of the trio assumption
`SCRUM-228` reversed an hour earlier.

⚠️ **I rendered the motif before cutting, and that is what identified the shapes** — a throwaway SVG built from the
motif's own numbers, rasterised with ImageMagick (`convert`/`magick` are on this box; there is **no** cairosvg, and
`sprite-render.ts` is about the burnt offering, not motifs). ⚠️ **Without a picture this would have been guesswork**:
ten of the twelve shapes are inside the two leaves, and the two that are not are exactly the stray object.

**THE TRADE-OFF, stated plainly:** the removed block WAS the right leaf's robe, so that leaf now keeps its frame,
cinnabar border, head and face disc but no robe — **the pair is asymmetric** (visible at card size on
`HN…5386`). ⚠️ Symmetric art is `SCRUM-226`'s generated pair; a one-edit stopgap would be to mirror the left
leaf's robe/gold into the right instead of deleting them. Recorded, not assumed.

✅ `check:lib` **932 → 934**, and the assertion reads the **art data**, not the comment: nothing in `DOORGODS` may end
past the second leaf (`x + w ≤ 60.6`, with a length guard so `Math.max([])` cannot pass vacuously). Fault-tested —
restoring the two shapes reports *"12 shapes · furthest right edge 85.1"* and goes **red**.

**US$0.00.**

## 📍 2026-11-09 (S80, cont.) — SCRUM-228 answered: **Door Gods are a PAIR, left and right, no top piece**
## 📍 2026-11-09 (S80, cont.) — SCRUM-228 answered: **Door Gods are a PAIR, left and right, no top piece**

⚠️ **Owner, verbatim: *"No door god is a left right only, no top"*** — the ticket's **option A**.

⚠️ **This is a DELIBERATE REVERSAL, and the record says so.** The door gods' three slots were the **one inference**
in `SET_SLOTS`: the owner's earlier *"The door Gods is also a trio one"* was the only evidence and no board draws them
on an altar. ⚠️ The consequence on glass was already filed as a defect (SCRUM-226's render evidence): two **PORTRAIT**
panels stretched into the **162 × 46** 横批 band read as a squashed card, with the pair's red block floating beside
them. A 门神 flanks a doorway; no traditional 横批 carries them.

**WHAT CHANGED**
· `SET_SLOTS.door_gods` → **`['side_left', 'side_right']`** (was `top_middle` + both sides) — so door gods now draw
exactly like the lanterns, and **`top_middle` is the couplets' 横批 alone**.
· ⚠️ **THE CHIP COMES BACK.** Because door gods no longer run through the chip's band, `chipBandClear` shows the chip
on a door-gods altar — before this, a set with no business in that band was **removing the only way in**.
· ✅ `check:lib` **931 → 932**, and the assertion IS the record: a future reader who "restores" the trio is
contradicted by the gate rather than silently obeyed. Fault-tested — re-adding `top_middle` turns **both** new checks
red (the pair, and the chip staying visible).
· `SCRUM-226` narrows from a **trio** to **two door-leaf drawings**; `SCRUM-227` (user-written couplet text) loses its
"does a door god own this band?" pre-question.
· ⚠️ `follow-up-items.md` **no longer claims the borrowed banner is approved** — it said the top-middle reuse was
"approved as temporary", which is now simply wrong.

⚠️ **`top_middle` STILL serves two categories** (a `top` slot, but the couplets are a `side` set) — that follow-up
stands, only narrower: it is the last set in the wrong category for that band.

**US$0.00.**




## 📍 2026-11-15 (S80, cont.) — PR #88's red check was the SDK patch drift, not the diff

⚠️ **`App checks (typecheck · expo-doctor)` went red on a PR whose `tsc`, `check:lib` (967) and `check:copy` (19) all passed** — the one failing step was **`npx expo-doctor`**, reporting *"Check that packages match versions required by installed Expo SDK"*: expected `expo ~57.0.33` · `expo-constants ~57.0.24` · `expo-linking ~57.0.14` · `expo-router ~57.0.31` · `expo-sqlite ~57.0.5`, installed `.32` / `.23` / `.13` / `.30` / `.4`. ⚠️ **That is exactly SCRUM-120's trap**: Expo published patches, so **nothing in PR #88's diff was at fault**.

**THE FIX** — `npx expo install --fix` in the PR's own worktree (`3b2cf`), then commit the lockfile. ⚠️ **`expo-constants` keeps `~57.0.20` in `package.json` on purpose**: that range already admits **57.0.24**, so `expo install --fix` leaves the RANGE alone while the **lockfile** pins the patched version — expo-doctor compares the **installed** version, not the range. Do not "tidy" it into a range bump for symmetry.

✅ **Proof**: `expo-doctor` **21/21** · `npx tsc --noEmit` **0** · `check:lib` **967** · `check:copy` **19** · `npm run check` **0** · **CI run 43692377780 green on both jobs** (`d976015`).

⚠️ **Read the failing STEP, not the job name** — the job is called *"typecheck · expo-doctor"* and only one of the two was red. `gh run view <run> --job <id> --log | grep -F '\tExpo doctor\t'` gets to the answer in one command; the check-run annotation only says *"Process completed with exit code 1"*.

**US$0.00.**

---

## Moved from `next-ai-context.md` 2026-12-30 (60 KB `check:docs` ceiling — rebase card `t_aafbbfaa`, PR #178)

Section 3 of the live file — the 2026-11-29 review and Sprint 4 — moved here verbatim.
Nothing was deleted.

## 3 · The 2026-11-29 review, and Sprint 4

A full code · document · **penetration** · compliance review ran on 2026-11-29 and filed **23 tickets —
SCRUM-245 … SCRUM-267** (register F1–F22; F18 was recorded but not ticketed). **One ticket was
withdrawn**: SCRUM-255, re-measured with no defect found (record §11). Ticket status is read from Jira.
The record is **[[review-2026-11-29]]** (coverage log · verified-clean tables · the register); the
sections that carry each closing proof are §14 (SCRUM-262 to SCRUM-265) · §15 (SCRUM-256) · §16
(SCRUM-250) · §17 (SCRUM-252, SCRUM-259, SCRUM-253) · §18 (SCRUM-251) · §22 (SCRUM-247) · §23
(SCRUM-246) · §25 (SCRUM-249) · §26 (SCRUM-267) · §27 (SCRUM-258, SCRUM-266).

**Sprint 4** (`SCRUM Sprint 4`, 2026-11-29 → 2026-12-16) carried 14 review tickets: SCRUM-246,
SCRUM-247, SCRUM-249, SCRUM-250, SCRUM-251, SCRUM-253, SCRUM-254, SCRUM-257, SCRUM-258, SCRUM-259,
SCRUM-260, SCRUM-261, SCRUM-266 and SCRUM-267.

⚠️ **Correction (2026-12-26): the first count in this section was wrong.** It read "23 findings" and
then "17 closed + 1 withdrawn + 13 open", which did not match the register. The review filed 23
tickets; SCRUM-255 was withdrawn; ticket status comes from Jira, never from a summary. The correction
that matters most is below: **SCRUM-245 was NOT closed on 2026-11-29 — the count above was wrong.** The
review converted five of the six leak sites, but the merged commit (`9f0e2bf`) never carried the
sixth (`weekly-roll`'s RPC error) **and no gate existed to notice** — the raw-error leak survived on
`main` for a month until Sprint 5 re-filed it. A review claim without a gate is a claim that rots.
Now actually closed: the fix, the `check:lib` §36 leak-class gate (fault-tested red → green), and a
live A/B fault test on the local stack (a real Postgres `22007` leaked from the old code and was
sanitised by the new one). See [[follow-up-items]] §3 and the branch `cline/245-raw-errors`.

**`251` closed 2026-11-30.** The service landed on 2026-11-29 (INSERT revoked, `record_consent()` the
only writer); the **UI half** landed the next day — onboarding asks doc 13 §5's notice and calls
`recordConsent()` for every kind it asks about, and Settings can **withdraw** analytics as its own
append-only row. `check:lib` §34 gained a **presence** check (a real caller exists), because the old
absence check passed for a day on a feature that did not exist. **Proven on glass the same day**
(`HN…5386`, Expo Go over Metro 8084): the notice renders EN + 中文, granting made Settings read
**On** from the server, and withdrawing then re-entering Settings read **Off** — a fresh
`readConsent()`, not a local flag.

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

**Sprint 4** (`SCRUM Sprint 4`, 2026-11-29 → 2026-12-16) carried 14 tickets — the list is at the top of §3.

⚠️ **PR #99 carries three commits and one of them is not review work:** `9f0e2bf` (the review's
52 files) · `fa23b4f` (251's UI half) · `95fd0fe` (`chore(deps)` — the 8 Expo SDK 57 packages
`expo-doctor` flags, one **patch** behind). That third commit exists because `App checks` went red on
an untouched `package.json`/lockfile: the `SCRUM-120` treadmill, not a defect in the PR. ⚠️ **And it
taught a new trap** — see `AGENTS.md` → the worktree's `expo install --check` lies (its `node_modules`
is a Deno-cached tree, so it named `react-dom` while CI named eight Expo packages). Read the failing
job's log; it is the only source of truth about what CI sees.

---
