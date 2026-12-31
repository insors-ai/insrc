<!-- insrc:artifact LLD-e054f68f3ee2741c-s1 -->

# LLD: STORY-e054f68f3ee2741c-s1 — LLD for approved bugfix ISSUE-6062cafbcac5d979: show a live, ticking tool row for Vibe tool calls in the chat panel. Evidence (docs/standalone/show-running-row-vibe-tool-calls-E202612306062cafb/evidence/vibe-tool-start-sources.md, vibe 3.2.9): the headless `--output streaming` stdout is silent while a tool runs; vibe-acp announces tool_call in_progress ~20 s early but needs permission answers and would replace the VS Code direct-spawn path (vscode-plugin/src/chat/cli-adapter.ts, export.json evidence, stdout segment replay); Vibe's session journal (~/.vibe/logs/session/unified/<sessionId>/journal/*.jsonl, store format mistral.vibe.unified-session-store/v1 minor 10) records `action_intent` kind tool ~20 s before the stdout effect with the same id. Compare these sources, choose one, keep Claude/Codex, Vibe review/structured output and session replay unchanged, and reuse the running-row protocol ISSUE-516707441b5dc636 added.

## Summary

**Epic:** `lld-approved-bugfix-issue-6062cafbcac5d979-show`
**HLD base run:** `wf-1798692915939-todw44`
**HLD effective hash:** `e054f68f3ee2...`

While Mistral Vibe runs a tool in the VS Code chat panel, the panel will show that tool's row as running, with its name, command and a ticking timer, and close it with the result, as it already does for Claude and Codex. Vibe's headless stream says nothing until a tool has finished, so the extension also reads Vibe's own session journal for the current turn, where Vibe records each tool call before running it. If the journal is missing or in a format the extension does not recognise, Vibe turns look exactly as they do today.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `readVibeJournalToolStarts`

```typescript
function readVibeJournalToolStarts(opts: { vibeHome: string; sessionId: string; vibeTurnId: string; pollMs?: number | undefined; signal: AbortSignal; fs?: VibeJournalFs | undefined }): AsyncIterable<VibeToolStart>
```

**Parameters:**
- `opts.vibeHome: string` — Vibe's home folder: $VIBE_HOME when set, else ~/.vibe.
- `opts.sessionId: string` — The Vibe session id from the first stdout row (state.sessionId).
- `opts.vibeTurnId: string` — Vibe's own turn id (the stdout rows' turnId); only intents with request.turn_id equal to it are yielded.
- `opts.pollMs: number` _(optional)_ — Poll interval; default 250 ms.
- `opts.signal: AbortSignal` — Stops the reader when the turn ends, the generator returns, or the loop is torn down.
- `opts.fs: VibeJournalFs` _(optional)_ — Test seam for readFile / readdir / stat.

**Returns:** `AsyncIterable<VibeToolStart>` — One VibeToolStart per action_intent of kind tool for this turn, in journal order, each call id at most once. Ends quietly (no throw) when aborted, or when the journal is unusable: missing session folder after a bounded wait, CURRENT store_format not 'mistral.vibe.unified-session-store/v1', or a read error.

**Errors:**
- `none thrown` when Every failure ends the iterable and logs one warn line naming the reason (format, missing, read error); the turn falls back to today's behaviour.

**Preconditions:**
- Called only on the Vibe direct-spawn route, after state.sessionId and the Vibe turn id are known.

**Postconditions:**
- Never writes to the Vibe home folder.
- Parses only complete lines (ending in a newline); a partly written last line is re-read on the next poll.
- Skips lines that are not JSON or lack the expected fields, without ending.

### 2.2 `vibeMapper.mapLine`

```typescript
mapLine(line: string, turnId: string, state: TurnState): TurnEvent[]
```

**Parameters:**
- `line: string` — One stdout line from the Vibe CLI.
- `turnId: string` — The chat's turn id.
- `state: TurnState` — Decoder state; gains a recorded Vibe turn id and reads startedCalls.

**Returns:** `TurnEvent[]` — Unchanged except for the effect branch: when takeStarted(state, toolCallId) is true the effect yields only its tool-result (or nothing when the effect is not terminal); otherwise tool-call then tool-result as today. It also records state.vibeTurnId from the first row carrying turnId.

**Errors:**
- `SyntaxError` when Unparseable line (unchanged; caller skips and logs).

**Postconditions:**
- A replayed stdout file decoded with fresh state yields exactly today's events.

