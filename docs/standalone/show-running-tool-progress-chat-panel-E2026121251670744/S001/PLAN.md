<!-- insrc:artifact PLAN-516707441b5dc636-s1 -->

# Plan: STORY-516707441b5dc636-s1

## Summary

**Epic:** `show-running-tool-progress-chat-panel`
**LLD run:** `wf-1797070156507-ffy770`
**LLD effective hash:** `ed80949ac630...`

The build adds one live-only event kind to the chat's event contract, teaches the Claude and Codex stream mappers to emit start and progress information they currently drop, and carries two small pieces of mapper state through the existing decoder checkpoint so a re-attached window draws no duplicate rows. The panel then shows every live tool row as running with its own ticking timer, applies Claude heartbeats and background-task state to the right row, and puts the latest description in the turn bar without saving on every heartbeat. A final smoke check in the installed extension confirms the behaviour for Claude, Codex and Vibe.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Add the live-only tool-progress TurnEvent kind | S | — | — | unit: TURN_EVENT_KINDS includes tool-progress alongside every prior kind and contractTurnEvents pins one example per kind; unit: markerFor returns null for tool-progress in the host mapper and the webview mirror | [[c1]] [[c9]] |
| 2 | **`t2`** Carry startedCalls and taskCalls in the decoder checkpoint | M | — | — | unit: decoder checkpoint snapshot carries startedCalls and taskCalls and a decoder restored from it holds them; integration: detached observer checkpoint carries startedCalls and taskCalls across a resumed pass like toolCommands | [[c2]] [[c9]] |
| 3 | **`t3`** Map Claude heartbeats and task events to tool-progress | M | — | `t1`, `t2` | unit: claude tool_progress maps to tool-progress keyed by parent_tool_use_id with elapsedMs and description; unit: claude task_started / task_updated / task_notification map to background and terminal tool-progress; unit: claude permission_denied and other system subtypes are unchanged and id-less lines emit nothing | [[c3]] [[c7]] |
| 4 | **`t4`** Draw Codex tool rows at item.started | M | — | `t1`, `t2` | unit: codex item.started draws the tool-call and the matching item.completed yields only the result; unit: codex item.completed without a start, file_change and mcp present declaration keep their mapping; unit: codex decoder restored with startedCalls emits no duplicate row; unit: vibe completed effect still maps to tool-call plus tool-result | [[c4]] [[c5]] [[c7]] |
| 5 | **`t5`** Project tool descriptions into the turn progress label | S | — | `t1` | integration: chat-panel tool-progress adds no transcript row and same-description heartbeats save once; integration: chat-panel new tool description updates the turn progress label | [[c1]] [[c6]] |
| 6 | **`t6`** Show a running chip with a per-row timer on live tool rows | M | — | `t1` | integration: live tool row shows a running chip whose elapsed time advances each second; integration: paired result replaces the running chip with the final duration and stops ticking; integration: turn end stops a still-running row and replayed rows never show a chip | [[c6]] [[c7]] |
| 7 | **`t7`** Apply tool-progress events to running and background rows | M | — | `t5`, `t6` | integration: tool-progress corrects a row's elapsed time and shows the description; unknown callId draws nothing; integration: background task chip on a paired row ticks until completed progress and stops at turn end | [[c6]] [[c7]] [[c8]] |
| 8 | **`t8`** Smoke-check running rows in the installed extension | S | — | `t3`, `t4`, `t7` | smoke: installed extension shows running rows for Claude and Codex and the unchanged turn bar for Vibe | [[c8]] |

### 1.1 TASK-516707441b5dc636-s1-t1 — Add the live-only tool-progress TurnEvent kind

Add the 'tool-progress' variant to the TurnEvent union, append it to TURN_EVENT_KINDS, add one example to contractTurnEvents, and make markerFor (host and webview mirror) return null for it so rowForEvent persists nothing and the webview draws no fallback row.

**Acceptance checks:**
- TURN_EVENT_KINDS contains every prior kind plus 'tool-progress' and contractTurnEvents has exactly one example per kind
- markerFor and its webview mirror return null for a tool-progress event
- rowForEvent returns undefined for a tool-progress event
- tsc passes for the extension

