/**
 * screen-hud.tsx — the back button + screen title, shared by Profile · Settings · History
 * (SCRUM-151).
 *
 * ── ⚠️⚠️ RENDER IT AFTER THE SCROLL VIEW ─────────────────────────────────────
 * `<ScrollView>…</ScrollView>` first, `<ScreenHud />` second, in the same parent: the scroll
 * view fills the viewport and is painted last, so a HUD declared before it draws but never
 * receives a tap. `zIndex` and `elevation` are a second line of defence; ordering is the
 * guarantee, and `check:lib` §26 asserts it in every screen that uses this.
 *
 * The visible circle is 34 (not the board's 42) with a 2 stroke, and the title moved 60 → 66 — a
 * deliberate deviation from `EN · 8`, `8b`, `8c`. The touch target stays 44 (the 40–50s audience
 * floor).
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { t } from '@/lib/i18n';
import { HUD, HUD_BAND_HEIGHT, HUD_TONES, type HudTone } from '@/lib/profile';
import { fontSize, surface, text } from '@/theme/tokens';

export function ScreenHud({
  titleKey,
  tone = 'light',
  backTestID,
  titleTestID,
  band = false,
}: {
  /** ⚠️ OPTIONAL — `EN · 2 Capture` and `EN · 4 Burn` draw the circle with **no** title. */
  titleKey?: string;
  /** ⚠️ `light` on paper, `dark` on the camera — see `HUD_TONES`. They are not interchangeable. */
  tone?: HudTone;
  backTestID: string;
  titleTestID?: string;
  /**
   * ⚠️⚠️ **DRAW THE HUD'S OPAQUE GROUND — pass this on every screen whose own background is `surface.paper`.**
   *
   * Owner on glass, 2026-11-09: *"when i scroll up the Title bar is not opaque so the Store title overlaps
   * with the content."* ⚠️ The HUD has to paint ABOVE the `ScrollView` (below, for the tap), so without a
   * ground of its own the content simply shows through it — on all nine screens that scroll, not just Store.
   * ⚠️ With the band, everything scrolling under the header is hidden and the title stays legible, which is
   * the owner's second option; the first (scroll the header away) would take the back button with it.
   * ⚠️ **Opt-in, NOT derived from `tone`** — `preparing.tsx` deliberately pairs a dark `surface.camera`
   * ground with this light HUD. `check:lib` §26 asserts any screen painting `surface.paper` passes it.
   */
  band?: boolean;
}) {
  const palette = HUD_TONES[tone];

  return (
    <>
      {/*
        ⚠️⚠️ **THE BAND IS DECLARED FIRST, so it paints UNDER the circle and the title** (later siblings win
        within one parent) and OVER the scroll view (this whole fragment is a later sibling of it).
      */}
      {band ? (
        <View
          style={[styles.abs, styles.band, { height: HUD_BAND_HEIGHT }]}
          testID="hud-band"
        />
      ) : null}
      {/* ⚠️ The TOUCH target — 44, invisible, centred on the visible circle. */}
      <View
        style={[
          styles.abs,
          styles.lifted,
          { left: HUD.touch.x, top: HUD.touch.y, width: HUD.touch.size, height: HUD.touch.size },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('clan.back')}
          testID={backTestID}
          onPress={() => {
            /**
             * ⚠️ `back()` ALONE IS THE TRAP: a deep link into this screen has no history and answers
             * *"the action GO_BACK was not handled by any navigator"*. ⚠️ The fallback is `replace`,
             * **not** `push` — a push would leave the shrine on the stack TWICE.
             */
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
          style={({ pressed }) => [styles.touchFill, pressed && styles.pressed]}
        >
          <View
            style={[
              styles.circle,
              { backgroundColor: palette.fill, borderColor: palette.stroke },
            ]}
          >
            {/* ⚠️ One glyph, U+2039 — the board's `hud · back glyph`. */}
            <Text style={[styles.glyph, { color: palette.glyph }]} allowFontScaling={false}>
              {'\u2039'}
            </Text>
          </View>
        </Pressable>
      </View>

      {titleKey === undefined ? null : (
        <Text
          style={[styles.abs, styles.lifted, styles.title, { left: HUD.title.x, top: HUD.title.y }]}
          testID={titleTestID}
        >
          {t(titleKey)}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  /**
   * ⚠️ The SECOND line of defence. Ordering is the guaranteed fix — see the header — but a screen
   * that gets the order wrong should not silently lose its back button. ⚠️ `elevation` matters on
   * Android: `zIndex` alone does not lift a view above a scroll view for TOUCH, only for paint.
   */
  lifted: { zIndex: 10, elevation: 10 },
  /**
   * ⚠️ **The band is the screen's OWN ground** (`surface.paper`), not a new colour: it must be
   * indistinguishable from the page it covers, or the header reads as a raised bar.
   * ⚠️ `zIndex` matches `lifted` on purpose — the circle and the title are declared AFTER it, so they paint on
   * top; what it has to beat is the `ScrollView`, which is an earlier sibling. ⚠️ **No `elevation`**: a
   * raised full-width strip would cast a shadow line across the screen, which the board does not draw.
   */
  band: { top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: surface.paper },
  touchFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  /** ⚠️ The FILL and the STROKE come from `HUD_TONES[tone]` — inline, because they vary. */
  circle: {
    width: HUD.back.size,
    height: HUD.back.size,
    borderRadius: HUD.back.size / 2,
    borderWidth: HUD.back.borderWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** ⚠️ Nudged up 2 dp: the `‹` glyph sits low in its em box, and centred it reads as low. */
  glyph: { fontSize: 22, lineHeight: 24, marginTop: -2 },
  title: { color: text.ink, fontSize: fontSize.titleRow.at390, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
