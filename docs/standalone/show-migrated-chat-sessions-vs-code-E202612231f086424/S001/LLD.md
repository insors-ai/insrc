<!-- insrc:artifact LLD-1f08642487739f72-s1 -->

# LLD: STORY-1f08642487739f72-s1 — REVISION 3 of LLD-1f08642487739f72-s1 (ISSUE-1f08642487739f72): back-flow what the build learned into the design, keeping alternative a1. Do not change scope. Record these as the design the build implements. (1) VERIFICATION: every custody copy is hashed whole as a stream (256 KB reads) against its ledger row's sha256 and size, plus nlink 1, owner uid (skipped where process.getuid does not exist, e.g. Windows) and a recorded file identity (ino, size, mtime, ctime); reads are by range, re-open the file and re-check identity before and after; a copy over 16 MB is never read whole (readText refuses). The loader awaits verifyAll for every root before the history is handed out (about 0.4 s for 400 MB), so a damaged copy is never listed. verifyAll stays on the interface and only hashes what is not yet hashed. A damaged copy looks absent (stat/list) and fs.damaged(path) says it is damaged as against never in the ledger. (2) DAMAGED CHATS: a chat whose current OR previous rows copy failed verification is left out of the feed (hasMessages false) and the log names the chat; a chat whose rows file is missing, holds fewer rows than its head records, or has only a previous rows copy opens by salvage with every row that parses, read by segment through openSegmentedLog, never creating or repairing a file. (3) LAZY ROWS: a chat is shown through a Proxy over its transcript that checks each row as it is read, by index and by slice, and never copies it up front (copying a 280 MB chat read the whole file: 36 s open; now about 1 s, all 17 in about 3 s). The newest 4 opened chats are kept (LRU). (4) ROW CHECKS: a row is shown only if it is a qa row passing readQaTranscriptRef, a user/assistant/marker row with a string role and string text and well-formed attachments (objects with a string id), tool-result with string output, permission-outcome with string toolName, selection-outcome with chosen an array of strings, or diff with string path and lines array; otherwise a marker row with the text An earlier entry of this chat cannot be shown here. replaces it, and nothing throws. (5) NO LIVE STATE: the retained store holds no Q&A authority (qa.presence is always absent, so it never wins routing over a generation chat), activeChats is always empty even when a head was left as working, and append and setStatus always throw WriteRefusedError (including for salvaged chats, where the file store would return quietly). (6) OWNERSHIP: ownedElsewhere(id) is supplied by extension.ts from the local, fallback and legacy stores; a retained chat never lists, counts or opens when a generation store holds the id, even if that one cannot be read. (7) ORDER: roots are returned in snapshot order, so the first listed root wins a shared id. (8) FS: the read-only fs has ten mutators including copyRange, all throwing. (9) WIRING: the retained stores are not added to the retention or eviction lists because nothing in them is written or removed; the old unawaited verifyAll call is gone; failure to load retained history is logged as Earlier chats are not shown and does not block activation. (10) LEDGER: readQaVerifiedLedger in qa-custody-ledger.ts reads the ledger in pages of 256 and checks its hash; qa-generation-stage.ts uses the same function. Known limitation: reading a very long retained chat row by row costs about 1 ms a row; the panel reads in windows so it is not affected. Open questions: none new.

## Summary

**Epic:** `show-migrated-chat-sessions-vs-code`
**HLD base run:** `wf-1798435733127-6q8okl`
**HLD effective hash:** `2345d1948cea...`

The 17 chats the chat-storage upgrade retained show in the history dropdown and open as read-only transcripts. They are read from the generation's own verified copies, every copy is checked before the list is shown, and nothing is written, copied or sent. A long chat opens in about a second because its rows are read and checked only as they are shown.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `readQaVerifiedLedger`

```typescript
readQaVerifiedLedger(db: DatabaseSync, ledgerHash: string): Record<string, unknown>[]
```

**Parameters:**
- `db: DatabaseSync` — The queue database, opened read-only.
- `ledgerHash: string` — The hash the staged receipt names for the whole custody ledger.

**Returns:** `Record<string, unknown>[]` — Every qa_import_items row, read in pages of 256 in key order.

**Errors:**
- `Error` when Staged custody ledger changed: the recomputed hash differs from the receipt.

**Preconditions:**
- The receipt was read from the same database.

