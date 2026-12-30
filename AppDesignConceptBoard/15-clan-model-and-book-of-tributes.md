# 15 · Clan model, shared ancestors & the Book of Tributes — SCRUM-22

**Date:** 2026-09-30 (Session 23) · **Jira:** SCRUM-22 · **Status:** 📝 v0.3 — PM decisions folded in (30 Sep) · **v0.3 (2 Oct): §2.1 suffix removed · §4.2 order amended — both ratified when SCRUM-48 closed Done**; §10 = follow-ups only
**Depends on:** [[07-system-architecture]] §5.3 (`ancestors` · `tributes` · `burns`) · [[13-privacy-and-retention]] §2/§4 (retention windows · ancestor-name rule) · [[05-concept-to-mvp-gap-analysis]] §5.1 (the missing ancestor link) · SCRUM-29 boards (first-run flow)
**Feeds:** **SCRUM-46** (clan build — backend + frontend) · **SCRUM-48** ✅ **Done 2026-10-02** (Penpot boards — create / invite / join · 22 boards, EN+ZH) · **SCRUM-50** (QR invite — generation + scanner + deep links) · 07 → **v2.7** (§9) → **v2.8** (§4.6) · SCRUM-29 (clan step in first-run) · SCRUM-33 (privacy hub) · SCRUM-7/altar boards (shared list)

> **In one line:** a **clan** is a shared family altar — many people, one ancestor list, one Book of Tributes — with a three-step ladder of roles (Head → Elder → Member); names may repeat and are shown **plain** (the UUID disambiguates server-side, §2.1).

---

## 1 · Why clans (the Session-8 gap, resolved)

The prototype gives the user an altar of up to 4 tablets, but the throw never says *which ancestor* receives the offering, and nothing records what was burned ([[05-concept-to-mvp-gap-analysis]] §5.1). The clan model closes the loop: the altar is the **clan's**, every offering is made **inside a clan**, and every offering lands in that clan's **Book of Tributes**.

The [[13-privacy-and-retention]] §4 rule is unchanged and now load-bearing twice over: **ancestor names never reach analytics, logs, crash reports, or any share surface** — they live under RLS and appear only inside the clan UI.

**Foundational (PM, confirmed):** there is **no non-clan altar** — a user's tablets always live in a clan, so the first-run fork (§4) is required, not a choice to defer.

---

## 2 · The clan object

| Field | Rule |
|---|---|
| `name` | user-set at creation (e.g., 陈氏 · *Gwee Clan*), 2–20 characters — **not globally unique** |
| `id` | **UUID v4** — backend-only; never typed by a user, never shown in full. ⚠️ **This is the clan's identity**: every call carries it, and it is the ONLY thing that tells two same-named clans apart |
| ~~`#suffix`~~ | ⚠️ **WITHDRAWN — SCRUM-48 rev 2 (2026-10-02)**, see §2.1. Names display **plain**; there is **no suffix and no collision prompt**. The row is kept, struck through, so the old boards do not read as current |
| `code` | short human-typable code (~8 chars) — what invitations carry (§5.1) |
| `created_by` | the founding user → becomes **Clan Head** |
| `created_at` | shown as the founding date on the clan card |

### 2.1 Name collisions — the game pattern

Two clans may legitimately share a name (陈氏 is going to). The rule:

* **Unique name** → shown plain: 陈氏
* **Duplicate name** → **also shown plain**: 陈氏. Two clans may share a name; **no suffix, no prompt** — *"there is no need to prompt if other clans have the same name if it is fine to have same name"* (PM, 2026-10-02).
* The **UUID is the only disambiguator** — backend-only, never typed by a user, never shown. Every call still carries it.

This is the same trade players know from games: readable, nothing user-typed.

> ✅ **Amended — SCRUM-48 rev 2, ratified when SCRUM-48 closed Done (2026-10-02):** the earlier "game pattern" (`陈氏 #7c3a` on collision) is **withdrawn from the UI**. The duplicate-name prompt, the suffix notes and the suffix itself were removed from the boards; names display **plain**. The server still owns `display_name` + the `id`, so re-enabling a suffix would be a **display-only** change if it is ever wanted back.

---

## 3 · Roles & the permission matrix

