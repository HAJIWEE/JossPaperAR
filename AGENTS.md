This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## 🚦 Read this first — the Jira sprint rule

> **If you are working on a ticket, that ticket MUST be in the current sprint.**
>
> Run this **before you start work, and again before you finish**:
>
> ```bash
> # 1. which tickets are in flight but NOT in the sprint? — THIS must return nothing
> # ⚠️ `AND issuetype != Subtask` is REQUIRED — see the trap under "Anything worked on" below.
> jql: project = SCRUM AND sprint is EMPTY AND statusCategory = "In Progress" AND issuetype != Subtask
>
> # 2. and confirm your own ticket is actually in the sprint
> jql: key = <ISSUE-KEY>   → field customfield_10020
> ```
>
> To put it there: read the current sprint id from `jql: project = SCRUM AND sprint IN
> openSprints()` (**never hard-code the id — it changes every sprint**), then
> `editJiraIssue { "customfield_10020": <id> }`, then **read it back** — the sprint field is
> not echoed on every response, so a write that "succeeded" is not proof.
>
> **Resuming a backlog ticket counts as starting work** — move it into the sprint in the same
> action. It is not only for tickets you create.
>
> ⚠️ **Do not drag the whole backlog into the sprint.** A `To Do` ticket you are *not*
> working on belongs in the backlog — that is what a backlog is. The rule is about work in
> flight, not about emptying the queue. Only `In Progress` / `In Review` (and PM actions
> you have actually started) must be in the sprint.

Full detail, the reasoning, and the three real cases this caught: **Project rules → "Anything worked on is in the sprint"** below.

## Project rules (JossPaperAR)

This project's source of truth for decisions is **Jira** (`hajiwee9411.atlassian.net`, project `SCRUM`) — not the repo, not prose.

### PM decisions go to Jira — never just to a comment or a doc

**When a decision requires the PM (stakeholder), open a Jira ticket for it. Do not leave it as a PR comment, an ADR left in `Proposed`, or a line in a hand-off doc.**

Steps:

1. **Create a `Task`** in project `SCRUM` (issue type id `10003`).
2. **Prefix the summary with `🎯 Decide:`** (house convention for decision tickets — see SCRUM-59/60/61/62). Name the decision, not the work.
3. **Explain the context in the description** — enough that the PM can decide *without reading the repo*: what is already settled, what is genuinely open, why it needs a human (vs an engineering trade-off), the options with their consequences, what it blocks, and what happens if it is deferred.
4. **Add it to the active sprint.** Sprint field is `customfield_10020`. ⚠️ **Read the id every time — never carry it forward.** For reference only, as of **2026-10-16** the active sprint is **id 34 = `SCRUM Sprint 2`** (2026-10-12 → 2026-10-29). ⚠️ **This line used to read *"id 1 = SCRUM Sprint 1 (2026-10-02 → 2026-10-16)"* and was still being believed a sprint later — an id that pointed at a CLOSED sprint.** Read it via `jql: project = SCRUM AND sprint IN openSprints()` with field `customfield_10020`, and **do not assume a newly created issue is in the sprint** (it is not; set it explicitly and confirm with a read-back).
5. Label it `decision` (plus `pm-action`, and a domain label such as `adr-008` / `economy` / `cultural`).

**Why:** a decision that lives only in a PR description is invisible to the PM's workflow and will not be answered. An ADR stuck at 🟡 Proposed is a decision recorded as unmade — the ticket is what converts it.

**Corollary:** when a decision is genuinely the PM's, **do not mark the deliverable `Done`** on the strength of your own recommendation — park the build ticket in `In Review` and let the decision ticket carry the open question.

### Anything worked on is in the sprint — no exceptions

**A ticket you are actively working on must be in the active sprint.** Moving a ticket to `In Progress` / `In Review` while leaving it in the backlog hides the work from the sprint board and makes the board lie about what is happening.

This is **not** only for tickets you create. **When you RESUME a backlog ticket, move it into the sprint in the same action that starts the work** — resuming is what puts it in flight, and in-flight means in the sprint.

