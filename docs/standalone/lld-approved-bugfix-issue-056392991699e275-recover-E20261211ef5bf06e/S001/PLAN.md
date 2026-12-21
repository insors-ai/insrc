<!-- insrc:artifact PLAN-ef5bf06eac921582-s1 -->

# Plan: STORY-ef5bf06eac921582-s1

## Summary

**Epic:** `lld-approved-bugfix-issue-056392991699e275-recover`
**LLD run:** `wf-1797002658142-zfn2hl`
**LLD effective hash:** `ef5bf06eac92...`

Building this fix threads one new piece of data, the owning window's pid-bound identity, from extension activation into the saved chat turn and the chat lock, and switches the three 'is the owner alive?' checks to compare that identity instead of probing a bare pid. Older records keep today's check plus a bounded fallback in the recovery observer. The work is six small-to-medium edits in the VS Code plugin's chat module, each landed with unit tests, and closes with an integration regression that reproduces the crash scenario.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone bugfix Story; no other Story of this Epic has a BUILD.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Pid-bound owner identity and identity-aware processAliveCheck | S | — | — | unit: processAliveCheck: calls without an identity argument behave exactly as before (CLI start-tick path and bare path); unit: processAliveCheck: identity bound to the same pid decides by identity (absent/different = departed, same = alive); unit: processAliveCheck: an identity reader that throws yields alive; unit: processAliveCheck: an identity bound to a different pid is ignored (legacy path) (ac6); unit: owner identity: format/parse round-trips 'linux:<boot>:<ticks>', splits on first '@', malformed -> no identity | [[c1]] [[c8]] [[c6]] |
| 2 | **`t2`** Add identity fields to LiveTurn and LockFileRecord | S | — | — | unit: session-lock: parseRecord accepts a lock without hostStartedAt (null) and round-trips one with it | [[c2]] [[c3]] [[c9]] |
| 3 | **`t3`** Turn lifecycle writes owner identity and follows by identity | M | — | `t1`, `t2` | unit: turn-lifecycle: follow takes over a turn whose owner pid now carries a different identity; unit: turn-lifecycle: follow still skips a turn whose owner identity matches a live window; unit: turn-lifecycle: start and follow claim write ownerHostPid with this window's identity, overwriting a stale one; unit: turn-lifecycle: detach orphans the turn without ownerHostStartedAt | [[c2]] [[c4]] [[c5]] |
| 4 | **`t4`** Chat lock records and checks host identity | M | — | `t1`, `t2` | unit: session-lock: a host-only lock (cliPid null) whose hostPid now carries a different identity is replaced as stale; unit: session-lock: a legacy lock without hostStartedAt keeps the bare-probe behaviour and parses | [[c3]] [[c4]] [[c5]] |
| 5 | **`t5`** Observer gate by identity, bounded legacy fallback, Stop verified | M | — | `t1`, `t2`, `t3` | integration: chat-panel observer: finalizes a detached turn whose owner pid is held by a different live identity (status done, liveTurn cleared, checkpoint advanced); integration: chat-panel observer: leaves a detached turn alone while its owner identity still matches; integration: chat-panel observer: a legacy liveTurn (no ownerHostStartedAt) with a verifiably dead CLI is finalized only after the grace period, not before; integration: chat-panel Stop: a detached turn with a departed owner identity and dead CLI ends without the 'Could not confirm' loop | [[c5]] [[c6]] |
| 6 | **`t6`** Wire this window's identity at activation | S | — | `t3`, `t4`, `t5` | smoke: plugin build + typecheck passes and the extension activation wiring passes hostStartedAt alongside process.pid; unit: owner identity capture: a throwing reader yields undefined and one warning | [[c4]] [[c6]] [[c9]] |

### 2.1 TASK-ef5bf06eac921582-s1-t1 — Pid-bound owner identity and identity-aware processAliveCheck

In vscode-plugin/src/chat/chat-queue-setup.ts add the owner-identity value format '<pid>@<startedAt>' (format + parse helpers; parse splits on the first '@' only) and an identity reader backed by readProcessIdentity from src/shared/daemon-process.ts; extend processAliveCheck with the optional identityOf reader and optional identity argument per the LLD contract. An identity whose embedded pid differs from the pid being checked, or that is malformed, is ignored (legacy path).

**Acceptance checks:**
- processAliveCheck(pid) and processAliveCheck(pid, startedAt) behave exactly as before (ac5).
- With an identity bound to the same pid: absent pid -> false, different identity -> false, same identity -> true, reader throws -> true (ac5).
- An identity bound to a different pid is ignored and the bare/start-tick path decides (ac6).
- Parsing splits on the first '@' only, round-trips a real 'linux:<boot>:<ticks>' marker, and treats malformed values as no identity.

### 2.2 TASK-ef5bf06eac921582-s1-t2 — Add identity fields to LiveTurn and LockFileRecord

Add optional LiveTurn.ownerHostStartedAt (vscode-plugin/src/chat/session-store.ts) and LockFileRecord.hostStartedAt (vscode-plugin/src/chat/session-lock.ts); parseRecord accepts presence or absence (absent -> null).

