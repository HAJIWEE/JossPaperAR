/**
 * delete-receipt.tsx — the post-delete receipt (SCRUM-303).
 *
 * A full-screen state that shows the counts `delete_my_data()` reported: whether the erase
 * completed, how many records remained, and how many photos were scheduled for deletion. It has
 * no timer and no back button — the only action is the caller-owned Continue, which returns the
 * device to first run.
 */

import { useEffect, useRef } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View, findNodeHandle } from 'react-native';

import { PrimaryButton } from '@/components/clan-ui';
import type { DeleteReceipt } from '@/lib/account-api';
import { receiptOutcome, receiptPhotosState, receiptRowsState } from '@/lib/delete-receipt';
import { t } from '@/lib/i18n';
import { HUD_BAND_HEIGHT, SETTINGS_ROW } from '@/lib/profile';
import { surface, text, fontSize, radius, space } from '@/theme/tokens';

export function DeleteReceiptView({
  receipt,
  onContinue,
}: {
  readonly receipt: DeleteReceipt;
  readonly onContinue: () => void;
}) {
  const headingRef = useRef<Text>(null);
  const outcome = receiptOutcome(receipt);
  const rows = receiptRowsState(receipt);
  const photos = receiptPhotosState(receipt);

  useEffect(() => {
    const handle = findNodeHandle(headingRef.current);
    if (handle !== null) AccessibilityInfo.setAccessibilityFocus(handle);
  }, []);

  const title = outcome === 'deleted'
    ? t('settings.receiptTitleDeleted')
    : t('settings.receiptTitleIncomplete');
  const rowsLine = rows === 'zero'
    ? t('settings.receiptRowsZero')
    : rows === 'left'
      ? t('settings.receiptRowsLeft', { count: receipt.rowsLeftBehind })
      : t('settings.receiptRowsUnknown');
  const photosLine = photos === 'one'
    ? t('settings.receiptPhotosOne')
    : photos === 'count'
      ? t('settings.receiptPhotos', { count: receipt.storageQueued })
      : t('settings.receiptPhotosUnknown');

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="delete-receipt">
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={styles.card}
      >
        <Text
          ref={headingRef}
          accessibilityRole="header"
          style={[styles.title, outcome === 'incomplete' && styles.titleIncomplete]}
          testID="delete-receipt-title"
        >
          {title}
        </Text>
        <Text style={styles.line} testID="delete-receipt-rows">{rowsLine}</Text>
        <Text style={styles.line} testID="delete-receipt-photos">{photosLine}</Text>
        {outcome === 'incomplete' ? (
          <Text style={styles.support} testID="delete-receipt-support">{t('settings.receiptSupport')}</Text>
        ) : null}
      </View>

      <PrimaryButton
        label={t('settings.receiptContinue')}
        onPress={onContinue}
        testID="delete-receipt-continue"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: surface.paper },
  content: {
    paddingTop: HUD_BAND_HEIGHT,
    paddingHorizontal: SETTINGS_ROW.x,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: surface.row,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.lg,
  },
  title: { color: text.ink, fontSize: fontSize.titleScreen.at390, fontWeight: '700' },
  titleIncomplete: { color: text.cinnabar },
  line: { color: text.ink, fontSize: fontSize.bodyLg.at390, marginTop: space.md },
  support: { color: text.inkSoft, fontSize: fontSize.body.at390, marginTop: space.md },
});
