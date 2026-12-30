-- ═══════════════════════════════════════════════════════════════════════════
--  NOTICE VERSION BUMP → n3-2026-12  (t_ed3d6fc6; ship with the frontend NOTICE_VERSION
--  constant — gate check:lib 34b asserts they agree)
--
--  WHY A MIGRATION, NOT A LIVE UPDATE: the policy version must live in the REPO
--  so it is versioned, reviewable, and tied to the frontend NOTICE_VERSION by the
--  lockstep gate (check:lib 34b). A live UPDATE is invisible to the repo and
--  reintroduces the split-brain class (frontend constant vs backend knob diverge
--  silently). Bump the version HERE, in the same release window as the frontend
--  NOTICE_VERSION commit, and let the gate assert the two agree.
--
--  LATEST-WINS: this sorts after the n2 seed (20261226130000), so the gate's
--  newest-setter logic picks n3 as the governing version.
-- ═══════════════════════════════════════════════════════════════════════════
update public.app_config
   set value = '"n3-2026-12"'::jsonb, updated_at = now()
 where key = 'current_notice_version';
