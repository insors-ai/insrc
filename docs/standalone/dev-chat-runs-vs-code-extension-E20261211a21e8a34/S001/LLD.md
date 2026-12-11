<!-- insrc:artifact LLD-a21e8a34a23a2fbc-s1 -->

# LLD: STORY-a21e8a34a23a2fbc-s1 — Rewrite the LLD for ISSUE a21e8a34a23a2fbc to the user's redesign of the dev chat memory framework, replacing the earlier pending draft (details file beside the rows), which the user did not accept. User's spec: per session a ring of 5 buffers; each buffer at most 100 rows or 50 MB; the current buffer is never overwritten, and when it hits the limit it is sealed as a segment and a new current buffer starts; all diffs and commands load lazily from the history file (no separate details file, no extra disk copy); a diff shows a summary plus the first 8 changed lines; a command shows the command line cut to 128 chars plus 2 lines of output; only one expansion at a time per session (expanding another frees the previous one and collapses its widget); the one expansion buffer per session is not counted in the 50 MB and is capped at 128 MB; a diff over 16 MB opens in the VS Code diff view instead of the chat view. Saving must be checkpoint based, not row-count based: rows before the saved checkpoint need not be in memory. Assumed and told to the user: the 100 limit counts history rows; the 5 include the current buffer; a file's whole change over 16 MB opens from git where the old version is still available; the 400-line per-section save limit is left for a separate fix.

## Summary

**Epic:** `dev-chat-runs-vs-code-extension`
**HLD base run:** `wf-1796998667108-c5d7b7`
**HLD effective hash:** `f21fb3087788...`

The chat stops holding a session's whole history in memory. It keeps a current buffer for new rows and up to four older segments read from the history file, and it saves only what comes after a checkpoint. Diffs and commands show a short preview; one at a time can be expanded, read from the same file. The file format and disk use stay as they are.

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
- `deps: FileStoreDeps` — As today, with chunked and positioned reads and a ranged file copy added to the file system seam.

**Returns:** `ChatSessionStore` — A store whose sessions expose their rows through a TranscriptLog (new) instead of a full array.

**Errors:**
- `WriteRefusedError` when As today.

**Preconditions:**
- The history file format is one JSON row per line, unchanged.

**Postconditions:**
- Opening a session streams the file once to build a segment index and loads only the newest buffer and the segment before it.

### 2.2 `ChatSessionStore.save`

```typescript
(session: ChatSession, opts?: SaveOptions) => void
```

**Parameters:**
- `session: ChatSession` — Holds its pending rows and checkpoint through the log.
- `opts: SaveOptions` _(optional)_ — replaceFrom is the absolute row number of a replay cut, as today.

**Returns:** `void` — The checkpoint has advanced past every pending row.

**Errors:**
- `WriteRefusedError` when As today.

**Preconditions:**
- Rows after the checkpoint are held in full.

**Postconditions:**
- An ordinary save appends the pending rows only; no earlier row is needed in memory.
- If the file grew beyond the checkpoint, only that tail is read, and pending rows already in it are not appended again.
- If the row at the checkpoint no longer matches its recorded hash, the file was rewritten: the index is rebuilt before appending.
- A replay cut writes a new file from the old file's bytes up to the cut row, then the pending rows; the old file is kept as the backup until the head is published.
- A failed save leaves the checkpoint where it was and the pending rows in memory.

### 2.3 `ChatSessionStore.append`

```typescript
(id: string, entry: TranscriptEntry) => void
```

**Parameters:**
- `id: string` — Session id.
- `entry: TranscriptEntry` — The new row.

**Returns:** `void` — The row is in the current buffer and saved.

**Errors:**
- `WriteRefusedError` when As today; the row is removed from the buffer.

**Postconditions:**
- The current buffer is sealed and a new one started when it reaches 100 rows or 50 MB.

### 2.4 `readRows`

```typescript
(fs: SessionFilesFs, path: string, range: { fromByte: number; toByte?: number }, onRow: (row: TranscriptEntry, at: { byte: number; length: number }) => void) => { rows: number; bytes: number }
```

**Parameters:**
- `fs: SessionFilesFs` — File access.
- `path: string` — History file.
- `range: { fromByte: number; toByte?: number }` — The part to read.
- `onRow: (row: TranscriptEntry, at: { byte: number; length: number }) => void` — Receives each row and where it is.

**Returns:** `{ rows: number; bytes: number }` — What was read.

**Preconditions:**
- The file is read in chunks, never as one string.

**Postconditions:**
- Torn and damaged lines are handled as today.

### 2.5 `pageBefore`

```typescript
(log: TranscriptLog, before: number) => TranscriptPage
```

**Parameters:**
- `log: TranscriptLog` — The session's rows.
- `before: number` — Absolute row number.

**Returns:** `TranscriptPage` — The segment before that row, loaded into the ring.

**Postconditions:**
- At most four older segments are loaded; the one farthest from the requested one is dropped.
- The current buffer is never dropped.

### 2.6 `parsePatch`

```typescript
(patch: string) => DiffSection[]
```

**Parameters:**
- `patch: string` — A git patch.

