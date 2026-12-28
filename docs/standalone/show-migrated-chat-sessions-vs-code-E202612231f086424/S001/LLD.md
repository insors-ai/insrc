<!-- insrc:artifact LLD-1f08642487739f72-s1 -->

# LLD: STORY-1f08642487739f72-s1 — REVISION 4 of LLD-1f08642487739f72-s1 (ISSUE-1f08642487739f72). Keep alternative a1 and everything in revision 3. Record four changes the build made. (1) A custody copy that is changed, replaced or deleted after its verification is marked damaged on the next stat, list, damaged check or read, so a chat already held in memory stops opening and listing. (2) A chat whose head, current rows or previous rows copy is damaged neither lists with messages nor opens, and is not salvaged. (3) The newest four opened chats are kept over all roots together, one shared bound. (4) Limitation: the shared file store beneath keeps its own cache of opened chats, which this Story does not bound or change; changing it would be a separate Story.

## Summary

**Epic:** `show-migrated-chat-sessions-vs-code`
**HLD base run:** `wf-1798437651280-4kartc`
**HLD effective hash:** `60a9f56b1e09...`

The 17 chats the chat-storage upgrade retained show in the history dropdown and open as read-only transcripts. They are read from the generation's own verified copies, every copy is checked before the list is shown and again if it changes, and nothing is written, copied or sent. A long chat opens in about a second because its rows are read and checked only as they are shown.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)
9. [Open questions](#9-open-questions)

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
- Reads are by range and re-check the identity before and after; a copy that changed becomes unreadable.
- A verified copy whose file identity later differs, or that was deleted, is marked damaged on the next stat, list, damaged check or read, with one warning naming its chat.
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
- A chat whose head, current rows copy or previous rows copy is damaged has no messages, does not open and is not salvaged.
- A chat whose rows file is missing, short of its head's count, or only a previous copy opens with every row that parses, read by segment; no file is created or repaired.
- A chat a generation store holds never lists, counts or opens from here, even when that one cannot be read.
- qa.presence is always absent, activeChats is always empty, and append and setStatus always throw WriteRefusedError.
- The newest four opened chats are kept for the next open, one bound over all roots together; the file store beneath keeps its own cache of opened chats, which this Story does not bound.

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
- **A custody copy is missing, or its bytes, size, link count, owner or identity do not match when the history loads** (recoverable)
  - Detection: The streamed verification in createQaRetainedFs fails; the result is recorded as damaged.
  - Response: The copy looks absent to stat and list; one warning names the chat. A chat whose head, current rows copy or previous rows copy is damaged is left out of the feed (hasMessages is false), does not open and is not salvaged. The other chats are kept. Because verifyAll finishes before the history is handed out, a damaged copy is never listed.
  - User impact: One earlier chat is missing from history; its retained item stays in the migration panel.
- **A custody copy is changed, replaced or deleted after it was verified, while the chat is open or held in memory** (recoverable)
  - Detection: The intact check compares the copy's recorded file identity (inode, size, modification and change time) with the file on stat, list, damaged check and read, and a failed re-open is caught on read.
  - Response: The copy is marked damaged with one warning naming its chat; the chat stops listing with messages and get returns nothing, including for a chat already held in memory.
  - User impact: The chat leaves history until the window reloads and verifies again; nothing on disk is changed.
- **A head is present but its rows file is missing, holds fewer rows than the head records, or only a previous rows copy exists** (recoverable)
  - Detection: The file store will not accept the rows, so get returns nothing while the head exists and no copy is damaged.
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
  - Detection: The ownedElsewhere predicate supplied by extension.ts is checked by list, hasMessages and get; isQaRetainedChat compares hasHead.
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
| More than four retained chats are opened across the roots | The oldest opened ones beyond four, counted over all roots together, are dropped from the kept set and read again when next opened; the file store beneath keeps its own cache, which this Story does not bound. |

**Invariants to preserve**

- Custody copies, ledger rows and the migration snapshot are never written, repaired, evicted or deleted by the plugin. [[c1]]
- The ledger is read only through readQaVerifiedLedger, which the migration stage also uses, and its hash is checked against the staged receipt. [[c2]]
- History for the generation's own stores and legacy-mode behaviour is unchanged; the history list remains store.list() filtered by hasMessages. [[c3]]
- A chat that another window holds, or that cannot be locked, keeps its existing read-only behaviour, notices and viewer timer. [[c3]]
- Queued, held and uncertain messages act only through the migration panel and are never sent by this feature. [[c1]]

## 5. Test strategy

**Test framework:** `node:test with node:assert/strict, run through tsx`

**Test levels**

- **unit** — Prove the verified read, the read-only store and the row checks against a fixture generation built in a temp folder.
  - Subjects: `Verified read: a copy whose bytes, size, link count, owner or identity do not match is damaged and looks absent`, `Verified read: the owner check is skipped when the platform has no process.getuid`, `Verified read: same-size corruption is refused`, `Verified read: a copy changed or deleted after verification is marked damaged on the next stat, list, damaged check or read, and a chat held in memory stops opening`, `Verified read: a damaged head leaves the chat without messages and unopenable, whatever the rows hold`, `Verified read: a damaged previous rows copy next to a good current one leaves the chat out of the feed and unopenable`, `Read-only store: append, setStatus and the ten fs mutators throw and nothing on disk changes`, `Read-only store: a retained chat is never active, even when its head says working`, `Read-only store: a chat a generation store holds is neither listed, counted nor opened from here`, `Read-only store: a chat held by two roots opens from the first-listed root`, `Read-only store: the newest four opened chats are kept over all roots together`, `Row checks: a row the panel cannot show becomes a marker, including selection-outcome choices that are not strings`, `Salvage: a missing, short or previous-only rows file opens with every row that parses and creates nothing`
  - Fixtures: `vscode-plugin/src/chat/__tests__/qa-retained-fixture.ts with the options corrupt, corruptSameSize, dropReceiptHash, extraRowsFile, tornRows, dropRows, keepRows, sameAs and working`
- **integration** — Prove the chat panel treats a retained chat as permanently read-only and leaves other chats alone.
  - Subjects: `Panel: a retained chat opens with the retained notice, holds no lock and refuses a send, with or without chatLocks`, `Panel: no viewer timer runs for a retained chat`, `Panel: a chat held by another window keeps its existing read-only behaviour`
  - Fixtures: `The existing chat panel host test doubles in chat-panel-retained.test.ts and chat-lock-panel.test.ts`
- **smoke** — Show the earlier chats on the real generation and in the real window.
  - Subjects: `Real generation: all 17 retained chats open, 249,516 rows, no placeholders, append refused and no generation file changed`, `Window: the dropdown lists the earlier chats`, `Window: each opens read-only with the notice`, `Window: sending is refused`
  - Fixtures: `The user's own migrated generation, recorded in S001/SMOKE.md`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: the retained chats list in the history feed`, `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat a generation store holds is neither listed nor counted`, `Real generation smoke: 17 chats open (S001/SMOKE.md)` |
| `ac2` | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained chat opens read-only with the notice and no lock`, `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a send to a retained chat is refused`, `Window checks confirmed by the user (S001/SMOKE.md)` |
| `ac3` | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged head leaves the chat without messages and unopenable, whatever the rows hold`, `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy changed or removed after verification is damaged`, `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: same-size corruption is refused`, `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged previous copy leaves the chat out` |
| `ac4` | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: append and setStatus are refused`, `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: nothing on disk changes`, `Real generation smoke: 322 generation files identical before and after (S001/SMOKE.md)` |

## 6. Migration

**State before:** The history dropdown lists only chats the generation's own stores hold, so the 17 chats the chat-storage upgrade retained do not appear (vscode-plugin/src/chat/qa-retained-history.ts, vscode-plugin/src/extension.ts). Revision 3 already built the read-only retained store; the build then found that a copy changed after verification, a damaged head, and an opened-chat bound counted per root each still let a chat show or open.

**State after:** The retained store marks a verified copy damaged when it changes or disappears, treats a damaged head, current rows copy or previous rows copy as a damaged chat that neither lists with messages, opens nor is salvaged, and keeps the newest four opened chats over all roots together. The file store beneath still keeps its own cache of opened chats, which is a stated limitation and would be a separate Story.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the identity re-check to the retained fs so stat, list, damaged check and read compare each verified copy with its recorded identity and mark a changed or missing copy damaged. — ↩ rollbackable
2. Extend the chat-level damaged check to cover the head as well as the current and previous rows copies, and use it for both hasMessages and get before salvage. — ↩ rollbackable
3. Replace the per-root opened-chat maps with one shared map and one salvaged map over all roots, bounded to four, dropping the salvaged entry when a chat is evicted. — ↩ rollbackable
4. Add tests for each change, confirm each fails on the previous code, rebuild the extension package and install it. — ↩ rollbackable

**Backward compat:** No public API, stored data or message shape changes: all changes sit inside the retained history module and stay behind the same exports. Generation stores, legacy mode and the migration panel behave as before. Nothing on disk is written.

## 7. Alternatives considered

### 7.1 a1: Ledger-backed read-only retained store with a permanent read-only chat mode — **CHOSEN**

Serve the retained sessions from the generation's verified custody copies through read-only file stores, and mark them permanently read-only in the panel.

After the staged receipt's ledger hash and the snapshot hash are checked, build one file store per retained sessions root, in snapshot order, over a read-only fs that maps head and rows names to ledger rows and reads them by verified range. Every copy is hashed before the history is handed out and re-checked for change on later use; the stores hold no Q&A authority and no active chats, refuse append and setStatus, and show rows through a lazy checking view. They join the chain at the lowest precedence, and the panel treats a retained chat as read-only with no lock or viewer timer.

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
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c4]]** `code` `vscode-plugin/src/chat/session-file-store.ts`

## 9. Open questions

- dm2: the field-modify entries name the behaviour that stays unchanged but do not cite an analyze bundle by id (partial, carried over from revision 3).
- ep3: invariants cite positional citation ids c1-c3 rather than a named bundle each (partial).
- ts1: ac1-ac4 are mapped to tests but the Story record carries no acceptance criteria; they come from the approved ISSUE and PLAN (partial).
- alt2: alternatives are judged by rationale, not scored per criterion, because the Story record has no criteria and there are no shared contracts (partial).
- Limitation: the shared file store beneath keeps its own cache of opened chats, which this Story does not bound or change; bounding it would be a separate Story.
