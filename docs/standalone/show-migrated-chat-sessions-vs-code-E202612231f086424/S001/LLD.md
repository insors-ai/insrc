<!-- insrc:artifact LLD-1f08642487739f72-s1 -->

# LLD: STORY-1f08642487739f72-s1 — REVISION 2 of LLD-1f08642487739f72-s1 (ISSUE-1f08642487739f72): show migrated chat sessions in the VS Code history dropdown after the Q&A cutover. Keep alternative a1 (read-only retained store, permanently read-only chat) and apply these corrections from code review. (1) SOURCE: read retained sessions from the generation's own verified custody copies at <chatHome>/migration/retained/<key> (flat, by key), not the archive folders. Trust chain: staged receipt ledgerHash over SELECT * FROM qa_import_items ORDER BY key (as qa-generation-stage.ts:176-200 listQaStagedRecovery/readQaStagedRecoveryContent already do), then per-item sha256/bytes via QaNativeFiles.verifiedRange. Ledger row: key, source = <rootId>/<encodeURIComponent(relative path)>, sha256, bytes, disposition. Because the copies are flat, the injected read-only SessionFilesFs is ledger-backed: it maps <stem>.head.json / <stem>.rows.ndjson / <stem>.rows.previous.ndjson under a root id to keys, reads only verified bytes, and rejects every mutator; writeGuard and repairOnRead are false as a second layer. Roots included: kinds chat-sessions, workspace, profile whose repoKeys include the active repo key. 17 sessions on this machine (15 chat-sessions root a99824cd, 2 workspace root 452c6636), all 295 ledger items are disposition read-only with no active_path (the migration promoted none). (2) OWNERSHIP: no merged-store accessor is needed; the file store already exposes hasHead(id) (session-file-store.ts:1199), so extension.ts builds isRetainedChat(id) = retained store hasHead(id) and no generation store has it. (3) PANEL: takeShown (chat-panel.ts ~1462) sets readOnly only when the chat lock cannot be taken; a retained chat has a free lock so it would become WRITABLE, and with deps.chatLocks undefined takeShown returns true at once. The design must check deps.isRetainedChat FIRST in takeShown (before the chatLocks early return), set readOnly to a new RETAINED_NOTICE, and watchShown must NOT start the viewer timer for a retained chat (viewTick calls showSession every 2s when the lock is not held elsewhere, which would re-render a static snapshot repeatedly). Only READ_ONLY_MESSAGES are answered. (4) NEW RISK: the migration promoted none of the 17 (it only activates sessions whose rows are user/assistant/marker text or supported qa refs), so some rows may be widget or qa types the panel cannot render; add an error case for unsupported rows (degrade to a visible placeholder, never throw) and have the smoke test open all 17. Keep earlier corrections: WriteRefusedError (session-store.ts:888, thrown session-file-store.ts:750) is the refusal type and nothing outside the file store handles it; point-in-time snapshot (2026-12-23 10:43); readQaVerifiedGeneration returns { scope, identity, paths, generationId }; acceptance criteria ac1-ac4 are derived from the issue and flagged for user confirmation (ac1 list and open all retained chats; ac2 no source or custody rewrite; ac3 no new migration; ac4 no queued send or native continuation). Open questions to leave: how to page/limit the ledger read (256 per page in listQaStagedRecovery), and ac1-ac4 confirmation.

## Summary

**Epic:** `show-migrated-chat-sessions-vs-code`
**HLD base run:** `wf-1798013928059-4dfjdk`
**HLD effective hash:** `9e6b447a5ddb...`

After the chat-storage upgrade the history dropdown lists only chats stored in the new generation, which starts empty, so earlier chats seem lost. This Story shows the 17 chats the upgrade retained in the history dropdown, read from the generation's own verified copies of them. They open as read-only transcripts: you can read them but not send in them. Nothing is copied, rewritten or deleted, no new migration runs, and queued messages stay in the migration panel.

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

### 2.1 `createFileChatSessionStore`

