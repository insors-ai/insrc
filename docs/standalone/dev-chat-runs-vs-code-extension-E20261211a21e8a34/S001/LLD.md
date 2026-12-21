<!-- insrc:artifact LLD-a21e8a34a23a2fbc-s1 -->

# LLD: STORY-a21e8a34a23a2fbc-s1 — Bounded dev chat history memory

## Summary

**Epic:** `dev-chat-runs-vs-code-extension`
**HLD base run:** `wf-1797849977095-3dhp8b`
**HLD effective hash:** `d80365d53e71...`

The chat stops holding a session's whole history in memory. It keeps a current buffer for new rows and up to four older segments read from the history file, and it saves only what comes after a checkpoint. Diffs and commands show a short preview; one at a time can be expanded, read from the same file. The limits are hard: a buffer is closed only once it is saved, and when a save fails the chat stops taking new rows until a save succeeds. The file format and disk use stay as they are.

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

### 2.1 `createFileChatSessionStore`

```typescript
(deps: FileStoreDeps) => ChatSessionStore & { hasHead(id: string): boolean; log(id: string): TranscriptLog | undefined }
```

**Parameters:**
- `deps: FileStoreDeps` — As today, with chunked reads, positioned reads and a ranged file copy added to the file system seam.

**Returns:** `ChatSessionStore` — A store whose sessions expose their rows through a TranscriptLog (new) instead of a full array.

**Errors:**
- `WriteRefusedError` when As today.

**Preconditions:**
- The history file format is one JSON row per line, unchanged.

**Postconditions:**
- Opening a session streams the file once to build the segment, diff-version and pinned-reply indexes, and loads only the newest buffer and the segment before it.
- An ordinary save appends the rows after the checkpoint only; no earlier row is needed in memory.
- A row is atomic: it is wholly appended or not counted. The checkpoint only moves past complete lines, and a half-written tail is cut before the next append where repair is allowed.
- A replay cut writes a new file from the old file's bytes up to the cut row, then the pending rows; the old file is kept as the backup until the head is published.
- A save never writes the whole file from rows held in memory.
- For a session with Q&A state, the existing protections are kept and the history file is read in chunks, keeping only the Q&A rows.
- Every successful save path, including the Q&A one, marks the saved rows in the log.

### 2.2 `parseRows`

```typescript
(fs: SessionFilesFs, path: string, range: { fromByte: number; toByte?: number }, onRow: (row: TranscriptEntry, at: { byte: number; length: number }) => void) => { rows: number; bytes: number; torn: boolean }
```

**Parameters:**
- `fs: SessionFilesFs` — File access.
- `path: string` — History file.
- `range: { fromByte: number; toByte?: number }` — The part to read.
- `onRow: (row, at) => void` — Receives each row and where it is.

**Returns:** `{ rows: number; bytes: number; torn: boolean }` — What was read; the exported readRows keeps its repair behaviour on top of this.

**Preconditions:**
- The file is read in chunks, never as one string.

**Postconditions:**
- Torn and damaged lines are handled as today.

### 2.3 `transcriptPage`

```typescript
(log: TranscriptLog, before: number) => TranscriptPage
```

**Parameters:**
- `log: TranscriptLog` — The session's rows.
- `before: number` — Absolute row number.

**Returns:** `TranscriptPage` — The rows just before that row, loading their segment if it is not held.

**Postconditions:**
- At most four older segments are held; the one farthest from the requested one is dropped.
- The current buffer is never dropped.

### 2.4 `latestDiffVersions`

```typescript
(log: TranscriptLog, firstIndex: number, end: number) => readonly TranscriptEntry[]
```

**Parameters:**
- `log: TranscriptLog` — The session's rows and its diff-version index.
- `firstIndex: number` — First row of the page.
- `end: number` — Row after the page.

**Returns:** `readonly TranscriptEntry[]` — The page rows with each diff section shown at its latest version, or not shown when it was withdrawn.

**Postconditions:**
- The latest version is found through the index even when it lies in a segment that is not loaded.

### 2.5 `SegmentedLog.append`

```typescript
(row: TranscriptEntry) => number
```

**Parameters:**
- `row: TranscriptEntry` — The row to add.

**Returns:** `number` — The row's absolute number.

**Errors:**
- `Error` when Sealing is needed while the current buffer holds unsaved rows and the save does not succeed. Producers check for room first, so this is a guard.

