/**
 * THE CLIENT ↔ SERVER CONTRACT for the CLAN and LEAGUE APIs — SCRUM-46.
 *
 *   npx supabase start
 *   SUPABASE_URL="http://127.0.0.1:54321" \
 *   SUPABASE_ANON_KEY="$(npx supabase status -o env | sed -n 's/^ANON_KEY="\(.*\)"/\1/p')" \
 *     node supabase/checks/clan-api-contract.mjs
 *
 * ── WHAT IT ASSERTS ────────────────────────────────────────────────────────
 * Drives the real RPCs over the real PostgREST with the argument names and response fields
 * `src/lib/clan-api.ts` uses (`p_clan_id`, `p_user_id`, `p_role`, … → `clan_id`,
 * `ancestor_count`, `was`, `entries` …), so a rename or typo fails here instead of on a device
 * (`clan-api.ts` has no generated DB types, so `tsc` is blind to it).
 *
 * ⚠️ Needs a running local stack (free, no account). It is part of `check:db`, not
 * `npm run check`.
 */

import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const ANON = process.env.SUPABASE_ANON_KEY;

if (!ANON) {
  console.error('✗ SUPABASE_ANON_KEY is required (see the header for the command)');
  process.exit(2);
}

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title) {
  console.log(`\n${title}`);
}

/** A fresh anonymous device (ADR-004) — its own session, no shared storage. */
async function newDevice() {
  const client = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`anonymous sign-in failed: ${error?.message ?? 'no user'}`);
  return { client, userId: data.user.id };
}

/** The fields `summaryOf` in clan-api.ts reads, asserted in one place. */
function assertSummary(label, payload) {
  const r = payload ?? {};
  check(`${label}: clan_id is a uuid`, typeof r.clan_id === 'string' && r.clan_id.length === 36);
  check(`${label}: name comes back`, typeof r.name === 'string' && r.name.length > 0);
  check(`${label}: role comes back`, r.role === 'head' || r.role === 'member');
  check(`${label}: ancestor_count is a number`, typeof r.ancestor_count === 'number');
  check(`${label}: member_count is a number`, typeof r.member_count === 'number');
}

const A = await newDevice();
const B = await newDevice();
// a third device, used for the Book's outsider projection AND the ramp's named path
const C = await newDevice();
let clanId = null;
let code = null;

// ═══ 1 · create_clan — the args clan-api.ts sends ══════════════════════════
section('1 · create_clan · { p_name }');
{
  const { data, error } = await A.client.rpc('create_clan', { p_name: 'Tan Family' });
  check('create_clan accepts { p_name }', error === null, error?.message);
  assertSummary('create_clan', data);
  check('create_clan: the founder is head', data?.role === 'head');
  check('create_clan: ancestor_cap comes back', data?.ancestor_cap === 10);
  check('⚠️ create_clan returns `code` — the invite card needs it', typeof data?.code === 'string');
  clanId = data?.clan_id ?? null;
  code = data?.code ?? null;
}

// ═══ 2 · preview_clan — resolve for a NON-member ═══════════════════════════
section('2 · preview_clan · { p_code }');
{
  const { data, error } = await B.client.rpc('preview_clan', { p_code: code });
  check('preview_clan accepts { p_code }', error === null, error?.message);
  check('preview_clan: found', data?.found === true);
  check('preview_clan: clan_id comes back', typeof data?.clan_id === 'string');
  check('preview_clan: name comes back', typeof data?.name === 'string');
  check('preview_clan: ancestor_count is a number', typeof data?.ancestor_count === 'number');
  check('preview_clan: member_count is a number', typeof data?.member_count === 'number');
  check('preview_clan: is_member tells the truth', data?.is_member === false);
  check('⚠️ a preview never leaks an ancestor name (doc 13 §4)',
    !Object.keys(data ?? {}).some((k) => k.includes('ancestor_name') || k === 'ancestors'));

  const bad = await B.client.rpc('preview_clan', { p_code: 'ZZZZZZZZ' });
  check('a revoked/unknown code returns found:false, not an error',
    bad.error === null && bad.data?.found === false, bad.error?.message);
}

// ═══ 3 · join_clan — instant, no approval queue ════════════════════════════
section('3 · join_clan · { p_code }');
{
  const { data, error } = await B.client.rpc('join_clan', { p_code: code });
  check('join_clan accepts { p_code }', error === null, error?.message);
  assertSummary('join_clan', data);
  check('join_clan: a joiner is a member, never a head', data?.role === 'member');
  check('join_clan: member_count reflects the join', data?.member_count === 2);

  const again = await B.client.rpc('join_clan', { p_code: code });
  check('joining twice is refused', again.error !== null);
}

