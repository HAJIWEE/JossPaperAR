-- ═══════════════════════════════════════════════════════════════════════════
--  consent_records."at" — the WRITE time, not the transaction-start time
--  Ratified 2026-12-25 (JossPaperAR App Dev Group) · pre-work for the test-runner task
--
--  `at` is the consent audit timestamp: the moment consent was given or
--  withdrawn on an append-only history (record_consent(), SCRUM-251). It was
--  `timestamptz not null default now()`. ⚠️ `now()` is the TRANSACTION-START
--  timestamp — frozen for the whole transaction. Any transaction that writes
--  two rows of the same kind gives both rows the IDENTICAL `at`. The consent
--  test does exactly this (grant then withdrawal in one txn); a future
--  server-side batch path could too — but NO live client request can, since
--  each PostgREST RPC runs as its own transaction and nothing calls
--  record_consent() twice per request. "The latest row wins" then falls back
--  to the tie-breaker `id desc`, where `id` is `gen_random_uuid()`: the
--  current state becomes a coin flip. Measured: consent_server_written.sql
--  under a single transaction failed ~2 of 5 runs on this tie.
--
--  `clock_timestamp()` returns the ACTUAL current time and advances within a
--  transaction, so successive inserts get distinct values (verified: two
--  same-transaction inserts → distinct `at`; the suite is 6/6 green under a
--  single transaction, autocommit path unchanged).
--
--  ⚠️ WHAT THIS DOES **NOT** GUARANTEE — read before "fixing" it:
--    · `clock_timestamp()` is WALL-CLOCK. It can tie on a coarse clock and can
--      move BACKWARDS on an NTP step. It closes the same-transaction tie
--      (successive inserts are microseconds apart, as measured) — it is NOT an
--      ordering guarantee. If two rows ever tie, the `id desc` tie-break in
--      record_consent() still decides, and that tie-break is random. A
--      monotonic sequence tie-breaker is the airtight version; it is tracked
--      as a separate finding, NOT implied by this default.
--    · The consent STATE's correctness (the Art. 9 special-category gate for
--      ritual data) must not be described as depending on this column's
--      ordering. The state is "the latest row per kind"; this change makes the
--      latest row's timestamp honest, nothing more.
--
--  Replay-safe: `alter column … set default` is idempotent — re-running is a
--  no-op. A NEW migration, never an edit to the applied
--  20261129140000_consent_records_server_written.sql. Changes behaviour for
--  FUTURE inserts only; existing rows keep their recorded `at`.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.consent_records
  alter column "at" set default clock_timestamp();

comment on column public.consent_records."at" is
  'Consent audit timestamp — when this grant/withdrawal was WRITTEN (server-authoritative, '
  'record_consent() is the only writer; a client cannot back-date it). ⚠️ Uses '
  'clock_timestamp() so it reflects actual write time and ADVANCES within a transaction — '
  'NOT now() (transaction-start, which froze same-transaction rows to identical values and '
  'made "latest row wins" a coin flip over the random id tie-break). ⚠️ NOT an ordering '
  'guarantee: wall-clock can tie on a coarse clock or step back on NTP; a monotonic sequence '
  'tie-break is tracked separately. Latest-row-per-kind ordering still falls back to id desc '
  '(random) if the clock ties.';
