/** rewarded-ad-entry.tsx — the post-ritual rewarded-ad offer and ads consent moment (SCRUM-301). */

import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ensureConsentFormShown, initialiseAdsIfConsented, readAdsOfferState, recordAdsOfferAnswer } from '@/lib/ads-consent';
import { showRewardedAd } from '@/lib/ad-sdk';
import { t } from '@/lib/i18n';
import { TOUCH_GAP, TOUCH_TARGET, brand, fontSize, onColorCream, radius, space, surface, text } from '@/theme/tokens';

type Phase = 'loading' | 'ask' | 'granted' | 'declined' | 'unavailable' | 'problem';
type ResultPhase = 'granted' | 'declined' | 'unavailable' | 'problem';

/** i18n key of the outcome line rendered for each result phase. */
const RESULT_COPY: Record<ResultPhase, string> = {
  granted: 'reward.adsGranted',
  declined: 'reward.adsOffLine',
  unavailable: 'reward.adsUnavailable',
  problem: 'reward.adsConsentFailed',
};

/** True when the phase renders an outcome line in place of the offer card. */
function isResultPhase(phase: Phase): phase is ResultPhase {
  return phase === 'granted' || phase === 'declined' || phase === 'unavailable' || phase === 'problem';
}

/** The AdMob rewarded-ad unit ID. Production IDs come from the Play Console; test IDs for dev. */
const REWARDED_AD_UNIT_ID = 'ca-app-pub-3940256099942544/5224354917';

export function RewardedAdEntry(): React.JSX.Element | null {
  const [phase, setPhase] = useState<Phase>('loading');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const state = await readAdsOfferState();
      if (live) setPhase(state);
    })();
    return () => {
      live = false;
    };
  }, []);

  const onWatch = useCallback(() => {
    if (busy) return;
    void (async () => {
      setBusy(true);
      if (phase === 'ask') {
        const write = await recordAdsOfferAnswer(true);
        if (!write.ok) {
          setBusy(false);
          setPhase('problem');
          return;
        }
      }
      // Ask UMP for consent before any ad request (fail-closed: no ad until UMP says it can).
      const ump = await ensureConsentFormShown();
      if (!ump.canRequestAds) {
        // Consent not available — fail closed, show no ad.
        setBusy(false);
        setPhase('unavailable');
        return;
      }
      // Initialise the SDK and show the rewarded ad.
      initialiseAdsIfConsented(ump.canRequestAds, false);
      const shown = await showRewardedAd(REWARDED_AD_UNIT_ID);
      setBusy(false);
      setPhase(shown ? 'granted' : 'unavailable');
    })();
  }, [busy, phase]);

  const onDecline = useCallback(() => {
    if (busy) return;
    void (async () => {
      setBusy(true);
      const write = await recordAdsOfferAnswer(false);
      setBusy(false);
      setPhase(write.ok ? 'declined' : 'problem');
    })();
  }, [busy]);

  const outcome = isResultPhase(phase) ? t(RESULT_COPY[phase]) : null;

  /** Announces the outcome line on iOS; Android announces through the result Text live region. */
  useEffect(() => {
    if (outcome !== null && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(outcome);
    }
  }, [outcome]);

  if (phase === 'loading') return null;
  if (phase === 'declined') {
    return (
      <Text testID="rewarded-ad-off" role="status" accessibilityLiveRegion="polite" style={styles.line}>
        {t('reward.adsOffLine')}
      </Text>
    );
  }
  if (phase === 'problem') {
    return (
      <Text testID="rewarded-ad-problem" role="alert" accessibilityLiveRegion="polite" style={styles.line}>
        {t('reward.adsConsentFailed')}
      </Text>
    );
  }
  if (phase === 'unavailable') {
    return (
      <Text testID="rewarded-ad-unavailable" role="status" accessibilityLiveRegion="polite" style={styles.line}>
        {t('reward.adsUnavailable')}
      </Text>
    );
  }
  if (phase === 'granted') {
    return (
      <Text testID="rewarded-ad-granted" role="status" accessibilityLiveRegion="polite" style={styles.line}>
        {t('reward.adsGranted')}
      </Text>
    );
  }

  return (
    <View testID="rewarded-ad-offer" style={styles.card}>
      <Text style={styles.title}>{t('reward.oneMoreTitle')}</Text>
      <Text style={styles.body}>{t('reward.oneMoreBody')}</Text>
      <View style={styles.actions}>
        <Pressable
          testID="rewarded-ad-watch"
          accessibilityRole="button"
          accessibilityLabel={t('reward.oneMoreWatch')}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={onWatch}
          style={({ pressed }) => [styles.primary, (pressed || busy) && styles.pressed]}
        >
          <Text style={styles.primaryLabel}>{t('reward.oneMoreWatch')}</Text>
        </Pressable>
        {phase === 'ask' ? (
          <Pressable
            testID="rewarded-ad-decline"
            accessibilityRole="button"
            accessibilityLabel={t('reward.oneMoreDecline')}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={onDecline}
            style={({ pressed }) => [styles.secondary, (pressed || busy) && styles.pressed]}
          >
            <Text style={styles.secondaryLabel}>{t('reward.oneMoreDecline')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: space.xl,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: surface.camera,
    alignItems: 'center',
  },
  title: { color: onColorCream, fontSize: fontSize.bodyLg.at390, fontWeight: '700', textAlign: 'center' },
  body: { color: onColorCream, fontSize: fontSize.caption.at390, textAlign: 'center', marginTop: space.xs, opacity: 0.85 },
  actions: { flexDirection: 'row', gap: TOUCH_GAP, marginTop: space.md },
  primary: {
    minHeight: TOUCH_TARGET,
    minWidth: 112,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: brand.cinnabar,
  },
  primaryLabel: { color: onColorCream, fontSize: fontSize.body.at390, fontWeight: '700' },
  secondary: {
    minHeight: TOUCH_TARGET,
    minWidth: 112,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: surface.paperDeep,
  },
  secondaryLabel: { color: text.ink, fontSize: fontSize.body.at390, fontWeight: '600' },
  line: {
    color: onColorCream,
    fontSize: fontSize.body.at390,
    textAlign: 'center',
    marginTop: space.lg,
    opacity: 0.85,
  },
  pressed: { opacity: 0.75 },
});