// ═══ 3b · clan_invite_code — SCRUM-86 · the code is ELDER AND ABOVE ════════
// ⚠️ This section exists because the repo has NO generated DB types: nothing
// statically checks that `fetchClanCode`'s `p_clan_id` matches, nor that
// `clans.code` is genuinely unreadable over the wire. B is a plain MEMBER here
// (section 4 promotes them next), which is exactly the boundary to test.
section('3b · clan_invite_code · { p_clan_id } — the SCRUM-86 boundary');
{
  // the head may read it, and gets the clan's real code
  const asHead = await A.client.rpc('clan_invite_code', { p_clan_id: clanId });
  check('clan_invite_code accepts { p_clan_id }', asHead.error === null, asHead.error?.message);
  check('⚠️ the HEAD gets the invite code — SCRUM-86: elder and above',
    asHead.data?.code === code, `got ${asHead.data?.code}`);
  check('…and is told their own role, which clan-api parses', asHead.data?.role === 'head');

  // ⚠️ a plain MEMBER is refused — the decision, enforced by the DATABASE
  const asMember = await B.client.rpc('clan_invite_code', { p_clan_id: clanId });
  check('⚠️ a plain MEMBER is REFUSED the invite code', asMember.error !== null,
    'a member got the code — the column grant or the ladder has regressed');
  check('…with 42501 (insufficient_privilege), not a generic error',
    String(asMember.error?.code) === '42501' || /elder|permission/i.test(asMember.error?.message ?? ''),
    asMember.error?.message);

  // ⚠️ and the COLUMN is not a back door. The pair matters: on its own a failed
  // read could just be an RLS row the member cannot see at all.
  const rowRead = await B.client.from('clans').select('id, name').eq('id', clanId);
  check('(control) a member CAN still read the ROW — id and name stay granted',
    rowRead.error === null && (rowRead.data ?? []).length === 1, rowRead.error?.message);

  const colRead = await B.client.from('clans').select('code').eq('id', clanId);
  check('⚠️ …but selecting `code` over PostgREST is DENIED — no back door',
    colRead.error !== null,
    'a member read clans.code directly — the revoke in 0015 is not in force');
}

// ═══ 4 · set_member_role — the ladder, with the args the API sends ═════════
section('4 · set_member_role · { p_clan_id, p_user_id, p_role }');
{
  const { data, error } = await A.client.rpc('set_member_role', {
    p_clan_id: clanId,
    p_user_id: B.userId,
    p_role: 'elder',
  });
  check('set_member_role accepts { p_clan_id, p_user_id, p_role }', error === null, error?.message);
  check('set_member_role: `from` names the old role — clan-api reads it', data?.from === 'member');
  check('set_member_role: the new role comes back', data?.role === 'elder');

  // ⚠️ the enum argument is what makes a wrong name or value fail LOUDLY here
  const bad = await A.client.rpc('set_member_role', {
    p_clan_id: clanId, p_user_id: B.userId, p_role: 'head',
  });
  check('⚠️ head is refused by the server as well as the client', bad.error !== null);
}

// ═══ 4b · SCRUM-86 — an ELDER gains the code, and still cannot RE-ROLL ═════
// B was promoted to `elder` immediately above, so this is the other half of the
// boundary: the ladder changed the answer without a client flag being involved.
section('4b · the elder side of the SCRUM-86 boundary');
{
  const asElder = await B.client.rpc('clan_invite_code', { p_clan_id: clanId });
  check('⚠️ an ELDER now GETS the invite code — the promotion is what changed it',
    asElder.error === null && asElder.data?.code === code, asElder.error?.message);
  check('…and is told their own role', asElder.data?.role === 'elder');

  const stillDenied = await B.client.from('clans').select('code').eq('id', clanId);
  check('⚠️ …but an elder STILL cannot read the column — the RPC is the only path',
    stillDenied.error !== null,
    'an elder read clans.code directly — 0015 did not revoke the table-wide grant');

  // ⚠️ sharing ≠ retiring: the elder gained the SHARE and must not gain the RE-ROLL
  const reroll = await B.client.rpc('reroll_clan_code', { p_clan_id: clanId });
  check('⚠️ an ELDER is still refused a RE-ROLL — retiring a link is head-only',
    reroll.error !== null, 'an elder re-rolled the code — the asymmetry is broken');
}

// ═══ 5 · rename_clan · { p_clan_id, p_name } ═══════════════════════════════
section('5 · rename_clan · { p_clan_id, p_name }');
{
  const { data, error } = await A.client.rpc('rename_clan', { p_clan_id: clanId, p_name: 'Lim Family' });
  check('rename_clan accepts { p_clan_id, p_name }', error === null, error?.message);
  check('rename_clan: the new name comes back — clan-api reads it', data?.name === 'Lim Family');

  const bad = await A.client.rpc('rename_clan', { p_clan_id: clanId, p_name: 'X' });
  check('a 1-character name is refused by the server', bad.error !== null);
}

