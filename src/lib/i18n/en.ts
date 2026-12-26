/**
 * EN message table — SCRUM-261: split out of `../i18n.ts` so the two locales
 * sit side by side in review. Every sprint edits both tables; in the old single
 * file the EN and ZH halves sat ~585 lines apart, which is where a missed
 * translation hides.
 *
 * The copy is the locked product copy from the specs (doc 10 §4, doc 15 §8,
 * doc 13 §5). Where a string is already owned by another module, this file
 * IMPORTS it rather than restating it, so the two cannot drift.
 *
 * ⚠️ A key added here MUST be added to `zh.ts` in the same commit — the parity
 * check in src/lib/checks/run.ts fails on the set difference, and a key missing
 * in ZH renders as the raw key on a Chinese screen.
 * ⚠️ PURE ON PURPOSE (contract in `../i18n.ts`): nothing native is imported —
 * this loads under plain Node so the checks can read it.
 */

import { QUOTA_SPENT_COPY } from '../../domain/quota.ts';

export const EN_MESSAGES = {
    'app_name': 'Joss Paper AR',

    // ── the ritual (doc 10 §4 / doc 07 §4.2 — "the wait is UI") ────────────
    'ritual_preparing': 'The offering is being prepared…',
    'ritual_busy': 'The shrine is receiving many offerings — yours will be prepared shortly.',
    'ritual.cannotPrepare': 'This offering cannot be prepared.',
    // ── SCRUM-127 — the `/preparing` screen's copy, per phase (option B) ───────
    // ⚠️ DRAFTED, awaiting the owner's edit. The two failure phases used to share
    // `ritual.cannotPrepare`, so a photo that never left the phone was told its offering
    // "cannot be prepared"; and the title was permanently "being prepared…". The mapping
    // that pairs these keys with a phase is `PREPARING_COPY` in `domain/slice.ts`.
    'ritual.spentBody': 'This photo cannot be used for an offering — a new one is the only way on.',
    'ritual.offlineTitle': 'The offering could not reach the shrine.',
    'ritual.offlineBody': 'Nothing has been used — your offering is safe.',
    'ritual.offeringPrepared': 'Your offering is ready.',
    'ritual.refundReturned': 'The offering could not be prepared — your points have returned.',
    // ⚠️ Two DIFFERENT retries, deliberately. `common.retry` is for a request
    // that did not cost anything (parked by the budget, or never sent);
    // `common.recapture` is for a capture that IS spent and needs a new photo.
    // One shared "try again" would imply a re-offer is free when it is not.
    'common.retry': 'Check again',
    'common.recapture': 'Offer a new photo',
    'common.done': 'Return to the shrine',
    'quota_spent': QUOTA_SPENT_COPY.en,

    // ── the RITUAL screens' copy (burn · capture · reward · Home) ────────────
    // ⚠️ These lived as HARDCODED literals inside the screens, several of them
    // *bilingually* (`开始 · Begin`), so a panel marked `zh` showed English and an EN
    // panel showed Chinese. Where a design board already carries the ZH it is used
    // verbatim; the rest is new copy and is listed for review in `SCRUM-97`.
    'common.begin': 'Begin',
    'common.confirm': 'Confirm',
    'common.cancel': 'Cancel',
    'capture.cameraNeeded': 'The camera is needed',
    'capture.cameraWhy':
      'The offering is the object you would like to burn. Nothing leaves this phone without your permission to photograph it.',
    // ⚠️ SCRUM-170 — the PERMANENTLY-DENIED state. `canAskAgain === false` means the OS will
    // never show the dialog again, so the CTA must open Settings and say why. A button labelled
    // "Allow camera" that silently does nothing is the dead end this ticket exists to remove.
    'capture.cameraBlockedWhy':
      'Camera access is switched off for this app, so it cannot ask again. Turn Camera on in Settings to photograph your offering.',
    'capture.cameraBlockedCta': 'Open Settings',
    // ── SCRUM-171 · the three intro panels (`EN · 0b Onboarding` ×3) ──────────
    // ⚠️ VERBATIM from the boards, 2026-11-15. Do not "improve" these — they are signed off.
    'intro.p1.e1': 'BURIED',
    'intro.p1.e2': 'BURNED',
    'intro.p1.e3': 'NOW',
    'intro.p1.title': 'Three thousand years,\none intention.',
    'intro.p1.body':
      'Valuables were buried, then joss paper was burned. Here the same offering continues — nothing is consumed.',
    'intro.p2.e1': 'PHOTO',
    'intro.p2.e2': 'JOSS STYLE',
    'intro.p2.title': 'Offer what matters to you.',
    'intro.p2.body':
      "Photograph something meaningful — your home, a place, an object. It becomes an offering in the app's ink style.",
    'intro.p3.e1': 'THROW',
    'intro.p3.e2': 'BURN',
    'intro.p3.title': 'Aim, and let it burn.',
    'intro.p3.body':
      'Throw it into the fire — a steady hand earns more. Every offering honours, and every burn counts.',
    'intro.next': 'Next',
    'intro.skip': 'Skip',
    'intro.start': 'Get started',
    // ── SCRUM-251 · the FIRST-RUN CONSENT notice (doc 13 §5 · N1–N4) ────────
    // ⚠️ THE NOTICE COPY IS NOT RESTATED HERE. N1 and N2 already live as
    // `privacy.firstRun` / `privacy.rawPhotoNote` in the privacy block below (doc 13 §5's
    // own wording), and N3/N4 are added THERE beside them. A second copy is how legal
    // copy drifts — the rule this file's header states. These keys are the notice's own
    // chrome only: its title, its acknowledge CTA and its toggle labels.
    'consent.title': 'Before you begin',
    'consent.analyticsNote': 'Optional — it stays off unless you switch it on.',
    'consent.agree': 'I understand — continue',
    'consent.on': 'On',
    'consent.off': 'Off',
    'capture.photoHint': 'Photograph the offering',
    'capture.failed': 'The photo was not taken — nothing has been used.',
    'capture.tryAgain': 'Try again',
    // ── SCRUM-131: the zoom stops and the crop/lasso step ───────────────────
    // ⚠️ The stop LABELS themselves ("1×"/"2×"/"4×") are numerals and live in
    // `src/lib/zoom.ts` — see that file for why they are not translated.
    'zoom.stopA11y': 'Zoom %{label}',
    // The analogue track's label. ⚠️ The VALUE it announces is the ratio, built in
    // `zoom.ts` (a numeral, like the labels above).
    'zoom.sliderA11y': 'Zoom',
    'crop.title': 'Frame your offering',
    'crop.hintRect': 'Drag over your offering.',
    'crop.hintLasso': 'Draw a closed loop around your offering.',
    'crop.modeRect': 'Rectangle',
    'crop.modeLasso': 'Lasso',
    // ⚠️ Rewritten in S64: the outline is applied FREE-FORM now. See SCRUM-130.
    'crop.lassoNote': 'Freehand — everything outside your outline is removed.',
    // ── the outline's four refusals (S64, `src/lib/lasso.ts`) ──────────────
    // ⚠️ Four sentences for four faults, because they need four different actions.
    'crop.lassoTooShort': 'Draw a bigger loop around your offering.',
    'crop.lassoDegenerate': 'That loop encloses nothing — draw around your offering.',
    'crop.lassoOpen': 'Join the two ends — the outline must be a closed loop.',
    'crop.lassoCrosses': 'Your outline crosses itself — draw one simple loop.',
    'crop.tooSmall': 'Choose a larger area.',
    'crop.skip': 'Use the whole photo',
    'crop.confirm': 'Use this frame',
    'crop.working': 'Framing your offering…',
    'crop.failed': 'That frame could not be applied — the whole photo will be used.',
    'crop.loading': 'Loading your photo…',
    'crop.photoFailed': 'Your photo could not be loaded.',
    'crop.badParams': 'That photo is missing something — please take it again.',
    'burn.aimHint': 'Swipe up and aim for the heart',
    'burn.dragHint': 'Drag up from here, and release over the fire.',
    'burn.lostPlace': 'This offering lost its place — begin again.',
    'burn.returns': 'Missed the heart — the offering returns to you. Nothing is lost, nothing is earned.',
    'burn.capped': 'A rethrow reaches at most Devout — never Bullseye.',
    'burn.exhausted': 'The offering rests.',
    'burn.rethrow': 'Throw again',
    'reward.safe': 'Your offering is safe — nothing has been recorded.',
    'reward.tributeUnit': 'tribute',
    'reward.alreadyRecorded': 'Already recorded',
    'reward.capped': 'Capped',
    'reward.balance': 'Balance %{points}',
    // ── the two MONEY confirms' copy (SCRUM-137, option B — owner-approved 2026-10-25) ──
    // ⚠️ READ OFF THE BOARDS, not invented: `5b Reward / one more offering` and
    // `9b Buy offerings · confirm`. ⚠️ The reward TITLE is also verbatim in doc 10's
    // "UX copy" table (the ad-gated offer row), so it is double-signed-off.
    // ⚠️ NEITHER confirm is wired yet, and the reason is NOT copy: the store has no
    // screen in the app, and the reward offer is AD-GATED (SCRUM-107 / ADR-008). The
    // strings ship now so the wiring is "a few lines once the words exist".
    'reward.oneMoreTitle': 'Watch to prepare one more offering.',
    'reward.oneMoreBody':
      'A short video unlocks one extra photo. Always after the ritual — never during.',
    'reward.oneMoreWatch': '▶ Watch',
    'reward.oneMoreDecline': 'No thanks',
    // ⚠️ `%{item}` is `OFFERINGS[].name` via `localized()`; `%{price}` is the cash price
    // the board shows. ⚠️ The board's own body is a WIRE ANNOTATION ("IAP sheet =
    // placeholder in this wire.") and is deliberately NOT what ships here.
    'store.buyConfirmTitle': 'Confirm — %{item}',
    'store.buyConfirmBody': '%{item} · %{price}. Google Play will ask you to verify.',
    'store.buyWithPlay': 'Buy with Google Play',
    'store.buyCancel': 'Cancel',
    'home.begin': 'Begin an offering',
    'home.clanEntry': 'Clan',
    // ⚠️ BOTH strings are doc 15 §8's Board copy, read off `EN · 1 Home / Shrine` and
    // `ZH · 1 Home / 首页` (Penpot, 2026-10-31) — NOT written here. The panels are
    // `panel · tribute label` ("TRIBUTE POINTS" / 功德点) and `panel · streak label`
    // ("12-day streak" / 连续 12 天). The EN is uppercased by the STYLE, not the string,
    // so the same key can be reused where sentence case is wanted.
    'home.tributeLabel': 'Tribute points',
    'home.streakLabel': '%{days}-day streak',
    // ⚠️ Board copy — `EN · 1 Home / Shrine` (Penpot, 2026-10-31). The caption and the hint
    // were MISSING from the build until the owner diffed it against the board.
    'home.altarEmpty': 'Your altar is empty — tap ＋ to add a tablet.',
    'home.ctaHint': 'Offer something meaningful, once a day',
    /** `EN · 1b`'s `hint · cta` — the line that teaches the carousel's gesture. ⚠️ Only when there is more than one tablet. */
    'home.swipeHint': 'Swipe to bring a tablet forward',
    'home.templeChip': 'Everything here is customizable',
    // ── the decoration picker — `EN · 1f` / `1f2` / `1f3` / `1f4` / `1f5`, copy taken from the boards
    //    (SCRUM-205). ⚠️ Item NAMES are not here: they are `DECORATIONS[].name`, read through `localized()`. ──
    'decor.slotTop': 'top',
    'decor.slotSide': 'side',
    'decor.slotBackground': 'background',
    'decor.slotHint': 'Tap a slot to place a decoration',
    'decor.emptyHint': 'No decorations yet — every slot is empty.',
    'decor.sheetTitleSide': 'Side decorations',
    // ⚠️ `decor.sheetSubSide` is NOT the board's `1f2` line. That one reads *"Both sets are yours — the altar shows
    // one set per category."* — true when `1f2` was drawn (two side items) and FALSE now the catalogue holds three
    // (couplets · door gods · festive set): the sheet renders three rows under it. ⚠️ NEW COPY, flagged for review —
    // count-neutral, so adding a fourth side item cannot make it lie again.
    'decor.sheetSubSide': 'Each category shows one set at a time.',
    'decor.sheetTitleTop': 'Top decorations',
    'decor.sheetSubTop': 'Lanterns and the wide centre slot — one set per slot.',
    'decor.sheetTitleBackground': 'Background',
    'decor.sheetSubBackground': 'Drawn behind the tablet — one at a time.',
    'decor.stateEquipped': 'Equipped',
    'decor.stateOwned': 'Owned',
    'decor.stateNotOwned': 'Not owned · $%{cash} / %{points} pts',
    'decor.equipSet': 'Equip this set',
    'decor.equipOne': 'Equip this',
    // ⚠️ The tab bar's four labels — `nav · tab * label`, EN board.
    'nav.shrine': 'Shrine',
    'nav.league': 'League',
    'nav.store': 'Store',
    'nav.profile': 'Profile',
    // ── Settings (SCRUM-151) ────────────────────────────────────────────────
    // ⚠️ Board copy: `EN · 8b Settings`, read 2026-11-01. ⚠️ The board's *"(SCRUM-43)"* on the
    // policies row is a WIRE ANNOTATION and is deliberately NOT shipped — the same ruling the
    // store's buy-confirm body got ("IAP sheet = placeholder in this wire.").
    'settings.title': 'Settings',
    'settings.general': 'General',
    'settings.privacy': 'Privacy',
    'settings.language': 'Language',
    /**
     * ⚠️ NOT `settings.notBuilt` — this row is LIVE (proven on glass 2026-11-09: EN → 中文 switched
     * every string, and a `force-stop` + relaunch came back Chinese at first paint). The shared
     * `notBuilt` label told the user the opposite of the truth on a working control.
     * Same convention as the delete row: the sub names the CONSEQUENCE.
     */
    'settings.languageSub': 'EN · 中文 — switches every screen and remembers the choice',
    'settings.notifications': 'Daily remembrance reminder',
    'settings.notificationsSub': 'One nudge each evening · 8:00 PM',
    'settings.retention': 'Original photos',
    'settings.retentionSub': 'Auto-deleted 7 days after the offering is ready',
    'settings.analytics': 'Share usage analytics',
    // ⚠️ AMENDED 2026-11-30 (SCRUM-251): the row is LIVE now — it records the answer
    // through `record_consent()`, and switching it OFF records a WITHDRAWAL. The sub used
    // to read "Off — we don't need it to run the app", which described the old inert row.
    'settings.analyticsSub': 'No photos, names or location',
    'settings.analyticsFailed': 'That change did not go through — nothing was recorded. Try again.',
    'settings.export': 'View or export my data',
    'settings.exportSub': 'A summary of everything we hold',
    'settings.deleteAll': 'Delete everything',
    'settings.deleteAllSub': 'Erases offerings, collection & points — receipt issued',
    'settings.policies': 'Privacy policy · Terms of Service',
    'settings.policiesSub': 'Published at josspaperar.app',
    'settings.signOut': 'Sign out',
    // ⚠️ SCRUM-215 — this row carried `settings.notBuilt` until the sign-out was built. A sub-label now
    // says what the row DOES, because the sub is what distinguishes a real row from a dead one.
    // ⚠️ AMENDED 2026-11-08 (ADR-004 Amendment 2): the sub used to promise "goes back to anonymous". That
    // is no longer what happens — the device is signed out and the next screen is the sign-in wall.
    'settings.signOutSub': 'You will need to sign in again',
    'settings.signOutTitle': 'Sign out?',
    // ⚠️ The body NAMES the consequence, the standard the delete card is held to: the account is not
    // erased, it is left behind — and the email is what brings it back. ⚠️ It no longer mentions an
    // anonymous device, because there is no longer one to go back to.
    'settings.signOutBody': 'You will be signed out on this device and will need your email to get back in. Your offerings, collection and tribute points stay with the account.',
    'settings.signOutConfirm': 'Sign out',
    'settings.signingOut': 'Signing out…',
    'settings.signOutFailed': 'The sign out did not go through — you are still signed in. Try again.',
    // ⚠️ The confirm's body names the CONSEQUENCES, which is what SCRUM-151 asks for — a card that
    // says only "are you sure?" is the thing ADR-007's one-tap delete is not allowed to be.
    'settings.deleteTitle': 'Delete everything?',
    'settings.deleteBody': 'This erases your offerings, your collection and your tribute points. It cannot be undone, and you will start again from first run.',
    'settings.deleteConfirm': 'Delete everything',
    'settings.deleting': 'Deleting…',
    'settings.deleteFailed': 'The delete did not go through — nothing has been erased. Try again.',
    // ⚠️ Shown on a row whose screen or server read does not exist yet. ⚠️ NOT a placeholder for a
    // dead link: the row renders DISABLED with this as its sub-label (the tab-bar pattern).
    'settings.notBuilt': 'Not built yet',
    // ── History (SCRUM-151) ─────────────────────────────────────────────────
    // ⚠️ Board copy: `EN · 8c History`, read 2026-11-01. ⚠️ The board's own footnote —
    // *"Only your offerings — nothing about others."* — is the promise the SECURITY DEFINER read
    // keeps, so it ships verbatim.
    'hist.title': 'History',
    'hist.weekHead': 'This week',
    'hist.weekBurned': '%{count} burned',
    'hist.weekTribute': '+%{points} tribute',
    'hist.weekStreak': '🔥 %{days} days',
    'hist.weekStreakOne': '🔥 1 day',
    'hist.allHead': 'All offerings',
    'hist.band': '%{band} ×%{mult}',
    'hist.photoOffering': 'Photo offering',
    'hist.note': 'Only your offerings — nothing about others.',
    'hist.empty': 'Nothing here yet — your first offering lands here.',
    // ⚠️ A FAILED read says so. ⚠️ It must NOT render as the empty state: "you have burned
    // nothing" and "we could not reach the shrine" are different facts, and the empty copy
    // states the first one as fact.
    'hist.unreachable': 'Your history could not be loaded just now.',
    // ── Profile (SCRUM-151) ────────────────────────────────────────────────
    // ── Collection (SCRUM-151) ─────────────────────────────────────────────
    // ⚠️ Read off `EN · 8 Collection` / `EN · 8d Collection / empty`, 2026-11-01 — not written here.
    // ── Store (SCRUM-150) ──────────────────────────────────────────────────
    // ⚠️ Read off `EN · 7 Store`, 2026-11-01. ⚠️ The note is NOT the board's: the board's says
    // *"Pay with cash or Store Points"*, and there is no cash rail — see `lib/store.ts`.
    // ── The offerings picker (SCRUM-149) ───────────────────────────
    // ⚠️ `EN · 2e Offerings picker`, 2026-11-01 — the note is the board's own sentence.
    'picker.title': 'Choose an offering',
    'picker.note': 'Nothing to photograph? Choose a standard offering — it arrives already in joss style.',
    'picker.base': 'base %{value}',
    'picker.owned': '×%{qty}',
    'picker.notOwned': 'Not owned',
    'picker.noneOwned': 'You own no offerings yet — buy one in the Store.',
    'picker.unreachable': 'Your offerings could not be loaded just now.',
    'store.title': 'Store',
    'store.intro': 'Standard offerings.',
    'store.pointsChip': 'Store Points %{points}',
    // ⚠️ The CASH rail's copy (owner, 2026-11-08: build the layout, not the payment). ⚠️ `%{cash}` is
    // formatted in cents->dollars at the call site, so no float ever reaches the string.
    'store.cashChip': 'Cash $%{cash}',
    'store.cashPrice': '$%{cash}',
    'store.buyCash': 'Buy for cash',
    // ⚠️ A control that exists must SAY what it does — this is not a greyed-out promise, it is the truth.
    'store.cashNotOpen': 'Cash purchases open when Google Play billing goes live — use Store Points for now.',
    'store.tabOfferings': 'Offerings',
    'store.tabDecorations': 'Decorations',
    'store.featured': 'FEATURED',
    'store.featuredValue': 'base value %{value}',
    'store.more': 'More bundles',
    // ── DECORATIONS (`EN · 7b Store · Decorations`) — the board's own copy, not a paraphrase. ────
    'store.decorIntro': 'Decorations stay on your altar. Pay with cash or Store Points.',
    'store.decorFeaturedValue': 'four pieces · permanent',
    'store.decorPermanent': 'Decoration · permanent',
    'store.moreDecorations': 'More decorations',
    'store.base': 'base %{value}',
    'store.price': '%{points} pts',
    'store.note': 'Pay with Store Points — every burn earns Points at 20% of its tribute.',
    // ── Buying (SCRUM-150) ────────────────────────────────────────
    'store.buyTitle': 'Buy this offering?',
    'store.buyBody': '%{name} — %{points} Store Points. It lands in your offerings, ready to burn.',
    'store.buyBodyBundle': '%{name} — %{points} Store Points. It lands as one of each standard offering, ready to burn.',
    // ── SCRUM-241 — the decorations tab buys too, so the modal needs a DECORATION promise ──────────
    // ⚠️ The offering body's *"lands in your offerings, ready to burn"* is a FALSE statement about a permanent
    // decoration: it is never burned and it is not an offering. Its own title too — "Buy this offering?" asks the
    // wrong question on that tab.
    'store.buyTitleDecoration': 'Buy this decoration?',
    'store.buyBodyDecoration': '%{name} — %{points} Store Points. It becomes yours to place on the shrine.',
    // ── …and a CASH variant for every class whose card draws a cash pill (SCRUM-241) ───────────────
    // ⚠️ The owner's review: *"the confirmation dialog only mentions the points costs not the cash cost."* The
    // dialog was contradicting the card behind it, which shows both. ⚠️ The cash rail is still unbuilt (SCRUM-212),
    // so the modal's own `store.cashNotOpen` note is what tells the player cash is not open yet — these strings
    // only stop the dialog HIDING a price the card already displayed.
    'store.buyBodyCash': '%{name} — %{points} Store Points or $%{cash}. It lands in your offerings, ready to burn.',
    'store.buyBodyBundleCash': '%{name} — %{points} Store Points or $%{cash}. It lands as one of each standard offering, ready to burn.',
    'store.buyBodyDecorationCash': '%{name} — %{points} Store Points or $%{cash}. It becomes yours to place on the shrine.',
    // ── REFUSALS (SCRUM-242) — the server types the reason; these are the words ────────────────
    // ⚠️ Every one of these REPLACES a raw Postgres message that used to reach the screen. `refused` is
    // the fallback for an error with no typed reason — an unexplained failure gets an honest line, never
    // a database sentence.
    'store.refused': 'That purchase could not be completed just now — please try again.',
    'store.refusedFunds': 'You need %{short} more Store Points — this costs %{needed}, and your wallet has %{available}.',
    'store.refusedBusy': 'The shrine is busy — try again in a moment.',
    'store.refusedUnknown': 'That item is not in the store.',
    'store.refusedUnpriced': 'That item has no price yet.',
    'store.refusedReplayed': 'That purchase has already gone through.',
    'store.refusedSignIn': 'Sign in to buy from the store.',
    'store.buyConfirm': 'Buy',
    'store.unreachable': 'The store could not be loaded just now.',
    'collection.title': 'Collection',
    'collection.burnedLabel': 'offerings burned',
    'collection.collectedLabel': 'items collected',
    // ⚠️ `×` is U+00D7, the multiplication sign — the board's glyph, not the letter `x`.
    'collection.meta': 'burned ×%{count}',
    'collection.emptyFirst1': 'Nothing here yet',
    'collection.emptyFirst2': 'your first burn lands here',
    'collection.emptyNext1': 'Offer something new',
    'collection.emptyNext2': 'and it lands here',
    'collection.note': 'Every offering you burn is kept here.',
    // ⚠️ A FAILED read says so — it must NOT render as the empty state, for the reason `hist.unreachable` records.
    'collection.unreachable': 'Your collection could not be loaded just now.',
    'profile.title': 'Profile',
    'profile.rowHistory': 'History',
    'profile.rowHistorySub': 'Recent burns & offerings',
    'profile.rowCollection': 'Collection',
    'profile.rowCollectionSub': 'Items you kept',
    'profile.rowSettings': 'Settings',
    'profile.rowSettingsSub': 'Language · notifications · privacy',
    'profile.tributeLabel': 'Tribute Points',
    // ── The USER'S OWN NAME (SCRUM-214(A) option B) ──────────────────────────
    // ⚠️ This is the person's name on their own profile — NOT the clan's name (Clan page) and NOT the league
    // pseudonym (doc 13 §4, never shown as a name). The hint says so, because the three are easy to confuse.
    'profile.namePrompt': 'Add your name',
    'profile.nameRow': 'Your name',
    'profile.nameNotSet': 'Not set yet',
    'profile.nameHint': "Your own name, for your profile. Your clan's name lives on the Clan page.",
    // ⚠️ THE LIMIT IS ITS OWN LINE, NOT A CLAUSE INSIDE THE HINT (owner, 2026-11-08: *"i dont see one when i go
    // to change the name"*). Buried at the end of a paragraph it read as boilerplate. It now has one job and its
    // own styled row in the sheet, because it is a COST the user is about to pay.
    'profile.nameLimitNote': 'You can change your name once every %{days} days.',
    'profile.namePlaceholder': 'e.g. Ah Gwee',
    'profile.nameSave': 'Save name',
    'profile.nameSaving': 'Saving…',
    'profile.nameEmpty': 'Enter a name first.',
    'profile.nameTooLong': 'That name is too long.',
    'profile.nameFailed': 'The name was not saved — try again.',
    // ⚠️ The once-a-week limit (SCRUM-223). ⚠️ `{days}` is the DATABASE's interval and `{remaining}` is this
    // user's wait — two different numbers. Reusing one placeholder for both would print "once every 2 days" to
    // someone with 2 days left.
    'profile.nameLockedSub': 'Change again in %{remaining} days',
    'profile.nameTooSoon': 'A name can be changed once every %{days} days. Try again in %{remaining} days.',
    // ⚠️ The tablet sheet (SCRUM-146 · SCRUM-168). Every limit named here is the DB's own.
    // ⚠️ The sheet's copy is `EN · 1s Ancestor sheet` / `EN · 1s2 … / edit mode`, read off
    // Penpot 2026-11-01 — NOT written here. The title says *ancestor* (the person), not
    // *tablet* (the object), which is the board's own wording.
    'ancestor.titleAdd': 'Add an ancestor',
    'ancestor.titleEdit': 'Edit ancestor',
    'ancestor.sheetSub': 'Their name is painted onto the tablet',
    'ancestor.surname': 'Surname',
    'ancestor.givenName': 'Given name',
    'ancestor.labelGivenOptional': 'Given name (optional)',
    'ancestor.relationship': 'Relationship',
    'ancestor.placeOnAltar': 'Place on altar',
    'ancestor.remove': 'Remove',
    'ancestor.previewCaption': 'Tablet preview',
    // ⚠️ The empty preview's placeholder — the board's own `preview · tablet · text (姓)`,
    // i.e. the word "surname" standing where the name will be painted. Same in both locales.
    'ancestor.previewPlaceholder': '姓',
    // ⚠️ The board's rule, verbatim — it is the ONLY place the 3-character limit and the
    // 姓+氏 fallback are explained to the user, and `tabletName()` implements both.
    'ancestor.sheetHint': 'Surname + given name paint up to 3 characters. No given name → 姓 + 氏, the traditional short form.',
    // ⚠️ The relationship chips write their OWN label into the free-text column — see
    // `RELATIONSHIP_CHIPS`. `—` is the chip that clears it.
    'ancestor.rel.none': '—',
    'ancestor.rel.grandfather': 'Grandfather',
    'ancestor.rel.grandmother': 'Grandmother',
    'ancestor.rel.father': 'Father',
    'ancestor.rel.mother': 'Mother',
    'ancestor.problemSurname': 'A surname is required.',
    'ancestor.problemTooLong': 'Too long — the limit is %{max} characters.',
    'ancestor.capReached': 'The altar holds %{cap} tablets. Archive one to add another.',
    'ancestor.archiveConfirm': 'An archived tablet leaves the altar. This cannot be undone.',
    // ⚠️ `caption · altar state` on `EN · 1b Home / tablets (carousel)`, read 2026-11-01. The
    // singular is OURS: the board only draws the 3-tablet case, and "1 ancestors" is not copy.
    'home.altarFilledOne': 'One ancestor enshrined — swipe or tap a tablet to edit.',
    'home.altarFilled': '%{count} ancestors enshrined — swipe or tap a tablet to edit.',
    /** ⚠️ Spoken names for the carousel arrows (`EN · 1b`): they are the only way to reach a tablet that is off-screen. */
    'home.prevTablet': 'Previous tablet',
    'home.nextTablet': 'Next tablet',

    // ── the throw (doc 05 §2 — the four bands) ────────────────────────────
    'band_bullseye': 'Bullseye',
    'band_devout': 'Devout',
    'band_graze': 'Graze',
    'band_miss': 'Miss',
    'reward.newGround': 'New ground',

    // ── clans & invites (doc 15 §8, doc 07 §4.6) ──────────────────────────
    'clan.forkJoin': 'Join a Clan',
    'clan.forkJoinHint': 'A family member sent you a link? Enter the code.',
    'clan.forkCreate': 'Create a Clan',
    'clan.forkCreateHint': "Start your family's altar.",
    'clan_name': 'Clan name',
    'clan.youWillBeHead': 'You will be the Clan Head.',
    'clan_code': 'Enter clan code',
    'clan_preview': '%{name} · %{ancestors} ancestors · %{members} members',
    'clan_welcome': 'Welcome to %{name}.',
    'clan.alreadyMember': 'You are already a member of this clan.',
    'clan.invalidCode': 'That invite code is not valid.',
    // ⚠️ A SECOND message for a SECOND fact: an unreachable shrine is not a bad
    // code, and telling a user their family's code is wrong when it is fine is
    // how an invite never gets retried (SCRUM-50).
    'clan.unreachableCode': 'We could not reach the shrine. Your code is fine — try again.',
    'clan.inviteFamily': 'Invite your family',
    'clan.shareCode': 'Share code · Show QR · Copy link',

    // ── invites: the QR, the scanner and the held link (SCRUM-50 · doc 07 §4.6) ──
    'invite.scan': 'Scan a QR code',
    'invite.scanHint': 'Point the camera at your family’s invite code.',
    'invite.typeCode': 'Type the code instead',
    'invite.scanNeedsCamera': 'Scanning needs the camera',
    'invite.scanNeedsCameraBody': 'Allow camera access to read a family invite, or type the code.',
    'invite.grantCamera': 'Allow camera',
    'invite.unreadableLink': 'That link does not contain an invite code.',
    'invite.waiting': 'You have an invite waiting',
    'invite.waitingHint': 'Tap to join.',
    // ⚠️ `%{code}` is the whole payload — no clan name, no counts (doc 13 §4).
    'invite.heldNoIdentity':
      'Invite %{code} is saved. We will take you to the clan once your account is ready.',
    'invite.heldOffline':
      'Invite %{code} is saved. We could not reach the shrine — try again when you are back online.',
    'invite.qrFailed': 'The QR could not be drawn — share the code instead.',
    'invite.qrUnavailable': 'The QR is unavailable — share the code instead.',
    'role_head': 'Clan Head',
    'role_co_head': 'Co-Head',
    'role_elder': 'Elder',
    'role_member': 'Member',

    // ── the clan SCREENS — fork · create · join · manage (SCRUM-46 · doc 15 §4/§8) ──
    // Written from doc 15 §8's copy table (C1 fork title, C12 promote, C13 offer,
    // C17 delete) plus the statements §4 names. The screen keys the pure
    // `clan-flow.ts` returns — `ROLE_LABEL_KEY`, `promoteLabelKey`,
    // `leaveHintKey` — must exist here, and `check:lib` asserts exactly that.
    'clan.forkTitle': "Your family's altar",
    'clan.nameHint': 'e.g. 陈氏 · Tan Family',
    'clan.create': 'Create',
    'clan.join': 'Join',
    'clan.skip': 'Skip',
    'clan.next': 'Continue',
    'clan.back': 'Back',
    'clan.invite': 'Invite family',
    'clan.copied': 'Invite code copied.',
    'clan.placeFirstTablet': 'Place your first tablet',
    'clan.offerTo': "Offer to %{name}'s ancestors",
    'clan.manage': 'Members',
    'clan.yourRole': 'Your role',
    /* SCRUM-92 — the Home pill's accessibility label (the visible text is the clan
       name + the role chip). ⚠️ The ZH side below stays TRADITIONAL, matching this
       table; the simplified/traditional question is SCRUM-95, not a per-string call. */
    'clan.pillA11y': 'Open your clan, %{name}',
    'clan.makeElder': 'Make Elder',
    'clan.makeCoHead': 'Make Co-Head',
    'clan.rename': 'Rename',
    'clan.renamePrompt': 'New clan name',
    'clan.removeMember': 'Remove',
    'clan.removeConfirm': 'Remove %{name} from the clan? Their past offerings stay.',
    'clan.leave': 'Leave this clan',
    'clan.leaveConfirm': 'Leave this clan? Your past offerings stay.',
    // ── the SCRUM-84 head-exit ramp (PM-answered 2026-10-08) ──────────────
    // The prompt is step ONE of the rule, so its copy prepares the head for the
    // question instead of refusing them.
    'clan.leaveHint': 'You will be asked who leads the clan next.',
    'clan.nameSuccessor': 'Name a successor',
    'clan.successorHint':
      'Choose who leads the clan after you — or leave it to the longest-standing elder.',
    'clan.leaveWithoutSuccessor': 'Leave without naming one',
    // the refusals, so a 中文 reader never meets the server's English sentence
    'clan.leaveNotMember': 'You are not a member of this clan.',
    'clan.leaveSelfSuccessor': 'You cannot name yourself as your successor.',
    'clan.leaveStrangerSuccessor': 'That person is not a member of this clan.',
    'clan.leaveNoSuccessor':
      'Nobody can lead after you yet. Promote a co-head first, or delete the clan.',
    'clan.successorNamed': '%{name} now leads the clan.',
    'clan.successorAuto':
      'No successor named — %{name}, the longest-standing elder, now leads the clan.',

    // ── the FIRST-RUN TUTORIAL (SCRUM-85 · the SCRUM-83 answer) ────────────
    // ⚠️ The copy must be HONEST that nothing is recorded and nothing is spent.
    // A demo the player mistakes for a real award is worse than no demo at all.
    'tutorial.badge': 'Demo',
    'tutorial.intro':
      'This first offering is a demonstration — you offer a %{item}. Nothing is recorded and no points are earned.',
    'tutorial.demoStart': 'Offer it',
    'tutorial.preparing': 'Preparing a demo offering…',
    'tutorial.preparingNote':
      'In the real ritual this is where your photo becomes a paper offering.',
    'tutorial.receiptNote': 'Demo only — no points were earned and no clan was touched.',
    'tutorial.finish': "Build your family's altar",
    'tutorial.startHint': 'First time? This one is a guided demo.',
    'tutorial.noClanNote': 'The demo needs no clan — you will create or join one next.',
    // the ACCOUNT (SCRUM-215 · ADR-004) — the boards `EN · 0d6` / `0d7` / `0c`, both locales
    'account.signupTitle': 'Create your account',
    'account.signupSub': 'Then straight to building your family altar.',
    'account.signinTitle': 'Sign in or register new account',
    'account.signinSub': 'Sign in to return to your shrine.',
    'account.emailLabel': 'EMAIL',
    'account.emailPlaceholder': 'you@example.com',
    'account.languageCaption': 'LANGUAGE',
    // ⚠️ THE PROMISE IS "ads or messages", NOT "ads or email" (owner, 2026-11-08 · SCRUM-217.2: *"we can
    // generalize the ZH to 信息 instead"*). ⚠️ The ZH draft said 邮件推送 — which quietly promised something
    // narrower than the EN sentence: only EMAIL pushes would be excluded, so an SMS, a notification or any
    // future channel fell outside the promise the user was shown. 信息推送 keeps the two languages saying the
    // same thing. `check:lib` holds this line, because a narrowing here is a privacy claim getting weaker.
    'account.privacy': 'Your email is only used to sign you in — never for ads or messages.',
    'account.create': 'Create account',
    'account.sendCode': 'Send code',
    'account.verifyTitle': 'Enter your code',
    'account.verifySub': 'Sent to %{email}',
    'account.resendIn': 'Resend code in %{time}',
    'account.resendNow': 'Resend a new code',
    'account.editEmail': 'Wrong email? Edit',
    // ⚠️ A TEMPORARY refusal, and it must not read as a broken sign-in. The server answers 429 when the
    // address was mailed too recently, so the copy names the WAIT and keeps the code road alive.
    'account.tooMany': 'A code was just sent to this address — give it a minute, then ask again.',
    'account.verify': 'Verify',
    'account.signIn': 'Sign in',
    'account.haveAccount': 'Already have an account? Sign in',
    'account.newHere': 'New here? Create an account',
    'account.emailInvalid': 'Check the email address and try again.',
    'account.codeWrong': 'That code didn’t match. Have another go.',
    'account.genericIssue': 'Something went wrong. Please try again.',
    'clan.deleteClan': 'Delete this clan',
    'clan.deleteConfirm':
      'Delete this clan? Every member loses the altar and the Book of Tributes. This cannot be undone.',

    // ── the Book of Tributes (doc 15 §7) ──────────────────────────────────
    'book_header': 'Book of Tributes',
    'book_outside': 'A member made this offering.',
    'book_window': 'Showing the last month.',
    // ⚠️ SCRUM-122 / SCRUM-144 — the Book's EMPTY state. ✅ **SIGNED OFF 2026-10-31 (option A)**:
    // it is doc 15 §8's row **C18**, the copy table of record. ⚠️ Until then it was a marked
    // PROPOSAL — §8 carried no empty-state row (C14–C16 only), so the ZH could not be taken from
    // the table without inventing it. `check:copy` rule 4 now holds §8 ↔ these keys, so a row
    // that goes missing again turns the gate red instead of shipping an invented string.
    'book_empty': 'No offerings yet. The first one will appear here.',

    // ── the LEAGUE BOARD (SCRUM-11 step 6 · doc 07 §4.7 · doc 18 E7) ───────
    'league.title': 'League',
    'league.week': '%{from} – %{to}',
    'league.yourRank': 'Your rank',
    'league.rankN': '#%{rank}',
    'league.points': '%{points}',
    'league.you': 'You',
    'league.families': '%{count} families',
    'league.zones': 'The top 3 rise · the bottom 3 fall',
    'league.live': 'Live',
    'league.unreachable': 'The board could not be reached.',
    // ⚠️ The SERVER's `note` is EN prose and is deliberately NOT rendered — a ZH
    //    screen cannot localise it. The two states it names are expressed here
    //    instead, chosen from `cohortId === null` / week dates. See league-api.ts.
    'league.noWeek': 'The league opens with the first weekly roll.',
    'league.notPlaced': 'You are not in a cohort this week — the next roll places you.',
    // ⚠️ THE MOMENT (SCRUM-111 answer C). ONLY the promoted pair animates — see
    //    `promotionMoment()` in domain/league.ts for why a demotion must not, and
    //    note that the demoted copy names no fault: no "you lost", no "don't slip".
    // ⚠️ THE BODIES USED TO RESTATE THE MECHANISM ("three families rise each week",
    //    "your family stays in %{tier}"), which the TITLE and the tier delta already
    //    say — the PM's review, 2026-10-12. Each body now carries only what the
    //    title cannot: where the new week STARTS (promoted), that it starts at all
    //    (demoted), and that points reset weekly (held). ⚠️ Held no longer takes
    //    `%{tier}` for the same reason — the title names the rung.
    'league.momentPromotedTitle': 'Risen to %{tier}',
    'league.momentPromotedBody': 'A new week begins a rung higher.',
    'league.momentDemotedTitle': 'Moved to %{tier}',
    'league.momentDemotedBody': 'A new week begins today.',
    'league.momentHeldTitle': 'Held at %{tier}',
    'league.momentHeldBody': 'Points reset every week.',

    // ── privacy (doc 13 §5/§8, ADR-007) ───────────────────────────────────
    'privacy.firstRun':
      "Your photos, your ancestors' names, and where you pay tribute stay in your account. We use them only to make your offering — your photo is sent to our AI stylization provider fal.ai (United States) to render it. Never sold, never in ads.",
    'privacy.rawPhotoNote':
      'Your original photo is deleted automatically a week after the offering is ready.',
    // ⚠️ NEW 2026-11-30 (SCRUM-251) — doc 13 §5's N3 and N4, verbatim, beside N1/N2 so the
    // four notices have ONE home. The first-run screen renders all four and records each answer.
    'privacy.ritualConsent': 'This app records your ancestral tributes. Continue?',
    'privacy.analyticsOptIn':
      'Help us improve — share anonymous usage. Never your photos, names, or location.',
    'delete_title': 'Delete everything',
    'delete_confirm': 'Delete everything? This cannot be undone.',
} as const;
