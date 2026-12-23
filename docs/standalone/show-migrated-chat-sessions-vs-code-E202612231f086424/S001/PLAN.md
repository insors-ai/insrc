<!-- insrc:artifact PLAN-1f08642487739f72-s1 -->

# Plan: STORY-1f08642487739f72-s1

## Summary

**Epic:** `show-migrated-chat-sessions-vs-code`
**LLD run:** `wf-1798013928059-4dfjdk`
**LLD effective hash:** `9e6b447a5ddb...`

The build adds a read path that serves the 17 retained chats from the generation's ledger-verified copies, a store builder that opens them read-only, a permanent read-only mode in the chat panel, a labelled placeholder for rows the panel cannot render, and the wiring that puts them at the bottom of the history list. Nothing is written to the generation, the ledger or the queue. The work ends with a build, an install, a scripted before-and-after hash check and a check in the real window by the user.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Shared hash-checked ledger read | M | — | — | unit: vscode-plugin/src/chat/__tests__/qa-retained-ledger.test.ts: a ledger whose hash differs from the staged receipt makes the loader refuse and return nothing; unit: vscode-plugin/src/chat/__tests__/qa-retained-ledger.test.ts: a ledger of 300 read-only rows is returned completely in pages of 256; unit: vscode-plugin/src/chat/__tests__/qa-retained-ledger.test.ts: a custody item whose bytes or size differ from its row is refused by the verified read; unit: vscode-plugin/src/chat/__tests__/qa-retained-ledger.test.ts: listQaStagedRecovery and readQaStagedRecoveryContent keep their results over the shared core | [[c3]] [[c5]] [[c9]] |
| 2 | **`t2`** Snapshot roots from the verified source snapshot | M | — | `t1` | unit: vscode-plugin/src/chat/__tests__/qa-retained-roots.test.ts: a snapshot whose hash differs from the receipt yields no roots and one warning; unit: vscode-plugin/src/chat/__tests__/qa-retained-roots.test.ts: only chat-sessions, workspace and profile roots for the active repo key are selected; unit: vscode-plugin/src/chat/__tests__/qa-retained-roots.test.ts: a 15 plus 2 session fixture groups under two roots with no overlap; unit: vscode-plugin/src/chat/__tests__/qa-retained-roots.test.ts: a repo with no retained roots returns an empty selection | [[c3]] [[c5]] [[c8]] |
| 3 | **`t3`** Read-only ledger-backed SessionFilesFs | M | — | `t1`, `t2` | unit: vscode-plugin/src/chat/__tests__/qa-retained-fs.test.ts: every mutator including copyRange throws and leaves the custody folder and ledger byte-identical; unit: vscode-plugin/src/chat/__tests__/qa-retained-fs.test.ts: head, rows and rows.previous names resolve to the ledger row and an unknown name is not found; unit: vscode-plugin/src/chat/__tests__/qa-retained-fs.test.ts: a custody copy whose bytes or size differ from its row is refused while other sessions still read; unit: vscode-plugin/src/chat/__tests__/qa-retained-fs.test.ts: list, stat and readBytes match what the file store expects for a head with and without rows | [[c1]] [[c5]] [[c10]] |
| 4 | **`t4`** Retained store builder | S | — | `t3` | unit: vscode-plugin/src/chat/__tests__/qa-retained-store.test.ts: save, append, setStatus and eviction throw WriteRefusedError and the in-memory transcript is unchanged; unit: vscode-plugin/src/chat/__tests__/qa-retained-store.test.ts: a torn rows file is not repaired and the session opens with the rows that parse; unit: vscode-plugin/src/chat/__tests__/qa-retained-store.test.ts: a session whose file fails verification is left out and logged once; unit: vscode-plugin/src/chat/__tests__/qa-retained-store.test.ts: more sessions than maxSessions are all listed and none is evicted | [[c1]] [[c3]] [[c5]] |
| 5 | **`t5`** Panel permanent read-only mode | M | — | — | integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: with chatLocks supplied a retained chat holds no lock, shows the retained notice and answers only READ_ONLY_MESSAGES; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: with chatLocks absent a retained chat is still read-only; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: no viewer timer runs for a retained chat past the timer interval and it never becomes writable; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a send in a retained chat is refused, typed text is handed back and nothing is dispatched or continued natively; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: with isRetainedChat absent or false lock-based read-only behaviour and its timer are unchanged | [[c2]] [[c11]] |
| 6 | **`t6`** Placeholder for unrenderable retained rows | S | — | `t5` | integration: vscode-plugin/src/chat/__tests__/chat-panel-retained-rows.test.ts: a retained row of an unsupported kind renders as a labelled placeholder at its position and the chat still opens; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained-rows.test.ts: no retained row role makes the render path throw; integration: vscode-plugin/src/chat/__tests__/chat-panel-retained-rows.test.ts: rows of the supported kinds render exactly as before | [[c5]] [[c12]] |
| 7 | **`t7`** Generation-mode wiring | M | — | `t2`, `t4`, `t5` | integration: vscode-plugin/src/chat/__tests__/qa-retained-wiring.test.ts: a merged chain with an empty generation store lists, opens and counts all 17 retained sessions in the history feed; integration: vscode-plugin/src/chat/__tests__/qa-retained-wiring.test.ts: a shared id is served from the generation store and is not marked retained; integration: vscode-plugin/src/chat/__tests__/qa-retained-wiring.test.ts: a write routed to a retained session refuses with WriteRefusedError; unit: vscode-plugin/src/chat/__tests__/qa-retained-wiring.test.ts: isRetainedChat is true only when the retained store has the head and no generation store does; unit: vscode-plugin/src/chat/__tests__/qa-retained-wiring.test.ts: the retained-history modules import none of the migration, publication or maintenance modules; integration: vscode-plugin/src/chat/__tests__/qa-retained-wiring.test.ts: building and reading the retained stores leaves queue row counts and generation folder hashes unchanged; integration: vscode-plugin/src/chat/__tests__/qa-retained-wiring.test.ts: a refused snapshot or ledger and a repo with no retained roots leave the chain unchanged | [[c4]] [[c5]] [[c7]] |
| 8 | **`t8`** Build, install and smoke on this machine | S | — | `t6`, `t7` | smoke: Reload VS Code on this machine: the history dropdown lists the 17 earlier chats (user confirms); smoke: Open every one of the 17: each opens with the retained notice and none fails to open (user confirms); smoke: Trying to send in a retained chat is refused and nothing is dispatched (user confirms); smoke: Scripted hashes of the custody folder and generation folders and the queue database row counts are identical before and after | [[c6]] [[c7]] |