**Returns:** `DiffSection[]` — Sections whose strings are their own copies, with the file's old and new object ids and the byte size of that file's patch.

**Postconditions:**
- No kept string refers to the patch.

### 2.7 `toViewModel`

```typescript
(entry: TranscriptEntry | TurnEvent) => RowViewModel
```

**Parameters:**
- `entry: TranscriptEntry | TurnEvent` — A row preview or a live event.

**Returns:** `RowViewModel` — A diff: file, added and removed counts, and the first 8 changed lines. A command: up to 128 characters of the command and the first 2 output lines. Both with an expand control.

**Preconditions:**
- The TypeScript mapping and its webview source stay in step.

**Postconditions:**
- The view holds one expansion per session; opening another removes the previous content and collapses its widget.
- A diff of a file whose patch is over 16 MB gets a control that opens the VS Code diff view instead.

## 3. Data model changes

### 3.1 `TranscriptLog` — new

Replaces ChatSession.transcript as the way to reach rows: total row count, a current buffer, up to four loaded older segments, a segment index (first row and byte range) for the whole file, a checkpoint, a flag for any Q&A row, a user-row count and an attachment-id index. A session that is not on screen keeps only its current buffer.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/turn-lifecycle.ts`
- `vscode-plugin/src/chat/qa-session-routing.ts`

### 3.2 `Checkpoint` — new

{ rows, bytes, lastRowHash }: how far the history file holds this session's rows. Recorded in the head file as an additive field.

**Call sites:**
- `vscode-plugin/src/chat/session-file-store.ts`

### 3.3 `RowPreview` — new

The in-memory form of a saved diff or tool-result row: identifying fields, the preview lines (each cut to 128 characters), payload size, and the row's byte position. Never written to disk.

**Call sites:**
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/render-registry.ts`

### 3.4 `TranscriptEntry` — field-add

New diff rows gain optional oldBlob, newBlob and fileDiffBytes, used to open a diff over 16 MB from git.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/diff-sections.ts`

### 3.5 `createVerifiedStore` — invariant-change

Today it merges whole arrays from the project and fallback stores by row content. It will copy a history file byte for byte when one side is missing, and otherwise compare row hashes read in a stream, appending only the rows the destination lacks. Order and multiplicity rules are unchanged. The legacy memento store keeps arrays and is migrated as today.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`

### 3.6 `HostToWebview` — field-add

New messages expand-row { sessionId, rowIndex }, open-row-diff { sessionId, rowIndex } from the view, and row-expanded from the host. The host reads one row, sends at most 128 MB of it and keeps nothing.

**Call sites:**
- `vscode-plugin/src/chat/protocol.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/transcript-pager.ts`

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **A save fails (disk full, permission, write refused).** (recoverable)
  - Detection: The write or lock throws, or the write guard returns false.
  - Response: The checkpoint does not move. Pending rows stay in full in memory, even past the buffer limit, and the next save tries again.
  - User impact: Memory can exceed the budget until a save succeeds; a warning is logged.
- **Another window or an older extension version rewrote the history file.** (recoverable)
  - Detection: The row ending at the checkpoint, or at a preview's byte position, does not match the recorded hash.
  - Response: Rebuild the segment index by streaming the file, find the row by hash, then continue.
  - User impact: A short delay.
- **An expanded row is no longer in the file or its backup.** (terminal)
  - Detection: No row with its hash is found after rebuilding the index.
  - Response: Answer that the details are not available.
  - User impact: The widget says so.
- **The old version of a file for a large diff has been removed by git.** (terminal)
  - Detection: Reading the recorded object id fails.
  - Response: Show a message and keep the preview.
  - User impact: The full diff of that old turn cannot be opened.
- **The process stops while a replay cut is replacing the file.** (recoverable)
  - Detection: A backup file exists whose recorded head matches the current head, as checked today.
  - Response: Restore the backup, then rebuild the index.
  - User impact: None.
- **The history file ends in a half-written line.** (recoverable)
  - Detection: The last line has no newline while streaming.
  - Response: It is not counted in the checkpoint and is handled as today.
  - User impact: None.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A single row larger than 50 MB. | A diff or command row is reduced to its preview once saved; any other row sits alone in its segment. |
| More than 100 rows arrive within one save interval. | Buffers are sealed, but a sealed buffer is not dropped or reduced until its rows are saved. |
| A new buffer is sealed while the user reads old segments. | The segment farthest from what is shown is dropped, never the current buffer. |
| A replay cut that lands inside an older segment. | The new file is the old bytes up to that row, then the pending rows; segments after the cut are discarded. |
| A command output line of hundreds of kilobytes. | The preview line is cut to 128 characters. |
| An expansion larger than 128 MB. | The first 128 MB are shown with a note. |
| A diff of a file whose patch is over 16 MB. | The control opens the VS Code diff view; nothing is expanded in the chat. |
| A diff row saved before this change. | It has no object ids, so it only expands the saved lines. |
| The user switches to another session. | The old session keeps only its current buffer and its expansion is closed. |

**Invariants to preserve**