```typescript
createFileChatSessionStore(deps: FileStoreDeps): ChatSessionStore & { hasHead(id: string): boolean; log(id: string): TranscriptLog | undefined }
```

**Parameters:**
- `deps: FileStoreDeps` — For a retained root: fs is a read-only SessionFilesFs backed by the verified ledger, writeGuard returns false and repairOnRead returns false.

**Returns:** `ChatSessionStore & { hasHead(id: string): boolean; log(id: string): TranscriptLog | undefined }` — A store that lists and reads retained head and rows files and can never change them; hasHead tells whether it holds a session.

**Errors:**
- `WriteRefusedError` when save, append or setStatus is called on a retained session; append and setStatus roll back the in-memory change and rethrow.

**Preconditions:**
- The fs comes from a ledger whose hash matched the staged receipt.

**Postconditions:**
- No custody copy, ledger row or session file is created, modified, truncated or removed.
- No session is evicted.

### 2.2 `ChatPanelHostDeps`

```typescript
interface ChatPanelHostDeps { readonly isRetainedChat?: ((sessionId: string) => boolean) | undefined }
```

**Parameters:**
- `isRetainedChat: (sessionId: string) => boolean` _(optional)_ — True when the retained store holds the session and no generation store does. Absent means no chat is retained, so existing behaviour is unchanged.

**Returns:** `boolean` — Whether the shown chat is permanently read-only.

**Preconditions:**
- extension.ts supplies it from the retained store's hasHead and the generation stores' hasHead.

**Postconditions:**
- takeShown checks it before the chatLocks early return and sets a retained-chat notice as the read-only reason.
- watchShown never starts the viewer timer for a retained chat.
- Only the messages in READ_ONLY_MESSAGES are answered.

### 2.3 `takeShown`

```typescript
takeShown(id: string): boolean
```

**Parameters:**
- `id: string` — The session about to be shown.

**Returns:** `boolean` — True when the chat may be changed in this window; false for a retained chat.

**Preconditions:**
- Called by postRestored before anything is written for the chat.

**Postconditions:**
- For a retained chat it returns false without taking a chat lock, whether or not chatLocks is supplied.
- For any other chat its behaviour is unchanged.

### 2.4 `listQaStagedRecovery`

```typescript
listQaStagedRecovery(stage: QaStagedGeneration, offset?: number): Promise<unknown[]>
```

**Parameters:**
- `stage: QaStagedGeneration` — The staged generation whose ledger hash is rechecked before rows are read.
- `offset: number` _(optional)_ — Page offset; rows come 256 at a time.

**Returns:** `Promise<unknown[]>` — Ledger rows of disposition read-only: key, source, sha256, bytes, disposition.

**Errors:**
- `Error` when Staged custody ledger changed, or the page offset is invalid.

**Preconditions:**
- The stage is the one the staged receipt names.

**Postconditions:**
- Consumed as the trust anchor; this Story does not change it.

### 2.5 `readQaStagedRecoveryContent`

```typescript
readQaStagedRecoveryContent(stage: QaStagedGeneration, key: string, offset?: number, length?: number): Promise<Buffer>
```

**Parameters:**
- `stage: QaStagedGeneration` — The staged generation whose ledger hash is rechecked.
- `key: string` — A ledger key, 64 hex characters.
- `offset: number` _(optional)_ — Byte offset into the item.
- `length: number` _(optional)_ — Bytes to read, at most 256 KiB.

**Returns:** `Promise<Buffer>` — A range of the custody copy verified against the row's sha256 and size.

**Errors:**
- `Error` when Invalid recovery read, unknown retained item, or the ledger changed.

**Preconditions:**
- The key comes from a ledger row.

**Postconditions:**
- Consumed as the verified read path; the new fs reads whole items through the same check.

### 2.6 `readQaVerifiedGeneration`

```typescript
readQaVerifiedGeneration(token: QaVerifiedGeneration): { scope: QaGenerationScope; identity: ReturnType<typeof readQaGenerationScope>; paths: ReturnType<typeof qaGenerationPaths>; generationId: string }
```