### 1.1 TASK-1f08642487739f72-s1-t1 — Shared hash-checked ledger read

Extract the ledger hash check and row select that listQaStagedRecovery and readQaStagedRecoveryContent each do into one shared core, and add a loader that returns every read-only ledger row of a staged generation in pages of 256, plus a synchronous verified read of one custody item through QaNativeFiles.verifiedRange. The two existing exports keep their behaviour and return shapes. The loader is async because node:sqlite is imported dynamically, so it runs once before the stores are built and the synchronous fs added later never makes a database call. Before writing the wiring in t7, check in extension.ts whether the code that builds the generation-mode stores can await the loader; if it cannot, the loader must complete before the chat panel is first shown, and the BUILD says which was found.

**Acceptance checks:**
- The existing migration-panel recovery tests pass unchanged
- A ledger whose hash differs from the staged receipt makes the loader refuse and return nothing
- A ledger of 300 read-only rows is returned completely, in pages of 256
- A custody item whose bytes or size differ from its row is refused by the verified read
- The BUILD records whether the store-building code in extension.ts awaits the loader or the loader completes before the panel is shown

### 1.2 TASK-1f08642487739f72-s1-t2 — Snapshot roots from the verified source snapshot

Read migration/source-snapshot.json from the staged generation, check its sha256 against sourceSnapshotHash in the staged receipt before using it (the pattern at qa-migration-recovery.ts:56), and select the roots whose kind is chat-sessions, workspace or profile and whose repoKeys include the active repo key. Return the root ids with their ledger rows grouped by root.

**Acceptance checks:**
- A snapshot whose hash differs from the receipt yields no roots and a single warning
- Only chat-sessions, workspace and profile roots for the active repo key are returned
- On this machine's shape, 295 items group under the two roots (a99824cd and 452c6636) with 17 sessions and no overlap
- A repo with no retained roots returns an empty selection

### 1.3 TASK-1f08642487739f72-s1-t3 — Read-only ledger-backed SessionFilesFs

Implement SessionFilesFs for one root: list returns the names whose ledger source is <rootId>/<encodeURIComponent(name)>, stat and readBytes and readText serve the custody copy through the verified read, an unknown name is not found, and every other method throws, including copyRange, which the LLD's mutator list omitted, plus writeExclusive, syncFile and syncDirectory. The ledger hash and the snapshot hash are checked eagerly, while each custody item is verified on its first read and that check stays mandatory; the largest item here is 87,092 bytes, so an eager check at load is also acceptable if the build prefers it, and the BUILD records the choice.

