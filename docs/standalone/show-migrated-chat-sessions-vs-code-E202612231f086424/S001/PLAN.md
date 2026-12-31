<!-- insrc:artifact PLAN-1f08642487739f72-s1 -->

# Plan: STORY-1f08642487739f72-s1

## Summary

**Epic:** `show-migrated-chat-sessions-vs-code`
**LLD run:** `wf-1798645546762-rgra97`
**LLD effective hash:** `6b238af337a1...`

The retained-chat feature is built and committed. This plan keeps the same eight tasks and tests, and adds one sentence to the first check of the task on rows the panel cannot show, saying that a yes/no field may hold true or false. No code change is planned.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone Story with no other Story in its Epic.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Shared hash-checked ledger read | M | draft r2 | — | unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a ledger whose hash differs from the staged receipt makes the loader refuse and return nothing; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a ledger of 300 read-only rows is read completely | [[c2]] [[c7]] |
| 2 | **`t2`** Root selection from the verified source snapshot | M | draft r2 | `t1` | unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a snapshot whose hash differs from the receipt yields no roots; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: only chat-sessions, workspace and profile roots for the active repo key are selected; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: roots are returned in snapshot order, so the first listed root wins a shared id; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a repo with no retained roots has no retained history; integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a merged chain with an empty generation store lists, opens and counts the retained sessions in the history feed | [[c1]] |
| 3 | **`t3`** Read-only ledger-backed session files | M | draft r2 | `t1`, `t2` | unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: every mutator including copyRange throws and leaves the custody folder and ledger byte-identical; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: head, rows and rows.previous names resolve to the ledger row and an unknown name is not found; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a custody copy whose bytes or size differ from its row is refused while other sessions still read; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a custody copy changed without changing its size is still refused; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy with a second hard link is refused; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy owned by another user is refused, and says so; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy that gains a hard link or changes its mode while it is being hashed is refused; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: copies are verified on a platform with no process.getuid; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy that changes after verification is damaged on stat, list and damaged, with one warning naming its chat; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy that changes under a read is damaged and the read says so once; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a rows file over 16 MB is verified once, read by range and refused once it changes; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat held in memory no longer opens once its custody copy is deleted or replaced; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged copy is never listed, even before anything calls verifyAll | [[c1]] [[c4]] |
| 4 | **`t4`** Read-only retained store | M | draft r3 | `t3` | unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a file store over this fs refuses save, append and setStatus with WriteRefusedError and a torn rows file is not repaired; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a save that would evict an old chat is refused before anything is removed, over a store with a small cap; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: append and setStatus on a chat opened by salvage are refused, not silently dropped; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: an opened retained chat cannot be changed in its rows, and a change to its fields is not seen by the next open; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: an opened retained chat, read by segment, cannot be changed in its rows, and a change to its fields is not seen by the next open; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose rows file holds fewer rows than its head records opens with the rows that parse; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose rows file is missing opens empty, is left out of the feed, and nothing is created; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat with only a previous rows copy opens with those rows; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged head leaves the chat without messages and unopenable, whatever the rows hold; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged previous rows copy leaves the chat out of the feed even when the current copy is intact; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged current rows copy leaves the chat out of the feed even when an older rows copy exists, and the log names the chat; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose copy in the first-listed root is damaged does not open from a later root; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat held by two roots opens from the root the snapshot lists first; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat is never active, even when its head was left as working; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: the newest four opened chats are kept over all roots together, not four for each root; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat opened twice is read once, and the retained history keeps the newest four opened chats; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: more sessions than maxSessions are all listed and none is evicted; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose head records another chat id does not open, with rows or through salvage; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose head cannot be read does not open, and one warning names it; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: showing, paging and expanding a long retained chat reads only the rows asked for; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: showing, paging and expanding a long retained chat opened by salvage reads only the rows asked for; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat read from its previous rows copy is read by segment; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat read from its previous rows copy, which its head committed over a newer current one, is read by segment; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat is shown lazily: opening reads no more than the file store needs, and older rows are read when asked for | [[c1]] [[c4]] |
| 5 | **`t5`** Panel permanent read-only mode | M | draft r2 | — | integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained chat is read-only with the retained notice and no lock, with chatLocks; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained chat is read-only with the retained notice and no lock, without chatLocks; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: every changing message is refused in a retained chat, including a chat with a native session, and nothing changes; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: no viewer timer runs for a retained chat, so it is not re-rendered or made writable; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a chat that is not retained, and a chat after a retained one, keep their ordinary behaviour; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained chat stays read-only when its copy is damaged and the window reloads; integration: vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts: a second window shows a held chat read-only and every changing message is refused with both files unchanged | [[c3]] |
| 6 | **`t6`** Rows the panel cannot show | S | draft r4 | `t5` | unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained row of an unsupported kind becomes a labelled marker in its place and supported rows are unchanged; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained row of an unsupported kind shows as a labelled marker and the chat still opens; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a row whose role is not a string becomes a marker instead of throwing; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a selection-outcome row whose choices are not all strings becomes a marker; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a user row with malformed attachments becomes a marker and one with well-formed attachments is shown as it is; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a row with a field the display cannot convert becomes a marker, and every row that passes is drawn in full; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a segmented chat checks the rows its slice hands out, not only the rows read by index; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat with badly formed rows opens and shows each as a marker; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat with badly formed rows, opened by salvage, opens and shows each as a marker; unit: vscode-plugin/src/chat/__tests__/session-index.test.ts: a line that is not a row object indexes as nothing and the rows around it index as before; unit: vscode-plugin/src/chat/__tests__/session-index.test.ts: index answers equal a scan of the array | [[c1]] [[c5]] |
| 7 | **`t7`** Generation-mode wiring | M | draft r3 | `t2`, `t4`, `t5` | integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a merged chain with an empty generation store lists, opens and counts the retained sessions in the history feed; integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat never opens in place of a generation chat of the same id, even when the generation one cannot be read; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: isRetainedChat is true only when the retained store has the head and no generation store does; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: the retained-history module only reads through the migration IO module and imports no publication or maintenance module; integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: building and reading the retained stores leaves queue rows and every file byte-identical; integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat carrying Q&A state is still read through the checks, with one root or two and as the app composes it; unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: the retained store holds no Q&A authority, so a retained chat never wins over a generation chat of the same id | [[c1]] [[c6]] |
| 8 | **`t8`** Build, install and smoke on this machine | S | draft r3 | `t6`, `t7` | smoke: Real generation: all 17 retained chats open, 249,516 rows, no placeholders, append refused and no generation file changed; smoke: Window: the dropdown lists the earlier chats; smoke: Window: each opens read-only with the notice; smoke: Window: sending is refused | [[c1]] [[c3]] |

