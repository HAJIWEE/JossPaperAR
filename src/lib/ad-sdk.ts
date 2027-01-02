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

/**
 * Shows a rewarded ad. Resolves `true` when the ad was shown (or the player
 * rewarded it); `false` when no ad is available, the SDK is unavailable, or
 * the show failed. Never throws — a failed ad must not fail the ritual.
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

  if (!sdk?.RewardedAd) {
    console.warn('[ad-sdk] RewardedAd not bundled; showRewardedAd is a no-op (sdk_unavailable)');
    return false;
  }

  try {
    const rewardedAd = sdk.RewardedAd.createForAdRequest(adUnitId, {});
    await rewardedAd.load();
    await rewardedAd.show();
    return true;
  } catch (error) {
    console.warn('[ad-sdk] showRewardedAd failed:', error);
    return false;
  }
}