**Acceptance checks:**
- A lock file without hostStartedAt parses with hostStartedAt null; one with a string round-trips.
- Typecheck passes with exactOptionalPropertyTypes; existing heads without the field still load.

### 2.3 TASK-ef5bf06eac921582-s1-t3 — Turn lifecycle writes owner identity and follows by identity

Add hostStartedAt to TurnLifecycleDeps and widen its isAlive to accept the identity argument; write ownerHostStartedAt with ownerHostPid at turn start (vscode-plugin/src/chat/turn-lifecycle.ts:471) and follow claim (vscode-plugin/src/chat/turn-lifecycle.ts:619), always overwriting any stale identity; drop it at both detach sites that orphan the turn (vscode-plugin/src/chat/turn-lifecycle.ts:529 and vscode-plugin/src/chat/turn-lifecycle.ts:772); make the follow refusal (vscode-plugin/src/chat/turn-lifecycle.ts:607) pass the recorded identity so a reused owner pid no longer blocks follow.

**Acceptance checks:**
- Follow takes over a turn whose owner pid now carries a different identity (ac2).
- Follow still skips a turn whose owner identity matches a live window (ac2).
- Start and follow claim write pid and this window's identity together, overwriting any stale identity.
- An orphaned liveTurn (ownerHostPid 0) never carries ownerHostStartedAt after either detach path.

### 2.4 TASK-ef5bf06eac921582-s1-t4 — Chat lock records and checks host identity

createFileSessionLocks gains optional hostStartedAt and an identity-aware isAlive; the lock record writes hostStartedAt; the host-only holder check (cliPid null, vscode-plugin/src/chat/session-lock.ts:431) uses the identity when present and the bare probe for legacy locks.

**Acceptance checks:**
- A host-only lock whose hostPid now carries a different identity is replaced as stale (ac3).
- A legacy lock without hostStartedAt keeps the bare-probe behaviour (ac3).

### 2.5 TASK-ef5bf06eac921582-s1-t5 — Observer gate by identity, bounded legacy fallback, Stop verified

In the detached-chat observer (vscode-plugin/src/chat/chat-panel.ts:864) pass the recorded owner identity to isAlive; for token-less records, treat the owner as departed only when the CLI is verifiably departed (liveTurn.pid with startedAt) and the session has been idle for at least 2 x the configured observer interval (observerTimerMs, default 60 s). Add hostStartedAt to ChatPanelHostDeps and pass it to the lifecycle. Same-window and recoverCli pid comparisons stay unchanged. Verify the Stop path (vscode-plugin/src/chat/chat-panel.ts:3728-3733) end to end; if Stop needs its own change beyond the follow gate, record it as a deviation.

**Acceptance checks:**
- Observer finalizes a detached turn whose owner pid is held by a different identity (status done, liveTurn cleared, checkpoint advanced) (ac1).
- Observer leaves a turn alone while the owner identity matches (ac1).
- Legacy record with a dead CLI finalizes only after 2 x observerTimerMs of inactivity, not before; the test uses a shortened observerTimerMs (ac4).
- Stop on a detached turn whose owner identity is departed and whose CLI is dead ends the turn (status leaves 'working') without the 'Could not confirm that the process stopped' loop (ac2).

### 2.6 TASK-ef5bf06eac921582-s1-t6 — Wire this window's identity at activation

In vscode-plugin/src/extension.ts capture readProcessIdentity(process.pid) once (catch -> undefined, warn once), build the identity-aware isAlive via processAliveCheck, and pass hostStartedAt with process.pid to createChatPanelHost and createFileSessionLocks.

**Acceptance checks:**
- Extension builds and activates; hostStartedAt is passed wherever hostPid is passed.
- An identity read failure at activation leaves hostStartedAt undefined and logs one warning.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| processAliveCheck (vscode-plugin/src/chat/chat-queue-setup.ts) | `t1` |
| turn-lifecycle follow / start / detach (vscode-plugin/src/chat/turn-lifecycle.ts) | `t3` |
| createFileSessionLocks holder liveness and parseRecord (vscode-plugin/src/chat/session-lock.ts) | `t2`, `t4` |
| createChatPanelHost observer pass (vscode-plugin/src/chat/chat-panel.ts) with createSessionOutput and a real provider adapter resume | `t5` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails (processAliveCheck identity path; readProcessIdentity consumed)`
- **[[c2]]** `prior-artifact` `LLD s1 dataModelChanges LiveTurn.ownerHostStartedAt`
- **[[c3]]** `prior-artifact` `LLD s1 dataModelChanges LockFileRecord.hostStartedAt`
- **[[c4]]** `prior-artifact` `LLD s1 dataModelChanges dependency bags (hostStartedAt next to hostPid)`
- **[[c5]]** `prior-artifact` `LLD s1 dataModelChanges owner-departure rule (invariant-change)`
- **[[c6]]** `prior-artifact` `LLD s1 errorPaths`
- **[[c8]]** `prior-artifact` `LLD s1 resolved question q555d27ca (pid-bound identity, ac6)`
- **[[c9]]** `prior-artifact` `LLD s1 migration and backwardCompat`