### 2.3 `takeStarted`

```typescript
function takeStarted(state: TurnState, callId: string): boolean
```

**Parameters:**
- `state: TurnState` — Decoder state holding startedCalls.
- `callId: string` — The call id to check and forget.

**Returns:** `boolean` — Unchanged; now also used by the Vibe effect branch.

### 2.4 `vibeToolCallEvent`

```typescript
function vibeToolCallEvent(turnId: string, toolName: string, callId: string, input: Record<string, unknown>, state: TurnState): ToolCallEvent
```

**Parameters:**
- `turnId: string` — The chat's turn id.
- `toolName: string` — detail.toolName (effect) or call.name (journal).
- `callId: string` — toolCallId (effect) or call_id (journal).
- `input: Record<string, unknown>` — detail.input (effect) or call.arguments (journal).
- `state: TurnState` — Records toolCommands[callId] when a command is present.

**Returns:** `ToolCallEvent` — The tool-call event the effect branch builds today (tool, mcp, present, command, callId), extracted so the journal path builds an identical event.

**Postconditions:**
- The effect branch's output for an unstarted call is byte-identical to today's.

## 3. Data model changes

### 3.1 `VibeToolStart` — new

{ callId: string (journal call_id, equals the stdout effect's toolCallId); toolName: string (call.name); input: Record<string, unknown> (call.arguments) }. Live-only; never persisted.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts:1726-1800`

### 3.2 `TurnState` — field-add

vibeTurnId?: string — Vibe's own turn id, captured by vibeMapper.mapLine from the first stdout row carrying turnId; used only to scope the journal reader. startedCalls (existing, from ISSUE-516707441b5dc636) now also holds Vibe call ids started from the journal, and already rides the decoder checkpoint, so reattach and restore keep it.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts:443`
- `vscode-plugin/src/chat/cli-adapter.ts:2113`
- `vscode-plugin/src/chat/cli-adapter.ts:2284-2296`
- `vscode-plugin/src/chat/turn-lifecycle.ts:349-365`
- `vscode-plugin/src/chat/chat-panel.ts:1136-1225`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **Vibe's store format changed (a future Vibe version)** (recoverable)
  - Detection: The reader reads <vibeHome>/logs/session/unified/<sessionId>/CURRENT and its store_format is not 'mistral.vibe.unified-session-store/v1', or CURRENT is not JSON.
  - Response: The reader ends without yielding; one warn log names the format seen.
  - User impact: That turn's tool rows appear only when each tool finishes, exactly as today.
- **The session folder or journal never appears** (recoverable)
  - Detection: The session folder is still absent after a bounded wait (5 s from the reader's start), or the journal folder has no .jsonl file.
  - Response: The reader ends; one warn log.
  - User impact: Today's behaviour for that turn.
- **A journal file cannot be read (permissions, removed mid-turn)** (recoverable)
  - Detection: readFile / readdir rejects with an error other than ENOENT on an already-seen file.
  - Response: The reader ends; one warn log with the error code.
  - User impact: Rows already drawn stay running until the stdout effect closes them; later tools appear at completion as today.
- **The reader throws unexpectedly inside the race** (recoverable)
  - Detection: The reader's next() rejects.
  - Response: The loop drops the reader and keeps awaiting stdout only; the turn is never failed by the reader.
  - User impact: Today's behaviour for the rest of the turn.
- **A journal start's tool never gets an effect line (Vibe killed, turn stopped)** (recoverable)
  - Detection: The turn ends (terminal event or process exit) with the callId still in startedCalls.
  - Response: Nothing new: the existing turn-end handling from ISSUE-516707441b5dc636 settles open rows as 'no result'.
  - User impact: The row ends as '○ no result', like a Claude or Codex call cut off mid-run.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| The stdout effect line arrives before the reader has seen the matching intent (very short tool, poll not yet run). | takeStarted is false, so the effect yields tool-call then tool-result as today; when the reader later sees that intent it finds the callId was already completed (tracked in a per-turn set of ids the decoder has seen in effect lines) and yields nothing. |
| A resumed Vibe session whose journal holds earlier turns' tool intents. | Only intents whose request.turn_id equals this turn's Vibe turn id are yielded. |
| A journal line cut off mid-write by the poll. | Not parsed until its newline arrives; never yields a partial start. |
| Several journal .jsonl files (Vibe rolls to a new sequence file within a turn). | All files are read in name order, each from its own saved offset. |
| An MCP tool (mcp_<server>.<tool>) or insrc_present call started from the journal. | vibeToolCallEvent builds the same mcp and present fields from call.arguments as the effect would from detail.input. |
| Window reload / reattach while a journal-started tool is still running. | startedCalls from the checkpoint is restored; the reattach observer starts a reader for the same turn, which skips ids already in startedCalls, and the later effect yields only the result. |
| Replay of a finished Vibe turn from its stdout segment file. | Decoded with fresh state, no reader: each effect yields tool-call + tool-result, identical to today's rows. |
| VIBE_HOME set in the environment the chat uses to spawn vibe. | The reader uses that folder instead of ~/.vibe. |

**Invariants to preserve**

- A non-started Vibe effect line decodes to exactly today's tool-call + tool-result events (fields and order), so replay and existing transcripts are unchanged. [[c1]]
- Claude and Codex decoding, including Codex's startedCalls handling, is unchanged; the reader and the race run only on the Vibe direct-spawn route. [[c2]]
- vibeDispatchState transitions, export.json outcome classification and segment close (endTurn) are driven only by stdout and proc.exit, never by the journal reader. [[c3]]
- tool-call opens and tool-result closes a row by callId; a call is declared (tool-call) once per turn. [[c4]]
- src/shared/vibe-adapter.ts and the daemon's CliProvider Vibe paths are not changed. [[c6]]

## 6. Test strategy

**Test framework:** `node:test with assert (run via tsx), matching vscode-plugin/src/chat/__tests__`

**Test levels**

- **unit** — The journal reader: format check, turn scoping, partial lines, multiple files, offsets, ends quietly on every failure.
  - Subjects: `readVibeJournalToolStarts`
  - Fixtures: `In-memory VibeJournalFs with a CURRENT file and journal .jsonl lines copied from the 3.2.9 capture (action_intent tool / completion / hook, action_result)`, `A CURRENT with an unknown store_format`
- **unit** — Decoder: started effect yields only tool-result; unstarted effect is byte-identical to today; vibeToolCallEvent builds the same event from journal or effect input; vibeTurnId captured.
  - Subjects: `vibeMapper.mapLine`, `vibeToolCallEvent`, `takeStarted`
  - Fixtures: `Recorded stdout effect lines (bash, MCP mcp_insrc.insrc_present) from vibe 3.2.9`
- **integration** — run() on the Vibe route with a scripted spawn and fake journal: the tool-call is yielded while stdout is silent, then only the tool-result; a reader failure leaves today's events; Claude/Codex runs start no reader.
  - Subjects: `run() Vibe direct-spawn loop in vscode-plugin/src/chat/cli-adapter.ts`
  - Fixtures: `Scripted spawn emitting the first row, a pause, then the effect line`, `Fake journal fs that adds the intent during the pause`
- **integration** — Checkpoint and reattach: startedCalls survives a decoder checkpoint and the reattached observer yields only the result.
  - Subjects: `vscode-plugin/src/chat/chat-panel.ts reattach observer`, `vscode-plugin/src/chat/turn-lifecycle.ts decoder checkpoint`
- **smoke** — Live: a real Vibe turn running `sleep 20` shows a running, ticking row in the VS Code chat panel that closes with its result.
  - Subjects: `VS Code chat panel with vibe 3.2.9`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `run() yields the journal-started tool-call before the stdout effect and then only its tool-result (integration)`, `smoke: live Vibe sleep 20 shows a running, ticking row that closes with its output` |
| `ac2` | `an unstarted Vibe effect line decodes to the same events as before (unit, golden comparison)`, `replay of a finished Vibe turn's stdout file yields the same rows as before (integration)`, `Claude and Codex runs start no journal reader (integration)` |
| `ac3` | `unknown store_format, missing session folder, read error and a throwing reader each leave today's events for the turn (unit + integration)` |
| `ac4` | `startedCalls survives the decoder checkpoint and a reattached observer yields only the tool-result (integration)`, `only this turn's intents are yielded for a resumed session (unit)` |

## 7. Migration

**State before:** A Vibe tool row is drawn and closed at once from the completed stdout effect line (c1); the run() loop wakes only on stdout (c3); startedCalls is used only by Codex (c2).

**State after:** On the Vibe route, the journal reader yields this turn's tool starts while stdout is silent; each opens a running row and the effect line closes it. Unrecognised or missing journals leave today's behaviour.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Extract the effect branch's tool-call construction into vibeToolCallEvent without changing its output. — ↩ rollbackable
2. Add the journal reader module and its tests (no caller yet). — ↩ rollbackable
3. Capture vibeTurnId in the decoder and make the effect branch consult takeStarted. — ↩ rollbackable
4. Race the reader against stdout in run() and in the reattach observer, Vibe route only. — ↩ rollbackable
5. Rebuild and reinstall the VS Code extension; check live with a Vibe sleep turn. — ↩ rollbackable

**Backward compat:** No public API or stored format changes. Existing transcripts and stdout segment files replay as before; a decoder checkpoint written by an older extension simply has no Vibe ids in startedCalls, so its effects decode as today. vibeTurnId is optional in TurnState.

## 8. Alternatives considered

### 8.1 a1: Session-journal tool starts merged into the live decode loop — **CHOSEN**

Keep the headless direct spawn; a small reader tails Vibe's session journal for this turn's tool intents and emits the row's tool-call early, reusing the Codex startedCalls mechanism.

A new module vscode-plugin/src/chat/vibe-journal.ts reads ~/.vibe/logs/session/unified/<sessionId>/journal/*.jsonl (VIBE_HOME honoured) once the first stdout row has given the session id and Vibe's turn id. It first checks CURRENT's store_format is mistral.vibe.unified-session-store/v1; any other value, a missing directory or an unreadable file disables it for the turn (today's behaviour) with one log line. It polls every 250 ms, parses only complete new lines, and yields one tool start per action_intent of kind tool whose request.turn_id is this turn: { callId: call_id, name: call.name, arguments: call.arguments }. In run(), for the Vibe route only, the loop races stdout.next() with the reader's next start; a start whose callId is not already in state.startedCalls is pushed there and yielded as the same tool-call event the effect line would produce (shared builder). vibeMapper.mapLine's effect branch then uses takeStarted: a started call yields only its tool-result. startedCalls already rides the decoder checkpoint, so reattach keeps it; the reattach observer starts the same reader. Replay of a finished turn decodes stdout alone and produces the same rows (tool-call + tool-result per effect).

### 8.2 a2: Switch the Vibe chat route to ACP mode

Run vibe-acp as the chat process and map its documented session/update tool_call and tool_call_update notifications to tool-call / tool-result events.

Replace the direct headless spawn with a long-lived vibe-acp JSON-RPC child per chat session: initialize, session/new or session/load, session/prompt per turn. Map session/update tool_call (status in_progress) to tool-call and tool_call_update (completed/failed) to tool-result, agent_message_chunk to text, and answer session/request_permission from the chat's approval mode (or surface it through the existing approval-request event). Detach/reattach, segment-file replay, export.json outcome evidence and vibeDispatchState would all need re-deriving from ACP traffic instead of headless stdout and export.json.

**Rejected because:** Cleanest source, but it rewrites the Vibe chat route and its permission handling, violating the ISSUE's unchanged-replay scope; better as its own feature.

### 8.3 a3: Inferred running indicator from stdout silence

When the stdout stream is silent after a reasoning row for more than a few seconds, show a row labelled 'Vibe is probably running a tool' until the next line arrives.

In the Vibe decode loop, after a reasoning row, start a timer; if no stdout line arrives within ~3 s, yield a live-only status event the webview renders as an inferred, unnamed running indicator, cleared by the next stdout line. No tool name, command or call id is known.

**Rejected because:** Cheap but inaccurate; the ISSUE allows it only if no reliable source exists, and a1 shows one does.

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1315-1400` — "vibeMapper.mapLine effect branch: tool-call then tool-result from one completed effect line"
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:838-843` — "takeStarted: whether a codex item's start already drew its row"
- **[[c3]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1726-1800` — "for (;;) { const next = await stdout.next(); ... mapSourceLine(...) }"
- **[[c4]]** `code` `vscode-plugin/src/chat/stream-events.ts:200-225` — "tool-progress: live-only, keyed by the call id of the row it belongs to"
- **[[c5]]** `doc` `docs/standalone/show-running-row-vibe-tool-calls-E202612306062cafb/evidence/vibe-tool-start-sources.md` — "journal action_intent tool at 3.61 s vs stdout effect at 23.57 s; same call id, tool name and command"
- **[[c6]]** `code` `src/shared/vibe-adapter.ts:910-960` — "buildArgv: the daemon/shared Vibe adapter, not changed by this Story"
- **[[c7]]** `convention` `vscode-plugin/src/chat/__tests__` — "node:test via tsx; scripted spawn seam"