**Parameters:**
- `token: QaVerifiedGeneration` — The verified generation selected by the host.

**Returns:** `{ scope, identity, paths, generationId }` — Pinned generation identity and paths, from which the staged generation and its chat home are located.

**Errors:**
- `QaGenerationRefused` when The generation cannot be verified; no retained store is added.

**Preconditions:**
- The host selected a verified generation.

**Postconditions:**
- Unchanged; used only to locate the generation.

## 3. Data model changes

### 3.1 `Retained history root` — new

A virtual read-only sessions folder for one snapshot root id, built from the ledger rows whose source starts with that root id. Which roots: those of kind chat-sessions, workspace or profile whose repoKeys include the active repo key. A name <stem>.head.json, <stem>.rows.ndjson or <stem>.rows.previous.ndjson resolves to the row whose source is <rootId>/<encodeURIComponent(name)>, and its bytes come from the custody copy through the row's sha256 and size check. Relationship: one generation to many retained roots; a root holds many sessions, each a head plus up to two rows files; each file is exactly one ledger row (the migration owns the ledger, the plugin only reads). The ledger is read only after its hash matches the staged receipt. On this machine: 17 sessions, 15 in root a99824cd (chat-sessions) and 2 in root 452c6636 (workspace), with no overlap, from 295 ledger items. The data is a snapshot taken at migration time (2026-12-23 10:43), so later changes to the live folders do not appear. Compatibility: a root whose rows are missing is skipped and the others still load; the ledger is read in pages of 256.

**Call sites:**
- `vscode-plugin/src/chat/qa-generation-stage.ts:71`
- `vscode-plugin/src/chat/qa-generation-stage.ts:176-200`
- `vscode-plugin/src/chat/qa-legacy-snapshot.ts:94-101`

### 3.2 `ChatSessionStore chain` — field-modify

In generation mode the chain gains the retained read-only stores at the lowest precedence, below the generation stores; legacy mode is unchanged. The existing merged store already lets the higher-precedence store win on a shared id and needs no new accessor, because isRetainedChat is built from each store's hasHead. The 5 sessions with queue custody keep their migration-panel handling and their transcripts also appear in history.

**Call sites:**
- `vscode-plugin/src/extension.ts:862`
- `vscode-plugin/src/chat/session-store.ts:797-870`
- `vscode-plugin/src/chat/session-file-store.ts:1199`
- `vscode-plugin/src/chat/chat-panel.ts:1005`

### 3.3 `Chat panel read-only state` — field-modify

The panel's readOnly state, today set only when a chat lock cannot be taken, can also be set permanently for a retained chat. Relationship: a shown chat has at most one read-only reason (open in another window, unlockable, or retained), and retained takes precedence because it is checked first. A retained chat never starts the viewer timer and is never promoted to writable. Retained rows the panel cannot render show a placeholder row.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:414-421`
- `vscode-plugin/src/chat/chat-panel.ts:1462-1475`
- `vscode-plugin/src/chat/chat-panel.ts:1479-1520`

## 4. Error paths

**Error cases**

- **The staged custody ledger no longer matches the staged receipt, or the staged generation cannot be read** (recoverable)
  - Detection: The ledger hash recomputed over qa_import_items is compared with ledgerHash in the staged receipt, as listQaStagedRecovery already does, and the read throws Staged custody ledger changed.
  - Response: Add no retained store, log one warning, and leave history as it is today.
  - User impact: Earlier chats stay hidden; the migration panel still shows its retained items and reports the same ledger error.
- **A custody copy is missing or does not match its recorded sha256 or size** (recoverable)
  - Detection: The verified read of that item fails its hash or size check, as QaNativeFiles.verifiedRange does.
  - Response: Leave that session out of history, log its id once, and keep the rest.
  - User impact: One earlier chat is missing from history; its retained item stays available in the migration panel for copy and export.