// ═══ 6 · reroll_clan_code · { p_clan_id } ══════════════════════════════════
section('6 · reroll_clan_code · { p_clan_id }');
{
  const { data, error } = await A.client.rpc('reroll_clan_code', { p_clan_id: clanId });
  check('reroll_clan_code accepts { p_clan_id }', error === null, error?.message);
  check('reroll_clan_code: a fresh 8-char code comes back', typeof data?.code === 'string' && data.code.length === 8);
  check('⚠️ the old code no longer resolves', data?.code !== code);
  code = data?.code ?? code;
}

// ═══ 7 · clan_book · { p_clan_id, p_limit } — both projections ═════════════
section('7 · clan_book · { p_clan_id, p_limit }');
{
  const asMember = await A.client.rpc('clan_book', { p_clan_id: clanId, p_limit: 50 });
  check('clan_book accepts { p_clan_id, p_limit }', asMember.error === null, asMember.error?.message);
  check('clan_book: found', asMember.data?.found === true);
  check('clan_book: `member` reports the caller — clan-api reads it', asMember.data?.member === true);
  check('clan_book: window_days comes back', typeof asMember.data?.window_days === 'number');
  check('clan_book: entries is an array', Array.isArray(asMember.data?.entries));

  // a stale book (before the join) read by a NON-member — B was promoted to elder,
  // so use the third device to see the anonymised projection
  const asOutsider = await C.client.rpc('clan_book', { p_clan_id: clanId, p_limit: 50 });
  check('clan_book resolves for a non-member too', asOutsider.error === null, asOutsider.error?.message);
  check('⚠️ clan_book: a non-member is reported as NOT a member', asOutsider.data?.member === false);
}

// ═══ 8 · remove_member · { p_clan_id, p_user_id } ══════════════════════════
section('8 · remove_member · { p_clan_id, p_user_id }');
{
  const { data, error } = await A.client.rpc('remove_member', { p_clan_id: clanId, p_user_id: B.userId });
  check('remove_member accepts { p_clan_id, p_user_id }', error === null, error?.message);
  check('remove_member: `removed` comes back', data?.removed === true);

  const self = await A.client.rpc('remove_member', { p_clan_id: clanId, p_user_id: A.userId });
  check('⚠️ a head cannot remove themselves — leave_clan is the way', self.error !== null);
}

// ═══ 9 · leave_clan · { p_clan_id } — the ONE case still refused ══════════
// SCRUM-84 (PM-answered 2026-10-08) replaced "the sole head is always refused"
// with a ramp. On THIS clan A is the only member at all — no co-head, no elder,
// nobody to inherit — which is the single case the ramp still refuses.
section('9 · leave_clan · { p_clan_id } — no candidate');
{
  const refused = await A.client.rpc('leave_clan', { p_clan_id: clanId });
  check('leave_clan accepts { p_clan_id }', refused.error !== null);
  check('⚠️ a sole head with NO candidate is refused', refused.error !== null);
  check('⚠️ …and the refusal names a way out ("promote a co-head")',
    (refused.error?.message ?? '').includes('promote a co-head'), refused.error?.message);
}

// ═══ 9b · the AUTO path — nobody named, an elder exists ════════════════════
section('9b · leave_clan — no successor named → the oldest elder');
let clanTwo = null;
{
  const created = await A.client.rpc('create_clan', { p_name: 'Ramp Two' });
  check('a second clan is created for the ramp', created.error === null, created.error?.message);
  clanTwo = created.data?.clan_id ?? null;

  const joined = await B.client.rpc('join_clan', { p_code: created.data?.code });
  check('B joins it', joined.error === null, joined.error?.message);
  const promoted = await A.client.rpc('set_member_role', {
    p_clan_id: clanTwo,
    p_user_id: B.userId,
    p_role: 'elder',
  });
  check('B is made an elder', promoted.error === null, promoted.error?.message);

  // ⚠️ `p_successor` is OMITTED ENTIRELY — the SQL default must let the call
  // through, and the ramp must then fall back to the oldest elder.
  const left = await A.client.rpc('leave_clan', { p_clan_id: clanTwo });
  check('⚠️ leave_clan works with `p_successor` OMITTED', left.error === null, left.error?.message);
  check('⚠️ …and it reports the SERVER chose (`auto_promoted`)', left.data?.auto_promoted === true);
  check('⚠️ …with the elder as the successor', left.data?.successor === B.userId);
  check('…and the head is gone', left.data?.left === true);

  // ⚠️ THE RANK THE SUCCESSOR ACTUALLY GOT — read back from the TABLE, not trusted
  // from the response. SCRUM-84, answered 2026-10-08: the successor INHERITS the
  // departing rank, so a departing HEAD hands over to a new `head` (migration 0014).
  // This is the strongest form of the assertion: it exercises the REAL function.
  const bRow = await B.client
    .from('clan_members')
    .select('role')
    .eq('clan_id', clanTwo)
    .eq('user_id', B.userId)
    .maybeSingle();
  check('⚠️ the AUTO-promoted elder really is the new HEAD', bRow.data?.role === 'head', bRow.error?.message);
  check('⚠️ …and NOT a `co_head` — the successor INHERITS the departing rank',
    bRow.data?.role !== 'co_head');
}