**Postconditions:**
- Used by both the retained history and the migration stage; nothing is written.

### 2.2 `readQaRetainedRoots`

```typescript
readQaRetainedRoots(deps: QaRetainedHistoryDeps): Promise<ReadonlyMap<string, readonly LedgerRow[]>>
```

**Parameters:**
- `deps: QaRetainedHistoryDeps` — Queue path, chat home and the active repo key.

**Returns:** `ReadonlyMap<string, readonly LedgerRow[]>` — For each eligible root id, its read-only ledger rows, in the order the snapshot lists the roots.

**Errors:**
- `Error` when The ledger hash or the snapshot hash differs from the staged receipt (Retained inventory changed).

**Preconditions:**
- A staged receipt exists in the queue database.

**Postconditions:**
- Only roots of kind chat-sessions, workspace or profile whose repoKeys include the repo key are returned.
- The first listed root wins a shared session id.

### 2.3 `createQaRetainedFs`

```typescript
createQaRetainedFs(rootDir: string, rows: readonly LedgerRow[], chatHome: string, logger?: FileStoreLogger): QaRetainedFs
```

**Parameters:**
- `rootDir: string` — The virtual sessions folder of one root.
- `rows: readonly LedgerRow[]` — The root's ledger rows.
- `chatHome: string` — Where the custody copies live.
- `logger: FileStoreLogger` _(optional)_ — Receives one warning per damaged copy naming its chat.

**Returns:** `QaRetainedFs` — A read-only SessionFilesFs plus damaged(path) and verifyAll().

**Errors:**
- `Error` when Any of the ten mutators is called, or readText is asked for a copy over 16 MB.

**Preconditions:**
- The rows come from a verified ledger.

**Postconditions:**
- A copy is hashed whole as a stream against its row's sha256 and size, with nlink 1, the owner's uid (where the platform has one) and a recorded file identity.
- Reads are by range and re-check the identity before and after; a changed copy becomes unreadable.
- A copy that failed verification looks absent to stat and list, and damaged(path) reports it.
- verifyAll hashes only what is not yet hashed.

### 2.4 `retainedRow`

```typescript
retainedRow(row: TranscriptEntry, scope?: QaSessionScope): TranscriptEntry
```

**Parameters:**
- `row: TranscriptEntry` — A retained row.
- `scope: QaSessionScope` _(optional)_ — Repo key and session id for checking a qa row.

**Returns:** `TranscriptEntry` — The row itself when the panel can show it, otherwise a marker row with the text An earlier entry of this chat cannot be shown here.

**Postconditions:**
- Never throws, whatever the row holds.
- Shown rows: a qa row that passes readQaTranscriptRef; user, assistant or marker with a string role, string text and attachments that are objects with a string id; tool-result with a string output; permission-outcome with a string toolName; selection-outcome whose chosen is an array of strings; diff with a string path and a lines array.

### 2.5 `retainedSession`

```typescript
retainedSession(s: ChatSession | undefined, repoKey: string): ChatSession | undefined
```

**Parameters:**
- `s: ChatSession | undefined` — A chat from the file store.
- `repoKey: string` — Scope for qa rows.

**Returns:** `ChatSession | undefined` — The chat whose transcript is a view that checks each row as it is read, by index and by slice.

**Postconditions:**
- The transcript is never copied up front: copying a 280 MB chat read its whole file and took 36 s; the view opens it in about 1 s.

### 2.6 `loadQaRetainedHistory`

```typescript
loadQaRetainedHistory(deps: QaRetainedHistoryDeps): Promise<QaRetainedHistory | undefined>
```

**Parameters:**
- `deps: QaRetainedHistoryDeps` — Location, repo key, logger and an ownedElsewhere predicate.

**Returns:** `QaRetainedHistory | undefined` — One read-only store over every retained root, hasHead, sessionCount and verifyAll; undefined when the repo has no retained root.

**Errors:**
- `Error` when The ledger or snapshot cannot be verified; the caller logs it and shows no earlier chats.

**Preconditions:**
- A verified generation was selected.

