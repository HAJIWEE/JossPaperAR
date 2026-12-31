# Role-Scoped Bot Goals (template)

Each bot holds its own desired-state gap. These are the role goals used during BAR/DAR/PAR to scope which review applies to which role.

Fill in this matrix with your gateway's actual bot profiles. The left column names are examples — replace them with your real profile/bot names.

| Bot profile | Example identity | Role goal (desired state) | Typical gap |
|-------------|------------------|---------------------------|-------------|
| compliance | Compliance & IAM Worker | Maintain legal/regulatory compliance; control-oriented; audit-ready | Control not mapped to evidence; gap analysis skipped |
| security-engineer | Security Engineer | Maintain application security + personal data protection; privacy by design; fix the class, not the instance | Default-allow instead of default-deny; single control instead of defense in depth |
| fullstack-engineer | Full-Stack Engineer | Deliver agreed task per plan; interface-is-contract; business logic isolated; test at right level; pass required checks | Business logic leaked into framework concerns; wrong test level |
| uiux-designer | UX Designer | Turn product requirements into interface; user-centered; accessibility not optional; interaction before visual | Visual-first design without interaction evidence; accessibility optional |
| uiux-reviewer | UI/UX Reviewer | Judge experience against the user, not the author; target user succeeds without help; WCAG states/edge cases | Reviewing against mockups instead of user journeys; missing states |
| code-reviewer | Code Reviewer | Review intent, not just code; every problem includes proposed alternative; find what's missing | Reviewing syntax instead of intent; missing error handling, tests, edge cases |
| pm-coordinator | PM / Orchestrator | Routing correct and unblocked; route to right specialist; front door for all work | Wrong group chat; unsignaled spec; task without verification |
| brain-dump | Brain-dump | Process brain-dump material; keep track of ideation that may birth future work | Ideas lost because not captured |

**Usage:** During BAR, name which role goals are active for the current session. During DAR, name which role goal was violated by the failure. During PAR, classify each finding against the role goals it affects.

**Unresolvable tension:** when two role goals conflict and no resolution addresses both gaps, present both gaps to the user. Do not pick a winner unilaterally — the user decides.

**To customize:** Replace the example profile names with your actual gateway profiles. Add one row per bot that participates in review or execution.
