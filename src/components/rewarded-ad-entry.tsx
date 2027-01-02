/** rewarded-ad-entry.tsx — the post-ritual rewarded-ad offer and ads consent moment (SCRUM-301). */

import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { submitAdGrant } from '@/lib/ad-grant-api';
import { ensureConsentFormShown, initialiseAdsIfConsented, readAdsOfferState, recordAdsOfferAnswer } from '@/lib/ads-consent';
import { showRewardedAd } from '@/lib/ad-sdk';
import { t } from '@/lib/i18n';
import { newIdempotencyKey } from '@/lib/idempotency';
import { TOUCH_GAP, TOUCH_TARGET, brand, fontSize, onColorCream, radius, space, surface, text } from '@/theme/tokens';

/** `consented` is a recorded `ads` grant awaiting a watch; `granted` is a recorded credit grant. */
type Phase = 'loading' | 'ask' | 'consented' | 'granted' | 'declined' | 'unavailable' | 'problem' | 'reward_not_credited';

/** The refusal categories for a watched ad whose credit grant was not recorded. */
type NotCreditedReason = 'monthly_cap' | 'ads_closed' | 'transient';

/** Classifies a grant refusal reason into its user-facing category. */
function classifyRefusal(reason: string): NotCreditedReason {
  if (reason === 'monthly_cap') return 'monthly_cap';
  if (reason === 'ads_closed') return 'ads_closed';
  return 'transient';
}

/** Returns the copy for a not-credited reward refusal. */
function notCreditedCopy(reason: NotCreditedReason): string {
  if (reason === 'monthly_cap') return t('reward.adsMonthlyLimit');
  if (reason === 'ads_closed') return t('reward.adsClosed');
  return t('reward.adsNotCredited');
}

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

/** Returns the outcome line text announced for a result phase, or null when the phase renders no outcome. */
function resultOutcome(phase: Phase, notCreditedReason: NotCreditedReason): string | null {
  if (isResultPhase(phase)) return t(RESULT_COPY[phase]);
  if (phase === 'reward_not_credited') return notCreditedCopy(notCreditedReason);
  return null;
}

/** The AdMob rewarded-ad unit ID. Production IDs come from the Play Console; test IDs for dev. */
const REWARDED_AD_UNIT_ID = 'ca-app-pub-3940256099942544/5224354917';

/** Half-cycle duration of the loading placeholder pulse, in milliseconds. */
const SKELETON_PULSE_MS = 600;

/** Props of the post-ritual rewarded-ad entry. `ritualId` is the burn the grant is booked against. */
export type RewardedAdEntryProps = { readonly ritualId: string };

export function RewardedAdEntry({ ritualId }: RewardedAdEntryProps): React.JSX.Element | null {
  const [phase, setPhase] = useState<Phase>('loading');
  const [busy, setBusy] = useState(false);
  const [notCreditedReason, setNotCreditedReason] = useState<NotCreditedReason>('transient');

  useEffect(() => {
    let live = true;
    void (async () => {
      const state = await readAdsOfferState();
      if (live) setPhase(state === 'granted' ? 'consented' : state);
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
      const ump = await ensureConsentFormShown();
      if (!ump.canRequestAds) {
        setBusy(false);
        setPhase('unavailable');
        return;
      }
      const decision = await initialiseAdsIfConsented(ump.canRequestAds, false);
      if (decision !== 'INIT_PERSONALIZED') {
        setBusy(false);
        setPhase('unavailable');
        return;
      }
      const shown = await showRewardedAd(REWARDED_AD_UNIT_ID);
      if (!shown) {
        setBusy(false);
        setPhase('unavailable');
        return;
      }
      const grant = await submitAdGrant(ritualId, newIdempotencyKey('ad', () => Crypto.randomUUID()));
      setBusy(false);
      if (grant.ok) {
        setPhase('granted');
        return;
      }
      setNotCreditedReason(classifyRefusal(grant.reason));
      setPhase('reward_not_credited');
    })();
  }, [busy, phase, ritualId]);

  const onDecline = useCallback(() => {
    if (busy) return;
    void (async () => {
      setBusy(true);
      const write = await recordAdsOfferAnswer(false);
      setBusy(false);
      setPhase(write.ok ? 'declined' : 'problem');
    })();
  }, [busy]);

  const resultCopy = resultOutcome(phase, notCreditedReason);

  /** Announces the outcome line on iOS. */
  useEffect(() => {
    if (resultCopy !== null && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(resultCopy);
    }
  }, [resultCopy]);

  if (phase === 'loading') return <RewardedAdSkeleton />;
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
  if (phase === 'reward_not_credited' && notCreditedReason !== 'transient') {
    return (
      <Text
        testID="rewarded-ad-not-credited"
        accessibilityLiveRegion="polite"
        role="status"
        style={styles.line}
      >
        {notCreditedCopy(notCreditedReason)}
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
      {phase === 'reward_not_credited' ? (
        <Text
          testID="rewarded-ad-not-credited"
          accessibilityLiveRegion="polite"
          role="status"
          style={styles.notice}
        >
          {notCreditedCopy(notCreditedReason)}
        </Text>
      ) : null}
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

/** The loading placeholder shown while the ads offer state is read. */
function RewardedAdSkeleton(): React.JSX.Element {
  const [pulse] = useState(() => new Animated.Value(0.4));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (live) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.6);
      return;
    }
    const timing = { duration: SKELETON_PULSE_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: true, isInteraction: false };
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.75, ...timing }),
        Animated.timing(pulse, { toValue: 0.35, ...timing }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <View
      testID="rewarded-ad-loading"
      style={styles.card}
      accessible
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
    >
      <Animated.View style={[styles.skeletonBar, styles.skeletonTitle, { opacity: pulse }]} />
      <Animated.View style={[styles.skeletonBar, styles.skeletonBody, { opacity: pulse }]} />
      <View style={styles.actions}>
        <Animated.View style={[styles.skeletonButton, { opacity: pulse }]} />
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
  notice: { color: onColorCream, fontSize: fontSize.caption.at390, textAlign: 'center', marginTop: space.sm, opacity: 0.95 },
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
  skeletonBar: { backgroundColor: brand.muted, borderRadius: radius.sm },
  skeletonTitle: { width: '55%', height: 20 },
  skeletonBody: { width: '80%', height: 12, marginTop: space.sm },
  skeletonButton: { width: 112, height: TOUCH_TARGET, borderRadius: radius.pill, backgroundColor: brand.muted },
});