- **A session's head is present but a rows file is missing, or only one of the rows files exists** (recoverable)
  - Detection: The ledger-backed fs finds no row for the expected <stem>.rows.ndjson name while the head is listed.
  - Response: Open the session with the rows that exist, as the file store already does for a head without rows; never create the missing file.
  - User impact: An old chat may show fewer messages; nothing on disk is changed.
- **A retained row has a kind the chat panel cannot render** (recoverable)
  - Detection: The row's role is not user, assistant, marker or a valid qa reference, or the renderer rejects its shape.
  - Response: Show a visible placeholder row stating that the entry cannot be shown, and keep the rest of the transcript; never throw from the render path.
  - User impact: The chat opens with a marked gap instead of failing to open.
- **A rows file is torn or corrupt** (recoverable)
  - Detection: The file store's row parse fails or finds an incomplete last line.
  - Response: No repair is attempted because the fs is read-only and repairOnRead refuses; the session opens with the rows that parse, or is omitted if its head is unreadable.
  - User impact: A damaged old chat may show fewer messages; nothing on disk is changed.
- **A write reaches a retained session despite the panel being read-only** (recoverable)
  - Detection: The retained store's writeGuard returns false or its fs rejects the mutator, and the file store throws WriteRefusedError.
  - Response: The error propagates; append and setStatus roll back the in-memory change; the panel keeps its retained-chat notice.
  - User impact: No data changes; the user sees the notice rather than a save loop.
- **A retained session id also exists in a generation store** (recoverable)
  - Detection: isRetainedChat compares the retained store's hasHead with the generation stores' hasHead, and the merged store resolves the id to the higher-precedence store.
  - Response: Serve the generation copy, treat the chat as an ordinary chat, and ignore the retained one.
  - User impact: None; the newer copy is shown and is writable under the normal rules.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A retained session has a nativeSessionId in its head | It is shown as a transcript only; because the chat is read-only, no native continuation is started. |
| A retained session has queued messages in the queue database (5 sessions here) | The transcript appears in history; queued messages remain held and act only through the migration panel. |
| The same session id appears in two retained roots | The root listed first wins, consistent with the merged store's first-wins rule. |
| The repo has no retained sessions (a fresh install) | No retained root exists and the chain is unchanged. |
| A retained chat is shown with chatLocks supplied, and with chatLocks absent | Both cases open it read-only with the retained notice and neither holds a lock. |
| A retained chat stays on screen for longer than the viewer timer interval | No timer runs for it, so it is not re-rendered and cannot be promoted. |
| More retained sessions than the file store's maxSessions | All are listed; nothing is evicted, because eviction is a write. |
| The ledger holds more than 256 read-only rows (295 here) | The ledger is read in successive pages of 256 until it is exhausted, so no row is missed. |

**Invariants to preserve**

- Custody copies, ledger rows and the migration snapshot are never written, repaired, evicted or deleted by the plugin. [[c2]]
- History for the generation's own stores, and legacy-mode behaviour, is unchanged. [[c1]]
- Queued, held and uncertain messages act only through the migration panel and are never sent by this feature. [[c6]]
- The history list remains store.list() filtered by hasMessages, so a retained session with no messages is not listed. [[c1]]
- A chat that another window holds, or that cannot be locked, keeps its existing read-only behaviour, notices and viewer timer. [[c5]]

## 5. Test strategy

**Test framework:** `node:test with node:assert/strict, in vscode-plugin/src/chat/__tests__/*.test.ts alongside merged-session-store.test.ts and session-file-store.test.ts`

**Test levels**

