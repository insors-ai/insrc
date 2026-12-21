<!-- insrc:artifact LLD-f90ce6f9ae6ea9c2-s1 -->

# LLD: STORY-f90ce6f9ae6ea9c2-s1 — Lock a chat to the window that has it open, with the turn lock nested inside

## Summary

**Epic:** `two-vs-code-windows-can-open`
**HLD base run:** `wf-1797840711914-q1thhw`
**HLD effective hash:** `5fe8255c6aee...`

A chat can be written by only one VS Code window at a time. The window takes a chat lock when it shows a chat nobody else holds, keeps it while the chat is shown or has work pending or running there, and only then takes the existing turn lock. Another window shows the same chat read-only: it follows the file, sends nothing and writes nothing, and becomes writable once the lock is free.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [UX](#8-ux)
9. [References](#9-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `createFileSessionLocks`

```typescript
createChatLocks(deps: Pick<FileSessionLocksDeps, 'lockDir' | 'hostPid' | 'hostStartedAt' | 'isAlive' | 'logger'> & { fs: sync lock file operations }): ChatLocks, a new sibling factory beside createFileSessionLocks
```

**Parameters:**
- `deps: lock directory, host identity, liveness check, synchronous file operations` — The same identity and liveness inputs the turn lock uses

**Returns:** `ChatLocks { hold(id, reason): boolean; drop(id, reason): void; heldElsewhere(id): boolean; dropAll(): void }` — hold is non-blocking: false when another live window holds the chat. A window keeps the lock while at least one reason ('shown', 'queued', 'running') remains.

**Errors:**
- `I/O error` when The lock directory cannot be written: hold returns false and logs, so the chat is read-only rather than unprotected

**Preconditions:**
- sessionId is a chat id

**Postconditions:**
- The lock file <lockDir>/<id>.chat.lock exists exactly while the window holds the chat
- A record whose host is gone or has another identity is replaced
- The turn lock file is never read or written by ChatLocks

### 2.2 `acquireSessionLease`

```typescript
acquireSessionLease(s: ChatSession, myGen: number, sink: TurnSink): Promise<SessionLease | undefined>
```

**Parameters:**
- `s: ChatSession` — The chat the turn runs on
- `myGen: number` — Turn generation
- `sink: TurnSink` — Where the refusal is reported

**Returns:** `SessionLease | undefined` — The turn lease, taken only inside a held chat lock

**Errors:**
- `reported error` when The chat is held by another window: the turn is not started and the user is told

**Preconditions:**
- chat lock taken with reason 'running' first

**Postconditions:**
- The 'running' reason is dropped when the turn lease is released

### 2.3 `showSession`

```typescript
showSession(candidate: ChatSession): void
```

**Parameters:**
- `candidate: ChatSession` — The chat to show

**Returns:** `void` — Shows the chat, writable or read-only

**Postconditions:**
- The previous chat's 'shown' reason is dropped
- The webview is told whether the chat is read-only
- A read-only chat is re-read on a short timer and becomes writable once the lock can be taken

### 2.4 `createFileChatSessionStore`

```typescript
createFileChatSessionStore(deps with writeGuard, evictGuard, repairOnRead): store
```

**Parameters:**
- `writeGuard: (sessionId) => boolean` _(optional)_ — Also refuses a chat another window holds
- `evictGuard: (sessionId) => boolean` _(optional)_ — Also keeps a held chat from cap eviction
- `repairOnRead: (sessionId) => boolean` _(optional)_ — Also stops a viewer truncating a line the holder is still writing

**Returns:** `store` — Unchanged interface

**Errors:**
- `WriteRefusedError` when A save of a chat another window holds

**Postconditions:**
- A window without the chat lock changes neither file of that chat

## 3. Data model changes

### 3.1 `chat lock record` — new

One JSON file per held chat, <id>.chat.lock beside the turn lock: sessionId, hostPid, hostStartedAt, token. Created exclusively; replaced only when its host is gone.

**Call sites:**
- `vscode-plugin/src/extension.ts:1126`

### 3.2 `webview session state` — field-add

A read-only flag with its reason. While set, the composer and every control that changes the chat are disabled and a line says the chat is open in another window. Scrolling, loading older rows, opening attachments, links and diffs, and starting a new chat still work.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:3995`

### 3.3 `host message handling` — invariant-change

Every webview message that changes a chat (submit, outbox actions, cancel, run config, modes, decisions, attachments, Q&A actions) is refused on the host for a read-only chat, whatever the webview shows.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:3995`

### 3.4 `queued, observed and background work` — invariant-change

A window holds the chat lock with reason 'queued' from sending or resending a message until it is finished, so only that window can run it; a reloaded window takes these again for its pending messages. The detached-turn observer acts only on a chat it can hold.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-worker.ts:450`
- `vscode-plugin/src/chat/chat-panel.ts:947`

## 4. Error paths

**Error cases**

- **The lock directory cannot be written.** (recoverable)
  - Detection: Creating the lock file throws an error other than 'already exists'.
  - Response: hold returns false, the failure is logged, and the chat opens read-only with that reason.
  - User impact: Messages cannot be sent until the directory is fixed.
- **A lock record is damaged or half written.** (recoverable)
  - Detection: The record does not parse.
  - Response: It is treated as held while it is newer than a few seconds, then replaced.
  - User impact: A short read-only spell at most.
- **The holder crashed or was reloaded.** (recoverable)
  - Detection: The record's host pid is gone or carries another process identity.
  - Response: The record is replaced and the chat opens writable.
  - User impact: None.
- **Host code tries to save a chat another window holds.** (recoverable)
  - Detection: writeGuard returns false in the store.
  - Response: The save is refused as a WriteRefusedError and logged; nothing is written.
  - User impact: The change is not stored; the chat shows as read-only.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two windows open a free chat at the same moment. | Exclusive file creation gives the lock to one; the other is read-only. |
| The holder switches to another chat while its turn is still running or a message is queued. | It keeps the lock until that work ends; viewers stay read-only. |
| The holder releases the chat while a viewer is showing it. | Within the refresh interval the viewer takes the lock, re-reads the chat and becomes writable. With several viewers one wins. |
| A viewer reads while the holder is halfway through writing a line. | The half line is not shown and the file is not truncated. |
| The session cap would evict a chat another window holds. | evictGuard keeps it. |
| A queued message of this window belongs to a chat another window holds, for example one resent after its window closed. | Resend is refused with the reason; it is not placed in the queue, so it cannot stall it. |
| A chat tab is hidden. | The chat still counts as open and stays locked; closing the tab releases it. |
| An older extension version runs in the other window. | It knows no chat lock and can still write; this is stated as a limit. |

**Invariants to preserve**

- The turn lock keeps its file, waiting order and stop-after-timeout behaviour. [[c1]]
- A queued message runs only in the window that sent it, in order. [[c3]]
- A torn rows file is repaired only where writing is allowed. [[c4]]

## 5. Test strategy

**Test framework:** `node:test via tsx, in vscode-plugin/src/chat/__tests__`

**Test levels**

- **unit** — The chat lock itself.
  - Subjects: `hold is exclusive between two lock instances and returns at once`, `the lock stays while any reason remains and its file goes when the last is dropped`, `a record of a dead or reused host pid is replaced; a live one never is`, `the store refuses to save, evict or repair a chat another instance holds`
- **integration** — Two panel hosts over one store and lock directory.
  - Subjects: `a second window shows a held chat read-only and every changing message is refused with both files unchanged`, `a viewer follows the holder's new rows and becomes writable after the holder releases`, `switching away keeps the lock while a turn runs or a message is queued, then releases it`, `the detached-turn observer and a queued run act only on a chat the window holds`
- **smoke** — Two real VS Code windows on one repository.
  - Subjects: `open the same chat in two windows: the second is read-only, then writable after the first switches away`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `a second window shows a held chat read-only and every changing message is refused with both files unchanged`, `hold is exclusive between two lock instances and returns at once` |
| `ac2` | `a viewer follows the holder's new rows and becomes writable after the holder releases`, `a record of a dead or reused host pid is replaced; a live one never is` |
| `ac3` | `switching away keeps the lock while a turn runs or a message is queued, then releases it`, `the detached-turn observer and a queued run act only on a chat the window holds` |

## 6. Migration

**State before:** A chat is locked only while a turn runs (createFileSessionLocks, taken by acquireSessionLease). Any window can show and write any chat.

**State after:** A window holds a chat lock while it shows the chat or has work on it; other windows view it read-only. The turn lock is taken inside it.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the chat lock files beside the turn lock files; no stored chat data changes. — ↩ rollbackable
2. Enforce the lock in the panel, the queue send path, the observer and the file store guards. — ↩ rollbackable

**Backward compat:** Chat files and turn lock files are unchanged. An older extension in another window ignores the chat lock. Removing the new version leaves only unused lock files.

## 7. Alternatives considered

### 7.1 a1: Separate chat lock file plus store write guard — **CHOSEN**

A new non-blocking chat lock (one file per chat) held in memory by the window, checked by the panel and enforced by the store's writeGuard.

A small ChatLocks module with synchronous tryHold, release and heldElsewhere over ~/.insrc/chat-locks/<id>.chat.lock, reusing lockFileName, the record identity and the liveness check. The turn lock is unchanged and is only taken while the chat lock is held. The store's writeGuard, evictGuard and repairOnRead consult it as a backstop.

### 7.2 a2: Extend the turn lock with a long-lived mode

Add a hold mode to SessionLocks so the same lock file covers the open chat and the turn.

SessionLocks gains a non-blocking long-lived lease; turns acquire a sub-lease from the window that holds it.

**Rejected because:** Changes delicate turn-lock behaviour (waiting, superseding, stopping the holder) for no added guarantee, at higher cost.

## 8. UX

- [UX mock](./ux-mock.html)

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/chat/session-lock.ts:413`
- **[[c2]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:370`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-queue-worker.ts:450`
- **[[c4]]** `code` `vscode-plugin/src/chat/session-file-store.ts:593`
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-panel.ts:4317`
- **[[c6]]** `code` `vscode-plugin/src/extension.ts:737`
