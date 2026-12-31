<!-- insrc:artifact PLAN-e054f68f3ee2741c-s1 -->

# Plan: STORY-e054f68f3ee2741c-s1

## Summary

**Epic:** `lld-approved-bugfix-issue-6062cafbcac5d979-show`
**LLD run:** `wf-1798692915939-todw44`
**LLD effective hash:** `e054f68f3ee2...`

Building this fix adds a small reader for Vibe's session journal to the VS Code extension and plugs it into the Vibe chat path, so a Vibe tool's row opens as running while the tool works and closes with its result. The work is a behaviour-preserving extraction in the Vibe decoder, the new reader with its own tests, two decoder-state fields carried through the existing checkpoint, and one shared helper that both the live and the reattach loops use. Claude, Codex, replay and the daemon are untouched, and a live check in VS Code closes it out.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Extract vibeToolCallEvent from the Vibe effect branch | S | — | — | unit: Vibe effect lines decode to the pinned events (bash, failed bash, MCP insrc_present); unit: vibeToolCallEvent builds the same event from effect input and journal arguments | [[c2]] |
| 2 | **`t2`** Add the Vibe session-journal reader | M | — | — | unit: reader yields tool intents from the 3.2.9 journal and ignores other records; unit: reader yields only this turn's intents; unit: reader skips an intent whose result is already in the journal; unit: reader waits for complete lines and keeps per-file offsets; unit: reader ends quietly on unknown format, missing folder and read error; unit: reader stops on abort | [[c1]] [[c4]] |
| 3 | **`t3`** Decoder: record Vibe's turn id and close journal-started calls | M | — | `t1` | unit: a started Vibe effect yields only its tool-result; unit: mapLine records vibeTurnId and vibeDoneCalls; integration: vibeTurnId, vibeDoneCalls and startedCalls survive the decoder checkpoint; integration: replay of a finished Vibe stdout file yields the same events as before | [[c2]] [[c3]] |
| 4 | **`t4`** Race the journal reader against stdout on the Vibe route | M | — | `t2`, `t3` | integration: run() yields the journal-started tool-call before the stdout effect, then only its tool-result; integration: reattached Vibe turn yields only results and re-opens no completed call; integration: a failing reader leaves the turn's events and outcome unchanged; integration: the reader is aborted on every loop exit; integration: Claude and Codex runs start no journal reader | [[c1]] [[c4]] [[c6]] |
| 5 | **`t5`** Live check in the VS Code chat panel | S | — | `t4` | smoke: live Vibe sleep 20 shows a running, ticking row that closes with its output | [[c5]] [[c7]] |

### 1.1 TASK-e054f68f3ee2741c-s1-t1 — Extract vibeToolCallEvent from the Vibe effect branch

First pin today's decoder output for recorded Vibe 3.2.9 effect lines as fixed expected events in a test; then move the tool-call construction in vibeMapper.mapLine's effect branch (tool, mcp, present, command, callId, toolCommands record) into an exported vibeToolCallEvent(turnId, toolName, callId, input, state). The effect branch calls it; its output stays byte-identical.

**Acceptance checks:**
- Recorded Vibe 3.2.9 effect lines (bash, failed bash, MCP insrc_present) decode to exactly the pinned expected events, written into the test before the extraction.
- vibeToolCallEvent builds identical events from an effect's detail.input and from the matching journal call.arguments (extra keys such as timeout_seconds ignored).

### 1.2 TASK-e054f68f3ee2741c-s1-t2 — Add the Vibe session-journal reader

New vscode-plugin/src/chat/vibe-journal.ts with readVibeJournalToolStarts and the VibeToolStart / VibeJournalFs types: resolve the session folder under vibeHome, wait up to 5 s for it, check CURRENT's store_format, poll every 250 ms, read each journal .jsonl in name order from its own offset, parse only complete lines, yield one start per action_intent of kind tool for this turn_id, each call id once, skipping an intent whose action_result is already in the journal read so far; end quietly with one warn log on every failure; stop on abort.

