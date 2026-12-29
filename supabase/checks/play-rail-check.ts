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
 *       RS256 service-account JWT signing
 *   3 · the Edge Function wiring — catalogue/rate gate, grant RPC, ack AFTER
 *       the grant, no direct table writes, stable codes only, a thrown
 *       provider call logs a stable failure label (never the raw error)
 *   4 · the migration — SECURITY DEFINER, service_role-only RPCs, RLS on both
 *       tables, UNIQUE purchase_token_digest, the ledger row is a credit topup
 *   4b· the follow-up migration — the project-wide daily Play API budget and
 *       the composed_of empty-array guard (purchase_item parity)
 *   4c· the slots product (SCRUM-47) — kind `slots`, the cap-raise grant branch,
 *       the 100 ceiling, the buyer rule and the widened altar slot range
 *   5 · config.toml declares verify-play-purchase with verify_jwt = true
 *   6 · positive controls — the detectors fire on a known-bad input
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { OFFERINGS, DECORATIONS } from '../../src/domain/catalogue.ts';
import {
  ACK_STATE,
  PLAY_API_BASE,
  PLAY_API_SCOPE,
  PLAY_PACKAGE_NAME,
  PLAY_TOKEN_URL,
  PRODUCT_ID_PATTERN,
  PURCHASE_STATE,
  acknowledgeProductPurchaseUrl,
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
  orderId: 'GPA.1234-5678-9012-34567',
  purchaseTimeMillis: 1798000000000,
  obfuscatedAccountId: ACTOR,
  obfuscatedProfileId: null,
};

const okVerdict = verdictForPurchase(basePurchase, ACTOR, 'credits_1000');
check('purchased + bound to the caller → allowed',
  okVerdict.ok && okVerdict.orderId === 'GPA.1234-5678-9012-34567'
    && okVerdict.purchaseTimeIso === new Date(1798000000000).toISOString()
    && okVerdict.acknowledged === false,
  JSON.stringify(okVerdict));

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

check('it calls begin_play_purchase, grant_play_purchase and ack_play_purchase',
  edgeFn.includes("rpc('begin_play_purchase'")
    && edgeFn.includes("rpc('grant_play_purchase'")
    && edgeFn.includes("rpc('ack_play_purchase'"));
check('it calls begin_play_purchase BEFORE the Developer API lookup',
  edgeFn.indexOf("rpc('begin_play_purchase'") < edgeFn.indexOf('await fetchAccessToken()')
    && edgeFn.indexOf("rpc('begin_play_purchase'") < edgeFn.indexOf('await fetchProductPurchase('),
  'the catalogue/rate gate must run before any provider call');
check('it grants BEFORE it acknowledges (ack only after the grant RPC)',
  edgeFn.indexOf("rpc('grant_play_purchase'") < edgeFn.indexOf('await acknowledgePurchase(accessToken'),
  'acknowledgePurchase(accessToken...) appears before the grant RPC');
check('it acknowledges only after the grant succeeded (the error branch returns first)',
  edgeFn.indexOf('if (grantError)') < edgeFn.indexOf('await acknowledgePurchase(accessToken'));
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
check('acknowledged:false is returned with the grant receipt on an ack failure',
  /acknowledged = true/.test(edgeFn) && /return json\(\{ \.\.\.base, acknowledged \}\)/.test(edgeFn));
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

// ── verdict ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(64)}`);
if (failed === 0) {
  console.log(`✓ all ${passed} Play cash-rail checks passed`);
  process.exit(0);
}
console.log(`✗ ${failed} of ${passed + failed} Play cash-rail checks FAILED:`);
for (const failure of failures) console.log(`    · ${failure}`);
process.exit(1);