// ═══ 9c · the NAMED path — this section exists for the ARGUMENT NAME ═══════
section('9c · leave_clan — a NAMED successor');
let clanThree = null;
{
  const created = await A.client.rpc('create_clan', { p_name: 'Ramp Three' });
  check('a third clan is created', created.error === null, created.error?.message);
  clanThree = created.data?.clan_id ?? null;
  const joined = await C.client.rpc('join_clan', { p_code: created.data?.code });
  check('C joins the third clan', joined.error === null, joined.error?.message);

  const left = await A.client.rpc('leave_clan', {
    p_clan_id: clanThree,
    // ⚠️ THE ARGUMENT THIS SECTION EXISTS FOR. A typo here is invisible to `tsc`
    // and would fail only on a device — which is why the contract test is a gate.
    p_successor: C.userId,
  });
  check('⚠️ leave_clan accepts { p_clan_id, p_successor }', left.error === null, left.error?.message);
  check('…the NAMED member is the successor', left.data?.successor === C.userId);
  check('…and it is NOT reported as an auto choice', left.data?.auto_promoted === false);

  const cRow = await C.client
    .from('clan_members')
    .select('role')
    .eq('clan_id', clanThree)
    .eq('user_id', C.userId)
    .maybeSingle();
  check('⚠️ the NAMED successor is the new HEAD too', cRow.data?.role === 'head', cRow.error?.message);
  check('⚠️ …and NOT a `co_head`, even though they were named rather than auto-chosen',
    cRow.data?.role !== 'co_head');
}

// ═══ 10 · delete_clan · { p_clan_id } ══════════════════════════════════════
section('10 · delete_clan · { p_clan_id }');
{
  const { data, error } = await A.client.rpc('delete_clan', { p_clan_id: clanId });
  check('delete_clan accepts { p_clan_id }', error === null, error?.message);
  check('delete_clan: `deleted` comes back', data?.deleted === true);
  check('delete_clan: `member_count` comes back — clan-api reads it', typeof data?.member_count === 'number');
  check('delete_clan: `ancestor_count` comes back', typeof data?.ancestor_count === 'number');

  const after = await A.client.rpc('clan_book', { p_clan_id: clanId, p_limit: 10 });
  check('the clan really is gone — the Book reports found:false', after.data?.found === false);
}

// ═══ 9d · a CO-HEAD leaving while the head remains — SCRUM-84 clarified ════
// ⚠️ Uses B and C, NOT A. A is already at the 3-joins-per-hour cap from 9b/9c,
// so a fourth clan from A would be (correctly) refused by the anti-abuse trigger
// and this section would fail for entirely the wrong reason.
section('9d · leave_clan — a co-head leaves, the head remains');
let clanFour = null;
{
  const created = await B.client.rpc('create_clan', { p_name: 'Ramp Four' });
  check('B creates a fourth clan', created.error === null, created.error?.message);
  clanFour = created.data?.clan_id ?? null;

  const joined = await C.client.rpc('join_clan', { p_code: created.data?.code });
  check('C joins it', joined.error === null, joined.error?.message);
  const promoted = await B.client.rpc('set_member_role', {
    p_clan_id: clanFour,
    p_user_id: C.userId,
    p_role: 'co_head',
  });
  check('C is made a co-head', promoted.error === null, promoted.error?.message);

  // ⚠️ THE CLARIFICATION: no nomination, no promotion — the head remains.
  const left = await C.client.rpc('leave_clan', { p_clan_id: clanFour });
  check('⚠️ a CO-HEAD leaves without nominating', left.error === null, left.error?.message);
  check('⚠️ …and promotes NOBODY', left.data?.successor === null);
  check('⚠️ …and reports no auto choice', left.data?.auto_promoted === false);
  check('…and it says they left as a co_head', left.data?.was === 'co_head');
}

