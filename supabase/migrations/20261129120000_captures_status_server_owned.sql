-- ═══════════════════════════════════════════════════════════════════════════
--  A CAPTURE IS BORN `pending` — THE CLIENT DOES NOT DECIDE ITS STATUS
--  SCRUM-264 · pen test 2026-11-29 · 🔴 CRITICAL
--
-- ── THE DEFECT ──────────────────────────────────────────────────────────────
-- `captures_insert_own` tested only `user_id = auth.uid()`, so the client
-- supplied `status` — a plain column with `default 'pending'`, not a
-- server-owned one. A forged `status = 'styled'` row satisfied `submit_burn`'s
-- only guard (`… where id = v_capture_id and user_id = p_actor and status =
-- 'styled'`, 20261004090000:262-266) and was paid a full award:
--
--   · no camera, and `storage_path` is free text never checked against Storage,
--   · no fal.ai call — `cost_micros` stays NULL,
--   · ⚠️ and no 150-credit PHOTO FEE, because the row never went through
--     `request_cartoonize` at all.
--
--   ⇒ ≤ 16,500 tribute/day (10 photo burns × the 1,650 ceiling) at ZERO cost.
--
-- ⚠️ THE COMMENT BENEATH THE OLD POLICY PROVES THE HALF-FIX: *"status/moderation
-- are the orchestrator's to set, so there is no client UPDATE."* The UPDATE path
-- was closed deliberately; INSERT — the stronger of the two — was left open.
--
-- ── WHY A POLICY, AND NOT A TRIGGER THAT REWRITES THE ROW ──────────────────
-- `storage_path` must stay EXACTLY what the client uploaded
-- (`captures/{uid}/{capture_id}.jpg`). A trigger that generated a new path would
-- point the row at an object that does not exist and break the entire pipeline —
-- a fix that passes the security test and breaks the product.
--
-- So the rule narrows WHAT MAY BE INSERTED rather than silently changing it:
-- a capture is born `pending` and unmoderated, and only the orchestrator
-- (service role — which bypasses RLS) can move it forward.
-- ═══════════════════════════════════════════════════════════════════════════

drop policy if exists captures_insert_own on public.captures;

create policy captures_insert_own on public.captures
  for insert to authenticated
  with check (
    -- the row is the caller's…
    user_id = auth.uid()
    -- ⚠️ …and it must be a NEW capture. This is the rule, not the identity.
    and status = 'pending'
    and moderation is null
  );

comment on policy captures_insert_own on public.captures is
  'A client owns the row but NOT its status: INSERT must be status = pending and moderation IS NULL, so a forged ''styled'' capture cannot reach submit_burn (SCRUM-264). Only the orchestrator (service role) promotes it. The UPDATE path has never been open to clients.';