- **unit** — Prove the ledger-backed fs reads only verified bytes and can never mutate, and that root selection and verification are correct.
  - Subjects: `Ledger-backed fs: every mutator (mkdir, writeText, appendText, rename, remove, truncate, writeExclusive, syncFile, syncDirectory) throws and leaves the custody folder and ledger byte-identical`, `Name resolution: <stem>.head.json, <stem>.rows.ndjson and <stem>.rows.previous.ndjson map to the ledger row whose source is <rootId>/<encodeURIComponent(name)>; an unknown name is not found`, `Verified read: a custody copy whose bytes or size differ from its row is refused and that session is left out while the others load`, `Ledger gate: a ledger whose hash differs from the staged receipt adds no retained store`, `Paging: a ledger of more than 256 read-only rows (fixture of 300) is read completely`, `Root selection: only chat-sessions, workspace and profile roots whose repoKeys include the active repo key`, `A file store over this fs: save, append, setStatus and eviction throw WriteRefusedError; a torn rows file is not repaired`, `isRetainedChat: true only when the retained store has the head and no generation store does`
  - Fixtures: `temp generation with a custody folder, a qa_import_items table and a staged receipt, including a torn rows file, a wrong-hash item and a missing rows file`, `a 300-row ledger fixture`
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

**State before:** In generation mode the plugin builds its chat stores only over the generation's workspace, profile and global session folders, which are empty after the cutover. The 17 retained legacy sessions exist only as ledger-recorded custody copies inside the generation's migration folder (all 295 items disposition read-only, none activated) and are visible only as retained items in the migration panel. The chat panel's read-only mode is lock-based only, so a retained chat would open writable.

**State after:** In generation mode the plugin adds read-only retained stores, read from the ledger-verified custody copies, at the lowest precedence of the store chain. The panel treats a retained chat as permanently read-only: it checks the retained state first, never holds a lock for it and never starts the viewer timer. The history dropdown lists and opens all 17 earlier chats as transcripts. No data is written anywhere, the generation, ledger and queue are unchanged, and legacy-mode wiring is untouched.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Ship the plugin build with the retained stores added to the chain only when a verified generation is selected and its staged ledger hash matches the staged receipt. There is no data migration step. — ↩ rollbackable
2. Install the build and reload VS Code on the affected machine; confirm the dropdown lists the 17 earlier chats, that each opens, and that a send in one is refused. — ↩ rollbackable

**Backward compat:** No public API changes. ChatPanelHostDeps gains one optional field; absent, behaviour is unchanged. Legacy mode and the generation's own stores behave as before, and a generation without retained roots gets an unchanged chain. Installing an older plugin build hides the earlier chats again without any data change.

## 7. Alternatives considered

### 7.1 a1: Ledger-backed read-only retained store with a permanent read-only chat mode — **CHOSEN**

Serve the retained sessions from the generation's verified custody copies through a read-only file store, and mark them permanently read-only in the panel.

In generation mode, after the staged receipt's ledger hash is rechecked, build one file store per retained sessions root (kinds chat-sessions, workspace and profile whose repoKeys include the active repo key). Each store gets an injected read-only fs that maps a root's <stem>.head.json, <stem>.rows.ndjson and <stem>.rows.previous.ndjson names to ledger keys, reads each item only through its verified sha256 and size, and rejects every mutator; writeGuard and repairOnRead refuse as a second layer. The stores are chained at the lowest precedence in extension.ts so generation stores win on a shared id. extension.ts supplies isRetainedChat(id) as the retained store holding the head and no generation store holding it, using the file store's existing hasHead. The chat panel checks isRetainedChat first in takeShown, before the chatLocks early return, sets a retained-chat notice, answers only the existing read-only messages and never starts the viewer timer for it. Rows the panel cannot render show a placeholder instead of failing.

### 7.2 a2: Materialize legacy sessions into the generation

Add a verified forward-recovery step that copies each retained session into the generation's session roots.

A new maintenance mode, run as forward recovery, reads the retained source items from the generation's migration folder, verifies their hashes, and writes head and rows files into the generation's global, workspace and profile session roots, recording the operation in the migration journal. The plugin needs no change because its existing stores then see the sessions as ordinary writable chats.

**Rejected because:** Cost L: a new qualified offline operation that writes into a published generation, which the runbook allows only as forward recovery; partial on no source or custody rewrite, no new migration, and no queued send or native continuation. The migration also declined to promote these sessions because their rows are not qualified for rendering.

