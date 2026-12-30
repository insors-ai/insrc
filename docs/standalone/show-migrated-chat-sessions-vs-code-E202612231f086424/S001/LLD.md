<!-- insrc:artifact LLD-1f08642487739f72-s1 -->

# LLD: STORY-1f08642487739f72-s1 — Show migrated chat sessions in the VS Code history dropdown after the Q&A cutover

## Summary

**Epic:** `show-migrated-chat-sessions-vs-code`
**HLD base run:** `wf-1798645546762-rgra97`
**HLD effective hash:** `6b238af337a1...`

The 17 chats the chat-storage upgrade retained show in the history dropdown and open as read-only transcripts. They are read from the generation's own verified copies, checked before the list is shown and again if they change, and nothing is written, copied or sent. A long chat shows in under 2 seconds because only the rows on screen are read. The Story makes one change to code every chat uses: its transcript index no longer fails on a badly formed line.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)
10. [Open questions](#10-open-questions)

## 1. Epic impact analysis

**Does not apply**: Standalone Story with no other Story in its Epic.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `createIndex`

```typescript
createIndex(): IndexBuilder
```

**Returns:** `IndexBuilder` — The transcript index that every chat uses, built as rows are streamed past.

**Postconditions:**
- add never throws for a line that is not a row object: it indexes nothing and ends the current response, as a marker row does.
- Attachments are indexed only from a list, and only entries with a string id; looking one up by id passes over any other entry.
- For well-formed rows the index is the same as before.
- This is the one change this Story makes to chat code that generation and legacy chats also use.

### 3.2 `readQaVerifiedLedger`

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

### 3.3 `readQaRetainedRoots`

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

### 3.4 `createQaRetainedFs`

```typescript
createQaRetainedFs(rootDir: string, rows: readonly LedgerRow[], chatHome: string, logger?: FileStoreLogger): QaRetainedFs
```

**Parameters:**
- `rootDir: string` — The virtual sessions folder of one root.
- `rows: readonly LedgerRow[]` — The root's ledger rows.
- `chatHome: string` — Where the custody copies live.
- `logger: FileStoreLogger` _(optional)_ — Receives one warning per damaged copy naming its chat.

**Returns:** `QaRetainedFs` — A read-only SessionFilesFs plus damaged(path), holds(path) and verifyAll().

**Errors:**
- `WriteRefusedError` when Any of the ten mutators is called.
- `Error` when readText is asked for a copy over 16 MB.

**Preconditions:**
- The rows come from a verified ledger.

**Postconditions:**
- A copy is hashed whole as a stream against its row's sha256 and size, with nlink 1, the owner's uid (where the platform has one) and a recorded file identity; a copy that changes while being hashed fails.
- Reads are by range and re-check the identity before and after; a copy that changed becomes unreadable.
- A verified copy whose file identity later differs, or that was deleted, is marked damaged on the next stat, list, damaged check or read, with one warning naming its chat.
- A copy that failed verification looks absent to stat and list, and damaged(path) reports it.
- verifyAll hashes only what is not yet hashed.

### 3.5 `retainedRow`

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

### 3.6 `retainedSession`

```typescript
retainedSession(s: ChatSession | undefined, repoKey: string): ChatSession | undefined
```

**Parameters:**
- `s: ChatSession | undefined` — A chat from the file store or from salvage.
- `repoKey: string` — Scope for qa rows.

**Returns:** `ChatSession | undefined` — The chat whose transcript is a view that checks each row as it is read, by index and by slice.

**Postconditions:**
- The transcript is never copied up front.
- When the transcript is read by segment, the checked view is bound to the file's own log (bindLog): the index built as the file was read is reused, every row and slice it hands out is checked, and going on or off screen reaches the held segments.
- A retained log has no save hook, so leaving the screen never tries to save the chat.

### 3.7 `backupMatchesHead`

```typescript
backupMatchesHead(fs: ByteReader, path: string, head: string | undefined): boolean
```

**Parameters:**
- `fs: ByteReader` — The retained root's read-only fs.
- `path: string` — The previous rows copy.
- `head: string | undefined` — The head text.

**Returns:** `boolean` — True when the previous rows copy belongs to this head, so its rows are the ones that head committed.

**Postconditions:**
- Unchanged; the retained history uses it to choose which rows copy to read.

### 3.8 `loadQaRetainedHistory`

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
- A chat read from its previous rows copy (the copy belongs to the head, or there is no current copy) is read by segment here and not through the file store, which would hold every row.
- A head that records another chat id opens nothing.
- A chat a generation store holds never lists, counts or opens from here, even when that one cannot be read.
- qa.presence is always absent, activeChats is always empty, and append and setStatus always throw WriteRefusedError.
- The newest four opened chats are kept for the next open, one bound over all roots together; the file store beneath keeps its own cache of opened chats, which this Story does not bound.

### 3.9 `isQaRetainedChat`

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

### 3.10 `createFileChatSessionStore`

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
- The file store itself is not changed by this Story.

### 3.11 `ChatPanelHostDeps`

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

### 3.12 `takeShown`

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
- A chat shown as retained stays read-only through a webview reload after its copy is damaged.

### 3.13 `readQaVerifiedGeneration`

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

## 4. Data model changes

### 4.1 `Transcript index` — invariant-change

Shared by every chat. A line that is not a row object, and attachments that are not a list of objects with a string id, now contribute nothing instead of throwing. Well-formed rows are indexed as before.

**Call sites:**
- `vscode-plugin/src/chat/session-index.ts`
- `vscode-plugin/src/chat/segmented-log.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.2 `Retained history root` — new

A virtual read-only sessions folder for one snapshot root id, built from the ledger rows whose source starts with that root id. Roots are those of kind chat-sessions, workspace or profile whose repoKeys include the active repo key, kept in snapshot order. A name <stem>.head.json, <stem>.rows.ndjson or <stem>.rows.previous.ndjson resolves to the row whose source is <rootId>/<encodeURIComponent(name)>; its bytes come from the custody copy <chatHome>/migration/retained/<key> after verification.

**Call sites:**
- `vscode-plugin/src/chat/qa-retained-history.ts`
- `vscode-plugin/src/chat/qa-custody-ledger.ts`
- `vscode-plugin/src/chat/qa-generation-stage.ts`

### 4.3 `ChatSessionStore chain` — field-modify

In generation mode the chain gains the retained read-only store at the lowest precedence, below the local, fallback and legacy stores; the merged store lets the higher store win a shared id. The retained store is not in the retention or eviction lists because nothing in it is written or removed. Legacy mode and a generation without retained roots are unchanged.

**Call sites:**
- `vscode-plugin/src/extension.ts`
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/session-file-store.ts`

### 4.4 `Chat panel read-only state` — field-modify

A shown chat has at most one read-only reason: open in another window, unlockable, or retained; retained is checked first and is permanent. A retained chat never holds a lock, never starts the viewer timer and is never promoted to writable.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`

## 5. Error paths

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
  - Detection: The file store will not accept the rows, or fromPrevious finds no current rows copy and a previous one.
  - Response: salvage reads the head and the current rows copy, else the previous one, through openSegmentedLog, so every row that parses survives; nothing is created or repaired. The chat opens read-only.
  - User impact: An old chat may show fewer messages; nothing on disk changes.
- **The previous rows copy belongs to the head (the last write of the current copy was not committed)** (recoverable)
  - Detection: backupMatchesHead compares the hash line the copy begins with against the head text.
  - Response: The previous copy's rows are read by segment through openSegmentedLog; its first line, which names the head, is not a row.
  - User impact: The chat shows the rows the head committed.
- **A head records an id other than the chat's own** (recoverable)
  - Detection: The file store refuses it, and salvage compares the head's id with the requested id.
  - Response: Nothing opens under either id; one warning names the chat.
  - User impact: One earlier chat cannot be opened; its retained item stays in the migration panel.
- **A rows file holds a line that is not a row object, or a row whose attachments are not a list of objects with a string id** (recoverable)
  - Detection: Index.add checks the row's type and the attachments list before reading them; retainedRow checks the row again as it is shown.
  - Response: The index takes nothing from it; a retained chat opens with a marker row in its place.
  - User impact: A retained chat opens with a marked gap instead of failing to open.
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
| A very long retained chat is shown, paged back and a row expanded | Only the rows asked for are read: the index built at load is reused and the segments read stay held while the chat is on screen. The largest real chat (74,469 rows) shows in under 2 seconds. |
| More than four retained chats are opened across the roots | The oldest opened ones beyond four, counted over all roots together, are dropped from the kept set and read again when next opened; the file store beneath keeps its own cache, which this Story does not bound. |

**Invariants to preserve**

- Custody copies, ledger rows and the migration snapshot are never written, repaired, evicted or deleted by the plugin. [[c1]]
- The ledger is read only through readQaVerifiedLedger, which the migration stage also uses, and its hash is checked against the staged receipt. [[c2]]
- History for the generation's own stores and legacy-mode behaviour is unchanged for well-formed rows; the one difference is that the shared index no longer fails on a badly formed line. The history list remains store.list() filtered by hasMessages. [[c3]]
- A chat that another window holds, or that cannot be locked, keeps its existing read-only behaviour, notices and viewer timer. [[c3]]
- Queued, held and uncertain messages act only through the migration panel and are never sent by this feature. [[c1]]

## 6. Test strategy

**Test framework:** `node:test with node:assert/strict, run through tsx`

**Test levels**

- **unit** — Prove the verified read, the read-only store, the row checks, long-chat reading and the shared index's handling of badly formed lines against fixtures built in a temp folder.
  - Subjects: `Verified read: a copy whose bytes, size, link count, owner or identity do not match is damaged and looks absent`, `Verified read: the owner check is skipped when the platform has no process.getuid`, `Verified read: same-size corruption is refused`, `Verified read: a copy changed or deleted after verification is marked damaged on the next stat, list, damaged check or read, and a chat held in memory stops opening`, `Verified read: a damaged head leaves the chat without messages and unopenable, whatever the rows hold`, `Verified read: a damaged previous rows copy next to a good current one leaves the chat out of the feed and unopenable`, `Read-only store: append, setStatus and the ten fs mutators throw and nothing on disk changes`, `Read-only store: a retained chat is never active, even when its head says working`, `Read-only store: a chat a generation store holds is neither listed, counted nor opened from here`, `Read-only store: a chat held by two roots opens from the first-listed root`, `Read-only store: the newest four opened chats are kept over all roots together`, `Read-only store: a head that records another chat id opens nothing`, `Row checks: a row the panel cannot show becomes a marker, including selection-outcome choices that are not strings`, `Salvage: a missing, short or previous-only rows file opens with every row that parses and creates nothing`, `Long chats: showing, paging and expanding a long retained chat, read as it is or by salvage, reads only the rows asked for`, `Long chats: a long retained chat read from its previous rows copy is read by segment`, `Long chats: a long retained chat with badly formed rows opens and shows each as a marker`, `Shared index: a badly formed line indexes as nothing and the rows around it index as before`
  - Fixtures: `vscode-plugin/src/chat/__tests__/qa-retained-fixture.ts with the options corrupt, corruptSameSize, dropReceiptHash, extraRowsFile in the store's own previous-copy format, tornRows, dropRows, keepRows, sameAs, working, headId and rawLines`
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

## 7. Migration

**State before:** Revision 4 built the retained store with a row-checking view over the file store's transcript (vscode-plugin/src/chat/qa-retained-history.ts). The build then found that the panel built a second index by reading every row of a long chat, that a badly formed line stopped a long chat opening (vscode-plugin/src/chat/session-index.ts), that salvage accepted a head recording another id, and that a chat read from its previous rows copy was held whole.

**State after:** The checked view is bound to the file's own segmented log, a head recording another id opens nothing, previous rows copies are read by segment by the retained history, and the shared index takes nothing from a badly formed line or attachment entry. A long retained chat shows by reading only the rows on screen. The file store beneath still keeps its own cache of opened chats, which is a stated limitation and would be a separate Story.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Bind the checked view to the file's segmented log with no save hook, and refuse a head that records another chat id. — ↩ rollbackable
2. Make the shared index, and the attachment lookup beside it, pass over badly formed lines and entries. — ↩ rollbackable
3. Read a previous rows copy by segment in the retained history, without asking the file store for that chat. — ↩ rollbackable
4. Add tests for each change, confirm the new behaviour tests fail on the previous code, rebuild the extension package and install it. — ↩ rollbackable

**Backward compat:** No public API, stored data or message shape changes. One change is in code every chat uses: the shared transcript index and its attachment lookup no longer throw on a badly formed line or entry, and give the same answers as before for well-formed rows. Showing such a line in a chat that is not retained is not changed or checked by this Story. Legacy mode and the migration panel behave as before. Nothing on disk is written.

## 8. Alternatives considered

### 8.1 a1: Ledger-backed read-only retained store with a permanent read-only chat mode — **CHOSEN**

Serve the retained sessions from the generation's verified custody copies through read-only file stores, and mark them permanently read-only in the panel.

After the staged receipt's ledger hash and the snapshot hash are checked, build one file store per retained sessions root, in snapshot order, over a read-only fs that maps head and rows names to ledger rows and reads them by verified range. Every copy is hashed before the history is handed out and re-checked for change on later use; the stores hold no Q&A authority and no active chats, refuse append and setStatus, and show rows through a lazy checking view bound to the file's segmented log. A badly formed line indexes as nothing in the shared transcript index. They join the chain at the lowest precedence, and the panel treats a retained chat as read-only with no lock or viewer timer.

### 8.2 a2: Materialize legacy sessions into the generation

Copy each retained session into the generation's session roots through a new forward-recovery step.

A new maintenance mode, run as forward recovery, reads the retained items from the migration folder, verifies their hashes and writes head and rows files into the generation's session roots, recording the operation in the migration journal. The plugin then needs no change because its stores see ordinary writable chats.

**Rejected because:** Would make the chats ordinary, but writes into a published generation through a new qualified operation, which the runbook allows only as forward recovery. The user was told it would let these chats be continued and chose to leave them read-only.

### 8.3 a3: Migration panel lists retained sessions as chats

Add a retained-chats section to the migration panel that opens a read-only transcript.

Extend the retained-items list in the migration panel so a head plus rows pair is grouped into a chat entry that opens a read-only transcript view through the existing retained-item read path, leaving the history dropdown unchanged.

**Rejected because:** Leaves the history dropdown empty, which is the main ask.

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/chat/qa-retained-history.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-custody-ledger.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c4]]** `code` `vscode-plugin/src/chat/session-file-store.ts`
- **[[c5]]** `code` `vscode-plugin/src/chat/session-index.ts`

