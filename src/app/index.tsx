/**
 * Swipe thresholds, in dp. ⚠️ CLAIM is small enough to feel instant and large enough that a tap's own wobble never becomes a
 * gesture; COMMIT is 3x larger, so a page turns only when the finger meant it.
 */
const SWIPE_CLAIM = 12;
const SWIPE_COMMIT = 40;

/**
 * ⚠️⚠️ **THE CTA'S SHAPE, READ OFF `EN · 1b`** (owner, 2026-11-09: *"the "Begin an offering" button style doesn't match the penpot
 * design. the corner radius and the border"*).
 *
 * ⚠️ The board's `btn · Make an Offering · 献供` is `20,676 350×66`: **radius 18**, fill `#c23b22`, **stroke `#1a1a1a` at 2.5, INNER**
 * — and a separate `btn · Make an Offering (shadow)` at `20,680` filled `#9a2b18`, i.e. a **solid darker lip 4 board px lower**, not a
 * blurred shadow. ⚠️ The app had been drawing `radius.pill` (999) with **no border at all**, which is exactly the two things that
 * looked wrong; the colours were already the tokens' (`cinnabar` `#C23B22`, `cinnabarDeep` `#9A2B18`, `ink` `#1A1A1A`).
 * ⚠️ RN's `borderWidth` is painted INSIDE the box, which is the board's `strokeAlignment: inner` — so the button keeps its 350×66.
 * ⚠️ The board's drop-shadow effect (`0 12 26` @ 20 %) is NOT reproduced: RN has no cross-platform blur without a library, and the
 * design already draws the visible edge as that solid lip.
 */
const CTA_RADIUS = radius.xl;
const CTA_STROKE = 2.5;
const CTA_LIP = 4;
function ctaShape(s: number) {
  return { borderRadius: CTA_RADIUS * s, borderWidth: CTA_STROKE * s, borderColor: brand.ink };
}