### 2.1 TASK-1f08642487739f72-s1-t1 — Shared hash-checked ledger read

Built. qa-custody-ledger.ts holds readQaVerifiedLedger, which reads every custody ledger row in pages of 256 and refuses a ledger whose hash differs from the staged receipt. The migration panel's two recovery reads in qa-generation-stage.ts call it in place of their own inline check, and the retained history uses it.

**Acceptance checks:**
- A ledger whose hash differs from the staged receipt makes the loader refuse and return nothing
- A ledger of more than 256 read-only rows is read completely, in pages of 256
- listQaStagedRecovery and readQaStagedRecoveryContent verify the ledger through readQaVerifiedLedger and are otherwise unchanged
- The four tests in qa-generation-stage.test.ts need an unshare namespace this machine blocks: they are not runnable here and are not required to pass, and the recovery-read change is recorded as unchecked by a test on this machine
- extension.ts awaits the retained-history loader before the chat panel is created

### 2.2 TASK-1f08642487739f72-s1-t2 — Root selection from the verified source snapshot

Built. readQaRetainedRoots checks source-snapshot.json against the staged receipt, selects the chat-sessions, workspace and profile roots of the active repo key, and returns their read-only ledger rows in snapshot order.

**Acceptance checks:**
- A snapshot whose hash differs from the receipt makes the loader refuse and return nothing
- extension.ts logs one warning when the loader refuses and leaves history as it was
- Only chat-sessions, workspace and profile roots whose repoKeys include the active repo key are selected
- Roots are returned in snapshot order, so the first listed root owns a shared id
- A repo with no retained roots has no retained history
- Two roots holding 15 and 2 sessions list 17