### 1.2 TASK-516707441b5dc636-s1-t2 — Carry startedCalls and taskCalls in the decoder checkpoint

Add optional startedCalls and taskCalls to TurnState and every decoderState / liveTurn decoder / observer checkpoint type, snapshot and restore them exactly like toolCommands through cli-adapter.ts, session-store.ts, turn-lifecycle.ts and chat-panel.ts detached observation. Absent fields keep today's behaviour.

**Acceptance checks:**
- A decoder started with decoderState.startedCalls/taskCalls has them in its TurnState
- The checkpoint snapshot, liveTurn decoder and observer checkpoint carry both fields when set and omit them when unset
- Existing toolCommands/editPaths checkpoint tests still pass

### 1.3 TASK-516707441b5dc636-s1-t3 — Map Claude heartbeats and task events to tool-progress

In the Claude mapper, map tool_progress to tool-progress keyed by parent_tool_use_id (or tool_use_id without '-heartbeat-N'), and system task_started / task_updated (via taskCalls) / task_notification to tool-progress with running/completed/failed/stopped and background; emit nothing when no call id resolves; keep permission_denied and other system subtypes unchanged.

**Acceptance checks:**
- Recorded tool_progress lines map to tool-progress with callId, elapsedMs and description
- task_started with is_backgrounded maps to a running background tool-progress and records taskCalls; task_updated and task_notification map to terminal states
- permission_denied still yields the approval card and other system subtypes still yield the thinking status
- Lines without a resolvable id yield no event

### 1.4 TASK-516707441b5dc636-s1-t4 — Draw Codex tool rows at item.started

In the Codex mapper, map item.started for command_execution / tool_call / mcp_tool_call to the existing tool-call (with present declared once) and record the id in startedCalls; item.completed for a started id emits only the result and removes the id; unstarted ids and file_change keep today's mapping. The Vibe effect mapping stays unchanged.

**Acceptance checks:**
- item.started yields one tool-call with callId; the matching item.completed yields only the tool-result
- item.completed without a prior start yields today's tool-call plus result
- An mcp_tool_call insrc_present declaration is emitted once
- A decoder restored with startedCalls emits no duplicate row
- The Vibe effect mapping is unchanged: a completed effect still yields tool-call plus tool-result

### 1.5 TASK-516707441b5dc636-s1-t5 — Project tool descriptions into the turn progress label

In appendEvent, a running tool-progress with a description sets SessionProgress to {phase:'working', label: description} via setTurnProgress (saving and posting only on change); tool-progress never becomes a transcript row and elapsed time never enters SessionProgress.

**Acceptance checks:**
- A tool-progress adds no transcript row
- Repeated heartbeats with the same description cause one progress change and one save
- A new description updates the label and posts turn-progress

### 1.6 TASK-516707441b5dc636-s1-t6 — Show a running chip with a per-row timer on live tool rows

In the webview tool-row registry: rows drawn from live tool-call events (vm.meta.live set by the turn-event dispatch) get a running chip with a shared 1-second ticker; the paired result replaces the chip with the final duration and stops ticking; at turn end (done/error) still-running rows stop ticking and show that no result arrived; a user row clears tracked rows; rows from a restored transcript or an older page never get a chip.

**Acceptance checks:**
- A live tool-call row shows 'running' with elapsed time advancing on the 1-second tick without provider events
- The paired result replaces the chip with the final duration and stops ticking; pairing order unchanged
- At turn end a still-running row stops ticking; a user row clears tracked rows
- Replayed or paged rows never show a chip; the ticker stops when no row runs

### 1.7 TASK-516707441b5dc636-s1-t7 — Apply tool-progress events to running and background rows

Route 'tool-progress' through the webview turn-event dispatch to the registry: correct a row's elapsed time from elapsedMs, show the description, keep recent live rows in a bounded by-callId map after pairing, and show/stop a background chip from background running/completed/failed/stopped progress; ignore unknown call ids with no fallback row.