**Acceptance checks:**
- Every mutator, including copyRange, throws and leaves the custody folder and ledger byte-identical
- head.json, rows.ndjson and rows.previous.ndjson names resolve to the right row and unknown names are not found
- A custody copy that fails its hash makes that session unreadable while others still read
- list, stat and readBytes return what the file store expects for a head with and without a rows file
- Every custody item is verified at its first read, whichever of lazy or eager the build chose

### 1.4 TASK-1f08642487739f72-s1-t4 — Retained store builder

Build one file store per retained root with createFileChatSessionStore over the fs from t3, with writeGuard and repairOnRead returning false, no eviction, and a logger that records a left-out session once. Return the stores, the chain-ready combined store and a hasHead lookup, and verify each session's head and rows against the ledger before it is listed.

**Acceptance checks:**
- save, append, setStatus and eviction throw WriteRefusedError and the in-memory transcript is unchanged
- A torn rows file is not repaired and the session opens with the rows that parse
- A session whose file fails verification is left out and logged once, and the rest load
- More sessions than maxSessions are all listed and none is evicted

### 1.5 TASK-1f08642487739f72-s1-t5 — Panel permanent read-only mode

Add the optional isRetainedChat dep to ChatPanelHostDeps and a RETAINED_NOTICE constant. takeShown checks isRetainedChat first, before the chatLocks early return, sets readOnly to RETAINED_NOTICE, takes no lock and returns false; watchShown starts no viewer timer for a retained chat. Everything else stays as it is, and only READ_ONLY_MESSAGES are answered.

**Acceptance checks:**
- With isRetainedChat true and chatLocks supplied, takeShown returns false, holds no lock and sets the retained notice
- The same with chatLocks absent
- No viewer timer runs for a retained chat past the timer interval and the chat is never writable
- A send is refused, typed text is handed back and nothing is dispatched
- With isRetainedChat absent or false, lock-based read-only behaviour and its timer are unchanged

### 1.6 TASK-1f08642487739f72-s1-t6 — Placeholder for unrenderable retained rows

Find the path an unknown or malformed retained row takes from the file store through the transcript window and pager into the webview, confirm the webview's existing fallback renderer shows it, and where it would be dropped or throw, make the panel emit a labelled placeholder row (wording to be fixed here, for example Retained row unavailable) at the row's original position. No new webview row type unless the check shows the fallback line is unlabelled.

**Acceptance checks:**
- A retained row with an unknown role renders as a visible labelled placeholder at its position
- The render path never throws for a retained row of any role
- Rows of the supported kinds render exactly as before
- The chat still opens and the surrounding rows are intact

### 1.7 TASK-1f08642487739f72-s1-t7 — Generation-mode wiring

In extension.ts, after the verified generation is selected, load the retained roots once, build the retained stores, and add them to the store chain at the lowest precedence below the existing stores; supply isRetainedChat to the panel as the retained store having the head and no generation store having it. A loader failure adds nothing and logs one warning. Decide and document whether the retained stores belong in the retention and eviction lists at lines 835 and 862, with a guard against any write or removal.

**Acceptance checks:**
- The merged chain with an empty generation store lists and opens all retained sessions
- A shared id is served from the generation store and is not marked retained
- Legacy mode and a generation with no retained roots leave the chain unchanged
- A refused snapshot or ledger leaves history as it is today and logs one warning
- An import-boundary test shows the new retained-history modules import none of the migration, publication or maintenance modules
- Building and reading the retained stores leaves the queue database row counts and the generation folder hashes unchanged

### 1.8 TASK-1f08642487739f72-s1-t8 — Build, install and smoke on this machine

Run the unit and integration tests, build the extension and install it, and run a script that hashes the custody folder and generation folders and counts the queue rows before and after. The build does the install and the scripted comparison; the VS Code reload and the opening of the 17 chats happen in the user's real window and are confirmed by the user, and the BUILD records what was confirmed.