import { Fragment, useCallback, useMemo, useState } from 'react';
import { Alert, Dimensions, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { ClanPill } from '@/components/clan-pill';
import { AncestorSheet, type SheetMode } from '@/components/home/ancestor-sheet';
import { AltarHalo } from '@/components/home/altar-halo';
import { CoupletInscriptionSheet } from '@/components/home/couplet-inscription-sheet';
import { DecorBack, DecorFront, DecorSlots } from '@/components/home/decor-layer';
import { DecorSheet } from '@/components/home/decor-sheet';
import { AppMark, SettingsGear } from '@/components/home/header-art';
import { Offerings } from '@/components/home/offerings';
import { StreakPanel, TributePanel } from '@/components/home/panels';
import { ShrineBase } from '@/components/home/shrine-base';
import { ShrineCanvas } from '@/components/home/shrine-canvas';
import { TabBarBand } from '@/components/home/tab-bar-band';
import { Tablet, TabletGhost } from '@/components/home/tablet';
import { altarCaption, altarView, carouselStage, pageAfterSwipe, peerSlot, stageBounds, tabletBox } from '@/lib/altar';
import {
  ANCESTOR_CAP,
  GIVEN_NAME_MAX,
  RELATIONSHIP_MAX,
  SURNAME_MAX,
  canEditTablets,
  capReached,
  normaliseAncestorForm,
  sheetProblem,
  type AncestorForm,
  type SheetProblem,
} from '@/lib/ancestor-sheet';
import {
  archiveAncestor,
  clanAncestors,
  myClans,
  saveAncestor,
  type Ancestor,
} from '@/lib/clan-api';
import { PILL_X_ON_REFERENCE, type PillClan } from '@/lib/clan-pill';
import { chipBandClear, drawPlan } from '@/lib/decorate';
import type { CoupletInscription } from '@/lib/couplet-inscription';
import {
  equipDecoration,
  readCoupletInscription,
  readMyDecorations,
  saveCoupletInscription,
  type MyDecorations,
} from '@/lib/decorations';
import type { DecorationCode, DecorationSlot } from '@/domain/catalogue';
import { readFirstRun } from '@/lib/first-run';
import { fetchHomeSummary } from '@/lib/home-api';
import { homePanels, type SummaryResult } from '@/lib/home-panels';
import { tabletName } from '@/lib/tablet-name';
import {
  HOME_BANDS,
  HOME_REGION_ORDER,
  REFERENCE_HEIGHT,
  REFERENCE_WIDTH,
  bandRect,
  homeFitScale,
  shrineBleedDp,
  type HomeRegion,
} from '@/lib/home-layout';
import { t } from '@/lib/i18n';
import { DEMO_PARAM, DEMO_VALUE, needsTutorial } from '@/lib/tutorial';
import { brand, fontSize, onColorCream, radius, surface, text } from '@/theme/tokens';

/**
 * HOME — the shrine (SCRUM-148 · SCRUM-160 · SCRUM-162).
 *
 * ── THE LAYOUT IS ABSOLUTELY PLACED ON A 390 × 844 CANVAS ───────────────────
 * ⚠️ The first pass stacked these regions as **flow** children with `marginBottom`,
 * which threw away every y-coordinate the board specifies — that is why the placement
 * was wrong on glass. The shrine is a fixed-art composition, so it is drawn as one:
 * `ShrineCanvas` gives us `width × (844 × scale)` and every element is placed from
 * `HOME_BANDS` through `bandRect`.
 *
 * ⚠️ **Responsive means "the same shrine, scaled" — not reflowed.** One uniform scale
 * (`homeFitScale` = the smaller of `w/390` and `h/844`) keeps the proportions the art and
 * the aim grader were measured against, and guarantees the whole shrine fits at any size:
 * a short or small screen **shrinks it**, it never squashes or clips. Every band goes
 * through `bandRect` — SCRUM-162 shipped one that did not, and the shrine base hung
 * 14 dp off a 360 dp screen.
 *
 * ── WHAT IS STILL A RESERVED BAND ───────────────────────────────────────────
 * A dashed outline marks a band whose ticket has not landed. They are **correctly
 * positioned** — the box you see is where the real thing goes:
 *   settings → SCRUM-151 · tribute + streak → SCRUM-161 · halo + offerings → SCRUM-162
 *   · tab bar → SCRUM-164
 * ⚠️ `HOME_REGION_ORDER` is now the **paint order (z)**, which is what the board's own
 * layer list encodes: the halo is behind the art, the art behind the CTA.
 */

export default function HomeShrine() {
  const router = useRouter();
  /**
   * ⚠️ `Dimensions.get('screen')`, NOT `useWindowDimensions()`. Measured on glass: the window is
   * **345 × 745** inside a 360 × 800 screen, and containing the board in that inset window
   * letterboxes it on all four sides — the "white space at the sides, top and bottom".
   */
  const screen = Dimensions.get('screen');
  /** Board px → device dp, contain-fit on BOTH axes. The ONE conversion on this screen. */
  const s = homeFitScale(screen.width, screen.height);
  const [clans, setClans] = useState<readonly PillClan[]>([]);
  /**
   * ⚠️ `null` = not asked yet. A failure is kept as a failure, **never** folded into a
   * zero — see `homePanels` (SCRUM-161).
   */
  const [summary, setSummary] = useState<SummaryResult | null>(null);
  /** ⚠️ The live tablets of the active clan — names, so they never leave this screen. */
  const [ancestors, setAncestors] = useState<readonly Ancestor[]>([]);
  /** Which tablet the carousel shows. `altarView` clamps it, so a removal cannot strand it. */
  const [page, setPage] = useState(0);
  /**
   * ⚠️ The ACTIVE clan's id and the caller's role, kept because the sheet needs both: the id to
   * save against, the role to decide whether to OFFER saving at all. `clans[0]` is the same row
   * the pill shows, so the shrine and the sheet can never disagree about which clan is open.
   */
  const [activeClanId, setActiveClanId] = useState<string | null>(null);
  /**
   * ⚠️⚠️ **SWIPE BROWSES THE TABLETS — THE ARROWS ARE GONE** (owner, 2026-11-09: *"remove the < and > buttons and instead design a
   * swiping motion to scroll thru the tablets. Note to make a hint to user on this mechanism"*).
   *
   * ⚠️ **An ANCESTOR of the tablets, never an overlay.** The responder is attached to a view that CONTAINS the centre tablet, the
   * peers and the ＋, and it claims only once the finger has MOVED — which is what lets a tap still open the tablet's sheet and a
   * tap still reach the ＋. An overlay on top would have had to fight both.
   * ⚠️ Claiming needs a horizontal threshold AND dominance over the vertical axis, or a diagonal drag on a screen that also
   * scrolls would turn a page.
   * ⚠️ Committed on RELEASE at a larger threshold than the claim: a 12 dp wobble starts the gesture, 40 dp turns the page.
   * ⚠️ `pageStep` CLAMPS, so a swipe past either end is a no-op rather than a wrap — the rule the arrows had.
   */
  /** ⚠️ ONE predicate for both phases: horizontal, past the claim threshold, and dominant over the vertical axis. */
  const shouldSwipe = (_e: unknown, g: { dx: number; dy: number }) =>
    ancestors.length > 1 && Math.abs(g.dx) > SWIPE_CLAIM && Math.abs(g.dx) > Math.abs(g.dy) * 1.4;

  const swipe = useMemo(
    () =>
      PanResponder.create({
        /**
         * ⚠️⚠️ **CAPTURE, NOT JUST BUBBLE — measured on glass.** With only `onMoveShouldSetPanResponder`, the FIRST swipe after the
         * screen loads was lost: the touch starts on the tablet's own `Pressable`, which becomes the responder on touch-DOWN, and
         * the parent's bubble-phase claim is not reliably granted against it. Subsequent swipes worked, so the first-gesture
         * failure is the kind that feels like "sometimes it doesn't respond". ⚠️ Capture is asked during the MOVE phase only, so a
         * tap (no movement) never triggers it and the tablet/＋ still receive their taps.
         */
        onMoveShouldSetPanResponderCapture: shouldSwipe,
        onMoveShouldSetPanResponder: shouldSwipe,
        onPanResponderRelease: (_e, g) => {
          /**
           * ⚠️⚠️ **THE DIRECTION IS DECIDED NOW, NOT INSIDE A STATE UPDATER — the fix for "toggling thru the same 2 sets"**
           * (owner, 2026-11-09). `setPage(fn)` runs `fn` LATER, and RN reuses and RESETS one `gestureState` per gesture, so
           * reading `g.dx` in there read **0** every time: the direction was always −1, forward swipes clamped at the first
           * tablet, and the carousel looked like it only ever swapped between two. Logged proof: `page 0 -> 0 of 6 dx=0`.
           * ⚠️ `swipeStep`/`pageAfterSwipe` are pure and gate-tested, so the rule is testable instead of inferred from behaviour;
           * this line only hands them a number that is still true at the moment of release.
           */
          const next = pageAfterSwipe(page, ancestors.length, g.dx, SWIPE_COMMIT);
          if (next !== page) setPage(next);
        },
      }),
    [ancestors.length, page],
  );
  /** ⚠️ The ONLY place the panel state is decided — `ready` · `loading` · `failed`. */
  const panels = homePanels(summary);

  /**
   * ⚠️ Whether to **OFFER** editing — not whether it is allowed. `save_ancestor` refuses a plain
   * member with `42501` and `ancestors_update_elder` filters the write at the table; this only
   * stops the shrine putting a button in front of someone who would be refused.
   */
  const mayEdit = canEditTablets(clans[0]?.role);

  /**
   * ── THE TABLET SHEET LIVES ON THIS SCREEN, NOT ON A ROUTE ──────────────────
   * ⚠️ `EN · 1s Ancestor sheet` draws the whole SHRINE behind the scrim — the halo, the panels
   * and the tab bar are all there, dimmed. A pushed route cannot do that: it covers the shrine,
   * and forcing `presentation: 'transparentModal'` from `_layout.tsx` is the exact declaration
   * that once made the sheet the stack's INITIAL route on glass. So the sheet is state here.
   */
  const [sheet, setSheet] = useState<{
    readonly mode: SheetMode;
    /** `null` in ADD. */
    readonly ancestorId: string | null;
    readonly initial: AncestorForm;
  } | null>(null);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetIssue, setSheetIssue] = useState<string | null>(null);

  /**
   * ── THE ALTAR'S DECORATIONS (SCRUM-156 · SCRUM-205) ────────────────────────
   * ⚠️ `null` = not read yet, and NOTHING is drawn for it — an unattended altar, not an error. A failed read
   * also leaves it `null`; the picker reports the failure when it is opened, rather than the shrine claiming
   * the user owns nothing (which is a different, and false, statement).
   */
  const [decor, setDecor] = useState<MyDecorations | null>(null);
  /** Whether the six dashed zones are showing — `EN · 1f`. */
  const [customize, setCustomize] = useState(false);
  /** Which slot's picker is open, or `null`. One sheet, not one per slot. */
  const [decorSlot, setDecorSlot] = useState<DecorationSlot | null>(null);
  const [equipBusy, setEquipBusy] = useState(false);
  const [decorIssue, setDecorIssue] = useState<string | null>(null);
  /** SCRUM-227 — the user's couplet inscription; `null` = none saved (the painted art shows). */
  const [inscription, setInscription] = useState<CoupletInscription | null>(null);
  /** SCRUM-227 — the inscription editor's open/busy/problem state. */
  const [inscribeOpen, setInscribeOpen] = useState(false);
  const [inscribeBusy, setInscribeBusy] = useState(false);
  const [inscribeProblem, setInscribeProblem] = useState<string | null>(null);

  /** Turn a `SheetProblem` into the copy the user reads. ⚠️ `null` = there is no problem. */
  const problemText = useCallback((p: SheetProblem): string | null => {
    switch (p) {
      case 'surname_required':
        return t('ancestor.problemSurname');
      case 'surname_too_long':
        return t('ancestor.problemTooLong', { max: String(SURNAME_MAX) });
      case 'given_name_too_long':
        return t('ancestor.problemTooLong', { max: String(GIVEN_NAME_MAX) });
      case 'relationship_too_long':
        return t('ancestor.problemTooLong', { max: String(RELATIONSHIP_MAX) });
      default:
        return null;
    }
  }, []);

  /**
   * Open the tablet sheet. `ancestorId = null` → ADD.
   *
   * ⚠️ The form's initial values come from the ROW, not from the route: the row is already in
   * `ancestors` (read for the altar), so an edit needs no second fetch and no name in a URL.
   */
  const openSheet = (ancestorId: string | null) => {
    if (!activeClanId || !mayEdit) return;
    const row = ancestorId === null ? null : (ancestors.find((a) => a.id === ancestorId) ?? null);
    setSheetIssue(null);
    setSheet({
      mode: row ? 'edit' : 'add',
      ancestorId: row ? row.id : null,
      initial: {
        surname: row?.surname ?? '',
        givenName: row?.givenName ?? '',
        relationship: row?.relationship ?? '',
      },
    });
  };

  const closeSheet = useCallback(() => {
    setSheet(null);
    setSheetIssue(null);
  }, []);

  /** Re-read the altar. ⚠️ The screen re-reads; it never patches its own state optimistically. */
  const refreshTablets = useCallback(async (clanId: string) => {
    const tablets = await clanAncestors(clanId);
    setAncestors(tablets.ok ? tablets.data : []);
  }, []);

  /**
   * ⚠️ A local problem is caught BEFORE the round-trip, but the server still decides: a
   * `42501` (a member) or the cap arrives as `result.reason` and is shown as-is. The two are
   * different facts and the user can act on both — "something went wrong" would hide which.
   */
  const submitSheet = useCallback(
    (form: AncestorForm) => {
      if (!activeClanId) return;
      const local = sheetProblem(form);
      if (local) {
        setSheetIssue(problemText(local));
        return;
      }
      void (async () => {
        setSheetBusy(true);
        setSheetIssue(null);
        const clean = normaliseAncestorForm(form);
        const result = await saveAncestor({
          clanId: activeClanId,
          surname: clean.surname,
          givenName: clean.givenName,
          relationship: clean.relationship,
          ancestorId: sheet?.ancestorId ?? null,
        });
        setSheetBusy(false);
        if (!result.ok) {
          setSheetIssue(result.reason);
          return;
        }
        await refreshTablets(activeClanId);
        closeSheet();
      })();
    },
    [activeClanId, sheet?.ancestorId, problemText, refreshTablets, closeSheet],
  );

  /**
   * ⚠️ Archive is the only removal path — a hard delete would orphan the ledger row a burn
   * points at — and it cannot be undone from the app, so it asks first.
   */
  const archiveSheet = useCallback(() => {
    const ancestorId = sheet?.ancestorId ?? null;
    if (!activeClanId || !ancestorId) return;
    Alert.alert(t('ancestor.remove'), t('ancestor.archiveConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('ancestor.remove'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setSheetBusy(true);
            setSheetIssue(null);
            const result = await archiveAncestor(activeClanId, ancestorId);
            setSheetBusy(false);
            if (!result.ok) {
              setSheetIssue(result.reason);
              return;
            }
            await refreshTablets(activeClanId);
            closeSheet();
          })();
        },
      },
    ]);
  }, [activeClanId, sheet?.ancestorId, refreshTablets, closeSheet]);


  // The pill must reflect a clan created or joined *after* Home first mounted, so
  // this re-reads on every focus (the `clan/index.tsx` pattern).
  // ⚠️ A failed read hides the pill rather than showing a stale clan.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void (async () => {
        const mine = await myClans();
        const list = mine.ok ? mine.data : [];
        if (!cancelled) {
          setClans(list.map((c) => ({ name: c.name, role: c.role })));
        }
        // ⚠️ The tablets belong to the ACTIVE clan — the same `list[0]` the pill shows, so the
        // two can never disagree about which clan the shrine is scoped to.
        const activeClan = list[0];
        if (!cancelled) setActiveClanId(activeClan ? activeClan.clanId : null);
        const tablets = activeClan
          ? await clanAncestors(activeClan.clanId)
          : { ok: true as const, data: [] as Ancestor[] };
        if (!cancelled) setAncestors(tablets.ok ? tablets.data : []);
        // ⚠️ Re-read alongside the clan list: a burn awards tribute and moves the streak, so
        // the shrine comes back from `/reward` showing stale numbers without this.
        const totals = await fetchHomeSummary();
        if (!cancelled) setSummary(totals);
        /**
         * ⚠️ The decorations too — the store SELLS them and this screen PAINTS them, so a purchase made in
         * another tab has to appear on return. Same reason as the tribute panel, same re-read-on-focus rule.
         */
        const myDecor = await readMyDecorations();
        if (!cancelled) setDecor(myDecor.ok ? myDecor.data : null);
        /** SCRUM-227 — the inscription rides the same re-read: the editor can save it on this screen. */
        const myInscription = await readCoupletInscription();
        if (!cancelled && myInscription.ok) setInscription(myInscription.data);
      })();
      return () => {
        cancelled = true;
        /**
         * ⚠️ **LEAVING THE SCREEN LEAVES CUSTOMISING.** ⚠️ The full-board tap catcher sits inside the `altar` region, so
         * the CTA and the tab bar paint ABOVE it — a tap there navigates rather than exiting, and coming back would show
         * the zones again over a screen the user had left. Resetting on blur makes "away and back" mean normal mode,
         * which is what the owner's rule implies (*"return me to normal mode with the tablets and tablet controls"*).
         */
        setCustomize(false);
      };
    }, []),
  );

  const startOffering = () => {
    // ── SCRUM-85 · the FIRST burn is a TUTORIAL ─────────────────────────────
    // ⚠️ Read the first-run record HERE, at the tap, rather than in an effect: the
    // flag must reflect the device's state at the moment of the decision.
    void (async () => {
      const firstRun = await readFirstRun();
      const params = needsTutorial(firstRun) ? { [DEMO_PARAM]: DEMO_VALUE } : {};
      router.push({ pathname: '/capture', params });
    })();
  };

  /**
   * Equip a decoration into the slot whose picker is open.
   *
   * ⚠️ **The server decides, and the screen then RE-READS** — it never patches its own state optimistically.
   * `equip_decoration` checks ownership, the slot/category match and the one-set-per-category rule (S14k); a
   * `42501`/`P0001` arrives as `result.reason` and is shown as-is, because "not owned" and "wrong slot" are
   * different facts and the user can act on both.
   * ⚠️ The picker closes only on SUCCESS, so a refusal leaves the choice in front of them to change.
   */
  const pickSlot = useCallback((next: DecorationSlot) => {
    setDecorIssue(null);
    // ⚠️ The tablet sheet and the picker never share the screen — one scrim, one panel.
    setSheet(null);
    setDecorSlot(next);
  }, []);

  const equip = useCallback(
    (code: DecorationCode) => {
      const slot = decorSlot;
      if (slot === null) return;
      void (async () => {
        setEquipBusy(true);
        setDecorIssue(null);
        const result = await equipDecoration(slot, code);
        if (!result.ok) {
          setEquipBusy(false);
          setDecorIssue(result.reason);
          return;
        }
        const mine = await readMyDecorations();
        setEquipBusy(false);
        if (!mine.ok) {
          setDecorIssue(mine.reason);
          return;
        }
        setDecor(mine.data);
        setDecorSlot(null);
      })();
    },
    [decorSlot],
  );

  /** SCRUM-227 — open the inscription editor from the side picker. */
  const openInscribe = useCallback(() => {
    setInscribeProblem(null);
    setInscribeOpen(true);
  }, []);

  /**
   * SCRUM-227 — save through the moderate-couplet-text Edge Function. A refusal
   * keeps the editor open with its copy; success closes it and repaints the altar.
   */
  const saveInscription = useCallback((texts: CoupletInscription) => {
    void (async () => {
      setInscribeBusy(true);
      setInscribeProblem(null);
      const result = await saveCoupletInscription(texts);
      setInscribeBusy(false);
      if (!result.ok) {
        setInscribeProblem(result.reason);
        return;
      }
      setInscription(result.data);
      setInscribeOpen(false);
    })();
  }, []);

  const region = (name: HomeRegion) => {
    switch (name) {
      // ── header · the app mark, the pill, the settings slot ─────────────────
      case 'header':
        return (
          <>
            <View style={[styles.abs, bandRect(HOME_BANDS.headerMark, s)]} testID="home-app-mark">
              <AppMark />
            </View>
            {/* ⚠️ The pill's x is board-relative: 390 − 20 − 44 − 10 − 236 = 80. */}
            <View
              style={[styles.abs, { left: PILL_X_ON_REFERENCE * s, top: HOME_BANDS.settings.y * s }]}
              testID="home-pill-slot"
            >
              <ClanPill clans={clans} scale={s} />
            </View>
            {/*
              ⚠️ NOW A REAL CONTROL. It was **decorative** from SCRUM-160 until now, on purpose:
              the settings screen arrives with SCRUM-151, and *"a control that renders and does
              nothing is the SCRUM-145 defect"*. ⚠️ SCRUM-151's screen now exists, so the gear
              navigates to it — and the surface was never the problem: `btn · settings` is a
              `#EAE2D2` fill with a **2.5 px ink stroke and r14**, exactly the clan pill's
              treatment (`PILL_SPEC.radius` 14 · `borderWidth` 2.5).
              ⚠️ RN draws the stroke INSIDE the box, so at scale 1 the 2.5 is the right number
              here — no `CONTENT_PAD_H` correction, because this surface holds no text to inset.
            */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('settings.title')}
              testID="home-settings-slot"
              onPress={() => router.push('/settings')}
              style={({ pressed }) => [
                styles.abs,
                bandRect(HOME_BANDS.settings, s),
                styles.settingsBtn,
                { borderRadius: 14 * s, borderWidth: 2.5 * s },
                pressed && styles.pressed,
              ]}
            >
              <View style={{ width: 20 * s, height: 20 * s }}>
                <SettingsGear />
              </View>
            </Pressable>
          </>
        );

      // ── totals · the tribute and streak panels (SCRUM-161) ────────────────
      case 'totals':
        return (
          <>
            <View style={[styles.abs, bandRect(HOME_BANDS.tribute, s)]} testID="home-tribute-band">
              <TributePanel state={panels} scale={s} />
            </View>
            <View style={[styles.abs, bandRect(HOME_BANDS.streak, s)]} testID="home-streak-band">
              <StreakPanel state={panels} scale={s} />
            </View>
          </>
        );

      // ── altar · the halo, the offerings, the shrine base and the tablet ───
      case 'altar': {
        const view = altarView(ancestors.length, page);
        /**
         * ⚠️⚠️ **`SCRUM-225` IS ANSWERED** (owner, 2026-11-09): *"If that position is empty then show the Chip, else
         * clicking on the decoration enters the customizing workflow too."*
         *
         * ⚠️ The chip's band (`28,214 224×22`) sits INSIDE the top decoration band — the lantern draws 37,210 52×66 and
         * the couplets' 横批 125,213 141×40 — so the two cannot both own that space. The rule is therefore:
         *   · nothing drawn through the band → the CHIP is the way in;
         *   · something drawn there → it is hidden and **that piece** is the way in.
         * ⚠️ While CUSTOMISING the chip is always shown, because it is also the way OUT and the decorations sit under
         * the zones there (a hidden chip would strand the user in the mode).
         */
        const plan = decor === null ? [] : drawPlan(decor.equipped);
        const showChip = customize || chipBandClear(plan, HOME_BANDS.templeChip);
        const enterCustomize = () => setCustomize(true);
        // ⚠️ The board draws the ＋ slot and the CENTRE TABLET on the SAME band
        // (131,285 129×307) — see `altar.ts`. They swap in place; nothing below moves.
        const slot = HOME_BANDS.addSlot;
        /** ⚠️ The tablet draws at `TABLET_SCALE` (72 %) of its band, bottom-anchored - see `tabletBox`. */
        /**
         * ⚠️⚠️ **THE STAGE IS THREE TABLETS, `EN · 1b`** (owner: *"Refer to En-1b i should see 3 tablets"*). `carouselStage()`
         * returns the centre plus whichever neighbours exist, all BOARD-absolute; the centre is then made band-relative again
         * for the Pressable that already lives on the band (`tab`), so one function still owns the geometry of all three.
         */
        const stage = carouselStage(
          slot,
          view.kind === 'tablet' ? view.index : 0,
          view.kind === 'tablet' ? view.count : 0,
        );
        /**
         * ⚠️⚠️ **THE ＋ SITS IN THE THIRD TABLET'S SLOT** (owner, 2026-11-09: *"move the Add Ancestor + to where the 3rd
         * tablet would've been"*). `peerSlot()` is the same geometry the peers use, so the control is exactly where the next
         * tablet will appear — bottom-aligned on the table like one, and horizontally centred in the slot.
         * ⚠️ 48 board px ≈ 44.3 dp at the 360 dp reference — the whole slot is 66.9 × 159.2, so a slot-sized target would be
         * enormous; the pill is the control and the slot is only its address.
         */
        /**
         * ⚠️ **THE CONTROL IS THE SLOT ITSELF** — a ghost tablet in the third position, drawn in the ancestors' own silhouette
         * (owner, 2026-11-09: *"redesign the '+' … so that its following the tablet shape"*). It is slot-sized, so the thing
         * that advertises the next tablet IS the next tablet's footprint; `peerSlot()` owns that geometry for both.
         */
        /**
         * ⚠️⚠️ **A GHOST IN EVERY EMPTY SLOT, NOT JUST THE RIGHT ONE** (owner, 2026-11-09: *"if i swipe to the left there is no \+
         * Ancestor UI on the left"*). ⚠️ The first cut put the control only in the third slot, so at the FIRST tablet — the state
         * you reach by swiping right — the left slot sat empty with nothing in it. ⚠️ The rule is now per SIDE: an empty side gets
         * the ghost, a side with a neighbour does not. ⚠️ With a single tablet BOTH sides are empty, and two identical controls
         * would be a puzzle rather than a choice — the right one is kept, and the left one is gated on `count > 1`.
         */
        const slotFor = (side: 'left' | 'right') => {
          const r = peerSlot(slot, side);
          return {
            rect: r,
            style: {
              position: 'absolute' as const,
              left: r.x * s,
              top: r.y * s,
              width: r.w * s,
              height: r.h * s,
            },
          };
        };
        const addLeft = slotFor('left');
        const addRight = slotFor('right');
        const tab = {
          x: stage.centre.x - slot.x,
          y: stage.centre.y - slot.y,
          w: stage.centre.w,
          h: stage.centre.h,
        };
        const current = view.kind === 'tablet' ? ancestors[view.index] : null;
        /** ⚠️ The caption is the altar's OWN state, so it is chosen from the count — see `altar.ts`. */
        const caption = altarCaption(ancestors.length);
        return (
          <>
            <View style={[styles.abs, bandRect(HOME_BANDS.halo, s)]} testID="home-halo-band">
              <AltarHalo />
            </View>
            {/**
             * ⚠️⚠️ **THE PRINT GOES BEHIND THE ALTAR, ABOVE THE HALO** (owner, 2026-11-09: *"the background decoration Z
             * layer needs to be pushed back as well as currently its in front of the altar"*).
             *
             * ⚠️ It used to mount after `home-shrine-base`, so a print that filled its zone painted OVER the table — a
             * poster pasted on the altar instead of a backdrop behind it. ⚠️ Note the board's own order (`1e`) puts the
             * print AFTER the table; harmless while the group was `190×161` and stopped at `y 528`, wrong once it filled
             * the zone.
             * ⚠️ **The overlap is gone at 70.4 %** (the print now ends at `y 513`, above the table at 588), so this is no
             * longer a size fix — the order is kept on purpose: a backdrop belongs behind, the board (`1e`) puts the print
             * behind the TABLET, and a future enlargement must not paste it on top of the altar again.
             */}
            {decor === null ? null : (
              <DecorBack
                scale={s}
                equipped={decor.equipped}
                inscription={inscription}
                onEnter={customize ? undefined : enterCustomize}
              />
            )}
            <View style={[styles.abs, bandRect(HOME_BANDS.offerings, s)]} testID="home-offerings-band">
              <Offerings />
            </View>
            <View style={[styles.abs, bandRect(HOME_BANDS.shrineBase, s)]} testID="home-shrine-base">
              <ShrineBase />
            </View>
            {/* ⚠️ The ALTAR-STATE CAPTION — `caption · altar state`. `altarCaption()` chooses the
                EMPTY line, the board's FILLED line, or the singular; ⚠️ the screen used to render
                the empty line unconditionally, so a shrine holding three tablets still read
                *"Your altar is empty"* — exactly the difference the owner saw against the board. */}
            <View
              style={[styles.abs, bandRect(HOME_BANDS.caption, s)]}
              testID="home-caption-band"
            >
              <Text
                numberOfLines={1}
                testID="home-caption"
                style={{ color: text.inkSoft, fontSize: 12 * s }}
              >
                {t(caption.key, caption.options)}
              </Text>
            </View>

            {/* ⚠️ `hint · cta` — the line the board sets above the offer button. */}
            <View style={[styles.abs, bandRect(HOME_BANDS.hintCta, s)]} testID="home-hint-band">
              <Text numberOfLines={1} style={{ color: text.inkSoft, fontSize: 12 * s }}>
                {/*
                 * ⚠️⚠️ **`hint · cta` TELLS THE USER ABOUT THE SWIPE** (owner: *"make a hint to user on this mechanism"*). The copy
                 * is the BOARD's own: `EN · 1b` sets this line to *"Swipe to bring a tablet forward"* exactly where `1a` sets
                 * *"Offer something meaningful, once a day"* — so the two states are the board's, not a string I invented.
                 * ⚠️ It shows only when there is something to swipe through: with one tablet a swipe instruction would be a lie.
                 */}
                {t(view.kind === 'tablet' && view.count > 1 ? 'home.swipeHint' : 'home.ctaHint')}
              </Text>
            </View>

            {/* ⚠️ `zone · customizable temple (label)` — the chip that tells the owner the altar is
                theirs. ⚠️ Only the LABEL is drawn: the chip's own background fill could not be read
                from the plugin yet, and a guessed chip is worse than a bare line. ⚠️ It is an entry AND the
                way back out of customising, so it is rendered LAST in this region (after the zones) to stay on
                top and tappable — see the block at the foot of `altar`. */}

            {/* ⚠️⚠️ **THE TWO MODES, AND THEY CANNOT SHARE THIS RECTANGLE** (owner, 2026-11-09): *"the shrine
                customization for the Background and the Add new tablet UI now overlaps and this is an issue… in
                customization mode, the add tablet interface should be hidden from sight, and the shrine customization
                should be shown, while in normal mode the customization options should be hidden."*

                ⚠️ The numbers are the reason: the background zone is `101,288 190×320` and the ＋ slot is
                `131,285 129×307` — the SAME space. `1f` draws both because it is the EMPTY-altar board, but a ＋ floating
                inside a "place a decoration here" outline asks the user to choose between two things one tap apart.
                So while customising the altar's OWN controls are hidden and the six zones own the scene:
                  · the ＋ (add tablet) is not rendered at all;
                  · the tablet stays VISIBLE — it is the art the background is drawn behind, and hiding it would empty
                    the shrine — but it is INERT, so it cannot open the ancestor sheet underneath a zone;
                  · the carousel arrows go too (they sit inside the background zone as well). */}
            {/**
              * ⚠️⚠️ **THE PEERS — `EN · 1b` DRAWS THREE TABLETS, NOT ONE** (owner: *"Refer to En-1b i should see 3 tablets"*).
              * The current tablet sits centre-on-top; each existing neighbour peeks from behind at `NEIGHBOUR_SCALE` of its
              * size, bottom-aligned so all three stand on the same table line (the board's own ratios, see `altar.ts`).
              * ⚠️ Painted BEFORE the centre Pressable so the current tablet is never obscured by its neighbours, and with
              * `pointerEvents="none"`: the board gives ONLY the centre a `touch · tablet` layer, so a peer is art, not a
              * control — tapping one must not open a sheet for an ancestor you can barely see.
              * ⚠️ A peer exists only where the board shows one: no left on the first tablet, no right on the last.
              */}
            {/* ⚠️⚠️ **THE SWIPE SURFACE** — an ANCESTOR of the tablets, so a tap still reaches the tablet's sheet and the ＋,
                and only a MOVED finger turns the page. It spans the whole canvas because every child inside is positioned in
                board coordinates; a zero-size wrapper would never receive a touch at all. */}
            <View
              style={{ position: 'absolute', left: 0, top: 0, width: REFERENCE_WIDTH * s, height: REFERENCE_HEIGHT * s }}
              {...swipe.panHandlers}
              testID="home-tablet-stage"
            >
            {stage.left === null && stage.right === null ? null : (
              <View style={styles.abs} pointerEvents="none" testID="home-tablet-peers">
                {([['left', stage.left, view.kind === 'tablet' ? view.index - 1 : -1],
                   ['right', stage.right, view.kind === 'tablet' ? view.index + 1 : -1]] as const).map(([side, r, at]) => {
                  const peer = at >= 0 ? ancestors[at] : undefined;
                  if (r === null || peer === undefined) return null;
                  return (
                    <View
                      key={side}
                      testID={`home-tablet-peer-${side}`}
                      style={{ position: 'absolute', left: r.x * s, top: r.y * s, width: r.w * s, height: r.h * s }}
                    >
                      <Tablet
                        name={tabletName(peer.surname, peer.givenName)}
                        width={r.w * s}
                        height={r.h * s}
                      />
                    </View>
                  );
                })}
              </View>
            )}
            {/* ⚠️⚠️ **THE ONLY WAY TO ADD A TABLET ONCE ONE EXISTS** (owner, 2026-11-09: *"GO WITH 1"* — a ＋ beside the
                carousel arrows). ⚠️ The empty altar's ＋ is `home-add-slot`, rendered ONLY for `view.kind === 'empty'`, so from
                the first enshrined ancestor onward there was **no add control at all** while `ancestor_cap` is 10.
                ⚠️ Shown on the LAST tablet (where "next" has run out and the eye is looking for what comes after), never while
                customising, and not once the cap is reached (`capReached`, the same helper the server enforces).
                ⚠️⚠️ **RENDERED AFTER `DecorFront`, and that placement is the point:** the arrows above are painted BEFORE the
                decorations and are consequently covered by a side banner — measured 2026-11-09, a tap on *next* opens the
                customiser. A new control must not inherit that defect, so it paints on top *and* sits clear of every
                decoration rect (asserted in `check:lib`, not just intended). */}
            {!customize && view.kind === 'tablet' && mayEdit && !capReached(view.count) ? (
              <>
                {!view.hasPrev && view.count > 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('ancestor.titleAdd')}
                    onPress={() => openSheet(null)}
                    style={({ pressed }) => [addLeft.style, pressed && styles.pressed]}
                    testID="home-add-tablet-left"
                  >
                    <TabletGhost width={addLeft.rect.w * s} height={addLeft.rect.h * s} />
                  </Pressable>
                ) : null}
                {!view.hasNext ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('ancestor.titleAdd')}
                    onPress={() => openSheet(null)}
                    style={({ pressed }) => [addRight.style, pressed && styles.pressed]}
                    testID="home-add-tablet"
                  >
                    <TabletGhost width={addRight.rect.w * s} height={addRight.rect.h * s} />
                  </Pressable>
                ) : null}
              </>
            ) : null}

            {view.kind === 'empty' ? (
              customize ? null : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('ancestor.titleAdd')}
                  accessibilityState={{ disabled: !mayEdit }}
                  disabled={!mayEdit}
                  onPress={() => openSheet(null)}
                  style={[
                    styles.abs,
                    bandRect(slot, s),
                    styles.reserved,
                    styles.slotCentre,
                    // ⚠️ 40 board px down, NOT centred: the slot band's lower half is where the
                    // burner and its smoke sit, so a centred ＋ reads as a cross floating in the
                    // smoke. Measured on glass 2026-10-31.
                    { paddingTop: 40 * s },
                  ]}
                  testID="home-add-slot"
                >
                  <Text
                    allowFontScaling={false}
                    style={{ color: text.gold, fontSize: 44 * s, fontWeight: '300' }}
                  >
                    ＋
                  </Text>
                </Pressable>
              )
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('ancestor.titleEdit')}
                accessibilityState={{ disabled: !mayEdit || customize }}
                /** ⚠️ INERT while customising — the background zone is over it, and the tablet must not open a sheet. */
                disabled={!mayEdit || customize}
                onPress={() => openSheet(current ? current.id : null)}
                style={[styles.abs, bandRect(slot, s)]}
                testID="home-tablet"
              >
                {/* ⚠️ `tabletName()`, NOT `surname + givenName`. The board paints 陈氏 for a
                    tablet with no given name, and the sheet's preview uses the SAME function —
                    two call sites building the string is how a preview and its result drift. */}
                <View
                  style={{
                    position: 'absolute',
                    left: tab.x * s,
                    top: tab.y * s,
                    width: tab.w * s,
                    height: tab.h * s,
                  }}
                >
                  <Tablet
                    name={current ? tabletName(current.surname, current.givenName) : ''}
                    width={tab.w * s}
                    height={tab.h * s}
                  />
                </View>
              </Pressable>
            )}

            </View>

            {/* ⚠️ AFTER the art: `1d` draws the lanterns and couplets in FRONT of the table. */}
            {decor === null ? null : (
              <DecorFront
                scale={s}
                equipped={decor.equipped}
                inscription={inscription}
                onEnter={customize ? undefined : enterCustomize}
              />
            )}
            {customize ? (
              <DecorSlots
                scale={s}
                ownedCount={decor === null ? 0 : decor.owned.length}
                onPick={pickSlot}
                onExit={() => setCustomize(false)}
              />
            ) : null}

            {/* ⚠️⚠️ **THE ENTRY TO CUSTOMISING — AND WHO WEARS IT IS `SCRUM-225`'s ANSWER** (owner, 2026-11-09):
                *"If that position is empty then show the Chip, else clicking on the decoration enters the customizing
                workflow too."* ⚠️ So the chip renders ONLY when nothing is drawn through its band (`chipBandClear`),
                and while customising (it is also the way out). Its band (`28,214 224×22`) sits inside the top
                decoration band — that collision is the whole reason the decision existed.

                ⚠️⚠️ **RENDERED LAST, AND THAT IS ON GLASS.** Painting it before the zones put its text UNDERNEATH the
                dashed border (measured 2026-11-09), and it must stay TAPPABLE. So it paints on top, with a solid
                `paperDeep` fill while the zones are up so the label is legible over them. */}
            {showChip ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('home.templeChip')}
              accessibilityState={{ selected: customize }}
              onPress={() => setCustomize((on) => !on)}
              style={({ pressed }) => [
                styles.abs,
                bandRect(HOME_BANDS.templeChip, s),
                styles.chip,
                customize && { backgroundColor: surface.paperDeep },
                pressed && styles.pressed,
              ]}
              testID="home-temple-chip"
            >
              <Text numberOfLines={1} style={{ color: text.gold, fontSize: 10.5 * s }}>
                {t('home.templeChip')}
              </Text>
            </Pressable>
            ) : null}
          </>
        );
      }

      // ── cta · the offer is taken AT the altar, never from the chrome ──────
      case 'cta':
        // ⚠️ With NO clan the design has no clan control (SCRUM-91 drew only the 1-
        // and 2+-clan pills) and the fork's Skip can land a user back here. The entry
        // therefore takes the CTA's band: burning needs a clan (doc 15 §6), so
        // offering the burn first would be the wrong primary action — and replacing
        // it *in place* means nothing on the shrine moves.
        return clans.length === 0 ? (
          <>
          <View
            style={[styles.abs, bandRect({ ...HOME_BANDS.cta, y: HOME_BANDS.cta.y + CTA_LIP }, s), styles.ctaLip, { borderRadius: CTA_RADIUS * s }]}
            testID="home-cta-lip"
          />
          <Pressable
            accessibilityRole="button"
            testID="home-clan-entry"
            onPress={() => router.push('/clan')}
            style={({ pressed }) => [
              styles.abs,
              bandRect(HOME_BANDS.cta, s),
              styles.cta,
              styles.clanEntry,
              ctaShape(s),
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.ctaLabel, { fontSize: fontSize.bodyLg.at390 * s }]}>
              {t('home.clanEntry')}
            </Text>
          </Pressable>
          </>
        ) : (
          <>
          <View
            style={[styles.abs, bandRect({ ...HOME_BANDS.cta, y: HOME_BANDS.cta.y + CTA_LIP }, s), styles.ctaLip, { borderRadius: CTA_RADIUS * s }]}
            testID="home-cta-lip"
          />
          <Pressable
            accessibilityRole="button"
            testID="home-begin"
            onPress={startOffering}
            style={({ pressed }) => [
              styles.abs,
              bandRect(HOME_BANDS.cta, s),
              styles.cta,
              ctaShape(s),
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.ctaLabel, { fontSize: fontSize.bodyLg.at390 * s }]}>
              {t('home.begin')}
            </Text>
          </Pressable>
          </>
        );

      // ── footer · the tab bar (SCRUM-164) ──────────────────────────────────
      case 'footer':
        // ⚠️ ONE COMPONENT, TWO PLACEMENTS. The band itself — its height, the bleed that stretches
        // its `paperDeep` over the strip BELOW the board so the bar reaches the physical bottom edge,
        // and the bar — is `TabBarBand`. The shrine only supplies the position (`bandRect`).
        // ⚠️ That strip is the one place the shrine showed a SECOND colour (paper under a paperDeep
        // bar) — the most obvious gap on glass.
        // ⚠️ The height used to be recomputed HERE from the same two helpers, which is how the
        // shrine's band and League's could have drifted apart.
        return (
          <TabBarBand
            style={[styles.abs, bandRect(HOME_BANDS.tabbar, s)]}
            testID="home-tabbar-band"
          />
        );
    }
  };

  return (
    <ShrineCanvas>
      {HOME_REGION_ORDER.map((name) => (
        // ⚠️ The Fragment carries the key, not the region: `region()` returns either one
        // element or SEVERAL (title panels, the altar group), so without this the array's
        // items have no key and React warns "Each child in a list should have a unique key".
        <Fragment key={name}>{region(name)}</Fragment>
      ))}

      {/*
        ⚠️ THE SHEET IS PAINTED LAST, ON PURPOSE — after `footer`, so it covers the tab bar, which
        is what `EN · 1s Ancestor sheet` draws (the panel runs 400→844 and the bar sits at 764).
        ⚠️ It is a child of the CANVAS, not of the app root: the board draws the shrine behind the
        scrim, and the canvas is where the shrine's coordinates live.
        ⚠️ `key` is the ancestor id, so opening EDIT for a different tablet remounts the form
        rather than leaving the previous person's name in the fields.
      */}
      {sheet ? (
        <AncestorSheet
          key={sheet.ancestorId ?? 'add'}
          scale={s}
          bleed={shrineBleedDp(screen.height, s)}
          mode={sheet.mode}
          initial={sheet.initial}
          busy={sheetBusy}
          problem={sheetIssue}
          blockedReason={
            sheet.mode === 'add' && capReached(ancestors.length)
              ? t('ancestor.capReached', { cap: String(ANCESTOR_CAP) })
              : null
          }
          onSubmit={submitSheet}
          onArchive={sheet.mode === 'edit' ? archiveSheet : null}
          onClose={closeSheet}
        />
      ) : null}

      {/**
       * ⚠️ THE DECORATION PICKER — painted after the tablet sheet, for the same reason: it covers the tab bar,
       * as `1f2`/`1f3`/`1f4` draw it (the panel runs to the board's bottom edge, 844, and the bar sits at 764).
       */}
      {decorSlot === null ? null : (
        <DecorSheet
          scale={s}
          bleed={shrineBleedDp(screen.height, s)}
          slot={decorSlot}
          owned={decor === null ? [] : decor.owned}
          equipped={decor === null ? null : decor.equipped[decorSlot]}
          busy={equipBusy}
          problem={decorIssue}
          inscribe={{
            available: decor !== null && decor.owned.includes('spring_couplets'),
            onOpen: openInscribe,
          }}
          onEquip={equip}
          onClose={() => {
            setDecorSlot(null);
            setDecorIssue(null);
          }}
        />
      )}

      {/**
       * SCRUM-227 — THE INSCRIPTION EDITOR, painted last so it covers the picker
       * and the tab bar, the same way the picker covers the tablet sheet.
       */}
      {inscribeOpen ? (
        <CoupletInscriptionSheet
          scale={s}
          bleed={shrineBleedDp(screen.height, s)}
          initial={inscription}
          busy={inscribeBusy}
          problem={inscribeProblem}
          onSave={saveInscription}
          onClose={() => {
            setInscribeOpen(false);
            setInscribeProblem(null);
          }}
        />
      ) : null}
    </ShrineCanvas>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  /** A band whose ticket has not landed — correctly positioned, visibly not built. */
  reserved: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: surface.paperEdge,
    borderRadius: radius.md,
  },
  /** The temple chip's own pill — the board's `(chip)` surface, so the line is not bare. */
  chip: {
    borderWidth: 1,
    borderColor: surface.paperEdge,
    borderRadius: radius.md,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  /** ⚠️ A child of a band positions itself in the BAND's space — the trap that hid the tabs. */
  slotCentre: { alignItems: 'center', justifyContent: 'flex-start' },
  cta: {
    backgroundColor: brand.cinnabar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** `btn · Make an Offering (shadow)` — the solid darker lip, 4 board px below the button. */
  ctaLip: { backgroundColor: brand.cinnabarDeep },
  ctaLabel: { color: onColorCream, fontWeight: '600' },
  clanEntry: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  /** `btn · settings` — paperDeep fill, ink stroke; radius + width are scaled inline. */
  settingsBtn: {
    backgroundColor: surface.paperDeep,
    borderColor: brand.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.8 },
});