## 10. Open questions

- dm1: extension.ts, session-store.ts, qa-custody-ledger.ts and qa-generation-stage.ts are listed as call sites from revision 4 and are not in this run's analyze bundles (partial).
- dm2: the field-modify and invariant-change entries name what stays unchanged but do not cite an analyze bundle by id (partial).
- ep3: invariants cite positional citation ids c1-c3 rather than a named bundle each (partial).
- ts1: ac1-ac4 are mapped to tests but the Story record carries no acceptance criteria; they come from the approved ISSUE and PLAN (partial).
- alt2: alternatives are judged by rationale, not scored per criterion, because the Story record has no criteria and there are no shared contracts (partial).
- Limitation: the shared file store beneath keeps its own cache of opened chats, which this Story does not bound or change; bounding it would be a separate Story.
- Limitation: how a chat that is not retained shows a badly formed line is not changed or checked by this Story.

## Resolved questions

- `q00e99273` — dm1: extension.ts, session-store.ts, qa-custody-ledger.ts and qa-generation-stage.ts are listed as call sites from revision 4 and are not in this run's analyze bundles (partial).
  - **ignored**: left to implementer judgment — User set aside: the code is built and this note does not change what gets built. _(2026-12-30T17:08:45.702Z)_
- `q5e4a0e63` — dm2: the field-modify and invariant-change entries name what stays unchanged but do not cite an analyze bundle by id (partial).
  - **ignored**: left to implementer judgment — User set aside: the code is built and this note does not change what gets built. _(2026-12-30T17:09:53.603Z)_
