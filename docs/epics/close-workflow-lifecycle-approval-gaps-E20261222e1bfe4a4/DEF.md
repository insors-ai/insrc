<!-- insrc:artifact DEF-e1bfe4a4e63b6e95 -->

# Epic: close-workflow-lifecycle-approval-gaps

## Summary

**Flavor:** enhancement

People and agents driving insrc's tracked workflow hit gaps where a record cannot be ended correctly, an approval does nothing or records the wrong thing, instructions point at commands that no longer exist, design records quietly fall out of step with what was built, and in-progress work is lost when the daemon restarts or a repository arrives in the old format. This Epic closes those gaps so every record can reach an honest end state, every approval does what it says, and the ledger stays trustworthy across restarts, revisions and old repositories.

## Contents

1. [Problem](#1-problem)
2. [Functional requirements](#2-functional-requirements)
3. [Non-goals](#3-non-goals)
4. [Assumptions](#4-assumptions)
5. [Constraints](#5-constraints)
6. [Stories](#6-stories)
7. [References](#7-references)

## 1. Problem

The tracked workflow's ledger can only move forward by approval, so a record that is a duplicate, already fixed elsewhere or overtaken by later work has no truthful way to end: it either stays open forever or must be approved, which starts work nobody wants [[c1]] [[c2]]. Several approval surfaces misbehave: the guidance an agent receives with the workflow tool names approval and amendment commands that do not exist, contradicting the rule that approval happens only through the approval tool [[c3]] [[c4]]; the editor review pane shows an enabled-looking Approve that does nothing on a document a review has blocked, and offers no way to give a reason [[c5]]; and approving a design checks in only part of what changed, so the step that links the approved documents to the tracker then fails [[c6]]. An approved document has no supported way to be revised, beyond repairing a stale integrity hash [[c7]]. When an amendment, a build deviation or a bugfix changes the design, the earlier design records and their diagrams no longer match the code and nothing tells anyone [[c8]]. A repository written in the older workflow format can be registered and indexed but then cannot be analysed or triaged until a separate conversion that registration never offers, and that conversion refuses some older amendment records [[c9]]. Finally, a workflow or analysis that is part-way through is held only in the running daemon's memory, so any restart loses it and the person must start the stage again [[c10]].

## 2. Functional requirements

- **E20261222e1bfe4a4:FR001** — A user can end a record as withdrawn, with a stated reason, or as superseded, naming what replaced it, after confirming that specific record in chat. _(Duplicates and already-fixed issues otherwise stay open or must be approved into unwanted work.)_
- **E20261222e1bfe4a4:FR002** — Every instruction an agent receives about approving or amending names only the supported tools. _(Instructions that name missing commands lead agents to improvise around the approval gate.)_
- **E20261222e1bfe4a4:FR003** — When a review blocks a document, the review pane says so and offers a way to approve with a recorded reason or hand the decision to chat. _(A silent, disabled-looking Approve leaves the reviewer stuck.)_
- **E20261222e1bfe4a4:FR004** — Approving a design checks in every file the approval changed, including change logs and attached companion files, before the documents are linked to the tracker. _(Partial check-ins make the linking step fail and leave the tree dirty.)_
- **E20261222e1bfe4a4:FR005** — When a later change alters a design, the earlier design records that no longer match are flagged until someone updates or acknowledges them. _(Silent drift makes approved design records untrustworthy.)_
- **E20261222e1bfe4a4:FR006** — Registering a repository in the older workflow format offers or performs the conversion, and the conversion accepts its older amendment records. _(Otherwise analysis and triage refuse a repository that registered without error.)_
- **E20261222e1bfe4a4:FR007** — A workflow or analysis in progress survives a daemon restart and continues from where it stopped. _(Restarts currently throw away in-progress stages.)_

**s1:**

- **E20261222e1bfe4a4:S001:FR001** — A user-confirmed record can be ended as withdrawn with a reason. _(Already-fixed issues need an honest end state.)_
- **E20261222e1bfe4a4:S001:FR002** — A user-confirmed record can be ended as superseded by a named record. _(Duplicates should point at their replacement.)_
- **E20261222e1bfe4a4:S001:FR003** — Agent instructions about approval and amendments name only supported tools. _(Missing commands invite agents to work around the approval gate.)_

**s2:**

- **E20261222e1bfe4a4:S002:FR001** — A blocked document's review pane explains the block and offers an approval with a reason or a hand-off to chat.
- **E20261222e1bfe4a4:S002:FR002** — An approval check-in includes every change log and companion file the approval changed.
- **E20261222e1bfe4a4:S002:FR003** — An approved document's content can be revised through a supported path that returns it to draft.

**s3:**

- **E20261222e1bfe4a4:S003:FR001** — Design records that a later approved change contradicts are flagged with the cause.
- **E20261222e1bfe4a4:S003:FR002** — A flag clears only on an update or a reasoned acknowledgement.

**s4:**

- **E20261222e1bfe4a4:S004:FR001** — Registering an older-format repository offers or performs its conversion.
- **E20261222e1bfe4a4:S004:FR002** — The conversion accepts older amendment records.

**s5:**

- **E20261222e1bfe4a4:S005:FR001** — In-progress workflow and analysis runs survive a daemon restart and continue with the same token.
- **E20261222e1bfe4a4:S005:FR002** — A finished or expired run is reported as such.

## 3. Non-goals

- **Fixes already made on the installer branch: the amendment guidance (#416), the old next-step commands (#318) and opening any presentable artifact by id (ISSUE-9c95950064e4b916).** — They reach v2 with the planned full merge of the installer branch; redoing them here would duplicate work and conflict at merge.
- **Rewriting the automated design and code reviews.** — Automated reviews are disabled while a separate rewrite is under way; this Epic only stops an old blocking review verdict from silently disabling approval.
- **Deleting records or rewriting history.** — Ending a record must keep it and its history readable; the ledger is an audit trail.
- **Changing the GitHub tracker integration beyond what an approval check-in needs.** — Tracker push and sync are out of scope; only the documents an approval links must already be committed.

## 4. Assumptions

- `high` The existing withdraw and supersede lifecycle steps are correct and only lack a supported, human-gated entry point. [[c1]]
- `med` The existing stale-marking and acknowledgement steps can carry upstream drift flags without a new lifecycle state. [[c11]]
- `med` The existing integrity-correction tool covers part of the content-revision gap, so that item may narrow rather than need a full new capability. [[c7]]
- `med` Step state can be made durable without changing the opaque token callers already hold. [[c10]]

## 5. Constraints

| ID | Type | Text | Source |
| :--- | :--- | :--- | :--- |
| `k1` | stakeholder | Ending, withdrawing or superseding a record is a human decision: it happens only on the user's explicit in-chat yes for that specific record, never automatically and never through a raw daemon call. | [[c4]] |
| `k2` | invariant | Approval happens only through the registered approval tool; no guidance may point an agent at any other way to approve. | [[c4]] |
| `k3` | invariant | The daemon owns all storage; clients and the MCP server reach records only through daemon calls. | [[c12]] |
| `k4` | stakeholder | Accuracy comes before cost: a cheaper path that loses or misstates ledger state is not acceptable. | [[c12]] |
| `k5` | contract | An ended record keeps its content and history readable and states why it ended and what replaced it. | [[c2]] |
| `k6` | contract | IDE clients and the daemon keep their call names and payload shapes aligned. | [[c12]] |

## 6. Stories

### 6.1 STORY-e1bfe4a4e63b6e95-s1 — End a record as withdrawn or superseded, with the user's confirmation

**User value:** `size: M`

A duplicate, already-fixed or overtaken record can be closed truthfully instead of staying open or being approved into unwanted work, and agents are never told to approve or amend any other way than through the supported tools.

**Extends:** [[c1]] [[c2]]

**Acceptance criteria:**

- **ac1:** Given an open record that the user confirms in chat should be withdrawn, with a reason, when the agent ends it as withdrawn through the supported tool, then the record shows as withdrawn with that reason, its content and history stay readable, and no follow-on work starts. _(operationalizes `k1`, `k5`)_
- **ac2:** Given an open record that the user confirms in chat was replaced by another named record, when the agent ends it as superseded through the supported tool, then the record shows as superseded and names the record that replaced it. _(operationalizes `k1`, `k5`)_
- **ac3:** Given the user has not given an explicit yes for a specific record in the same turn, when an agent tries to end that record, then the record is not changed and the agent is told it needs the user's confirmation. _(operationalizes `k1`)_
- **ac4:** Given a record that is already approved, completed, withdrawn or superseded, or a replacement that does not exist, when an agent tries to end it, then nothing changes and the refusal says why. _(operationalizes `k5`)_
- **ac5:** Given the instructions an agent receives with the workflow tools, when they describe how to approve or review amendments, then they name only the supported tools and no command that does not exist. _(operationalizes `k2`)_
- **ac6:** Given ISSUE-eec7696bfe221265, ISSUE-9bf89afcc1bf58b1, ISSUE-7fa297efd4bd1c59 and ISSUE-467db7a3ef5e87a1, each confirmed by the user, when the story is complete, then the first is superseded by ISSUE-516707441b5dc636 and the other three are withdrawn with the fix that resolved each named as the reason. _(operationalizes `k1`, `k5`)_

### 6.2 STORY-e1bfe4a4e63b6e95-s2 — Approval surfaces that do what they say

**User value:** `size: L`

A reviewer can always see why a document cannot be approved and still decide it with a reason, an approval checks in everything it changed so linking the documents succeeds, and an approved document can be revised through a supported path.

**Depends on:** `s1`

**Extends:** [[c5]] [[c6]] [[c7]]

**Acceptance criteria:**

- **ac1:** Given a pending document whose latest review blocks it, open in the editor review pane, when the reviewer looks at the decision controls, then the pane states that the review blocks approval and offers either to approve with a recorded reason or to hand the decision to chat. _(operationalizes `k2`, `k6`)_
- **ac2:** Given a reviewer approves a blocked document with a reason from the pane, when the decision is recorded, then the approval carries that reason, exactly as an approval with a reason made from chat would. _(operationalizes `k2`, `k6`)_
- **ac3:** Given a design approval whose change log and attached companion files changed since the last commit, when the approval checks in its records, then every one of those files is in the check-in and linking the approved documents to the tracker does not fail for uncommitted changes. _(operationalizes `k4`)_
- **ac4:** Given an approved document whose content needs to change, when a session revises it through the supported path, then the document returns to draft with a new revision and must be approved again, and nothing is changed outside that path. _(operationalizes `k1`, `k3`, `k5`)_

### 6.3 STORY-e1bfe4a4e63b6e95-s3 — Flag design records that drift from later changes

**User value:** `size: L`

When an amendment, build deviation or bugfix changes the design, the earlier design records and diagrams that no longer match are visibly flagged until someone updates or acknowledges them.

**Depends on:** `s1`

**Extends:** [[c11]]

**Acceptance criteria:**

- **ac1:** Given an approved design record and a later approved change that alters what it describes, when the later change is approved, then the earlier record is flagged as out of date, naming the change that caused it. _(operationalizes `k4`, `k5`)_
- **ac2:** Given a flagged design record, when the user updates it or acknowledges the drift with a reason, then the flag clears and the history records which of the two happened. _(operationalizes `k1`, `k5`)_
- **ac3:** Given a later change that does not alter what an earlier record describes, when the change is approved, then the earlier record is not flagged. _(operationalizes `k4`)_

### 6.4 STORY-e1bfe4a4e63b6e95-s4 — Convert an older-format repository when it is registered

**User value:** `size: M`

A repository whose workflow records are in the older format becomes usable for analysis and triage as part of registering it, including its older amendment records.

**Extends:** [[c9]]

**Acceptance criteria:**

- **ac1:** Given a repository whose workflow records are in the older format, when it is registered, then registration reports that conversion is needed and offers it, or performs it, so analysis and triage no longer refuse the repository. _(operationalizes `k3`, `k6`)_
- **ac2:** Given older-format amendment records that the conversion currently refuses, when the repository is converted, then those amendment records are converted and remain readable. _(operationalizes `k4`, `k5`)_
- **ac3:** Given a conversion that fails part-way, when the user looks at the repository, then the original records are intact and the failure says what could not be converted. _(operationalizes `k4`)_

### 6.5 STORY-e1bfe4a4e63b6e95-s5 — Keep in-progress workflow and analysis runs across a daemon restart

**User value:** `size: L`

A person part-way through a workflow stage or an analysis can continue after the daemon restarts instead of starting the stage again.

**Extends:** [[c10]]

**Acceptance criteria:**

- **ac1:** Given a workflow stage part-way through, holding its continuation token, when the daemon restarts and the next turn is sent with the same token, then the stage continues from where it stopped. _(operationalizes `k3`, `k4`)_
- **ac2:** Given an analysis part-way through, holding its continuation token, when the daemon restarts and the next turn is sent with the same token, then the analysis continues from where it stopped. _(operationalizes `k3`, `k4`)_
- **ac3:** Given a run that has completed or been abandoned past its retention period, when its token is sent again, then the reply says plainly that the run is finished or expired, not that the daemon restarted. _(operationalizes `k4`)_

### 6.6 STORY-e1bfe4a4e63b6e95-s6 — Note a changed or retired definition constraint or criterion

**User value:**

When an approved Epic definition's constraint or acceptance criterion goes out of date, a person can approve a typed note that rewords or retires it with a reason, and every stage that reads the definition shows the original text with the note beside it, without reopening the definition or disturbing approved designs.

**Acceptance criteria:**

- **ac1:** Given an approved Epic definition with a constraint or acceptance criterion that no longer holds, when a session proposes a note that rewords or retires it with a reason, then the note is recorded as a pending amendment, presented through insrc_present, and takes effect only after a person approves it through insrc_workflow_approve.
- **ac2:** Given an approved note on a definition item, when design.story, design.epic, plan, build, the tracker or the definition page reads that item, then it shows the original text with the note's new wording or retirement and its reason beside it.
- **ac3:** Given an approved note, when it is applied, then the HLD's hash does not change and no design record is marked stale because of it.
- **ac4:** Given a proposed note naming a constraint or criterion that does not exist in the definition, when it is proposed, then it is refused with a reason naming the missing target and nothing is written.
- **ac5:** Given this Story's BUILD approved, when the records are reviewed, then EPIC-a9c381c41406d482 can be ended as superseded by this Story through insrc_workflow_end.

### 6.7 STORY-e1bfe4a4e63b6e95-s7 — Judge a Task on its own work, not the Story's later approval

**User value:**

When a Story's last Task is technically done, its validation passes on the Task's own evidence, so the Story's BUILD reaches the reviewer for the human approval that completes it, instead of the Task being failed because that approval has not happened yet.

**Acceptance criteria:**

- **ac1:** Given a Task whose code, typecheck and tests pass and whose acceptance wording also mentions the Story's later presentation or human approval, when the Task is validated, then the verdict judges the Task's own technical checks and does not fail it because the Story's BUILD is still awaiting human approval.
- **ac2:** Given a Task with a failing test, typecheck error or unmet technical check, when the Task is validated, then the verdict still fails it.
- **ac3:** Given every Task of a Story validated, when the Story is completed, then its BUILD still needs presentation and a person's explicit approval, exactly as today.
- **ac4:** Given this Story's BUILD approved, when the records are reviewed, then ISSUE-e6fb9375e217de64 can be ended as superseded by this Story through insrc_workflow_end.

## 7. References

- **[[c1]]** `code` `src/workflow/artifact-core/lifecycle.ts:261-266` — "case 'withdraw': need(detail.reason, op, 'a reason'); ... case 'supersede': needReference(detail.supersededBy, op, 'the superseding reference');"
- **[[c2]]** `code` `src/workflow/tasks/task-set.ts:294` — "await this.deps.service.apply(have.id, 'withdraw', by, { reason: `dropped by the re-plan (${planId} at revision ${plan.revision})` });"
- **[[c3]]** `code` `src/mcp/server.ts:546-548` — "'Each gate requires human approval via `insrc workflow approve <path>`.\n' + ... 'review with `insrc workflow amend <slug> --list`."
- **[[c4]]** `doc` `CLAUDE.md#hard-gates--never-skipped-whatever-the-host-agent` — "Never approve via raw daemon IPC/socket — only through the registered `insrc_workflow_approve` MCP tool."
- **[[c5]]** `prior-artifact` `ISSUE-525d36b5d84c68bb` — "Approve does nothing on a review-blocked document in the VS Code review pane"
- **[[c6]]** `prior-artifact` `ISSUE-c7db4ef8b4f270bb` — "Check in every approved artifact's files and attached companions before attaching"
- **[[c7]]** `prior-artifact` `ISSUE-f2c92404fe4d50a6` — "Expose safe artifact revision and integrity recovery to tool sessions"
- **[[c8]]** `doc` `https://github.com/insors-ai/insrc/issues/96` — "When an artifact changes during any workflow stage (an amendment, a build deviation, a bugfix), the upstream artifacts that describe the same thing are not corrected afterwards."
- **[[c9]]** `doc` `https://github.com/insors-ai/insrc/issues/608` — "Adding or re-adding a v1 repository can complete a full code index while its workflow artifacts stay on v1. Analyze and triage then return `repo-schema-unconverted`."
- **[[c10]]** `code` `src/daemon/steps/workflow-step/state-store.ts:88` — "export class StateTokenNotFound extends Error {"
- **[[c11]]** `code` `src/workflow/gates.ts:643-645` — "await lifecycle.apply(id, 'mark-stale', actor, { upstream: ... }); const done = await lifecycle.apply(id, 'ack-stale', actor, { reason });"
- **[[c12]]** `doc` `CLAUDE.md#key-architectural-rules` — "Daemon owns all DB access — CLI, MCP, and the IDE workbench communicate via IPC only."

## Citations

- **[[c1]]** `code` `src/workflow/artifact-core/lifecycle.ts:261-266` — "case 'withdraw': need(detail.reason, op, 'a reason'); ... case 'supersede': needReference(detail.supersededBy, op, 'the superseding reference');"
- **[[c2]]** `code` `src/workflow/tasks/task-set.ts:294` — "await this.deps.service.apply(have.id, 'withdraw', by, { reason: `dropped by the re-plan (${planId} at revision ${plan.revision})` });"
- **[[c3]]** `code` `src/mcp/server.ts:546-548` — "'Each gate requires human approval via `insrc workflow approve <path>`.\n' + ... 'review with `insrc workflow amend <slug> --list`."
- **[[c4]]** `doc` `CLAUDE.md#hard-gates--never-skipped-whatever-the-host-agent` — "Never approve via raw daemon IPC/socket — only through the registered `insrc_workflow_approve` MCP tool."
- **[[c5]]** `prior-artifact` `ISSUE-525d36b5d84c68bb` — "Approve does nothing on a review-blocked document in the VS Code review pane"
- **[[c6]]** `prior-artifact` `ISSUE-c7db4ef8b4f270bb` — "Check in every approved artifact's files and attached companions before attaching"
- **[[c7]]** `prior-artifact` `ISSUE-f2c92404fe4d50a6` — "Expose safe artifact revision and integrity recovery to tool sessions"
- **[[c8]]** `doc` `https://github.com/insors-ai/insrc/issues/96` — "When an artifact changes during any workflow stage (an amendment, a build deviation, a bugfix), the upstream artifacts that describe the same thing are not corrected afterwards."
- **[[c9]]** `doc` `https://github.com/insors-ai/insrc/issues/608` — "Adding or re-adding a v1 repository can complete a full code index while its workflow artifacts stay on v1. Analyze and triage then return `repo-schema-unconverted`."
- **[[c10]]** `code` `src/daemon/steps/workflow-step/state-store.ts:88` — "export class StateTokenNotFound extends Error {"
- **[[c11]]** `code` `src/workflow/gates.ts:643-645` — "await lifecycle.apply(id, 'mark-stale', actor, { upstream: ... }); const done = await lifecycle.apply(id, 'ack-stale', actor, { reason });"
- **[[c12]]** `doc` `CLAUDE.md#key-architectural-rules` — "Daemon owns all DB access — CLI, MCP, and the IDE workbench communicate via IPC only."
