/**
 * RITUAL WIRE CHECKS — `node src/lib/checks/ritual-wire.ts`  (SCRUM-53)
 *
 * Zero dependencies, no framework, Node 22 strips the types — so this one runs on
 * a bare checkout AND in CI's dependency-free job. That is why it is separate from
 * `check:lib` (which imports `i18n-js` and therefore needs `npm ci`): the two
 * defects it guards both shipped to `main` precisely because nothing could fail.
 *
 * WHAT IT GUARDS — two real defects, found 2026-10-06 while continuing the slice:
 *
 *   ① **The capture id was dropped between screens.** `burn.tsx` read no route
 *      params at all, so `confirm` pushed to `/reward` without `captureId`;
 *      `reward.tsx` refused with a generic `bad_params`, and the **last screen of
 *      the slice could never show a receipt**. Nothing in the type system
 *      objected, because expo-router params are an untyped string bag.
 *
 *   ② **A non-2xx answer was reported as a FAILED GENERATION.**
 *      `requestCartoonize` returned `{ kind: 'ok', jobId: 'x',
 *      events: [{ type: 'GENERATION_FAILED' }] }` for every `!res.ok` — a fake
 *      job id, and rule ②'s event, contradicting its own comment that the capture
 *      was NOT spent. A 500 or an exhausted daily quota would have told the player
 *      to photograph a *new* offering. `isTransportCode` existed for this and was
 *      never called.
 *
 *   ③ **The preparing screen could spin FOREVER** (found 2026-10-17). It handled
 *      STYLED / BUDGET_PARKED / GENERATION_FAILED and nothing else, so a
 *      `CART_DRAFT` answer — a job that already exists and is still running —
 *      left `phase` at `{ kind: 'working' }` with no poll, no timeout and no
 *      error. `probeVerdict` replaced that branch; §6 pins its contract, which is
 *      that every outcome RESOLVES and that `'again'` is only ever returned while
 *      a bound remains.
 *
 * ⚠️ FAULT-TEST IT: delete the `captureId` from a `toRewardParams` call, or make
 * `outcomeFromHttpFailure` return GENERATION_FAILED, or make `probeVerdict`'s
 * CART_DRAFT arm return `'again'` unconditionally — and confirm it goes RED.
 */

import { readBurnParams, readCropParams, readItemBurnParams, readRewardParams, toBurnParams, toCropParams, toItemBurnParams, toPreparingParams, toRewardParams } from '../route-params.ts';
import { captureStoragePath } from '../storage-path.ts';
import { DEMO_VALUE } from '../tutorial.ts';
import {
  CONSENT_REQUIRED_CODE,
  eventsFromResponse,
  httpFailureReason,
  isConsentRequired,
  isTransportCode,
  MAX_PROBES,
  outcomeFromHttpFailure,
  probeVerdict,
  styledPathOf,
  uploadAlreadyPresent,
  uploadFailureVerdict,
  type Outcome,
} from '../ritual-map.ts';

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

// ── 1 · The route contract — the id is not optional (defect ①) ───────────────
section('1 · The ritual route contract — captureId survives every hop');

const pushed = toRewardParams('cap-1', 12.5, 2);
check('toRewardParams carries the capture id', pushed.captureId === 'cap-1');
check('toRewardParams stringifies the offset', pushed.offsetPx === '12.5');
check('toRewardParams stringifies the throw number', pushed.throwNumber === '2');

const readBack = readRewardParams(pushed);
check('a pushed reward route reads back ok', readBack.ok);
check('…and the id round-trips unchanged', readBack.ok && readBack.captureId === 'cap-1');
check('…and the offset comes back as a number', readBack.ok && readBack.accuracyPx === 12.5);
check('…and the throw number comes back as a number', readBack.ok && readBack.throwNumber === 2);

/**
 * THE REGRESSION ITSELF. This is the exact shape `burn.tsx` used to send:
 * an offset and a throw number, and no capture id. Before the fix it produced a
 * screen that refused with `bad_params`; it must now be refused BY NAME, so the
 * failure is legible instead of generic.
 */