- `qe9b84e87` — ep3: invariants cite positional citation ids c1-c3 rather than a named bundle each (partial).
  - **ignored**: left to implementer judgment — User set aside: the code is built and this note does not change what gets built. _(2026-12-30T17:10:58.047Z)_
- `q2e0317a5` — ts1: ac1-ac4 are mapped to tests but the Story record carries no acceptance criteria; they come from the approved ISSUE and PLAN (partial).
  - **ignored**: left to implementer judgment — User set aside: the code is built and this note does not change what gets built. _(2026-12-30T17:11:47.583Z)_
- `q0062afcc` — alt2: alternatives are judged by rationale, not scored per criterion, because the Story record has no criteria and there are no shared contracts (partial).
  - **ignored**: left to implementer judgment — User set aside: the code is built and this note does not change what gets built. _(2026-12-30T17:12:23.212Z)_
- `qc472497b` — Limitation: the shared file store beneath keeps its own cache of opened chats, which this Story does not bound or change; bounding it would be a separate Story.
  - **ignored**: left to implementer judgment — User set aside: recorded as a known limitation; could become separate work later. _(2026-12-30T17:12:49.384Z)_
- `q087b22f2` — Limitation: how a chat that is not retained shows a badly formed line is not changed or checked by this Story.
  - **ignored**: left to implementer judgment — User set aside: recorded as a known limitation; could become separate work later. _(2026-12-30T17:13:05.190Z)_

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/qa-retained-history.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-custody-ledger.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c4]]** `code` `vscode-plugin/src/chat/session-file-store.ts`
- **[[c5]]** `code` `vscode-plugin/src/chat/session-index.ts`
