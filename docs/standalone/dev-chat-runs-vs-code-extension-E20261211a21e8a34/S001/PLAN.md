<!-- insrc:artifact PLAN-a21e8a34a23a2fbc-s1 -->

# Plan: STORY-a21e8a34a23a2fbc-s1

## Summary

**Epic:** `dev-chat-runs-vs-code-extension`
**LLD run:** `wf-1797849977095-3dhp8b`
**LLD effective hash:** `d80365d53e71...`

The build first puts one way of reading rows in front of the existing in-memory history, then changes saving to append after a checkpoint, then loads by segment, and only at the end shows previews. The memory limits are hard: while a needed save fails the chat stands still.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Transcript log and session index over the full array | M | approved r1 | — | unit: index answers equal a scan of the array | [[c4]] [[c5]] [[c8]] |
| 2 | **`t2`** Move every transcript reader to the log | L | approved r1 | `t1` | integration: restore, load-older, Q&A history, attachment lookup and the pinned reply give the same results as with the full array | [[c3]] [[c5]] [[c8]] |
| 3 | **`t3`** Read the history file in chunks | M | approved r1 | — | integration: an existing history file opens unchanged and every row can be read back equal | [[c2]] [[c6]] |
| 4 | **`t4`** Checkpoint saving | L | approved r1 | `t2`, `t3` | integration: an ordinary save appends only rows after the checkpoint without any earlier row in memory; integration: a failed save keeps the checkpoint and the pending rows; integration: a half-written last row is not counted and is cut before the next append; integration: rows appended by another store instance are neither lost nor duplicated; integration: a replay cut in an older segment yields the same file a full rewrite would; integration: a file rewritten by another writer is detected and re-indexed; integration: an interrupted replay cut restores from the backup | [[c1]] [[c5]] [[c6]] [[c8]] |
| 5 | **`t5`** Q&A save checks over chunked reads | M | approved r1 | `t4` | integration: a session with Q&A state keeps its protections when rows are read in chunks | [[c1]] [[c6]] |
| 6 | **`t6`** Merge the project and fallback stores without whole arrays | M | approved r1 | `t4` | integration: merging the project and fallback stores gives the same rows as today's array merge | [[c5]] [[c8]] |
| 7 | **`t7`** Load by segment and bound the buffers | L | approved r1 | `t5`, `t6` | unit: a buffer is sealed at 100 rows and at 50 MB, a row is never split, and the current buffer is never dropped; unit: at most four older segments are held; unit: the diff-version index shows the latest version even when it is in an unloaded segment; unit: a buffer with unsaved rows is never sealed, and after failed saves at most four older segments are held and an off-screen chat keeps only its current buffer; integration: a failed save blocks the chat, holds the next reply event and refuses a new message, and a later successful save resumes with every row once | [[c1]] [[c3]] [[c4]] [[c5]] [[c6]] |
| 8 | **`t8`** One expansion at a time | M | approved r1 | `t7` | integration: opening a second expansion removes the first; integration: expanded command output over 16 MB is cut with a note | [[c5]] [[c6]] |
| 9 | **`t9`** Keep and show previews of saved diffs and commands | M | approved r1 | `t8` | unit: diff previews follow the 8 changed lines or 128 KB limit; unit: command previews follow the 128 character command and 3 line 384 character output limits | [[c3]] [[c5]] [[c6]] |
| 10 | **`t10`** Open very large diffs in the diff view | M | approved r1 | `t9` | integration: a diff of a file with a patch over 16 MB opens the diff view | [[c5]] [[c6]] |
| 11 | **`t11`** Prove memory stays bounded and check in VS Code | S | approved r1 | `t10` | integration: heap stays bounded while loading and scrolling a generated 300 MB history; smoke: open a large existing session, scroll to the start, expand a diff and a command, run a turn | [[c7]] |

### 1.1 TASK-a21e8a34a23a2fbc-s1-t1 — Transcript log and session index over the full array

Add the TranscriptLog interface and the SessionIndex (diff latest versions, pinned reply, Q&A flag, user-row count, attachment ids) backed by today's full array.

**Acceptance checks:**
- The index answers match a scan of the array for existing test histories.
- latestDiffVersions takes the log and finds the latest version through the index.

### 1.2 TASK-a21e8a34a23a2fbc-s1-t2 — Move every transcript reader to the log

Replace direct uses of the transcript array in the panel, stores, turn lifecycle and Q&A routing with log calls, with no change in behaviour.

**Acceptance checks:**
- No production reader outside the store reaches the full array directly.
- The existing chat tests give the same results as before.

### 1.3 TASK-a21e8a34a23a2fbc-s1-t3 — Read the history file in chunks

Add chunked and positioned reads and a ranged copy to the file system seam; parseRows reports each row's position; readRows keeps its repair behaviour.

**Acceptance checks:**
- No read builds the whole file as one string.
- Torn and damaged lines are handled as before.

### 1.4 TASK-a21e8a34a23a2fbc-s1-t4 — Checkpoint saving

Save appends rows after a checkpoint with a last-row hash; replay cuts and backups work from file bytes; a rewritten file is re-indexed. Rows are still all in memory.

**Acceptance checks:**
- An ordinary save appends only new rows and never writes the file from the array.
- A failed save keeps the checkpoint; a half-written row is not counted.
- Another writer's rows are neither lost nor duplicated.
- A replay cut in an early row yields the same file a full rewrite would.
- An interrupted replay cut restores from the backup.

### 1.5 TASK-a21e8a34a23a2fbc-s1-t5 — Q&A save checks over chunked reads

Run the existing Q&A protections while reading the history in chunks and keeping only Q&A rows.

**Acceptance checks:**
- The existing Q&A tests pass unchanged.
- A refused write is refused as before.

