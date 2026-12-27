-- ═══════════════════════════════════════════════════════════════════════════
--  NOTICE VERSION BUMP → n4-2026-12  (t_scrum271_152 · lockstep with NOTICE_VERSION)
--
--  WHY A MIGRATION, NOT A LIVE UPDATE: the policy version must live in the REPO
--  so it is versioned, reviewable, and tied to the frontend NOTICE_VERSION by the
--  lockstep gate (check:lib 34b). A live UPDATE is invisible to the repo and
--  reintroduces the split-brain class (frontend constant vs backend knob diverge
--  silently). Bump the version HERE, in the same release window as the frontend
--  NOTICE_VERSION commit, and let the gate assert the two agree.
--
--  LATEST-WINS: this sorts after the n3 migration (20261226160000), so the gate's
--  newest-setter logic picks n4 as the governing version.
-- ═══════════════════════════════════════════════════════════════════════════
update public.app_config
   set value = '"n4-2026-12"'::jsonb, updated_at = now()
 where key = 'current_notice_version';