**Postconditions:**
- Every copy is verified before it returns, so a damaged copy is never listed.
- A chat whose current or previous rows copy failed verification is left out of the feed.
- A chat whose rows file is missing, short of its head's count, or only a previous copy opens with every row that parses, read by segment; no file is created or repaired.
- A chat a generation store holds never lists, counts or opens from here, even when that one cannot be read.
- qa.presence is always absent, activeChats is always empty, and append and setStatus always throw WriteRefusedError.
- The newest four opened chats are kept for the next open.

### 2.7 `isQaRetainedChat`

```typescript
isQaRetainedChat(retained: Pick<QaRetainedHistory, 'hasHead'> | undefined, generationStores: readonly { hasHead(id: string): boolean }[], id: string): boolean
```

**Parameters:**
- `retained: Pick<QaRetainedHistory, 'hasHead'> | undefined` — The retained history, if any.
- `generationStores: readonly { hasHead(id: string): boolean }[]` — The local, fallback and legacy stores.
- `id: string` — The session id.

**Returns:** `boolean` — True when a retained store holds the chat and no generation store does.

**Postconditions:**
- Supplied to the panel as isRetainedChat.

### 2.8 `createFileChatSessionStore`

```typescript
createFileChatSessionStore(deps: FileStoreDeps): ChatSessionStore & { hasHead(id: string): boolean; log(id: string): TranscriptLog | undefined }
```

**Parameters:**
- `deps: FileStoreDeps` — For a retained root: the read-only fs, writeGuard false, repairOnRead false, maxSessions at its maximum, evictGuard false.

**Returns:** `ChatSessionStore & { hasHead(id: string): boolean; log(id: string): TranscriptLog | undefined }` — A store that lists and reads retained chats and cannot change them.

**Errors:**
- `WriteRefusedError` when save is called; append and setStatus are wrapped to always throw it.

**Preconditions:**
- The fs comes from a ledger whose hash matched the staged receipt.

**Postconditions:**
- Nothing is created, modified, truncated, removed or evicted.

### 2.9 `ChatPanelHostDeps`

```typescript
interface ChatPanelHostDeps { readonly isRetainedChat?: ((sessionId: string) => boolean) | undefined }
```

**Parameters:**
- `isRetainedChat: (sessionId: string) => boolean` _(optional)_ — True when the shown chat is retained. Absent means none is.

**Returns:** `boolean` — Whether the shown chat is permanently read-only.

**Preconditions:**
- extension.ts builds it with isQaRetainedChat over the local, fallback and legacy stores.

**Postconditions:**
- takeShown checks it first and sets RETAINED_NOTICE; watchShown starts no viewer timer for such a chat; only READ_ONLY_MESSAGES are answered.

### 2.10 `takeShown`

```typescript
takeShown(id: string): boolean
```

**Parameters:**
- `id: string` — The session about to be shown.

**Returns:** `boolean` — True when the chat may be changed in this window; false for a retained chat.

**Preconditions:**
- Called before anything is written for the chat.

**Postconditions:**
- A retained chat returns false without a lock, with or without chatLocks; other chats are unchanged.

### 2.11 `readQaVerifiedGeneration`

```typescript
readQaVerifiedGeneration(token: QaVerifiedGeneration): { scope: QaGenerationScope; identity: ReturnType<typeof readQaGenerationScope>; paths: ReturnType<typeof qaGenerationPaths>; generationId: string }
```

**Parameters:**
- `token: QaVerifiedGeneration` — The verified generation chosen by the host.

**Returns:** `{ scope, identity, paths, generationId }` — Pinned identity and paths used to locate the queue and chat home.

**Errors:**
- `QaGenerationRefused` when The generation cannot be verified; no retained store is added.

**Preconditions:**
- The host selected a verified generation.

**Postconditions:**
- Unchanged; used only to locate the generation.

## 3. Data model changes

### 3.1 `Retained history root` — new

A virtual read-only sessions folder for one snapshot root id, built from the ledger rows whose source starts with that root id. Roots are those of kind chat-sessions, workspace or profile whose repoKeys include the active repo key, kept in snapshot order. A name <stem>.head.json, <stem>.rows.ndjson or <stem>.rows.previous.ndjson resolves to the row whose source is <rootId>/<encodeURIComponent(name)>; its bytes come from the custody copy <chatHome>/migration/retained/<key> after verification.

**Call sites:**
- `vscode-plugin/src/chat/qa-retained-history.ts`
- `vscode-plugin/src/chat/qa-custody-ledger.ts`
- `vscode-plugin/src/chat/qa-generation-stage.ts`