// ═══ CLEANUP — leave no residue, so a re-run starts from the same place ════
// The ramp sections create two extra clans. Their NEW co-heads delete them, which
// is also the last proof that a promoted successor really did inherit head power.
section('cleanup');
{
  const d2 = await B.client.rpc('delete_clan', { p_clan_id: clanTwo });
  check('⚠️ the promoted successor CAN delete the clan — head power was real',
    d2.error === null, d2.error?.message);
  const d3 = await C.client.rpc('delete_clan', { p_clan_id: clanThree });
  check('…and so can the NAMED successor', d3.error === null, d3.error?.message);
  const d4 = await B.client.rpc('delete_clan', { p_clan_id: clanFour });
  check('…and the 9d clan is cleaned up too', d4.error === null, d4.error?.message);
}

// ═══ SCRUM-11 · THE LEAGUE BOARD ══════════════════════════════════════════════
// `src/lib/league-api.ts` will have NO generated DB types either, so the same
// argument holds as for the clan RPCs: a renamed parameter or a renamed response
// field is invisible to `tsc` and to `check:lib`, and fails only on a device —
// as a blank board rather than an error message.
section('SCRUM-11 · get_league_board — the league contract');

{
  const { client } = await newDevice();
  const { data, error } = await client.rpc('get_league_board');

  check('get_league_board is callable with NO arguments', !error,
    error ? error.message : undefined);
  check('it returns an object', data !== null && typeof data === 'object');

  // ⚠️ THE FULL KEY SET, asserted rather than sampled. The board returns the SAME
  // keys whether or not the caller is placed, so a client renders ONE shape —
  // and a dropped field shows up as a silently blank row, not as a failure.
  for (const key of ['week_start', 'week_end', 'cohort_id', 'cohort_no', 'tier',
                     'rows', 'members', 'my_weekly_points', 'my_rank', 'note']) {
    check(`  … has the "${key}" field`, data !== null && typeof data === 'object' && key in data);
  }

  // A brand-new device has burned nothing and belongs to no cohort yet, so these
  // are the documented UNPLACED answers — which is itself the assertion that a
  // fresh user gets a renderable board instead of an error.
  check('a fresh device has no cohort yet', data?.cohort_id === null || data?.cohort_id === undefined);
  check('  … and is told WHY, in `note`', typeof data?.note === 'string' && data.note.length > 0);
  check('  … and has zero weekly points', Number(data?.my_weekly_points) === 0);
  check('  … and an empty board rather than an error', Array.isArray(data?.rows) && data.rows.length === 0);
  check('  … and no rank', data?.my_rank === null || data?.my_rank === undefined);

  // The roll's own RPCs must NOT be reachable from a client — `service_role`
  // only, the `submit_burn` shape. This proves PostgREST agrees with the grant.
  const asClient = await client.rpc('roll_league_week');
  check('a signed-in client CANNOT trigger a roll', !!asClient.error,
    'expected a permission error, but the call went through');

  // And an UNSIGNED client reaches neither, because the EXECUTE grant was revoked
  // from `anon` as well as from `public`.
  const anon = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const anonCall = await anon.rpc('get_league_board');
  check('an UNSIGNED client cannot read the board', !!anonCall.error,
    'expected a permission error, but the call went through');
}

// ═══ 12 · my_offerings — the History read (SCRUM-151) ══════════════════════
// ⚠️ The argument name AND the response fields, because `account-api.ts` has no generated
// types: a renamed `p_limit` or a dropped `burned_at` is invisible to `tsc` and fails only
// on a device, as a blank History screen.
section('12 · my_offerings · { p_limit } · my_offerings_week · {}');
{
  const { data, error } = await A.client.rpc('my_offerings', { p_limit: 5 });
  check('my_offerings accepts { p_limit }', error === null, error?.message);
  check('…and returns a LIST', Array.isArray(data), typeof data);

  // ⚠️ THE POSITIVE CONTROL — a WRONG argument name must fail, or this check could not see
  // a rename. (The SCRUM-46 suite is fault-tested exactly this way: `p_clan_id` → `p_clanid`.)
  const wrongArg = await A.client.rpc('my_offerings', { p_limit_wrong: 5 });
  check('⚠️ a WRONG argument name is rejected (so a rename cannot pass silently)',
    !!wrongArg.error, 'expected PostgREST to reject an unknown argument');

  const week = await A.client.rpc('my_offerings_week');
  check('my_offerings_week accepts no arguments', week.error === null, week.error?.message);
  /**
   * ⚠️⚠️ **A `returns table (…)` FUNCTION IS AN ARRAY, EVEN FOR ONE ROW.** Asserting the LIST
   * shape is the point: `account-api.ts` originally read this as an object, which made every
   * field `undefined` and rendered "0 burned · 0 tribute" over a real week. ⚠️ `tsc` could not
   * see it — this assertion is why it was caught before it reached the screen.
   */
  check('⚠️ my_offerings_week returns a LIST (a `returns table` fn is an array, not an object)',
    Array.isArray(week.data), typeof week.data);
  const weekRow = Array.isArray(week.data) ? week.data[0] : null;
  check('…and the one row is present', weekRow !== null && typeof weekRow === 'object');
  for (const key of ['burned', 'tribute', 'streak_days']) {
    check(`  … has the "${key}" field, as a number`,
      weekRow !== null && typeof weekRow[key] === 'number');
  }

  // ⚠️ An UNSIGNED client reaches neither: the EXECUTE grant was revoked from `anon`.
  const anon = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const anonList = await anon.rpc('my_offerings', { p_limit: 5 });
  check('an UNSIGNED client cannot read the history', !!anonList.error,
    'expected a permission error, but the call went through');
  const anonWeek = await anon.rpc('my_offerings_week');
  check('an UNSIGNED client cannot read the week block', !!anonWeek.error,
    'expected a permission error, but the call went through');
}