**Acceptance checks:**
- Yields the tool intent from journal lines copied from the 3.2.9 capture and ignores completion, hook and result records.
- Yields only intents whose request.turn_id is the given turn.
- An intent whose action_result is already in the journal when it is read is not yielded.
- A partial last line is not parsed until its newline arrives; several files are each read from their own offset.
- Unknown store_format, an absent session folder after the wait, and a read error each end the iterable without throwing and log one warning.
- Aborting the signal ends the iterable promptly; the reader never writes under vibeHome.

### 1.3 TASK-e054f68f3ee2741c-s1-t3 — Decoder: record Vibe's turn id and close journal-started calls

Add TurnState.vibeTurnId, captured by vibeMapper.mapLine from the first row carrying turnId, and TurnState.vibeDoneCalls, the call ids of effect lines already decoded this turn; carry both through the decoder snapshot / restore and persisted checkpoint types exactly as startedCalls is. In the effect branch, a call found by takeStarted yields only its tool-result.

**Acceptance checks:**
- A Vibe effect whose callId is in startedCalls yields only its tool-result; an unstarted effect yields tool-call then tool-result as before.
- vibeTurnId, vibeDoneCalls and startedCalls survive a decoder checkpoint and restore.
- Replay of a finished Vibe stdout file with fresh state yields the same events as before.
- Claude and Codex decoding tests pass unchanged.

### 1.4 TASK-e054f68f3ee2741c-s1-t4 — Race the journal reader against stdout on the Vibe route

One shared helper used by run()'s live loop and by the reattach decode path: on the Vibe route only, once sessionId and vibeTurnId are known, start the reader with VIBE_HOME (else ~/.vibe), race its next start against the next stdout line, push a new start's callId to startedCalls and yield vibeToolCallEvent; skip ids already in startedCalls or vibeDoneCalls; drop the reader if it rejects; abort it on every loop exit.

**Acceptance checks:**
- With a scripted Vibe spawn that pauses before its effect line and a fake journal, run() yields the tool-call during the pause and then only the tool-result.
- A reattached Vibe turn with startedCalls restored yields only the tool-result for a call already started, and does not re-open a call completed before the reload.
- A reader that rejects or ends early leaves the turn's events as today; vibeDispatchState, export.json outcome and endTurn behave as before.
- The reader's signal is aborted on every loop exit (normal end, error, consumer return).
- Claude and Codex runs start no reader.

### 1.5 TASK-e054f68f3ee2741c-s1-t5 — Live check in the VS Code chat panel

Package and reinstall the VS Code extension; the user reloads the window and runs a Vibe turn that runs `sleep 20` through the bash tool. Record what the panel showed.

**Acceptance checks:**
- The Vibe tool row appears while the tool runs, with its command and a ticking timer, and closes with its output; evidence recorded under the ISSUE's evidence folder.

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| readVibeJournalToolStarts | `t2` |
| vibeMapper.mapLine | `t1`, `t3` |
| vibeToolCallEvent | `t1` |
| takeStarted | `t3` |
| run() Vibe direct-spawn loop in vscode-plugin/src/chat/cli-adapter.ts | `t4` |
| vscode-plugin/src/chat/chat-panel.ts reattach observer | `t4` |
| vscode-plugin/src/chat/turn-lifecycle.ts decoder checkpoint | `t3` |
| VS Code chat panel with vibe 3.2.9 | `t5` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails.api readVibeJournalToolStarts`
- **[[c2]]** `prior-artifact` `LLD s1 contractDetails.api vibeMapper.mapLine, takeStarted and vibeToolCallEvent`
- **[[c3]]** `prior-artifact` `LLD s1 dataModelChanges TurnState field-add (vibeTurnId, startedCalls on the decoder checkpoint)`
- **[[c4]]** `prior-artifact` `LLD s1 errorPaths (error cases and edge cases: format, missing journal, read error, throwing reader, late intent, reattach)`
- **[[c5]]** `prior-artifact` `LLD s1 testStrategy smoke level: VS Code chat panel with vibe 3.2.9`
- **[[c6]]** `prior-artifact` `LLD s1 errorPaths.invariantsToPreserve (Claude/Codex, dispatch state, export.json and daemon paths unchanged)`
- **[[c7]]** `prior-artifact` `LLD s1 migration step 5: rebuild and reinstall the VS Code extension; check live`