```bash
# 1. read the CURRENT sprint id — never hard-code it, it changes every sprint
jql: project = SCRUM AND sprint IN openSprints()   → field customfield_10020

# 2. put the ticket in it — BEFORE you start working
editJiraIssue: { "customfield_10020": <id> }

# 3. read it back — the sprint field is not echoed on every response
jql: key = <ISSUE-KEY>   → field customfield_10020

# 4. before ending a session that changed any status, this MUST come back empty
# ⚠️ `AND issuetype != Subtask` is REQUIRED — see the trap directly below.
jql: project = SCRUM AND sprint is EMPTY AND statusCategory = "In Progress" AND issuetype != Subtask
```

⚠️⚠️ **THE TRAP: sub-tasks are invisible to the `sprint` predicate.** `sprint is EMPTY` returns a **sub-task even when its sprint field is set**. Measured **2026-10-31**: `SCRUM-162` is a `Subtask`, `customfield_10020 → { id: 67, "SCRUM Sprint 3", active }`, and the **un-scoped** query still returned it. With this project now carrying **47 sub-tasks**, that means the gate **cries wolf on every in-flight sub-task** — the exact failure mode the paragraph below is about.

⚠️ **So scope it with `AND issuetype != Subtask`, and when you need a sub-task's sprint, read the field** — `JIRA_GET_ISSUE → customfield_10020` — **never the JQL.** (Same root cause as the sibling trap: `jql: sprint = "X"` returns **only top-level issues**, so counting a sprint with JQL under-reports by exactly its sub-tasks.)

⚠️ **Step 4 is the one that matters**, and the `statusCategory = "In Progress"` filter is deliberate. Widening it to `statusCategory != "Done"` returns **the entire backlog** — SCRUM-4, 5, 12, 13, 47, 49, 50, 51 and more — which is a *correct* backlog, not a failure. A gate that cries wolf is worse than no gate: an agent following "this must return nothing" would either drag every `To Do` ticket into the sprint or learn to ignore the check. **Scope the audit to work in flight.**

Three real cases the audit caught on 2026-10-05: **SCRUM-53** (moved to `In Progress`, left in the backlog), **SCRUM-56** (`In Progress` since 2026-10-03 and never once in a sprint — **two days of real work invisible on the board**), and **SCRUM-52** (the device — a purchase actively in flight, still sitting in the backlog; caught by eye rather than by the `In Progress` filter, which is why step 2 — confirm your *own* ticket — matters too).

**Why it matters:** the sprint board is the PM's only honest view of the work. A ticket in the backlog and a ticket in the sprint are different claims about priority, and the board is where the PM looks to see what is actually moving.

### ⚠️ Reading Jira: only **single-clause** JQL is trustworthy

**Measured 2026-11-09.** The Jira connector **silently mangles compound JQL** — both of these look like
successful queries, and both return the wrong set:

| you write | it returns |
|---|---|
| `parent in (SCRUM-1, SCRUM-2, …)` | **the parents themselves**, as if they were the children |
| `issuetype = Subtask` | plain **Tasks** alongside subtasks |

✅ Exact and trustworthy: `parent = SCRUM-X` · `status = "To Do"` · key ranges
(`key > SCRUM-72 AND key < SCRUM-154`).

⚠️ **So a board roll-up is a per-ticket sweep, not one clever query** — the 2026-11-09 audit of every
`To Do` ticket took **37 individual `parent = X` checks**. ⚠️ **The response envelope runs ~700 characters
per issue, so a 30-issue result truncates mid-list**; page it with key ranges rather than trusting a long
result to be complete.

⚠️ **And never batch a read-back in parallel with the write it verifies.** A `GET` issued in the same
parallel call as a transition **races it** and reports the *old* status — `SCRUM-151` read back
`In Progress` one call after its transition had succeeded, which reads exactly like a failed write.
Read back **sequenced**, and only then record the outcome.

### ⚠️ WRITING Jira: a comment carrying CODE FORMATTING is rejected (502 → Cloudflare 403)

**Measured 2026-11-30 on `SCRUM-259`** — and the same failure cost a previous session three attempts, recorded in
`review-2026-11-29.md` §17 as an unexplained "Jira write lost". It is **not** length and **not** rate limiting:

