---
name: recursive-action-learning
description: Use when running BAR/DAR/PAR reviews across sessions.
version: 1.1.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [action-learning, bar, dar, par, recursive-review, creative-tension, fmea]
    related_skills: [jira-sprint-planning, requesting-code-review]
---

# Recursive Action Learning

## When to Use

Activate this skill when:
- Starting a new session that should recontextualize from prior PAR notes.
- A task fails, is blocked, or a review-gate verdict is "changes" (DAR trigger).
- A sprint, milestone, or phase is closing (PAR trigger).
- The user asks for an After Action Review or Post Activity Review.
- You need to decide whether a finding warrants a MUST DO vs MUST NOT DO rule.

A closed-loop review system: each session starts by reviewing last session's PAR notes, recontextualizes against current conditions, executes tasks through review gates, diagnoses in-flight when things break, and produces PAR notes that feed the next session. The loop is recursive — each cycle changes the system that runs the next cycle.

## Procedure

### 1. BAR (Before Activity Review) — session start

1. Read last session's PAR notes from the project's PAR notes file (default: `.planning/ACTION_LEARNING.md`; configurable per project).
2. Recontextualize: restate the current session's goal, current state, and the gap between them. The gap IS the creative tension — hold it productively rather than collapsing it.
3. For each active role goal, name the desired state (goal) and the current state, then state the gap. Name what MUST DO closes that gap — do not frame around what to avoid.
4. Name the role-scoped goals in play (see references/role-goal-matrix.md template).
5. For each gap, decide: hold it (keep both poles live), resolve it (a single MUST DO closes it), or escalate to the user if two role goals conflict and no resolution addresses both gaps.
6. Do NOT start tasks until the goal and tensions are restated.

### 2. Execute with review gate

1. Route the task to the correct bot/chat per your project's routing mechanism (e.g., `hermes kanban create --workspace <exact-room-name> --goal <exact-command> --context <paths+issue-refs> --tags <labels>` where Kanban is used).
2. Run your project's existing SDLC review gate(s) for task sign-off.
3. The review gate remains the per-task sign-off mechanism; BAR/DAR/PAR sits above it as a meta-layer.

### 3. DAR (During Activity Review) — exception only

Trigger DAR when any of these occur:
- Failure or blocker occurs.
- Review-gate verdict is "changes" (not approve).
- An agent detects drift from plan (task diverged from agreed scope, approach, or constraints).

DAR is NOT triggered on clean success.

DAR procedure:
1. Name the failure and the role-scoped goal it violated.
2. Diagnose: what happened, why, what would have prevented it.
3. State the MUST DO that closes the gap going forward (not a MUST NOT DO).
4. Apply the fix within the current task if possible; otherwise record for PAR.
5. If the fix changes a gate, tag, or script, mark for PAR consolidation (do not apply gate changes mid-task without approval).

### 4. PAR (Post Activity Review) — session/sprint/milestone end

PAR triggers at: end of session (user-initiated), end of sprint, end of milestone/phase.

PAR procedure:
1. Recapitulate the activity objectives and what was intended.
2. Collect learning from all participants/levels:
   - What went well?
   - What can be improved?
   - What should the next key focus be?
3. Consolidate using the 3-2-1 strategy (see templates/par-notes.md):
   - 3 key observations (surface knowledge)
   - 2 key success factors (relational knowledge → reframe as lessons with positive actions)
   - 1 thing to focus on (globalized knowledge → choice for next activity)
4. For each finding, apply FMEA severity × occurrence × detectability (see references/fmea-threshold.md) to decide whether it becomes a rule change.
5. Write PAR notes to the project's PAR notes file.
6. Classify each finding:
   - (a) doc/rule change
   - (b) tag/process change
   - (c) explicit "no change, because…"
7. If a finding touches gates, skills, scripts, or review config, present the change to the user for approval before applying.

### 5. Carry-forward (recursive close)

1. PAR notes are written to the project's PAR notes file at PAR completion.
2. Next session's BAR reads these notes and recontextualizes them against the current session.
3. BAR itself lives in session memory — do not write a separate BAR artifact file.
4. Durable artifact is the PAR file; the next session starts by reading it.
5. Memory holds only a pointer to this workflow, not the register itself.

## Always-on rules

- **MUST DO framing by default.** Write rules as desired behaviors ("MUST ensure no secrets enter the diff") not prohibitions ("MUST NOT commit secrets"). Use MUST NOT DO only when FMEA RPN crosses threshold or severity is 9–10 (see references/fmea-threshold.md for the scoring table). Even then, prefer the positive framing first.
- **Creative tension is the gap, not the conflict.** The tension is the difference between current state and the desired state (goal). Close the gap by articulating what you MUST DO to reach the goal — never by listing what you must not do. MUST NOT DO is only justified via FMEA threshold (see references/fmea-threshold.md).
- **Role-scoped goals.** Every review is scoped to a bot's own goal (see references/role-goal-matrix.md). A security MUST DO is not the same kind of rule as a UI/UX MUST DO; they can conflict, and that conflict is itself the creative tension. Template the matrix with your gateway's actual bot profiles.
- **Escalate unresolvable tensions to the user.** When two role goals conflict and no resolution addresses both gaps, present both gaps and your proposed resolution; the user decides. Do not pick a winner unilaterally.
- **BAR is in session memory; PAR is durable.** Do not create a separate BAR artifact file. The carry-forward is PAR → next BAR.
- **Review gate is not replaced.** SDLC gates remain per-task sign-off; BAR/DAR/PAR is the meta-layer above them.
- **Every PAR finding must map to one of:** (a) doc/rule change, (b) tag/process change, (c) explicit no-change with reason. A finding with no classification is not closed.