const theBug = readRewardParams({ offsetPx: '12.5', throwNumber: '1' });
check('⚠️ a reward route with NO capture id is refused', theBug.ok === false);
check('…and the refusal is named `missing_capture_id`', theBug.ok === false && theBug.reason === 'missing_capture_id');
check('…and it is NEVER silently coerced to a usable id', !(theBug.ok && theBug.captureId === 'undefined'));

check('a blank capture id is refused', readRewardParams({ captureId: '   ', offsetPx: '1' }).ok === false);
check(
  'a negative offset is refused (aim.ts refuses one too, so the client must not send it)',
  readRewardParams({ captureId: 'c', offsetPx: '-4' }).ok === false,
);
check('a non-numeric offset is refused', readRewardParams({ captureId: 'c', offsetPx: 'abc' }).ok === false);
check(
  'an ABSENT offset is refused rather than treated as 0 (0 px is a bullseye — too kind a default)',
  readRewardParams({ captureId: 'c' }).ok === false,
);
check(
  'an empty-string offset is refused (Number("") is 0)',
  readRewardParams({ captureId: 'c', offsetPx: '' }).ok === false,
);
check(
  'an absent throw number defaults to 1, the only safe direction',
  (() => {
    const r = readRewardParams({ captureId: 'c', offsetPx: '40' });
    return r.ok && r.throwNumber === 1;
  })(),
);
check('a throw number of 0 is refused', readRewardParams({ captureId: 'c', offsetPx: '1', throwNumber: '0' }).ok === false);
check(
  'expo-router array params take the first value',
  (() => {
    const r = readRewardParams({ captureId: ['cap-9', 'cap-other'], offsetPx: ['3'] });
    return r.ok && r.captureId === 'cap-9';
  })(),
);

// The burn hop has the same rule: preparing → burn must carry both.
check('the burn hop carries the id and the uri', toBurnParams('cap-1', 'file://a.jpg', null).uri === 'file://a.jpg');
check('a burn route without a uri is refused', readBurnParams({ captureId: 'cap-1' }).ok === false);
check('a burn route without a capture id is refused', readBurnParams({ uri: 'file://a.jpg' }).ok === false);
check('a complete burn route reads back ok', readBurnParams({ captureId: 'cap-1', uri: 'file://a.jpg' }).ok === true);

// ⚠️ THE SPRITE KEY IS PART OF THE CONTRACT (fixed 2026-10-18). The orchestrator
// uploads the cartoonized sprite into the PRIVATE `styled` bucket before
// `/preparing` finishes, but the key was never carried to `/burn` — so the burn
// screen had no sprite to show and drew the live camera instead of the offering.
// The key cannot be rebuilt downstream: the generator picks the extension.
check(
  'the burn hop carries the sprite key',
  toBurnParams('cap-1', 'file://a.jpg', 'u1/cap-1.webp').spritePath === 'u1/cap-1.webp',
);
check(
  'readBurnParams reads the sprite key back',
  (() => {
    const r = readBurnParams({ captureId: 'cap-1', uri: 'file://a.jpg', spritePath: 'u1/cap-1.webp' });
    return r.ok && r.spritePath === 'u1/cap-1.webp';
  })(),
);
check(
  '⚠️ a route with NO sprite is still a valid burn — the throw must not depend on art',
  (() => {
    const r = readBurnParams({ captureId: 'cap-1', uri: 'file://a.jpg' });
    return r.ok && r.spritePath === null;
  })(),
);
check(
  '⚠️ a BLANK sprite param collapses to null, not to an empty key to sign',
  (() => {
    const r = readBurnParams({ captureId: 'cap-1', uri: 'file://a.jpg', spritePath: '   ' });
    return r.ok && r.spritePath === null;
  })(),
);
check(
  '⚠️ a REAL turn with no sprite grows no spritePath param at all',
  toBurnParams('cap-1', 'file://a.jpg', null).spritePath === undefined,
);

