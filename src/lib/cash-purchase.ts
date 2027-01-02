/**
 * cash-purchase.ts — the Google Play Billing cash rail (client half, SCRUM-286).
 *
 * Wraps the `expo-iap` SDK (the Play Billing wrapper for Expo SDK 57) behind
 * three functions the Store screen calls:
 *
 *   - `fetchPlayProducts()` → the Play product list for the 14 configured SKUs.
 *   - `launchBillingSheet(productId)` → opens the native Play Billing sheet and
 *     resolves with the purchase token Google hands back.
 *   - `sendPurchaseToken(token, productId)` → calls the `verify-play-purchase`
 *     Edge Function and returns the grant receipt, or a typed refusal (including
 *     `play_not_configured` when the service-account JSON is missing).
 *
 * ⚠️ The rail is STILL GATED by `cashRailVisible(flags)` (server-side). When
 * the flag is off the Store does not render the cash button, so these functions
 * are dormant — but they are wired so a flip of the flag turns the rail on
 * without a further code change.
 *
 * ⚠️ No fabricated balances: a successful cash grant is re-read via `load()` —
 * the server is the authority. This module never invents a cash balance.
 */

import * as Iap from 'expo-iap';

import { supabase } from './supabase.ts';
import type { FeatureFlags } from './feature-flags.ts';
import { cashRailVisible } from './feature-flags.ts';

/** The 14 Play Console product IDs, in the order the board draws them. */
export const PLAY_PRODUCT_IDS: readonly string[] = [
  'credits_1000',
  'credits_3000',
  'credits_6000',
  'credits_10000',
  'offering_joss_paper_stack',
  'offering_gold_bar',
  'offering_smartphone',
  'offering_house',
  'offering_wealth_bundle',
  'decoration_spring_couplets',
  'decoration_zhong_kui',
  'decoration_door_gods',
  'decoration_lanterns',
  'decoration_festive_set',
] as const;

/** Maps an offering code (catalogue) to its Play product id. */
export const OFFERING_PRODUCT_IDS: Readonly<Record<string, string>> = {
  joss_paper_stack: 'offering_joss_paper_stack',
  gold_bar: 'offering_gold_bar',
  smartphone: 'offering_smartphone',
  house: 'offering_house',
  wealth_bundle: 'offering_wealth_bundle',
};

/** Maps a decoration code (catalogue) to its Play product id. */
export const DECORATION_PRODUCT_IDS: Readonly<Record<string, string>> = {
  spring_couplets: 'decoration_spring_couplets',
  zhong_kui: 'decoration_zhong_kui',
  door_gods: 'decoration_door_gods',
  lanterns: 'decoration_lanterns',
  festive_set: 'decoration_festive_set',
};

/** A Play product as the SDK returns it, normalised to a stable shape. */
export interface CashProduct {
  readonly productId: string;
  readonly title: string;
  readonly displayPrice: string;
  readonly price: number | null;
}

/** The grant receipt returned by `verify-play-purchase` on success. */
export interface CashGrantReceipt {
  readonly itemCode?: string;
  readonly consumable?: boolean;
  readonly acknowledged?: boolean;
  readonly consumed?: boolean;
}

/** A typed refusal returned by `verify-play-purchase`. */
export interface CashPurchaseRefusal {
  readonly kind: string;
  readonly code?: string;
}

/** The result of `sendPurchaseToken`. */
export type CashPurchaseResult =
  | { readonly ok: true; readonly data: CashGrantReceipt }
  | { readonly ok: false; readonly reason: string; readonly refusal: string | null };

/**
 * Resolve a catalogue code (offering or decoration) to its Play product id.
 * Returns `null` for an unknown code — the caller maps that to a refusal.
 */
export function productForCode(code: string): string | null {
  if (OFFERING_PRODUCT_IDS[code] !== undefined) return OFFERING_PRODUCT_IDS[code];
  if (DECORATION_PRODUCT_IDS[code] !== undefined) return DECORATION_PRODUCT_IDS[code];
  return null;
}

