# 27 · i18n copy rationale — flat keys, runtime, copy decisions and the SCRUM-306 plain-language standard

> **Kanban `t_d1cc7ec7`** (SCRUM-306 rework of PR #175; parent card `t_929164ba`) · written 2026-12-30 · the Markdown home for the rationale that `src/lib/i18n.ts` carried in code comments.
>
> **Why this doc exists.** Project law (`AGENTS.md` → "Code comments — what only; rationale goes in markdown docs") allows code comments to state **what** only. The migration-header carve-out covers `supabase/migrations/*.sql` and does **not** cover `.ts` files. `src/lib/i18n.ts` held the design rationale for the message table, the runtime, the parity check and dozens of copy decisions in comments. Those comments are now reduced to what-only (section dividers and short field notes); the rationale lives here and ships in the same PR.

---

## 1 · The message table is flat, and why

`MESSAGES` is one object with two locale blocks (`en`, `zh`) and **flat keys** — every key is a single string, some containing dots (`ritual.cannotPrepare`, `store.buyConfirmTitle`).

- Flat keys mean **one lookup and no nesting rules**: a key is a complete identifier, not a path.
- The parity check is therefore a **set comparison**: `check:lib` §3 asserts the EN and 中文 tables have the same key count, no key in EN only, no key in 中文 only, no empty message, and that every message **resolves** in both locales.
- **Key parity at this head:** 391 keys per locale (782 entries), zero drift against `origin/main`.

### 1.1 The key separator — why `.` was a bug

`i18n-js` reads `.` as a **scope separator**. Before `FLAT_KEY_SEPARATOR` (`'\u0000'`) was configured, `t('ritual.cannotPrepare')` was looked up as the nested path `messages.en.ritual.cannotPrepare`, which does not exist.

- Every dotted key was unreachable while underscore keys (`ritual_preparing`, `clan_welcome`) worked — the pattern that made the defect easy to miss.
- Found on glass 2026-10-06 (SCRUM-53 / SCRUM-64): the failure screen rendered `[missing "en.ritual.cannotPrepare" translation]` instead of signed-off copy.
- It survived the gate suite because `check:lib` then compared key **sets** only.
- The fix: a separator that cannot occur inside a key, so scope splitting is disabled and every key resolves whole, dots included.
- `check:lib` §3 now asserts **resolvability** for every message in both locales, which is the assertion the first pass lacked.

## 2 · The runtime: plain JS, Node-loadable, no native import

- `i18n-js` is plain JavaScript. `src/lib/i18n.ts` is therefore loadable under **plain Node** (no React Native, no Expo native module), which is what lets `src/lib/checks/run.ts` import the real tables and assert parity instead of parsing the file as text.
- **`expo-localization` is deliberately not imported here.** The device tag list is a parameter: `detectLocale(languageTags)`. The native call (`getLocales()`) lives in the device-only layer `src/lib/locale-store.ts` (`deviceLanguageTags()`); the pure decision lives in `src/lib/locale.ts`, and `LocaleProvider` performs the first-paint and stored-choice resolution.
- `detectLocale` walks the tags in order: a tag starting `zh` selects `zh`, one starting `en` selects `en`, and anything unrecognised (or an empty list) returns `DEFAULT_LOCALE` (`en`) — the app is never untranslated.

## 3 · Reading a bilingual value: `localized()`

Domain modules (`domain/aim.ts`, `domain/catalogue.ts`, `domain/throw.ts`, league tiers) carry bilingual values shaped `{ en, zh }`.

- `localized(value)` returns the active locale's field and **reads the locale at call time**, so a screen re-renders correctly after `setLocale`. Call it inside render, never once at module scope.
- It exists because screens used to render `{value.zh} {value.en}` — **both languages in every locale**, so a panel marked `zh` still showed an English label and an EN panel showed Chinese. `check:copy` rule 1 fails the both-languages pattern, and rule 2 requires visible copy to go through `t()` or `localized()`.
- `localized` is the only supported way to read such a field.

## 4 · The missing-translation fallback, and why there is no fallback UI

- `localized()` guards with `value.zh ?? value.en`. **A missing translation must not silently pass**: an absent `zh` field degrades to readable English rather than a blank or `undefined` label.
- That fallback is **unreachable in practice** — `check:lib` §15 asserts every bilingual domain value (`AIM_BANDS`, `OFFERINGS`) carries `zh` (non-empty), and §3 asserts both locale tables carry the same keys.
- **Both locales are complete by sign-off** (doc 15 §8), so the app has **no fallback UI**: `setLocale` simply sets the active locale. A missing translation is a bug, not a fallback experience.
- The 中文 table is **Simplified Chinese**. It was Traditional for months while doc 15 §8 and the four ZH design boards were already simplified; SCRUM-95 (PM answer, 2026-10-10: "Simplified Chinese. Has a significant larger market.") fixed it, and `check:lib` §15 asserts it so it cannot drift back. Character conversion is not word conversion: `連結 → 链接` and `身分 → 身份` were fixed by hand against doc 15 §8 (C2/C10) and the `ZH · 0e9` board.

## 5 · Copy provenance and copy decisions

### 5.1 Provenance

- The strings are the **locked product copy from the specs** — doc 10 §4 (economy UX copy), doc 13 §5 (consent copy N1–N6), doc 15 §8 (Clan copy C1–C23), and the EN/ZH design boards in Penpot.
- Where a design board already carries a 中文 string it is used **verbatim**; the remaining copy was listed for review under SCRUM-97. The three intro panels (`intro.p1/p2/p3`) are verbatim from the `0b Onboarding` boards (2026-11-15) and are not to be rewritten.

### 5.2 Single-source strings — imported, not restated

- **A string owned by another module is imported, never re-typed**, so the two cannot drift:
  - `quota_spent` comes from `QUOTA_SPENT_COPY` in `src/domain/quota.ts`.
  - Decoration item names are `DECORATIONS[].name`, read through `localized()`; they do not appear in the table.
  - Zoom stop labels (`1×` / `2×` / `4×`) are numerals defined in `src/lib/zoom.ts`; `zoom.sliderA11y` announces the zoom ratio, also built in `zoom.ts`.
- **First-run consent notice**: the legal copy is not restated. N1 and N2 live as `privacy.firstRun` / `privacy.rawPhotoNote`; N3 and N4 live beside them; the consent block holds only the notice's own chrome (title, acknowledge CTA, toggle labels) and the decline label. A second copy of legal wording is how legal copy drifts.
- **Consent decline path (SCRUM-152, Option A, compliance ruling)**: declining is not a dead end — it records `granted: false` for the asked kind and the user proceeds. The copy says what decline does, not a threat.

### 5.3 Wire annotations and server prose are deliberately not shipped

- The Settings board's `(SCRUM-43)` footnote on the policies row is a **wire annotation** and is not user-facing copy; it is not shipped.
- The store buy-confirm board body ("IAP sheet = placeholder in this wire.") is a wire annotation; the shipped confirm body is product copy.
- The league server's `note` field is **EN prose** and is deliberately not rendered — a 中文 screen cannot localise it. The two states it names are expressed as `league.noWeek` / `league.notPlaced`, chosen from `cohortId === null` and week dates (see `league-api.ts`).

### 5.4 Screen and component copy decisions

- **Retry vs recapture** — `common.retry` and `common.recapture` are deliberately different retries: `retry` is for a request that cost nothing (parked by the budget, or never sent); `recapture` is for a capture that is spent and needs a new photo. One shared "try again" would imply a re-offer is free when it is not.
- **`/preparing` phases (SCRUM-127, option B)** — the per-phase copy exists because the two failure phases used to share `ritual.cannotPrepare` (telling a photo that never left the phone its offering "cannot be prepared"), and the title was permanently "being prepared…". The key-to-phase mapping is `PREPARING_COPY` in `domain/slice.ts`.
- **Permanently denied camera (SCRUM-170)** — `canAskAgain === false` means the OS will never show the permission dialog again, so the CTA must open Settings and state why; a button labelled "Allow camera" that silently does nothing is a dead end.
- **Zoom / lasso controls (SCRUM-130, SCRUM-131)** — the outline is applied free-form; the four lasso refusals are four sentences because the four faults need four different actions. `×` in `collection.meta` is U+00D7 MULTIPLICATION SIGN (the board's glyph, not the letter `x`).
- **Money confirms (SCRUM-137, option B; owner-approved 2026-10-25)** — `reward.oneMore*` and `store.buyConfirm*` / `store.buyWithPlay` were read off the `5b Reward / one more offering` and `9b Buy offerings · confirm` boards; the reward title also appears verbatim in doc 10's UX copy table. Neither confirm was wired when the strings were written: the store had no screen in the app and the reward offer is ad-gated (SCRUM-107 / ADR-008). In the buy-confirm body, `%{item}` is `OFFERINGS[].name` via `localized()` and `%{price}` is the cash price the board shows.
- **Home / shrine panels (doc 15 §8, Penpot 2026-10-31)** — `home.tributeLabel` / `home.streakLabel` are the board's `panel · tribute label` ("TRIBUTE POINTS" / 功德点) and `panel · streak label` ("12-day streak" / 连续 12 天). The EN is uppercased by the **style**, not the string, so the same key can be reused in sentence case. The caption and the hint were missing from the build until the owner diffed against the board. `home.altarFilledOne` is ours: the board only draws the three-tablet case and "1 ancestors" is not copy.
- **Store (SCRUM-150)** — the store note is not the board's ("Pay with cash or Store Points"), because there is no cash rail (see `lib/store.ts`); a control that exists must say what it does. `store.cashChip` / `store.cashPrice` take `%{cash}` as a dollar string formatted in cents→dollars at the call site, so no float reaches the string. The cash rail layout exists but its payment is not built (SCRUM-212); `store.cashNotOpen` tells the player that. The decoration purchase confirm (SCRUM-241) exists because the offering body ("lands in your offerings, ready to burn") is false for a permanent decoration, and "Buy this offering?" asks the wrong question on that tab. The cash-variant confirms are there because the owner's review found the dialog mentioning only points while the card behind it showed both prices; they stop the dialog hiding a price the card already displayed.
- **Decoration sheet sub-label** — `decor.sheetSubSide` is not the board's `1f2` line ("Both sets are yours…"), which was true when `1f2` was drawn with two side items and false once the catalogue held three (couplets · door gods · festive set). The shipped copy is count-neutral so a fourth side item cannot make it lie.
- **Refusals (SCRUM-242)** — the server types the reason; these keys are the words the player sees. Every one replaces a raw Postgres message that used to reach the screen. `store.refused` is the fallback for an error with no typed reason — an unexplained failure gets an honest line, never a database sentence. Clan successor refusals are localized so a 中文 reader never meets the server's English sentence.
- **Clan and Home refusal codes (SCRUM-306)** — `src/lib/clan-reason.ts` is the single classifier/map module: a closed `CLAN_REFUSAL_CODES` union, `REFUSAL_RULES` keyed on SQLSTATE + raised phrase, `CLAN_REFUSAL_KEY` for the clan screens and `HOME_SAVE_REFUSAL_KEY` for the ancestor/decor sheets. Unmapped failures use `clan.fallback` (EN "That did not go through — nothing was changed. Please try again." / 中文「操作未完成——没有任何改动，请再试一次。」) and `home.saveFailed` (EN "That could not be saved — nothing was changed. Please try again." / 中文「未能保存——没有任何改动，请再试一次。」). Rationale, the typed-`DETAIL` alternative and the `founder_protected` code: doc 19 §12.76. **Copy refinements (roll-up `t_c9f89d6c`, doc 19 §12.77):** a tablet that has left the altar is `tablet_not_in_clan` → `ancestor.tabletNotOnAltar` (EN "That tablet is no longer on this altar — nothing was changed." / 中文「这座牌位已不在神龛上——没有任何改动。」) rather than `clan.notFound`, which stays for the clan-screen `does not exist` cases; `clan.tooManyClans` is door-neutral — the same trigger raises `too_many_clans` for both `create_clan` and `join_clan`, so one sentence names both doors (EN "You have reached the most clans you can belong to — leave one to create or join another." / 中文「你所在的宗族已达上限——请先退出一个宗族，再创建或加入另一个。」; doc 19 §12.78).
  - **Slot raises split (SCRUM-306 P2, doc 19 §12.79)** — `slot_taken` and `no_free_slot` are two codes because the two raises need two different actions. `23505 altar slot % is already taken` is a race with another member: nothing was saved and a retry works, so the copy names the other member and asks for a retry (`ancestor.slotJustTaken`) and never mentions archiving. `P0001 no altar slot is free in this clan` means the altar is full, so only that branch points at `ancestor.archiveConfirm`, which is irreversible; the archive sentence was renamed `ancestor.slotTaken` → `ancestor.noFreeSlot`. A sentence that tells the player to archive when a second tap would have worked is the false-fact class this section rejects.
  - **Read failure is not a save failure (SCRUM-306 P2)** — `home.readFailed` (EN "That could not be loaded. Please try again." / 中文「无法加载，请再试一次。」) is the read-side sibling of `home.saveFailed`, for the same reason `hist.unreachable` must not render as the empty state: a failed load reported as a failed save states something that did not happen. `not_authenticated` on a read keeps `clan.signInNeeded`.
- **Failed read vs empty state** — `hist.unreachable` / `collection.unreachable` say the read failed; they must not render as the empty state, because "you have burned nothing" and "we could not reach the shrine" are different facts and the empty copy states the first as fact. Same rule for `store.unreachable`, `picker.unreachable`, `league.unreachable` and the consent/settings failures.
- **Settings rows (SCRUM-151)** — a row's sub-label says what the row does, because the sub is what distinguishes a real row from a dead one. `settings.notBuilt` ("Coming soon") is only for a row whose screen or server read does not exist yet; the row renders disabled with it as the sub-label.
  - The language row is live (proven on glass 2026-11-09): EN → 中文 switched every string and a force-stop + relaunch returned Chinese at first paint, so it must not show `notBuilt`.
  - The analytics row records through `record_consent()`, and switching it off records a withdrawal (SCRUM-251).
  - The sign-out sub says what happens: the device is signed out and the next screen is the sign-in wall (ADR-004 Amendment 2; it no longer promises "goes back to anonymous").
  - Sign-out body and delete body name the consequence (SCRUM-151; ADR-007's one-tap delete may not be a bare "are you sure?"). Sign-out leaves the account intact and the email brings it back; delete erases offerings, collection and points and starts fresh.
- **History** — the board's own footnote ("Only your offerings — nothing about others.") is the promise the SECURITY DEFINER read keeps, so it ships verbatim.
- **Profile name (SCRUM-214(A) option B)** — this is the person's own profile name, not the clan name (Clan page) and not the league pseudonym (doc 13 §4, never shown as a name); the hint says so because the three are easy to confuse. The once-a-week limit is its own styled row, not a clause buried in the hint (owner, 2026-11-08: "i dont see one when i go to change the name") — it is a cost the user is about to pay. `{days}` is the database interval and `{remaining}` is this user's wait: two different numbers, and reusing one placeholder would print "once every 2 days" to someone with 2 days left (SCRUM-223).
- **Ancestor tablet sheet (SCRUM-146 / SCRUM-168)** — every limit named is the database's own. The sheet's copy is `EN · 1s Ancestor sheet` / `EN · 1s2 … edit mode` (Penpot 2026-11-01); the title says *ancestor* (the person), not *tablet* (the object), which is the board's wording. `ancestor.previewPlaceholder` is the board's `preview · tablet · text (姓)` — the word "surname" where the name will be painted, same in both locales. `ancestor.sheetHint` is the board's rule verbatim: it is the only place the 3-character limit and the 姓 + 氏 fallback are explained to the user, and `tabletName()` implements both. The relationship chips write their own label into the free-text column (`RELATIONSHIP_CHIPS`); `—` clears it.
- **Clans & invites (SCRUM-50, doc 15 §8 / doc 07 §4.6)** — `clan.unreachableCode` is a second message for a second fact: an unreachable shrine is not a bad code, and telling a user their family's code is wrong when it is fine is how an invite never gets retried. `%{code}` is the whole invite payload — no clan name, no counts (doc 13 §4). The clan screens' keys were written from doc 15 §8's copy table (C1, C12, C13, C17) plus the statements §4 names; the keys `clan-flow.ts` returns (`ROLE_LABEL_KEY`, `promoteLabelKey`, `leaveHintKey`) must exist here and `check:lib` asserts it. The `clan.pillA11y` key is the Home pill's accessibility label (SCRUM-92).
- **Head-exit ramp (SCRUM-84, PM answer 2026-10-08)** — the prompt is step one of the rule, so its copy prepares the head for the question instead of refusing them.
- **First-run tutorial (SCRUM-85 / SCRUM-83)** — the copy must be honest that nothing is recorded and nothing is spent; a demo the player mistakes for a real award is worse than no demo at all.
- **Account (SCRUM-215, ADR-004)** — the email promise is "ads or messages", not "ads or email" (owner, 2026-11-08 / SCRUM-217.2: generalize the ZH to 信息). The ZH draft said 邮件推送, which promised something narrower than the EN: only email pushes would be excluded, so an SMS or any future channel fell outside the promise. 信息推送 keeps both languages saying the same thing; `check:lib` holds the line because a narrowing weakens a privacy claim. `account.tooMany` is a temporary refusal: the server answers 429 when the address was mailed too recently, so the copy names the wait and keeps the code option alive rather than reading as a broken sign-in.
- **Ancestor slots (SCRUM-47, doc 15 §8 C19–C23)** — the extra-slot purchase opens with Google Play billing.
- **Book of Tributes (doc 15 §7)** — the empty state was signed off 2026-10-31 (option A) as doc 15 §8 row C18, the copy table of record; before that it was a proposal because §8 had no empty-state row. `check:copy` rule 4 holds §8 ↔ these keys.
- **League moments (SCRUM-111 answer C)** — only the promoted pair animates; `promotionMoment()` in `domain/league.ts` records why a demotion must not, and the demoted copy names no fault (no "you lost", no "don't slip"). The bodies do not restate the mechanism the title and tier delta already say (PM review, 2026-10-12): each body carries only what the title cannot — where the new week starts (promoted), that it starts at all (demoted), and that points reset weekly (held). Held no longer takes `%{tier}` because the title names the rung.
- **Privacy (doc 13 §5 / §8, ADR-007)** — `privacy.firstRun` and `privacy.rawPhotoNote` are doc 13 §5's N1/N2; N3 and N4 live beside them so the four notices have one home. The first-run screen renders all four and records each answer (SCRUM-251).
- **Opt-in analytics sub-labels** — `settings.analyticsSub` and `privacy.analyticsOptIn` say "never photos, names or location", matching the consent record.

## 6 · SCRUM-306 decision: user-facing copy to ISO 24495-1:2023

- **Decision:** every user-facing string in `src/lib/i18n.ts` and the public web pages (`public/index.html`, `public/privacy.html`, `public/terms.html`) is rewritten or confirmed against the **ISO 24495-1:2023 plain-language principles** already adopted in `CONTRIBUTING.md` ("Documentation standards — ISO 24495-1:2023 plain language"): **relevant**, **findable**, **understandable**, **usable**.
- **Applied to the copy:**
  - one term per concept where the copy has been normalised (e.g. "Tribute points" / 功德点, 积分 → 功德点 on the terms page, one term per ZH section heading). The remaining P3 variants were normalised in the follow-up pass (card `t_6b461f34`, compliance ruling `t_e9543ada`): the rendered art style is EN `ink-wash style` / ZH 水墨风格 on every surface (public pages, `intro.p2.body`, `picker.note`, `privacy.firstRun`, and the `intro.p2.e2` step chip `INK-WASH STYLE` / `水墨风格`); the family altar is EN `altar` / ZH `神龛` and an ancestor's memorial tablet is EN `tablet` / ZH `牌位`; the in-app currency is EN `Tribute points` (sentence case) / ZH 功德点 — every surface included, `public/demo/index.html` too. i18n key names (e.g. `nav.shrine`) are internal and unchanged;
  - short sentences in the active voice; one topic per paragraph;
  - warnings and consequences stated before the action they protect;
  - plain words in place of internal jargon (e.g. "Check again" → "Try again"; "Offer a new photo" → "Take a new photo"; "Not now" → "Decline — continue without sharing");
  - the ZH pages use the same terms as the ZH app table (e.g. 功德点, 宗族, 水墨风格).
- **Scope of the change:** 391 keys per locale (782 entries), same key set as `origin/main` (0 added, 0 removed); **4 dead keys removed** in commit `eff5791` because nothing referenced them — `capture.shutterA11y`, `capture.readyA11y`, `capture.capturedA11y`, `reward.retryTitle`. They must stay deleted and unreferenced.
- **Code-comment sweep (this card):** `src/lib/i18n.ts` comments are what-only. The comment sweep itself changed no string value, key name or table order; key parity with `origin/main` is 391 / 391 in both locales.
- **Public pages scope:** the copy standard covers the hosted policy pages too; `public/privacy.html` keeps `<html lang="en">` with an embedded `<section lang="zh-Hans" id="zh">`, the same pattern as `terms.html`.

### 6.1 Rework round 2 — uiux-reviewer findings on PR #175

- **Delete-everything wording (finding 4):** `settings.deleteAllSub` (EN + 中文), `privacy.html` §5 (EN + 中文) and `terms.html` §3 (EN + 中文) no longer promise a delivery after deletion. `runDelete` in `src/app/settings.tsx` calls `deleteMyData()` and routes home; nothing renders the returned receipt, so "you get a list of what was deleted" and "you receive a confirmation count" were both false, and the three surfaces disagreed. They now state only what happens (erased) and that it cannot be undone. A receipt UI (`DeleteReceipt` in `src/lib/account-api.ts`) is its own ticket, not a copy change.
- **`profile.nameTooLong` placeholder (finding 1):** the message declares `%{max}`, and its only call site — the `too_long` branch in `save` (`src/app/profile.tsx`) — now supplies `CHOSEN_NAME_MAX` through `setProblemVars({ max: … })`, mirroring the `too_soon` branch. `check:copy` rule 3 cannot see this contract because the call passes a variable key whose values come from state.
- **`Tribute points` capitalisation (P3, folded in):** `store.refusedFunds` and `profile.tributeLabel` now use "Tribute points", matching the other EN keys and the public pages.
- **`public/terms.html` ZH §7 heading (finding 2):** `积分` → `功德点`, so the heading matches its own body and the ZH app table.
- **`public/privacy.html` ZH section header (finding 3):** the Chinese section opens with its own `<h2>隐私政策 - Joss Paper AR</h2>`, a `生效日期` paragraph and a one-line card, mirroring the `terms.html` ZH section, so the heading outline carries a Chinese title and effective date.
- **Language-switch accessibility (finding 5):** both `privacy.html` and `terms.html` give the switch anchors `lang` + `hreflang` (`中文` carries `lang="zh-Hans"` so it is not read with English phonetics) and `.lang-switch a` a `min-height:44px` inline-flex box.
- **Merge of `origin/main` (SCRUM-298 Sentry telemetry, #158):** main's EN crash/ANR disclosure — the diagnostics bullet, the retention row, the §2 purpose sentence and the §4 Sentry transfer paragraph — is carried into the SCRUM-306 plain-language EN copy. The same four facts are mirrored in the 中文 privacy page (bullet, §2, retention row, §4) and the Sentry sentence is added to the 中文 `privacy.firstRun` notice, so both locales disclose the same facts; `privacy.analyticsOptIn` keeps main's Sentry wording in both locales.

### 6.2 Follow-up copy pass — P3 variants normalised (card `t_6b461f34`)

Raised by uiux-reviewer on PR #175 (card `t_c12152b0`). One canonical term per concept, applied to the app message table, the public pages and the demo; **no i18n key was renamed or added** (parity stays 391 EN / 391 ZH).

- **Art style — EN `ink-wash style` / ZH 水墨风格.** `public/index.html` ("warm joss-paper art style" → ink-wash style), `public/privacy.html` ("joss-style picture" → "ink-wash style picture"), `i18n.ts` EN `intro.p2.body` ("ink style" → "ink-wash style"), `picker.note` and `privacy.firstRun` ("joss style" → ink-wash style), ZH `picker.note` (金银纸的样子 → 水墨风格的样子). `public/terms.html` §4 already said "ink-wash style" and is unchanged. Per compliance ruling `t_e9543ada`, the step chip `intro.p2.e2` is normalised too: EN `JOSS STYLE` → `INK-WASH STYLE`, ZH `水墨成形` → `水墨风格`.
- **Altar / tablet — EN `altar` + `tablet` / ZH `神龛` + `牌位`.** EN keys that said "shrine" now say "altar" (`ritual_busy`, `ritual.offlineTitle`, `common.done`, `inscribe.rejected`, `nav.shrine`, `store.buyBodyDecoration`, `store.buyBodyDecorationCash`, `store.refusedBusy`, `clan.unreachableCode`, `invite.heldOffline`, `account.signinSub`); the key name `nav.shrine` is internal and unchanged. ZH outliers `clan.slotsTitle` (祭坛牌位 → 神龛牌位) and `clan.placeFirstTablet` (安放第一块神主牌 → 安放第一块牌位) now match the ~19 other ZH keys that already used 神龛. Doc 15 §8 (the copy table of record) follows: `C19` 神龛牌位 (gated against `clan.slotsTitle` by `check:lib`), and the stale 祭坛 cells `C1` / `C3` / `C17` now read 神龛 like their i18n keys.
- **Currency — EN `Tribute points` (sentence case) / ZH 功德点.** `public/demo/index.html`: "Tribute Points · 功德点" → "Tribute points · 功德点", "Tribute Points Earned" → "Tribute points Earned", "Ranked by Tribute Points" → "Ranked by Tribute points". The demo's own "Shrine" tab label and "Return to Shrine" button are now **Altar** / **Return to Altar** — the demo is user-facing (`public/index.html` links `/demo/` and `check:site` guards it), and `public/demo/app.js` already spoke of the altar and the "tribute counted" toast was already lower-case, so only the markup changed. The demo header's style chip (`Art style: Low-poly 3D × Traditional Ink Brush`) and the transform screen's own descriptor (`Low-poly 3D × Ink Brush`) are prototype descriptors for the demo's placeholder art, not the app's rendered output, so they are left as-is; the compliance ruling did not name them. The demo's transform compare tag `JOSS STYLE` → `INK-WASH STYLE` and its overlay line `AI is painting your offering into joss style` → `…into ink-wash style` follow the ruling that "joss style" must not appear on a user-visible surface.
- **Terms §3 + Privacy account-email (compliance ruling `t_e9543ada`, applied verbatim).** `public/terms.html` §3 EN + ZH now state the sign-in wall (after the free demo, keeping offerings and altars on any device needs an account with an email address; signing out returns you to sign-in). `public/privacy.html` §1 account-email bullet EN + ZH now state that the email is what lets you keep using the App after the free demo.
- **ZH ANR expansion (uiux-reviewer residual on PR #175 rework).** `public/privacy.html` ZH diagnostics bullet heading is now `崩溃与「应用无响应」(ANR) 诊断`, mirroring the EN first-mention expansion; the later ZH references keep `ANR`.

## 7 · What the gates assert about this module

- **`check:lib` §3** — EN and 中文 key sets are identical (391 each), no empty message, every message resolves in both locales (the `FLAT_KEY_SEPARATOR` guard), a no-placeholder message resolves to its own copy verbatim, `quota_spent` matches `QUOTA_SPENT_COPY` in both locales, and `t()` interpolation works.
- **`check:lib` §15** — the ZH copy in the table and the bilingual domain values stay Simplified Chinese, and every bilingual domain value carries 中文.
- **`check:copy`** — no screen renders both languages at once; no user-visible literal outside `t()` / `localized()`; no `t(key)` call leaves a declared `%{placeholder}` unsubstituted; no message key is dead copy (with an explicit, printed allow-list for fixtures and unbuilt features).
- **`check:lib` §47** — the clan/Home refusal codes: every classifier rule, an unreadable error yields `unknown`, both `Record<code, i18nKey>` maps cover the union and every key exists in both locales, no `MESSAGES` value carries a Postgres raise sentence, and no clan/Home screen renders a raw `result.reason` or `error.message` (SCRUM-306).
- **`check:docs` / `check:adrs`** — do not index this doc; they verify the context-file ceilings and the ADR register respectively. This doc is listed in `AppDesignConceptBoard/README.md` with the other numbered docs.

## 8 · Related documents

- [15 · clan model and Book of Tributes](15-clan-model-and-book-of-tributes.md) — §8 copy table C1–C23.
- [13 · privacy and retention](13-privacy-and-retention.md) — §5 consent copy N1–N6.
- [10 · economy spec](10-economy-spec.md) — §4 economy UX copy.
- [CONTRIBUTING.md](../CONTRIBUTING.md) — documentation conventions and the ISO 24495-1:2023 plain-language standard.
