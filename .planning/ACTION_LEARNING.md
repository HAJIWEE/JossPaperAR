# JossPaperAR — Recursive Action Learning PAR Notes

PAR notes file location: `.planning/ACTION_LEARNING.md`
Skill reference: `skills/recursive-action-learning/SKILL.md`
Role goals: see `.planning/ROLE_GOALS.md`

---

## Role-Scoped Bot Goals (JossPaperAR instance)

Filled from gateway profiles. Each bot holds its own desired-state gap.

| Bot profile | Identity | Role goal (desired state) | Typical gap |
|-------------|----------|---------------------------|-------------|
| compliance | Cyber-Blue-Compliance | Maintain legal/regulatory compliance (NIST, ISO27001, SOC2, PCI-DSS); control-oriented; audit-ready; evidence-mapped | Control not mapped to evidence; gap analysis skipped |
| security-engineer | Security Engineer | Maintain app security + personal data protection; privacy by design; fix the class, not the instance | Default-allow instead of default-deny; single control instead of defense in depth |
| fullstack-engineer | Full-Stack Engineer | Deliver agreed task per plan; interface-is-contract; business logic isolated; test at right level; pass required checks | Business logic leaked into framework concerns; wrong test level |
| uiux-designer | Ux-Designer | Turn product requirements into interface (Expo/React Native app + josspaperar.app site); user-centered; accessibility not optional; interaction before visual | Visual-first design without interaction evidence; accessibility optional |
| uiux-reviewer | UI/UX Reviewer | Judge experience against the user, not the author; target user succeeds without help; WCAG 2.2 states/edge cases | Reviewing against mockups instead of user journeys; missing states |
| code-reviewer | Reviewer | Review intent, not just code; every problem includes proposed alternative; find what's missing | Reviewing syntax instead of intent; missing error handling, tests, edge cases |
| pm-coordinator | Senna — Top Orchestrator | Kanban/Jira routing correct and unblocked; route to right specialist; front door for all work; Kanban is handoff layer only | Wrong group chat; unsignaled spec; task without verification |

---

## PAR Notes

### Activity
Session/sprint/milestone: __________
Date: __________
Participants/levels: __________

### Objectives (what was intended)
1. __________
2. __________

### Learning collection
- What went well? __________
- What can be improved? __________
- What should the next key focus be? __________

### 3-2-1 Consolidation

#### 3 Key observations (surface knowledge)
1. __________
2. __________
3. __________

#### 2 Key success factors (relational knowledge → positive actions)
1. __________ → Action: __________
2. __________ → Action: __________

#### 1 Thing to focus on (globalized knowledge for next activity)
- __________

### FMEA classification (for each finding)
| Finding | Severity (1–10) | Occurrence (1–10) | Detectability (1–10) | RPN | Band | Action |
|---------|-----------------|-------------------|----------------------|-----|------|--------|
| | | | | | | |
| | | | | | | |

### Finding classification
| Finding | Class | Disposition |
|---------|-------|-------------|
| | (a) doc/rule change / (b) tag/process change / (c) no-change | Approved / Pending user approval / No change — reason |
| | | |

### Carry-forward to next BAR
- __________

---

### Notes

- This file is appended to at the end of each session/sprint/milestone.
- The next session's BAR reads this file first and recontextualizes against the current session.
- BAR itself lives in session memory — do not write a separate BAR artifact.
- Memory holds only a pointer: `Recursive action learning: skill `recursive-action-learning`; PAR notes at .planning/ACTION_LEARNING.md`
- FMEA bands: RPN ≥ 200 mandatory mitigation; 100–199 mitigation recommended; < 100 monitor. Severity 9–10 overrides any band.
- MUST DO by default; MUST NOT DO only via FMEA threshold or severity 9–10. Prefer positive framing first.

## Subagent / Worker Agent Notes

Subagents and Kanban worker agents spawn outside direct control. Each such session runs BAR/DAR/PAR on its own before terminating:

- **On spawn:** worker reads this file first (BAR on spawn). Restates goal, current state, gap, active tensions for its role. If PAR notes absent, records "no prior PAR — baseline."
- **In-flight:** DAR triggers on failure/blocker, review-gate "changes" verdict, or drift from plan — same as parent sessions.
- **Before shutdown:** worker writes PAR notes here (or to a pending-PAR file if this file is locked). Uses the 3-2-1 template and FMEA table below.
- **If killed:** worker leaves `PAR-PENDING` marker on its Kanban card. Next session's BAR treats missing PAR as a gap to close, not a failure.
- **At session end (parent trigger):** the parent session asks each role-scoped bot profile to PAR from its own role goal perspective and append a role-scoped entry to this shared file. No parent-side consolidation of many individual PARs — each profile contributes once.

| Subagent PAR tracking |
|-----------------------|
| Worker spawned by: __________ |
| Agent type: subagent / worker |
| PAR written: Yes / No / PAR-PENDING |
| Kanban card ID: __________ |
| DAR triggered: Yes / No |
| Role-scoped PAR entry appended by profile: __________ |
| Findings folded into parent PAR: Yes / No / N/A |