### 1.6 TASK-a21e8a34a23a2fbc-s1-t6 — Merge the project and fallback stores without whole arrays

createVerifiedStore copies a missing side byte for byte and otherwise compares row hashes in a stream.

**Acceptance checks:**
- Merged rows equal today's array merge, including order and repeats.

### 1.7 TASK-a21e8a34a23a2fbc-s1-t7 — Load by segment and bound the buffers

Keep a current buffer and up to four older segments of at most 100 whole rows or 50 MB, load older segments on request, and answer paging, restore, the pinned reply and diff versions from the log and index. Rows are still full. A buffer is sealed only once saved; while a needed save fails the chat takes no new rows, shows a warning and retries.

**Acceptance checks:**
- A row is never split and the current buffer is never dropped.
- At most four older segments are held, also while saves fail.
- A buffer with unsaved rows is never sealed or dropped, so only the current buffer holds unsaved rows.
- A session that is not on screen keeps only its current buffer, also while saves fail.
- Every successful save path, including the Q&A one, marks the saved rows in the log.
- While a needed save fails, no further reply event is read, a new message is refused with its text kept, queued messages do not start, the observer does not move its checkpoint, edits and replay are refused, and a warning is shown outside the transcript.
- The save is retried every five seconds; when it succeeds the warning goes and reading resumes with every row once.
- Stop while blocked stops the process and takes in no more of its output.
- Scrolling to the start of a long history works, and the pinned reply and each diff's latest version are correct when their segment is not loaded.

### 1.8 TASK-a21e8a34a23a2fbc-s1-t8 — One expansion at a time

Add expand-row and row-expanded messages; read one row by position, cut command output at 16 MB with a note, and collapse the previous expansion. Nothing is shown as a preview yet.

**Acceptance checks:**
- Opening a second expansion removes the first.
- The host keeps no copy of the expanded row.
- No expansion exceeds 128 MB.
- A row that can no longer be found is answered as not available.

### 1.9 TASK-a21e8a34a23a2fbc-s1-t9 — Keep and show previews of saved diffs and commands

Reduce saved diff and command rows to previews and show them in the chat view with the expand control, switching both on together so no detail is out of reach.

**Acceptance checks:**
- Previews follow the stated limits.
- A row not yet saved is not reduced.
- Every previewed row expands to the full saved row.
- No history file content changes when rows are reduced.

### 1.10 TASK-a21e8a34a23a2fbc-s1-t10 — Open very large diffs in the diff view

Record oldBlob, newBlob and fileDiffBytes on new diff rows and open a file diff over 16 MB in VS Code's diff view from git.

**Acceptance checks:**
- On a real repository both recorded ids can be read after the turn.
- A diff over 16 MB opens the diff view and nothing is expanded in the chat.
- When git no longer has a version, a message is shown and the preview stays.
- Rows saved before this change still expand their saved lines.

### 1.11 TASK-a21e8a34a23a2fbc-s1-t11 — Prove memory stays bounded and check in VS Code

Add the heap test on a generated 300 MB history and run the smoke check in the built extension.

**Acceptance checks:**
- Heap stays bounded while loading and scrolling the generated history.
- A large real session opens, scrolls to the start, expands and runs a turn.

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| a buffer is sealed at 100 rows and at 50 MB, a row is never split, and the current buffer is never dropped | `t7` |
| at most four older segments are held | `t7` |
| a buffer with unsaved rows is never sealed, and after failed saves at most four older segments are held and an off-screen chat keeps only its current buffer | `t7` |
| diff previews follow the 8 changed lines or 128 KB limit | `t9` |
| command previews follow the 128 character command and 3 line 384 character output limits | `t9` |
| the diff-version index shows the latest version even when it is in an unloaded segment | `t7` |
| an ordinary save appends only rows after the checkpoint without any earlier row in memory | `t4` |
| a failed save keeps the checkpoint and the pending rows | `t4` |
| a half-written last row is not counted and is cut before the next append | `t4` |
| rows appended by another store instance are neither lost nor duplicated | `t4` |
| a replay cut in an older segment yields the same file a full rewrite would | `t4` |
| a file rewritten by another writer is detected and re-indexed | `t4` |
| a session with Q&A state keeps its protections when rows are read in chunks | `t5` |
| merging the project and fallback stores gives the same rows as today's array merge | `t6` |
| an interrupted replay cut restores from the backup | `t4` |
| an existing history file opens unchanged and every row can be read back equal | `t3` |
| heap stays bounded while loading and scrolling a generated 300 MB history | `t11` |
| a failed save blocks the chat, holds the next reply event and refuses a new message, and a later successful save resumes with every row once | `t7` |
| opening a second expansion removes the first | `t8` |
| expanded command output over 16 MB is cut with a note | `t8` |
| a diff of a file with a patch over 16 MB opens the diff view | `t10` |
| restore, load-older, Q&A history, attachment lookup and the pinned reply give the same results as with the full array | `t2` |
| open a large existing session, scroll to the start, expand a diff and a command, run a turn | `t11` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 errorPaths errorCases and invariantsToPreserve`
- **[[c2]]** `prior-artifact` `LLD s1 contractDetails parseRows`
- **[[c3]]** `prior-artifact` `LLD s1 contractDetails createFileChatSessionStore and transcriptPage`
- **[[c4]]** `prior-artifact` `LLD s1 contractDetails latestDiffVersions`
- **[[c5]]** `prior-artifact` `LLD s1 dataModelChanges`
- **[[c6]]** `prior-artifact` `LLD s1 errorPaths edgeCases`
- **[[c7]]** `prior-artifact` `LLD s1 testStrategy heap test and smoke check`
- **[[c8]]** `prior-artifact` `LLD s1 migration`
