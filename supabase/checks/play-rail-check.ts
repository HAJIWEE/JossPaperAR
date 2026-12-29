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
 *       the composed_of empty-array guard (purchase_item parity)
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
  PLAY_API_BASE,
  PLAY_API_SCOPE,
  PLAY_PACKAGE_NAME,
  PLAY_TOKEN_URL,
  PRODUCT_ID_PATTERN,
  PURCHASE_STATE,
  acknowledgeProductPurchase,
  acknowledgeProductPurchaseUrl,
  consumeProductPurchase,
  consumeProductPurchaseUrl,
  nextSettlementAction,
  parsePlayPurchase,
  parseServiceAccountCredential,
  parseVerifyRequestBody,
  playApiStatusToHttp,
  playRefusalToHttp,
  productPurchaseUrl,
  signServiceAccountJwt,
  verdictForPurchase,
  type PlayPurchase,
} from '../functions/_shared/playpurchase.ts';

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
check('it reads the service-account credential through env.ts',
  edgeFn.includes('playServiceAccountJson()')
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
const consumeGrantFn =
  /create or replace function public\.grant_play_purchase\([\s\S]*?\n\$\$;/.exec(consumeMigration)?.[0] ?? '';
check('consume migration: grant_play_purchase carries the empty-composed_of guard',
  /coalesce\(nullif\(c\.composed_of, '\{\}'::text\[\]\), array\[c\.code\]\)/.test(consumeGrantFn)
    && !/coalesce\(c\.composed_of, array\[c\.code\]\)/.test(consumeGrantFn),
  'the re-created grant_play_purchase dropped the 20261229150000 composed_of guard');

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
const fakeConsumeBeforeGrant =
  "const r = await consumeProductPurchase(token, id, tok); const g = await admin.rpc('grant_play_purchase', args);";
check('guard: the settle-after-grant detector FIRES when the consume call precedes the grant RPC',
  !(fakeConsumeBeforeGrant.indexOf("rpc('grant_play_purchase'") < fakeConsumeBeforeGrant.indexOf('await consumeProductPurchase(')));
const fakeHardCodedConsumable = 'const consumable = true;';
check('guard: the server-classification detector does NOT accept a hard-coded flag',
  !fakeHardCodedConsumable.includes('const consumable = gate.consumable === true'));

// ── verdict ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(64)}`);
if (failed === 0) {
  console.log(`✓ all ${passed} Play cash-rail checks passed`);
  process.exit(0);
}
console.log(`✗ ${failed} of ${passed + failed} Play cash-rail checks FAILED:`);
for (const failure of failures) console.log(`    · ${failure}`);
process.exit(1);