**Preconditions:**
- The producer has checked that what it is about to add fits (SegmentCache.wouldSeal), and has saved first when it does not.

**Postconditions:**
- A buffer is sealed only once all its rows are saved.
- Only the current buffer ever holds unsaved rows.

## 3. Data model changes

### 3.1 `TranscriptLog` — new

Replaces ChatSession.transcript as the way to reach rows: total row count, a current buffer, up to four loaded older segments, each at most 100 rows or 50 MB, and the indexes below. A row is never split between buffers: if it would take the current buffer past 50 MB, that buffer is sealed and the row starts the next one. A single row over 50 MB sits alone. A session that is not on screen keeps only its current buffer. Only the current buffer may hold unsaved rows: the log's save request returns whether the rows were marked saved, and while they cannot be, the log is blocked and takes no new rows.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/turn-lifecycle.ts`
- `vscode-plugin/src/chat/qa-session-routing.ts`
- `vscode-plugin/src/chat/segmented-log.ts:134-148`

### 3.2 `SessionIndex` — new

Built while streaming the file and kept up to date on append: first row and byte position of each segment; for each diff section, the position of its latest version and whether it was withdrawn; the turn and row positions of the pinned reply; whether any Q&A row exists; the user-row count; attachment ids. It holds positions and flags, not row text.

**Call sites:**
- `vscode-plugin/src/chat/transcript-window.ts`
- `vscode-plugin/src/chat/chat-panel.ts:401`
- `vscode-plugin/src/chat/chat-panel.ts:657`
- `vscode-plugin/src/chat/chat-panel.ts:3336`

### 3.3 `Checkpoint` — new

{ rows, bytes, lastRowHash }: how far the history file holds this session's rows. Recorded in the head file as an additive field.

**Call sites:**
- `vscode-plugin/src/chat/session-file-store.ts`

### 3.4 `RowPreview` — new

The in-memory form of a saved diff or tool-result row, with its byte position. Diff: file, added and removed counts, and the first 8 changed lines or 128 KB, whichever comes first. Command: the command line cut to 128 characters, and up to 3 output lines with at most 384 characters in total. Never written to disk.

**Call sites:**
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/render-registry.ts`

### 3.5 `TranscriptEntry` — field-add

New diff rows gain optional oldBlob, newBlob and fileDiffBytes, used to open a file diff over 16 MB from git. The existing 400-line limit per saved section stays.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/diff-sections.ts`

### 3.6 `createVerifiedStore` — invariant-change