/**
 * Fetch the Play product list for all 14 configured SKUs.
 *
 * ⚠️ `initConnection()` is required before any other call; it is called here so
 * callers do not need to remember it.
 */
export async function fetchPlayProducts(): Promise<CashProduct[]> {
  try {
    await Iap.initConnection();
  } catch {
    // Already connected — safe to ignore.
  }
  const products = await Iap.fetchProducts({ skus: [...PLAY_PRODUCT_IDS] });
  const list = Array.isArray(products) ? products : [];
  return list.map((p: any) => ({
    productId: typeof p?.id === 'string' ? p.id : (typeof p?.productId === 'string' ? p.productId : ''),
    title: typeof p?.title === 'string' ? p.title : '',
    displayPrice: typeof p?.displayPrice === 'string' ? p.displayPrice : '',
    price: typeof p?.price === 'number' ? p.price : null,
  }));
}

/**
 * Open the native Play Billing sheet for one product and resolve with the
 * purchase token Google hands back. Rejects when the user cancels or the sheet
 * fails to open.
 */
export async function launchBillingSheet(productId: string): Promise<string> {
  await Iap.initConnection().catch(() => {
    // Already connected — safe to ignore.
  });

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const cleanup = (sub: { remove: () => void }) => {
      try {
        sub.remove();
      } catch {
        // ignore
      }
    };
    const updated = Iap.purchaseUpdatedListener((purchase: any) => {
      if (settled) return;
      const token = typeof purchase?.purchaseToken === 'string' ? purchase.purchaseToken : null;
      const pid = typeof purchase?.productId === 'string' ? purchase.productId : null;
      if (token === null || (pid !== null && pid !== productId)) return;
      settled = true;
      cleanup(updated);
      resolve(token);
    });
    const errored = Iap.purchaseErrorListener((error: any) => {
      if (settled) return;
      settled = true;
      cleanup(updated);
      cleanup(errored);
      reject(new Error(typeof error?.message === 'string' ? error.message : 'billing_failed'));
    });
    void Iap.requestPurchase({ request: { google: { skus: [productId] } }, type: 'in-app' }).catch((e: unknown) => {
      if (settled) return;
      settled = true;
      cleanup(updated);
      cleanup(errored);
      reject(e instanceof Error ? e : new Error('billing_failed'));
    });
  });
}

/**
 * Send a purchase token to the `verify-play-purchase` Edge Function.
 *
 * Returns `{ ok: true, data }` on a grant, or `{ ok: false, refusal }` where
 * `refusal` is the stable code the server typed (e.g. `play_not_configured`,
 * `purchase_cancelled`). A missing service-account JSON surfaces as
 * `play_not_configured` (HTTP 503) — the honest refusal the acceptance
 * criteria require.
 */
export async function sendPurchaseToken(
  token: string,
  productId: string,
): Promise<CashPurchaseResult> {
  const { data, error } = await supabase().functions.invoke('verify-play-purchase', {
    body: { purchaseToken: token, productId },
  });

  if (error) {
    const ctx = (error as { context?: { status?: number; json?: () => Promise<unknown> } }).context;
    let code: string | null = null;
    try {
      const body = (await ctx?.json?.()) as { code?: unknown } | null;
      if (body && typeof body.code === 'string') code = body.code;
    } catch {
      // Fall through to status-based mapping.
    }
    if (code === null && ctx && typeof ctx.status === 'number') {
      if (ctx.status === 503) code = 'play_not_configured';
      else if (ctx.status === 404) code = 'unknown_product';
    }
    return { ok: false, reason: error.message ?? 'verify_failed', refusal: code };
  }

  const receipt = (data && typeof data === 'object' && !Array.isArray(data))
    ? (data as CashGrantReceipt)
    : {};
  return { ok: true, data: receipt };
}

/**
 * Whether the cash rail is currently open, read from the server flags.
 * Re-exported so the Store can keep a single import site.
 */
export function cashRailOpen(flags: FeatureFlags | null | undefined): boolean {
  return cashRailVisible(flags);
}
