# 🗄️ Archived 2026-12-30 — `follow-up-items.md` §1 Sprint-4 narrative

Moved out of `follow-up-items.md` §1 to keep that context file under its 30.0 KB ceiling (check:docs).
Nothing was deleted. Pointer left in `follow-up-items.md` §1.

---

**Sprint 4** (2026-11-29 → 2026-12-16) held 14 tickets: SCRUM-246, SCRUM-247, SCRUM-249, SCRUM-250,
SCRUM-251, SCRUM-253, SCRUM-254, SCRUM-257, SCRUM-258, SCRUM-259, SCRUM-260, SCRUM-261, SCRUM-266 and
SCRUM-267 — check Jira for which are still open.

Two public promises were still in question — consent withdrawal (SCRUM-251, now landed) and invite-code
logging (SCRUM-257, needs a decision):

| ticket | what "done" means |
|---|---|
| **`251`** | ✅ **landed 2026-11-30** — onboarding **asks** (doc 13 §5 N1–N4) and `recordConsent()` is called for every kind it asks about; Settings records a **withdrawal**. ✅ **Proven on glass** (`HN…5386`): grant → Settings reads **On** from the server; withdraw → re-entering Settings reads **Off**. |
| **`257`** | your decision on Cloudflare invocation logs (invite codes in a third-party log) |

**`267` closed 2026-11-29** — the storage drain is scheduled (`purge-storage-drain`, 03:50 UTC) *and has
erased a real object on production*, verified against the bucket listing rather than a cached GET.

**`260` verified 2026-11-30 — `production` has never been built, so nothing *could* prove its env.** `eas.json`
carries **no `env` block at all** and `.easignore` excludes `.env`; the runbook's "both build routes load them"
quotes the **`preview`** environment, and `buildProfile: production` returns **zero builds**. Closed structurally
rather than by a note: `eas-build-post-install` → `src/lib/checks/build-env.ts` **fails the build** when
`EXPO_PUBLIC_SUPABASE_URL` or the client key is missing (printing the host, never the key), and
`npm run check:buildenv` asserts that wiring **offline**. ⚠️ The first production build settles the one remaining
assumption — that EAS exports *user* env vars to the hook; a build that fails there is the correct outcome until
it is proven.