### 2.3 TASK-1f08642487739f72-s1-t3 — Read-only ledger-backed session files

Built. createQaRetainedFs in qa-retained-history.ts serves one root's custody copies read-only, verifying each copy by a streamed hash, size, link count, owner and file identity, and checking the identity again on later access.

**Acceptance checks:**
- Every mutator, including copyRange, is refused and leaves the custody folder and ledger byte-identical
- head.json, rows.ndjson and rows.previous.ndjson names resolve to their ledger row and an unknown name is not found
- A copy whose bytes, size, link count or owner do not match is unreadable while other sessions still read
- A copy that changes or is removed after verification is damaged on the next access, with one warning naming its chat
- Every copy is verified before the history is handed out, so a damaged copy is never listed

### 2.4 TASK-1f08642487739f72-s1-t4 — Read-only retained store

Built. loadQaRetainedHistory puts one read-only file store per root behind one store, reads long chats by segment, checks each row as it is handed out, and hands out chats that cannot be changed in memory. It keeps its own set of the newest four opened chats; the file store beneath also keeps a cache of opened chats.

**Acceptance checks:**
- save, append, setStatus and eviction are refused with WriteRefusedError
- An opened chat's transcript and rows refuse changes, and each open gets its own copy of the chat's other fields
- A torn or short rows file is not repaired and the chat opens with the rows that parse
- A chat with a copy that failed verification is not listed with messages and does not open, its warning is logged once, and the rest load
- A head that cannot be read or records another chat id opens nothing and is named in one warning
- More sessions than maxSessions are all listed and none is evicted
- A long chat is read by segment, including from its previous rows copy
- The retained history keeps the newest four opened chats over all roots together; the file store beneath keeps its own cache of opened chats, which this Story does not bound

### 2.5 TASK-1f08642487739f72-s1-t5 — Panel permanent read-only mode

Built. The panel takes an isRetainedChat dependency, shows a retained chat with the retained notice, holds no lock, runs no viewer timer and answers only read-only messages.

**Acceptance checks:**
- A retained chat is read-only with the retained notice and holds no lock, with chatLocks supplied or absent
- No viewer timer runs for a retained chat and it never becomes writable
- Every changing message is refused, typed text is handed back and nothing is dispatched or continued natively
- A chat that is not retained keeps its lock-based behaviour

### 2.6 TASK-1f08642487739f72-s1-t6 — Rows the panel cannot show

Built. retainedRow replaces a row of an unknown kind, or with a value of the wrong type or an unknown value in a field it checks, or nested more than 64 levels deep, with a labelled marker in the same place. The shared transcript index takes nothing from a line that is not a row object, or from an attachment entry with no string id or with a name, kind, size or path of the wrong type.

**Acceptance checks:**
- A retained row shows as the marker 'An earlier entry of this chat cannot be shown here.' at its position when it is of an unknown kind, is nested more than 64 levels deep, is a question-history row that fails its reference check, or has a value of the wrong type or an unknown value in a field its kind is checked for. The message text, tool output, tool name, permission decision, selection choices, diff path and diff lines must be present; the other checked fields, including an attachment's name, kind, size and path, may be left out or empty (null), except the attachment list, which may be left out but not null. A yes/no field may hold true or false, and false is not an unknown value, also where the app itself only ever writes true. A field the kind does not declare is not checked
- No retained row makes opening or showing the chat throw
- Supported rows are shown unchanged
- A message, tool-result, permission, selection or diff row as the app writes it is drawn in full by the panel's script and does not drop to the plain fallback line. Question-history rows are not covered by this check
- The transcript index takes nothing from a line that is not a row object, or from an attachment entry with no string id or with a name, kind, size or path of the wrong type (left out or empty is not the wrong type), and is unchanged for well-formed rows

### 2.7 TASK-1f08642487739f72-s1-t7 — Generation-mode wiring

