# 🗄️ Archived 2026-12-30 — `next-ai-context.md` §2 dated change notes

Moved out of `next-ai-context.md` §2 to keep that context file under its 60.0 KB ceiling
(`check:docs`). Nothing was deleted. Pointer left in `next-ai-context.md` §2.

⚠️ Each block is the record **as written on its date**. Where a block calls a migration "the latest
definition", the answer today is the consolidated `20261229220000_play_slots.sql` (`follow-up-items.md`
§2 row 22).

---

### Consent notice n4-2026-12 — consent and notice work (2026-12-27, SCRUM-271 · SCRUM-152)

**Consent/notice complete:** NOTICE_VERSION bumped to `n4-2026-12`; migration `20261227170000` sets `app_config.current_notice_version` to `n4-2026-12` — a migration, not a live UPDATE, so the repo owns the value and gate 34b ties it to the client constant (the newest version-setting migration governs). `readConsentRecords` selects `id` and orders `at desc, id desc`, matching the server's newest-row predicate. `capture.tsx` gates the shutter on `consentReady`, set once after the async read: fresh → enabled, stale → redirect to `/onboarding?reconsent=1`. `settings.policies` opens the hosted privacy page. The dead `src/lib/i18n/en.ts`/`zh.ts` duplicates are deleted; every gate reads the live `src/lib/i18n.ts`.