### 3.2 `ChatSessionStore chain` — field-modify

In generation mode the chain gains the retained read-only store at the lowest precedence, below the local, fallback and legacy stores; the merged store lets the higher store win a shared id. The retained store is not in the retention or eviction lists because nothing in it is written or removed. Legacy mode and a generation without retained roots are unchanged.

**Call sites:**
- `vscode-plugin/src/extension.ts`
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/session-file-store.ts`

### 3.3 `Chat panel read-only state` — field-modify

A shown chat has at most one read-only reason: open in another window, unlockable, or retained; retained is checked first and is permanent. A retained chat never holds a lock, never starts the viewer timer and is never promoted to writable.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`

## 4. Error paths

**Error cases**

- **The staged custody ledger or the source snapshot no longer matches the staged receipt, or the receipt cannot be read** (recoverable)
  - Detection: readQaVerifiedLedger recomputes the ledger hash and readQaRetainedRoots hashes the snapshot file; either mismatch throws (Staged custody ledger changed, Retained inventory changed).
  - Response: loadQaRetainedHistory throws; extension.ts logs 'Earlier chats are not shown' and builds the chain without a retained store. Activation continues.
  - User impact: Earlier chats stay hidden; the migration panel still reports the same error.
- **A custody copy is missing, or its bytes, size, link count, owner or identity do not match** (recoverable)
  - Detection: The streamed verification in createQaRetainedFs fails, or a later ranged read finds the file identity changed; the result is recorded as damaged.
  - Response: The copy looks absent to stat and list; one warning names the chat. A chat whose head, current rows copy or previous rows copy is damaged is left out of the feed (hasMessages is false) and does not open. The other chats are kept. Because verifyAll finishes before the history is handed out, a damaged copy is never listed.
  - User impact: One earlier chat is missing from history; its retained item stays in the migration panel.
- **A head is present but its rows file is missing, holds fewer rows than the head records, or only a previous rows copy exists** (recoverable)
  - Detection: The file store will not accept the rows, so get returns nothing while the head exists and the copy is not damaged.
  - Response: salvage reads the head and the current rows copy, else the previous one, through openSegmentedLog, so every row that parses survives; nothing is created or repaired. The chat opens read-only.
  - User impact: An old chat may show fewer messages; nothing on disk changes.
- **A retained row has a shape the panel cannot show (unknown role, non-string role or text, malformed attachments, selection-outcome choices that are not strings, a qa row that fails readQaTranscriptRef)** (recoverable)
  - Detection: retainedRow checks the role-specific fields as the row is read, by index and by slice.
  - Response: A marker row with the text An earlier entry of this chat cannot be shown here replaces it in place; the rest of the transcript is unchanged and nothing throws.
  - User impact: The chat opens with a marked gap instead of failing to open.
- **A write reaches a retained chat** (recoverable)
  - Detection: The fs mutators and the wrapped append and setStatus throw WriteRefusedError; save is refused by the file store.
  - Response: The error propagates and the in-memory transcript is unchanged; the panel keeps its retained notice.
  - User impact: No data changes; the user sees the notice.
- **A retained id also exists in a generation store, even one that cannot be read** (recoverable)
  - Detection: The ownedElsewhere predicate supplied by extension.ts is checked by hasMessages and get; isQaRetainedChat compares hasHead.
  - Response: The retained store lists, counts and opens nothing for that id, so the generation copy is the only one that can be shown.
  - User impact: None; the generation chat is shown under the normal rules, or hidden if it cannot be read.
- **A retained head was left marked as working** (recoverable)
  - Detection: The retained store's activeChats is fixed to an empty list.
  - Response: The chat is never reported active, so nothing follows or restores a turn for it.
  - User impact: None.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A retained chat has a nativeSessionId in its head | It is shown as a transcript only; because the chat is read-only no native continuation starts. |