// ── 2 · A refusal is never a failed generation (defect ②) ────────────────────
section('2 · HTTP failures — a refusal must not masquerade as rule ②');

check('the server’s own code is surfaced', httpFailureReason(500, { code: 'internal' }) === 'internal');
check('a bare status still names its reason', httpFailureReason(404, {}) === 'http_404');
check('a null body does not throw', httpFailureReason(502, null) === 'http_502');
check('a blank code falls through to the status', httpFailureReason(400, { code: '   ' }) === 'http_400');

const serverError = outcomeFromHttpFailure(500, {});
const quota = outcomeFromHttpFailure(400, { code: 'quota_complete' });
const notFound = outcomeFromHttpFailure(404, { code: 'capture_not_found' });

check('a 5xx is TRANSIENT', serverError.kind === 'transient');
check('an exhausted quota is TRANSIENT, not a spent capture', quota.kind === 'transient');
check('a not-found capture is TRANSIENT too (no job was created, so nothing was spent)', notFound.kind === 'transient');
check('the quota reason carries the server code', quota.kind === 'transient' && quota.reason === 'quota_complete');
check(
  '⚠️ a non-2xx NEVER carries events — it cannot emit rule ② by accident',
  !('events' in serverError) && !('events' in quota) && !('events' in notFound),
);
check(
  '⚠️ and it never invents a job id (the old branch returned the literal "x")',
  !('jobId' in serverError),
);

// ── 2b · consent_required is a REFUSAL, never a transport retry (t_900845eb) ──
// The server's C0001 → `{403, code:'consent_required'}` must be recognised as a
// refusal the client routes to re-consent — NOT classified as a transient retry
// that can never succeed. These pin the predicate AND the transport distinction.
const consentRefusal = outcomeFromHttpFailure(403, { code: CONSENT_REQUIRED_CODE });
check(
  '⚠️ the server’s consent code surfaces verbatim as the reason',
  consentRefusal.kind === 'transient' && consentRefusal.reason === CONSENT_REQUIRED_CODE,
);
check('⚠️ isConsentRequired recognises exactly the server code', isConsentRequired(CONSENT_REQUIRED_CODE));
check('⚠️ isConsentRequired rejects a transport code (not a consent refusal)', !isConsentRequired('network_error'));
check('⚠️ isConsentRequired rejects a quota refusal', !isConsentRequired('quota_complete'));
check(
  '⚠️ consent_required is NOT a transport code — it is a refusal, so it must never be retried as transient',
  !isTransportCode(CONSENT_REQUIRED_CODE),
);

// The counter-assertion: the fix must NOT have blunted rule ②. A generation that
// actually RAN and failed still arrives on the 2xx path and still spends the capture.
check(
  'a 2xx `failed` STILL emits GENERATION_FAILED (rule ② intact)',
  eventsFromResponse({ job_id: 'j1', status: 'failed' })[0]?.type === 'GENERATION_FAILED',
);
check(
  'a 2xx `rejected` STILL emits GENERATION_FAILED (moderation refusal)',
  eventsFromResponse({ job_id: 'j2', status: 'rejected' })[0]?.type === 'GENERATION_FAILED',
);
check(
  'a 2xx shrine_busy STILL parks rather than failing (rule ③ intact)',
  eventsFromResponse({ job_id: 'j3', status: 'queued', queued: true, code: 'shrine_busy' })[0]?.type === 'BUDGET_PARKED',
);
check(
  'a 2xx styled STILL yields a sprite',
  eventsFromResponse({ job_id: 'j4', status: 'styled', styled_path: 'styled/j4' })[0]?.type === 'STYLED',
);

