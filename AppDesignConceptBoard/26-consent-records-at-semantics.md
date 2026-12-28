# 26 · consent_records.at — timestamp semantics & ordering — t_bd995247

> **Kanban `t_bd995247`** · written 2026-12-27 (decomposed from finding `t_f79b4daa`) · the stable markdown home for the rationale that migration `20261225130000_consent_at_clock_timestamp.sql` carries in its header.

**Provenance.** The change was ratified 2026-12-25 by the JossPaperAR App Dev Group and landed on `main` via [PR #126](https://github.com/HAJIWEE/JossPaperAR/pull/126) (merged 2026-12-27, squash `ebc8636`; card `t_9578f3e3`). Hosted still runs `at default now()` until a `db push` applies `20261225130000` — the hosted push was out of scope for PR #126. Per the AGENTS.md code-comment standard (comments state WHAT; why/how/when live in Markdown), **this doc is the why**. The migration header keeps a condensed version — a documented deviation, consistent across this repo's migrations, but this doc is the durable home.

---

## 1 · Why `now()` was wrong for consent_records.at

- `at` is the **consent audit timestamp**: the moment consent was given or withdrawn, on an append-only history whose only writer is `record_consent()` (SCRUM-251, migration `20261129140000_consent_records_server_written.sql`). A client cannot write it, edit it, or back-date it.
- The original default was `now()` — the **transaction-start** timestamp, frozen for the whole transaction.
- The failure mode: any transaction that writes **two rows of the same kind** (grant then withdrawal in one txn — exactly what the consent test suite does; a future server-side batch path could too, but no live client request can, since each PostgREST RPC runs as its own transaction and nothing calls `record_consent()` twice per request) gives both rows the **identical** `at`.
- The newest-row reads — `record_consent()` (`order by kind, "at" desc, id desc` at the time) and the consent gates (migration `20261227160000_consent_newest_row_gate.sql`, `order by "at" desc, id desc` at the time) — then fell through to the `id desc` tie-break. That column is `gen_random_uuid()`, so **the current consent state became a coin flip**. Main has since re-pointed all three readers at the deterministic `seq` tie-break (migration `20261227180000_consent_records_seq.sql`, PR #128 — current ordering in §4).
- Why it matters: `consent_records` gates the Art. 9 special-category data (ritual data). A non-deterministic consent state is the failure mode — the gate must be deterministic.

## 2 · Why `clock_timestamp()`, and its caveats

The change (migration `20261225130000`, PR #126): `alter column "at" set default clock_timestamp()` — idempotent and replay-safe, affecting **future inserts only**; existing rows keep their recorded `at`. `clock_timestamp()` returns the **actual** current time and advances within a transaction, so successive inserts get distinct values. Verified: two same-transaction inserts → distinct `at`; the suite is green under a single transaction; the autocommit path is unchanged.

Caveats, as ratified in the migration header and evidenced on PR #126:

1. **Per-row evaluation cost.** `now()` is STABLE — every row's default evaluation returns the same frozen transaction-start value. `clock_timestamp()` is VOLATILE — each row's evaluation reads the actual clock. Negligible at consent volumes (a handful of rows per user lifecycle event), but not free for bulk inserts.
2. **Advancing, but neither tie-free, strictly monotonic, nor gap-free.** Successive same-transaction inserts are microseconds apart (as measured), which closes the same-transaction tie in practice — but the clock advances in non-uniform steps (values can jump/gap as well as tie), **can tie on a coarse clock**, and **can move backwards on an NTP step**. It is **not an ordering guarantee**.
3. **Replication & rollback.** The recorded value is the writing node's wall clock and travels with the row as stored data — replicas and PITR restores see the same recorded timestamp, and any cross-node comparison inherits the writer's clock discipline (moot today: the hosted stack is single-primary). A rolled-back transaction takes its rows and their `at` values with it; unlike a sequence (`nextval`), which burns values on rollback and leaves gaps, it consumes no clock values at all. (PR #128's seq tie-break accepts the opposite trade: a monotonic sequence whose values *are* consumed on rollback.)

## 3 · The measured flake that motivated the change

- **~2 of 5 runs failed** — `supabase/tests/consent_server_written.sql` under a **single transaction** (`psql -1`, autocommit off), on the local Supabase stack (supabase CLI 3.8.0, PostgreSQL 17.11): the grant + withdrawal do-blocks share one transaction-start timestamp, and the tie surfaced at **C5** ("…the returned state is FALSE — the latest row wins").
- **Negative fault-test (corroboration):** reverting the default to `now()` made the suite go red **6 of 8 runs**, every failure exactly at C5 — the fix is load-bearing. With `clock_timestamp()`: **5/5 runs green, 12/12 assertions**, and the committed rows show `count(distinct "at") = 2`.
- **Coin-flip mechanism (sibling measurement, PR #128):** with the random-UUID tie-break deciding ties, the wrong row won **10 of 20** trials; with the seq tie-break, **0 of 20**.
- ⚠️ **Measurement condition (evidence integrity):** the first round of `-1` runs was contaminated by a sibling card's (`t_e844167c`) uncommitted seq tie-break hand-applied to the shared local stack, which masked the `at` tie. Every number above was re-verified on a provably clean stack (no `consent_records_seq` object; default `clock_timestamp()`; stack state checked before and after each phase).

## 4 · Ordering semantics — what is and is not guaranteed

**Guaranteed:**

- The **newest row per kind wins**: `record_consent()` orders `kind, "at" desc, seq desc`; the gates (`submit_burn()`, `request_cartoonize()`) order `"at" desc, seq desc` — migration `20261227180000_consent_records_seq.sql` (PR #128, merged `6b5ed34`, 2026-12-27). (PR #126 changes the column *default*, not the ORDER BY; PR #128 re-pointed the tie-break from `id desc` to `seq desc`.)
- For **same-transaction writes**, successive rows get distinct `at` values (microseconds apart, as measured), so "latest row" reflects write order for the tie that motivated the change.
- **Existing rows keep their recorded `at`** — the change is forward-only and replay-safe.

**Not guaranteed:**

- A strict total order from `at` alone. Wall-clock can tie (coarse clock) or step backwards (NTP). If two rows tie on `at`, the **tie-break** decides — not the clock; since PR #128 (`6b5ed34`) that tie-break is the monotonic `seq`, so the newest-row read is deterministic even when `at` ties.
- Honest ordering of **history**: rows written before the change may share an identical `at` (same-transaction), and their true write order is unrecoverable — `(at, id)` is best-effort for them.
- ⚠️ **The consent STATE's correctness must not be described as depending on this column's ordering.** The state is "the latest row per kind"; this change makes the latest row's timestamp honest, nothing more.

**Current ordering (2026-12-27 onward — PR #128, `6b5ed34`):** all three newest-row readers order by
`"at" desc, seq desc`. `consent_records.seq` is a monotonic bigint sequence
(`nextval('public.consent_records_seq')`, NOT NULL; existing rows backfilled as epoch-ms of `at` +
row-number per `(user_id, kind)` ordered by `(at, id)`) from migration `20261227180000_consent_records_seq.sql`.
**The random tie-break no longer exists on main.**

**History — the superseded `id desc` fallback (2026-12-25 → 2026-12-27).** Between `ebc8636` (PR #126) and
`6b5ed34` (PR #128) the state of main was: *"If two rows ever tie on `at`, the `id desc` tie-break in
`record_consent()` still decides, and that tie-break is random (`gen_random_uuid()`)."* It was marked
**provisional** pending sibling card `t_e844167c`; PR #128 landed first. The ratified migration
`20261225130000` is applied and immutable, so its header and its `at` column comment ("Latest-row-per-kind
ordering still falls back to id desc (random) if the clock ties.") keep the pre-#128 wording as
**historical text**, superseded by `20261227180000_consent_records_seq.sql`; this doc is the current
ordering's home.

## 5 · Related

- Migration: [`supabase/migrations/20261225130000_consent_at_clock_timestamp.sql`](../supabase/migrations/20261225130000_consent_at_clock_timestamp.sql) — landed via [PR #126](https://github.com/HAJIWEE/JossPaperAR/pull/126) (merged 2026-12-27, `ebc8636`; card `t_9578f3e3`)
- Sibling: [PR #128](https://github.com/HAJIWEE/JossPaperAR/pull/128) (card `t_e844167c`) — deterministic seq tie-break; **merged 2026-12-27, `6b5ed34`** — superseded §4's historical `id desc` fallback; migration [`20261227180000_consent_records_seq.sql`](../supabase/migrations/20261227180000_consent_records_seq.sql)
- **Jira: none** — this work was tracked on kanban cards only. ⚠️ The keys first cited here for it (`SCRUM-281` / `SCRUM-282`) were never consent_records issues — on 2026-12-28 those two keys were assigned to the **SCRUM-275** PM decision tickets (hosted MFA TOTP drift · SecureStore session-size threshold). Cite the cards: `t_9578f3e3` (clock_timestamp, PR #126) · `t_d352dff9` (test teardown, PR #127) · `t_e844167c` (seq tie-break, PR #128) · `t_bd995247` (this doc, PR #129) · `t_df4bc6e1` (UPDATE/DELETE revoke, PR #130, merged `1b582cb`) — that merge's commit title still carries the `SCRUM-281:` prefix (immutable history; the comment headers were corrected to the card)
- Writer: `record_consent()` — migration `20261129140000_consent_records_server_written.sql` (SCRUM-251)
- Gates: migration `20261227160000_consent_newest_row_gate.sql`
- Tests: `supabase/tests/consent_server_written.sql` (C5; C8 added by PR #128; teardown block + residue self-gate added by PR #127) · `supabase/tests/consent_enforcement.sql` (E13 added by PR #128)
- Posture: [ADR-007](ADRs/ADR-007-privacy-minimal-windowed-one-tap.md) (privacy) · [doc 13](13-privacy-and-retention.md) (privacy & retention) · data model: [doc 07 §5.3](07-system-architecture.md)
