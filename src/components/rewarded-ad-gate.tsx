/**
 * rewarded-ad-gate.tsx — renders its children only while the server
 * `rewarded_ads_enabled` flag is on.
 *
 * Renders nothing when the flag is off, absent, or unreadable. The gate reads
 * the shared flag snapshot through `useFeatureFlags()`, which refreshes on
 * mount and on foreground resume.
 */

import type { ReactNode } from 'react';

import { rewardedAdsVisible } from '@/lib/feature-flags';
import { useFeatureFlags } from '@/lib/feature-flags-hook';

export function RewardedAdGate({
  children,
}: {
  readonly children: ReactNode;
}): React.JSX.Element | null {
  const flags = useFeatureFlags();
  return rewardedAdsVisible(flags) ? <>{children}</> : null;
}
