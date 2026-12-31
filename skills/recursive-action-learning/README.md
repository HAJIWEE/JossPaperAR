# Recursive Action Learning — Hermes Skill

A project-agnostic BAR/DAR/PAR (Before / During / Post Activity Review) loop for AI agent workflows, based on the SAF Action Learning Process (ALP) guide.

Each session starts by recontextualizing from last session's PAR notes, runs tasks through your existing review gates, diagnoses failures in-flight (DAR), and closes with PAR notes that feed the next session. The loop is recursive — each cycle changes the system that runs the next cycle.

## What this skill gives you

| File | Purpose |
|------|---------|
| `SKILL.md` | Full procedure: BAR → Execute → DAR → PAR → carry-forward, plus always-on rules and pitfalls |
| `references/role-goal-matrix.md` | Template for your gateway's bot profiles and role-specific goals |
| `references/fmea-threshold.md` | IEC 60812:2018 FMEA scoring (RPN = Severity × Occurrence × Detectability) and starter bands |
| `templates/par-notes.md` | PAR artifact template with 3-2-1 consolidation and FMEA classification |
| `README.md` | This file — setup and onboarding |

## Prerequisites

- Your AI agent runs with a Hermes-like profile that can read/write project files.
- Your project has an existing task routing / review mechanism (Kanban, Jira, group chats, review gates, etc.). This skill layers *above* those — it does not replace them.
- A place to store PAR notes durably (default: `.planning/ACTION_LEARNING.md` in the project root).

## Setup (5 minutes)

### Step 1 — Copy the skill into your profile

Copy this whole directory into your agent profile's skills folder:

```
cp -r skills/recursive-action-learning/ ~/.hermes/profiles/<your-profile>/skills/productivity/
```

Or, if you use a different skills path, copy it wherever your agent loads skills from.

### Step 2 — Fill in the role-goal matrix

Open `references/role-goal-matrix.md`. Replace the example bot profiles with your gateway's actual profiles. For each bot, write:

- **Role goal** — the desired state this bot exists to maintain (e.g., compliance = legality, security = security, implementer = working feature)
- **Typical gap** — the failure mode this bot is prone to

Example for one row:

| Bot profile | Identity | Role goal | Typical gap |
|-------------|----------|-----------|-------------|
| security-engineer | Security Engineer | Maintain app security + personal data protection | Default-allow instead of default-deny |

Do this for every bot that participates in review or execution.

### Step 3 — Calibrate the FMEA threshold

Open `references/fmea-threshold.md`. The starter bands are:

| RPN band | Action |
|----------|--------|
| ≥ 200 | Mandatory mitigation — design change |
| 100–199 | Mitigation recommended — safeguard or inspection |
| < 100 | Monitor |

Severity 9–10 (catastrophic / regulatory failure) overrides any band. IEC 60812:2018 specifies no universal threshold, so recalibrate these bands at your first PAR if they prove too tight or too loose. Document your chosen threshold here.

### Step 4 — Set up the PAR notes file

Copy `templates/par-notes.md` to your project's PAR notes location:

```
cp templates/par-notes.md .planning/ACTION_LEARNING.md
```

If you prefer a different path, update `SKILL.md` Step 1 of BAR accordingly.

### Step 5 — Add a memory pointer

Add one line to your agent's memory (not the full procedure — memory is injected every turn and must stay small):

```
Recursive action learning: skill `recursive-action-learning`; PAR notes at <project-path>/.planning/ACTION_LEARNING.md
```

## How to run it

### BAR — Before Activity Review (session start)

1. Read the last PAR notes from `.planning/ACTION_LEARNING.md`.
2. Restate: current session goal, current state, the gap between them.
3. Name active creative tensions (structure vs emergence, control vs autonomy, speed vs depth, consistency vs adaptability).
4. Name the role-scoped goals in play.
5. For each tension: hold it, resolve it, or escalate to the user if unresolvable.
6. Do not start tasks until the goal and tensions are restated.

### Execute — with your existing review gate

Route tasks through your normal mechanism (Kanban, Jira, group chats). Run your existing SDLC review gates for per-task sign-off. BAR/DAR/PAR sits above those gates as a meta-layer; it does not replace them.