// ⚠️ THE SPRITE KEY SURVIVES THE MAPPING (fixed 2026-10-18). `eventsFromResponse`
// resolves the key (the server's `styled_path`, falling back to `styled/{job_id}`);
// `/preparing` must hand THAT key on rather than rebuild it, because the
// generator — not the client — decides the extension. `styledPathOf` is the single
// extraction point, and its negative cases matter as much as its positive one: a
// park or a transport error must NEVER produce a key, or `/burn` would try to sign
// an object that was never uploaded.
check(
  'styledPathOf extracts the key the mapper resolved',
  styledPathOf({
    kind: 'ok',
    jobId: 'j4',
    events: eventsFromResponse({ job_id: 'j4', status: 'styled', styled_path: 'u1/c.webp' }),
  }) === 'u1/c.webp',
);
check(
  '⚠️ a PARKED outcome has no sprite key',
  styledPathOf({
    kind: 'ok',
    jobId: 'j5',
    events: eventsFromResponse({ job_id: 'j5', status: 'queued', queued: true, code: 'shrine_busy' }),
  }) === null,
);
check(
  '⚠️ a transport failure has no sprite key',
  styledPathOf({ kind: 'transient', reason: 'network_error' }) === null,
);

// `isTransportCode` existed unused; it now has a named consumer, and the
// distinction it draws is the one the queue uses to decide retry vs drop.
check('a transport code is classified as transport', isTransportCode('network_error'));
check('…and a server refusal is NOT', !isTransportCode('quota_complete'));

// ── 3 · FAULT-TEST THE HARNESS ITSELF ────────────────────────────────────────
section('3 · Guard — the harness is alive');

check(
  'guard: a 500 is NOT a success (a dead harness would wrongly pass §2)',
  (outcomeFromHttpFailure(500, {}).kind === 'ok') === false,
);
check(
  'guard: a reward route with no capture id is NOT acceptable',
  (readRewardParams({ offsetPx: '1' }).ok === true) === false,
);

// ── 4 · The storage key is BUCKET-RELATIVE (defect found on glass 2026-10-07) ─
// The upload key carried the bucket name (`captures/{uid}/…`), so the bucket's
// own RLS policy — which scopes on `foldername(name)[1] = auth.uid()` — read the
// owner as `"captures"` and refused EVERY upload ("new row violates row-level
// security policy"). This pins the convention that made the slice run.
section('4 · Storage keys — the bucket name is never in the key');

const capKey = captureStoragePath('u1', 'c1');
check('a capture key is {uid}/{id}.jpg', capKey === 'u1/c1.jpg');
check('⚠️ the key does NOT repeat the bucket name', !capKey.startsWith('captures/'));
check(
  '⚠️ foldername(key)[1] is the owner — what the RLS policy scopes on',
  capKey.split('/')[0] === 'u1',
);

// ── 5 · The TUTORIAL flag survives every hop (SCRUM-85) ────────────────────
// ⚠️ This is the same failure class as section 1, with a dearer consequence. If
// the demo flag is dropped at ANY hop, a brand-new user's tutorial becomes a real
// ritual: the photo is uploaded, a Path C generation is requested, and ≈US$0.09
// is spent before any quota or clan exists to bound it. So the flag is asserted
// on BOTH builders, BOTH readers, and through a full four-hop chain.
section('5 · The tutorial flag survives every hop (SCRUM-85)');

const demoTurn = toBurnParams('c1', 'file://x.jpg', null, true);
const demoTurnRead = readBurnParams(demoTurn);
check('toBurnParams carries the demo flag', demoTurn.demo === DEMO_VALUE);
check('readBurnParams reads it back', demoTurnRead.ok && demoTurnRead.demo === true);

// ⚠️ THE PHOTO HOP DEPENDS ON `uri` (2026-10-18). A demo hop never got a styled
// sprite — it must not spend — so `/burn` drew the PHOTO the player took, which
// reached the screen only as the `uri` param; drop it and the offering was empty.
// ⚠️ **SCRUM-216 (2026-11-07): THE DEMO NO LONGER TRAVELS THIS HOP.** It burns a catalogue ITEM (see
// `toItemBurnParams` below), so it never has a photo. This assertion now pins the BUILDER's shape
// (uri + spritePath semantics on the demo form of the photo hop), not a live demo journey.
check(
  '⚠️ the TUTORIAL hop keeps the photo /burn draws as its offering',
  demoTurnRead.ok && demoTurnRead.uri === 'file://x.jpg' && demoTurnRead.spritePath === null,
);

