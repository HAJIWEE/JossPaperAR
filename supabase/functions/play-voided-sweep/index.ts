/**
 * ═══ play-voided-sweep — the voidedpurchases.list floor (SCRUM-309) ═════════
 *
 * `POST /functions/v1/play-voided-sweep` (verify_jwt = false — a cron entry
 * point that presents its own Vault token, or a Supabase secret key).
 *
 * Called nightly by the `play-voided-sweep` pg_cron job (03:30 UTC) through
 * pg_net. It lists the Play Developer API `voidedpurchases` for the last 30
 * days — the window overlaps day to day — and records each one through the
 * service_role `record_play_revocation` RPC (source 'sweep', event id
 * `sweep:<voidedTimeMillis>`).
 *
 * Contract:
 *   · Gate: a Supabase secret key OR the Vault token `play_voided_sweep_token`,
 *     verified inside Postgres by `play_voided_sweep_token_ok()`; refused
 *     attempts are throttled per platform address. Fail closed.
 *   · No Play credential → 503 `play_not_configured`; a Play API failure → 502
 *     `play_unavailable`; a database failure on any row → 500 with the counts;
 *     otherwise 200 with the counts.
 *   · `startTime` / `endTime` are epoch MILLISECONDS; `type=0` (in-app only);
 *     `maxResults=1000`; pagination via `tokenPagination.nextPageToken`.
 *   · A purchase token is never logged and never returned.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { acceptsSecretKey, secretKey, supabaseUrl } from '../_shared/env.ts';
import {
  bearerToken,
  logDetail,
  operatorFail,
  operatorJson,
  platformClientAddress,
} from '../_shared/http.ts';
import { createOperatorGateThrottle, looksLikeVaultToken } from '../_shared/operator-gate.ts';
import {
  PLAY_PACKAGE_NAME,
  PLAY_PROVIDER_TIMEOUT_MS,
  PlayNotConfiguredError,
  fetchAccessToken,
  isoFromMillis,
  parseVoidedPurchasesPage,
  refusalCode,
  sweepWindow,
  voidedPurchasesUrl,
  type VoidedPurchasesPage,
} from '../_shared/playpurchase.ts';

/** Upper bound on pages read in one run. */
const MAX_PAGES = 50;

const gateThrottle = createOperatorGateThrottle();

/** Counters returned in the response body. */
interface SweepCounters {
  examined: number;
  recorded: number;
  duplicate: number;
  clawed_back: number;
  no_grant_found: number;
  refused: number;
  skipped: number;
  failed: number;
}

async function fetchVoidedPage(accessToken: string, url: string): Promise<VoidedPurchasesPage | null> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(PLAY_PROVIDER_TIMEOUT_MS),
    });
  } catch {
    logDetail('play-voided-sweep:list', { failure: 'network' });
    return null;
  }
  if (!response.ok) {
    logDetail('play-voided-sweep:list', { status: response.status });
    return null;
  }
  try {
    return parseVoidedPurchasesPage(await response.json());
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method !== 'POST') return operatorFail('method_not_allowed', 405);

  // ── 1 · the gate: a Supabase secret key OR the sweep's own Vault token ─────
  const presented = bearerToken(request);
  const address = platformClientAddress(request);
  if (gateThrottle.isThrottled(address)) return operatorFail('too_many_attempts', 429);

  const admin = createClient(supabaseUrl(), secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let authorised = await acceptsSecretKey(presented);
  if (!authorised && looksLikeVaultToken(presented)) {
    const { data, error } = await admin.rpc('play_voided_sweep_token_ok', { p_token: presented });
    const tokenOk = !error && data === true;
    if (error) logDetail('play-voided-sweep:token_check', { code: error.code });
    authorised = tokenOk;
  }
  if (!authorised) {
    gateThrottle.noteFailure(address);
    return operatorFail('forbidden', 403);
  }

  // ── 2 · the Play Developer API access token ────────────────────────────────
  let accessToken: string;
  try {
    accessToken = await fetchAccessToken();
  } catch (error) {
    if (error instanceof PlayNotConfiguredError) {
      logDetail('play-voided-sweep:credential', error);
      return operatorFail('play_not_configured', 503);
    }
    logDetail('play-voided-sweep:oauth', error);
    return operatorFail('play_unavailable', 502);
  }

  // ── 3 · the window and the page walk ───────────────────────────────────────
  const window = sweepWindow(Date.now());
  const counters: SweepCounters = {
    examined: 0,
    recorded: 0,
    duplicate: 0,
    clawed_back: 0,
    no_grant_found: 0,
    refused: 0,
    skipped: 0,
    failed: 0,
  };
  let pageToken: string | null = null;
  let pages = 0;

  for (;;) {
    const url = voidedPurchasesUrl(
      PLAY_PACKAGE_NAME,
      window.startTimeMillis,
      window.endTimeMillis,
      pageToken,
    );
    const page = await fetchVoidedPage(accessToken, url);
    if (!page) return operatorFail('play_unavailable', 502);

    for (const item of page.items) {
      counters.examined += 1;
      if (!item.purchaseToken) {
        counters.skipped += 1;
        continue;
      }
      const { data, error } = await admin.rpc('record_play_revocation', {
        p_purchase_token: item.purchaseToken,
        p_source: 'sweep',
        p_event_id: item.voidedTimeMillis === null ? null : `sweep:${item.voidedTimeMillis}`,
        p_order_id: item.orderId,
        p_voided_time: isoFromMillis(item.voidedTimeMillis),
        p_voided_reason: item.voidedReason,
        p_voided_source: item.voidedSource,
        p_refund_type: item.refundType,
        p_product_type: item.productType,
      });
      if (error) {
        const refusal = refusalCode(error.details);
        if (refusal) {
          counters.refused += 1;
          logDetail('play-voided-sweep:record_play_revocation', { code: error.code, refusal });
        } else {
          counters.failed += 1;
          logDetail('play-voided-sweep:record_play_revocation', { code: error.code });
        }
        continue;
      }
      const receipt = data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
      if (receipt.recorded === true) counters.recorded += 1;
      if (receipt.already_revoked === true) counters.duplicate += 1;
      if (receipt.outcome === 'clawed_back') counters.clawed_back += 1;
      if (receipt.outcome === 'no_grant_found') counters.no_grant_found += 1;
    }

    pages += 1;
    if (!page.nextPageToken) break;
    if (pages >= MAX_PAGES) {
      logDetail('play-voided-sweep:list', { failure: 'page_cap' });
      break;
    }
    pageToken = page.nextPageToken;
  }

  return operatorJson(
    {
      ...counters,
      pages,
      start_time: new Date(window.startTimeMillis).toISOString(),
      end_time: new Date(window.endTimeMillis).toISOString(),
    },
    counters.failed > 0 ? 500 : 200,
  );
});