| A retained chat has queued messages in the queue database | The transcript appears in history; queued messages stay held and act only through the migration panel. |
| The same session id appears in two retained roots | The root the snapshot lists first wins. |
| The repo has no retained roots | loadQaRetainedHistory returns undefined and the chain is unchanged. |
| A retained chat is shown with chatLocks supplied, and with chatLocks absent | Both open it read-only with the retained notice and neither holds a lock. |
| A retained chat stays on screen past the viewer timer interval | No timer runs for it, so it is not re-rendered or promoted to writable. |
| More retained chats than the file store's maxSessions | All are listed and none is evicted. |
| The ledger holds more than 256 read-only rows (295 here) | It is read in pages of 256 until exhausted, so no row is missed. |
| A custody copy over 16 MB (up to 280 MB here) | It is hashed as a stream and read by range; readText refuses to read it whole. |
| The platform has no process.getuid (Windows) | The owner check is skipped and the other checks still apply, so copies verify. |
| A very long retained chat read row by row | About 1 ms a row; the panel reads in windows, so opening and scrolling are not affected. |
| A retained chat is opened a second time | It is served from the newest four opened chats unless its copy has become unreadable. |

**Invariants to preserve**

- Custody copies, ledger rows and the migration snapshot are never written, repaired, evicted or deleted by the plugin. [[c1]]
- The ledger is read only through readQaVerifiedLedger, which the migration stage also uses, and its hash is checked against the staged receipt. [[c2]]
- History for the generation's own stores and legacy-mode behaviour is unchanged; the history list remains store.list() filtered by hasMessages. [[c3]]
- A chat that another window holds, or that cannot be locked, keeps its existing read-only behaviour, notices and viewer timer. [[c3]]
- Queued, held and uncertain messages act only through the migration panel and are never sent by this feature. [[c1]]

## 5. Test strategy

**Test framework:** `node:test with node:assert/strict, in vscode-plugin/src/chat/__tests__/*.test.ts alongside merged-session-store.test.ts and session-file-store.test.ts`

**Test levels**

- **unit** — Prove the ledger-backed fs reads only verified bytes and can never mutate, and that root selection, verification, damage handling and row checks are correct.
  - Subjects: `Ledger-backed fs: every mutator (mkdir, writeText, appendText, rename, remove, truncate, writeExclusive, syncFile, syncDirectory) throws and leaves the custody folder and ledger byte-identical`, `Name resolution: <stem>.head.json, <stem>.rows.ndjson and <stem>.rows.previous.ndjson map to the ledger row whose source is <rootId>/<encodeURIComponent(name)>; an unknown name is not found`, `Verified read: a custody copy whose bytes or size differ from its row is refused and that session is left out while the others load`, `Ledger gate: a ledger whose hash differs from the staged receipt adds no retained store`, `Paging: a ledger of more than 256 read-only rows (fixture of 300) is read completely`, `Root selection: only chat-sessions, workspace and profile roots whose repoKeys include the active repo key`, `A file store over this fs: save, append, setStatus and eviction throw WriteRefusedError; a torn rows file is not repaired`, `isRetainedChat: true only when the retained store has the head and no generation store does`
  - Fixtures: `temp generation with a custody folder, a qa_import_items table and a staged receipt, including a torn rows file, a wrong-hash item, a missing rows file, a damaged previous rows copy and a rows file over 16 MB`, `a 300-row ledger fixture`
- **integration** — Prove the merged chain lists and opens retained chats and that the panel treats them as permanently read-only.
  - Subjects: `createMergedChatSessionStore with an empty generation store over a retained store: list, hasMessages and get return all retained sessions`, `A shared id: the generation copy wins and is treated as an ordinary chat`, `A write routed to a retained session refuses with WriteRefusedError and the in-memory transcript is unchanged`, `Chat panel with isRetainedChat true and chatLocks supplied: takeShown returns false without holding a lock, the retained notice shows, and only READ_ONLY_MESSAGES are answered`, `Same with chatLocks absent: still read-only`, `Chat panel with a retained chat shown past the viewer timer interval: no timer runs, the view is not re-rendered and the chat never becomes writable`, `A send in a retained chat is refused, typed text is handed back and nothing is dispatched or continued natively`, `A retained row of an unsupported kind renders as a placeholder and the chat still opens`, `Chat panel with isRetainedChat absent or false: lock-based read-only behaviour and its timer are unchanged`, `History feed (store.list filtered by hasMessages) includes the retained sessions`
  - Fixtures: `retained fixture of 17 sessions modelled on the real layout (15 in one root, 2 in another) including one with an unsupported row kind`, `a generation store holding one overlapping id`, `chat panel test harness used by existing panel tests`