// ⚠️ A REAL ritual's URL must not grow a param it never had.
const realTurn = toBurnParams('c1', 'file://x.jpg', null);
const realTurnRead = readBurnParams(realTurn);
check('⚠️ a REAL turn carries NO demo param at all', realTurn.demo === undefined);
check('⚠️ …and reading it back is false, not undefined-ish',
  realTurnRead.ok && realTurnRead.demo === false);

const demoReward = toRewardParams('c1', 20, 1, true);
check('toRewardParams carries the demo flag', demoReward.demo === DEMO_VALUE);
const demoRead = readRewardParams(demoReward);
check('readRewardParams reads it back', demoRead.ok && demoRead.demo === true);
const realRead = readRewardParams(toRewardParams('c1', 20, 1));
check('⚠️ a REAL reward hop reads demo:false', realRead.ok && realRead.demo === false);

// the chain: the params one hop builds feed straight into the next reader
const hopped = readRewardParams(toRewardParams('c9', 20, 2, true));
check('⚠️ the flag survives the WHOLE chain burn → reward',
  hopped.ok && hopped.demo === true && hopped.captureId === 'c9' && hopped.throwNumber === 2);

// ⚠️ THE NEW HOP (SCRUM-131). `capture → CROP → preparing` inserted a screen into the
// middle of the chain, which is exactly where a forgotten spread would turn a tutorial
// into a paying ritual — the flag has to survive ONE MORE hop, and the same hop has to
// carry the photo onward or the crop step has nothing to show. Asserted on both.
const demoFrame = toCropParams('c1', 'file://a.jpg', 3000, 4000, true);
const demoFrameRead = readCropParams(demoFrame);
check('toCropParams carries the demo flag', demoFrame.demo === DEMO_VALUE);
check('readCropParams reads the flag AND the photo back',
  demoFrameRead.ok && demoFrameRead.demo === true && demoFrameRead.uri === 'file://a.jpg');
check('…and the shutter\'s own size rides along as the fallback',
  demoFrameRead.ok && demoFrameRead.declaredSize?.width === 3000
    && demoFrameRead.declaredSize?.height === 4000);

/*
 * ⚠️ **SCRUM-216 · THE DEMO'S OWN HOP.** The first-run demo **no longer photographs**: it is an ITEM burn
 * offering a catalogue standard offering, so `capture → preparing → burn` travels `toItemBurnParams`
 * instead of `toBurnParams`. ⚠️ The demo flag must ride it exactly as it rides the photo hops — a flag
 * dropped here turns the demo into a REAL, paying `submit_burn`, the same class of failure as a dropped
 * `demo` on the camera path.
 */
const demoItem = toItemBurnParams('joss_paper_stack', true);
const demoItemRead = readItemBurnParams(demoItem);
check('⚠️ toItemBurnParams carries the demo flag (SCRUM-216)', demoItem.demo === DEMO_VALUE);
check('⚠️ …and the item code rides with it, read back by name',
  demoItemRead.ok && demoItemRead.itemCode === 'joss_paper_stack' && demoItemRead.demo === true);
check('⚠️ …and a REAL item hop carries NO demo param at all', toItemBurnParams('house').demo === undefined);

const realFrame = toCropParams('c1', 'file://a.jpg', 3000, 4000);
check('⚠️ a REAL frame hop carries NO demo param at all', realFrame.demo === undefined);
check('⚠️ …and reads back as a real ritual',
  readCropParams(realFrame).ok && readCropParams(realFrame).demo === false);

