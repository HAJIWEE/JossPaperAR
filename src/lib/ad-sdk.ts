/** ad-sdk.ts — the ad SDK init boundary (AdMob integration: SCRUM-142). */

/** Initialises the ad SDK. Returns `false` while no ad SDK is bundled. */
export function initAdSdk(): boolean {
  let sdk: typeof import('react-native-google-mobile-ads') | null = null;
  try {
    // Dynamic require via a variable so a missing module does not fail typecheck.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sdk = require('react-native-google-mobile-ads');
  } catch {
    sdk = null;
  }

  if (!sdk) {
    // ⚠️ No silent success: record + log the unavailability so it is observable.
    console.warn('[ad-sdk] AdMob SDK not bundled; initAdSdk is a no-op (sdk_unavailable)');
    return false;
  }

  try {
    // MobileAds is a factory — call it to get the module, then initialize.
    const mobileAds = sdk.MobileAds();
    void mobileAds.initialize().catch((error: unknown) => {
      console.warn('[ad-sdk] MobileAds.initialize failed:', error);
    });
    return true;
  } catch (error) {
    console.warn('[ad-sdk] initAdSdk threw:', error);
    return false;
  }
}

/** Maximum time to wait for a rewarded ad to reach EARNED_REWARD or CLOSED. */
const REWARDED_AD_TIMEOUT_MS = 120_000;

/**
 * Shows a rewarded ad. Resolves `true` only when the SDK emits
 * `RewardedAdEventType.EARNED_REWARD`; resolves `false` when the ad is closed
 * without a reward, on error, on timeout, when the SDK is unavailable, or when
 * the show fails. Never throws — a failed ad must not fail the ritual.
 */
export async function showRewardedAd(adUnitId: string): Promise<boolean> {
  let sdk: typeof import('react-native-google-mobile-ads') | null = null;
  try {
    // Dynamic require via a variable so a missing module does not fail typecheck.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sdk = require('react-native-google-mobile-ads');
  } catch {
    sdk = null;
  }

  if (!sdk?.RewardedAd || !sdk.AdEventType || !sdk.RewardedAdEventType) {
    console.warn('[ad-sdk] RewardedAd not bundled; showRewardedAd is a no-op (sdk_unavailable)');
    return false;
  }

  const ads = sdk;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const unsubscribes: Array<() => void> = [];
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (earned: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      for (const unsubscribe of unsubscribes) unsubscribe();
      unsubscribes.length = 0;
      resolve(earned);
    };

    try {
      const rewardedAd = ads.RewardedAd.createForAdRequest(adUnitId, {});
      let showRequested = false;

      const requestShow = () => {
        if (showRequested || settled) return;
        showRequested = true;
        try {
          rewardedAd.show().catch((error: unknown) => {
            console.warn('[ad-sdk] rewarded ad show failed:', error);
            finish(false);
          });
        } catch (error) {
          console.warn('[ad-sdk] rewarded ad show threw:', error);
          finish(false);
        }
      };

      unsubscribes.push(
        rewardedAd.addAdEventListener(ads.RewardedAdEventType.EARNED_REWARD, () => finish(true)),
        rewardedAd.addAdEventListener(ads.RewardedAdEventType.LOADED, requestShow),
        rewardedAd.addAdEventListener(ads.AdEventType.CLOSED, () => finish(false)),
        rewardedAd.addAdEventListener(ads.AdEventType.ERROR, () => finish(false)),
      );

      timer = setTimeout(() => finish(false), REWARDED_AD_TIMEOUT_MS);
      rewardedAd.load();
    } catch (error) {
      console.warn('[ad-sdk] showRewardedAd failed:', error);
      finish(false);
    }
  });
}