Built. extension.ts loads the retained history for a verified generation, merges its store below every writable store and supplies isRetainedChat; the retained store joins no retention or eviction list. The retained-history module reads the source snapshot through QaNativeFiles from the migration IO module and calls only its read and close.

**Acceptance checks:**
- The merged chain with an empty generation store lists, opens and counts the retained sessions
- A shared id is served from the generation store and is not marked retained
- Without a verified generation or without retained roots the chain is unchanged
- A refused snapshot or ledger leaves history as it was and logs one warning
- The retained-history module imports no publication or maintenance module, and from the migration IO module takes only QaNativeFiles, on which it calls only read and close
- Building and reading the retained stores leaves queue rows and every file unchanged
- The retained store joins no retention or eviction list

### 2.8 TASK-1f08642487739f72-s1-t8 — Build, install and smoke on this machine

Done. The extension was packaged and installed, scripted runs on the real generation compared files and queue counts before and after, and the user checked the window on earlier builds. The installed extension was built before the merge of origin/v2 and the three fixes that followed, and has not been rebuilt.

**Acceptance checks:**
- S001/SMOKE.md records that the user confirmed the dropdown lists the earlier chats, each opens read-only with the notice and a send is refused; these window checks were made on earlier builds and were not repeated
- S001/SMOKE.md records a scripted run on the merged source with the three fixes opening 17 chats and 249,516 rows with no placeholders, append refused, 340 generation files identical and queue counts unchanged
- S001/SMOKE.md records the largest real chat opening in under 2 seconds through the panel host, measured before the merge and the three fixes

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Verified read: a copy whose bytes, size, link count, owner or identity do not match is damaged and looks absent | `t3` |
| Verified read: the owner check is skipped when the platform has no process.getuid | `t3` |
| Verified read: same-size corruption is refused | `t3` |
| Verified read: a copy changed or deleted after verification is marked damaged on the next stat, list, damaged check or read, and a chat held in memory stops opening | `t3` |
| Verified read: a damaged head leaves the chat without messages and unopenable, whatever the rows hold | `t4` |
| Verified read: a damaged previous rows copy next to a good current one leaves the chat out of the feed and unopenable | `t4` |
| Read-only store: append, setStatus and the ten fs mutators throw and nothing on disk changes | `t3`, `t4` |
| Read-only store: a retained chat is never active, even when its head says working | `t4` |
| Read-only store: a chat a generation store holds is neither listed, counted nor opened from here | `t7` |
| Read-only store: a chat held by two roots opens from the first-listed root | `t2`, `t4` |
| Read-only store: the newest four opened chats are kept over all roots together | `t4` |
| Read-only store: a head that records another chat id opens nothing | `t4` |
| Row checks: a row the panel cannot show becomes a marker, including selection-outcome choices that are not strings | `t6` |
| Salvage: a missing, short or previous-only rows file opens with every row that parses and creates nothing | `t4` |
| Long chats: showing, paging and expanding a long retained chat, read as it is or by salvage, reads only the rows asked for | `t4` |
| Long chats: a long retained chat read from its previous rows copy is read by segment | `t4` |
| Long chats: a long retained chat with badly formed rows opens and shows each as a marker | `t6` |
| Shared index: a badly formed line indexes as nothing and the rows around it index as before | `t6` |
| Panel: a retained chat opens with the retained notice, holds no lock and refuses a send, with or without chatLocks | `t5` |
| Panel: no viewer timer runs for a retained chat | `t5` |
| Panel: a chat held by another window keeps its existing read-only behaviour | `t5` |
| Real generation: all 17 retained chats open, 249,516 rows, no placeholders, append refused and no generation file changed | `t8` |
| Window: the dropdown lists the earlier chats | `t8` |
| Window: each opens read-only with the notice | `t8` |
| Window: sending is refused | `t8` |

## 4. References

- **[[c1]]** `code` `vscode-plugin/src/chat/qa-retained-history.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-custody-ledger.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c4]]** `code` `vscode-plugin/src/chat/session-file-store.ts`
- **[[c5]]** `code` `vscode-plugin/src/chat/session-index.ts`
- **[[c6]]** `code` `vscode-plugin/src/extension.ts`
- **[[c7]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts`
