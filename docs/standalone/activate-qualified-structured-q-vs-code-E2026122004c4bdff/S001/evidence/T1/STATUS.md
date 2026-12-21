# T1 integration checkpoint

PLAN-04c4bdff636fc8b9-s1 is approved; all 19 task records were created. Automatic tracker publication/attachment remains deferred at user direction under ISSUE-467db7a3ef5e87a1. No tracker configuration or synthetic Define was introduced.

Isolated integration branch: `build/qa-rollout-04c4bdff-integration`.
Worktree: `/home/subho/work/dev/insors/insrc-rollout-04c4bdff-integration`.
Merge commit: `5405621df87cff08985a4114b99923eeaadf0bc3`.
Parents: `9870d566970839959546207b8bbe1cf6edac5df3` and `99b9de227557785ae99e93f61e72b17d0681bcbd`.

Five conflicts resolved by retaining both branches' behavior: host identity plus disabled Q&A policy/recovery composition; transcript-log counts plus owner identity; live tool progress/ticker cleanup plus Q&A recovery exports; both lock regression groups and both host regression groups. Merge is its own commit with the Story trailer. Source conflict files passed whitespace checks.

## Validation

Node22.22.1 and locked offline dependency installs completed in the isolated checkout. Direct source tests passed100 wiring +91 renderer +22 session-lock cases. The canonical coordinator run `fd0639a9-c5e2-4a4e-bb61-2cc235168c69` completed its build and five test files, but chat-panel emitted330 passing cases without final TAP counts or process exit. That suite was deliberately interrupted through the exact owned coordinator (PIDfd/SIGTERM) and is incomplete, not a passing qualification. Retained results and cleanup are adjacent. No formal MCP Task validation was submitted against the unmerged main checkout.

## Blocking handoff

Main checkout fast-forward admission of the already-created merge commit was refused by Git because it would overwrite unrelated dirty `vscode-plugin/assets/insrc-daemon-install.sh`. The main HEAD remains `9870d566970839959546207b8bbe1cf6edac5df3`. No reset/stash/force-push or installer edit was made. That work needs owner handoff or explicit authorization to preserve/reapply it before integrating.

`working-tree-before.json` records655 dirty file digests. `working-tree-after.json` records concurrent changes in main source/evidence files during this work; they were not reverted or incorporated into this isolated merge. This is a preservation record, not a claim that the active main checkout was frozen. The coordinator's asset sync generated a dirty installer copy inside the isolated checkout; it is uncommitted and separate from the main checkout's installer edit.

T1 remains incomplete; T2 has not started. No production install, storage migration, activation or live provider invocation was performed. Future validation must use the actual integrated source state and must not substitute this isolated run for current-source qualification.

## Resumed after user merge — 2026-12-21

User completed the merge independently as `d81389cb8`; upstream `99b9de227` is incorporated and the installer overlap is resolved. The earlier isolated merge `5405621df` itself is not an ancestor; its lock/renderer/turn-lifecycle resolutions match the current merged commit exactly. Extension and session persistence have later changes, so isolated test results remain historical. Current-source T1 validation is now required. No unrelated working edits were modified on resumption. See `MERGE-RESUMED.json`.

## Accepted post-merge preservation baseline — 2026-12-21

User explicitly accepted the current merged checkout as the new preservation baseline. `PRESERVATION-BASELINE-20261221.json` is the controlling preservation snapshot from that handoff; `PRESERVATION-CHECK-20261221.json` verifies every captured dirty file remained byte-identical across the already-up-to-date upstream merge check. This does not retroactively certify the original655-file snapshot: its drift and the first failed verdict remain historical and unverified. No reset, stash, source overwrite or configuration change occurred. T1 must still pass registered validation before T2.