Today it merges whole arrays from the project and fallback stores by row content. It will copy a history file byte for byte when one side is missing, and otherwise compare row hashes read in a stream, appending only the rows the destination lacks. Order and multiplicity rules are unchanged. The legacy memento store keeps arrays and is migrated as today.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`

### 3.7 `HostToWebview` — field-add

New messages expand-row { sessionId, rowIndex } and open-row-diff { sessionId, rowIndex } from the view, and row-expanded from the host. The host reads one row and keeps nothing. One expansion per session, outside the 50 MB: command output is cut to 16 MB for display with a note, and no expansion exceeds 128 MB. A further message from the host shows or clears the warning that the chat is waiting for a save.

**Call sites:**
- `vscode-plugin/src/chat/protocol.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/transcript-pager.ts`

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **A save that is needed before a buffer can be sealed fails (disk full, permission, write refused).** (recoverable)
  - Detection: After the save attempt the log still holds unsaved rows in a full buffer, or in a buffer the next rows would not fit.
  - Response: The chat takes no new rows. The running reply's next event is held and no further output is read; new messages are refused with the typed text kept in the input; queued messages do not start; the observer does not move its checkpoint; edits and replay are refused. A warning is shown outside the transcript. The save is retried every five seconds; when it succeeds the warning goes and reading resumes from the held event.
  - User impact: The chat stands still until the disk problem is fixed. Nothing is dropped while the window stays open.
- **A save fails while the current buffer still has room (at turn end, or a panel notice).** (recoverable)
  - Detection: The write or lock throws, or the write guard returns false.
  - Response: As today: the checkpoint does not move, a warning is logged and the next save tries again. The rows stay in the current buffer.
  - User impact: None until the buffer is full.
- **The process stops while a row is being appended.** (recoverable)
  - Detection: The file ends in a line without a newline.
  - Response: The half line is not counted in the checkpoint and is cut before the next append where repair is allowed.
  - User impact: That one unfinished row is lost, as today.
- **Another window or an older extension version rewrote the history file.** (recoverable)
  - Detection: The row ending at the checkpoint, or at a preview's byte position, does not match the recorded hash.
  - Response: Rebuild the indexes by streaming the file, find the row by hash, then continue.
  - User impact: A short delay.
- **An expanded row is no longer in the file or its backup.** (terminal)
  - Detection: No row with its hash is found after rebuilding the indexes.
  - Response: Answer that the details are not available.
  - User impact: The widget says so.
- **git no longer has the old or new version of a file whose diff is over 16 MB.** (terminal)
  - Detection: Reading a recorded object id fails.
  - Response: Show a message and keep the preview.
  - User impact: The full diff of that turn cannot be opened.
- **The process stops while a replay cut is replacing the file.** (recoverable)
  - Detection: A backup file exists whose recorded head matches the current head, as checked today.
  - Response: Restore the backup, then rebuild the indexes.
  - User impact: None.
- **A session with Q&A state fails its protection checks.** (terminal)
  - Detection: The existing checks refuse: missing committed anchor, changed snapshot or damaged committed prefix.
  - Response: Refuse the write as today; the checks read the file in chunks.
  - User impact: As today. If it happens to a full buffer, the chat is blocked as for any failed save.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A single row larger than 50 MB. | It sits alone in its segment; a diff or command row is reduced to its preview once saved. |
| A row that would take the current buffer past 50 MB. | The buffer is saved, then sealed, and the row starts the next one; the row is not split. |
| Stop is pressed while the chat is blocked. | The process is stopped, and the held event and the unread output are not taken into the chat. |
| The user switches chats while one is blocked. | The blocked chat keeps only its current buffer, stays blocked and goes on retrying; other chats work if their own saves succeed. |
| The window closes while a chat is blocked. | The rows of the current buffer that were never saved are lost, as with any failed save today. The saved reply cursor has not moved past them, so the reply's output file is read again from there if the CLI could write it. |
| A diff section's latest version is in a segment that is not loaded. | The index gives its position and it is read from there, so an outdated version is never shown as current. |
| The pinned reply is older than the loaded segments. | The index gives its rows and they are read for the pinned band only. |
| A replay cut that lands inside an older segment. | The new file is the old bytes up to that row, then the pending rows; indexes after the cut are discarded. |
| Command output of one very long line. | The preview shows at most 384 characters. |
| Command output over 16 MB is expanded. | The first 16 MB are shown with a note; the history file keeps all of it. |
| One changed diff line longer than 128 KB. | The preview is cut at 128 KB. |
| A diff of a file whose patch is over 16 MB. | The control opens the VS Code diff view; nothing is expanded in the chat. |
| A diff row saved before this change. | It has no object ids, so it only expands the saved lines. |
| The user switches to another session. | The old session keeps only its current buffer and its expansion is closed. |

**Invariants to preserve**

- A row's absolute number does not change except by a replay cut; paging, cuts, turn positions and Q&A anchors rely on it. [[c1]]
- Rows written by another window are not lost or duplicated. [[c1]]
- Two identical rows are two rows; rows are never removed by content within one history. [[c1]]
- The previous file is recoverable until a rewrite is published. [[c1]]
- A committed Q&A reference row is never removed, added or altered by an ordinary save. [[c1]]
- The page shows each diff section once, at its latest version. [[c1]]

## 6. Test strategy

**Test framework:** `node:test`

**Test levels**

- **unit** — Buffers, previews and indexes.
  - Subjects: `a buffer is sealed at 100 rows and at 50 MB, a row is never split, and the current buffer is never dropped`, `at most four older segments are held`, `a buffer with unsaved rows is never sealed, and after failed saves at most four older segments are held and an off-screen chat keeps only its current buffer`, `diff previews follow the 8 changed lines or 128 KB limit`, `command previews follow the 128 character command and 3 line 384 character output limits`, `the diff-version index shows the latest version even when it is in an unloaded segment`
- **integration** — Checkpoint saving and loading against real files.
  - Subjects: `an ordinary save appends only rows after the checkpoint without any earlier row in memory`, `a failed save keeps the checkpoint and the pending rows`, `a half-written last row is not counted and is cut before the next append`, `rows appended by another store instance are neither lost nor duplicated`, `a replay cut in an older segment yields the same file a full rewrite would`, `a file rewritten by another writer is detected and re-indexed`, `a session with Q&A state keeps its protections when rows are read in chunks`, `merging the project and fallback stores gives the same rows as today's array merge`, `an interrupted replay cut restores from the backup`, `an existing history file opens unchanged and every row can be read back equal`, `heap stays bounded while loading and scrolling a generated 300 MB history`
  - Fixtures: `a temporary session root`, `generated history files`, `the existing file store, merge and Q&A test cases as the reference behaviour`
