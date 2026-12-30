/**
 * PLAY CASH-RAIL SERVER GATE — `node supabase/checks/play-rail-check.ts`
 *
 * Zero-dependency (Node 22 type stripping). Guards the server half of the
 * Google Play Billing cash rail:
 *
 *   1 · the server product catalogue (`play_products` seed) matches the code
 *       catalogue — 4 credit bundles from credits-ladder.json, every OFFERING
 *       as `offering_<code>`, every DECORATION as `decoration_<code>`
 *   2 · the pure verification helpers — purchase state, account binding,
 *       purchase-time parsing, request-body validation, refusal mapping,
 *       RS256 service-account JWT signing, the settlement decision, and the
 *       provider calls against a mocked fetch (consume vs acknowledge)
 *   3 · the Edge Function wiring — catalogue/rate gate, grant RPC, replay
 *       receipt, consume after the grant for consumables, acknowledge for
 *       permanent unlocks, no direct table writes, stable codes only, a thrown
 *       provider call logs a stable failure label (never the raw error)
 *   4 · the migrations — SECURITY DEFINER, service_role-only RPCs, RLS on both
 *       tables, UNIQUE purchase_token_digest, the ledger row is a credit topup,
 *       the consumable classification and the consumption timestamp
 *   4b· the follow-up migration — the project-wide daily Play API budget and
 *       the composed_of empty-array guard (purchase_item parity), the
 *       purchase_revoked gate (before the replay branch) and the
 *       cash_rail_closed gate (after the replay branch + rail_closed_at)
 *   4c· the slots product (SCRUM-47) — kind `slots`, the cap-raise grant branch,
 *       the 100 ceiling, the buyer rule and the widened altar slot range
 *   4d· the slots hardening (SCRUM-47) — the edit-path slot cap in
 *       `save_ancestor`; the file re-declares ONLY save_ancestor and never
 *       `enforce_ancestor_cap` (20261230130000 owns the latest trigger body)
 *   4d· the client read (SCRUM-299/310) — client_feature_flags() derives both
 *       booleans from rail_closed_at(), authenticated-only, and the file does not
 *       re-declare the grant RPCs 20261229220000 defines
 *   5 · config.toml declares verify-play-purchase with verify_jwt = true
 *   6 · positive controls — the detectors fire on a known-bad input
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { OFFERINGS, DECORATIONS } from '../../src/domain/catalogue.ts';
import {
  ACK_STATE,
  CONSUMPTION_STATE,
  ONE_TIME_NOTIFICATION,
  PLAY_API_BASE,
  PLAY_API_SCOPE,
  PLAY_PACKAGE_NAME,
  PLAY_TOKEN_URL,
  PRODUCT_ID_PATTERN,
  PURCHASE_STATE,
  PlayNotConfiguredError,
  VOIDED_SWEEP_MAX_RESULTS,
  VOIDED_SWEEP_WINDOW_MS,
  acknowledgeProductPurchase,
  acknowledgeProductPurchaseUrl,
  classifyDeveloperNotification,
  consumeProductPurchase,
  consumeProductPurchaseUrl,
  decodeDeveloperNotification,
  fetchAccessToken,
  isoFromMillis,
  nextSettlementAction,
  parsePlayPurchase,
  parsePubSubPush,
  parseServiceAccountCredential,
  parseVerifyRequestBody,
  parseVoidedPurchasesPage,
  playApiStatusToHttp,
  playRefusalToHttp,
  productPurchaseUrl,
  refusalCode,
  resetPlayAccessTokenCache,
  signServiceAccountJwt,
  sweepWindow,
  verdictForPurchase,
  voidedPurchasesUrl,
  type PlayPurchase,
} from '../functions/_shared/playpurchase.ts';
import {
  GOOGLE_JWKS_MAX_AGE_MS,
  GOOGLE_JWKS_MIN_REFRESH_MS,
  GOOGLE_JWKS_URL,
  GOOGLE_OIDC_ISSUERS,
  GOOGLE_OIDC_MAX_SKEW_SECONDS,
  createGoogleKeyResolver,
  parseGoogleJwks,
  verifyGoogleIdToken,
  type GoogleSigningKey,
} from '../functions/_shared/googleoidc.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
}

const migration = read('supabase/migrations/20261229140000_play_purchase_grant.sql');
const hardening = read('supabase/migrations/20261229150000_play_purchase_budget_and_components.sql');
const hardeningSql = hardening.replace(/--.*$/gm, '');
const consumeMigration = read('supabase/migrations/20261229190000_play_purchase_consume.sql');
const edgeFn = stripComments(read('supabase/functions/verify-play-purchase/index.ts'));
const config = read('supabase/config.toml');
const appJson = JSON.parse(read('app.json')) as { expo?: { android?: { package?: string } } };

// ═══ 1 · the server product catalogue ═══════════════════════════════════════
section('1 · play_products seed ↔ code catalogue');

const seedBlock = /insert into public\.play_products[^;]*;/.exec(migration)?.[0] ?? '';
const seedRows = [...seedBlock.matchAll(/\(\s*'([a-z0-9_]+)'\s*,\s*'(credits|offering|decoration)'\s*,\s*(null|\d+)\s*,\s*(null|'[a-z0-9_]+')\s*\)/g)]
  .map((m) => ({
    productId: m[1],
    kind: m[2],
    credits: m[3] === 'null' ? null : Number(m[3]),
    itemCode: m[4] === 'null' ? null : m[4].slice(1, -1),
  }));

check('the play_products seed parses (14 rows)', seedRows.length === 14, `got ${seedRows.length}`);
check('every seeded product id is unique', new Set(seedRows.map((r) => r.productId)).size === seedRows.length);

const ladder = JSON.parse(read('design-system/credits-ladder.json')) as {
  bundles?: { credits?: number }[];
};
const ladderCredits = (ladder.bundles ?? [])
  .map((b) => b.credits)
  .filter((c): c is number => typeof c === 'number');
check('credits-ladder.json names four credit bundles', ladderCredits.length === 4, `got ${ladderCredits.length}`);

const creditRows = seedRows.filter((r) => r.kind === 'credits');
check(
  'every credit bundle is a play_products credits row with the same amount',
  ladderCredits.every((credits) => creditRows.some((r) => r.productId === `credits_${credits}` && r.credits === credits)),
  creditRows.map((r) => `${r.productId}=${r.credits}`).join(' '),
);
check(
  'the credits rows are exactly the four ladder bundles',
  creditRows.length === ladderCredits.length,
  creditRows.map((r) => r.productId).join(' '),
);

const offeringRows = seedRows.filter((r) => r.kind === 'offering');
const decorationRows = seedRows.filter((r) => r.kind === 'decoration');
const offeringCodes = OFFERINGS.map((o) => o.code);
const decorationCodes = DECORATIONS.map((d) => d.code);

check(
  'every offering code has an offering_<code> product row',
  offeringCodes.every((code) => offeringRows.some((r) => r.productId === `offering_${code}` && r.itemCode === code)),
  offeringRows.map((r) => r.productId).join(' '),
);
check(
  'every decoration code has a decoration_<code> product row',
  decorationCodes.every((code) => decorationRows.some((r) => r.productId === `decoration_${code}` && r.itemCode === code)),
  decorationRows.map((r) => r.productId).join(' '),
);
check('there are five offering rows and five decoration rows',
  offeringRows.length === offeringCodes.length && decorationRows.length === decorationCodes.length,
  `${offeringRows.length} / ${decorationRows.length}`);

// ═══ 2 · the pure verification helpers ═══════════════════════════════════════
section('2 · pure verification helpers');

check('PLAY_PACKAGE_NAME matches app.json expo.android.package',
  appJson.expo?.android?.package === PLAY_PACKAGE_NAME,
  `${appJson.expo?.android?.package} vs ${PLAY_PACKAGE_NAME}`);

const ACTOR = '11111111-2222-4333-8444-555555555555';
const basePurchase: PlayPurchase = {
  productId: 'credits_1000',
  purchaseState: PURCHASE_STATE.purchased,
  acknowledgementState: ACK_STATE.yetToBeAcknowledged,
  consumptionState: CONSUMPTION_STATE.yetToBeConsumed,
  orderId: 'GPA.1234-5678-9012-34567',
  purchaseTimeMillis: 1798000000000,
  obfuscatedAccountId: ACTOR,
  obfuscatedProfileId: null,
};

const okVerdict = verdictForPurchase(basePurchase, ACTOR, 'credits_1000');
check('purchased + bound to the caller → allowed',
  okVerdict.ok && okVerdict.orderId === 'GPA.1234-5678-9012-34567'
    && okVerdict.purchaseTimeIso === new Date(1798000000000).toISOString()
    && okVerdict.acknowledged === false && okVerdict.consumed === false,
  JSON.stringify(okVerdict));

const consumedVerdict = verdictForPurchase(
  { ...basePurchase, consumptionState: CONSUMPTION_STATE.consumed }, ACTOR, 'credits_1000');
check('consumptionState 1 → consumed:true',
  consumedVerdict.ok && consumedVerdict.consumed === true);

const acked = verdictForPurchase({ ...basePurchase, acknowledgementState: ACK_STATE.acknowledged }, ACTOR, 'credits_1000');
check('acknowledgementState 1 → acknowledged:true', acked.ok && acked.acknowledged === true);

const cancelled = verdictForPurchase({ ...basePurchase, purchaseState: PURCHASE_STATE.canceled }, ACTOR, 'credits_1000');
check('canceled purchase → purchase_cancelled 409',
  !cancelled.ok && cancelled.code === 'purchase_cancelled' && cancelled.status === 409, JSON.stringify(cancelled));

const pending = verdictForPurchase({ ...basePurchase, purchaseState: PURCHASE_STATE.pending }, ACTOR, 'credits_1000');
check('pending purchase → purchase_pending 409',
  !pending.ok && pending.code === 'purchase_pending' && pending.status === 409, JSON.stringify(pending));

const weirdState = verdictForPurchase({ ...basePurchase, purchaseState: 9 }, ACTOR, 'credits_1000');
check('unknown purchaseState → purchase_unverifiable 502',
  !weirdState.ok && weirdState.code === 'purchase_unverifiable' && weirdState.status === 502);

const otherAccount = verdictForPurchase({ ...basePurchase, obfuscatedAccountId: 'someone-else' }, ACTOR, 'credits_1000');
check('a token bound to another account → purchase_account_mismatch 403',
  !otherAccount.ok && otherAccount.code === 'purchase_account_mismatch' && otherAccount.status === 403);

const noAccount = verdictForPurchase({ ...basePurchase, obfuscatedAccountId: null }, ACTOR, 'credits_1000');
check('a token with NO obfuscatedExternalAccountId → purchase_account_mismatch 403',
  !noAccount.ok && noAccount.code === 'purchase_account_mismatch');

const wrongProfile = verdictForPurchase({ ...basePurchase, obfuscatedProfileId: 'someone-else' }, ACTOR, 'credits_1000');
check('a present obfuscatedExternalProfileId that is not the caller → 403',
  !wrongProfile.ok && wrongProfile.code === 'purchase_account_mismatch');

const rightProfile = verdictForPurchase({ ...basePurchase, obfuscatedProfileId: ACTOR }, ACTOR, 'credits_1000');
check('a present obfuscatedExternalProfileId that IS the caller → allowed', rightProfile.ok);

const wrongProduct = verdictForPurchase({ ...basePurchase, productId: 'credits_3000' }, ACTOR, 'credits_1000');
check('a response naming a different product → purchase_unverifiable 502',
  !wrongProduct.ok && wrongProduct.code === 'purchase_unverifiable');

const rawResponse = {
  kind: 'androidpublisher#productPurchase',
  purchaseTimeMillis: '1798000000000',
  purchaseState: 0,
  acknowledgementState: 0,
  orderId: 'GPA.1234-5678-9012-34567',
  productId: 'credits_1000',
  obfuscatedExternalAccountId: ACTOR,
  obfuscatedExternalProfileId: 'profile-x',
};
const parsed = parsePlayPurchase(rawResponse);
check('parsePlayPurchase reads the API field names (purchaseTimeMillis string, obfuscatedExternal*)',
  parsed !== null && parsed.purchaseTimeMillis === 1798000000000
    && parsed.obfuscatedAccountId === ACTOR && parsed.obfuscatedProfileId === 'profile-x'
    && parsed.purchaseState === 0 && parsed.acknowledgementState === 0,
  JSON.stringify(parsed));
check('parsePlayPurchase rejects a missing or invalid purchaseTimeMillis',
  parsePlayPurchase({ ...rawResponse, purchaseTimeMillis: undefined }) === null
    && parsePlayPurchase({ ...rawResponse, purchaseTimeMillis: '0' }) === null
    && parsePlayPurchase({ ...rawResponse, purchaseTimeMillis: 'abc' }) === null);
check('parsePlayPurchase rejects a missing purchaseState',
  parsePlayPurchase({ ...rawResponse, purchaseState: undefined }) === null);
check('parsePlayPurchase reads consumptionState (1 = consumed)',
  parsePlayPurchase({ ...rawResponse, consumptionState: 1 })?.consumptionState === 1);
check('parsePlayPurchase defaults a missing consumptionState to yet-to-be-consumed',
  parsed !== null && parsed.consumptionState === CONSUMPTION_STATE.yetToBeConsumed);
check('CONSUMPTION_STATE is 0 yet-to-be-consumed / 1 consumed',
  CONSUMPTION_STATE.yetToBeConsumed === 0 && CONSUMPTION_STATE.consumed === 1);

const bodyOk = parseVerifyRequestBody({ purchaseToken: 'token-12345678', productId: 'credits_1000' });
check('parseVerifyRequestBody accepts { purchaseToken, productId }',
  bodyOk.ok && bodyOk.purchaseToken === 'token-12345678' && bodyOk.productId === 'credits_1000');
check('parseVerifyRequestBody refuses a missing token',
  (() => { const r = parseVerifyRequestBody({ productId: 'credits_1000' }); return !r.ok && r.code === 'purchase_token_required'; })());
check('parseVerifyRequestBody refuses a short token',
  (() => { const r = parseVerifyRequestBody({ purchaseToken: 'short', productId: 'credits_1000' }); return !r.ok && r.code === 'bad_purchase_token'; })());
check('parseVerifyRequestBody refuses a missing product id',
  (() => { const r = parseVerifyRequestBody({ purchaseToken: 'token-12345678' }); return !r.ok && r.code === 'product_id_required'; })());
check('parseVerifyRequestBody refuses a product id outside the pattern',
  (() => { const r = parseVerifyRequestBody({ purchaseToken: 'token-12345678', productId: 'Credits 1000!' }); return !r.ok && r.code === 'unknown_product'; })());
check('PRODUCT_ID_PATTERN refuses spaces/upper-case',
  !PRODUCT_ID_PATTERN.test('Credits') && !PRODUCT_ID_PATTERN.test('credits 1000') && PRODUCT_ID_PATTERN.test('decoration_festive_set'));

check('playRefusalToHttp maps every refusal code',
  playRefusalToHttp('{"refusal":"unknown_product"}')?.code === 'unknown_product'
    && playRefusalToHttp('{"refusal":"purchase_token_reused"}')?.status === 409
    && playRefusalToHttp('{"refusal":"purchase_payload_mismatch"}')?.code === 'purchase_payload_mismatch'
    && playRefusalToHttp('{"refusal":"not_consumable"}')?.status === 409
    && playRefusalToHttp('{"refusal":"rate_limited"}')?.status === 429
    && playRefusalToHttp('{"refusal":"not_signed_in"}')?.status === 403
    && playRefusalToHttp('{"refusal":"bad_purchase_token"}')?.status === 400);
check('playRefusalToHttp returns null for junk/unknown refusals',
  playRefusalToHttp('not json') === null && playRefusalToHttp('{"refusal":"other"}') === null && playRefusalToHttp(null) === null);
check('playRefusalToHttp maps the SCRUM-47 slot refusals (not_clan_head 403 · slot_cap_reached 409)',
  playRefusalToHttp('{"refusal":"not_clan_head"}')?.code === 'not_clan_head'
    && playRefusalToHttp('{"refusal":"not_clan_head"}')?.status === 403
    && playRefusalToHttp('{"refusal":"slot_cap_reached"}')?.code === 'slot_cap_reached'
    && playRefusalToHttp('{"refusal":"slot_cap_reached"}')?.status === 409);
check('playApiStatusToHttp maps 404/400 → purchase_not_found, else play_unavailable',
  playApiStatusToHttp(404).code === 'purchase_not_found' && playApiStatusToHttp(400).status === 400
    && playApiStatusToHttp(500).code === 'play_unavailable' && playApiStatusToHttp(503).status === 502);

const tokenWithSpecials = 'tok/en+with=chars';
const purchaseUrl = productPurchaseUrl(PLAY_PACKAGE_NAME, 'credits_1000', tokenWithSpecials);
check('productPurchaseUrl encodes the path parameters',
  purchaseUrl === `${PLAY_API_BASE}/applications/app.josspaperar/purchases/products/credits_1000/tokens/tok%2Fen%2Bwith%3Dchars`,
  purchaseUrl);
check('acknowledgeProductPurchaseUrl appends :acknowledge',
  acknowledgeProductPurchaseUrl(PLAY_PACKAGE_NAME, 'credits_1000', 'tok').endsWith('/tokens/tok:acknowledge'));
check('consumeProductPurchaseUrl appends :consume',
  consumeProductPurchaseUrl(PLAY_PACKAGE_NAME, 'credits_1000', tokenWithSpecials)
    === `${PLAY_API_BASE}/applications/app.josspaperar/purchases/products/credits_1000/tokens/tok%2Fen%2Bwith%3Dchars:consume`,
  consumeProductPurchaseUrl(PLAY_PACKAGE_NAME, 'credits_1000', tokenWithSpecials));

// ── settlement decision: consume for consumables, acknowledge for permanent unlocks ──
const settle = (
  consumable: boolean,
  recordedConsumed: boolean,
  recordedAcknowledged: boolean,
  observedConsumed: boolean,
  observedAcknowledged: boolean,
) => nextSettlementAction({
  consumable, recordedConsumed, recordedAcknowledged, observedConsumed, observedAcknowledged,
});
check('settlement: a consumable not yet consumed → consume', settle(true, false, false, false, false) === 'consume');
check('settlement: a consumable already consumed at the provider → mark_consumed',
  settle(true, false, false, true, true) === 'mark_consumed');
check('settlement: a consumable recorded as consumed → none (replay settles nothing)',
  settle(true, true, true, false, false) === 'none');
check('settlement: a consumable acknowledged but never consumed → consume',
  settle(true, false, true, false, true) === 'consume');
check('settlement: a decoration not yet acknowledged → acknowledge',
  settle(false, false, false, false, false) === 'acknowledge');
check('settlement: a decoration already acknowledged at the provider → mark_acknowledged',
  settle(false, false, false, false, true) === 'mark_acknowledged');
check('settlement: a decoration recorded as acknowledged → none',
  settle(false, false, true, false, false) === 'none');

// ── provider calls against a mock fetch (no real Play API) ──────────────────
type FetchCall = { url: string; init?: RequestInit };
const consumeCalls: FetchCall[] = [];
const consumeOk = await consumeProductPurchase('access-token-1', 'credits_1000', 'token-abc', {
  fetchImpl: async (url, init) => {
    consumeCalls.push({ url, init });
    return new Response(null, { status: 200 });
  },
});
check('mock Google API: consumeProductPurchase POSTs the :consume URL with a bearer token and no body',
  consumeCalls.length === 1
    && consumeCalls[0].url === consumeProductPurchaseUrl(PLAY_PACKAGE_NAME, 'credits_1000', 'token-abc')
    && consumeCalls[0].url.endsWith('/purchases/products/credits_1000/tokens/token-abc:consume')
    && consumeCalls[0].init?.method === 'POST'
    && (consumeCalls[0].init?.headers as Record<string, string> | undefined)?.Authorization === 'Bearer access-token-1'
    && consumeCalls[0].init?.body === undefined
    && consumeOk.ok === true && consumeOk.status === 200,
  JSON.stringify({ call: consumeCalls[0], result: consumeOk }));

const consumeFail = await consumeProductPurchase('access-token-1', 'credits_1000', 'token-abc', {
  fetchImpl: async () => new Response('already consumed', { status: 400 }),
});
check('mock Google API: a non-2xx consume answer is ok:false with the provider detail',
  consumeFail.ok === false && consumeFail.status === 400 && consumeFail.detail === 'already consumed',
  JSON.stringify(consumeFail));

const ackCalls: FetchCall[] = [];
const ackOk = await acknowledgeProductPurchase('access-token-1', 'decoration_lanterns', 'token-xyz', {
  fetchImpl: async (url, init) => {
    ackCalls.push({ url, init });
    return new Response(null, { status: 204 });
  },
});
check('mock Google API: acknowledgeProductPurchase POSTs the :acknowledge URL with the {} body',
  ackCalls.length === 1
    && ackCalls[0].url === acknowledgeProductPurchaseUrl(PLAY_PACKAGE_NAME, 'decoration_lanterns', 'token-xyz')
    && ackCalls[0].init?.method === 'POST'
    && ackCalls[0].init?.body === '{}'
    && ackOk.ok === true && ackOk.status === 204,
  JSON.stringify({ call: ackCalls[0], result: ackOk }));

// ── the RS256 service-account JWT round trip ────────────────────────────────
function derToPem(der: ArrayBuffer): string {
  const bytes = new Uint8Array(der);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  const body = btoa(binary).replace(/(.{64})/g, '$1\n').trim();
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`;
}
function base64UrlDecode(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

const keyPair = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
);
const pkcs8 = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
const credential = parseServiceAccountCredential(JSON.stringify({
  type: 'service_account',
  client_email: 'play-rail-test@example.iam.gserviceaccount.com',
  private_key: derToPem(pkcs8),
}));
check('parseServiceAccountCredential accepts a service-account JSON',
  credential !== null && credential.clientEmail === 'play-rail-test@example.iam.gserviceaccount.com');
check('parseServiceAccountCredential refuses malformed credentials',
  parseServiceAccountCredential('not json') === null
    && parseServiceAccountCredential(JSON.stringify({ client_email: 'a@b', private_key: 'nope' })) === null
    && parseServiceAccountCredential(JSON.stringify({ private_key: '-----BEGIN PRIVATE KEY-----\nAA\n-----END PRIVATE KEY-----' })) === null);

if (credential) {
  const nowSeconds = 1798500000;
  const jwt = await signServiceAccountJwt(credential, nowSeconds);
  const parts = jwt.split('.');
  check('the signed JWT has three parts', parts.length === 3);
  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as { alg?: string; typ?: string };
  const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as Record<string, unknown>;
  check('JWT header is RS256/JWT', header.alg === 'RS256' && header.typ === 'JWT');
  check('JWT claims carry iss / scope / aud / iat / exp',
    claims.iss === credential.clientEmail && claims.scope === PLAY_API_SCOPE
      && claims.aud === PLAY_TOKEN_URL && claims.iat === nowSeconds && claims.exp === nowSeconds + 3600,
    JSON.stringify(claims));
  const verified = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    keyPair.publicKey,
    base64UrlDecode(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  check('the JWT signature verifies with the matching public key', verified === true);
}

// ═══ 3 · the Edge Function wiring ════════════════════════════════════════════
section('3 · verify-play-purchase wiring');

check('it calls begin_play_purchase, grant_play_purchase, consume_play_purchase and ack_play_purchase',
  edgeFn.includes("rpc('begin_play_purchase'")
    && edgeFn.includes("rpc('grant_play_purchase'")
    && edgeFn.includes("rpc('consume_play_purchase'")
    && edgeFn.includes("rpc('ack_play_purchase'"));
check('it calls begin_play_purchase BEFORE the Developer API lookup',
  edgeFn.indexOf("rpc('begin_play_purchase'") < edgeFn.indexOf('await fetchAccessToken()')
    && edgeFn.indexOf("rpc('begin_play_purchase'") < edgeFn.indexOf('await fetchProductPurchase('),
  'the catalogue/rate gate must run before any provider call');
check('it sends the purchase token to begin_play_purchase (the replay lookup)',
  /p_purchase_token:\s*purchaseToken/.test(edgeFn) && edgeFn.includes('gate.replay'));
check('a replayed token is answered from the recorded receipt before the grant RPC',
  edgeFn.indexOf('if (replay)') > -1
    && edgeFn.indexOf('if (replay)') < edgeFn.indexOf("rpc('grant_play_purchase'")
    && /receipt = gate\.receipt/.test(edgeFn),
  'the replay path must not call the grant RPC again');
check('it grants BEFORE it settles with the provider (consume/ack only after the grant RPC)',
  edgeFn.indexOf("rpc('grant_play_purchase'") < edgeFn.indexOf('await consumeProductPurchase(')
    && edgeFn.indexOf("rpc('grant_play_purchase'") < edgeFn.indexOf('await acknowledgeProductPurchase('),
  'a provider settlement call appears before the grant RPC');
check('it settles only after the grant succeeded (the error branch returns first)',
  edgeFn.indexOf('if (grantError)') < edgeFn.indexOf('await consumeProductPurchase(')
    && edgeFn.indexOf('if (grantError)') < edgeFn.indexOf('await acknowledgeProductPurchase('));
check('the consumable classification comes from the server product row',
  edgeFn.includes('const consumable = gate.consumable === true'));
check('the settlement step is decided by nextSettlementAction',
  edgeFn.includes('nextSettlementAction(settlementState())'));
check('it consumes a consumable and records the timestamp through consume_play_purchase',
  edgeFn.includes('await consumeProductPurchase(') && edgeFn.includes("rpc('consume_play_purchase'"));
check('it acknowledges a permanent unlock and records it through ack_play_purchase',
  edgeFn.includes('await acknowledgeProductPurchase(') && edgeFn.includes("rpc('ack_play_purchase'"));
check('it records consumption only after the consume call succeeded',
  /if \(result\.ok\) \{\s*observed\.consumed = true;/.test(edgeFn),
  'consumed must not be set without a successful provider answer');
check('the receipt carries consumable / acknowledged / consumed',
  edgeFn.includes('consumable,')
    && edgeFn.includes('acknowledged: recordedAcknowledged || observed.acknowledged')
    && edgeFn.includes('consumed: recordedConsumed || observed.consumed'));
check('a failed settle still returns the receipt with acknowledged:false / consumed:false',
  /acknowledged: recordedAcknowledged \|\| observed\.acknowledged/.test(edgeFn)
    && /consumed: recordedConsumed \|\| observed\.consumed/.test(edgeFn));
check('it writes no table directly — only the RPCs move money',
  !/\.from\(['"](ledger_events|inventory|play_purchases|play_products)['"]\)/.test(edgeFn),
  'a direct table write bypasses the grant transaction');
check('it logs provider/RPC text server-side through logDetail', edgeFn.includes('logDetail('));
check('no raw error object reaches logDetail on the two provider calls',
  !/logDetail\(\s*'verify-play-purchase:(products\.get|acknowledge)',\s*error\s*\)/.test(edgeFn),
  'a Deno fetch TypeError carries the request URL — the raw purchase token — into the operator log');
check('a thrown provider call logs a stable failure label only',
  /logDetail\('verify-play-purchase:products\.get', \{ failure: 'network' \}\)/.test(edgeFn)
    && /logDetail\('verify-play-purchase:acknowledge', \{ failure: 'network' \}\)/.test(edgeFn));
check('it never puts error text in a fail() detail',
  !/fail\([^)]*\.message/.test(edgeFn) && !/fail\([^)]*\berror\b\s*[,)]/.test(edgeFn));
check('it sends the JWT-resolved user id as the grant actor',
  edgeFn.includes('p_actor: actorId') && edgeFn.includes('const actorId = authData.user.id'));
check('it sends the server-verified purchaseTime to the grant RPC',
  edgeFn.includes('p_purchase_time: verdict.purchaseTimeIso'));
check('it reads the service-account credential through env.ts (the shared playpurchase helper)',
  read('supabase/functions/_shared/playpurchase.ts').includes("import { playServiceAccountJson } from './env.ts'")
    && read('supabase/functions/_shared/playpurchase.ts').includes('playServiceAccountJson;')
    && edgeFn.includes('fetchAccessToken')
    && read('supabase/functions/_shared/env.ts').includes("Deno.env.get('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON')"));

// ═══ 4 · the migration ══════════════════════════════════════════════════════
section('4 · migration contract');

check('both tables enable row level security',
  /alter table public\.play_products enable row level security/i.test(migration)
    && /alter table public\.play_purchases enable row level security/i.test(migration));
check('play_purchases has a UNIQUE purchase_token_digest',
  /purchase_token_digest text not null unique/i.test(migration));
check('client writes to play_purchases are revoked',
  /revoke insert, update, delete, truncate on public\.play_purchases from public, anon, authenticated/i.test(migration)
    && /revoke all on public\.play_products from public, anon, authenticated/i.test(migration));
check('play_purchases has a select-own policy for authenticated',
  /create policy play_purchases_select_own[\s\S]*?using \(user_id = auth\.uid\(\)\)/i.test(migration));

const RPC_SIGNATURES: [string, string][] = [
  ['begin_play_purchase', 'uuid, text'],
  ['grant_play_purchase', 'uuid, text, text, text, timestamptz'],
  ['ack_play_purchase', 'uuid, text'],
];
for (const [name, args] of RPC_SIGNATURES) {
  const def = new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?security definer`, 'i');
  check(`${name} is SECURITY DEFINER`, def.test(migration));
  const revoked = new RegExp(
    `revoke execute on function public\\.${name}\\(${args.replace(/, /g, ',\\s*')}\\)[\\s\\S]*?from public, anon, authenticated`,
    'i',
  );
  check(`${name} is revoked from public/anon/authenticated`, revoked.test(migration));
  const granted = new RegExp(
    `grant execute on function public\\.${name}\\(${args.replace(/, /g, ',\\s*')}\\)[\\s\\S]*?to service_role`,
    'i',
  );
  check(`${name} is granted to service_role`, granted.test(migration));
}

check('the credit grant writes ONE ledger row of type topup in currency credit',
  /insert into public\.ledger_events[\s\S]{0,400}'credit', 'topup', v_product\.credits/.test(migration));
check('the credits amount comes from play_products, never from an argument',
  /v_product\.credits/.test(migration) && !/amount[\s\S]{0,40}p_credits/.test(migration));
check('the grant never writes an award ledger type', !/'credit', 'award'/.test(migration));
check('the ledger idempotency key is play-<digest>', /c_credit_key \|\| v_digest/.test(migration));
check('the token is stored only as its sha256 digest',
  /encode\(extensions\.digest\(v_token, 'sha256'\), 'hex'\)/.test(migration)
    && !/purchase_token\s+text not null/i.test(migration));

// ═══ 4b · the follow-up migration — global API budget + composed_of guard ════
section('4b · 20261229150000 — global Play API budget + bundle-components guard');

check('the project-wide daily counter table has RLS on and no client grants',
  /alter table public\.play_api_quota enable row level security/i.test(hardeningSql)
    && /revoke all on public\.play_api_quota from public, anon, authenticated/i.test(hardeningSql));
check('the budget knob is seeded in app_config as daily_play_api_calls',
  /insert into public\.app_config \(key, value\) values \('daily_play_api_calls', '\d+'::jsonb\)/.test(hardeningSql));
const budgetFn = /create or replace function public\.play_api_daily_budget\(\)[\s\S]*?\n\$\$;/.exec(hardeningSql)?.[0] ?? '';
check('the budget knob is read from app_config and fails closed (missing row reads 0)',
  budgetFn.includes("'daily_play_api_calls'") && /coalesce\([\s\S]*,\s*0\)/.test(budgetFn),
  'an unset budget must refuse provider calls, never allow them');
const budgetTakeFn = /create or replace function public\.play_api_quota_take\([\s\S]*?\n\$\$;/.exec(hardeningSql)?.[0] ?? '';
check('play_api_quota_take increments today\'s counter and compares it with the budget',
  /on conflict \(day\) do update/.test(budgetTakeFn)
    && /v_calls <= public\.play_api_daily_budget\(\)/.test(budgetTakeFn));
check('the budget helpers are revoked from every role (internal, definer-only)',
  /revoke execute on function public\.play_api_daily_budget\(\) from public, anon, authenticated, service_role/i.test(hardeningSql)
    && /revoke execute on function public\.play_api_quota_take\(integer\) from public, anon, authenticated, service_role/i.test(hardeningSql));
const beginFn = /create or replace function public\.begin_play_purchase\([\s\S]*?\n\$\$;/.exec(hardeningSql)?.[0] ?? '';
check('begin_play_purchase reserves from the global budget before the provider call',
  beginFn.includes('play_api_quota_take('),
  'the pre-flight is the only place that runs before products.get');
check('an exhausted global budget refuses with the rate_limited shape',
  /if not public\.play_api_quota_take\([\s\S]{0,160}'refusal', 'rate_limited'/.test(beginFn));
for (const [name, args] of RPC_SIGNATURES.filter(([n]) => n !== 'ack_play_purchase')) {
  const revoked = new RegExp(
    `revoke execute on function public\\.${name}\\(${args.replace(/, /g, ',\\s*')}\\)[\\s\\S]*?from public, anon, authenticated`,
    'i',
  );
  const granted = new RegExp(
    `grant execute on function public\\.${name}\\(${args.replace(/, /g, ',\\s*')}\\)[\\s\\S]*?to service_role`,
    'i',
  );
  check(`the re-created ${name} keeps its service_role-only posture`,
    new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?security definer`, 'i').test(hardeningSql)
      && revoked.test(hardeningSql) && granted.test(hardeningSql));
}
check('a bundle whose composed_of is the empty array grants the item itself',
  /select coalesce\(nullif\(c\.composed_of, '\{\}'::text\[\]\), array\[c\.code\]\) into v_items[\s\S]{0,200}from public\.offerings_catalog/.test(hardeningSql)
    && /select coalesce\(nullif\(c\.composed_of, '\{\}'::text\[\]\), array\[c\.code\]\) into v_items[\s\S]{0,200}from public\.decorations_catalog/.test(hardeningSql)
    && !/coalesce\(c\.composed_of, array\[c\.code\]\)/.test(hardeningSql),
  'a NULL-only coalesce grants zero items for an empty composed_of array');

// ═══ 4c · the slots product — SCRUM-47 · 20261229220000_play_slots.sql ═══════
section('4c · 20261229220000 — the slots product kind + cap raise');

const slotsMig = read('supabase/migrations/20261229220000_play_slots.sql');
const slotsSql = slotsMig.replace(/--.*$/gm, '');
const grantFn = /create or replace function public\.grant_play_purchase\([\s\S]*?\n\$\$;/.exec(slotsSql)?.[0] ?? '';
const saveAncestorFn = /create or replace function public\.save_ancestor\([\s\S]*?\n\$\$;/.exec(slotsSql)?.[0] ?? '';

check('the slot product is seeded — slot_1 = one ancestor slot',
  /insert into public\.play_products \(product_id, kind, credits, item_code, slots\)[\s\S]{0,160}'slot_1', 'slots', null, null, 1/.test(slotsSql));
check('play_products.kind gains slots and the grant_shape CHECK pins the slots shape',
  /kind in \('credits', 'offering', 'decoration', 'slots'\)/.test(slotsSql)
    && /kind = 'slots' and credits is null and item_code is null and slots is not null/.test(slotsSql));
check('play_purchases records the slot entitlement — slots_granted and clan_id, kind gains slots',
  /add column slots_granted integer not null default 0 check \(slots_granted >= 0\)/.test(slotsSql)
    && /add column clan_id uuid references public\.clans \(id\) on delete set null/.test(slotsSql)
    && /play_purchases_kind_check[\s\S]{0,120}'slots'/.test(slotsSql));
check('⚠️ ancestors.slot widens past 9 — an 11th tablet could not be placed otherwise',
  /add constraint ancestors_slot_check check \(slot between 0 and 99\)/.test(slotsSql)
    && saveAncestorFn.includes('generate_series(0, 99)'));
check('⚠️ save_ancestor still refuses at the clan cap with P0001 no altar slot is free',
  saveAncestorFn.includes('no altar slot is free in this clan')
    && saveAncestorFn.includes('v_slot >= v_cap'));
check('grant_play_purchase is re-declared IN FULL with the slots branch',
  grantFn.length > 0 && grantFn.includes("v_product.kind = 'slots'")
    && grantFn.includes('update public.clans set ancestor_cap = v_new_cap'));
check('the slots branch resolves the buyer clan as head/co_head, founder-first, and locks the row',
  /m\.role in \('head', 'co_head'\)/.test(grantFn)
    && /order by \(c\.created_by = v_uid\) desc, c\.created_at asc, c\.id asc/.test(grantFn)
    && /for update of c/.test(grantFn));
check('the 100 cap ceiling is refused with the named slot_cap_reached refusal',
  /c_slot_cap_max constant integer := 100/.test(grantFn)
    && /'refusal', 'slot_cap_reached'/.test(grantFn));
check('a buyer without head power is refused not_clan_head 42501',
  /errcode = '42501',\s*\n\s*detail = json_build_object\('refusal', 'not_clan_head'\)/.test(grantFn));
check('replay is still checked before the rate limit, and the receipt is idempotent',
  grantFn.indexOf('purchase_token_digest = v_digest') < grantFn.indexOf("rate_limit_allow(v_uid, 'grant_play_purchase'")
    && (grantFn.match(/'idempotent_replay'/g) ?? []).length >= 3);
check('the slots receipt carries slots_granted, clan_id and ancestor_cap (fresh + both replay paths)',
  (grantFn.match(/'slots_granted'/g) ?? []).length >= 3
    && (grantFn.match(/'clan_id'/g) ?? []).length >= 3
    && (grantFn.match(/'ancestor_cap'/g) ?? []).length >= 3);
check('the re-created grant keeps its service_role-only posture',
  /revoke execute on function public\.grant_play_purchase\(uuid, text, text, text, timestamptz\)[\s\S]*?from public, anon, authenticated/i.test(slotsSql)
    && /grant execute on function public\.grant_play_purchase\(uuid, text, text, text, timestamptz\)[\s\S]*?to service_role/i.test(slotsSql));
check('the consolidated grant keeps SCRUM-309\'s purchase_revoked refusal BEFORE the replay branch',
  grantFn.includes("'refusal', 'purchase_revoked'")
    && grantFn.indexOf('play_revocations') >= 0
    && grantFn.indexOf('play_revocations') < grantFn.indexOf('select * into v_existing'));
check('guard: the purchase_revoked detector misses a body that only mentions the refusal text after replay',
  (() => {
    const fake = "select * into v_existing from public.play_purchases; if x then raise exception 'r' using errcode = '23514', detail = json_build_object('refusal', 'purchase_revoked')::text; end if; if exists (select 1 from public.play_revocations where purchase_token_digest = v_digest) then null; end if;";
    return !(fake.includes("'refusal', 'purchase_revoked'")
      && fake.indexOf('play_revocations') >= 0
      && fake.indexOf('play_revocations') < fake.indexOf('select * into v_existing'));
  })());
check('the consolidated grant keeps PR #155\'s cash_rail_closed gate AFTER the replay branch and BEFORE the advisory lock',
  grantFn.includes("v_closed_at := public.rail_closed_at('cash_rail_closed_at')")
    && grantFn.includes("'refusal', 'cash_rail_closed'")
    && grantFn.indexOf('select * into v_existing') < grantFn.indexOf("rail_closed_at('cash_rail_closed_at')")
    && grantFn.indexOf("rail_closed_at('cash_rail_closed_at')") < grantFn.indexOf('pg_advisory_xact_lock'));
const hasConsumableReceiptKeys = (body: string): boolean => (body.match(/'consumable'/g) ?? []).length >= 3;
check('the consolidated grant keeps PR #156\'s consumable / consumed receipt keys on every path',
  hasConsumableReceiptKeys(grantFn)
    && (grantFn.match(/'consumed'/g) ?? []).length >= 3
    && grantFn.includes("'consumable',       v_existing.kind <> 'decoration'")
    && grantFn.includes("'consumed',         false"));
check('the consolidated file re-declares the schema pieces the carried branches read, idempotently',
  /create or replace function public\.rail_closed_at\(p_key text\)/.test(slotsSql)
    && /insert into public\.app_config \(key, value\) values\s*\n\s*\('cash_rail_closed_at', 'null'::jsonb\),\s*\n\s*\('ads_closed_at', 'null'::jsonb\)\s*\non conflict \(key\) do nothing;/.test(slotsSql)
    && /add column if not exists consumable boolean not null generated always as \(kind <> 'decoration'\) stored/.test(slotsSql)
    && /add column if not exists consumed_at timestamptz/.test(slotsSql)
    && /grant execute on function public\.rail_closed_at\(text\) to service_role/.test(slotsSql)
    && /revoke all on function public\.rail_closed_at\(text\) from authenticated/.test(slotsSql));
check('guard: the cash_rail_closed detector misses a gate placed before the replay branch',
  (() => {
    const fake = "v_closed_at := public.rail_closed_at('cash_rail_closed_at'); if v_closed_at is not null then raise exception 'c' using errcode = 'P0001', detail = json_build_object('refusal', 'cash_rail_closed')::text; end if; select * into v_existing from public.play_purchases; perform pg_advisory_xact_lock(1);";
    return !(fake.includes("v_closed_at := public.rail_closed_at('cash_rail_closed_at')")
      && fake.includes("'refusal', 'cash_rail_closed'")
      && fake.indexOf('select * into v_existing') < fake.indexOf("rail_closed_at('cash_rail_closed_at')")
      && fake.indexOf("rail_closed_at('cash_rail_closed_at')") < fake.indexOf('pg_advisory_xact_lock'));
  })());
check('guard: the consumable-receipt detector misses a minimal grant body without the consumable key and hits one with three',
  (() => {
    const withoutKey = "select * into v_existing from public.play_purchases where purchase_token_digest = v_digest; if found then return jsonb_build_object('idempotent_replay', true, 'consumed', v_existing.consumed_at is not null); end if; return jsonb_build_object('granted', true, 'consumed', false);";
    const withThreeKeys = "jsonb_build_object('consumable', v_product.consumable, 'consumed', false) || jsonb_build_object('consumable', v_existing.consumable, 'consumed', true) || jsonb_build_object('consumable', true)";
    return !hasConsumableReceiptKeys(withoutKey) && hasConsumableReceiptKeys(withThreeKeys);
  })());
// ── the consume migration (SCRUM-285 follow-up) ─────────────────────────────
check('consume migration: play_products.consumable is a generated (kind <> decoration) column',
  /add column consumable boolean not null generated always as \(kind <> 'decoration'\) stored/i.test(consumeMigration));
check('consume migration: play_purchases gains consumed_at',
  /add column consumed_at timestamptz/i.test(consumeMigration));
check('consume migration: the old 2-argument begin_play_purchase is dropped',
  /drop function public\.begin_play_purchase\(uuid, text\)/i.test(consumeMigration));
const replayBranchAt = consumeMigration.search(/'replay',\s+true/);
const beginRateLimitAt = consumeMigration.indexOf('rate_limit_allow');
check('consume migration: begin_play_purchase answers a replay BEFORE the rate limit',
  replayBranchAt > -1 && beginRateLimitAt > -1 && replayBranchAt < beginRateLimitAt,
  'the replay receipt must be returned before rate_limit_allow');
check('consume migration: grant receipts carry consumable and consumed',
  /'consumable',\s+v_product\.consumable/.test(consumeMigration)
    && /'consumed',\s+v_existing\.consumed_at is not null/.test(consumeMigration)
    && /'consumed',\s+false/.test(consumeMigration));
check('consume migration: consume_play_purchase records consumed_at and acknowledged_at idempotently',
  /consumed_at = coalesce\(consumed_at, now\(\)\)/i.test(consumeMigration)
    && /acknowledged_at = coalesce\(acknowledged_at, now\(\)\)/i.test(consumeMigration));
check('consume migration: consume_play_purchase refuses a non-consumable product',
  /not_consumable/.test(consumeMigration) && /v_consumable is distinct from true/i.test(consumeMigration));

const CONSUME_RPC_SIGNATURES: [string, string][] = [
  ['begin_play_purchase', 'uuid, text, text'],
  ['grant_play_purchase', 'uuid, text, text, text, timestamptz'],
  ['consume_play_purchase', 'uuid, text'],
];
for (const [name, args] of CONSUME_RPC_SIGNATURES) {
  const def = new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?security definer`, 'i');
  check(`consume migration: ${name} is SECURITY DEFINER`, def.test(consumeMigration));
  const argPattern = args.replace(/, /g, ',\\s*');
  const revoked = new RegExp(
    `revoke execute on function public\\.${name}\\(${argPattern}\\)[\\s\\S]*?from public, anon, authenticated`,
    'i',
  );
  check(`consume migration: ${name} is revoked from public/anon/authenticated`, revoked.test(consumeMigration));
  const granted = new RegExp(
    `grant execute on function public\\.${name}\\(${argPattern}\\)[\\s\\S]*?to service_role`,
    'i',
  );
  check(`consume migration: ${name} is granted to service_role`, granted.test(consumeMigration));
}

const consumeBeginFn =
  /create or replace function public\.begin_play_purchase\([\s\S]*?\n\$\$;/.exec(consumeMigration)?.[0] ?? '';
check('consume migration: begin_play_purchase carries the global Play API budget gate',
  consumeBeginFn.includes('play_api_quota_take(')
    && /if not public\.play_api_quota_take\([\s\S]{0,160}'refusal', 'rate_limited'/.test(consumeBeginFn),
  'the re-created 3-argument begin_play_purchase dropped the 20261229150000 daily budget gate');
const revokedBeforeReplay = (sql: string): boolean =>
  /if exists \(select 1 from public\.play_revocations where purchase_token_digest = v_digest\) then/.test(sql)
    && /errcode = '23514'[\s\S]{0,120}'refusal', 'purchase_revoked'/.test(sql)
    && sql.indexOf('public.play_revocations') > -1
    && sql.indexOf('public.play_revocations') < sql.indexOf("'idempotent_replay'");
check('consume migration: begin_play_purchase refuses a revoked token BEFORE the replay receipt',
  revokedBeforeReplay(consumeBeginFn),
  'the re-created begin_play_purchase dropped the purchase_revoked gate before its replay receipt (the Edge Function answers a begin replay without calling grant_play_purchase)');
const consumeGrantFn =
  /create or replace function public\.grant_play_purchase\([\s\S]*?\n\$\$;/.exec(consumeMigration)?.[0] ?? '';
check('consume migration: grant_play_purchase carries the empty-composed_of guard',
  /coalesce\(nullif\(c\.composed_of, '\{\}'::text\[\]\), array\[c\.code\]\)/.test(consumeGrantFn)
    && !/coalesce\(c\.composed_of, array\[c\.code\]\)/.test(consumeGrantFn),
  'the re-created grant_play_purchase dropped the 20261229150000 composed_of guard');
check('consume migration: grant_play_purchase refuses a revoked token BEFORE the replay branch',
  revokedBeforeReplay(consumeGrantFn),
  'the re-created grant_play_purchase dropped the 20261229160000 purchase_revoked gate (or moved it after the replay)');
check('consume migration: grant_play_purchase refuses a closed rail AFTER the replay branch',
  /public\.rail_closed_at\('cash_rail_closed_at'\)/.test(consumeGrantFn)
    && /errcode = 'P0001'[\s\S]{0,120}'refusal', 'cash_rail_closed'/.test(consumeGrantFn)
    && /v_closed_at is not null and p_purchase_time >= v_closed_at/.test(consumeGrantFn)
    && consumeGrantFn.indexOf('public.rail_closed_at') > consumeGrantFn.indexOf("'idempotent_replay'"),
  'the re-created grant_play_purchase dropped the 20261229170000 cash_rail_closed gate (or moved it before the replay)');
check('consume migration: rail_closed_at is re-declared and service_role-only, knobs seeded open',
  /create or replace function public\.rail_closed_at\(p_key text\)[\s\S]*?security definer/i.test(consumeMigration)
    && /revoke all on function public\.rail_closed_at\(text\) from public/.test(consumeMigration)
    && /revoke all on function public\.rail_closed_at\(text\) from anon/.test(consumeMigration)
    && /revoke all on function public\.rail_closed_at\(text\) from authenticated/.test(consumeMigration)
    && /grant execute on function public\.rail_closed_at\(text\) to service_role/.test(consumeMigration)
    && /'cash_rail_closed_at', 'null'::jsonb[\s\S]*?on conflict \(key\) do nothing/i.test(consumeMigration),
  'the closed-at gate needs rail_closed_at + the seeded knobs to resolve on a tree without 20261229170000');

// ── the replay-resume budget migration (SCRUM-285 follow-up, t_634ca23b) ────
const replayBudgetMig = read('supabase/migrations/20261230160000_play_purchase_replay_budget.sql');
const replayBudgetSql = replayBudgetMig.replace(/--.*$/gm, '');
const replayBeginFn =
  /create or replace function public\.begin_play_purchase\([\s\S]*?\n\$\$;/.exec(replayBudgetSql)?.[0] ?? '';

const replayResumeCarriesField = (sql: string): boolean =>
  /'resume_allowed',\s*v_resume_allowed/.test(sql);

const replayResumeGateChargesOnlyUnsettled = (fn: string): boolean => {
  const gate = /if not coalesce\(v_settled, false\) then([\s\S]*?)\n\s*else\b([\s\S]*?)\n\s*end if;/.exec(fn);
  if (!gate) return false;
  const unsettled = gate[1];
  const settled = gate[2];
  return /v_resume_allowed := public\.rate_limit_allow\(p_actor, 'verify_play_purchase', c_per_min\);/.test(unsettled)
    && /if v_resume_allowed then[\s\S]*?v_resume_allowed := public\.play_api_quota_take\(c_provider_calls\);/.test(unsettled)
    && /v_resume_allowed := true;/.test(settled)
    && !/rate_limit_allow|play_api_quota_take/.test(settled);
};

check('replay-budget migration: re-creates ONLY begin_play_purchase (grant_play_purchase untouched)',
  (replayBudgetSql.match(/create or replace function public\./g) ?? []).length === 1
    && /create or replace function public\.begin_play_purchase\(/.test(replayBudgetSql)
    && !/grant_play_purchase/.test(replayBudgetSql),
  'grant_play_purchase is owned by 20261229220000_play_slots.sql and must not be re-declared here');
check('replay-budget migration: header names the finding and the 20261229190000 derivation',
  /t_9b242833/.test(replayBudgetMig) && /20261229190000/.test(replayBudgetMig));
check('replay-budget migration: begin_play_purchase is SECURITY DEFINER with a pinned search_path',
  /create or replace function public\.begin_play_purchase\([\s\S]*?security definer[\s\S]*?set search_path = public, pg_temp/i.test(replayBudgetSql));
check('replay-budget migration: begin_play_purchase keeps its service_role-only posture',
  /revoke execute on function public\.begin_play_purchase\(uuid,\s*text,\s*text\)[\s\S]*?from public, anon, authenticated/i.test(replayBudgetSql)
    && /grant execute on function public\.begin_play_purchase\(uuid,\s*text,\s*text\)[\s\S]*?to service_role/i.test(replayBudgetSql));
check('replay-budget migration: the replay jsonb carries the top-level resume_allowed gate field',
  replayResumeCarriesField(replayBeginFn),
  'the replay answer must carry resume_allowed next to allowed/replay');
check('replay-budget migration: settled is consumable → consumed_at, decoration → acknowledged_at',
  /v_settled := case v_product\.consumable\s+when true\s+then v_existing\.consumed_at is not null\s+when false\s+then v_existing\.acknowledged_at is not null\s+end;/.test(replayBeginFn),
  'a null consumable must leave v_settled NULL so the replay counts as unsettled');
const replayRateAt = replayBeginFn.indexOf('public.rate_limit_allow(p_actor, \'verify_play_purchase\'');
const replayBudgetAt = replayBeginFn.indexOf('public.play_api_quota_take(c_provider_calls)');
check('replay-budget migration: the unsettled replay charges the per-user limiter then the daily budget',
  replayResumeGateChargesOnlyUnsettled(replayBeginFn)
    && replayRateAt > -1 && replayBudgetAt > replayRateAt,
  'the limiter and the budget take must sit inside the unsettled branch, in that order');
check('replay-budget migration: the settled replay branch takes no rate limit and no budget',
  replayResumeGateChargesOnlyUnsettled(replayBeginFn)
    && !/v_resume_allowed := public\.play_api_quota_take/.test(
      /if not coalesce\(v_settled, false\) then[\s\S]*?\n\s*else\b([\s\S]*?)\n\s*end if;/.exec(replayBeginFn)?.[1] ?? 'v_resume_allowed := public.play_api_quota_take'),
  'the else branch must only set v_resume_allowed := true');
check('replay-budget migration: the fresh path keeps its rate limit and daily budget refusal',
  /if not public\.rate_limit_allow\(p_actor, 'verify_play_purchase', c_per_min\) then[\s\S]{0,160}'refusal', 'rate_limited'/.test(replayBeginFn)
    && /if not public\.play_api_quota_take\(c_provider_calls\) then[\s\S]{0,160}'refusal', 'rate_limited'/.test(replayBeginFn));
check('replay-budget migration: a revoked token is still refused BEFORE the replay receipt',
  revokedBeforeReplay(replayBeginFn));
check('replay-budget migration: the replay receipt is never a refusal (allowed:true, replay:true)',
  /'allowed',\s+true,\s*'replay',\s+true,\s*'resume_allowed',\s+v_resume_allowed/.test(replayBeginFn),
  'the replay answer must stay allowed:true with resume_allowed as a gate field, never refusal:rate_limited');
check('guard: the unsettled-gate detector misses a version that charges every replay',
  !replayResumeGateChargesOnlyUnsettled(
    "v_settled := case v_product.consumable when true then v_existing.consumed_at is not null when false then v_existing.acknowledged_at is not null end; v_resume_allowed := public.rate_limit_allow(p_actor, 'verify_play_purchase', c_per_min); if v_resume_allowed then v_resume_allowed := public.play_api_quota_take(c_provider_calls); end if;"));
check('guard: the unsettled-gate detector misses a version that takes the budget on a settled replay',
  !replayResumeGateChargesOnlyUnsettled(
    replayBeginFn.replace('v_resume_allowed := true;', 'v_resume_allowed := public.play_api_quota_take(c_provider_calls);')));
check('guard: the resume_allowed field detector misses a replay jsonb without the field',
  !replayResumeCarriesField(replayBeginFn.replace(/'resume_allowed',\s*v_resume_allowed,/, '')));

check('replay-budget Edge Function: BeginGate declares resume_allowed and defaults to true when absent',
  edgeFn.includes('readonly resume_allowed?: boolean;')
    && edgeFn.includes('const resumeAllowed = gate.resume_allowed !== false;'));
check('replay-budget Edge Function: the §6 replay refresh is gated on resumeAllowed',
  edgeFn.includes("if (replay && step !== 'none' && resumeAllowed) {"));
check('replay-budget Edge Function: the consume/acknowledge provider call is gated on resumeAllowed',
  edgeFn.includes("if (resumeAllowed && (step === 'consume' || step === 'acknowledge')) {"));
check('replay-budget Edge Function: resume_allowed is a gate input only — no client-visible response field',
  !edgeFn.includes('resume_allowed:')
    && !/\bresume_allowed\s*,/.test(edgeFn),
  'the 200 recorded receipt must not gain a new response field');
check('guard: the resumeAllowed gate detector misses an ungated replay refresh',
  !("if (replay && step !== 'none') {").includes("if (replay && step !== 'none' && resumeAllowed) {"));
check('guard: the resumeAllowed gate detector misses an ungated settlement call',
  !("if (step === 'consume' || step === 'acknowledge') {").includes("if (resumeAllowed && (step === 'consume' || step === 'acknowledge')) {"));

// ═══ 4d · the slots hardening — SCRUM-47 · 20261230120000_play_slots_hardening.sql
section('4d · 20261230120000 — save_ancestor edit-path slot cap (no enforce_ancestor_cap re-declaration)');

const hardenMig = read('supabase/migrations/20261230120000_play_slots_hardening.sql');
const hardenSql = hardenMig.replace(/--.*$/gm, '');
const hardenSaveAncestor = /create or replace function public\.save_ancestor\([\s\S]*?\n\$\$;/.exec(hardenSql)?.[0] ?? '';

const slotCapGuardCoversEdit = (body: string): boolean =>
  body.includes('if p_ancestor_id is not null and v_slot is not null and v_slot >= v_cap then')
    && body.includes("'altar slot % is at or above the clan altar cap (%)'");

const declaresAncestorCapTrigger = (sql: string): boolean =>
  /function\s+(?:public\.)?enforce_ancestor_cap\s*\(/i.test(sql);

check('the hardening migration re-declares save_ancestor IN FULL and keeps the 0..99 search',
  hardenSaveAncestor.length > 0 && hardenSaveAncestor.includes('generate_series(0, 99)')
    && hardenSaveAncestor.includes('no altar slot is free in this clan'));
check('⚠️ the edit-path cap guard refuses an explicit p_slot at or above the clan cap (not only the insert path)',
  slotCapGuardCoversEdit(hardenSaveAncestor));
check('⚠️ the hardening migration does NOT declare enforce_ancestor_cap (a hosted db push applies 120000 after 130000)',
  !declaresAncestorCapTrigger(hardenSql),
  're-declaring enforce_ancestor_cap here reverts the 20261230130000 UPDATE-path slot rule on a hosted db push');
check('guard: the edit-path cap-guard detector misses a body whose slot cap guard is insert-only',
  !slotCapGuardCoversEdit("if p_ancestor_id is null and (v_slot is null or v_slot >= v_cap) then raise exception 'no altar slot is free in this clan' using errcode = 'P0001'; end if;"));
check('guard: the enforce_ancestor_cap re-declaration detector FIRES on a declaration and misses a save_ancestor-only body',
  declaresAncestorCapTrigger("create or replace function public.enforce_ancestor_cap() returns trigger language plpgsql as $$ begin return new; end; $$;")
    && declaresAncestorCapTrigger("create or replace function enforce_ancestor_cap() returns trigger language plpgsql as $$ begin return new; end; $$;")
    && !declaresAncestorCapTrigger("create or replace function public.save_ancestor() returns jsonb language plpgsql as $$ begin return null; end; $$;")
    && !declaresAncestorCapTrigger("-- mentions public.enforce_ancestor_cap(\nselect 1;".replace(/--.*$/gm, '')));

// ═══ 4d · the closed-at predicate + client read — 20261229170000_cash_rail_closed_at.sql
section('4d · 20261229170000 — rail_closed_at + client_feature_flags, the client read of the closed-at knobs');

const flagsMig = read('supabase/migrations/20261229170000_cash_rail_closed_at.sql');
const flagsSql = flagsMig.replace(/--.*$/gm, '');
const flagsFn =
  /create or replace function public\.client_feature_flags\(\)[\s\S]*?\n\$\$;/.exec(flagsSql)?.[0] ?? '';

check('the client read keeps its signature — returns table (cash_rail_enabled boolean, rewarded_ads_enabled boolean)',
  /returns table \(cash_rail_enabled boolean, rewarded_ads_enabled boolean\)/i.test(flagsSql)
    && flagsFn.length > 0);
check('both booleans are derived from rail_closed_at() with DB now() (null or now() < closed_at)',
  flagsFn.includes("public.rail_closed_at('cash_rail_closed_at')")
    && flagsFn.includes("public.rail_closed_at('ads_closed_at')")
    && flagsFn.includes('is null')
    && flagsFn.includes('now() <'),
  'the client read must be computed from the closed-at predicate, not from a stored boolean');
check('client_feature_flags is SECURITY DEFINER and authenticated-only',
  /create or replace function public\.client_feature_flags\(\)[\s\S]*?security definer/i.test(flagsSql)
    && /revoke all on function public\.client_feature_flags\(\) from public/i.test(flagsSql)
    && /revoke all on function public\.client_feature_flags\(\) from anon/i.test(flagsSql)
    && /grant execute on function public\.client_feature_flags\(\) to authenticated/i.test(flagsSql));
check('rail_closed_at is SECURITY DEFINER, service_role-only and fails closed on degenerate values',
  /create or replace function public\.rail_closed_at\(p_key text\)[\s\S]*?security definer/i.test(flagsSql)
    && /revoke all on function public\.rail_closed_at\(text\) from public/i.test(flagsSql)
    && /revoke all on function public\.rail_closed_at\(text\) from authenticated/i.test(flagsSql)
    && /grant execute on function public\.rail_closed_at\(text\) to service_role/i.test(flagsSql)
    && /exception when others then\s*return now\(\);/i.test(flagsSql));
check('the two knobs are seeded JSON null with on conflict do nothing (idempotent with 190000/220000)',
  /'cash_rail_closed_at',\s*'null'::jsonb/.test(flagsSql)
    && /'ads_closed_at',\s*'null'::jsonb/.test(flagsSql)
    && /on conflict \(key\) do nothing/i.test(flagsSql));
check('the retired boolean keys are deleted after preserving a closed state',
  /delete from public\.app_config\s+where key in \('cash_rail_enabled', 'rewarded_ads_enabled'\)/i.test(flagsSql)
    && /value is distinct from 'true'::jsonb/.test(flagsSql)
    && /set value = to_jsonb\(now\(\)\)/.test(flagsSql));
check('⚠️ the file does NOT re-declare grant_play_purchase / begin_play_purchase / ack_play_purchase',
  !/function public\.grant_play_purchase/.test(flagsSql)
    && !/function public\.begin_play_purchase/.test(flagsSql)
    && !/function public\.ack_play_purchase/.test(flagsSql),
  're-declaring the grant here would drop the branches 20261229220000 carries (purchase_revoked, consumable, slots)');
check('guard: the client-read detector misses a body that does not read rail_closed_at', (() => {
  const fake =
    'create or replace function public.client_feature_flags() returns table (cash_rail_enabled boolean, rewarded_ads_enabled boolean) language sql stable security definer as $$ select true, true $$;';
  return !(fake.includes("public.rail_closed_at('cash_rail_closed_at')")
    && fake.includes("public.rail_closed_at('ads_closed_at')")
    && fake.includes('is null')
    && fake.includes('now() <'));
})());

// ═══ 5 · config.toml ════════════════════════════════════════════════════════
section('5 · config.toml');
check('verify-play-purchase is declared with verify_jwt = true',
  /\[functions\.verify-play-purchase\]\s*\nverify_jwt\s*=\s*true/.test(config));

// ═══ 6 · positive controls ══════════════════════════════════════════════════
section('6 · positive controls');
const fakeWrite = "const { data } = await admin.from('ledger_events').insert({});";
check('guard: the direct-table-write detector FIRES on a table write',
  /\.from\(['"](ledger_events|inventory|play_purchases|play_products)['"]\)/.test(fakeWrite));
const fakeOpenRpc =
  'create or replace function public.grant_play_purchase(uuid, text, text, text, timestamptz)\nreturns jsonb language plpgsql security definer as $$ begin return null; end; $$;';
check('guard: the revoke detector does NOT fire on a function with no revoke',
  !/revoke execute on function public\.grant_play_purchase\([\s\S]*?from public, anon, authenticated/i.test(fakeOpenRpc));
const fakeLeakyFail = "if (error) return fail('x', 500, error.message);";
check('guard: the error-text detector FIRES on fail(..., error.message)',
  /fail\([^)]*\.message/.test(fakeLeakyFail));
const fakeErrorLog = "} catch (error) { logDetail('verify-play-purchase:products.get', error); }";
check('guard: the raw-error logDetail detector FIRES on logDetail(..., error)',
  /logDetail\(\s*'verify-play-purchase:(products\.get|acknowledge)',\s*error\s*\)/.test(fakeErrorLog));
const fakeEmptyCoalesce =
  'select coalesce(c.composed_of, array[c.code]) into v_items from public.offerings_catalog c where c.code = x;';
check('guard: the composed_of detector FIRES on a NULL-only coalesce',
  /coalesce\(c\.composed_of, array\[c\.code\]\)/.test(fakeEmptyCoalesce));
const fakeSlotsOrder =
  "m.role in ('head', 'co_head') order by (c.created_by = v_uid) desc, c.created_at asc, c.id asc for update of c";
check('guard: the founder-first detector FIRES on the ordering and misses a flipped one',
  /order by \(c\.created_by = v_uid\) desc/.test(fakeSlotsOrder)
    && !/order by \(c\.created_by = v_uid\) desc/.test(fakeSlotsOrder.replace('desc', 'asc')));
check('guard: the slot_cap_reached detector is blind to an error without the refusal detail',
  !/'refusal', 'slot_cap_reached'/.test("raise exception 'x' using errcode = 'P0001';"));
const fakeConsumeBeforeGrant =
  "const r = await consumeProductPurchase(token, id, tok); const g = await admin.rpc('grant_play_purchase', args);";
check('guard: the settle-after-grant detector FIRES when the consume call precedes the grant RPC',
  !(fakeConsumeBeforeGrant.indexOf("rpc('grant_play_purchase'") < fakeConsumeBeforeGrant.indexOf('await consumeProductPurchase(')));
const fakeHardCodedConsumable = 'const consumable = true;';
check('guard: the server-classification detector does NOT accept a hard-coded flag',
  !fakeHardCodedConsumable.includes('const consumable = gate.consumable === true'));

// ═══ 7 · the revocation migration (SCRUM-309) ═══════════════════════════════
section('7 · 20261229160000 — the revocation record, the claw-back RPC, the sweep gate');

const revocation = read('supabase/migrations/20261229160000_play_revocation.sql');
const revocationSql = revocation.replace(/--.*$/gm, '');
const rtdnFn = stripComments(read('supabase/functions/play-rtdn/index.ts'));
const sweepFn = stripComments(read('supabase/functions/play-voided-sweep/index.ts'));
const sharedPlay = read('supabase/functions/_shared/playpurchase.ts');

check('play_revocations enables row level security',
  /alter table public\.play_revocations enable row level security/i.test(revocationSql));
check('play_revocations keys on a UNIQUE purchase_token_digest',
  /purchase_token_digest text not null unique/i.test(revocationSql)
    && /char_length\(purchase_token_digest\) = 64/i.test(revocationSql));
check('play_revocations checks source in (rtdn, sweep, manual)',
  /source\s+text not null check \(source in \('rtdn', 'sweep', 'manual'\)\)/i.test(revocationSql));
check('play_revocations checks outcome in (clawed_back, flagged, no_grant_found)',
  /outcome\s+text not null check \(outcome in \('clawed_back', 'flagged', 'no_grant_found'\)\)/i.test(revocationSql));
check('play_revocations stores credits_reversed (default 0, >= 0) and items_reversed (default {})',
  /credits_reversed\s+integer not null default 0 check \(credits_reversed >= 0\)/i.test(revocationSql)
    && /items_reversed\s+text\[\] not null default '\{\}'/i.test(revocationSql));
check('play_revocations FKs are ON DELETE SET NULL (purchase + profile)',
  /play_purchase_id\s+uuid references public\.play_purchases \(id\) on delete set null/i.test(revocationSql)
    && /user_id\s+uuid references public\.profiles \(user_id\) on delete set null/i.test(revocationSql));
check('client writes to play_revocations are revoked; authenticated selects own rows',
  /revoke insert, update, delete, truncate on public\.play_revocations from public, anon, authenticated/i.test(revocationSql)
    && /revoke all on public\.play_revocations from anon/i.test(revocationSql)
    && /grant select on public\.play_revocations to authenticated/i.test(revocationSql)
    && /create policy play_revocations_select_own[\s\S]*?using \(user_id = auth\.uid\(\)\)/i.test(revocationSql));

const recordRevokeFn = /create or replace function public\.record_play_revocation\([\s\S]*?\n\$\$;/.exec(revocationSql)?.[0] ?? '';
const grantRedeclaredFn = /create or replace function public\.grant_play_purchase\([\s\S]*?\n\$\$;/.exec(revocationSql)?.[0] ?? '';
const sweepTokenFn = /create or replace function public\.play_voided_sweep_token_ok\([\s\S]*?\n\$\$;/.exec(revocationSql)?.[0] ?? '';

check('record_play_revocation is SECURITY DEFINER, service_role only',
  /create or replace function public\.record_play_revocation\([\s\S]*?security definer/i.test(revocationSql)
    && /revoke execute on function public\.record_play_revocation\([^)]*\)\s*from public, anon, authenticated/i.test(revocationSql)
    && /grant execute on function public\.record_play_revocation\([^)]*\)\s*to service_role/i.test(revocationSql));
check('record_play_revocation digests the token and never stores it raw',
  recordRevokeFn.includes("encode(extensions.digest(v_token, 'sha256'), 'hex')")
    && !/^\s*purchase_token\s+text/im.test(revocationSql));
check('record_play_revocation refuses a short token with 22023 bad_purchase_token',
  /char_length\(v_token\) < 8 or char_length\(v_token\) > 4096/.test(recordRevokeFn)
    && /errcode = '22023'/.test(recordRevokeFn)
    && /'refusal', 'bad_purchase_token'/.test(recordRevokeFn));
check('record_play_revocation refuses an unknown source (bad_source)',
  /v_source not in \('rtdn', 'sweep', 'manual'\)/.test(recordRevokeFn)
    && /'refusal', 'bad_source'/.test(recordRevokeFn));
check('a token already in play_revocations is a no-op (already_revoked, no write)',
  /select \* into v_existing from public\.play_revocations[\s\S]{0,400}'already_revoked', true/.test(recordRevokeFn));
check('no grant on record → outcome no_grant_found',
  /'no_grant_found'/.test(recordRevokeFn)
    && /'outcome',\s*'no_grant_found'/.test(recordRevokeFn));
check('the granted path takes the grant RPC\'s own per-user advisory lock',
  /perform pg_advisory_xact_lock\(hashtextextended\(v_uid::text, 0\)\)/.test(recordRevokeFn));
check('Option A — credits clawed back to the UNSPENT balance, floored at zero',
  /least\(v_purchase\.credits_granted::bigint, greatest\(v_balance, 0\)\)/.test(recordRevokeFn));
check('the credit claw-back writes ONE ledger row: credit / refund / −credits_reversed',
  /insert into public\.ledger_events[\s\S]{0,400}'credit', 'refund', -v_credits_reversed, 'play_revocation', v_revocation_id/.test(recordRevokeFn));
check('the ledger row carries actor play-revocation, reason play_refund:<product>, key playrefund-<digest>',
  recordRevokeFn.includes("'play-revocation', 'play_refund:' || v_purchase.product_id, c_credit_key || v_digest")
    && recordRevokeFn.includes("c_credit_key        constant text := 'playrefund-'"));
check('credits_reversed = 0 writes NO ledger row (guarded by > 0)',
  /if v_credits_reversed > 0 then[\s\S]{0,500}insert into public\.ledger_events/.test(recordRevokeFn));
check('the refund ledger seq is max(seq)+1 per user',
  /select coalesce\(max\(seq\), 0\) \+ 1 into v_seq[\s\S]{0,120}from public\.ledger_events where user_id = v_uid/.test(recordRevokeFn));
check('the claw-back row outcome is clawed_back (never flagged)',
  /'clawed_back', v_credits_reversed, v_items_reversed/.test(recordRevokeFn)
    && !recordRevokeFn.includes("'flagged'"));
check('items — inventory.qty decremented with floor 0, an emptied decoration unequipped',
  /set qty = greatest\(qty - 1, 0\)/.test(recordRevokeFn)
    && /if v_qty = 0 then[\s\S]{0,200}delete from public\.equipped_decorations/.test(recordRevokeFn));

check('grant_play_purchase is re-declared in the same migration (privileges kept)',
  /create or replace function public\.grant_play_purchase\([\s\S]*?security definer/i.test(revocationSql)
    && /revoke execute on function public\.grant_play_purchase\([^)]*\)\s*from public, anon, authenticated/i.test(revocationSql)
    && /grant execute on function public\.grant_play_purchase\([^)]*\)\s*to service_role/i.test(revocationSql));
check('grant_play_purchase refuses a revoked token: 23514 purchase_revoked BEFORE the replay branch',
  /errcode = '23514'/.test(grantRedeclaredFn)
    && /'refusal', 'purchase_revoked'/.test(grantRedeclaredFn)
    && grantRedeclaredFn.indexOf("if exists (select 1 from public.play_revocations")
      < grantRedeclaredFn.indexOf("'idempotent_replay', true"),
  'a refunded token must not replay granted:true');
check('the re-declared grant_play_purchase still carries the composed_of guard + budget-free shape',
  /coalesce\(nullif\(c\.composed_of, '\{\}'::text\[\]\), array\[c\.code\]\)/.test(grantRedeclaredFn)
    && /v_product\.credits, 'play_purchase'/.test(grantRedeclaredFn));

check('play_voided_sweep_token_ok is SECURITY DEFINER, Vault-backed, digest-compared, fail closed',
  sweepTokenFn.includes('security definer')
    && sweepTokenFn.includes("where name = 'play_voided_sweep_token'")
    && sweepTokenFn.includes('if v_expected is null or p_token is null or p_token = \'\' then')
    && sweepTokenFn.includes("extensions.digest(p_token, 'sha256') = extensions.digest(v_expected, 'sha256')")
    && /revoke all on function public\.play_voided_sweep_token_ok\(text\) from public, anon, authenticated/i.test(revocationSql)
    && /grant execute on function public\.play_voided_sweep_token_ok\(text\) to service_role/i.test(revocationSql));

check('the pg_cron job play-voided-sweep runs at 30 3 * * * via net.http_post',
  /cron\.schedule\(\s*'play-voided-sweep',\s*'30 3 \* \* \*'/.test(revocationSql)
    && /net\.http_post/.test(revocationSql));
check('the sweep job reads play_voided_sweep_url + play_voided_sweep_token from Vault and warns when unset',
  /where name = 'play_voided_sweep_url'/.test(revocationSql)
    && /where name = 'play_voided_sweep_token'/.test(revocationSql)
    && /raise warning 'play-voided-sweep is DISABLED/.test(revocationSql));
const cronComment = revocationSql.slice(revocationSql.indexOf('comment on extension pg_cron'));
check('the pg_cron extension comment names eleven jobs including play-voided-sweep',
  /Eleven jobs/.test(cronComment) && cronComment.includes('play-voided-sweep'));
check('the pg_cron extension comment keeps ai-tripwire-signal and purge-ai-abuse-buckets',
  cronComment.includes('ai-tripwire-signal') && cronComment.includes('purge-ai-abuse-buckets'));

// ═══ 8 · config.toml — the two new entry points ═════════════════════════════
section('8 · config.toml — play-rtdn + play-voided-sweep');

check('play-rtdn is declared with verify_jwt = false (Google OIDC is the gate)',
  /\[functions\.play-rtdn\]\s*\nverify_jwt\s*=\s*false/.test(config));
check('play-voided-sweep is declared with verify_jwt = false (Vault token is the gate)',
  /\[functions\.play-voided-sweep\]\s*\nverify_jwt\s*=\s*false/.test(config));

// ═══ 9 · the Google OIDC verifier — RS256 sign + verify round trips ═════════
section('9 · googleoidc — RS256 verification');

function b64urlFromBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlText(text: string): string {
  return b64urlFromBytes(new TextEncoder().encode(text));
}
async function signIdToken(
  claims: Record<string, unknown>,
  options: { kid?: string | null; alg?: string } = {},
): Promise<string> {
  const header: Record<string, unknown> = { alg: options.alg ?? 'RS256', typ: 'JWT' };
  if (options.kid !== null) header.kid = options.kid ?? 'rail-test-kid-1';
  const input = `${b64urlText(JSON.stringify(header))}.${b64urlText(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    keyPair.privateKey,
    new TextEncoder().encode(input),
  );
  return `${input}.${b64urlFromBytes(new Uint8Array(signature))}`;
}

const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey) as Record<string, unknown>;
const testSigningKey: GoogleSigningKey = {
  kid: 'rail-test-kid-1',
  kty: 'RSA',
  n: String(publicJwk.n),
  e: String(publicJwk.e),
};
const jwksDoc = {
  keys: [{ ...testSigningKey, alg: 'RS256', use: 'sig' }],
};

check('GOOGLE_JWKS_URL is the Google certs endpoint; both issuer spellings accepted',
  GOOGLE_JWKS_URL === 'https://www.googleapis.com/oauth2/v3/certs'
    && GOOGLE_OIDC_ISSUERS.includes('https://accounts.google.com')
    && GOOGLE_OIDC_ISSUERS.includes('accounts.google.com'));
check('the skew is <= 5 minutes and the JWKS cache lifetime <= 1 hour',
  GOOGLE_OIDC_MAX_SKEW_SECONDS <= 300 && GOOGLE_JWKS_MAX_AGE_MS <= 3_600_000);
check('parseGoogleJwks reads an RSA signing key and refuses junk/non-RSA keys',
  parseGoogleJwks(jwksDoc)?.get('rail-test-kid-1')?.kid === 'rail-test-kid-1'
    && parseGoogleJwks(null) === null
    && parseGoogleJwks({ keys: 'x' }) === null
    && parseGoogleJwks({ keys: [{ kid: 'k', kty: 'EC', n: 'x', e: 'AQAB' }] })?.size === 0);

let oidcClock = 1_700_000_000_000;
let jwksFetches = 0;
const resolver = createGoogleKeyResolver({
  fetchJwks: async () => { jwksFetches += 1; return jwksDoc; },
  nowMs: () => oidcClock,
});

const OIDC_NOW = 1_798_600_000;
const oidcExpectation = {
  audience: 'test-audience.apps.googleusercontent.com',
  serviceAccountEmail: 'play-rtdn@example.iam.gserviceaccount.com',
  nowSeconds: OIDC_NOW,
};
const baseIdClaims: Record<string, unknown> = {
  iss: 'https://accounts.google.com',
  aud: oidcExpectation.audience,
  email: oidcExpectation.serviceAccountEmail,
  email_verified: true,
  exp: OIDC_NOW + 600,
  iat: OIDC_NOW,
  sub: '109876543210',
};

const oidcOk = await verifyGoogleIdToken(await signIdToken(baseIdClaims), oidcExpectation, resolver);
check('a Google-signed RS256 token with the right aud/email/iss verifies',
  oidcOk.ok === true && oidcOk.email === oidcExpectation.serviceAccountEmail, JSON.stringify(oidcOk));
check('the bare issuer spelling accounts.google.com is accepted too',
  (await verifyGoogleIdToken(
    await signIdToken({ ...baseIdClaims, iss: 'accounts.google.com' }), oidcExpectation, resolver)).ok === true);

const wrongIss = await verifyGoogleIdToken(
  await signIdToken({ ...baseIdClaims, iss: 'https://evil.example' }), oidcExpectation, resolver);
check('a wrong issuer is refused (bad_issuer)', !wrongIss.ok && wrongIss.code === 'bad_issuer');
const wrongAud = await verifyGoogleIdToken(
  await signIdToken({ ...baseIdClaims, aud: 'someone-else.apps.googleusercontent.com' }), oidcExpectation, resolver);
check('a wrong audience is refused (bad_audience)', !wrongAud.ok && wrongAud.code === 'bad_audience');
const wrongEmail = await verifyGoogleIdToken(
  await signIdToken({ ...baseIdClaims, email: 'attacker@example.iam.gserviceaccount.com' }), oidcExpectation, resolver);
check('a wrong service-account email is refused (bad_email)', !wrongEmail.ok && wrongEmail.code === 'bad_email');
const unverified = await verifyGoogleIdToken(
  await signIdToken({ ...baseIdClaims, email_verified: false }), oidcExpectation, resolver);
check('email_verified false is refused (email_unverified)',
  !unverified.ok && unverified.code === 'email_unverified');
const expired = await verifyGoogleIdToken(
  await signIdToken({ ...baseIdClaims, exp: OIDC_NOW - GOOGLE_OIDC_MAX_SKEW_SECONDS - 1 }), oidcExpectation, resolver);
check('an expired token is refused (expired)', !expired.ok && expired.code === 'expired');
const skewed = await verifyGoogleIdToken(
  await signIdToken({ ...baseIdClaims, exp: OIDC_NOW - 120 }), oidcExpectation, resolver);
check('a token within the 5-minute skew is still accepted', skewed.ok === true);
oidcClock += GOOGLE_JWKS_MIN_REFRESH_MS + 1;
const unknownKid = await verifyGoogleIdToken(
  await signIdToken(baseIdClaims, { kid: 'some-other-kid' }), oidcExpectation, resolver);
check('an unknown kid is refused (unknown_key) — after one JWKS refetch',
  !unknownKid.ok && unknownKid.code === 'unknown_key' && jwksFetches >= 2);
const fetchesAfterRefetch = jwksFetches;
await verifyGoogleIdToken(await signIdToken(baseIdClaims, { kid: 'some-other-kid' }), oidcExpectation, resolver);
await verifyGoogleIdToken(await signIdToken(baseIdClaims, { kid: 'yet-another-kid' }), oidcExpectation, resolver);
check('repeated unknown kids inside the refresh floor trigger no extra JWKS fetch',
  jwksFetches === fetchesAfterRefetch, `fetches ${jwksFetches}`);
const algNone = await verifyGoogleIdToken(
  await signIdToken(baseIdClaims, { alg: 'none' }), oidcExpectation, resolver);
check('alg none is refused (unsupported_alg)', !algNone.ok && algNone.code === 'unsupported_alg');
const goodToken = await signIdToken(baseIdClaims);
const tampered = `${goodToken.slice(0, -4)}AAAA`;
const tamperedVerdict = await verifyGoogleIdToken(tampered, oidcExpectation, resolver);
check('a tampered signature is refused (bad_signature)',
  !tamperedVerdict.ok && tamperedVerdict.code === 'bad_signature');
check('a malformed token is refused (malformed_token)',
  (await verifyGoogleIdToken('not-a-jwt', oidcExpectation, resolver)).ok === false
    && ((await verifyGoogleIdToken('not-a-jwt', oidcExpectation, resolver)) as { code?: string }).code === 'malformed_token');

let cacheClock = 1_700_000_000_000;
let cacheFetches = 0;
const cacheResolver = createGoogleKeyResolver({
  fetchJwks: async () => { cacheFetches += 1; return jwksDoc; },
  nowMs: () => cacheClock,
});
await cacheResolver('rail-test-kid-1');
await cacheResolver('rail-test-kid-1');
check('the JWKS is cached (one fetch for repeated lookups)', cacheFetches === 1, `fetches ${cacheFetches}`);
cacheClock += GOOGLE_JWKS_MAX_AGE_MS + 1;
await cacheResolver('rail-test-kid-1');
check('the JWKS cache expires after at most one hour (refetch)', cacheFetches === 2, `fetches ${cacheFetches}`);

// ═══ 10 · the RTDN notification table ════════════════════════════════════════
section('10 · RTDN — envelope, decode, notification classification');

function b64Text(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}
function notificationOf(record: Record<string, unknown>): ReturnType<typeof decodeDeveloperNotification> {
  return decodeDeveloperNotification(b64Text(JSON.stringify(record)));
}
const ENVELOPE = {
  message: { data: b64Text('{}'), messageId: 'msg-0001', publishTime: '2026-12-29T13:00:00Z' },
  subscription: 'projects/x/subscriptions/y',
};
const pushOk = parsePubSubPush(ENVELOPE);
check('parsePubSubPush reads message.data / messageId / publishTime',
  pushOk.ok && pushOk.message.messageId === 'msg-0001' && pushOk.message.publishTime === '2026-12-29T13:00:00Z');
check('parsePubSubPush refuses a missing message or data',
  parsePubSubPush({}).ok === false && parsePubSubPush({ message: {} }).ok === false
    && parsePubSubPush(null).ok === false && parsePubSubPush({ message: [] }).ok === false);
check('decodeDeveloperNotification refuses non-base64 or non-JSON data',
  decodeDeveloperNotification('!!!not-base64!!!') === null
    && decodeDeveloperNotification(b64Text('not json')) === null
    && decodeDeveloperNotification(b64Text('[1,2]')) === null);

check('ONE_TIME_NOTIFICATION is PURCHASED=1, CANCELED=2, REWARDED=3',
  ONE_TIME_NOTIFICATION.purchased === 1 && ONE_TIME_NOTIFICATION.canceled === 2
    && ONE_TIME_NOTIFICATION.rewarded === 3);

const voided = notificationOf({
  version: '1.0',
  packageName: PLAY_PACKAGE_NAME,
  eventTimeMillis: '1798600000000',
  voidedPurchaseNotification: {
    purchaseToken: 'tok-voided-0001',
    orderId: 'GPA.309-0001',
    refundType: 1,
    productType: 2,
  },
});
const voidedAction = voided ? classifyDeveloperNotification(voided) : null;
check('voidedPurchaseNotification → revoke, carrying token/order/refundType/productType/eventTime',
  voidedAction?.kind === 'revoke'
    && voidedAction.purchaseToken === 'tok-voided-0001'
    && voidedAction.orderId === 'GPA.309-0001'
    && voidedAction.refundType === 1
    && voidedAction.productType === 2
    && voidedAction.voidedTimeMillis === 1798600000000,
  JSON.stringify(voidedAction));

const oneTimeCancel = notificationOf({
  packageName: PLAY_PACKAGE_NAME,
  eventTimeMillis: '1798600000000',
  oneTimeProductNotification: { notificationType: 2, purchaseToken: 'tok-cancel-0002', sku: 'credits_1000' },
});
check('oneTimeProductNotification type 2 (CANCELED) → cancel',
  oneTimeCancel !== null && classifyDeveloperNotification(oneTimeCancel).kind === 'cancel');

for (const [type, reason] of [[1, 'one_time_purchased'], [3, 'one_time_rewarded'], [9, 'one_time_unknown_type']] as [number, string][]) {
  const n = notificationOf({
    packageName: PLAY_PACKAGE_NAME,
    oneTimeProductNotification: { notificationType: type, purchaseToken: 'tok-x-0003', sku: 'credits_1000' },
  });
  const action = n ? classifyDeveloperNotification(n) : null;
  check(`oneTimeProductNotification type ${type} → ignored (${reason})`,
    action?.kind === 'ignore' && action.reason === reason, JSON.stringify(action));
}

const subscriptionNotif = notificationOf({
  packageName: PLAY_PACKAGE_NAME,
  subscriptionNotification: { notificationType: 2, purchaseToken: 'tok-sub-0004', subscriptionId: 's' },
});
check('subscriptionNotification → ignored (out of scope)',
  subscriptionNotif !== null && classifyDeveloperNotification(subscriptionNotif).kind === 'ignore'
    && (classifyDeveloperNotification(subscriptionNotif) as { reason?: string }).reason === 'subscription_notification');

const pendingRefund = notificationOf({
  packageName: PLAY_PACKAGE_NAME,
  pendingRefundReviewNotification: { purchaseToken: 'tok-prr-0005' },
});
check('pendingRefundReviewNotification → ignored (out of scope)',
  pendingRefund !== null && classifyDeveloperNotification(pendingRefund).kind === 'ignore'
    && (classifyDeveloperNotification(pendingRefund) as { reason?: string }).reason === 'pending_refund_review');

const testNotif = notificationOf({ testNotification: { version: '1.0' } });
check('testNotification → test (no write)',
  testNotif !== null && classifyDeveloperNotification(testNotif).kind === 'test');

const otherPackage = notificationOf({
  packageName: 'com.example.other',
  voidedPurchaseNotification: { purchaseToken: 'tok-other-0006', orderId: 'GPA-6' },
});
check('another packageName → ignored (package_mismatch)',
  otherPackage !== null && (classifyDeveloperNotification(otherPackage) as { reason?: string }).reason === 'package_mismatch');

const emptyNotif = notificationOf({ packageName: PLAY_PACKAGE_NAME });
check('a DeveloperNotification with no known notification → ignored (no_actionable_notification)',
  emptyNotif !== null && (classifyDeveloperNotification(emptyNotif) as { reason?: string }).reason === 'no_actionable_notification');

const noTokenVoided = notificationOf({
  packageName: PLAY_PACKAGE_NAME,
  voidedPurchaseNotification: { orderId: 'GPA-7' },
});
check('a voided notification without a purchaseToken → ignored (missing_purchase_token)',
  noTokenVoided !== null && (classifyDeveloperNotification(noTokenVoided) as { reason?: string }).reason === 'missing_purchase_token');

// ═══ 11 · voidedpurchases.list — window, URL, page parsing ══════════════════
section('11 · voidedpurchases.list — milliseconds, type=0, pagination');

const sweepNow = 1_798_600_000_000;
const sweepWin = sweepWindow(sweepNow);
check('sweepWindow ends at now and starts 30 days earlier (minus the 60 s floor inset), in MILLISECONDS',
  sweepWin.endTimeMillis === sweepNow
    && sweepWin.startTimeMillis === sweepNow - VOIDED_SWEEP_WINDOW_MS + 60_000
    && sweepWin.startTimeMillis > 1_000_000_000_000);
const sweepUrl = voidedPurchasesUrl(PLAY_PACKAGE_NAME, sweepWin.startTimeMillis, sweepWin.endTimeMillis);
check('voidedPurchasesUrl names the app, ms startTime/endTime, type=0 and maxResults=1000',
  sweepUrl
    === `${PLAY_API_BASE}/applications/app.josspaperar/purchases/voidedpurchases`
      + `?startTime=${sweepWin.startTimeMillis}&endTime=${sweepWin.endTimeMillis}&type=0&maxResults=${VOIDED_SWEEP_MAX_RESULTS}`,
  sweepUrl);
check('voidedPurchasesUrl carries the page token when paging',
  voidedPurchasesUrl(PLAY_PACKAGE_NAME, 1, 2, 'page/2').endsWith('&token=page%2F2'));
check('VOIDED_SWEEP_MAX_RESULTS is 1000', VOIDED_SWEEP_MAX_RESULTS === 1000);

const pageParsed = parseVoidedPurchasesPage({
  tokenPagination: { nextPageToken: 'next-1' },
  voidedPurchases: [{
    purchaseToken: 'tok-sweep-0001',
    orderId: 'GPA.309-0002',
    voidedTimeMillis: '1798600000000',
    voidedReason: 1,
    voidedSource: 2,
    refundType: 1,
    productType: 2,
  }],
});
check('parseVoidedPurchasesPage reads the row fields (string millis → number) and nextPageToken',
  pageParsed !== null && pageParsed.items.length === 1
    && pageParsed.items[0].purchaseToken === 'tok-sweep-0001'
    && pageParsed.items[0].voidedTimeMillis === 1798600000000
    && pageParsed.items[0].voidedReason === 1
    && pageParsed.items[0].voidedSource === 2
    && pageParsed.items[0].refundType === 1
    && pageParsed.items[0].productType === 2
    && pageParsed.nextPageToken === 'next-1',
  JSON.stringify(pageParsed));
const emptyPage = parseVoidedPurchasesPage({});
check('an empty page is items [] and nextPageToken null',
  emptyPage !== null && emptyPage.items.length === 0 && emptyPage.nextPageToken === null);
check('parseVoidedPurchasesPage refuses a malformed body',
  parseVoidedPurchasesPage(null) === null
    && parseVoidedPurchasesPage([]) === null
    && parseVoidedPurchasesPage({ voidedPurchases: 'x' }) === null);
check('isoFromMillis converts ms to ISO and refuses unusable values',
  isoFromMillis(1798600000000) === new Date(1798600000000).toISOString()
    && isoFromMillis(0) === null && isoFromMillis(null) === null && isoFromMillis(1.5) === null);

// ═══ 12 · the Edge Functions — play-rtdn, play-voided-sweep, the shared token ═
section('12 · play-rtdn + play-voided-sweep wiring');

check('play-rtdn verifies the Google OIDC token with the env expectation',
  rtdnFn.includes('playRtdnConfig()') && rtdnFn.includes('verifyGoogleIdToken('));
check('play-rtdn answers 503 rtdn_not_configured when the env is missing, 401 rtdn_unauthorized on a bad token',
  /if \(!config\) return operatorFail\('rtdn_not_configured', 503\)/.test(rtdnFn)
    && /operatorFail\('rtdn_unauthorized', 401\)/.test(rtdnFn));
check('play-rtdn records the revocation through the RPC with p_source rtdn',
  rtdnFn.includes("rpc('record_play_revocation'") && rtdnFn.includes("p_source: 'rtdn'"));
check('play-rtdn returns 500 on a DB failure and 200 on a refusal (Pub/Sub retries non-2xx)',
  /operatorFail\('recording_failed', 500\)/.test(rtdnFn)
    && /operatorJson\(\{ recorded: false, refused: refusal \}\)/.test(rtdnFn));
check('play-rtdn answers { test: true } for a test notification and ignores the rest with 200',
  /action\.kind === 'test'\) return operatorJson\(\{ test: true \}\)/.test(rtdnFn)
    && /action\.kind === 'ignore'\) return operatorJson\(\{ ignored: action\.reason \}\)/.test(rtdnFn));
check('play-rtdn answers 200 ignored on a malformed envelope or notification',
  /operatorJson\(\{ ignored: 'bad_envelope' \}\)/.test(rtdnFn)
    && /operatorJson\(\{ ignored: push\.code \}\)/.test(rtdnFn)
    && /operatorJson\(\{ ignored: 'bad_notification' \}\)/.test(rtdnFn)
    && !/operatorFail\('bad_(envelope|notification)', 400\)/.test(rtdnFn)
    && !/operatorFail\(push\.code, 400\)/.test(rtdnFn));
check('play-rtdn writes no table directly and uses no CORS helper',
  !/\.from\(['"](ledger_events|inventory|play_revocations|play_purchases|play_products)['"]\)/.test(rtdnFn)
    && !rtdnFn.includes('preflight(') && !rtdnFn.includes('corsHeaders'));
check('play-rtdn never logs the bearer token or the OIDC payload',
  !/logDetail\([^)]*\btoken\b[^)]*\)/.test(rtdnFn)
    && /logDetail\('play-rtdn:oidc', \{ failure: verdict\.code \}\)/.test(rtdnFn));

check('play-voided-sweep gates on the secret key OR the Vault token + a per-address throttle',
  sweepFn.includes("rpc('play_voided_sweep_token_ok'")
    && sweepFn.includes('acceptsSecretKey(')
    && sweepFn.includes('looksLikeVaultToken(')
    && sweepFn.includes('createOperatorGateThrottle()')
    && sweepFn.includes('platformClientAddress('));
check('play-voided-sweep uses the shared access token and the ms/type=0/paginated list',
  sweepFn.includes('fetchAccessToken()')
    && sweepFn.includes('voidedPurchasesUrl(')
    && sweepFn.includes('parseVoidedPurchasesPage(')
    && sweepFn.includes('sweepWindow('));
check('play-voided-sweep records each item through the RPC with source sweep + event id sweep:<ms>',
  sweepFn.includes("rpc('record_play_revocation'") && sweepFn.includes("p_source: 'sweep'")
    && sweepFn.includes('`sweep:${'));
check('play-voided-sweep pages on nextPageToken with a page cap',
  sweepFn.includes('page.nextPageToken') && sweepFn.includes('MAX_PAGES'));
check('play-voided-sweep writes no table directly and uses no CORS helper',
  !/\.from\(['"](ledger_events|inventory|play_revocations|play_purchases|play_products)['"]\)/.test(sweepFn)
    && !sweepFn.includes('preflight(') && !sweepFn.includes('corsHeaders'));
check('play-voided-sweep never logs the token',
  !/logDetail\([^)]*\btoken\b[^)]*\)/.test(sweepFn));

check('fetchAccessToken lives ONCE — in _shared/playpurchase.ts, not in a function',
  /export async function fetchAccessToken/.test(sharedPlay)
    && !/function fetchAccessToken/.test(edgeFn)
    && !/function fetchAccessToken/.test(sweepFn));

resetPlayAccessTokenCache();
let tokenFetches = 0;
let tokenClock = 1_700_000_000_000;
const fakeCredential = JSON.stringify({
  type: 'service_account',
  client_email: 'play-rail-test@example.iam.gserviceaccount.com',
  private_key: derToPem(pkcs8),
});
const fakeTokenFetch = async (): Promise<Response> => {
  tokenFetches += 1;
  return new Response(JSON.stringify({ access_token: `tok-${tokenFetches}`, expires_in: 3600 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
const firstToken = await fetchAccessToken({
  nowMs: () => tokenClock,
  readCredential: () => fakeCredential,
  fetchImpl: fakeTokenFetch,
});
const secondToken = await fetchAccessToken({
  nowMs: () => tokenClock,
  readCredential: () => fakeCredential,
  fetchImpl: fakeTokenFetch,
});
check('fetchAccessToken caches the token (one token-endpoint call for two lookups)',
  firstToken === 'tok-1' && secondToken === 'tok-1' && tokenFetches === 1, `fetches ${tokenFetches}`);
tokenClock += 3_600_000;
const thirdToken = await fetchAccessToken({
  nowMs: () => tokenClock,
  readCredential: () => fakeCredential,
  fetchImpl: fakeTokenFetch,
});
check('fetchAccessToken refetches once the cached token is inside its 60 s expiry margin',
  thirdToken === 'tok-2' && tokenFetches === 2, `fetches ${tokenFetches}`);

let notConfigured = false;
try {
  await fetchAccessToken({ readCredential: () => { throw new Error('unset'); } });
} catch (error) {
  notConfigured = error instanceof PlayNotConfiguredError;
}
check('fetchAccessToken raises PlayNotConfiguredError when the credential is unset', notConfigured);
let malformedCredential = false;
try {
  await fetchAccessToken({ readCredential: () => 'not json' });
} catch (error) {
  malformedCredential = error instanceof PlayNotConfiguredError;
}
check('fetchAccessToken raises PlayNotConfiguredError on a malformed credential', malformedCredential);

check('refusalCode reads the refusal code out of a Postgres detail JSON',
  refusalCode('{"refusal":"purchase_revoked"}') === 'purchase_revoked'
    && refusalCode('{"refusal":"bad_purchase_token"}') === 'bad_purchase_token'
    && refusalCode('not json') === null && refusalCode(null) === null && refusalCode('{}') === null);
check('playRefusalToHttp maps purchase_revoked → 409',
  playRefusalToHttp('{"refusal":"purchase_revoked"}')?.status === 409
    && playRefusalToHttp('{"refusal":"purchase_revoked"}')?.code === 'purchase_revoked');
check('playRefusalToHttp maps cash_rail_closed → 409',
  playRefusalToHttp('{"refusal":"cash_rail_closed"}')?.status === 409
    && playRefusalToHttp('{"refusal":"cash_rail_closed"}')?.code === 'cash_rail_closed');

// ═══ 13 · positive controls for the new detectors ═══════════════════════════
section('13 · positive controls (SCRUM-309 detectors)');

const fakeLateRevokeCheck = 'create or replace function public.grant_play_purchase(\n'
  + "returns jsonb language plpgsql security definer as $$ begin return jsonb_build_object('idempotent_replay', true); if exists (select 1 from public.play_revocations where purchase_token_digest = v_digest) then raise exception 'x' using errcode = '23514', detail = json_build_object('refusal', 'purchase_revoked')::text; end if; end; $$;";
check('guard: the revoked-before-replay detector FIRES when the check sits after the replay',
  !revokedBeforeReplay(fakeLateRevokeCheck));
const fakeBeginLateRevokeCheck = 'create or replace function public.begin_play_purchase(\n'
  + "returns jsonb language plpgsql security definer as $$ begin if char_length(v_token) between 8 and 4096 then return jsonb_build_object('replay', true, 'receipt', jsonb_build_object('idempotent_replay', true)); end if; if exists (select 1 from public.play_revocations where purchase_token_digest = v_digest) then raise exception 'x' using errcode = '23514', detail = json_build_object('refusal', 'purchase_revoked')::text; end if; end; $$;";
check('guard: the begin_play_purchase revoked-before-replay detector FIRES when the check sits after the replay',
  !revokedBeforeReplay(fakeBeginLateRevokeCheck));
const fakeUnconditionalRefund = "insert into public.ledger_events (user_id) values (v_uid);";
check('guard: the zero-credit guard detector misses an unguarded refund insert',
  !/if v_credits_reversed > 0 then[\s\S]{0,500}insert into public\.ledger_events/.test(fakeUnconditionalRefund));
const fakeBadSchedule = "select cron.schedule('play-voided-sweep', '0 3 * * *', $j$ select 1 $j$);";
check('guard: the cron schedule detector FIRES on the wrong minute',
  !/cron\.schedule\(\s*'play-voided-sweep',\s*'30 3 \* \* \*'/.test(fakeBadSchedule));
const fakeTokenLog = "logDetail('play-rtdn:bad', { token });";
check('guard: the token-log detector FIRES when a function logs the bearer token',
  /logDetail\([^)]*\btoken\b[^)]*\)/.test(fakeTokenLog));
const fakeLocalToken = 'async function fetchAccessToken() { return "x"; }';
check('guard: the duplicated-fetchAccessToken detector FIRES on a local copy',
  /function fetchAccessToken/.test(fakeLocalToken));
const fakeMalformed400 = "return operatorFail('bad_envelope', 400);";
check('guard: the malformed-payload detector FIRES when a malformed envelope answers 400',
  /operatorFail\('bad_(envelope|notification)', 400\)/.test(fakeMalformed400));

// ═══ 14 · the edit-path slot cap in the trigger — 20261230130000 (t_c8c8535b) ═
section('14 · 20261230130000 — the edit-path slot cap under the clan-row FOR SHARE lock');

const editCapMig = read('supabase/migrations/20261230130000_play_slots_edit_cap_lock.sql');
const editCapSql = editCapMig.replace(/--.*$/gm, '');
const editCapTriggerFn =
  /create or replace function public\.enforce_ancestor_cap\(\)[\s\S]*?\n\$\$;/.exec(editCapSql)?.[0] ?? '';

const triggerReadsCapForShare = (body: string): boolean =>
  /select ancestor_cap into cap\s+from public\.clans where id = new\.clan_id\s+for share;/.test(body);

const triggerRefusesEditAboveCap = (body: string): boolean =>
  body.includes("if tg_op = 'UPDATE' then")
    && body.includes('if new.slot is distinct from old.slot and new.slot >= cap then')
    && body.includes("'altar slot % is at or above the clan altar cap (%)'")
    && body.includes("using errcode = 'P0001'");

check('the edit-cap migration re-declares enforce_ancestor_cap IN FULL',
  editCapTriggerFn.length > 0
    && editCapTriggerFn.includes('create or replace function public.enforce_ancestor_cap()')
    && editCapTriggerFn.includes('return new;'));
check('⚠️ the trigger refuses a CHANGED slot at or above the clan cap (the race-closing rule)',
  triggerRefusesEditAboveCap(editCapTriggerFn));
check('⚠️ the trigger reads clans.ancestor_cap FOR SHARE (serialises with record_play_revocation)',
  triggerReadsCapForShare(editCapTriggerFn));
check('the trigger keeps the live_count >= cap count check and its check_violation errcode',
  editCapTriggerFn.includes('if live_count >= cap then')
    && editCapTriggerFn.includes("using errcode = 'check_violation'"));
check('the trigger keeps the archiving early return and the missing-clan refusal',
  editCapTriggerFn.includes('if new.archived_at is not null then')
    && editCapTriggerFn.includes("raise exception 'clan % does not exist', new.clan_id;"));
check('⚠️ the edit-cap migration does NOT re-declare save_ancestor (no clans-before-ancestors lock order)',
  !/create or replace function public\.save_ancestor/i.test(editCapSql));
check('guard: the edit-slot detector misses a guard that only covers the insert path',
  !triggerRefusesEditAboveCap(
    "if p_ancestor_id is null and (v_slot is null or v_slot >= v_cap) then\n"
      + "  raise exception 'no altar slot is free in this clan' using errcode = 'P0001';\n"
      + 'end if;'));
check('guard: the edit-slot detector misses the lowercase tg_op spelling that never fires',
  !triggerRefusesEditAboveCap(
    editCapTriggerFn.replace("tg_op = 'UPDATE'", "tg_op = 'update'")));
check('guard: the FOR SHARE detector misses a cap read without a row lock',
  !triggerReadsCapForShare('select ancestor_cap into cap from public.clans where id = new.clan_id;'));

// ── verdict ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(64)}`);
if (failed === 0) {
  console.log(`✓ all ${passed} Play cash-rail checks passed`);
  process.exit(0);
}
console.log(`✗ ${failed} of ${passed + failed} Play cash-rail checks FAILED:`);
for (const failure of failures) console.log(`    · ${failure}`);
process.exit(1);
