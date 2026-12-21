<!-- insrc:artifact ISSUE-056392991699e275 -->

# Recover chat turns whose owning window pid was reused after a crash

## Reproduction

Observed: after a machine crash, the VS Code chat 'Review Managed Temp Cleanup Handover' (session mx9xzsge-yx9jqr, codex provider, plugin 0.5.24) stayed 'working' indefinitely. Its saved head recorded a running turn (liveTurn codex-1796736562908-5) owned by window host pid 9576, CLI pid 135726 (startedAt 3200038). Both processes died in the crash. After the reboot, 9576 was reused as a thread id inside an unrelated process (the ChatGPT/Codex desktop app, /proc/9576/status shows Tgid 9473); on Linux, process.kill(9576, 0) succeeds for a live thread id. Pressing Stop showed 'Could not confirm that the process stopped' and left the chat working; reloading the window and waiting several 60 s observer intervals changed nothing; the observer checkpoint stayed on an older turn (codex-1796656691385-9).

Deterministic reproduction (done): copy the stuck head/rows and chat-output files into a temp root and run the real createChatPanelHost + createFileChatSessionStore + createSessionOutput + codex adapter with processAliveCheck(defaultIsAlive, defaultProcessStartTime). After 18 s of observer passes the head is unchanged (status working, liveTurn present, checkpoint on the old turn). processAliveCheck(9576) returns true while processAliveCheck(135726, 3200038) returns false. Rerunning with only the owner-host check returning false for 9576 finalizes the chat on the first pass (status done, liveTurn cleared, checkpoint advanced to the turn), with or without a host-loss turn-end marker.

Expected: once the owning window and the turn's CLI process are gone, the observer (and Stop / reopening the chat) finalizes the turn as interrupted, even if the window's pid number has since been reused.

## Root cause

The owning window is identified by a bare pid (liveTurn.ownerHostPid) with no process identity, and every 'is the owner still alive?' gate tests it with a liveness probe alone. The CLI pid is identity-checked (liveTurn.startedAt is compared with the live process's start time, so a reused CLI pid reads as departed), but the host pid is not: processAliveCheck(pid) without startedAt reduces to process.kill(pid, 0), which succeeds for any live process or thread that now holds that number. After a reboot, pid reuse is routine, so a dead window can look alive forever.

Three paths share this gate, which is why every recovery route failed:
1. The detached-chat observer skips a session whose owner host looks alive (vscode-plugin/src/chat/chat-panel.ts:864), so it never reads the turn, never writes a checkpoint for it, and never clears liveTurn/status.
2. Following the turn when the chat is opened is refused by the same check (vscode-plugin/src/chat/turn-lifecycle.ts:607), so the reloaded window never takes ownership.
3. Stop on a detached turn calls the lifecycle stop and, when it cannot verify a stop, re-follows the turn (vscode-plugin/src/chat/chat-panel.ts:3728-3733), which is refused by (2), leaving the chat working.

The rest of the recovery machinery is sound: once the owner gate passes, the codex resume path drains the segment to its synthetic 'the turn ended without a result' end, the CLI pid is verified dead, and the observer's existing transition clears liveTurn and sets status done (vscode-plugin/src/chat/chat-panel.ts:1135-1150). The stale chat lock (vscode-plugin/src/chat/session-lock.ts:430-431) and the missing turn-end marker were not blockers; the lock check has the same bare host-pid weakness when cliPid is null.

## Fix intent

Make the owning window's identity verifiable so a reused pid can never stand in for a dead window: record enough identity for the owner host when it takes a turn (as is already done for the CLI pid), and have every owner-host liveness gate (observer skip, follow/reattach, Stop's re-follow, and the chat lock's host-only holder check) treat a pid whose identity no longer matches, or that belongs to an earlier boot, as departed. Existing saved records that carry only a bare host pid must still recover: when the recorded turn's CLI process is verifiably gone, a bare owner pid must not be allowed to block finalization indefinitely. Add a regression test that models the crash case (dead CLI with a start-time stamp, owner host pid held by an unrelated live process, observer checkpoint on an older turn) and asserts the observer finalizes the turn as interrupted.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts:864` — "if (deps.isAlive !== undefined && live.ownerHostPid !== 0 && deps.isAlive(live.ownerHostPid)) continue; // another live window owns it"
- **[[c2]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:607` — "if (original.ownerHostPid !== 0 && original.ownerHostPid !== deps.hostPid && deps.isAlive(original.ownerHostPid)) return; // another window follows it"
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-queue-setup.ts:81-83` — "return (pid, startedAt) => !processDeparted(observeProcess(pid, isAlive, startTimeOf), startedAt);"
- **[[c4]]** `code` `vscode-plugin/src/chat/session-lock.ts:298-306` — "process.kill(pid, 0); return 'present'; ... === 'ESRCH' ? 'absent' : 'unknown'"
- **[[c5]]** `code` `vscode-plugin/src/chat/session-lock.ts:330-333` — "export function processDeparted(observation: ProcessObservation, recordedStart?: number | null): boolean"
- **[[c6]]** `code` `vscode-plugin/src/chat/chat-panel.ts:3728-3733` — "message: 'Could not confirm that the process stopped. Still following this turn.' ... followLiveTurn(stopping);"
- **[[c7]]** `code` `vscode-plugin/src/chat/chat-panel.ts:1135-1150` — "if (caughtUp && checkpointSaved && pidDead0) { ... status: ... 'done'"
- **[[c8]]** `code` `vscode-plugin/src/chat/session-lock.ts:430-431` — "rec.cliPid !== null ? isAlive(rec.cliPid) && sameProcess(rec) : isAlive(rec.hostPid);"
- **[[c9]]** `analyze-bundle` `insrc_analyze_step: vscode-plugin/src/chat detached-turn recovery (liveTurn writers/readers in chat-panel.ts, turn-lifecycle.ts, session-store.ts)`
- **[[c10]]** `step-output` `Reproduction harness run against copies of session mx9xzsge-yx9jqr: processAliveCheck(9576)=true, processAliveCheck(135726,3200038)=false; unchanged head after 18 s; finalized on first pass when owner pid treated as departed`