Ladder: **Clan Head → Clan Elder → Member** (the PM's "clan-heads → clan-elders → members").

| Capability | 👑 Head | 🙏 Elder | 🕯️ Member |
|---|---|---|---|
| Make offerings to the clan's ancestors | ✅ | ✅ | ✅ |
| See the full Book of Tributes (who made each offering) | ✅ | ✅ | ✅ |
| Add / remove **ancestors** on the shared list | ✅ | ✅ | ❌ |
| Invite new members (link · code · QR) | ✅ | ✅ | ❌ |
| Promote member → elder | ✅ | ❌ | ❌ |
| Promote elder → **co-head** | ✅ | ❌ | ❌ |
| Rename the clan | ✅ | ❌ | ❌ |
| Remove a member / elder | ✅ | ❌ | ❌ |
| **Delete the clan** | ✅ (incl. co-heads) | ❌ | ❌ |

**Co-head** = an elder lifted to head power ("elders to become co-clan heads who then can delete the clan if they wish" — PM). Full Head column, including the ability to delete the clan; only the founding history differs.

Rules:
* A clan always has **≥ 1 Head** — the ladder cannot be emptied. ⚠️ **Updated 2026-10-08 (`SCRUM-84`):** a Head who wants out is **no longer stuck** — the ladder prompts them to **name a successor**, else auto-promotes the **oldest elder** (migration `0013`), and refuses only when there is no co-head, no elder *and* nobody named. Deleting the clan remains the other exit.
* ⚠️ **Headship now has a LINE OF SUCCESSION** (`SCRUM-84` follow-up, migration `0014`): **the successor inherits the departing rank** — a departing `head` hands over to a new `head`, a departing sole `co_head` to a `co_head`, and a head who leaves a co-head behind promotes **nobody**. So `head` is **no longer only the founder's**: `clans.created_by` still records who founded the clan and is **never rewritten** (the *founding* fact is immutable; the *seat* is not). `set_member_role` still refuses `head` — succession is its only path.
* The founder is not special: any head may rename, invite, promote, delete.
* ⚠️ **The Invite row above is now ENFORCED, not merely stated (`SCRUM-86`, 2026-10-09).** The PM confirmed it (*"limit link sharing to elder and above seniority"*) — so **this table did not change**; two things that had drifted from it did. **(a)** `canInvite` in `src/lib/clan-roles.ts` returned head-power only, and the comment above it **misquoted this document** as saying "Elder ❌". **(b)** The database never enforced the row at all: `clans_select_member` is **table-level** RLS, so any member could read `clans.code` directly. Both are fixed — migration **`0015`** revokes the table-wide SELECT on `clans` and re-grants every column **except `code`**, and `clan_invite_code(p_clan_id)` serves it to **elder and above**. ⚠️ **Re-roll stays Head-only** (`0015` deliberately did not touch it), which is also what §5.1 and doc 07 §4.6 already say — sharing a link and retiring it are different acts.

---

## 4 · Clan creation flow (deliverable · UI states)

Entry: **required** in first-run, straight after account creation (SCRUM-29 board `0d`) — a user cannot reach Home without creating or joining a clan (no non-clan altar, §6). Later reachable from Profile → **My Clans**. Both language rows mirror.

### 4.1 The fork — one screen, two cards

* **加入宗族 · Join a Clan** — *a family member sent you a link? Enter the code.* → §4.3
* **创建宗族 · Create a Clan** — *start your family's altar.* → §4.2

> ⚠️⚠️ **WHEN THE FORK MAY APPEAR — AND WHEN IT MUST NOT (PM, 2026-11-08).** *"the log in for existing users
> should not go into the create/join clan workflow if they already are part of one."*
> The fork is a **first-run** step. ⚠️ A user who is **already in a clan** (any clan — §5.2 allows several) must
> land on **their altar**, not be asked to create or join one. Asked anyway, they create a second clan they did
> not want — ⚠️ **and the second clan is not itself a fault: duplicate clans and duplicate names are both
> allowed (§2.1, §5.2). The fault is the PROMPT**, which manufactures one unasked.
> Built as `routeAfterAccount(hasClan)` in `src/lib/account-flow.ts`: **in ≥1 clan → `/`** · in none → the fork ·
> ⚠️ **membership unreadable → the fork** (the documented first-run chain), because a new user must not be
> stranded on an altar they do not have. Asserted by `check:lib`.

### 4.2 Create — four taps to head

1. **Name it** — type the clan name; hint chips (陈氏 · 林氏 · Tan Family…); live preview of the display name (shown **plain** — §2.1).
2. **Confirm** — card: the name · *you will be the Clan Head* · one line of rules (ancestors are shared · invite family) → single **创建 · Create** button.
3. **Invite card (skippable)** — *Invite your family* with code + QR + share sheet primed.
4. **First ancestor hand-off** — straight into the existing ancestor ＋ sheet (*"place your first tablet"*).

States: empty name disabled · duplicate name allowed (shown plain) · success → Home on the clan altar.

> ✅ **Order amended to match the built design (SCRUM-48 ✅ Done 2026-10-02):** the **invite card comes before the ancestor sheet** (3 ⇄ 4 above). Reason: the signed-off `1s` ancestor-sheet boards stay the **terminal hand-off into Home**, so no board is orphaned. On `0e / 0e4`, **Skip** and **Continue** both lead into the sheet.

### 4.3 Join — three ways to one tap

| Method | Flow |
|---|---|
| **Code** | paste/type the ~8-char code → clan preview card → **加入 · Join** |
| **QR** | scan (camera) → same preview → Join |
| **Link** | open the invite link → same preview → Join |

Preview card shows: clan display name · ancestor count · member count · who invited you (or the founder). **No ancestor names before joining** (13 §4).

**Decision — no approval queue.** A valid code joins instantly; a mistyped or revoked code fails loudly. Vetting is human, not a UI gate: heads can remove members, the code can be re-rolled. Rationale: the 40–50s audience + family-alpha reality; an approval inbox would be the app's first support burden. *Revisit if clans outgrow family (§10).*

---

## 5 · Membership & invitations

### 5.1 The invitation = the code, dressed three ways
One active `code` per clan (Head can re-roll it): **link · QR · copyable code**, all from the clan card. The invite surface is always one tap from Home.

> **Build detail → [[07-system-architecture]] §4.6** — code alphabet · the **QR payload is the invite deep link** · generation is **client-side** · scanning via `expo-camera` · the `preview_clan` / `join_clan` resolve path. Ticket **SCRUM-50**. The QR on the Penpot boards is a **decorative placeholder**; the production QR is generated at runtime from the real code.

### 5.2 Multiple clans, per-user rewards (PM rule)
* A user may belong to **many clans**, with a **different role in each** (elder here, member there).
* **Every quota and reward is per USER** — the existing caps (10 photo burns · 20 store burns / day — [[10-economy-spec]] §1) are shared across all of the user's clans; no clan multiplies them.
* Consequence: **tribute is clan-scoped.** "Make an Offering" always resolves to *a chosen clan* — the button lives on the clan's altar/card, not in global chrome.
> **The clan identity on Home is a header pill** — settled by the 2026-10-09 design pass (`SCRUM-91` option A). It shows the clan name (plain, §2.1) plus the viewer's role chip, and it **opens the existing clan switcher** (`clan/manage.tsx`). ⚠️ **The pill does not soften the rule above:** "Make an Offering" stays on the altar/card, never in the chrome. **Why a pill and not a card:** the signed-off Home layout has no free band — rasterising all 35 layers returns exactly one empty rectangle, the header row `x 230–486, y 180–280` — so the control sits between the app mark and the settings button (`240,234` · 236×44 · r14, the `btn · settings` treatment). Boards `EN · 1h` · `EN · 1h2` · `ZH · 1h` · `ZH · 1h2`, Penpot version `S36 · Home clan pill (SCRUM-91 option A)`; PM approved 2026-10-09; built in its own ticket `SCRUM-92` (`SCRUM-46` closed 2026-10-09 — the Scope item was transferred, not cut).

* Anti-abuse limits (clans per user, joins per hour…) live in SCRUM-46 with the `rate_counters` pattern ([[11-integrity-posture]] §5).

### 5.3 Leaving & removal

| Case | Rule |
|---|---|
| Member / elder leaves | instant and free; their **past** Book entries stay (the record is the clan's) |
| Head removes a member | allowed; same history rule |
| Head leaves | ✅ **Answered at SCRUM-84 (2026-10-08) — the ramp.** If a co-head exists, they simply leave. Otherwise they are **prompted to name a successor**; if they name none, the **oldest ELDER by time of joining** is auto-promoted to **co-head**, and then they leave. Refused only when there is no co-head, no elder **and** nobody named (then: promote a co-head, or delete the clan). No headless clans, ever. |

---

## 6 · The shared ancestor list

* **One list per clan, common to every member** — and every member tributes to **all** of it (PM: *"ancestor list is common across for all clan members. all clan members tribute to all clan ancestors."*). ✅ **Confirmed (PM):** an offering is **clan-scoped**, not addressed to a single tablet — *"in real life no one specifies which specific ancestor to tribute to… it doesn't make sense to dilute the tribute per ancestor"*. This answers [[07-system-architecture]] §7 **Q3** (*"is `ancestor_id` required on a burn, or is shrine-wide the default?"* → **the clan is the addressing unit; per-ancestor attribution is out of MVP**).
* **There is no non-clan altar** ✅ — every user creates or joins a clan at first-run; every tablet list is a clan list (§4). No personal-altar fallback exists.
* **Management = Head / co-head / elder** — add · edit · archive. Members view and tribute only.
* Removed ancestors are **archived, not erased** (`archived_at`) so Book entries that reference an era still read cleanly.
* Names stay under RLS + the [[13-privacy-and-retention]] §4 rule — never in analytics, logs, or share surfaces.
* **Cap = 10 ancestors per clan** ✅ — *"larger clans normally suggest a longer and more successful clan"*; **additional slots will be monetized later** — a lineage aspiration worth paying for. Keep the cap a **server-side per-clan value** (`clans.ancestor_cap`, default 10) so expansion is a value change, not a migration (§9). Note: the altar art holds 4 tablets; showing up to 10 needs a display strategy (§10).

---

## 7 · The Book of Tributes (the record)

### 7.1 Entry shape (PM-locked)

| Field | In the entry? | Notes |
|---|---|---|
| **Offering** | ✅ | the item / capture name |
| **Clan** | ✅ | display name (plain — no suffix, §2.1) — the entry's anchor |
| **User** | ✅ | who made the offering — visibility differs (§7.2) |
| **Points** | ✅ | what that offering earned |
| **Date** | ✅ | shown inside the rolling window |
| **Festival** | ✅ optional | set on festival days |
| **Image** | ❌ | **deliberately dropped** — no per-tribute image reference, no growing CDN copies (PM). The styled sprite itself is unchanged ([[13-privacy-and-retention]] §2). |

### 7.2 Visibility — in-clan vs outside

| Viewer | Sees |
|---|---|
| **Clan member** | the **full** entry — offering · clan · user · points · date (the "who" is the social heart) |
| **Outside the clan** (signed in, not a member) | offering · clan · points · date — the member is shown as **anonymous** (*"A member made this offering"*) |

**Window:** a **rolling 1 month** — the Book shows and queries the last month only (PM: *"history should go back at max a month"*). Whether older rows are hidden or purged is a build-time detail ([[13-privacy-and-retention]] §2 amendment) — §10.

---

## 8 · Copy (EN / 中文) — the whole flow

| # | Moment | EN | 中文 |
|---|--------|----|------|
| C1 | Fork screen title | *Your family's altar* | *您家族的神龛* |
| C2 | Join card | *Join a Clan — a family member sent you a link? Enter the code.* | *加入宗族 — 家人发来了链接？输入邀请码。* |
| C3 | Create card | *Create a Clan — start your family's altar.* | *创建宗族 — 建立您家族的神龛。* |
| C4 | Create · name field | *Clan name* · hint 陈氏 · Tan Family | *宗族名称* · 例：陈氏 · 林氏 |
| C5 | Create · confirm | *You will be the Clan Head.* | *您将成为族长。* |
| C6 | Create · invite card | *Invite your family* | *邀请家人加入* |
| C7 | Join · code field | *Enter clan code* | *输入邀请码* |
| C8 | Join · preview | *{name} · {n} ancestors · {m} members* | *{名称} · 先人 {n} 位 · 成员 {m} 位* |
| C9 | Join · success | *Welcome to {name}.* | *欢迎加入{名称}。* |
| C10 | Clan settings · invite | *Share code · Show QR · Copy link* | *分享邀请码 · 显示二维码 · 复制链接* |
| C11 | Role labels | *Clan Head · Elder · Member* | *族长 · 长老 · 成员* |
| C12 | Promote (head only) | *Make Elder* / *Make Co-Head* | *设为长老* / *设为副族长* |
| C13 | Make an offering (clan-scoped) | *Offer to {name}'s ancestors* | *向{名称}的先人供奉* |
| C14 | Book · header | *Book of Tributes* | *供奉簿* |
| C15 | Book · outside view | *A member made this offering.* | *由宗族成员供奉。* |
| C16 | Book · window note | *Showing the last month.* | *仅显示最近一个月。* |
| C17 | Delete clan (head) | *Delete this clan? Every member loses the altar and the Book of Tributes. This cannot be undone.* | *删除宗族？所有成员将失去神龛与供奉簿，无法复原。* |
| C18 | Book · **empty** state | *No offerings yet. The first one will appear here.* | *尚无供奉。第一笔将显示在这里。* |
| C19 | Clan settings · ancestor slots section title (SCRUM-47) | *Altar slots* | *神龛牌位* |
| C20 | Clan settings · slots readout | *{live} of {cap} tablets in use* | *已奉 {live} / {cap} 座牌位* |
| C21 | Clan settings · add a slot action | *Add a slot* | *添加牌位* |
| C22 | Clan settings · at the 100 slot ceiling | *This clan holds the maximum of {cap} tablets.* | *本宗族已达上限 {cap} 座牌位。* |
| C23 | Clan settings · add-slot unavailable note (Play billing not wired) | *Buying extra slots opens when Google Play billing goes live.* | *额外牌位购买将于 Google Play 结算上线后开放。* |

**Terminology (ZH lock — confirm against the design row):** 宗族 clan · 族长 head · 长老 elder · 副族长 co-head · 成员 member · 供奉簿 Book of Tributes · 邀请码 invite code · 神龛 altar · 牌位 tablet. *(供奉 already means "offering" in the shipped copy — [[10-economy-spec]] §4.)*

### 8.1 · The three account-flow strings — ✅ RESOLVED 2026-11-08 (`SCRUM-217`)

These blocked `SCRUM-215`: the copy lived only in a comment, and none of it was in this table. All three are
now decided, so this section is the authority — ⚠️ **do not re-draft them.**

| # | String | Decision | Final copy |
|---|--------|----------|------------|
| 217.1 | **The clan-fork gate note** (`EN · 0e13` / `ZH · 0e13`, which now *state* the requirement instead of offering it) | ✅ **approved as drafted** | EN `An account and a clan are required to tend this altar together.` · ZH `需要账号与宗族，才能共同打理这座神龛。` |
| 217.2 | **The ZH privacy note** on the sign-up board | ✅ **generalised to 信息** | ZH `邮箱仅用于登录验证，不会用于广告或信息推送。` (EN unchanged: *Your email is only used to sign you in — never for ads or messages.*) |
| 217.3 | **The ZH Google label** (phase 2) | ✅ **use Google's own multilingual button — never hand-word it** | ZH `使用 Google 账号登录` · EN `Sign in with Google` — **from Google's pre-approved assets**, see below |

⚠️ **217.1 replaces a signed-off string**, `A clan is required — every altar belongs to a family.` — so this is
a change to an approved board, not a new string on a blank one. It is **board copy only**: the fork note is not
in `src/` yet, so a search for it finding nothing is expected, not a bug.

Term normalisation 2026-12-30 (`SCRUM-306`): the ZH quote above changed `祭坛` → `神龛` to match the ZH lock
([[27-i18n-copy-rationale]] § Altar / tablet). The wording is unchanged; only the noun now matches the shipped ZH copy.

⚠️⚠️ **217.2 changed a PRIVACY CLAIM, and that is why it was not a wording nit.** The signed-off phone board said
`手机号仅用于登录验证，不会用于广告或短信推送。` — *SMS* push. Carried to email it became `邮件推送` (*email* push),
which **narrowed the promise**: only email pushes were excluded, so an SMS, a notification, or any future channel
sat outside what the person was told. The EN sentence says **"ads or messages"** on purpose. `信息推送` is the ZH
that means the same thing. ⚠️ `check:lib` §32 now asserts both locales say it — a promise getting weaker in one
language is the kind of thing only a test notices.

#### 217.3 — the Google button: use Google's assets, not our translation

**Decision:** the Google control is a **standard, Google-supplied button** with its own localisation, not a
hand-drawn button with a hand-written ZH label. Google's [branding guidelines](https://developers.google.com/identity/branding-guidelines)
offer three sanctioned routes, in its own order of preference:

1. the **Google Identity Services SDK-rendered** button (always current — recommended);
2. **downloadable pre-approved assets** — PNG and SVG, light/neutral/dark, rectangular/pill;
3. a custom button, whose **text may be localised** (Google: *"允许并鼓励您对该文本进行本地化"*) —
   `Sign in with Google` / `使用 Google 账号登录`, or the encouraged CTAs `Sign up with Google` / `Continue with Google`.

⚠️ **Required for app verification**, so this is a Store blocker, not a style preference. And four things are
non-negotiable regardless of route:

- The **"G" keeps its standard colour on a white background** — never monochrome, never recoloured.
- **No "Google" alone** as the button text (it must carry the sign-in action).
- **The button must be at least as prominent as any other third-party sign-in option** — same size, similar weight.
- Don't invent an icon; start from Google's own asset if a size is needed.

⚠️ **So there is deliberately no `account.google*` key in `src/lib/i18n.ts`** — a hand-written label there is the
thing this decision forbids. When phase 2 lands, the label comes from the asset or the SDK, and this table's ZH
column is a **reference for the board**, not a string to paste into the app.


> ✅ **RESOLVED — the app ships SIMPLIFIED Chinese (2026-10-10, `SCRUM-95`).** PM: *"Simplified Chinese. Has a significant larger market."* The `zh` table in `src/lib/i18n.ts` was converted with **OpenCC's** traditional→simplified mapping, then two word fixes were applied: `連結` → `链接` (C2/C10) and `身分` → `身份`. `check:lib` **§15** now fails any shipping ZH string that contains a traditional character.
>
> **History (kept for the record):** this table was typed in simplified while the shipped `i18n.ts` was traditional (the signed-off `ZH · 0e 宗族` boards were built from the code), and the first hand-typed conversion missed `來·碼·設·誠·邊·輸·線·內`. A later correction (`SCRUM-96`) found the boards were only *mostly* simplified — 7 strings still traditional (`虔誠 · 擦邊 · 對準 · 鍾馗像`) — and that sweep was left incomplete because the Penpot plugin tab was unreachable; it says so.

### 8.2 · Refusal copy — stable codes, not server sentences (SCRUM-306)

Clan and Home screens do not render a Postgres message. `src/lib/clan-reason.ts` classifies a server error into the closed `CLAN_REFUSAL_CODES` union and maps each code to an i18n key (`CLAN_REFUSAL_KEY` for the clan screens, `HOME_SAVE_REFUSAL_KEY` for the ancestor/decor sheets). An unmapped failure uses `clan.fallback` — EN "That did not go through — nothing was changed. Please try again." / 中文「操作未完成——没有任何改动，请再试一次。」— or `home.saveFailed` — EN "That could not be saved — nothing was changed. Please try again." / 中文「未能保存——没有任何改动，请再试一次。」. The rule table, copy keys and rationale: [[27-i18n-copy-rationale]] §5.4 and doc 19 §12.76.

- **`tablet_not_in_clan`** (roll-up `t_c9f89d6c`) — `tablet % is not in clan %` and `ancestor % does not belong to clan %` (SQLSTATE 42501) are their own code, not `clan_not_found`: the clan exists and it is the tablet that left the altar. Both maps render `ancestor.tabletNotOnAltar` — EN "That tablet is no longer on this altar — nothing was changed." / 中文「这座牌位已不在神龛上——没有任何改动。」. `clan.notFound` is kept for the clan-screen `clan % does not exist` / `no such clan` cases.
- **`clan.tooManyClans`** (roll-up `t_c9f89d6c`; made door-neutral by card `t_40f39fe7`, doc 19 §12.78) — the sentence is door-neutral because the same trigger, `enforce_clan_member_limits`, raises `too_many_clans` for both `create_clan` and `join_clan`, and `clanRefusalKey('too_many_clans')` → `clan.tooManyClans` renders at both doors (join: `src/components/clan-join.tsx`; create: `src/app/clan/create.tsx`). It names the next step, because leaving a clan frees a place: EN "You have reached the most clans you can belong to — leave one to create or join another." / 中文「你所在的宗族已达上限——请先退出一个宗族，再创建或加入另一个。」.
- **`not_permitted`** — `a head cannot remove themselves — use leave_clan` is raised with SQLSTATE **22023** (`20261008120000_clan_management_api.sql:281`), so it has its own `not_permitted` rule keyed on 22023; the 42501 rule keeps the other four clauses.

**The two altar-slot raises are two codes (SCRUM-306 P2, card `t_2877a055`).** `save_ancestor` raises two different slot messages and they need different copy:

| raise | code | Home copy key | EN · 中文 |
|---|---|---|---|
| `23505 altar slot % is already taken` — another member took the auto-assigned slot in between; nothing was saved and a retry succeeds | `slot_taken` | `ancestor.slotJustTaken` | "That altar slot was just taken by another member — nothing was changed. Please try again." · 「这个牌位位置刚被其他成员占用——没有任何改动，请再试一次。」 |
| `P0001 no altar slot is free in this clan` — the altar is full under the cap; a tablet must be archived | `no_free_slot` | `ancestor.noFreeSlot` | "There is no free altar slot — archive a tablet first." · 「神龛没有空位——请先归档一座牌位。」 |

On the clan screens `slot_taken` stays `clan.slotTaken` ("That altar slot is already taken." · 「这个牌位位置已被占用。」) and `no_free_slot` reuses `ancestor.noFreeSlot`. Only the full-altar branch points at the irreversible `ancestor.archiveConfirm` ("An archived tablet leaves the altar. This cannot be undone."); the race never does. A failed decoration read after an equip renders `home.readFailed` — EN "That could not be loaded. Please try again." · 中文「无法加载，请再试一次。」 — or `clan.signInNeeded` when the caller is not authenticated, never `home.saveFailed`. Doc 19 §12.79.

---

## 9 · Schema impact → [[07-system-architecture]] (v2.7)

**New tables** (naming/style per §5.3):

| Table | Key columns | Notes |
|---|---|---|
| `clans` | `id` uuid PK, `name`, `code`, `created_by`, `created_at`, `archived_at?`, `ancestor_cap` (default **10**) | `name` **not unique — duplicates are allowed and display plain** (§2.1); the **`id` UUID is the identity**. ⚠️ *(This row used to say "server composes `display_name` (suffix on collision)" — **withdrawn by SCRUM-48 rev 2**, 2026-10-02.)* `ancestor_cap` is raised by **slot purchases** (`slot_1` Play one-time product, SCRUM-47 — §10 item 8; CHECK `between 1 and 100`, server-owned, no client UPDATE path) |
| `clan_members` | `clan_id`, `user_id`, `role` (`head`\|`co_head`\|`elder`\|`member`), `joined_at` | PK(`clan_id`,`user_id`); **≥1 head-power** enforced by a **`DEFERRABLE INITIALLY DEFERRED` constraint trigger** (migration `0012`), so it fires at COMMIT and never blocks a same-transaction succession |

**Changed tables:**

| Change | Detail |
|---|---|
| `ancestors` | gains `clan_id` **required** — no personal altars (§6); the old 4-cap becomes the **clan cap** = `clans.ancestor_cap` (default 10, raised by slot purchases — SCRUM-47); `slot` is 0..99 since SCRUM-47 (was 0..9, which capped the altar at ten regardless of `ancestor_cap`) |
| `burns` | gains `clan_id` (**required**) — the burn is clan-scoped; `ancestor_id` stays nullable but is **not** part of the offering flow (07 Q3 now answered) |
| `tributes` | gains `clan_id`; `visibility` default becomes `clan` (**members see all; non-members see the anonymised projection**); rolling 1-month window noted against [[13-privacy-and-retention]] §2; entry API shape = §7.1 (no image) |

**RLS sketch** (exact policies = SCRUM-46): read `clan_members`/`ancestors`/`tributes` where `clan_id ∈ my clans`; ancestor writes gated on role ∈ {head, co_head, elder} and capped by `clans.ancestor_cap`; delete-clan RPC asserts role ∈ {head, co_head}; the non-member read path returns the anonymised projection only.

---

## 10 · Open items (deliberate)

| # | Item | Owner |
|---|---|---|
| 1 | ~~Offering scope~~ → ✅ **resolved (PM): clan-scoped** — no per-ancestor attribution; *"in real life no one specifies which ancestor"* (§6) | ~~PM~~ ✅ |
| 2 | ~~Personal vs clan altars~~ → ✅ **resolved (PM): no non-clan altar** — the first-run fork is required (§4/§6) | ~~PM~~ ✅ |
| 3 | ~~Ancestor cap~~ → ✅ **resolved (PM): cap 10**, extra slots monetized later (§6/§9) | ~~PM~~ ✅ |
| 8 | ~~Purchasable ancestor slots~~ → ✅ **DECIDED (SCRUM-312, Done — Gwee Jia Han, 2026-12-29)**: Q1 = A **a `slot_1` Google Play one-time product** (`play_products.kind = 'slots'`, granted by `grant_play_purchase`); Q2 = A **a revocation lowers `ancestor_cap` back, floored at `max(10, live ancestor count)`** with `play_revocations.slots_reversed` recorded. The floor is evaluated **once, at revocation time**: when live ancestors already fill the post-reversal cap, `slots_reversed = 0` is recorded and the cap stays above 10 permanently — archiving tablets later does **not** re-apply the held reversal (owner decision 2026-12-30, SCRUM-47 Option 1 — doc 19 §12.72). **Buyer rule**: `head` or `co_head` of an active clan at purchase time (`not_clan_head` 42501 otherwise); a buyer with head power in several clans raises the **founder-first** one (`created_by`, then earliest `created_at`, then `id`); the raise is refused `slot_cap_reached` past 100. Built in SCRUM-47 (migrations `20261229220000` + `20261229240000`, copy C19–C23); the `grant_play_purchase` body carries every cash-rail gate in one latest definition (`purchase_revoked` · `cash_rail_closed` · `consumable`/`consumed` · slots — see doc 19 §12.72); the **Play Console product (SCRUM-292) and the client Play flow (SCRUM-286) are the remaining handoffs** — the settings action answers `clan.slotsNotOpen` until 286 lands. | ~~PM~~ ✅ built |
| 4 | ~~Head-exit mechanic~~ → ✅ **resolved (PM, 2026-10-08 — SCRUM-84)**: a **HYBRID**, neither of the two I offered. **Prompt the leaving head to name a successor; if none is named, auto-promote the OLDEST ELDER by `joined_at`** (ties break on `user_id`, so it is deterministic). The successor becomes **co-head, not `head`** — §3 keeps `head` the founder's immutable fact. ⚠️ **SUPERSEDED the same day (migration `0014`): the successor INHERITS the departing rank** — *"hand over to a new head if no co-head, co-head if co-head already exists."* A departing **`head`** (no co-head) hands over to a new **`head`**; a departing **sole `co_head`** hands over to a `co_head`; a head who leaves a **co-head** behind promotes **nobody** — that co-head carries on. ⚠️ **§3's immutability is NARROWED, not dropped:** `clans.created_by` still records the founder and is never rewritten, but **headship now has a line of succession**, so a clan may have a `head` who did not found it. `set_member_role` still refuses `head` — succession is its only path. Refused only when there is **no co-head AND no elder AND nobody named**. Built in migrations `0013` + `0014`. | ~~PM~~ ✅ |
| 5 | Book window — hide vs purge rows older than 1 month (13 §2 amendment) | build ticket (SCRUM-46) |
| 6 | ~~ZH terminology lock~~ → ✅ **locked against the design row (SCRUM-48 Done 2026-10-02)**: **宗族 · 族长 · 长老 · 副族长 · 成员 · 供奉簿 · 邀请码** | ~~design row~~ ✅ |
| 7 | **Altar display at cap 10** — the art holds 4 tablets; scroll / rows / pages needs a design pass (feeds SCRUM-7/29 boards) | design row |

---

*Updated 2026-10-02 (**v0.3** · SCRUM-48 rev 2 → **closed Done**) — **§2.1 amended: duplicate names display plain** (suffix + prompt withdrawn) · **§4.2 order amended: invite card before the ancestor sheet** (matches the built boards) · **§10 item 6 resolved — ZH terminology locked** · **invitation build detail → [[07-system-architecture]] §4.6 + SCRUM-50** (§5.1) · doc 07 → **v2.8**.*
*Updated 2026-09-30 (**v0.2**, same session) — PM confirmations folded in: offerings are **clan-scoped** (no per-ancestor attribution) · **no non-clan altar** (first-run fork required) · ancestor cap **10**, extra slots **monetized later** (`clans.ancestor_cap`; §6/§9).*
*Created 2026-09-30 (Session 23) — SCRUM-22 deliverable: clan model spec — roles matrix · creation/join flow · invitation system · shared ancestor list · Book of Tributes shape + visibility · EN/ZH copy. Feeds SCRUM-46 (build) and the [[07-system-architecture]] v2.7 amendment.*
*Updated 2026-10-10 (**v0.5** · S37) — ✅ **`SCRUM-93` CLOSED: the `0e3` role chip is AA, and the gate that missed it now exists.** The chip was `#7b621f` (**`--gold-text`**, a *cream*-backdrop token) on a `#d4af37` **gold fill** = **2.77:1** — a **role inversion**, not a bad colour. Fixed to the treatment the **PM-approved S36 pill already used**: ink `#1a1a1a` on gold = **8.28:1** (re-derived). ⚠️ **The component was on FOUR boards, not the two the ticket listed** — the same defect was on `EN/ZH · 0e12 Clan / state · already a member` (also 2.77), so all four were fixed. ✅ **`check:contrast` can now see a Penpot board:** a third part asserts `design-system/penpot-pairs.json` (a frozen snapshot, incl. a **control** pair — `#7b621f` on cream at 5.13 **must stay green**), refreshed by `penpot-sweeps/penpot-contrast-sweep.js`; fault-tested red four ways. ⚠️ Two adjacent findings filed as **`SCRUM-94`** rather than silently fixed (they change artwork; one is an emoji whose fill may not render). **US$0.00.***
*Updated 2026-10-09 (**v0.4** · S36) — **§5.2 amended: the Home clan control is a header PILL, settled by MEASUREMENT.** The signed-off Home has no free band — rasterising all 35 layers returns exactly **one** empty rectangle (the header row `x 230–486, y 180–280`) — so no card was ever placeable. ⚠️ The rule it does **not** soften: *"Make an Offering" stays on the altar/card, never in the chrome*. Build → **`SCRUM-92`** (now its own work — `SCRUM-46` closes 2026-10-09, the item transferred **not** cut; the build waits on the **PM's review** of the pill) · and a signed-off board fails AA (`0e3`'s chip = **2.77:1**) → **`SCRUM-93`**.*
