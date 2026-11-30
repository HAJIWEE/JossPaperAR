-- ═══════════════════════════════════════════════════════════════════════════
--  CONSENT IS WRITTEN BY THE SERVER, NOT BY THE CLIENT
--  SCRUM-251 · review 2026-11-29
--
-- ── THE DEFECT ──────────────────────────────────────────────────────────────
-- `consent_records` existed, `delete_my_data` counted it, and **nothing ever wrote
-- to it** — `grep 'insert into public.consent_records'` returned zero, and `grep
-- consent src/` returned zero outside the checks. doc 13 §5 claims consent is
-- recorded *"so withdrawal is as auditable as granting"*; it was not recorded at all.
--
-- ⚠️ AND FIXING IT THE OBVIOUS WAY WOULD NOT HAVE HELPED. The table was
-- client-INSERTable:
--
--     create policy consent_insert_own on public.consent_records
--       for insert to authenticated with check (user_id = auth.uid());
--
-- so any authenticated client could already POST `granted: true` for a notice it was
-- never shown. A row that the client writes proves the client typed it — and GDPR
-- Art. 7(1) puts the burden of *proving* consent on the controller, which is exactly
-- the party whose assertion is in question. **A self-signed consent row is not
-- evidence; it is a note that says "trust me".**
--
-- ── WHAT THIS MIGRATION DOES ────────────────────────────────────────────────
--   1. revokes INSERT from every client role and DROPS the insert policy, so the
--      only writer is a SECURITY DEFINER routine whose actor comes from `auth.uid()`;
--   2. adds `notice_version`, so a row says WHICH wording was agreed to — without it
--      "consent" is a boolean with no referent, and a later copy change cannot be
--      distinguished from the old one;
--   3. adds `record_consent()`, which appends and returns the resulting state.
--
-- ⚠️ THE LIMIT, STATED RATHER THAN IMPLIED: this proves a **server-validated request**
-- recorded the answer. It cannot prove the notice was *rendered on screen* — that
-- would need a server-issued nonce the UI had to echo. What it does buy is real: a
-- client can no longer fabricate the row for another user, cannot back-date it, and
-- cannot edit or delete it afterwards (there is still no UPDATE/DELETE policy).
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.consent_records
  add column if not exists notice_version text;

comment on column public.consent_records.notice_version is
  'Which wording was agreed to (e.g. ''n1-2026-11''). ⚠️ Nullable on purpose: rows written '
  'before SCRUM-251 have no version, and a boolean with no referent is not evidence.';

-- ── 1 · the client loses the ability to write ───────────────────────────────
drop policy if exists consent_insert_own on public.consent_records;
revoke insert on public.consent_records from public, anon, authenticated;

-- ── 2 · the ONE writer ──────────────────────────────────────────────────────
create or replace function public.record_consent(
  p_kind           public.consent_kind,
  p_granted        boolean,
  p_notice_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_state jsonb;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- ⚠️ `granted` is REQUIRED. A NULL would be a third state that neither the enum nor
  -- the UI has a word for, and "we are not sure whether they agreed" is not consent.
  if p_granted is null then
    raise exception 'granted is required' using errcode = '22023';
  end if;

  -- APPEND-ONLY: withdrawal is a NEW row, never an edit (ADR-007 §5). The history is
  -- the audit trail; the latest row per kind is the current state.
  insert into public.consent_records (user_id, kind, granted, notice_version)
  values (v_uid, p_kind, p_granted, nullif(btrim(coalesce(p_notice_version, '')), ''));

  select coalesce(jsonb_object_agg(latest.kind, latest.granted), '{}'::jsonb)
    into v_state
    from (
      select distinct on (c.kind) c.kind::text as kind, c.granted
        from public.consent_records c
       where c.user_id = v_uid
       -- "at" is also a SQL keyword; quoted so the column is unambiguous.
       order by c.kind, c."at" desc, c.id desc
    ) latest;

  return jsonb_build_object(
    'recorded', true,
    'kind', p_kind,
    'granted', p_granted,
    'state', v_state
  );
end;
$$;

comment on function public.record_consent(public.consent_kind, boolean, text) is
  'The ONLY writer of consent_records (SCRUM-251). Appends an append-only row for the '
  'CALLER (auth.uid(), never a parameter) and returns the latest state per kind. INSERT '
  'is revoked from every client role, so a consent row cannot be self-asserted.';

-- `anon` has no auth.uid(), so it could only ever raise — do not advertise it.
revoke execute on function public.record_consent(public.consent_kind, boolean, text)
  from public, anon;
grant execute on function public.record_consent(public.consent_kind, boolean, text)
  to authenticated;
