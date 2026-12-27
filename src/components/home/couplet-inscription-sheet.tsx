/**
 * THE INSCRIPTION EDITOR — the user's own couplet text (SCRUM-227).
 *
 * A sheet inside the shrine canvas, not a route — the same reasoning
 * `decor-sheet.tsx` records: the board draws the shrine behind the scrim, and a
 * pushed route cannot.
 *
 * Three fields: the 横批 (top banner, up to 4 characters) and one line per side
 * scroll (up to 7 characters each). Saving goes through the
 * moderate-couplet-text Edge Function; `problem` carries its stable refusal
 * code and renders as copy. The keyboard lift follows `ancestor-sheet.tsx`:
 * the panel rises by the keyboard's height, clamped.
 */

import { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { DECOR_BOARD } from '@/lib/decorate';
import { COUPLET_LIMITS, type CoupletInscription, type InscriptionRole } from '@/lib/couplet-inscription';
import { t } from '@/lib/i18n';
import { brand, onColorCream, surface, text } from '@/theme/tokens';

/** The three fields, top to bottom: the 横批 first, then the two scrolls. */
const ROLES: readonly { readonly role: InscriptionRole; readonly labelKey: string }[] = [
  { role: 'crown', labelKey: 'inscribe.crown' },
  { role: 'left', labelKey: 'inscribe.left' },
  { role: 'right', labelKey: 'inscribe.right' },
];

/** The function's refusal codes and the copy each one renders. */
const PROBLEM_KEY: Record<string, string> = {
  inscription_required: 'inscribe.required',
  inscription_rejected: 'inscribe.rejected',
  inscription_too_long: 'inscribe.tooLong',
  inscription_unsupported_characters: 'inscribe.unsupported',
};

export function CoupletInscriptionSheet({
  scale,
  bleed,
  initial,
  busy,
  problem,
  onSave,
  onClose,
}: {
  scale: number;
  /** Extra dp below the board so the panel reaches the physical bottom — the tab bar's own treatment. */
  bleed: number;
  /** The saved inscription, or `null` on a first write. */
  initial: CoupletInscription | null;
  busy: boolean;
  /** The Edge Function's stable refusal code, or `null`. */
  problem: string | null;
  onSave: (texts: CoupletInscription) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<InscriptionRole, string>>({
    crown: initial?.crown ?? '',
    left: initial?.left ?? '',
    right: initial?.right ?? '',
  });

  /**
   * The keyboard is tracked MANUALLY — the same pattern `ancestor-sheet.tsx`
   * records: an absolutely-positioned overlay inside a non-scrolling canvas has
   * no scroll view to inset against, so the panel rises by the keyboard's
   * height, clamped so a tall keyboard cannot push the title off the board.
   */
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboard(e.endCoordinates.height);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const lift = Math.min(keyboard, DECOR_BOARD.h * scale * 0.5);
  const problemKey = problem === null ? null : (PROBLEM_KEY[problem] ?? 'inscribe.failed');

  const close = () => {
    Keyboard.dismiss();
    onClose();
  };

  return (
    <>
      {/* `scrim · sheet (tap = close)` — the same treatment as the picker's. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}
        testID="inscribe-scrim"
        onPress={close}
        style={[styles.abs, { left: 0, top: 0, width: 390 * scale, height: (844 + bleed) * scale }]}
      >
        <View style={styles.scrim} />
      </Pressable>

      <View
        testID="inscribe-sheet"
        style={[
          styles.abs,
          {
            left: 0,
            bottom: lift,
            width: 390 * scale,
            borderTopLeftRadius: 24 * scale,
            borderTopRightRadius: 24 * scale,
            paddingBottom: 18 * scale + bleed,
          },
          styles.panel,
        ]}
      >
        <View style={{ height: 3 * scale, backgroundColor: brand.ink }} />
        <View style={[styles.grab, { marginTop: 9 * scale, width: 44 * scale, height: 4 * scale }]} />

        <Text
          numberOfLines={1}
          style={[styles.title, { fontSize: 21 * scale, marginTop: 10 * scale }]}
          testID="inscribe-title"
        >
          {t('inscribe.title')}
        </Text>
        <Text numberOfLines={2} style={[styles.sub, { fontSize: 12.5 * scale, marginTop: 2 * scale }]}>
          {t('inscribe.hint')}
        </Text>

        <View style={{ paddingTop: 10 * scale }}>
          {ROLES.map(({ role, labelKey }) => {
            const value = values[role];
            const max = COUPLET_LIMITS[role];
            const count = [...value].length;
            const over = count > max;
            return (
              <View key={role} style={{ marginBottom: 12 * scale }}>
                <View style={styles.fieldHead}>
                  <Text style={[styles.fieldLabel, { fontSize: 13 * scale }]}>{t(labelKey)}</Text>
                  <Text
                    testID={`inscribe-count-${role}`}
                    style={[
                      styles.counter,
                      { fontSize: 11.5 * scale, color: over ? brand.cinnabar : text.inkSoft },
                    ]}
                  >
                    {count}/{max}
                  </Text>
                </View>
                <TextInput
                  accessibilityLabel={t(labelKey)}
                  testID={`inscribe-${role}`}
                  value={value}
                  onChangeText={(next) => setValues((v) => ({ ...v, [role]: next }))}
                  editable={!busy}
                  style={[
                    styles.input,
                    {
                      fontSize: 16 * scale,
                      height: 44 * scale,
                      borderRadius: 12 * scale,
                      borderWidth: 2 * scale,
                    },
                    over ? styles.inputOver : null,
                  ]}
                />
              </View>
            );
          })}
        </View>

        {problemKey === null ? null : (
          <Text testID="inscribe-problem" style={[styles.problem, { fontSize: 12 * scale }]}>
            {t(problemKey)}
          </Text>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          testID="inscribe-save"
          onPress={() => onSave({ crown: values.crown, left: values.left, right: values.right })}
          style={({ pressed }) => [
            styles.cta,
            { height: 52 * scale, borderRadius: 18 * scale, borderWidth: 2.5 * scale },
            busy && styles.ctaOff,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.ctaLabel, { fontSize: 16 * scale }]}>{t('inscribe.save')}</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  scrim: { flex: 1, backgroundColor: 'rgba(26, 26, 26, 0.42)' },
  panel: { backgroundColor: surface.paper, paddingHorizontal: 20 },
  grab: { alignSelf: 'center', borderRadius: 2, backgroundColor: 'rgba(26, 26, 26, 0.2)' },
  title: { color: text.ink, fontWeight: '700' },
  sub: { color: text.inkSoft },
  fieldHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  fieldLabel: { color: text.ink, fontWeight: '600' },
  counter: {},
  input: {
    backgroundColor: surface.row,
    borderColor: brand.ink,
    color: text.ink,
    paddingHorizontal: 12,
  },
  inputOver: { borderColor: brand.cinnabar },
  problem: { color: brand.cinnabar, marginBottom: 6 },
  cta: {
    backgroundColor: brand.cinnabar,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: brand.ink,
  },
  ctaOff: { opacity: 0.45 },
  ctaLabel: { color: onColorCream, fontWeight: '600' },
  pressed: { opacity: 0.8 },
});