| body | result |
|---|---|
| long, with fenced code blocks | **HTTP 502** from the connector proxy, wrapping a **Cloudflare `403 Attention Required!`** |
| long, with inline `` `backticks` `` | **same 502 / 403** |
| plain paragraph, no backticks | ✅ **posted first try** |
| same length, newline bullets, no backticks | ✅ posted |

⚠️ **So post Jira prose PLAIN.** Evidence that wants formatting — `curl` output, SQL, diffs — goes in **`- ` bullets
and plain lines, never a code fence**. The pretty version belongs in the repo, where it is versioned anyway.
⚠️ A `502` here is **not** "the ticket is locked" and **not** "retry later" — retrying the same body fails the same
way. Re-send it plain.

### Branching and merging

- Work on a **`cline/<id>` branch in a worktree**, then **open a PR into `main`**. Never push to `main` directly; never merge without being asked.
- ⚠️ **Open PRs with the GitHub MCP server (`createPullRequest`) — never the `gh` CLI.** `git push` and `gh` authenticate through **different stores**: git uses the `kwallet6` helper (KWallet), while `gh` holds a **fine-grained PAT in its own keyring** (`~/.config/gh/hosts.yml`; there is no `GH_TOKEN` in the env). That PAT is **read-only on this repo** — `gh api /repos/HAJIWEE/JossPaperAR --jq .permissions` answers `{"pull":true,"push":false,…}` — so `gh pr create` fails with **`403 Resource not accessible by personal access token (createPullRequest)`** *even though the push just succeeded*. **Do not go and "fix token permissions": that is the wrong diagnosis and a wasted round-trip.** Read PRs, CI and checks through the MCP too, for the same reason. *(Measured 2026-10-08, opening PR #28 — see `handover-prompt.md` §6 traps 18–19.)*
- `git commit` **hangs** in an agent shell (GPG signing waits on pinentry with no TTY). Commit with `-c commit.gpgsign=false`. Unsigned AI-session commits are accepted (`CONTRIBUTING.md` § Commits) — do not re-raise it.
- Worktrees share one `main` checkout, so `git checkout main` fails in a sibling worktree. Verify the merged state with `git merge-base --is-ancestor <local-branch> origin/main` — **not** `origin/<branch>`, because `git fetch --prune` deletes those refs *after* a merge and `--is-ancestor` then reports a misleading "not merged".
- Every applied migration is permanent: **never edit an applied migration** — add a new version number.

### ⚠️ A worktree has NO gitignored files — borrow the environment before testing on glass

**A worktree inherits the *commit*, not the *environment*.** Both secrets files are gitignored
(`.gitignore:8`), so a fresh `cline/<id>` worktree has **neither** — and ⚠️ **`git status` stays
perfectly clean**, which is exactly why this is easy to miss for a whole session:

| file | holds | needed by |
|---|---|---|
| `.env` | `EXPO_PUBLIC_SUPABASE_URL` · `…_ANON_KEY` | the app — Metro inlines them **at bundle time** |
| `supabase/functions/.env` | **`FAL_KEY`** | the orchestrator's Path C call |

**Before ANY device or emulator run, copy both from `main`.** The main checkout is the **Obsidian
vault**, and the worktree itself says where: `cat .git` → `gitdir: …/Projects/JossPaperAR/.git/worktrees/<name>`.

```bash
V="/home/gweejiahan/Documents/Obsidian Vault/Projects/JossPaperAR"
cp "$V/.env" .env
cp "$V/supabase/functions/.env" supabase/functions/.env
# ⚠️ verify by SIZE, not by presence — see the trap below
wc -c .env supabase/functions/.env        # ≈935 and ≈2260; a ~19-byte file is a STUB
awk -F= '/^FAL_KEY=/{print "FAL_KEY value length: " length($2)}' supabase/functions/.env  # ≈72
```

⚠️ **AND A THIRD gitignored THING A WORKTREE LACKS: `supabase/.temp/`.** It holds the `link` state (`project-ref`, `pooler-url`, `linked-project.json`) under `supabase/.gitignore:3`, so without it every remote command dies with **`Cannot find project ref. Have you run supabase link?`** — which reads as "this repo was never linked" rather than "this worktree is missing a file". ⚠️ **The main checkout IS linked; copy the state instead of re-linking:**

```bash
V="/home/gweejiahan/Documents/Obsidian Vault/Projects/JossPaperAR"
cp -r "$V/supabase/.temp" supabase/.temp
npx supabase migration list          # now answers with real remote versions
```

⚠️ **Read that list before `db push`.** Measured 2026-10-31: the worktree was **two** migrations behind, not one — `20261024160000_stale_job_sweep` (SCRUM-126) had been committed weeks earlier and **never pushed**, alongside the session's own new file. `db push` applies pending migrations **in order**, so it took both; applying only your own is not an option it offers.

⚠️ **THE TRAP THAT MAKES THIS EXPENSIVE: a stub is worse than an absence.** Measured 2026-10-17
(S59): the worktree's `supabase/functions/.env` was **19 bytes with a 10-character `FAL_KEY` value**,
while the vault's is **2,260 bytes with a 72-character key**. `ls` succeeds, the variable *looks*
set, and the orchestrator fails at **step 4** — *"FAL_KEY is not set"*, from `falKey()` in
`supabase/functions/_shared/env.ts` — which reads as a missing secret rather than a stubbed one. It
took a byte-size comparison against `main` to see it. ⚠️ **So: check sizes.**

⚠️ **Never commit either file** — `git check-ignore -v .env supabase/functions/.env` proves they are
ignored, and it is also the only evidence that matters: ⚠️ **a clean `git status` is NOT evidence
they exist.**

⚠️ **Companion trap, same run — the LOCAL STACK CANNOT FINISH PATH C.** `createSignedUrl` returns
the orchestrator's own base URL, which inside `supabase start` is **`http://kong:8000/...`** — a
Docker-internal hostname the public internet cannot resolve, so **fal.ai answers
`422 file_download_error`**. (That failure is the one consolation: it stops *before* the provider, so
`cost_micros` stays NULL and **nothing is charged**.) **A generation run must target the HOSTED
project**; the local stack is for schema · RLS · storage work. Point the app at hosted by putting the
hosted URL in `.env`, then ⚠️ **restart Metro** — `EXPO_PUBLIC_*` is inlined at bundle time, so a
running dev server keeps serving the old value.

⚠️ **And revert `tsconfig.json` after any Metro run.** Expo's dev server **rewrites it on boot**
(drops `.expo/types/**` and `expo-env.d.ts` from `include`). It is not a change you made; do not
commit it.

### Spend within the approved budget without asking

**You do not need to ask before spending fal.ai credit, as long as the spend stays inside the approved budget.**

* **Approved:** US$10–20 for the AI work; **US$5.43 spent** as of 2026-10-18 (≈ S$6.96 at the Mastercard rate 1.2808 — reconciled row-by-row in `project-costs.md`). The full Path C pipeline is ≈ **US$0.091/run** — identify $0.01 + generate $0.08 + **cutout $0.001** (stage ④, ADR-002 Amendment 2). *Re-derive this figure from `project-costs.md` rather than trusting this line — it goes stale silently.*
* **In scope without asking:** any number of verification runs that keep the total **under US$20**.
* **Still ask first:** anything that would take the total **over US$20**, a new service or subscription, or a purchase of physical hardware.
* **Always:** log the spend in `project-costs.md` (SGD @ the Mastercard rate, with the USD figure and the derivation inline) and say what it bought. A $0.00 line beats an absent one.

Rationale: the ceiling exists so an unmetered bill cannot surprise us (doc 10 §6), not to require a round-trip before every $0.091 run. The stop-rule already bounds the *global* spend per day (`app_config.daily_ai_budget_micros`).

### Docs are part of "done"

Ship the docs with the work, not after: doc 19 §12.x · `next-ai-context.md` · `follow-up-items.md` (move closed items to `completed-work-archive.md`) · `project-costs.md` (SGD, Mastercard rate or a marked placeholder) · and a **Jira comment** on the ticket.

### Prove it with a real call

A check that cannot fail is not a check. **Fault-test every new gate by breaking it once and confirming it goes red**, and re-derive any figure you record from its inputs rather than copying a total forward. Record what you actually spent — a $0.00 line beats an absent one.

### Command set

```bash
npm run check            # full local gate suite (typecheck · tokens · domain · pathc · sql · adrs · contrast · responsive · libs)
npm run check:adrs       # ADR register ↔ files (status agreement)
npm run check:db         # SQL tests (needs docker + supabase/.temp/pooler-url)
npm run check:clanapi    # the clan client↔server CONTRACT (needs `npx supabase start`)
npm run check:budget     # live AI-budget stop-rule proof — free by default
npm run check:doctor     # expo-doctor (21 checks) — ⚠️ NEEDS THE NETWORK, so it is NOT part of `npm run check`
npx supabase start                                            # local stack — applies the migrations FROM THE FILES, no account/link needed
bash supabase/checks/run-sql-tests.sh \
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres"   # the whole supabase/tests/ suite against that local Postgres
npx supabase migration list   # expect 24/24, no drift (⚠️ local NOW has 24 files — the "12/12" this line long claimed went stale)
npx supabase db push --yes
npx tsc --noEmit
```

**Known traps:** no local `psql` and no `supabase query` subcommand — to run SQL, add a migration file, `db push`, then delete it and `migration repair --status reverted <version>` or remote history drifts. `app_config` is a kill switch — any script that writes it must restore it from an `EXIT` trap. The Storage bulk-delete `{"prefixes":[…]}` answers `200` and deletes nothing; delete objects **by path**. A Path C generation is ≈ **US$0.091** — check the budget before spending.

⚠️ **`npm run check` structurally cannot see the CI failure you are most likely to hit.** `expo-doctor` compares the installed packages against the **latest patch for the SDK — a target Expo keeps moving** — so an **untouched repo goes red**. Symptom: *"Check that packages match versions required by installed Expo SDK — expected `~57.0.x`, found an older patch"*, with **no dependency change to explain it**. Measured 2026-10-16: PR #48's `App checks` failed while `package.json` · `package-lock.json` · `app.json` were **byte-identical to `main`**, and the same check had **passed the day before**.

✅ **Remedy — two commands, no investigation:** `npx expo install --fix`, commit the lockfile, confirm with `npm run check:doctor`. ⚠️ **Run `npm run check:doctor` BEFORE pushing** — it is deliberately **not** in `npm run check`, because it needs the **network** and the suite must stay usable offline (same reason `check:db` needs docker and `check:clanapi` needs `supabase start`).

⚠️⚠️ **AND IN A WORKTREE THE LOCAL CHECK LIES — ITS `node_modules` IS A DENO-CACHED TREE (measured 2026-11-30, PR #99).**
`npx expo install --check` reported **`react-dom` 19.3.1 → 19.2.3**, while CI's `expo-doctor` reported **eight
different Expo packages** one patch behind. Both are "the same check" and only one is about the repo: the worktree's
tree comes from Metro's Deno cache (`node_modules/.deno/…`), **not** from `package-lock.json`, which is what `npm ci`
builds on CI. ✅ **Read the FAILING JOB'S LOG first** — the read-only `gh` token *can* read Actions logs even though it
cannot write: `gh api repos/<owner>/<repo>/actions/jobs/<job-id>/logs --allow-escape-sequences` (the job id is on the
check run). Then `npx expo install` **exactly the packages it named**, so ranges and lockfile move together.
⚠️ A local `expo install --fix` would have "fixed" a package CI never mentioned and left the eight it did.

⚠️⚠️ **ON A LOCAL MACHINE THE DOCTOR MAY ALSO REPORT THREE "Unexpected error" CHECKS — THEY ARE LOCAL NOISE, NOT CI (measured 2026-11-08, S79e).**
Locally it can print —
`npm explain @expo/vector-icons|@unimodules/core|expo-cli --json exited with a non-zero code` — and exit **1**.
⚠️ **Those packages are CORRECTLY ABSENT:** `npm explain` exits 1 for a package that is not in the tree
(*"No dependencies found matching X"*), and expo-doctor counts that as a failed check. ⚠️ **Measured on 1.21.6
AND 1.20.0, so pinning the doctor does not fix it** — do not "fix" it by installing the packages, and do not
chase it. ✅ **CI never sees them: the same commit that was red went GREEN with only the SDK patches bumped**, so
`App checks` fails in CI for the SDK-version reason and nothing else.
✅ **So the check that matters is the SDK-version one** — *"packages match versions required by installed Expo
SDK"* — and that one is real: a newer Expo patch makes an untouched repo red, and `npx expo install --fix` is
the remedy. ⚠️ **Read a red `App checks` by NAME, not by count**: locally the count includes three failures CI
does not have.

⚠️ **And never read its exit code through a pipe.** `npx expo-doctor | tail -40` reports **`tail`'s** status, so a genuine failure reads as `EXIT: 0` — measured, and it is exactly how a broken gate would ship unnoticed. This is the **second** occurrence of the class (`48f0865`, *"refresh package-lock so installed patches match SDK 57"*); pinning one version is a treadmill. See **SCRUM-120**.

⚠️ **`run-sql-tests.sh` calls `docker run` WITHOUT `--network host`**, so pointing it at a local URL makes **every** file report `Connection refused` while the stack is perfectly healthy — a failure that reads exactly like a red suite. Locally, run the SQL suite with `--network host` (`docker run --rm -i --network host postgres:17 psql "<url>" -v ON_ERROR_STOP=1 -q -f - < supabase/tests/<file>.sql`). Measured 2026-10-08 (S34).

⚠️ **`supabase db reset` re-applies the migration files from disk**, which is the free way to make a migration change take effect locally. You can also re-apply a single `create or replace function` migration by hand (`psql -f supabase/migrations/<file>.sql`) — but the SQL suite's `assert_true` **raises**, so a failing run aborts **before** its teardown and leaves residue; reset before trusting the next run.

⚠️ **A worktree without `supabase link` cannot prove whether a migration is applied remotely** (`Cannot find project ref`). So a *behavioural* change to an applied migration goes in a **new version number**, never an edit to the old file — a comment-only edit is safe only because the executable SQL is byte-identical, which you can prove by filtering the diff to non-comment lines.


**SQL-test harness traps** (measured 2026-10-08 — they break tests silently, so read them before writing one):

* ⚠️ `set_config(…, is_local := true)` and `SET LOCAL` **do not survive across statements** under `run-sql-tests.sh` — psql runs each statement in its own transaction (autocommit), and `SET LOCAL` even warns *"can only be used in transaction blocks"*. Use **session-scoped** `SET ROLE` / `set_config(…, false)`: that form works in **both** runners (and inside the CLI-migration path too).
* ⚠️ A `pg_temp` table grants **nothing** to PUBLIC. A test that switches to `authenticated` needs an explicit `grant select, insert, update, delete on pg_temp.<t> to authenticated`, or its first read/write fails with *permission denied for table*.
* A **`DEFERRABLE INITIALLY DEFERRED`** constraint trigger fires at COMMIT, so an exception handler **cannot** catch it. Force it with `set constraints <name> immediate` **inside the transaction** (at top level it only warns and does nothing) to make the violation observable and assertable.
* The local DB URL is printed by `npx supabase status`; a `docker run` test client needs `--network host` to reach `127.0.0.1:54322`.
* ⚠️ **The client has NO generated DB types**, so nothing static checks that an RPC's argument names (`p_clan_id`…) or response fields match the database — `tsc` is blind to it and it fails only on a device. `npm run check:clanapi` drives the real RPCs over real PostgREST and asserts the real fields. **When you add an RPC or change its shape, extend that file** — fault-tested by renaming `p_clan_id` to `p_clanid`, which turns 22 checks red.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

### ⚠️ `npx eas-cli@latest` CANNOT BE INSTALLED HERE — read EAS through the Expo MCP instead

**Measured 2026-11-30 (SCRUM-260), and it is not the worktree.** `npx --yes eas-cli@latest <anything>` dies at
install time with **`npm error Invalid Version:`** and an empty version string — an **arborist** crash while
resolving eas-cli's own tree (the trace ends inside `Arborist.buildIdealTree`, next to `uuid@8.3.2`), ⚠️ **not** a
registry problem: `npm view eas-cli version` answers `27.11.0` happily. It fails **identically from `/tmp`**, so
"the worktree's Deno-cached `node_modules`" is *not* the cause — do not go and reinstall the tree.

✅ **The answer is the Expo MCP tools**, and for this project they are *better* evidence anyway:
`build_list` (with `buildProfile`/`platform` filters) and `build_logs` answer what the CLI was wanted for, and a
**build log** is what proves an env var was injected. ⚠️ `build_list` `buildProfile: production` → `[]` is how
SCRUM-260 established that **no production build has ever been made** — a fact no repo grep could give.

### ⚠️ Getting code onto the floor device — the FAST loop first, EAS only when you need an APK

**Measured 2026-10-31 (SCRUM-160/162).** `Expo Go + Metro over adb reverse` puts the **working tree** on the device in seconds. Try it before anything else.

```bash
adb reverse tcp:8081 tcp:8081
npx expo start --port 8081                    # loads .env at boot
adb shell am start -a android.intent.action.VIEW -d "exp://127.0.0.1:8081"
adb exec-out screencap -p > /tmp/shot.png
adb shell uiautomator dump /sdcard/ui.xml     # machine-readable bounds + testIDs
```

⚠️⚠️ **IN A WORKTREE, USE A NON-DEFAULT PORT. `8081` IS NOT YOURS.** (Measured **2026-11-09**.) `npx expo start`
defaults to **8081** and `adb reverse tcp:8081` is per-**DEVICE**, not per-worktree — so if a sibling worktree already
holds 8081, **the device runs that sibling's code and every "verified on glass" is about a tree you did not edit.** It
happened here: the device was on `…/worktrees/3bdcf/` while the session believed it was on `8d819`, and a fix "did not
appear" on screen after five reloads, reading exactly like a broken Fast Refresh. ⚠️ **A stale Metro is invisible:**
`curl localhost:8081/status` answers `packager-status:running` and says **nothing** about whose code it is.

```bash
ss -ltnp | grep ':8081'                  # → node pid
readlink /proc/<pid>/cwd                 # → WHICH WORKTREE is actually serving the device  ⚠️ run this FIRST
npx expo start --port 8084               # …then work on a port no sibling holds,
adb reverse tcp:8084 tcp:8084            # …and reverse THAT one
adb shell am start -a android.intent.action.VIEW -d "exp://127.0.0.1:8084/--/settings"
```

⚠️ **A route deep link needs the `/--/` separator** (`exp://…:8084/--/settings`), otherwise Expo Go opens the app root
and the "wrong screen" gets blamed on the router.

It bundled **4.8 s / 2094 modules**, and Fast Refresh applied a fix with no rebuild. ⚠️ **It verifies the ACTUAL working tree**, which is stronger evidence than an APK built from a past commit.

⚠️ **`uiautomator dump` is how a layout claim becomes checkable.** It prints each `testID` as `resource-id` with `bounds`, so *"the regions render in order"* becomes a table instead of an opinion — that is what caught the clipped art below.

⚠️ **Two Expo Go artifacts, not app bugs:** the grey gear bubble top-right is **Expo Go's own dev FAB**; and Metro **rewrites `tsconfig.json`** on boot (it re-adds `.expo/types` to `include`) — `git checkout -- tsconfig.json` afterwards.

### ⚠️ A local NATIVE build DOES work here — if you point Gradle at a userspace JDK 17

`npx expo run:android` **fails with the system JDK**, and not for a reason that can be fixed in the repo:

> *Toolchain installation '/usr/lib/jvm/java-25-openjdk' does not provide the required capabilities: [JAVA_COMPILER]*

Only **Java 25** is installed (`/usr/lib/jvm` holds `java-25-openjdk` plus JREs — no 17, no 21), and the Android Gradle Plugin cannot use it as a compiler toolchain. Measured **2026-10-31** (SCRUM-160); it cost a **1 m 09 s** Gradle run to find out.

⚠️⚠️ **But that is a JDK problem, not a machine problem — and it is fixable WITHOUT root.** Measured **2026-11-30** (SCRUM-253). `sudo` requires a password, so `dnf install java-17-openjdk` is out, but a **tarball JDK needs no root at all**:

```bash
mkdir -p ~/jdk && cd ~/jdk
curl -sL -o jdk17.tar.gz 'https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse'
tar xzf jdk17.tar.gz                      # -> ~/jdk/jdk-17.0.21.1+2
```

Then build the *generated* tree directly with that `JAVA_HOME` — **not** `expo run:android`, which also insists on a device install:

```bash
JAVA_HOME=$HOME/jdk/jdk-17.0.21.1+2 ANDROID_HOME=/opt/android-sdk ./gradlew :app:assembleDebug
```

That produced `app-debug.apk` (**274 MB**, 4 ABIs) in **5 m 57 s**; `cmake` 3.22.1 + `ndk` 27.1 were already in `/opt/android-sdk`. Add `-PreactNativeArchitectures=arm64-v8a` to skip ~75% of the CMake time — the floor device is arm64.

**So try a local build before spending an EAS queue slot.** EAS is still the right call for a *release-shaped, EAS-signed* artifact, because a debug APK carries the debug key and will **not** `adb install -r` over an EAS install — it fails `INSTALL_FAILED_UPDATE_INCOMPATIBLE: … signatures do not match newer version`, and the only way past it is to uninstall (which destroys the device's local data). ⚠️ **A permission claim does not need a device at all**: `aapt2 dump permissions <apk>` reads the compiled manifest straight out of the APK.

⚠️⚠️ **And EAS may refuse to build at all — the Free plan meters Android builds *per month*.** Measured **2026-11-30** (SCRUM-253): the command compressed, uploaded (92.9 MB, 6 s), computed the fingerprint, and *then* aborted with *"This account has used its Android builds from the Free plan this month, which will reset in 19 hours (on Tue Dec 01 2026)"* → `Error: build command failed.` ⚠️ **It exits *after* a successful upload, so the log looks like a build that went wrong — it is a quota wall, and no build id is created.** Confirm with `npx eas-cli build:list --platform android --limit 3`: if the newest entry is weeks old and your submission died right after "Uploaded to EAS", it is **quota, not your commit**. Check the budget *before* you promise a verification that needs an APK, and schedule around the monthly reset.

⚠️ **EAS builds from git.** Commit and push first: an uncommitted worktree has nothing to build, and the build records the commit hash it actually used (check it with `build_info` — if it does not match yours, you built the wrong tree).

⚠️ **Two side effects of even *attempting* a local run**, both of which have bitten:

- `expo run:android` **rewrites `package.json`**'s `android`/`ios` scripts to `expo run:*`. That is **not your change** — `git checkout -- package.json` and do not commit it.
- it generates **`android/`**, and ⚠️ **`android/` and `ios/` are NOT in `.gitignore`**. A `git add -A` in this repo commits the entire generated native tree. **Stage files explicitly**, never `-A`, while this is true.

⚠️ **Do not poll the build in the foreground.** `eas build` prints a build id and then *waits*; a `preview` build was **still in the queue ~30 minutes after submission** (2026-10-31), so treat it as a background job. Run it detached and read the state with the Expo `build_info` tool — not with a `tail` on the CLI log.

⚠️ **And read the install result off the device, not off the script** — `adb shell dumpsys package <pkg> | grep lastUpdateTime`. An install that reports success can have been rejected (`INSTALL_FAILED_USER_RESTRICTED`, SCRUM-145).

⚠️ **A permission claim is checkable WITHOUT a build — `expo prebuild` writes the very manifest the merger reads.** Measured **2026-11-30** (SCRUM-253). `npx expo prebuild --platform android --no-install` generates `android/app/src/main/AndroidManifest.xml` in seconds — no Gradle, no Java toolchain — and a `blockedPermissions` entry appears there as the merger directive itself:

```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" tools:node="remove"/>
```

That proves the **native config is wired**, which is strictly stronger than *"`app.json` declares it"*: it is the instruction that makes Gradle's manifest merger drop the permission. ⚠️ **It is still not a compiled APK**, so it upgrades the evidence without closing a ticket whose bar is a `dumpsys` read. ⚠️ It generates `android/` and rewrites `package.json` — `cp` the manifest out for the record, `rm -rf android`, `git checkout -- package.json`, and confirm `git status --porcelain` is empty before committing anything.

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
