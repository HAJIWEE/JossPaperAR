/**
 * onboarding.tsx — THE THREE INTRO PANELS (`EN · 0b Onboarding` ×3 · SCRUM-171)
 *
 * ⚠️⚠️ **EVERY STRING AND COORDINATE HERE COMES FROM A BOARD.** The copy is the signed-off EN/ZH
 * `0b` trio resolved through `lib/i18n.ts`; the geometry is the board's own, scaled from its 390 pt
 * width. Nothing is invented — where a value could not be measured (the CTA's corner radius) the
 * app's existing button token is used instead, and that is noted at the style.
 *
 * ⚠️ **BOTH EXITS GO TO THE CLAN FORK** (owner, 2026-11-15: option A). `Skip` sits on **all three**
 * panels — the ticket says *"skippable from the first panel"* — and `Get started` on the last.
 * Neither exits to the shrine: a burn is clan-scoped (`submit_burn` requires `clan_id`, SCRUM-82),
 * so a user landing there with no clan meets a `Begin an offering` that cannot finish.
 *
 * ⚠️⚠️ **THIS SCREEN DOES NOT DECIDE WHEN IT IS SHOWN.** It renders, records the fact on exit, and
 * leaves. ⚠️ **`SCRUM-169` owns the wiring** — reading `readIntroSeen()` in the boot flow and
 * routing here exactly once. Doing that here would put a second opinion about first-run beside the
 * identity gate and `onboarded.ts`, which is how a boot flow starts to lie.
 *
 * ── ⚠️⚠️ SCRUM-251 · THE CONSENT NOTICE IS THE SECOND PHASE ──────────────────
 * The three panels tell the story; they do not ask for anything. doc 13 §5's first-run notice
 * (**N1**) and the Art. 9 ritual-data consent (**N3**) are what this screen now *asks*, and the
 * answer goes to the server through `recordConsent()` → `record_consent()` — ⚠️ **the client cannot
 * write `consent_records` at all** (INSERT is revoked; the RPC is the only writer).
 *
 * ⚠️ **`Skip` skips the STORY, not the notice.** It lands on the consent step, because a first-run
 * that can be skipped entirely records no consent — which was the whole defect. That is still not a
 * wall (doc 13 §5: *"acknowledge, not a maze"*): the step is one screen, one tap.
 *
 * ⚠️ **The write is BEST-EFFORT, like `markIntroSeen()`.** A failed
 * `record_consent()` is a missing audit row, not a reason to strand a user on the first screen they
 * ever see — `consent.ts` returns a reason instead of throwing for exactly this. What is NOT
 * best-effort is the ASK: the notice renders whether or not the network is up.
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NOTICE_VERSION, markReconsentAnswered, readConsent, recordConsent } from '@/lib/consent';
import { CLAN_FORK_ROUTE, INTRO_PANELS, ROOT_ROUTE, clampPanel, isLastPanel, nextPanel } from '@/lib/intro';
import { markIntroSeen } from '@/lib/intro-seen';
import { t } from '@/lib/i18n';
import { TOUCH_TARGET, brand, onColorCream, radius, space, surface, text } from '@/theme/tokens';

/** The board is drawn at 390 pt; everything below is that coordinate space, scaled. */
const BOARD_W = 390;

/**
 * ⚠️ TWO PHASES, NOT FOUR PANELS — and that is a deliberate boundary. `intro.ts` is the signed-off
 * three-panel story, asserted by `check:lib` (three panels, 3/2/2 eyebrows, `Get started` last);
 * consent is a different KIND of screen — a notice that records an answer, not a panel that tells
 * a story — so it lives here rather than being pushed into the board's data.
 */
type Phase = 'intro' | 'consent';

