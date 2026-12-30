# s7/t3 live check — the validate judge on the installed daemon

Daemon: `7c3844315` (pid 1858686), restarted 2026-12-30 21:02 after pushing v2. The insrc MCP server was reconnected.

## Run 1 (validate s7/t3, before this file existed)

The real judge (the installed daemon's CliProvider read-only session) returned four checks:

| Check | satisfied | deferredTo |
|---|---|---|
| On the installed daemon this Task's validation passes on its technical evidence; … listed under deferredChecks … | false (this evidence file was missing) | — |
| Evidence of the live run is recorded in the Story's evidence folder | false (folder absent) | — |
| BUILD-e1bfe4a4e63b6e95-s7 is presented and approved by the user | false | `story-approval` |
| ISSUE-e6fb9375e217de64 is ended as superseded … after insrc_present and the user's yes | false | `story-approval` |

Daemon result: `passed: false`, `testsPassed: true`, `typecheckClean: true`, and

```json
"deferredChecks": [
  { "check": "BUILD-e1bfe4a4e63b6e95-s7 is presented and approved by the user", "evidence": "The BUILD record is \"draft.\" Presentation and explicit user approval belong to the Story approval stage." },
  { "check": "ISSUE-e6fb9375e217de64 is ended as superseded by STORY-e1bfe4a4e63b6e95-s7 through insrc_workflow_end after insrc_present and the user's yes", "evidence": "The ISSUE record in the wsl-s1 worktree is \"draft.\" Ending it as superseded requires presentation and the user's explicit yes after the BUILD approval." }
]
```

What this shows:
- The judge, given s7's Task-boundary prompt, set both approval-worded checks aside with `deferredTo: "story-approval"`.
- The daemon accepted both deferrals (each names presentation or approval) and listed them under `deferredChecks`; neither counted against the Task.
- The two technical checks (this file and the folder) were judged on their own and failed honestly, because this file did not exist yet. Before s7, the two approval checks alone would have failed the Task on every round until after the BUILD approval (ISSUE-e6fb9375).
- Validation wrote no approval: BUILD-e1bfe4a4e63b6e95-s7 stayed draft.

## Run 2 (after this file was committed, 781746983)

The judge again deferred both approval checks, the daemon again listed them under `deferredChecks`, and it marked
the evidence check satisfied. `testsPassed: true`, `typecheckClean: true`, `scopeRespected: true`.

It left the first check unsatisfied: "this Task's validation passes" can only be shown by a passing round, and the
judge reads only earlier rounds, which had failed. That check refers to its own result, so no round can satisfy it.
It is recorded as a known limit of the Task's wording; the behaviour it asks about (deferral of the approval checks,
listed under deferredChecks, failures reported with the verdict) held in both runs.