### 7.3 a3: Migration panel lists retained sessions as chats

Keep history unchanged and add a retained-chats section to the migration panel that opens a read-only transcript.

Extend the retained-items list in the migration panel so a head plus rows pair is grouped into a chat entry that opens a read-only transcript view, using the existing retained-item read path.

**Rejected because:** Leaves the history dropdown empty, so it violates the main ask.

## 8. References

- **[[c1]]** `code` `vscode-plugin/src/extension.ts:862`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:176-200`
- **[[c3]]** `code` `vscode-plugin/src/chat/session-file-store.ts:746-754`
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-panel.ts:1462-1475`
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-panel.ts:414-421`
- **[[c6]]** `code` `vscode-plugin/src/chat/qa-migration-ui.ts:27`
- **[[c7]]** `doc` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T19-ROLLOUT-RUNBOOK.md`
- **[[c8]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:96-139`

## 9. Open questions

- The ledger rows carry only a root id, not the root's kind or repoKeys. Those come from the snapshot file migration/source-snapshot.json, which the staged receipt binds by hash; the plan must confirm it is readable from the generation and that its hash is checked before the roots are chosen.
- The Story carries no acceptance criteria; ac1-ac4 and the judged constraints are derived from the approved issue's fix intent and need the user's confirmation.
- listQaStagedRecovery is written for the migration panel; whether the new fs reads the ledger through it, through a new read-only helper beside it, or through the same query is a plan decision, and its return type is approximated here.
- The placeholder row for an unrenderable retained row needs a wording and a place in the renderer; the plan must find where the panel and webview reject row shapes today.
- Invariant citations map to the synthesized citation list by position, because the s1 bundles carry no ids; confirm the mapping when the plan is written.

## Resolved questions

- `q4be6566c` — The ledger rows carry only a root id, not the root's kind or repoKeys. Those come from the snapshot file migration/source-snapshot.json, which the staged receipt binds by hash; the plan must confirm it is readable from the generation and that its hash is checked before the roots are chosen.
  - **resolved**: Verify snapshot before selection — User chose the recommended option: no ledger schema change. _(2026-12-23T08:41:02.098Z)_
- `qd77c547a` — The Story carries no acceptance criteria; ac1-ac4 and the judged constraints are derived from the approved issue's fix intent and need the user's confirmation.
  - **resolved**: Confirm derived criteria — User confirmed ac1-ac4 in chat on 2026-12-23. _(2026-12-23T08:41:54.383Z)_
- `q845f36b5` — listQaStagedRecovery is written for the migration panel; whether the new fs reads the ledger through it, through a new read-only helper beside it, or through the same query is a plan decision, and its return type is approximated here.
  - **resolved**: Share the underlying query — User chose the recommended option: one hash-checked ledger read shared by both consumers. _(2026-12-23T08:42:37.132Z)_
- `q1acaf2ed` — The placeholder row for an unrenderable retained row needs a wording and a place in the renderer; the plan must find where the panel and webview reject row shapes today.
  - **resolved**: Shared fallback contract — User chose the recommended option: panel produces the placeholder, webview renders it. _(2026-12-23T08:43:04.206Z)_
- `q8e7c397f` — Invariant citations map to the synthesized citation list by position, because the s1 bundles carry no ids; confirm the mapping when the plan is written.
  - **resolved**: Create an explicit crosswalk — User chose the recommended option: auditable table in the plan. _(2026-12-23T08:43:19.243Z)_

## Citations

- **[[c1]]** `code` `vscode-plugin/src/extension.ts:862`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:176-200`
- **[[c3]]** `code` `vscode-plugin/src/chat/session-file-store.ts:746-754`
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-panel.ts:1462-1475`
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-panel.ts:414-421`
- **[[c6]]** `code` `vscode-plugin/src/chat/qa-migration-ui.ts:27`
- **[[c7]]** `doc` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T19-ROLLOUT-RUNBOOK.md`
- **[[c8]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:96-139`