## Pitfalls

- **Grep the PAR register before proposing a change — if the same finding appears twice, strengthen the existing rule rather than adding a second copy.** Duplicate findings across sessions mean the previous rule failed, not that the problem was new.
- **Do not let DAR become routine.** DAR on clean success adds ceremony without value; keep it exception-only (failure/blocker, "changes" verdict, drift).
- **Do not let PAR become a lesson list.** A PAR without FMEA classification and a carry-forward action is theater — the loop only closes if the next BAR behaves differently.
- **Do not resolve role tensions unilaterally.** Security blocking a change while implementer wants to ship is an unresolvable tension; present both gaps to the user.
- **Do not put the learning register in memory.** Memory is too small and fact-oriented; PAR notes belong in the project's PAR notes file so they survive and are readable by the next session.
- **Do not apply gate/skill/script changes mid-task.** Capture them for PAR and present for approval; mid-task gate changes invalidate the review chain.

## 6. Subagent / Worker Agent Protocol

Subagents and Kanban worker agents spawn sessions outside your direct control, so PAR cannot be user-triggered for them. Instead, **BAR/DAR/PAR are baked into the worker agent's own system instructions**, and every spawned session runs the loop on its own before terminating.

### BAR on spawn (automatic)
- On session start, the worker reads the last PAR notes from the project's PAR notes file (default `.planning/ACTION_LEARNING.md`) before accepting any task.
- Restates the goal, current state, gap, and active creative tensions for its role.
- If no PAR notes exist yet, records "no prior PAR — starting from baseline."
- Do not start executing until the BAR restatement is complete.

### DAR in-flight (automatic)
- Same triggers as parent BAR/DAR: failure/blocker, review-gate verdict "changes", or drift from plan.
- Not on clean success.
- Records DAR output (failure, violated role goal, diagnosis, MUST DO) for PAR consolidation. Does not close the loop itself.

### PAR at termination (automatic, before shutdown)
- Before a worker session ends — voluntarily or on completion — the worker writes PAR notes to the PAR notes file, or appends to a pending-PAR file if the main file is locked.
- Uses the same 3-2-1 template and FMEA classification.
- **PAR-PENDING marker:** if the worker cannot write PAR (session killed, context exhausted, or crash), it leaves a marker on the Kanban card (e.g., `PAR-PENDING` tag or comment) and records "PAR not run — session terminated."
- The next session's BAR checks for PAR-PENDING markers and treats a missing PAR as a gap to close, not a failure.

### Parent triggers all profiles to PAR at session end

At PAR trigger (end of session / sprint / milestone), the parent session asks each role-scoped bot profile to PAR on the latest from its own role perspective:

- Each bot appends a role-scoped PAR entry to the shared PAR notes file (default `.planning/ACTION_LEARNING.md`).
- Workers that already wrote their own PAR during the session don't need to rewrite; the parent's trigger covers any profile that hasn't PARed yet.
- Parent session PAR includes its own findings plus the role PARs appended by all profiles.
- No reading or consolidating of many individual PARs — each profile contributes once, directly to the shared file.
- The recursive close: next session's BAR reads the shared file and sees all role-scoped PAR entries from the prior session.

**Example PAR entry per role:**
```
## PAR entry — <bot-profile> — <session-id>
Role goal: <role's desired state>
3 observations: ...
2 success factors: ...
1 thing to focus on: ...
FMEA findings: ...
```

### Inclusion in instructions
- Yes — BAR/DAR/PAR steps are included in the system instructions for any agent that executes project tasks, including worker agents and subagents.
- The skill file is the source of truth for those instructions; the agent prompt should point to the skill and the PAR notes path.
- If a worker cannot access the skill, provide the condensed protocol inline in its system prompt.

## When to stop

The loop is closed when the next session's BAR explicitly references a prior PAR finding and the session behaves differently because of it. If the same failure mode recurs three times without a system change, the recursion is broken — escalate the pattern, not the instance.

## Project-agnostic setup

To adopt in a new project:
1. Copy `templates/par-notes.md` into your project's PAR notes location.
2. Copy `references/role-goal-matrix.md` and fill in your gateway's actual bot profiles and role goals.
3. Confirm your FMEA calibration (references/fmea-threshold.md) — IEC 60812:2018 specifies no universal threshold; the starter bands (RPN ≥ 200, 100–199, < 100) are a starting point.
4. Add a memory pointer: `Recursive action learning: skill `recursive-action-learning`; PAR notes at <project-path>/.planning/ACTION_LEARNING.md`.