// ⚠️ The hop that actually spends money must be reachable from BOTH exits of the crop
// step, and the id must be the SAME one the shutter minted — the crop step is a detour,
// not a new capture (rule ①: the id is minted before the photo and never re-derived).
const demoOnward = toPreparingParams('c1', 'file://a.jpg', true);
const demoOnwardRead = readCropParams({ ...demoOnward, width: '10', height: '10' });
check('⚠️ the crop step hands the SAME id onward',
  demoOnwardRead.ok && demoOnwardRead.captureId === 'c1' && demoOnwardRead.demo === true);
check('⚠️ a frame hop with no photo is REFUSED BY NAME',
  readCropParams({ captureId: 'c1' }).ok === false);

// ⚠️ AND THE DROP IS DETECTABLE: strip the key (what a forgotten spread does) and
// the hop degrades to a REAL ritual — which is exactly why this section exists.
const { demo: _omitted, ...droppedTurn } = toBurnParams('c1', 'file://x.jpg', null, true);
const droppedRead = readBurnParams(droppedTurn);
check('⚠️ a DROPPED flag reads as a real turn — the failure this pins',
  droppedRead.ok && droppedRead.demo === false);

// ── 6 · PREPARING can never spin forever (defect ③, fixed 2026-10-17) ──────
// ⚠️ THE DEFECT THIS PINS. `preparing.tsx` handled STYLED / BUDGET_PARKED /
// GENERATION_FAILED and NOTHING ELSE, so a `CART_DRAFT` answer — a job that
// already exists and is still running (`already_requested`) — left `phase` at
// `{ kind: 'working' }`: no poll, no timeout, no error, no way out but killing
// the app. `probeVerdict` is the pure decision that replaced it. Its contract is
// the fix, and it is two claims: EVERY outcome resolves, and `'again'` is only
// ever returned while a bound remains.
//
// ⚠️ FAULT-TEST IT: make probeVerdict's CART_DRAFT arm return 'again'
// unconditionally and this section goes RED.
section('6 · Preparing always resolves — no outcome can leave the UI spinning');

const draftOutcome: Outcome = { kind: 'ok', jobId: 'j1', events: [{ type: 'CART_DRAFT' }] };
check('an in-flight job polls again while the bound remains', probeVerdict(draftOutcome, 1) === 'again');
check(
  '⚠️ …but at the bound it STOPS and becomes retriable — the anti-hang itself',
  probeVerdict(draftOutcome, MAX_PROBES) === 'retriable',
);
check(
  '…and past the bound too, so an off-by-one cannot re-open the hang',
  probeVerdict(draftOutcome, MAX_PROBES + 1) === 'retriable',
);

/**
 * Table-driven: the verdict AT THE BOUND is asserted per event type the mapper
 * can emit. Written this way so a NEW event type — one nobody thought about — is
 * caught by this section rather than hung on by the screen, which is exactly how
 * defect ③ survived review.
 */
const atBound: ReadonlyArray<[string, Outcome, string]> = [
  ['BUDGET_PARKED', { kind: 'ok', jobId: 'j', events: [{ type: 'BUDGET_PARKED' }] }, 'parked'],
  ['GENERATION_FAILED', { kind: 'ok', jobId: 'j', events: [{ type: 'GENERATION_FAILED' }] }, 'spent'],
  ['STYLED', { kind: 'ok', jobId: 'j', events: [{ type: 'STYLED', spritePath: 'styled/x' }] }, 'done'],
  ['CART_DRAFT', draftOutcome, 'retriable'],
];
for (const [eventName, outcome, expected] of atBound) {
  check(`at the bound, ${eventName} resolves to '${expected}'`, probeVerdict(outcome, MAX_PROBES) === expected);
}

// The two shapes nobody plans for. Both must RESOLVE, because "the response we
// did not anticipate" is precisely how the original hang got through.
check(
  'a transport failure is retriable at once, never a spin',
  probeVerdict({ kind: 'transient', reason: 'network_error' }, 1) === 'retriable',
);
const emptyEvents: Outcome = { kind: 'ok', jobId: 'j', events: [] };
check('an empty event list resolves rather than spinning', probeVerdict(emptyEvents, 1) === 'retriable');
const unknownEvent = {
  kind: 'ok',
  jobId: 'j',
  events: [{ type: 'SOMETHING_THIS_BUILD_NEVER_HEARD_OF' }],
} as unknown as Outcome;
check(
  'an UNKNOWN event type resolves rather than spinning',
  probeVerdict(unknownEvent, 1) === 'retriable',
);

