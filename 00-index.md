# SCRUM-141: Ad-Funded Credit Grant — Artifact Index

**Task:** Build the server-side grant that pays the player **+1 photo credit for watching a rewarded ad**.

**Status:** ✅ Implemented (2027-01-02). Blocked on SCRUM-142 (ad SDK) until an ad network is bundled.

---

## L1 Summary

The ad-funded credit grant is **implemented and idempotent**:

- **Function:** `public.submit_ad_grant(uuid, jsonb, text)` — one ad job, one payout
- **Idempotency key:** ad job id (replayed callback pays 0 credits, reports `idempotent_replay: true`)
- **Ledger type:** `grant` (never `award`) — satisfies `src/domain/currency.ts` minting invariant
- **Placement:** Post-ritual only (ADR-008) — not reachable from inside capture → burn → reward flow
- **Caps enforced:**
  - Monthly free-photo cap: 15 credits/month
  - B volume caps: 2 on app start, 3 in a row post-ritual
- **Kill switch:** calls `public.rail_closed_at('ads_closed_at')` after the replay branch and before any grant — closed raises `P0001` `detail.refusal = ads_closed` with zero writes; malformed/absent knob fails closed; a replay on a closed rail still returns its recorded receipt

**Test:** `supabase/tests/ad_grant_replay.sql` — drives all rules through the real RPC against a real database.

---

## L2 Analysis Files

| File | Purpose |
|------|---------|
| `src/lib/ad-grant.ts` | Server-side grant logic + idempotency key factory |
| `supabase/migrations/20270102140000_ad_grant.sql` | RPC definition + RLS + grants |
| `supabase/tests/ad_grant_replay.sql` | Replay test (idempotent, monthly cap, B caps) |
| `follow-up-items.md` row 29 | Repo-level note + blocker |
| `next-ai-context.md` §2 | Economy section update |
| `AppDesignConceptBoard/19-build-plan-services-api-environments.md` §12.82 | Build-log section (rules, kill switch, tests) |

---

## L3 Detailed Dossiers

### 1 · The Grant Decision (`src/lib/ad-grant.ts`)

```typescript
export function decideGrant(inputs: AdGrantInputs): AdGrantResult
```

**Rules:**
1. Validate idempotency key format (server floor/ceiling)
2. Check monthly free-photo cap (15/month)
3. Check B volume cap (2 app start, 3 post-ritual)
4. Return +1 credit, booked as `grant`, with reason recorded

**Constants:**
- `AD_GRANT_CREDITS = 1`
- `MONTHLY_FREE_CAP = 15`
- `APP_START_B_CAP = 2`
- `POST_RITUAL_B_CAP = 3`

---

### 2 · The RPC (`supabase/migrations/20270102140000_ad_grant.sql`)

```sql
create or replace function public.submit_ad_grant(
  p_user_id       uuid,
  p_inputs        jsonb,
  p_idempotency_key text
) returns jsonb
```

**Security:**
- `security definer` + `search_path = public, pg_temp`
- Only `authenticated` users may call
- Only the user themselves may grant credits to their account

**Idempotency:**
```sql
select id, amount into v_existing
  from public.ledger_events
 where user_id = v_uid
   and idempotency_key = p_idempotency_key
   and type = 'grant'
 limit 1;
```

If found: return 0 credits, `idempotent_replay: true`.

**Ledger booking:**
```sql
insert into public.ledger_events (user_id, seq, currency, type, amount, ref_type, actor, reason, idempotency_key, created_at)
  values (v_uid, v_seq, 'credit', 'grant', 1, 'ad_grant', 'ad_grant_service', v_reason, p_idempotency_key, now());
```

`created_at` is server time (`now()`), never the caller's `rewarded_at` — the monthly
cap counts rows in the current month, so a client-supplied timestamp could otherwise
backdate grants out of the count.

**Placement guard (③):** post-ritual grants require a `ritual_id` that resolves to a
`public.burns` row owned by the caller (`v_ritual_ref::uuid`); a missing, malformed or
unknown id raises `ritual_id not found` (SQLSTATE `42601`).

**Ads kill switch (⑤):**
```sql
v_closed_at := public.rail_closed_at('ads_closed_at');
if v_closed_at is not null and now() >= v_closed_at then
  raise exception 'rewarded ads are closed' using errcode = 'P0001',
    detail = json_build_object('refusal', 'ads_closed')::text;
end if;
```
Placed after the idempotency replay return and before the cap queries / insert; absent or
malformed `app_config.ads_closed_at` resolves through `rail_closed_at()` to `now()` = closed.

---

### 3 · The Replay Test (`supabase/tests/ad_grant_replay.sql`)

**Assertions:**
1. First grant pays +1 credit, booked as `grant`
2. Replayed callback pays 0 credits, reports `idempotent_replay: true`
3. Exactly one ledger row for this ad job
4. 16th grant is declined (monthly cap, isolated from B caps by seeding 15 `grant` rows)
5. App-start: 2 grants pay, 3rd declined (B cap)
6. Post-ritual: 3 grants pay, 4th declined (B cap)
7. Post-ritual guard: a malformed, unknown or missing `ritual_id` is refused (`42601`)
8. Ads kill switch: closed rail → `P0001`, zero ledger rows; reopen → pays; replay on a
   closed rail → recorded receipt; malformed knob → closed

**Contract check:** `supabase/checks/clan-api-contract.mjs` §17 drives the RPC over
PostgREST — argument names, response keys, replay, the missing-`ritual_id` refusal and
the unsigned-client refusal (`npm run check:clanapi`, 165 checks).

**Run:**
```bash
bash supabase/checks/run-sql-tests.sh "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
```

---

## Blockers

| Blocker | Status |
|---------|--------|
| SCRUM-142 (ad SDK integration) | No ad network bundled yet — `initAdSdk()` returns false |
| SCRUM-140 (ad SDK decision) | Gated on PM decision |

**When unblocked:** The Edge Function callback from the ad network calls `submit_ad_grant()` with the ad job id as the idempotency key.

---

## Verification

- [x] `src/lib/ad-grant.ts` written
- [x] `supabase/migrations/20270102140000_ad_grant.sql` written
- [x] `supabase/tests/ad_grant_replay.sql` written
- [x] `supabase/checks/clan-api-contract.mjs` §17 added (AC 6)
- [x] `follow-up-items.md` row 29 updated (resolved rows 17/33/37 archived to keep the 30 KB ceiling)
- [x] `next-ai-context.md` §2 updated
- [x] `AppDesignConceptBoard/19-build-plan-services-api-environments.md` §12.82 added; §12.69 pointer updated
- [x] `supabase/tests/ad_grant_replay.sql` section 7 (ads kill switch) — fault-tested red with the gate removed
- [x] Artifact index written
- [x] `npx supabase db reset` → `run-sql-tests.sh` 48/48 files pass (fresh DB, migration applied)
- [x] `npm run check` → 0 failed
- [x] `npm run check:clanapi` → 165/165
- [x] `deno check --frozen-lockfile` → exit 0 (deno.lock refreshed for `expo-application` from main)

**Next:** SCRUM-142 (ad SDK integration) — when an ad network is bundled, wire the SDK callback to call `submit_ad_grant()`.

---

**Artifact root:** `/home/gweejiahan/Documents/Obsidian Vault/Projects/JossPaperAR/.worktrees/t_1f6aff8a/00-index.md`