- **integration** — The panel host and view.
  - Subjects: `a failed save blocks the chat, holds the next reply event and refuses a new message, and a later successful save resumes with every row once`, `opening a second expansion removes the first`, `expanded command output over 16 MB is cut with a note`, `a diff of a file with a patch over 16 MB opens the diff view`, `restore, load-older, Q&A history, attachment lookup and the pinned reply give the same results as with the full array`
- **smoke** — The built extension in VS Code.
  - Subjects: `open a large existing session, scroll to the start, expand a diff and a command, run a turn`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `heap stays bounded while loading and scrolling a generated 300 MB history`, `a buffer with unsaved rows is never sealed, and after failed saves at most four older segments are held and an off-screen chat keeps only its current buffer` |
| `ac2` | `an ordinary save appends only rows after the checkpoint without any earlier row in memory`, `a replay cut in an older segment yields the same file a full rewrite would` |
| `ac3` | `diff previews follow the 8 changed lines or 128 KB limit`, `command previews follow the 128 character command and 3 line 384 character output limits`, `opening a second expansion removes the first` |
| `ac4` | `an existing history file opens unchanged and every row can be read back equal`, `merging the project and fallback stores gives the same rows as today's array merge` |

## 7. Migration

**State before:** A session is a head file and a history file of one row per line. As first designed, parseRows read the whole file and every row was kept. As built so far, segments load and are bounded, but a failed pressure save only logs a warning and rows go on being added, so unsaved segments can pass the limit.

**State after:** The same two files. The head also records a checkpoint. Memory holds a current buffer, up to four older segments, indexes, and previews of saved diffs and commands; saving appends after the checkpoint. A buffer is sealed only once saved, and the chat stands still while a needed save fails.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Introduce the transcript log and the indexes over today's full array and move every reader to it, with no change in behaviour. — ↩ rollbackable
2. Switch saving, the Q&A checks and the two-store merge to chunked reads and the checkpoint, with every row still in memory. — ↩ rollbackable
3. Load by segment, bound the buffers and reduce saved diffs and commands to previews. The save request reports its result, producers stop while a full buffer cannot be saved, and the warning is shown. — ↩ rollbackable
4. Add single expansion, record object ids on new diff rows and open large diffs in the diff view. — ↩ rollbackable

**Backward compat:** The file format is unchanged apart from additive fields: the checkpoint in the head and object ids on new diff rows. Older builds read the files. Existing sessions are indexed on first open and not rewritten. An older build writing from a second window is detected by the checkpoint hash. Whether an older build keeps the added head field when it saves is not verified; if it drops it, the newer build rebuilds it from the file.

## 8. Alternatives considered

### 8.1 a1: Gate before the next row — **CHOSEN**

Every appender asks the log for room first; when a full buffer cannot be saved, nothing more is taken until a retry succeeds.

SegmentedLog gains a room check: if placing the next row would seal the current buffer while it holds unsaved rows, save first and report blocked when the save did not mark them saved. The turn loop, the observer and message admission wait on that check; append itself never seals an unsaved buffer. A timer retries the save and resumes the waiters.

### 8.2 a2: Fail the turn

A failed save before sealing stops the CLI turn with an error.

The same check, but instead of waiting the panel stops the running turn, keeps the current buffer and refuses new messages until a save succeeds. The rest of the reply is not taken into the chat.

**Rejected because:** The rest of the reply is lost; the user asked to stop until the save can be done.

## 9. UX

- [UX mock](./ux-mock.html)

## 10. References

- **[[c1]]** `analyze-bundle` `s1 analyze passes over vscode-plugin/src/chat: segment sealing, pressure save, turn read loop and turn start`