export default function OnboardingScreen() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ reconsent?: string }>();
  /**
   * ⚠️ SCRUM-152 RE-CONSENT (t_80f22dea — @compliance ruled Option A). The boot gate
   * routes here with `?reconsent=1` when the stored consent is stale under a material
   * notice change. Re-consent opens DIRECTLY on the notice phase — the panels are a
   * first-run story, and replaying them to an existing user is noise. ⚠️ The screen
   * still never decides WHEN it is shown: the boot gate does (SCRUM-169 discipline).
   */
  const isReconsent = params.reconsent === '1';

  const s = width / BOARD_W;
  const [phase, setPhase] = useState<Phase>(isReconsent ? 'consent' : 'intro');
  const [index, setIndex] = useState(0);
  const [analytics, setAnalytics] = useState(false);

  /**
   * ⚠️ SCRUM-152: in re-consent mode the toggle must START at the user's recorded
   * choice — resetting an existing opt-in to OFF would record an unintended
   * WITHDRAWAL the user never made. First-run keeps the default OFF (opt-in,
   * doc 13 §5). ⚠️ A failed read leaves it OFF: never show a consent that is not
   * on file (same rule the settings screen follows).
   */
  useEffect(() => {
    if (!isReconsent) return;
    let live = true;
    void (async () => {
      const state = await readConsent();
      if (live && state.analytics === true) setAnalytics(true);
    })();
    return () => {
      live = false;
    };
  }, [isReconsent]);

  /**
   * ⚠️ **RECORD, THEN LEAVE.** `markIntroSeen()` is awaited before navigating so a fast tap cannot
   * race the write — but it is best-effort by design (`intro-seen.ts` swallows a storage failure and
   * the panels simply replay), so it can never strand the user on this screen.
   */
   * race the write — but it is best-effort by design (`intro-seen.ts` swallows a storage failure and
   * the panels simply replay), so it can never strand the user on this screen.
   */
  const leave = useCallback(() => {
    void (async () => {
      await markIntroSeen();
      router.replace(CLAN_FORK_ROUTE);
    })();
  }, [router]);

  /**
   * ⚠️⚠️ **THE CONSENT STEP — THIS IS WHAT CALLS `recordConsent()` (SCRUM-251).**
   *
   * Every kind the notice ASKS about is recorded, with the notice version, in ONE tap:
   *   · `first_run`   — N1, the notice was shown and acknowledged;
   *   · `ritual_data` — N3, the Art. 9 consent doc 12 D1 requires before a tribute is recorded;
   *   · `analytics`   — N4. ⚠️ **The ANSWER is recorded even when it is `false`.** An unasked
   *     kind must stay ABSENT (`consent.ts` says so), but this one IS asked — the toggle is on
   *     screen — so "no" is an answer, and recording it makes a later opt-in a real change of
   *     mind rather than the first thing on file.
   *
   * ⚠️ It never blocks on the RESULT: the notice is not a wall (doc 13 §5), and `recordConsent()`
   * returns a reason instead of throwing, so a failure costs an audit row, never the user's exit.
   * ⚠️ One tap is also why the three calls run together — sequential round-trips would put up to
   * three network waits between the tap and the next screen.
   */
  const finish = useCallback(() => {
    if (saving) return;
    void (async () => {
      setSaving(true);
      await Promise.all([
        recordConsent('first_run', true, NOTICE_VERSION),
        recordConsent('ritual_data', true, NOTICE_VERSION),
        recordConsent('analytics', analytics, NOTICE_VERSION),
      ]);
      setSaving(false);
      if (isReconsent) {
        /**
         * ⚠️ SCRUM-152: the fresh grant is recorded. Suppress the boot gate's
         * re-prompt for the rest of this session — even if the write FAILED
         * offline, so root → notice → root is never a loop with no escape — and
         * land the user back at the SHRINE, not the clan fork: they are an
         * existing user, not a first-runner. The flag is in-memory, so a consent
         * that never made it to the server re-prompts on the next launch — the
         * compliant direction.
         */
        markReconsentAnswered();
        router.replace(ROOT_ROUTE);
        return;
      }
      await leave();
    })();
  }, [analytics, isReconsent, leave, router, saving]);

  /**
   * ⚠️⚠️ **THE DECLINE PATH — SCRUM-152 Option A (@compliance ruling).** The notice
   * is no longer a one-way gate. Declining appends `granted: false` for each asked
   * kind under the CURRENT notice version and proceeds — ⚠️ the record is what a
   * decline IS: the user saw this wording and declined it. UI-only for alpha;
   * server-side enforcement of `granted` is a follow-up ticket.
   *
   * ⚠️ **A decline is a VERSION MATCH, so the gate will NOT re-prompt** — nagging
   * until the user grants is consent under continued blocking, which PDPA wouldn't
   * accept as freely given. Re-granting later is already possible: the settings
   * analytics toggle appends a `granted: true` row, and a future ritual_data grant
   * surface would append the same way.
   *
   * ⚠️ It never blocks on the RESULT (same best-effort rule as `finish`): a failed
   * decline write costs an audit row, never the user's exit. The session-suppression
   * flag is set even on failure, so root → notice → root is never a loop.
   */
  const decline = useCallback(() => {
    if (saving) return;
    void (async () => {
      setSaving(true);
      await Promise.all([
        recordConsent('first_run', false, NOTICE_VERSION),
        recordConsent('ritual_data', false, NOTICE_VERSION),
        recordConsent('analytics', false, NOTICE_VERSION),
      ]);
      setSaving(false);
      markReconsentAnswered();
      if (isReconsent) {
        router.replace(ROOT_ROUTE);
        return;
      }
      await leave();
    })();
  }, [isReconsent, leave, router, saving]);

  /**
   * ⚠️ **THE CONSENT NOTICE — doc 13 §5's N1 · N2 · N3 · N4.**
   *
   * ⚠️ **A FLOWING LAYOUT, not the panels' absolute geometry**, and deliberately: the boards give
   * coordinates for the three panels, not for this step, and EN/中文 run different lengths. Guessed
   * absolute tops would overlap one locale and not the other — the defect `check:copy` cannot see.
   * A `ScrollView` keeps the CTA reachable on a short screen.
   */
  if (phase === 'consent') {
    return (
      <View style={{ flex: 1, backgroundColor: surface.paper }}>
        <ScrollView
          contentContainerStyle={{
            paddingTop: insets.top + 24 * s,
            paddingHorizontal: 20 * s,
            paddingBottom: insets.bottom + 24 * s,
            gap: 14 * s,
          }}
        >
          <Text
            testID="consent-title"
            style={{ color: text.ink, fontSize: 30 * s, lineHeight: 39 * s, fontWeight: '600' }}
          >
            {t('consent.title')}
          </Text>

          {/* N1 — the first-run notice, acknowledged by the CTA below. */}
          <Text
            testID="consent-body"
            style={{ color: text.inkSoft, fontSize: 13 * s, lineHeight: 22 * s }}
          >
            {t('privacy.firstRun')}
          </Text>

          {/* N2 — transparency on the photo window (doc 13 §2). */}
          <Text
            testID="consent-photo"
            style={{ color: text.inkSoft, fontSize: 13 * s, lineHeight: 22 * s }}
          >
            {t('privacy.rawPhotoNote')}
          </Text>

          {/* N3 — the Art. 9 ritual-data consent (doc 12 D1). */}
          <Text
            testID="consent-ritual"
            style={{
              color: text.ink,
              fontSize: 15 * s,
              lineHeight: 24 * s,
              fontWeight: '600',
              marginTop: 4 * s,
            }}
          >
            {t('privacy.ritualConsent')}
          </Text>

          {/* N4 — analytics opt-IN, default OFF (doc 13 §5). */}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: analytics }}
            accessibilityLabel={t('privacy.analyticsOptIn')}
            testID="consent-analytics"
            onPress={() => setAnalytics((value) => !value)}
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 12 * s,
              minHeight: TOUCH_TARGET,
              paddingVertical: 4 * s,
            }}
          >
            <View
              style={{
                width: 22 * s,
                height: 22 * s,
                borderRadius: 6 * s,
                borderWidth: 2,
                borderColor: analytics ? brand.cinnabar : surface.paperEdge,
                backgroundColor: analytics ? brand.cinnabar : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 2 * s,
              }}
            >
              {analytics ? (
                <View
                  style={{
                    width: 10 * s,
                    height: 10 * s,
                    borderRadius: 2 * s,
                    backgroundColor: onColorCream,
                  }}
                />
              ) : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: text.ink, fontSize: 13 * s, lineHeight: 20 * s }}>
                {t('privacy.analyticsOptIn')}
              </Text>
              <Text
                style={{ color: text.inkSoft, fontSize: 11 * s, lineHeight: 16 * s, marginTop: 4 * s }}
              >
                {t('consent.analyticsNote')}
              </Text>
            </View>
          </Pressable>

          {/* ⚠️ The SAME primary-button treatment as the panels' CTA — the house token, not a new one. */}
          <Pressable
            accessibilityRole="button"
            testID="consent-cta"
            disabled={saving}
            onPress={finish}
            style={({ pressed }) => ({
              height: 56 * s,
              borderRadius: radius.pill,
              backgroundColor: brand.cinnabar,
              justifyContent: 'center',
              alignItems: 'center',
              marginTop: 8 * s,
              opacity: pressed || saving ? 0.85 : 1,
            })}
          >
            <Text style={{ color: onColorCream, fontSize: 17 * s, fontWeight: '600' }}>
              {t('consent.agree')}
            </Text>
          </Pressable>

          {/* ⚠️ SCRUM-152 DECLINE PATH (Option A, @compliance ruling) — the notice is no
              longer a one-way gate. Declining appends `granted: false` per asked kind under
              the CURRENT notice version and proceeds (UI-only for alpha; server-side
              enforcement is a follow-up). ⚠️ Secondary treatment: quiet, below the primary
              CTA, full touch target — an escape, not a competing offer. */}
          <Pressable
            accessibilityRole="button"
            testID="consent-decline"
            disabled={saving}
            onPress={decline}
            style={({ pressed }) => ({
              height: 48 * s,
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: surface.paperEdge,
              backgroundColor: 'transparent',
              justifyContent: 'center',
              alignItems: 'center',
              opacity: pressed || saving ? 0.7 : 1,
            })}
          >
            <Text style={{ color: text.inkSoft, fontSize: 15 * s, fontWeight: '500' }}>
              {t('consent.decline')}
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: surface.paper }}>
      {/* ⚠️ Skip is on EVERY panel (the board draws it on all three), top-right at x306 y56.
          ⚠️ SCRUM-251: Skip skips the STORY and lands on the consent notice — see the header. */}
      <Pressable
        accessibilityRole="button"
        testID="intro-skip"
        onPress={() => setPhase('consent')}
        style={{
          position: 'absolute',
          left: 306 * s,
          top: insets.top + 12 * s,
          width: 68 * s,
          minHeight: TOUCH_TARGET,
          justifyContent: 'center',
          alignItems: 'flex-end',
        }}
      >
        <Text style={{ color: text.inkSoft, fontSize: 13 * s }}>{t('intro.skip')}</Text>
      </Pressable>

      {/* ⚠️ Two or three labels — never padded to a fixed slot count (panel 1 has three). */}
      <View
        style={{ position: 'absolute', left: 50 * s, top: 310 * s, flexDirection: 'row', gap: 30 * s }}
      >
        {panel.eyebrows.map((key, i) => (
          <Text
            key={key}
            testID={`intro-eyebrow-${panel.id}-${i + 1}`}
            style={{ color: text.inkSoft, fontSize: 10 * s, letterSpacing: 1.6 * s }}
          >
            {t(key)}
          </Text>
        ))}
      </View>

      <Text
        testID={`intro-title-${panel.id}`}
        style={{
          position: 'absolute',
          left: 20 * s,
          top: 404 * s,
          width: 350 * s,
          color: text.ink,
          fontSize: 30 * s,
          lineHeight: 39 * s,
          fontWeight: '600',
        }}
      >
        {t(panel.titleKey)}
      </Text>

      <Text
        testID={`intro-body-${panel.id}`}
        style={{
          position: 'absolute',
          left: 20 * s,
          top: 500 * s,
          width: 350 * s,
          color: text.inkSoft,
          fontSize: 13 * s,
          lineHeight: 22 * s,
        }}
      >
        {t(panel.bodyKey)}
      </Text>

      {/*
        ⚠️ The CTA is the app's EXISTING primary button, not a new one: `brand.cinnabar` fill,
        `radius.pill`, `onColorCream` label at 17/600 — the same treatment `capture.tsx` uses. The
        board supplies the 350 × 56 box and the label colour (`#fff8e8`); it does NOT give a corner
        radius, so the house token is used rather than a guessed number.
      */}
      <Pressable
        accessibilityRole="button"
        testID="intro-cta"
        onPress={() => {
          if (last) {
            // ⚠️ SCRUM-251: the last panel hands to the CONSENT notice, not straight out.
            setPhase('consent');
            return;
          }
          setIndex((i) => nextPanel(i));
        }}
        style={({ pressed }) => ({
          position: 'absolute',
          left: 20 * s,
          top: 690 * s,
          width: 350 * s,
          height: 56 * s,
          borderRadius: radius.pill,
          backgroundColor: brand.cinnabar,
          justifyContent: 'center',
          alignItems: 'center',
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ color: onColorCream, fontSize: 17 * s, fontWeight: '600' }}>
          {t(panel.ctaKey)}
        </Text>
      </Pressable>

      {/*
        ⚠️ A progress rail, and NOT from the board — it is the smallest honest affordance that says
        "three panels" without inventing copy. It is clamped above the home indicator so it cannot
        fall off a short screen.
      */}
      <View
        style={{
          position: 'absolute',
          left: 20 * s,
          top: Math.min(690 * s + 56 * s + space.md, height - insets.bottom - 24 * s),
          width: 350 * s,
          flexDirection: 'row',
          justifyContent: 'center',
          gap: 8 * s,
        }}
      >
        {INTRO_PANELS.map((p, i) => (
          <View
            key={p.id}
            style={{
              width: 8 * s,
              height: 8 * s,
              borderRadius: 4 * s,
              backgroundColor: i === at ? brand.cinnabar : surface.paperEdge,
            }}
          />
        ))}
      </View>
    </View>
  );
}