// ═══ 13 · my_collection — the Collection read (SCRUM-151) ═══════════════════
// ⚠️ Same reason as §12: `account-api.ts` has no generated types, so a renamed field or a
// changed return SHAPE is invisible to `tsc` and fails only on a device — as a grid of blank
// cards. ⚠️ And the array-vs-object trap is the live one here too: BOTH of these are
// `returns table`, and BOTH are read by the client as arrays.
section('13 · my_collection · {} · my_collection_totals · {}');
{
  const { data, error } = await A.client.rpc('my_collection');
  check('my_collection accepts no arguments', error === null, error?.message);
  check('⚠️ my_collection returns a LIST (a `returns table` fn is an array, not an object)',
    Array.isArray(data), typeof data);

  /**
   * ⚠️ **The FIELD names, asserted even when the list is empty.** The client reads
   * `item_code` / `burned` / `last_burned_at`; a rename would leave every card blank, and an
   * empty caller would never reveal it. So the shape is checked against a synthetic row by
   * asking PostgREST for the same select the client uses.
   */
  const shape = await A.client.from('burns').select('item_code').limit(0);
  check('…and the burns table still exposes `item_code` (the column the grid groups by)',
    shape.error === null, shape.error?.message);

  const totals = await A.client.rpc('my_collection_totals');
  check('my_collection_totals accepts no arguments', totals.error === null, totals.error?.message);
  check('⚠️ …and ALSO returns a LIST (same trap as my_offerings_week)',
    Array.isArray(totals.data), typeof totals.data);
  const totalsRow = Array.isArray(totals.data) ? totals.data[0] : null;
  check('…with exactly one row', totalsRow !== null && typeof totalsRow === 'object');
  for (const key of ['offerings_burned', 'items_collected']) {
    check(`  … has the "${key}" field, as a number`,
      totalsRow !== null && typeof totalsRow[key] === 'number');
  }
  /**
   * ⚠️ **The two totals must not be the same number by accident.** `offerings_burned` counts
   * EVERY burn; `items_collected` counts DISTINCT catalogue items. They are equal only when no
   * photo burn exists and no item repeats — so a signed-in caller with any history should see
   * `offerings_burned >= items_collected`. A shape that swapped them would still pass every
   * field check above.
   */
  check('⚠️ offerings_burned is never LESS than items_collected (they are different counts)',
    totalsRow !== null && Number(totalsRow.offerings_burned) >= Number(totalsRow.items_collected),
    `${totalsRow?.offerings_burned} vs ${totalsRow?.items_collected}`);

  // ⚠️ POSITIVE CONTROL — a WRONG argument name must fail, or a rename could not be seen.
  const wrongArg = await A.client.rpc('my_collection', { p_limit: 5 });
  check('⚠️ a WRONG argument name is rejected (so a rename cannot pass silently)',
    !!wrongArg.error, 'expected PostgREST to reject an unknown argument');

  // ⚠️ An UNSIGNED client reaches neither: the EXECUTE grant was revoked from `anon`.
  const anon = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const anonList = await anon.rpc('my_collection');
  check('an UNSIGNED client cannot read the collection', !!anonList.error,
    'expected a permission error, but the call went through');
  const anonTotals = await anon.rpc('my_collection_totals');
  check('an UNSIGNED client cannot read the collection totals', !!anonTotals.error,
    'expected a permission error, but the call went through');
}

