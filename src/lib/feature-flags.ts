/**
 * feature-flags.ts — the server-read kill-switch flags, as pure data and parsers.
 *
 * The authoritative values live in `app_config` and reach the client only
 * through the two fields `client_feature_flags()` returns (`cash_rail_enabled`,
 * `rewarded_ads_enabled`). `parseFeatureFlags` maps that row to the two gates;
 * every absent, malformed or non-boolean value reads `false` (off).
 */

export interface FeatureFlags {
  /** Gates the Store's cash chip, cash price pills and the confirm's cash action. */
  readonly cashRail: boolean;
  /** Gates the post-ritual rewarded-ad entry point. */
  readonly rewardedAds: boolean;
}

/** The disabled state — also the state before the first read resolves. */
export const FLAGS_OFF: FeatureFlags = { cashRail: false, rewardedAds: false };

/** The `client_feature_flags()` field names the flag row carries. */
export const FLAG_KEYS = ['cash_rail_enabled', 'rewarded_ads_enabled'] as const;

export type FlagsResult =
  | { readonly ok: true; readonly data: FeatureFlags }
  | { readonly ok: false; readonly reason: string };

/** True only for the JSON boolean `true`. */
export function flagOn(value: unknown): boolean {
  return value === true;
}

/** Maps a `client_feature_flags()` payload (row or single-row array) to the flags; anything else is off. */
export function parseFeatureFlags(payload: unknown): FeatureFlags {
  const row = Array.isArray(payload) ? payload[0] : payload;
  if (row === null || typeof row !== 'object') return FLAGS_OFF;
  const record = row as Record<string, unknown>;
  return {
    cashRail: flagOn(record.cash_rail_enabled),
    rewardedAds: flagOn(record.rewarded_ads_enabled),
  };
}

/** Reads the flags from a fetch result; loading or a failed read is the off state. */
export function flagsFromResult(result: FlagsResult | null | undefined): FeatureFlags {
  return result !== null && result !== undefined && result.ok ? result.data : FLAGS_OFF;
}

/** True when the cash rail gate is open. */
export function cashRailVisible(flags: FeatureFlags | null | undefined): boolean {
  return flags?.cashRail === true;
}

/** True when the rewarded-ads gate is open. */
export function rewardedAdsVisible(flags: FeatureFlags | null | undefined): boolean {
  return flags?.rewardedAds === true;
}