**Notice copy:** the EN/ZH first-run notices name the processor and country — `fal.ai (United States)` / `fal.ai（美国）` — plus the request-history storage disablement; the "does not train" claim is removed from `public/privacy.html` §4 and the live EN/ZH strings. The `privacy.html` effective date moves 29 November → 26 December 2026 (the card's condition — the SCRUM-268 storage-queue fix — merged as `f35c5fe`).

**Gates:** check:lib 1111/1111 (§34 consent-presence: `/reward` + `/preparing` route `consent_required` to the reconsent notice; §34b notice-version lockstep), check:site 63/63, `npm run check` 28 steps exit 0, `tsc --noEmit` exit 0. PR #115.

---

### 2026-12-29 · SCRUM-285 P3/P4 findings batch — global Play API budget, composed_of guard, token-safe provider log (t_f5ee8cc7)

**What changed (follow-up to `t_a568ad33`, one branch / one PR):** (1) `begin_play_purchase` now reserves **2 provider calls per allowed pre-flight** from `public.play_api_quota` via `play_api_quota_take()` against `app_config.daily_play_api_calls` (seeded **2000**/day ≈ 1,000 verified purchases; a missing/non-numeric knob reads 0 and **fails closed**), refusing with the existing `{allowed:false, refusal:'rate_limited'}` shape — the fix for the "per-user 6/min only, no project-wide budget" finding. (2) `grant_play_purchase` resolves bundle components with `coalesce(nullif(c.composed_of, '{}'::text[]), array[c.code])` — `purchase_item` parity, so an empty `composed_of` grants the item itself instead of `items_granted: []`. (3) the two provider-call `catch` blocks in `verify-play-purchase/index.ts` log `{ failure: 'network' }` instead of the raw error object (a Deno `fetch` `TypeError` carries the request URL — and the purchase token — into the operator log). Both RPCs are re-created in full in the new migration `20261229150000_play_purchase_budget_and_components.sql` — **the SCRUM-299 kill-switch migration (`t_8b66edca`) must re-derive from that body.**

**Gates:** `npm run check` exit 0 (check:play 86/86 — new providers-log + 4b budget/component guards; check:lib 1128/1128; ci-coverage 33/33) · `npx tsc --noEmit` exit 0 · `supabase/tests/play_purchase_grant.sql` 109/109 on the local stack (`supabase db reset` applied both play migrations) · fault-tested red → green: NULL-only `coalesce` → B6b red, budget gate removed → C3b red, raw error object to `logDetail` → 2 check:play checks red. Docs: doc 19 §12.64 (new review-gate follow-ups subsection + corrected evidence figures).

### 2026-12-29 · SCRUM-285: the cash-rail server — Play Developer API verification + idempotent grant (t_a568ad33)

**Built (server half only):** migration `20261229140000_play_purchase_grant.sql` — `play_products` (the 14 product IDs of SCRUM-292 comment 10978 mapped to what each grants), `play_purchases` (one row per granted purchase, `purchase_token_digest` UNIQUE = the idempotency key; raw tokens never stored), and three SECURITY DEFINER, `service_role`-only RPCs: `begin_play_purchase` (server-catalogue check + 6/min rate limit, run BEFORE the provider call), `grant_play_purchase` (replay first → rate limit → product from `play_products` → claim the token → `credit`/`topup` ledger row OR inventory grant), `ack_play_purchase` (records `acknowledged_at`, idempotent). Edge Function `verify-play-purchase` (`verify_jwt = true`, body `{ purchaseToken, productId }`): JWT → pre-flight → `purchases.products.get` (package `app.josspaperar`) → purchased-state + `obfuscatedExternalAccountId` = caller check → grant → `purchases.products.acknowledge` after the grant → receipt; a failed ack returns `acknowledged: false` and a replay re-acks without re-granting. Pure helpers in `_shared/playpurchase.ts` (body/response parsing, verdict, refusal→HTTP map, RS256 service-account JWT). New gate `npm run check:play` (72 checks, in `npm run check` + CI) and SQL suite `supabase/tests/play_purchase_grant.sql` (88 assertions); `clan-api-contract.mjs` §14 asserts a signed-in client gets `42501` on all three RPCs.

**Decisions to know:** credits bundles mint credits via ledger `credit`/`topup` (wallet invariant); an offering/decoration purchase writes **no** ledger row (none of the three currencies moves; `play_purchases` + `inventory` are the record — recorded in doc 19 §12.64, PM may want a non-balance audit row). The provider secret is `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (Edge secrets only; USER handoff — Play Console service account + `supabase secrets set`; doc 19 §12.64 has the exact steps and the live-token verification recipe). The client sibling (SCRUM-286 stage 2) must pass `setObfuscatedAccountId(auth.uid())` at purchase or the server refuses the token as `purchase_account_mismatch`.

**Not done here (follow-up cards to pm-coordinator):** the SCRUM-299 kill switch check inside `grant_play_purchase` (owned by `t_e0fa5f4e`, in flight — its flag must be read in the same transaction as the grant) and the RTDN / `voidedpurchases.list` refund rail. **No Play credential is configured; migrations/functions were NOT deployed or pushed to hosted.**

**Evidence:** `npm run check` exit 0 · `npx tsc --noEmit` exit 0 · `deno check --frozen-lockfile --node-modules-dir=auto */index.ts _shared/*.ts` exit 0 · SQL suite 88/88 and clan-api contract 137/137 on an **isolated** local stack (`JossPaperAR_cashrail`, ports 563xx — the shared stack was in use by a sibling card) · five fault injections red→green.

---

### 2026-12-27 · deterministic seq tie-break for consent newest-row ordering (t_e844167c)

**The defect:** the newest-row reads — `record_consent()` and the `submit_burn` / `request_cartoonize` consent gates — ordered consent rows by `"at" desc, id desc`. `at` defaults to `now()`, the TRANSACTION timestamp (constant within one transaction), and `id` is a random uuid, so two same-(user, kind) rows written in ONE transaction tie-break randomly: "latest row wins" was a coin flip. Production exposure was LOW (one row per call, each its own transaction), but a future batch consent import would make the gate read an arbitrary row.

**The fix (migration `20261227180000_consent_records_seq.sql`):** monotonic `seq bigint` (`nextval('consent_records_seq')`, sequence owned by the column) becomes the tie-break after `"at"`; the three readers now order `"at" desc, seq desc`. Existing rows backfill as `epoch_ms(at) + row_number() per (user, kind)`; the sequence advances past the highest backfilled value. The uuid primary key stays — it just left the ordering. The client mirror moved in lockstep (`src/lib/consent.ts` selects + orders `seq`; the check:lib gate that pinned `id` now pins `seq`, mutation-tested red→green).

**Proof (isolated second stack — sibling tasks were sharing the main stack mid-run):** AC8 13/13 autocommit (12 original + new C8) · AC9 5/5 under `-1` · enforcement 22/22 incl. new E13 · full `check:db` green · `npm run check` green (1111/1111 check:lib). New tests C8/E13 write grant+withdrawal in ONE transaction — the tie was CI-invisible (CI runs autocommit, where each do-block is its own transaction). Fault injection with the OLD ordering: RED 3/6 runs per mode (C5+C8 under `-1`, C8 under autocommit, E13 under `-1`); coin-flip demo: uuid tie-break wrong 10/20, seq tie-break 0/20. Backfill proven on real rows (seq = base+1/base+2, idempotent re-run, sequence above max).

⚠️ **Deploy ordering:** the app release must NOT ship before `db push` adds the column (missing column → records-read error → empty consent state → lockout). The migration is safe to push any time (old clients ignore the column). → §4. Sibling cards in the same area: `t_9578f3e3` (clock_timestamp cherry-pick — compatible, finer-grained `at`) and `t_d352dff9` (teardown — same test file; expect an end-of-file merge conflict).