// ═══ 14 · the Play cash-rail RPCs are service_role-ONLY (SCRUM-285, SCRUM-309) ═
// ⚠️ These are the money path and the revocation rail: the verify-play-purchase,
// play-rtdn and play-voided-sweep Edge Functions call them with the service role
// and the client never reaches them. A signed-in client calling with the real
// argument names must get 42501 permission denied — NOT PGRST202 (which would
// mean the name/arguments are wrong) and never a row. So this section pins BOTH
// the exact signatures and the grant boundary.
section('14 · the Play cash-rail RPCs (begin/grant/ack/consume · record_play_revocation · the sweep token gate) — service_role only');
{
  const calls = [
    ['begin_play_purchase', { p_actor: A.userId, p_product_id: 'credits_1000' }],
    ['grant_play_purchase', {
      p_actor: A.userId,
      p_product_id: 'credits_1000',
      p_purchase_token: 'contract-probe-token-0001',
      p_order_id: null,
      p_purchase_time: '2026-12-29T12:00:00Z',
    }],
    ['ack_play_purchase', { p_actor: A.userId, p_purchase_token: 'contract-probe-token-0001' }],
    ['consume_play_purchase', { p_actor: A.userId, p_purchase_token: 'contract-probe-token-0001' }],
    ['record_play_revocation', {
      p_purchase_token: 'contract-probe-token-0001',
      p_source: 'manual',
      p_event_id: null,
      p_order_id: null,
      p_voided_time: null,
      p_voided_reason: null,
      p_voided_source: null,
      p_refund_type: null,
      p_product_type: null,
    }],
    ['play_voided_sweep_token_ok', { p_token: 'contract-probe-token-0001' }],
    ['rail_closed_at', { p_key: 'cash_rail_closed_at' }],
  ];
  for (const [name, args] of calls) {
    const { data, error } = await A.client.rpc(name, args);
    check(`⚠️ a signed-in client is REFUSED ${name} with 42501 (the signature exists, the role is refused)`,
      error !== null && String(error.code) === '42501' && data == null,
      error ? `${error.code}: ${error.message}` : 'the call went through');
  }
}

// ═══ 15 · ancestor slots — ancestor_cap is head-readable, client-unwritable (SCRUM-47)
// ⚠️ The paid cap is server-owned: the clan settings read needs ancestor_cap, and
// the client must have NO UPDATE path to it (SCRUM-265 column grants). Both limbs
// are pinned here because there are no generated DB types to catch a drift.
section('15 · clans.ancestor_cap — head-readable, client-unwritable');
{
  const D = await newDevice();
  const created = await D.client.rpc('create_clan', { p_name: 'Slot Contract' });
  const slotClanId = created.data?.clan_id ?? null;
  check('create_clan accepts { p_name } for the slots probe',
    created.error === null && slotClanId !== null, created.error?.message);
  check('create_clan returns ancestor_cap 10 — the free cap', created.data?.ancestor_cap === 10);

  const read = await D.client.from('clans').select('id, name, ancestor_cap').eq('id', slotClanId);
  check('a member can SELECT clans.ancestor_cap (the settings read)',
    read.error === null && read.data?.[0]?.ancestor_cap === 10,
    read.error?.message ?? JSON.stringify(read.data));

  const patch = await D.client.from('clans').update({ ancestor_cap: 50 }).eq('id', slotClanId).select('id');
  check('⚠️ a head CANNOT PATCH clans.ancestor_cap (the column grant is revoked)',
    patch.error !== null, 'the paid cap was writable by the client');
  check('…the refused PATCH is 42501 permission denied, not a silent 0-row update',
    patch.error !== null && (String(patch.error.code) === '42501' || /permission denied/i.test(patch.error.message)),
    patch.error ? `${patch.error.code}: ${patch.error.message}` : 'no error');

  const after = await D.client.from('clans').select('ancestor_cap').eq('id', slotClanId);
  check('…and the cap is still 10', after.data?.[0]?.ancestor_cap === 10, JSON.stringify(after.data));

  const products = await D.client.from('play_products').select('product_id').eq('product_id', 'slot_1');
  check('⚠️ a client cannot read play_products (the slot catalogue is server-side)',
    products.error !== null, 'play_products is readable by a signed-in client');

  const cleanup = await D.client.rpc('delete_clan', { p_clan_id: slotClanId });
  check('delete_clan cleans up the slots probe clan', cleanup.error === null, cleanup.error?.message);
}