// ⚠️ The inverse, so the section cannot pass vacuously: the bound must be doing
// real work. A bound of zero must NOT permit a poll — if this ever reads 'again',
// the bound has stopped bounding and §6's other assertions mean nothing.
check(
  '⚠️ a bound of zero refuses the first poll — so the bound is load-bearing, not decoration',
  probeVerdict(draftOutcome, 0, 0) === 'retriable',
);

// ── 7 · AN UPLOAD FAILURE IS CLASSIFIED, NOT LUMPED (SCRUM-124 AC 3) ───────
// ⚠️ THE DEFECT THIS PINS. `/preparing` used to mark EVERY upload failure `spent`
// and show "This offering cannot be prepared · Offer a new photo" for both — so a
// momentary network blip during the upload threw away a perfectly good offering
// and told the player to photograph the object again. `uploadFailureVerdict` is
// the pure decision that separates "these bytes can never be accepted" from "the
// network blinked", and it must default to the RECOVERABLE answer.
//
// ⚠️ FAULT-TEST IT: make the function return 'unusable' unconditionally and the
// retry rows below go RED; return 'retry' unconditionally and the top rows go RED.
section('7 · An upload failure is classified — too-large is not a dropped connection');

// The failure we have actually SEEN (SCRUM-124, on glass): a 413 whose message is
// the service's wording and whose code was absent. Both halves are asserted, so
// keying on only one of them cannot quietly pass.
check('a 413 is UNUSABLE (the same bytes can never be accepted)', uploadFailureVerdict({ status: 413 }) === 'unusable');
check(
  '⚠️ MEASURED shape: too-large is HTTP **400** with statusCode "413" — not an HTTP 413',
  uploadFailureVerdict({ status: 400, statusCode: '413' }) === 'unusable',
);
check(
  "⚠️ the message the PM actually hit classifies without a code",
  uploadFailureVerdict({ message: 'The object exceeded the maximum allowed size' }) === 'unusable',
);
check("a 'Payload too large' message is UNUSABLE", uploadFailureVerdict({ message: 'Payload too large' }) === 'unusable');
check("the EntityTooLarge code is UNUSABLE", uploadFailureVerdict({ code: 'EntityTooLarge' }) === 'unusable');
check("the statusCode form is UNUSABLE too", uploadFailureVerdict({ statusCode: 'EntityTooLarge' }) === 'unusable');
check("our own shrink-loop code is UNUSABLE", uploadFailureVerdict({ code: 'capture_unusable' }) === 'unusable');
check(
  'a MIME refusal is UNUSABLE — a retry would send the same rejected type',
  uploadFailureVerdict({ status: 400, message: 'mime type text/plain is not supported' }) === 'unusable',
);

// ⚠️ THE ROWS THAT MATTER MOST — and they are the ones the old code got wrong.
check('a dropped connection is RETRY', uploadFailureVerdict({ message: 'Network request failed' }) === 'retry');
check('a 5xx is RETRY (the photo is fine)', uploadFailureVerdict({ status: 503, message: 'Service Unavailable' }) === 'retry');
check('an expired session is RETRY (the retry re-adopts it)', uploadFailureVerdict({ status: 401, message: 'JWT expired' }) === 'retry');
check(
  '⚠️ an EMPTY signal is RETRY — an unclassifiable failure must never destroy an offering',
  uploadFailureVerdict({}) === 'retry',
);
check(
  'a non-numeric status does not throw',
  uploadFailureVerdict({ status: undefined, message: undefined }) === 'retry',
);