- **smoke** — Check the real installed extension against the real published generation without changing it.
  - Subjects: `Reload VS Code on this machine: the history dropdown lists the 17 earlier chats`, `Open every one of the 17: each opens with the retained notice and none fails to open`, `Trying to send in a retained chat is refused and nothing is dispatched`, `Hashes of the custody folder and generation folders and the queue database row counts are identical before and after`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `integration: merged chain lists and opens retained sessions when the generation store is empty`, `smoke: dropdown lists the 17 earlier chats and each one opens` |
| `ac2` | `unit: ledger-backed fs leaves custody folder and ledger byte-identical for every mutator`, `smoke: custody and generation hashes identical before and after` |
| `ac3` | `unit: no migration or maintenance call is reachable from the retained store`, `smoke: queue database row counts unchanged after history load` |
| `ac4` | `integration: a send in a retained chat is refused, nothing is dispatched and no native continuation starts, with and without chatLocks`, `smoke: send refused in a retained chat` |

## 6. Migration

**State before:** In generation mode the plugin builds its chat stores only over the generation's workspace, profile and global session folders, which are empty after the cutover. The 17 retained legacy sessions exist only as ledger-recorded custody copies inside the generation's migration folder (all 295 items read-only, none activated) and show only as retained items in the migration panel. The history dropdown lists none of them.

**State after:** In generation mode the plugin adds read-only retained stores, read from the ledger-verified custody copies, at the lowest precedence of the chain. Every copy is hashed before the history is handed out, so a damaged copy is never listed. The panel treats a retained chat as permanently read-only: it checks that first, never holds a lock and never starts the viewer timer. The dropdown lists and opens all 17 earlier chats as transcripts; the largest opens in about 1 s. Nothing in the custody folder, the generation or the queue database changes.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Ship the plugin build with the retained stores added to the chain only when a verified generation is selected and its staged ledger hash and snapshot hash match the staged receipt. There is no data migration step. — ↩ rollbackable
2. Install the build and reload VS Code on the affected machine; confirm the dropdown lists the 17 earlier chats, that each opens, and that a send in one is refused. — ↩ rollbackable

**Backward compat:** No public API changes. ChatPanelHostDeps gains one optional field; absent, behaviour is unchanged. Legacy mode and the generation's own stores behave as before, and a generation without retained roots gets an unchanged chain. The migration stage reads the ledger through the same readQaVerifiedLedger, with the same result. Installing an older plugin build hides the earlier chats again without any data change.

## 7. Alternatives considered

### 7.1 a1: Ledger-backed read-only retained store with a permanent read-only chat mode — **CHOSEN**

Serve the retained sessions from the generation's verified custody copies through read-only file stores, and mark them permanently read-only in the panel.

After the staged receipt's ledger hash and the snapshot hash are checked, build one file store per retained sessions root (kinds chat-sessions, workspace, profile whose repoKeys include the repo key), in snapshot order, over a read-only fs that maps head and rows names to ledger rows and reads them by verified range. Every copy is hashed before the history is handed out; the stores hold no Q&A authority and no active chats, refuse append and setStatus, and show rows through a lazy checking view. They join the chain at the lowest precedence, and the panel treats a retained chat as read-only with no lock or viewer timer.

### 7.2 a2: Materialize legacy sessions into the generation

Copy each retained session into the generation's session roots through a new forward-recovery step.

A new maintenance mode, run as forward recovery, reads the retained items from the migration folder, verifies their hashes and writes head and rows files into the generation's session roots, recording the operation in the migration journal. The plugin then needs no change because its stores see ordinary writable chats.

**Rejected because:** Would make the chats ordinary, but writes into a published generation through a new qualified operation, which the runbook allows only as forward recovery.

### 7.3 a3: Migration panel lists retained sessions as chats

Add a retained-chats section to the migration panel that opens a read-only transcript.

Extend the retained-items list in the migration panel so a head plus rows pair is grouped into a chat entry that opens a read-only transcript view through the existing retained-item read path, leaving the history dropdown unchanged.

**Rejected because:** Leaves the history dropdown empty, which is the main ask.

## 8. References

- **[[c1]]** `code` `vscode-plugin/src/chat/qa-retained-history.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-custody-ledger.ts`
- **[[c3]]** `code` `vscode-plugin/src/extension.ts`
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
