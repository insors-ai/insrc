<!-- insrc:artifact EXT-e1bfe4a4e63b6e95-s7 -->

# Extend: close-workflow-lifecycle-approval-gaps — Judge a Task on its own work, not the Story's later approval

> **Extends Epic `close-workflow-lifecycle-approval-gaps`** — this builds on existing docs + code; no new Epic was created.

**Scope:** S   ·   **New Story:** `s7`

Extends Epic `close-workflow-lifecycle-approval-gaps` (e1bfe4a4e63b6e95) with a Story that takes over ISSUE-e6fb9375e217de64: the build validate judge assesses only the current Task, building on src/daemon/steps/build-step/phases/validate.ts.

## Added Story

### s7: Judge a Task on its own work, not the Story's later approval

**User value:** When a Story's last Task is technically done, its validation passes on the Task's own evidence, so the Story's BUILD reaches the reviewer for the human approval that completes it, instead of the Task being failed because that approval has not happened yet.

**Acceptance criteria:**
- **ac1:** Given a Task whose code, typecheck and tests pass and whose acceptance wording also mentions the Story's later presentation or human approval, when the Task is validated, then the verdict judges the Task's own technical checks and does not fail it because the Story's BUILD is still awaiting human approval.
- **ac2:** Given a Task with a failing test, typecheck error or unmet technical check, when the Task is validated, then the verdict still fails it.
- **ac3:** Given every Task of a Story validated, when the Story is completed, then its BUILD still needs presentation and a person's explicit approval, exactly as today.
- **ac4:** Given this Story's BUILD approved, when the records are reviewed, then ISSUE-e6fb9375e217de64 can be ended as superseded by this Story through insrc_workflow_end.

## Building on

- `prior-artifact` /home/subho/work/dev/insors/insrc/.insrc/tmp/worktrees/wsl-s1/.insrc/artifacts/ISSUE-e6fb9375e217de64.json — The judge refuses the task solely because the later human approval is pending, so BUILD does not appear in the presentation queue.
- `code` src/daemon/steps/build-step/phases/validate.ts

## Next

Proposed HLD amendment `AMD-e1bfe4a4e63b6e95-3` (pending approval — it adds the new Story's boundary).

Approve the HLD amendment (`AMD-e1bfe4a4e63b6e95-3`) and the updated Epic, then run `design.story` for the new Story `s7` to produce its LLD.

```
insrc_workflow_step phase=start workflow=design.story params={"epicHash":"e1bfe4a4e63b6e95","storyId":"s7"}
```