// The inverse control, so §7 cannot pass vacuously: the two verdicts must be
// distinguishable at all. If both rows below ever agree, the classifier is a
// constant and every assertion above means nothing.
check(
  '⚠️ the classifier is not a constant — a 413 and a 503 disagree',
  uploadFailureVerdict({ status: 413 }) !== uploadFailureVerdict({ status: 503 }),
);

// ⚠️ The SCREEN's side of this is enforced by the TYPE SYSTEM, not by a source
// assertion here: `uploadCapture` returns a discriminated union whose only
// `'ok'` variant carries the path, and `preparing.tsx` branches on it with a
// `default: never` guard — so adding a third outcome, or dropping one of the two
// branches, fails `tsc` rather than silently re-lumping the causes. This file
// deliberately stays dependency-free (no `node:fs`), which is what lets it run on
// a bare checkout.

// ── 8 · THE UPLOAD IS IDEMPOTENT — the retry can actually retry ─────────────
// ⚠️ FOUND ON GLASS (2026-10-17), and it is why the retry in §6 could never
// succeed: the upload sent `upsert: true`, an upsert needs UPDATE permission on
// `storage.objects`, and the `captures` bucket has only INSERT + SELECT policies.
// On the SECOND attempt the upload answered
// `403 AccessDenied / new row violates row-level security policy` and died.
//
// ⚠️ The rows below are the REAL response bodies, measured one call each against
// the local stack — not invented shapes. That is what makes them worth asserting:
//   object ABSENT, upsert omitted → 200 {"Key":"captures/…","Id":"…"}
//   object EXISTS, upsert omitted → 400 {"statusCode":"409","code":"KeyAlreadyExists"}
//   object EXISTS, x-upsert: true → 400 {"statusCode":"403","code":"AccessDenied",
//                                        "message":"new row violates row-level security policy"}
//
// ⚠️ FAULT-TEST IT: make `uploadAlreadyPresent` return false and the first four
// rows go RED; make it return true and the last three go RED.
section('8 · The upload is idempotent — an existing object is SUCCESS, not a failure');

check(
  'the measured duplicate (statusCode 409 / KeyAlreadyExists) is ALREADY PRESENT',
  uploadAlreadyPresent({ status: 400, statusCode: '409', code: 'KeyAlreadyExists', message: 'The resource already exists' }) === true,
);
check("KeyAlreadyExists alone is enough", uploadAlreadyPresent({ code: 'KeyAlreadyExists' }) === true);
check("statusCode '409' alone is enough", uploadAlreadyPresent({ statusCode: '409' }) === true);
check(
  '…and the message alone is enough, so a shape change cannot silently break the retry',
  uploadAlreadyPresent({ message: 'The resource already exists' }) === true,
);

// ⚠️ And the RLS refusal that the OLD `upsert: true` produced must NOT be read as
// "already present" — it is a real failure, and treating it as success would skip
// an upload that never happened. This is the row that keeps the fix honest.
check(
  '⚠️ the OLD upsert RLS refusal (403 AccessDenied) is NOT already-present',
  uploadAlreadyPresent({ status: 400, statusCode: '403', code: 'AccessDenied', message: 'new row violates row-level security policy' }) === false,
);
check('a dropped connection is not already-present', uploadAlreadyPresent({ message: 'Network request failed' }) === false);
check('⚠️ an EMPTY signal is not already-present — never claim an upload happened', uploadAlreadyPresent({}) === false);

// The two predicates must not overlap: an object that is already there is
// SUCCESS, so it must never also read as a failure verdict the screen would act on.
check(
  '⚠️ an already-present object is not ALSO classified as unusable',
  uploadFailureVerdict({ statusCode: '409', code: 'KeyAlreadyExists' }) === 'retry',
);

// ── verdict ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(64)}`);
if (failed === 0) {
  console.log(`✓ all ${passed} ritual-wire checks passed`);
  process.exit(0);
}
console.log(`✗ ${failed} of ${passed + failed} ritual-wire checks FAILED:`);
for (const f of failures) console.log(`    · ${f}`);
process.exit(1);
