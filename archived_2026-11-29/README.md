# 🗄️ archived_2026-11-29 — retired documents, kept as evidence

**Created 2026-11-29** during the pre-sprint review (**SCRUM-246**).

⚠️ **Nothing here is deleted.** This folder exists so the working tree stops carrying superseded
documents while their history stays readable — the project's rule is *archive, never delete*, because
an old decision is the cheapest way to explain why today's code looks the way it does.

---

## What is in here

| file | why it was archived |
|---|---|
| `brainstorming-session-1.md` | Session 1 (2026-09-22) ideation. Superseded by `project-summary.md` (the concept) and docs `01`–`20` (every idea in it was either built, rejected by a dated decision, or absorbed into a numbered doc). It had **one** inbound link, in `AppDesignConceptBoard/README.md`, which now points here. |
| `next-ai-context-2026-11-29.md` | The previous live hand-off: **513 KB / 2,656 lines**, every session **S2→S84**. Superseded by a rewritten `next-ai-context.md` (**10.7 KB**) that leads with the **mission**, then where we are. ⚠️ Its own *"Start Here — Current State"* sat at **line 515 of 2,656** — the file's stated first job was buried 19 % down. |
| `follow-up-items-2026-11-29.md` | The previous open-work file: **205 KB** carrying **12** open checkboxes, one section alone **37.7 KB** about accessibility work already ✅ closed. Superseded by a **4.8 KB** file that points at Jira and records what is *settled* so it is not re-opened. |

⚠️ **Both rewrites keep their original paths.** `next-ai-context.md` and `follow-up-items.md` were
**moved here and re-created in place**, so every `[[next-ai-context]]` / `[[follow-up-items]]` link in
the vault still resolves — a rewrite that changed the path would have broken dozens of references to
save nothing.

⚠️ **`src/lib/checks/docs.ts` (`npm run check:docs`) now enforces the outcome**: both files under a
size ceiling, both still pointing here, and — the assertion the owner asked for — **the mission
section and its four non-negotiables still stated**. A trim that drops the vision to save a kilobyte
fails the build.


---

## What deliberately did **NOT** move — and why

The review named two more archival candidates. Both stayed, and the reason is measurable rather
than a matter of taste: **a move has to fix inbound links** (this vault uses `[[wikilinks]]`), and
these are cited as *evidence*, not as drafts.

| folder | inbound references | verdict |
|---|---|---|
| **`prototype/`** | **~10**, including `[[../prototype/README\|prototype/README]]` in doc 05, `[prototype/](prototype/)` in `README.md`, and `CONTRIBUTING.md` §"Specs" | **stays.** It is marked *retired* everywhere already (`README.md` calls it "🧪 Retired prototype (spec, not code)"), so moving it would churn ten references to say what they already say. |
| **`spike/`** | **5**, including `[[../spike/results/RESULTS]]` (doc 07) and `[[../spike/test-images/MANIFEST]]` (doc 03) | **stays.** It is the **evidence for ADR-002** — the 133 runs and the licence manifest behind the locked Path C pipeline. An ADR whose evidence has moved out from under it is worse than one with a tidy neighbour. |

⚠️ **`next-ai-context.md` (513 KB) and `follow-up-items.md` (190 KB) are NOT archived either.**
They are *live*, and they are over-size because they accumulate. The fix for those is to move
**closed items** into `completed-work-archive.md` — an edit, not a relocation. Still open on
SCRUM-246.

---

## The rule for the next archive

```bash
# 1 · count the inbound links FIRST — a move without this is a broken vault
grep -rn '<filename>' --include='*.md' . | grep -v '^./<filename>'
# 2 · git mv (never plain mv — history follows the rename)
# 3 · fix every hit, and record the count in the row above
```

⚠️ In Obsidian a `[[wikilink]]` resolves by **basename anywhere in the vault**, so a bare
`[[old-name]]` keeps working after a move — which is exactly why a moved file can look fine while
every *path-based* reference to it (`../dir/file`, `[text](dir/)`) breaks silently. Fix the paths;
do not trust the wikilink to have caught it.