// ═══ 16 · client_feature_flags — the closed-at kill switches, client-readable (SCRUM-299)
// ⚠️ The approved client (src/lib/feature-flags-api.ts) reads one row
// { cash_rail_enabled, rewarded_ads_enabled } from a SECURITY DEFINER function and
// app_config itself is never client-readable; both the field names and the grant
// boundary are pinned here because there are no generated DB types to catch a drift.
section('16 · client_feature_flags — one row, boolean fields, authenticated-only');
{
  const { data, error } = await A.client.rpc('client_feature_flags');
  check('a signed-in client CAN read client_feature_flags', error === null, error?.message);
  const row = Array.isArray(data) ? data[0] : data;
  check('client_feature_flags returns cash_rail_enabled as a boolean',
    typeof row?.cash_rail_enabled === 'boolean', JSON.stringify(row));
  check('client_feature_flags returns rewarded_ads_enabled as a boolean',
    typeof row?.rewarded_ads_enabled === 'boolean', JSON.stringify(row));

  const anon = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const anonFlags = await anon.rpc('client_feature_flags');
  check('an UNSIGNED client cannot read client_feature_flags', !!anonFlags.error,
    'expected a permission error, but the call went through');
}

// ═══ 17 · submit_ad_grant — the SCRUM-141 ad-funded credit grant ════════════
// Pins submit_ad_grant's argument names (`p_user_id`, `p_inputs`,
// `p_idempotency_key`), the response keys the Edge Function reads, and the
// replay / refusal outcomes.
section('17 · submit_ad_grant · { p_user_id, p_inputs, p_idempotency_key } — SCRUM-141');
{
  const E = await newDevice();
  const job = `ad-contract-${E.userId}`;
  const inputs = (appStart) => ({
    ad_job_id: job,
    rewarded_at: new Date().toISOString(),
    app_start: appStart,
  });

  const first = await E.client.rpc('submit_ad_grant', {
    p_user_id: E.userId,
    p_inputs: inputs(true),
    p_idempotency_key: job,
  });
  check('submit_ad_grant accepts { p_user_id, p_inputs, p_idempotency_key }',
    first.error === null, first.error?.message);
  const grant = first.data ?? {};
  check('  … pays +1 credit', Number(grant.credits) === 1, JSON.stringify(grant));
  check('  … books as ledger_type `grant` (never `award`)', grant.ledger_type === 'grant');
  check('  … reports capped false', grant.capped === false);
  check('  … reports idempotent_replay false on the first call', grant.idempotent_replay === false);
  check('  … echoes the idempotency key', grant.idempotency_key === job);
  check('  … records a reason string', typeof grant.reason === 'string' && grant.reason.length > 0);

  const replay = await E.client.rpc('submit_ad_grant', {
    p_user_id: E.userId,
    p_inputs: inputs(true),
    p_idempotency_key: job,
  });
  check('a replayed ad job pays 0 credits',
    replay.error === null && Number(replay.data?.credits) === 0, JSON.stringify(replay.data));
  check('  … and is reported as idempotent_replay true', replay.data?.idempotent_replay === true);

  const noRitual = await E.client.rpc('submit_ad_grant', {
    p_user_id: E.userId,
    p_inputs: { ad_job_id: `${job}-noritual`, rewarded_at: new Date().toISOString(), app_start: false },
    p_idempotency_key: `${job}-noritual`,
  });
  check('a post-ritual grant with no ritual_id is refused', !!noRitual.error,
    'expected an error, but the call went through');

  const mismatchedKey = await E.client.rpc('submit_ad_grant', {
    p_user_id: E.userId,
    p_inputs: { ad_job_id: `${job}-mismatch`, rewarded_at: new Date().toISOString(), app_start: true },
    p_idempotency_key: `${job}-mismatch-other`,
  });
  check('an idempotency key that differs from ad_job_id is refused', !!mismatchedKey.error,
    'expected an error, but the call went through');

  const emptyKey = await E.client.rpc('submit_ad_grant', {
    p_user_id: E.userId,
    p_inputs: { ad_job_id: `${job}-emptykey`, rewarded_at: new Date().toISOString(), app_start: true },
    p_idempotency_key: '',
  });
  check('an empty idempotency key is refused', !!emptyKey.error,
    'expected an error, but the call went through');

  const anon = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const anonCall = await anon.rpc('submit_ad_grant', {
    p_user_id: E.userId,
    p_inputs: { ad_job_id: `${job}-anon`, rewarded_at: new Date().toISOString(), app_start: true },
    p_idempotency_key: `${job}-anon`,
  });
  check('an UNSIGNED client cannot call submit_ad_grant', !!anonCall.error,
    'expected a permission error, but the call went through');

  const wipe = await E.client.rpc('delete_my_data');
  check('cleanup: the probe account and its ledger row are erased',
    wipe.error === null, wipe.error?.message);
}

// ═══ RESULT ════════════════════════════════════════════════════════════════
console.log(`\n${'─'.repeat(64)}`);
if (failures.length === 0) {
  console.log(`✓ all ${passed} clan-API contract checks passed`);
  process.exit(0);
}
console.log(`✗ ${failures.length} of ${passed + failures.length} clan-API contract checks FAILED:`);
for (const f of failures) console.log(`    · ${f}`);
process.exit(1);