### DAR — During Activity Review (exception only)

Trigger on: failure/blocker, review-gate verdict "changes", or agent detects drift from plan. Not on clean success.

1. Name the failure and the role-scoped goal it violated.
2. Diagnose: what happened, why, what would have prevented it.
3. State the MUST DO that closes the gap (not a MUST NOT DO).
4. Apply the fix if possible; otherwise record for PAR.
5. Gate/tag/script changes → mark for PAR consolidation, do not apply mid-task without approval.

### PAR — Post Activity Review (session / sprint / milestone end)

Triggers: end of session (user-initiated), end of sprint, end of milestone/phase.

1. Recapitulate objectives and what was intended.
2. Collect learning: what went well? what can be improved? what's the next key focus?
3. Consolidate with 3-2-1: 3 observations, 2 success factors → positive actions, 1 thing to focus on.
4. Score each finding with FMEA (S × O × D) to decide if it becomes a rule change.
5. Write PAR notes to `.planning/ACTION_LEARNING.md`.
6. Classify each finding: (a) doc/rule change, (b) tag/process change, (c) no-change with reason.
7. Changes to gates, skills, scripts, or review config → present to user for approval before applying.

## Always-on rules

- **MUST DO by default.** Write rules as desired behaviors ("MUST ensure no secrets enter the diff") not prohibitions.
- **MUST NOT DO only via FMEA** (RPN crosses threshold or severity 9–10) — and even then, prefer positive framing first.
- **Role-scoped goals.** Each review is scoped to a bot's own goal. Conflicts between role goals are creative tension — present both gaps to the user; do not pick a winner unilaterally.
- **BAR lives in session memory; PAR is durable.** Don't write a separate BAR artifact. Carry-forward is PAR → next BAR.
- **Every PAR finding must be classified.** A finding with no disposition is not closed.

## Subagent / worker agent protocol

Subagents and Kanban worker agents spawn sessions outside your direct control, so PAR cannot be user-triggered for them. Instead, BAR/DAR/PAR are **baked into the worker agent's own system instructions**.

- **BAR on spawn (automatic):** worker reads last PAR notes before accepting any task; restates goal, state, gap, tensions; records "no prior PAR — baseline" if none exist.
- **DAR in-flight (automatic):** same triggers as parent (failure/blocker, "changes" verdict, drift); records DAR output for PAR consolidation.
- **PAR at termination (automatic):** worker writes PAR notes before session ends; if killed, leaves `PAR-PENDING` marker on the Kanban card.
- **Parent triggers all profiles to PAR at session end:** at PAR trigger, the parent session asks each role-scoped bot profile (compliance, security-engineer, fullstack-engineer, uiux-designer, uiux-reviewer, code-reviewer, pm-coordinator) to PAR from its own role goal perspective and append a role-scoped entry to the shared PAR notes file. Each profile contributes once; no parent-side consolidation of many individual PARs.
- **Inclusion in instructions:** yes — BAR/DAR/PAR steps belong in the system instructions for any agent executing project tasks, including workers and subagents. If a worker can't access the skill, provide the condensed protocol inline.

## How you know it's working

The loop is closed when the next session's BAR explicitly references a prior PAR finding and the session behaves differently because of it. If the same failure mode recurs three times without a system change, the recursion is broken — escalate the pattern, not the instance.

## Adopting in a new project

1. Copy this directory into your skills path.
2. Fill `references/role-goal-matrix.md` with your gateway's actual bot profiles.
3. Calibrate `references/fmea-threshold.md` to your risk tolerance.
4. Copy `templates/par-notes.md` to your project's PAR notes path.
5. Add the memory pointer.
6. Run one full cycle: BAR → task → DAR (if triggered) → PAR → next BAR reads the PAR.

## Source

Based on: "Coaching and Facilitation in the SAF" (SAF Centre for Leadership Development, Oct 2013) — Action Learning Process (ALP) with BAR/DAR/PAR, 5 Key Principles, multi-level learning, and 3-2-1 consolidation strategy. MUST DO framing, recursive self-improvement, and role-scoped bot goals are additions by the author.