- A row's absolute number does not change except by a replay cut; paging, cuts, turn positions and Q&A anchors rely on it. [[c1]]
- Rows written by another window are not lost or duplicated. [[c2]]
- An ordinary save appends only new rows. [[c3]]
- The previous file is recoverable until a rewrite is published. [[c3]]
- Merging the project and fallback stores keeps order and multiplicity. [[c4]]

## 6. Test strategy

**Test framework:** `node:test`

**Test levels**

- **unit** — Buffers, previews and patch copies.
  - Subjects: `a buffer is sealed at 100 rows and at 50 MB, and the current buffer is never dropped`, `at most four older segments are held`, `diff and command previews follow the 8 line, 2 line and 128 character limits`, `parsePatch keeps no reference into the patch and records object ids and file patch size`
- **integration** — Checkpoint saving and loading against real files.
  - Subjects: `an ordinary save appends only rows after the checkpoint without any earlier row in memory`, `a failed save keeps the checkpoint and the pending rows`, `rows appended by another store instance are neither lost nor duplicated`, `a replay cut in an older segment yields the same file a full rewrite would`, `a file rewritten by another writer is detected and re-indexed`, `merging the project and fallback stores gives the same rows as today's array merge`, `an interrupted replay cut restores from the backup`, `an existing history file opens unchanged and every row can be read back equal`, `heap stays bounded while loading and scrolling a generated 300 MB history`
  - Fixtures: `a temporary session root`, `generated history files`, `the existing file store and merge test cases as the reference behaviour`
- **integration** — The panel host and view.
  - Subjects: `opening a second expansion removes the first`, `a diff of a file with a patch over 16 MB opens the diff view`, `restore, load-older, Q&A history, attachment lookup and the pinned reply give the same results as with the full array`
- **smoke** — The built extension in VS Code.
  - Subjects: `open a large existing session, scroll to the start, expand a diff and a command, run a turn`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `heap stays bounded while loading and scrolling a generated 300 MB history` |
| `ac2` | `an ordinary save appends only rows after the checkpoint without any earlier row in memory`, `a replay cut in an older segment yields the same file a full rewrite would` |
| `ac3` | `diff and command previews follow the 8 line, 2 line and 128 character limits`, `opening a second expansion removes the first` |
| `ac4` | `an existing history file opens unchanged and every row can be read back equal`, `merging the project and fallback stores gives the same rows as today's array merge` |

## 7. Migration

**State before:** A session is a head file and a history file of one row per line. Opening reads the whole file and keeps every row; saving decides by row count and can rewrite the file from the in-memory array (read:save-path, read:replay-and-merge).

**State after:** The same two files. The head also records a checkpoint. Memory holds a current buffer, up to four older segments and previews of saved diffs and commands; saving appends after the checkpoint.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Make kept diff strings their own copies in the patch parser. — ↩ rollbackable
2. Introduce the transcript log over today's full array and move every reader to it, with no change in behaviour. — ↩ rollbackable
3. Switch saving and the two-store merge to the checkpoint, with every row still in memory. — ↩ rollbackable
4. Load by segment, bound the ring and reduce saved diffs and commands to previews. — ↩ rollbackable
5. Add single expansion, record object ids on new diff rows and open large diffs in the diff view. — ↩ rollbackable

**Backward compat:** The file format is unchanged apart from additive fields: the checkpoint in the head and object ids on new diff rows. Older builds read the files. Existing sessions are indexed on first open and not rewritten. An older build writing from a second window is detected by the checkpoint hash. Whether an older build keeps the added head field when it saves is not verified; if it drops it, the newer build rebuilds it from the file.

## 8. Alternatives considered

### 8.1 a1: Checkpointed log with a segment ring — **CHOSEN**

The full row array is replaced by a log object holding a current buffer, up to four older segments and a saved checkpoint; the history file is read by byte range.

A session keeps a segment index (first row and byte range per segment), a current buffer and up to four loaded segments of reduced rows. A checkpoint (rows and bytes on disk, hash of the last row) says what is saved; saving appends only rows after it. A replay cut copies the file up to the cut row's byte position and appends. Every reader of the full array uses the log's read calls. The file format is unchanged.

### 8.2 a2: Full-length array of placeholders

Keep the array at full length with a small stub for each old row that reads itself from the file when asked.

Save, merge and readers stay as they are. Rows outside the buffers become stubs with getters over a byte range of the history file. The count-based save keeps working because the length never changes.

**Rejected because:** Smaller, but memory still grows with row count and it keeps count-based saving, which the user rejected.

### 8.3 a3: Daemon owns the chat history

The daemon stores and pages chat history; the extension holds only what it shows.

Move the session files behind daemon IPC with paging, append and expand methods; the extension keeps the buffers only.

**Rejected because:** Moves ownership to the daemon, which neither the user nor the defect asks for.

## 9. UX

- [UX mock](./ux-mock.html)

## 10. References

- **[[c1]]** `analyze-bundle` `s1 grep:full-array-readers`
- **[[c2]]** `analyze-bundle` `s1 read:replay-and-merge`
- **[[c3]]** `analyze-bundle` `s1 read:save-path`
- **[[c4]]** `analyze-bundle` `s1 read:replay-and-merge`
- **[[c5]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:288-332`
