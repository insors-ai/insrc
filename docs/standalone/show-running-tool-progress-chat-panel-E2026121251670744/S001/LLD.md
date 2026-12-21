<!-- insrc:artifact LLD-516707441b5dc636-s1 -->

# LLD: STORY-516707441b5dc636-s1 — Show running tool progress in the chat panel for every provider

## Summary

**Epic:** `show-running-tool-progress-chat-panel`
**HLD base run:** `wf-1797070156507-ffy770`
**HLD effective hash:** `ed80949ac630...`

Every tool call in the VS Code chat gets a row the moment the provider reports it started, and that row shows it is running with an elapsed time that ticks every second even when the provider is silent. Claude's 30-second heartbeats and background-task events add a description and keep a background task visible on its own row until it finishes; Codex rows now appear when the command starts instead of when it ends. The new progress information is live-only: it never adds transcript rows and only saves the session when the visible description changes. Vibe streams nothing while a tool runs (captured live), so Vibe keeps the existing turn-level progress bar and timer.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [UX](#9-ux)
10. [References](#10-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `TurnEvent`

```typescript
type TurnEvent = /* existing kinds unchanged */ | { readonly kind: 'tool-progress'; readonly turnId: string; readonly callId: string; readonly state: 'running' | 'completed' | 'failed' | 'stopped'; readonly elapsedMs?: number | undefined; readonly description?: string | undefined; readonly background?: true | undefined }
```

**Parameters:**
- `callId: string` — The provider id of the tool call this progress belongs to (Claude tool_use id / parent_tool_use_id, Codex item id); pairs with tool-call.callId.
- `state: 'running' | 'completed' | 'failed' | 'stopped'` — Whether the call (or its background task) is still running or how it ended.
- `elapsedMs: number` _(optional)_ — Provider-reported elapsed time, used to correct the row's local timer.
- `description: string` _(optional)_ — Provider's human description of what the tool or task is doing.
- `background: true` _(optional)_ — Marks a task that keeps running after its tool call returned.

**Returns:** `n/a (event shape)` — A live-only progress fact about one running tool call or background task.

**Preconditions:**
- callId is a non-empty string; events without a resolvable call id are not emitted

**Postconditions:**
- No existing TurnEvent kind changes shape
- A tool-progress event is never persisted to the transcript

### 2.2 `TURN_EVENT_KINDS`

```typescript
export const TURN_EVENT_KINDS: readonly [...existing, 'tool-progress']
```

**Returns:** `readonly TurnEventKind[]` — Runtime list of kinds, now including 'tool-progress' (appended, additive).

**Postconditions:**
- Every prior kind still present
- contractTurnEvents holds exactly one example per kind, including one tool-progress event

### 2.3 `markerFor`

```typescript
markerFor(event: TurnEvent): MarkerLine | null
```

**Parameters:**
- `event: TurnEvent` — Event to map to a lifecycle marker.

**Returns:** `MarkerLine | null` — null for 'tool-progress' (it is never a marker), unchanged for every other kind; the webview mirror returns null too.

**Postconditions:**
- tool-progress never draws a fallback marker row in the webview

### 2.4 `rowForEvent`

```typescript
rowForEvent(ev: TurnEvent, info?: boolean): TranscriptEntry | undefined
```

**Parameters:**
- `ev: TurnEvent` — Event to persist.

**Returns:** `TranscriptEntry | undefined` — undefined for 'tool-progress' (live-only, like status); unchanged for other kinds.

**Postconditions:**
- The saved transcript gains no row from progress events

### 2.5 `appendEvent`

```typescript
appendEvent(s: ChatSession, ev: TurnEvent, info?: boolean): number | undefined
```

**Parameters:**
- `s: ChatSession` — Session receiving the event.
- `ev: TurnEvent` — Event; a running tool-progress with a description updates the turn progress label.

**Returns:** `number | undefined` — Transcript index of a persisted row; undefined for tool-progress.

**Preconditions:**
- The session's turn progress belongs to ev.turnId

**Postconditions:**
- For a running tool-progress with a description, SessionProgress becomes {phase:'working', label: description} through setTurnProgress, which saves only when phase or label changed; an unchanged description (every heartbeat of one tool) causes no save and no turn-progress post
- elapsedMs never enters SessionProgress

### 2.6 `decoderState`

```typescript
readonly decoderState?: { /* existing fields */; readonly startedCalls?: readonly string[] | undefined; readonly taskCalls?: Readonly<Record<string, string>> | undefined }
```

**Parameters:**
- `startedCalls: readonly string[]` _(optional)_ — Codex item ids whose item.started already produced a tool-call row and still await item.completed.
- `taskCalls: Readonly<Record<string, string>>` _(optional)_ — Claude task_id -> tool_use_id, so task_updated (which carries no tool_use_id) maps to its row.

**Returns:** `n/a (checkpoint shape)` — Decoder state that survives detached observation, alongside toolCommands and editPaths.

**Postconditions:**
- A re-attached decoder never draws a second Codex row for an item whose start it already drew
- A missing field behaves exactly like today's decoder

### 2.7 `toolRow`

```typescript
toolRow(vm: ViewModel, host: RendererHost): HTMLElement  /* webview JS */
```

**Parameters:**
- `vm: ViewModel` — tool-command view model; vm.meta.live is true only when drawn from a live turn-event.

**Returns:** `HTMLElement` — The tool row; a live row also carries a running status chip and is registered for per-second ticking by callId.

**Postconditions:**
- Rows drawn from a restored transcript or an older page never show a running chip
- At most a bounded number of rows (the existing PEND bound of 32) are tracked

### 2.8 `takePending`

```typescript
takePending(cmd: string, id: string): PendingRow | null  /* webview JS */
```

**Parameters:**
- `id: string` — Result's call id.

**Returns:** `PendingRow | null` — Unchanged pairing; when the paired row is running, its chip changes from the live timer to the final duration and stops ticking.

**Postconditions:**
- Pairing rules (id first, else id-less by command, else oldest id-less) unchanged

### 2.9 `setProgress`

```typescript
setProgress(text: string, startedAt?: number | null, phase?: string): void  /* webview JS */
```

**Returns:** `void` — Unchanged; still shows the turn-level label and elapsed timer, now fed the tool description when the host projects it.

**Postconditions:**
- Turn-level timer behaviour unchanged for every provider, including Vibe

## 3. Data model changes

### 3.1 `TurnEvent (stream-events.ts)` — field-add

Append the 'tool-progress' variant to the TurnEvent union and to TURN_EVENT_KINDS; add one example to contractTurnEvents. No existing variant changes. The variant is live-only: rowForEvent and markerFor yield nothing for it.

```
+ | { kind: 'tool-progress'; turnId: string; callId: string; state: 'running'|'completed'|'failed'|'stopped'; elapsedMs?: number; description?: string; background?: true }
```

**Call sites:**
- `vscode-plugin/src/chat/stream-events.ts:216`
- `vscode-plugin/src/chat/protocol-contract.ts:45`
- `vscode-plugin/src/chat/markers.ts:46-112`
- `vscode-plugin/src/chat/chat-panel.ts:3628`
- `vscode-plugin/src/chat/chat-panel.ts:3658`
- `vscode-plugin/src/chat/chat-panel.ts:3062`

### 3.2 `TurnState and decoderState (cli-adapter.ts)` — field-add

TurnState gains startedCalls (Set of Codex item ids whose start drew a row) and taskCalls (Claude task_id -> tool_use_id). Both are checkpointed in decoderState next to toolCommands/editPaths and restored the same way on detached observation. An id is removed from startedCalls when its item.completed is mapped and from taskCalls when its task reaches a terminal state.

```
+ startedCalls?: readonly string[]
+ taskCalls?: Readonly<Record<string,string>>
```

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts:145`
- `vscode-plugin/src/chat/cli-adapter.ts:402`
- `vscode-plugin/src/chat/cli-adapter.ts:1969`
- `vscode-plugin/src/chat/cli-adapter.ts:1970`

### 3.3 `Claude stream mapping (cli-adapter.ts claude parser)` — invariant-change

tool_progress -> tool-progress {callId: parent_tool_use_id (or tool_use_id with a trailing '-heartbeat-N' removed when the parent is absent), state:'running', elapsedMs: elapsed_time_seconds*1000, description}. system task_started -> tool-progress {callId: tool_use_id, state:'running', description, background: true when is_backgrounded} and records taskCalls[task_id]; task_updated with a terminal patch.status and task_notification -> tool-progress with state completed/failed/stopped (task_notification uses its own tool_use_id, task_updated resolves it through taskCalls). These subtypes no longer emit the generic thinking status; every other system subtype keeps today's behaviour, including permission_denied. An event without a resolvable call id emits nothing.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts:846`
- `vscode-plugin/src/chat/cli-adapter.ts:883`
- `vscode-plugin/src/chat/cli-adapter.ts:982`

### 3.4 `Codex stream mapping (cli-adapter.ts codex mapper)` — invariant-change

item.started for command_execution / tool_call / mcp_tool_call emits the same tool-call the completed branch emits today (tool, command, mcp, present, callId = item id) and records the id in startedCalls. item.completed for an id in startedCalls emits only what follows the row: the tool-result for command_execution / tool_call (unchanged shape), nothing more for mcp_tool_call; the id is then removed. item.completed for an id not in startedCalls behaves exactly as today (tool-call plus result), so an older Codex or a mid-stream attach still works. file_change and every other item type are unchanged.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts:1063`
- `vscode-plugin/src/chat/cli-adapter.ts:1070`
- `vscode-plugin/src/chat/cli-adapter.ts:1084`
- `vscode-plugin/src/chat/cli-adapter.ts:1106`

### 3.5 `Vibe stream mapping` — invariant-change

No change. Captured evidence (vibe 3.2.3) shows no start or progress row is streamed while a tool runs, so Vibe rows appear at completion as today and Vibe relies on the unchanged turn-level progress bar and timer.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts:1252`
- `vscode-plugin/src/chat/cli-adapter.ts:1273`

### 3.6 `Webview tool-row registry (render-registry.ts)` — field-add

Each pending entry in PEND gains live and running-state fields (status chip node, local start time t0, state). A bounded by-callId map keeps recent live rows after pairing so a background task's later progress can still update its row. One shared 1-second interval ticks every running row and stops when none run. The turn-event dispatch in chat-panel.ts routes 'tool-progress' to the registry (update description/elapsed/state for the row with that callId; ignored when no such row). At turn end (done/error) foreground rows still running stop ticking and show that no result arrived; background rows stop ticking and keep their last state until a later progress event for them arrives. A user row clears both structures as it clears PEND today.

**Call sites:**
- `vscode-plugin/src/chat/render-registry.ts:563`
- `vscode-plugin/src/chat/render-registry.ts:570`
- `vscode-plugin/src/chat/render-registry.ts:576`
- `vscode-plugin/src/chat/render-registry.ts:602`
- `vscode-plugin/src/chat/chat-panel.ts:3062`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **A Claude tool_progress or task event has no usable call id (no parent_tool_use_id, no tool_use_id, or a task_updated whose task_id is not in taskCalls).** (recoverable)
  - Detection: The Claude mapper finds no non-empty string id after checking parent_tool_use_id, tool_use_id (with a trailing '-heartbeat-N' stripped) and taskCalls[task_id].
  - Response: Emit nothing for that line (no tool-progress, no thinking status); never throw.
  - User impact: That one update is not shown; the row's own timer keeps ticking.
- **A provider line is malformed JSON or has unexpected field types (elapsed_time_seconds not a number, description not a string).** (recoverable)
  - Detection: The existing JSON.parse throw path for malformed lines; typeof checks on each optional field.
  - Response: Malformed lines keep today's skip-and-log path; a wrong-typed optional field is omitted from the event rather than coerced.
  - User impact: None beyond a missing description or elapsed correction.
- **A tool-progress arrives for a callId the webview has no row for (row trimmed by the PEND/ROWS bound, page reloaded, or row drawn from a restored transcript).** (recoverable)
  - Detection: The webview registry lookup by callId returns no entry.
  - Response: Ignore the event in the row registry; the host still updates the turn bar label.
  - User impact: Progress shows only in the turn bar for that tool.
- **Codex item.completed never arrives for a started item (process killed, turn cancelled).** (recoverable)
  - Detection: The turn ends (done/error, or the user row of the next turn) while the row is still running.
  - Response: At turn end the webview stops that row's ticker and shows that no result arrived; the adapter drops the id when its TurnState is discarded with the turn.
  - User impact: The row stops counting instead of ticking forever.
- **Detached observation re-attaches a decoder after item.started was mapped but before item.completed.** (recoverable)
  - Detection: decoderState.startedCalls restored at decoder start contains the item id.
  - Response: item.completed for that id emits only the result, so no duplicate row is drawn; without the checkpointed field it falls back to today's tool-call plus result.
  - User impact: No duplicate tool row after a window reload or re-attach.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Claude heartbeats for one tool every 30 s with the same description. | The row's elapsed time is corrected each time; SessionProgress.label is set once, so the session is saved once and no further turn-progress post is sent for unchanged heartbeats. |
| Two Claude tools run concurrently and both send heartbeats. | Each row ticks and shows its own description by callId; the turn bar label follows the latest description received. |
| Claude Bash with run_in_background: the tool result arrives at once, then task_started is_backgrounded=true, later task_notification completed. | The row is paired with its result immediately, then shows a background chip that ticks until task_notification marks it completed (or the turn ends, after which it stops ticking and keeps its last state). |
| A Claude foreground task (is_backgrounded false) whose task_notification arrives before or after the tool result. | Whichever comes first, the row ends up not running; a completed progress for a row already paired does not reopen it. |
| Codex item.started for mcp_tool_call with an insrc_present declaration. | The tool-call with its present declaration is emitted once, at start; item.completed for the same id adds no second declaration. |
| An older Codex that emits only item.completed. | Behaviour identical to today: tool-call plus result at completion, no running chip. |
| Vibe turn with a 75 s tool (vibe-streaming-capture.md). | No per-row running chip; the turn bar shows its existing label and ticking timer; the effect row appears completed at the end as today. |
| A tool finishes in under a second. | The row is drawn and paired almost at once; the chip shows the final short duration and no ticker remains. |
| A tool-progress event replayed from a restored transcript. | Impossible by design: tool-progress is never persisted, so restored chats show completed rows without chips. |

**Invariants to preserve**

- Status ticks are live-only: rowForEvent returns undefined for status; tool-progress follows the same rule and never adds a transcript row. [[c4]]
- setTurnProgress saves the session only when phase or label changes; per-tick elapsed time is never stored in SessionProgress. [[c4]]
- Tool results pair with their pending row by call id first, else among id-less rows by command, else the oldest id-less row; a user row clears pending rows. [[c3]]
- permission_denied still becomes the in-chat approval card; every other system subtype not listed in this design keeps today's thinking status. [[c1]]
- Codex file_change items and every item.completed for an id not started keep today's mapping. [[c2]]
- Detached observation restores decoder state (toolCommands, editPaths) so a re-attached decoder correlates results the same way; new decoder fields are restored the same way and are optional. [[c5]]
- Every prior TurnEvent kind stays in TURN_EVENT_KINDS with an unchanged shape, and contractTurnEvents pins exactly one example per runtime kind. [[c6]]
- The turn-level progress bar and its elapsed timer keep working for every provider, including Vibe. [[c4]]

## 6. Test strategy

**Test framework:** `node:test run through tsx (npx tsx --test), as used by vscode-plugin/src/chat/__tests__/*.test.ts; webview behaviour via the existing fake DOM (vscode-plugin/src/chat/__tests__/fake-dom.ts) used by render-registry and chat-panel tests`

**Test levels**

- **unit** — Pin each provider mapper's new and unchanged mappings from recorded stream lines.
  - Subjects: `claude mapper: tool_progress -> tool-progress (parent_tool_use_id, '-heartbeat-N' fallback, elapsedMs, description)`, `claude mapper: task_started / task_updated (via taskCalls) / task_notification -> tool-progress with background and terminal states; no thinking status for these subtypes`, `claude mapper: permission_denied and other system subtypes unchanged; lines without a resolvable id emit nothing`, `codex mapper: item.started -> tool-call (command_execution, tool_call, mcp_tool_call with present declared once); item.completed after start -> result only; completed without start -> today's tool-call + result; file_change unchanged`, `vibe mapper: effect mapping unchanged (completed effect -> tool-call + tool-result)`, `decoderState: startedCalls and taskCalls checkpointed and restored; a re-attached codex decoder emits no duplicate row`, `markerFor('tool-progress') is null in the host mapper and its webview mirror`
  - Fixtures: `Claude lines copied from docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/claude-stream-sample.md`, `Codex started/completed pairs shaped as docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/codex-stream-sample.md`, `Vibe effect row shaped as docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/vibe-streaming-capture.md`
- **contract** — Keep the TurnEvent contract additive and exhaustive.
  - Subjects: `TURN_EVENT_KINDS contains every prior kind plus 'tool-progress'`, `contractTurnEvents has exactly one example per runtime kind, including a tool-progress example`
- **integration** — Prove the host and webview treat progress as live-only and render running rows correctly.
  - Subjects: `chat-panel host: a tool-progress produces no transcript row; repeated heartbeats with the same description cause one setTurnProgress change and one save, not one per heartbeat; a new description updates the turn bar label`, `webview registry: a live tool-call row shows a running chip whose elapsed text advances on the 1-second tick with no provider event`, `webview registry: tool-progress with elapsedMs corrects the row timer and shows the description; unknown callId is ignored without a fallback row`, `webview registry: the paired tool-result replaces the chip with the final duration and stops ticking; pairing order unchanged`, `webview registry: background task chip on an already-paired row ticks until a completed progress arrives`, `webview registry: at turn end a still-running foreground row stops ticking and shows no result arrived; a user row clears tracked rows`, `webview registry: rows replayed from a restored transcript or an older page never show a running chip`
  - Fixtures: `Fake DOM and fake timers from the existing chat tests`
- **smoke** — Confirm in the installed extension that a long tool call is visibly alive for Claude and Codex, and that Vibe keeps the turn bar.
  - Subjects: `Installed VS Code extension: a Claude turn running a multi-minute Bash command shows a running row with advancing elapsed time and the heartbeat description`, `Installed VS Code extension: a Codex turn running a long command shows its row at start with advancing elapsed time`, `Installed VS Code extension: a Vibe turn shows the turn bar timer and the completed row at the end`
  - Fixtures: `A durable reported-evidence file under docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/ recording the user's observation (screenshots or notes)`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `claude mapper tool_progress -> tool-progress unit test`, `webview registry: tool-progress corrects timer and shows description`, `smoke: Claude long Bash` |
| `ac2` | `codex mapper item.started -> tool-call unit test`, `codex mapper item.completed after start -> result only unit test`, `smoke: Codex long command` |
| `ac3` | `webview registry: running chip elapsed advances with no provider event`, `webview registry: result replaces chip with final duration and stops ticking`, `webview registry: turn end stops a still-running row` |
| `ac4` | `claude mapper task events -> tool-progress unit test`, `webview registry: background task chip ticks until completed` |
| `ac5` | `chat-panel host: tool-progress produces no transcript row`, `chat-panel host: same-description heartbeats cause a single save`, `webview registry: restored rows never show a running chip` |
| `ac6` | `contract: TURN_EVENT_KINDS additive and contractTurnEvents exhaustive`, `claude mapper permission_denied and other system subtypes unchanged`, `codex mapper completed-without-start and file_change unchanged`, `decoderState restore: no duplicate codex row after re-attach`, `markerFor('tool-progress') is null` |
| `ac7` | `vibe mapper effect mapping unchanged`, `smoke: Vibe turn bar and completed row` |

## 7. Migration

**State before:** Claude tool_progress is dropped as ignored noise and system task events collapse to a generic thinking status (vscode-plugin/src/chat/cli-adapter.ts:846, :883, :982; c1). Codex draws tool rows only on item.completed (:1070, :1106; c2). Vibe draws rows when the completed effect arrives (:1252, :1273; c2). Webview tool rows have no running state or per-row timer (vscode-plugin/src/chat/render-registry.ts:570-602; c3); only the turn bar ticks (vscode-plugin/src/chat/chat-panel.ts:3012; c4). TURN_EVENT_KINDS has 13 kinds pinned by contractTurnEvents (c6). Decoder state checkpoints toolCommands and editPaths only (c5).

**State after:** TURN_EVENT_KINDS gains a live-only 'tool-progress' kind. Claude heartbeats and task events become tool-progress keyed by call id; Codex rows are drawn at item.started and completed by their result; Vibe is unchanged. Live tool rows show a running chip with a per-row elapsed timer, the provider description and background-task state; results replace the chip with the final duration. Decoder state also checkpoints startedCalls and taskCalls. Nothing new is persisted to transcripts or session files beyond the existing progress label.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the 'tool-progress' variant to the TurnEvent union, append it to TURN_EVENT_KINDS, add one contract example, and make markerFor (host and webview mirror) and rowForEvent yield nothing for it. — ↩ rollbackable
2. Add optional startedCalls and taskCalls to TurnState and to the decoderState checkpoint, restored like toolCommands; absent fields mean today's behaviour. — ↩ rollbackable
3. Map Claude tool_progress and system task_started/task_updated/task_notification to tool-progress; leave permission_denied and other system subtypes unchanged. — ↩ rollbackable
4. Map Codex item.started (command_execution, tool_call, mcp_tool_call) to tool-call and make item.completed of a started id emit only what follows the row; unstarted ids keep today's mapping. — ↩ rollbackable
5. Route tool-progress through appendEvent to update the turn progress label only when the description changes, and through the webview turn-event dispatch to the tool-row registry. — ↩ rollbackable
6. Add the running chip, per-row ticker, background chip and turn-end stop to the webview tool-row registry, applied only to rows drawn from live events. — ↩ rollbackable

**Backward compat:** Additive only. No existing TurnEvent kind changes shape and no persisted transcript or session field changes, so chats saved before the change restore exactly as before and chats saved after it remain readable by an older extension (tool-progress is never written). Older decoder checkpoints without startedCalls/taskCalls restore with today's behaviour. An older Codex that emits no item.started keeps today's completion-time rows. JetBrains and the daemon do not consume these chat TurnEvents, so no IPC change is needed.

## 8. Alternatives considered

### 8.1 a1: Turn-bar label only

Reuse the existing status event with an optional label; providers' progress becomes the turn progress bar's text.

Add an optional `label` to the existing `status` TurnEvent (additive). The Claude mapper turns `tool_progress` into `status {phase:'tool', label:'<description>'}` and `system` task events into `status` with the task description; the Codex mapper turns `item.started` into `status {phase:'tool', label:<command>}`. The host already copies a status label into SessionProgress via appendEvent/setTurnProgress and the webview already shows it in the turn bar with the turn-level elapsed timer. No per-row state, no new kind, no webview renderer change beyond reading the label.

**Rejected because:** Violates fi1 and is only partial on fi2/fi3: the tool row itself never shows it is running or for how long, which is the reported defect; Codex still has no row until completion.

### 8.2 a2: Live-only tool-progress event plus start rows — **CHOSEN**

Draw every tool row at start, add one additive live-only `tool-progress` kind keyed by callId, and let the webview time each pending row.

Contract: add a `tool-progress` TurnEvent kind `{turnId, callId, state:'running'|'completed'|'failed', elapsedMs?, description?, background?}` to TURN_EVENT_KINDS and contractTurnEvents; it is never persisted (rowForEvent and markerFor return nothing for it). Adapters: Codex maps `item.started` (command_execution, tool_call, mcp_tool_call) to the existing `tool-call` with the item id as callId and records the id in adapter state, so the matching `item.completed` emits only the `tool-result` (state carried through decoderState like toolCommands); Claude keeps its `tool_use` tool-call and maps `tool_progress` to `tool-progress {callId: parent_tool_use_id, elapsedMs, description}` and `system` task_started/task_updated/task_notification to `tool-progress {callId: tool_use_id, state, description, background: is_backgrounded}`; Vibe is unchanged per row because it streams nothing while a tool runs. Webview: a pending tool row drawn from a live tool-call shows a running chip with its own 1-second elapsed ticker started at draw time; a tool-progress for its callId corrects the elapsed time and shows the description; the paired result replaces the chip with the final duration; a background task keeps a chip on its already-completed row until its completion progress arrives. Host: tool-progress updates SessionProgress.label to the latest description only when it changes (no save per tick) and is otherwise forwarded live.

### 8.3 a3: Extend status with callId instead of a new kind

Same per-row behaviour as a2 but carried on the existing `status` event via optional callId/description/elapsed fields.

Add optional `callId`, `description`, `elapsedMs` and `background` to the `status` TurnEvent. Adapters emit `status {phase:'tool', callId, ...}` for Claude heartbeats/task events and the Codex start; the webview status handler, when a callId is present, updates the matching pending tool row instead of only the turn bar; Codex start rows as in a2.

**Rejected because:** Overloads status: per-tool updates contend with the turn phase, so fi3 and k3 drop to partial at the same cost as a2.

### 8.4 a4: Host-owned running-tool snapshot message

The host keeps a map of running tools per session and pushes a full snapshot message the webview renders, surviving webview reloads.

Add a host-side running-tools registry (callId -> started time, description, background state) fed by new adapter events, and a new HostToWebview message `running-tools` carrying the full snapshot on every change and inside `session-restored`. The webview renders chips from the snapshot rather than from individual events.

**Rejected because:** L cost for reload survival nobody asked for; partial on k3/k4 and duplicates the webview's pending-row tracking.

## 9. UX

- [UX mock](./ux-mock.html)

## 10. References

- **[[c1]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:846-982` — "s1 analyze bundle: Claude parser system and tool_progress handling"
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1063-1285` — "s1 analyze bundle: Codex item.started / item.completed and Vibe effect handling"
- **[[c3]]** `code` `vscode-plugin/src/chat/render-registry.ts:563-602` — "s1 analyze bundle: webview pending tool rows and result pairing"
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-panel.ts:3012-3658` — "s1 analyze bundle: host persistence, webview dispatch and turn progress timer (also session-store.ts setTurnProgress)"
- **[[c5]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:145-1970` — "s1 analyze bundle: adapter decoder state across detached observation"
- **[[c6]]** `code` `vscode-plugin/src/chat/stream-events.ts:216` — "s1 analyze bundle: TurnEvent kind contract, pinned by protocol-contract.ts contractTurnEvents"
- **[[c7]]** `doc` `docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/ISSUE.md` — "Approved ISSUE-516707441b5dc636"
- **[[c8]]** `doc` `docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/claude-stream-sample.md`
- **[[c9]]** `doc` `docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/codex-stream-sample.md`
- **[[c10]]** `doc` `docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/vibe-streaming-capture.md`
- **[[c11]]** `code` `vscode-plugin/src/chat/session-store.ts:207-215` — "setTurnProgress saves only when phase or label changes"