**Acceptance checks:**
- tool-progress for a row's callId corrects elapsed time and shows the description
- An unknown callId is ignored and draws no fallback row
- A background task chip on an already-paired row ticks until a completed progress arrives, and stops ticking at turn end
- A completed progress for a row already paired does not reopen it

### 1.8 TASK-516707441b5dc636-s1-t8 — Smoke-check running rows in the installed extension

Package and install the extension, then record the user's observation of a long Claude Bash command, a long Codex command and a Vibe turn as durable reported evidence under the issue's docs folder.

**Acceptance checks:**
- Reported evidence file committed under docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/ recording Claude and Codex running rows with advancing elapsed time and Vibe's unchanged turn bar

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| claude mapper: tool_progress -> tool-progress (parent_tool_use_id, '-heartbeat-N' fallback, elapsedMs, description) | `t3` |
| claude mapper: task_started / task_updated (via taskCalls) / task_notification -> tool-progress with background and terminal states; no thinking status for these subtypes | `t3` |
| claude mapper: permission_denied and other system subtypes unchanged; lines without a resolvable id emit nothing | `t3` |
| codex mapper: item.started -> tool-call (command_execution, tool_call, mcp_tool_call with present declared once); item.completed after start -> result only; completed without start -> today's tool-call + result; file_change unchanged | `t4` |
| vibe mapper: effect mapping unchanged (completed effect -> tool-call + tool-result) | `t4` |
| decoderState: startedCalls and taskCalls checkpointed and restored; a re-attached codex decoder emits no duplicate row | `t2`, `t4` |
| markerFor('tool-progress') is null in the host mapper and its webview mirror | `t1` |
| TURN_EVENT_KINDS contains every prior kind plus 'tool-progress' | `t1` |
| contractTurnEvents has exactly one example per runtime kind, including a tool-progress example | `t1` |
| chat-panel host: a tool-progress produces no transcript row; repeated heartbeats with the same description cause one setTurnProgress change and one save, not one per heartbeat; a new description updates the turn bar label | `t5` |
| webview registry: a live tool-call row shows a running chip whose elapsed text advances on the 1-second tick with no provider event | `t6` |
| webview registry: tool-progress with elapsedMs corrects the row timer and shows the description; unknown callId is ignored without a fallback row | `t7` |
| webview registry: the paired tool-result replaces the chip with the final duration and stops ticking; pairing order unchanged | `t6` |
| webview registry: background task chip on an already-paired row ticks until a completed progress arrives | `t7` |
| webview registry: at turn end a still-running foreground row stops ticking and shows no result arrived; a user row clears tracked rows | `t6` |
| webview registry: rows replayed from a restored transcript or an older page never show a running chip | `t6` |
| Installed VS Code extension: a Claude turn running a multi-minute Bash command shows a running row with advancing elapsed time and the heartbeat description | `t8` |
| Installed VS Code extension: a Codex turn running a long command shows its row at start with advancing elapsed time | `t8` |
| Installed VS Code extension: a Vibe turn shows the turn bar timer and the completed row at the end | `t8` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails (TurnEvent tool-progress, TURN_EVENT_KINDS, markerFor, rowForEvent, appendEvent)`
- **[[c2]]** `prior-artifact` `LLD s1 dataModelChanges: TurnState and decoderState (startedCalls, taskCalls)`
- **[[c3]]** `prior-artifact` `LLD s1 dataModelChanges: Claude stream mapping`
- **[[c4]]** `prior-artifact` `LLD s1 dataModelChanges: Codex stream mapping`
- **[[c5]]** `prior-artifact` `LLD s1 dataModelChanges: Vibe stream mapping (unchanged)`
- **[[c6]]** `prior-artifact` `LLD s1 dataModelChanges: webview tool-row registry, and contractDetails appendEvent/toolRow/takePending`
- **[[c7]]** `prior-artifact` `LLD s1 errorPaths (errorCases, edgeCases, invariantsToPreserve)`
- **[[c8]]** `prior-artifact` `LLD s1 testStrategy (unit, contract, integration, smoke levels and acceptance mapping ac1-ac7)`
- **[[c9]]** `prior-artifact` `LLD s1 migration (additive steps and backward compatibility)`
