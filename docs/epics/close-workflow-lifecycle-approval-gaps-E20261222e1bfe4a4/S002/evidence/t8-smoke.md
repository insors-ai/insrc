# s2/t8 — live smoke check (2026-12-28)

Daemon: installed source at `b76289c7c` (pid 22511). VS Code extension `insors.insrc-vscode@0.5.24`, packaged from `a61104c0c`.

Throwaway repo: `/home/subho/work/tmp/insrc-t8-smoke`, a git repo holding a copy of the
`manage-project-temporary-storage` epic's records (`*05067746c91deddd*` and its `docs/epics/` folder) and the
schema-2 marker copied from this repo (the converter refuses already-approved records, #608, Story s4).
Registered with `repo.add`. The real BUILD in this repo was not touched.

## smoke: pane shows the withhold reason and approves with a recorded reason — PASS

- `workflow.artifactContent` for BUILD-05067746c91deddd-s2: `approvable: false`, `overridable: true`.
- In VS Code (window opened on the throwaway folder, "insrc: Review pending documents", the BUILD selected), the user saw
  under the decision bar: "Not approvable: The "Epic impact:" paragraph does not name s1. Open the BUILD summary … An
  explicit overrideReview passes this check." with the reason field, **Approve with reason** and **Ask in chat**.
- The user typed a reason and pressed Approve with reason; the result line said approved.
- The head after: `lifecycle.approval.override.reason = "Test approval."`, status approved then completed (frozen by
  STORY-05067746c91deddd-s2); change-log entry `operation: approve`, `outcome: { result: override, summary: "Test approval." }`.

Follow-up noted: the withhold text's last sentence ("An explicit overrideReview passes this check") is worded for agents.

## Approval check-in

Not exercised live: the check-in (t3) runs only when the GitHub tracker has `commitArtifacts` on, and the throwaway repo
has no tracker configuration, so the approval made no commit (as designed). Covered by t3's unit tests.

## smoke: insrc_workflow_revise returns an approved throwaway record to draft — PASS

Found first: `insrc_present` reported an approved record only as `notPending`, with no digest, so revise could not reach
the records it exists for. Fixed in `b76289c7c` (workflow.revisionPresentable; `revisable` / `revisionDigests` /
`revisionContent` on insrc_present), daemon restarted on it, MCP reconnected.

- `insrc_present(["DEF-05067746c91deddd"])` on the throwaway repo: `presented: []`, `notPending: []`,
  `revisable: ["DEF-05067746c91deddd"]`, `revisionDigests` `51ac82c0…d503`, `revisionContent` with status `approved` and
  the full body.
- The user was shown the one-field change (non-goal 4's rationale gains " (t8 revise smoke)") and said "go ahead".
- `insrc_workflow_revise` with that digest and reason "t8 smoke: revise an approved record back to draft" returned
  `{ artifactId: DEF-05067746c91deddd, status: draft, revision: 2, headHash: 88f96470…ced }`.
- On disk: the body equals the intended body; change-log entry `operation: update`, status approved → draft,
  `outcome: { result: revised, summary: <the reason> }`; DEF.md re-rendered with the new text. Nothing was approved.

Not covered: the VS Code pane does not open an approved record for revision; the summary the user says yes to is built
from `revisionContent`, as for a correction.

## Cleanup

The throwaway repo was unregistered with `repo.remove` and deleted after the checks.