**Acceptance checks:**
- The history dropdown lists the 17 earlier chats, as confirmed by the user
- Every one of the 17 opens with the retained notice and none fails, as confirmed by the user
- A send in a retained chat is refused and nothing is dispatched, as confirmed by the user
- The scripted custody and generation hashes and queue row counts are identical before and after

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Ledger-backed fs: every mutator (mkdir, writeText, appendText, rename, remove, truncate, writeExclusive, syncFile, syncDirectory) throws and leaves the custody folder and ledger byte-identical | `t3` |
| Name resolution: <stem>.head.json, <stem>.rows.ndjson and <stem>.rows.previous.ndjson map to the ledger row whose source is <rootId>/<encodeURIComponent(name)>; an unknown name is not found | `t3` |
| Verified read: a custody copy whose bytes or size differ from its row is refused and that session is left out while the others load | `t1`, `t3`, `t4` |
| Ledger gate: a ledger whose hash differs from the staged receipt adds no retained store | `t1`, `t7` |
| Paging: a ledger of more than 256 read-only rows (fixture of 300) is read completely | `t1` |
| Root selection: only chat-sessions, workspace and profile roots whose repoKeys include the active repo key | `t2` |
| A file store over this fs: save, append, setStatus and eviction throw WriteRefusedError; a torn rows file is not repaired | `t4` |
| isRetainedChat: true only when the retained store has the head and no generation store does | `t7` |
| createMergedChatSessionStore with an empty generation store over a retained store: list, hasMessages and get return all retained sessions | `t7` |
| A shared id: the generation copy wins and is treated as an ordinary chat | `t7` |
| A write routed to a retained session refuses with WriteRefusedError and the in-memory transcript is unchanged | `t4`, `t7` |
| Chat panel with isRetainedChat true and chatLocks supplied: takeShown returns false without holding a lock, the retained notice shows, and only READ_ONLY_MESSAGES are answered | `t5` |
| Same with chatLocks absent: still read-only | `t5` |
| Chat panel with a retained chat shown past the viewer timer interval: no timer runs, the view is not re-rendered and the chat never becomes writable | `t5` |
| A send in a retained chat is refused, typed text is handed back and nothing is dispatched or continued natively | `t5` |
| A retained row of an unsupported kind renders as a placeholder and the chat still opens | `t6` |
| Chat panel with isRetainedChat absent or false: lock-based read-only behaviour and its timer are unchanged | `t5` |
| History feed (store.list filtered by hasMessages) includes the retained sessions | `t7` |
| Reload VS Code on this machine: the history dropdown lists the 17 earlier chats | `t8` |
| Open every one of the 17: each opens with the retained notice and none fails to open | `t8` |
| Trying to send in a retained chat is refused and nothing is dispatched | `t8` |
| Hashes of the custody folder and generation folders and the queue database row counts are identical before and after | `t7`, `t8` |

## 3. References

- **[[c1]]** `code` `vscode-plugin/src/chat/session-file-store.ts:73-101` — "SessionFilesFs: the injectable, synchronous file interface the file store reads and writes through."
- **[[c2]]** `code` `vscode-plugin/src/chat/chat-panel.ts:1462-1475` — "takeShown: returns true at once when chatLocks is absent, otherwise tries to hold the lock and sets readOnly only on failure."
- **[[c3]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:176-200` — "listQaStagedRecovery and readQaStagedRecoveryContent: recompute the ledger hash, then read rows 256 at a time or one verified item. Crosswalk: the LLD's invariant source c2 maps to this citation."
- **[[c4]]** `code` `vscode-plugin/src/extension.ts:862-867` — "The merged store chain and its retention and eviction lists. Crosswalk: the LLD's invariant source c1 maps to this citation."
- **[[c5]]** `code` `vscode-plugin/src/chat/session-file-store.ts:746-754` — "save throws WriteRefusedError when writeGuard is false; append and setStatus roll back and rethrow."
- **[[c6]]** `code` `vscode-plugin/src/chat/qa-migration-ui.ts:27` — "Queued, held and uncertain messages act only through the migration panel. Crosswalk: the LLD's invariant source c6."
- **[[c7]]** `doc` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T19-ROLLOUT-RUNBOOK.md` — "After publication only forward recovery is allowed: never overwrite the destination, delete unresolved source items or start another migration."
- **[[c8]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:96-139` — "Promotion requires fully supported rows, which is why none of the 17 sessions was promoted."
- **[[c9]]** `code` `vscode-plugin/src/chat/qa-migration-recovery.ts:56` — "The snapshot's sha256 is checked against sourceSnapshotHash in the staged receipt; a mismatch throws Retained inventory changed."
- **[[c10]]** `code` `vscode-plugin/src/chat/session-store.ts:888` — "WriteRefusedError: the refusal type thrown by the file store and handled nowhere outside it."
- **[[c11]]** `code` `vscode-plugin/src/chat/chat-panel.ts:414-421` — "OPEN_ELSEWHERE_NOTICE, UNLOCKABLE_NOTICE and READ_ONLY_MESSAGES. Crosswalk: the LLD's invariant source c5 maps to this citation."
- **[[c12]]** `prior-artifact` `LLD s1 error path: a retained row has a kind the chat panel cannot render` — "Show a visible placeholder row stating that the entry cannot be shown, and keep the rest of the transcript; never throw from the render path."
