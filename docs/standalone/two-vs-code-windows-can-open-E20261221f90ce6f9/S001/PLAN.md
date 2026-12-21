<!-- insrc:artifact PLAN-f90ce6f9ae6ea9c2-s1 -->

# Plan: STORY-f90ce6f9ae6ea9c2-s1

## Summary

**Epic:** `two-vs-code-windows-can-open`
**LLD run:** `wf-1797840711914-q1thhw`
**LLD effective hash:** `5fe8255c6aee...`

Add a chat lock held by one window, back it in the chat stores, then make the panel, queue and observer respect it. Other windows get a read-only view that follows the file and becomes writable once the chat is free.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Chat lock module | M | — | — | unit: hold is exclusive between two lock instances and returns at once; unit: the lock stays while any reason remains and its file goes when the last is dropped; unit: a record of a dead or reused host pid is replaced; a live one never is | [[c1]] [[c6]] |
| 2 | **`t2`** Store guards and extension wiring | M | — | `t1` | unit: the store refuses to save, evict or repair a chat another instance holds | [[c4]] [[c6]] |
| 3 | **`t3`** Lock the shown chat and refuse changes on a read-only one | L | — | `t2` | integration: a second window shows a held chat read-only and every changing message is refused with both files unchanged | [[c5]] |
| 4 | **`t4`** Queued, running and observed work respect the chat lock | L | — | `t3` | integration: switching away keeps the lock while a turn runs or a message is queued, then releases it; integration: the detached-turn observer and a queued run act only on a chat the window holds | [[c2]] [[c3]] |
| 5 | **`t5`** Read-only view in the webview | M | — | `t3` | unit: the webview shows the notice and disables chat-changing controls while read-only and restores them | [[c5]] |
| 6 | **`t6`** Viewer follows the holder and takes over when free | M | — | `t4`, `t5` | integration: a viewer follows the holder's new rows and becomes writable after the holder releases; smoke: open the same chat in two windows: the second is read-only, then writable after the first switches away | [[c4]] [[c5]] |

### 1.1 TASK-f90ce6f9ae6ea9c2-s1-t1 — Chat lock module

Add the non-blocking chat lock beside the turn lock: hold and drop by reason, heldElsewhere, dropAll, one lock file per chat.

**Acceptance checks:**
- Of two lock instances on one directory only one can hold a chat, and hold returns without waiting
- The lock file remains while any reason is held and is removed when the last is dropped
- A record of a dead or reused host pid is replaced, a live one is not, and an unreadable record counts as held only while it is a few seconds old
- An unwritable lock directory makes hold return false and log, and the turn lock files are never touched

### 1.2 TASK-f90ce6f9ae6ea9c2-s1-t2 — Store guards and extension wiring

Build one ChatLocks per window in the extension and combine heldElsewhere into writeGuard, evictGuard and repairOnRead of every chat store.

**Acceptance checks:**
- Saving a chat held by another instance is refused and leaves both its files unchanged
- Cap eviction keeps a chat held by another instance
- Reading a chat held by another instance does not truncate a torn last line
- The checks the local store already applies still apply

### 1.3 TASK-f90ce6f9ae6ea9c2-s1-t3 — Lock the shown chat and refuse changes on a read-only one

The panel takes the 'shown' reason when it shows a chat, drops the previous one, tells the webview when the chat is read-only, and refuses every chat-changing message for such a chat.

**Acceptance checks:**
- A second panel showing a held chat is marked read-only with the reason
- Each chat-changing webview message is refused for a read-only chat and the chat files are unchanged
- Scrolling, loading older rows, opening attachments, links and diffs, and starting a new chat still work
- Switching chats or closing the tab drops the 'shown' reason, and hiding the tab does not

### 1.4 TASK-f90ce6f9ae6ea9c2-s1-t4 — Queued, running and observed work respect the chat lock

Hold 'queued' from send or resend until the message is finished and 'running' around the turn lease, take them again after a reload, and let the detached-turn observer act only on a chat it can hold.

**Acceptance checks:**
- Switching away keeps the lock while a turn runs or a message is queued and releases it afterwards, including after cancel, failure or dismissal
- A reloaded window holds the chats of its pending messages again
- Resending into a chat another window holds is refused and nothing enters the queue
- A turn is not started and the user is told when the chat is held elsewhere
- The observer leaves a chat held elsewhere untouched
- The turn lock and queue order behave as before

### 1.5 TASK-f90ce6f9ae6ea9c2-s1-t5 — Read-only view in the webview

While read-only, show the open-in-another-window line and disable the composer and every control that changes the chat.

**Acceptance checks:**
- The notice shows and the composer and chat-changing controls are disabled while read-only
- The controls return when the chat becomes writable
- The view uses the VS Code theme colours like the rest of the chat

### 1.6 TASK-f90ce6f9ae6ea9c2-s1-t6 — Viewer follows the holder and takes over when free

A read-only chat is re-read on a short timer and becomes writable once its lock can be taken; finish with the two-window check by hand.

**Acceptance checks:**
- New rows written by the holder appear in the viewer without any action
- After the holder releases, the viewer becomes writable with the latest rows, and only one of several viewers does
- The timer stops when the viewer switches chats, becomes the holder or is disposed
- In two real VS Code windows the second is read-only and becomes writable after the first switches away; this is reported by hand

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| hold is exclusive between two lock instances and returns at once | `t1` |
| the lock stays while any reason remains and its file goes when the last is dropped | `t1` |
| a record of a dead or reused host pid is replaced; a live one never is | `t1` |
| the store refuses to save, evict or repair a chat another instance holds | `t2` |
| a second window shows a held chat read-only and every changing message is refused with both files unchanged | `t3` |
| a viewer follows the holder's new rows and becomes writable after the holder releases | `t6` |
| switching away keeps the lock while a turn runs or a message is queued, then releases it | `t4` |
| the detached-turn observer and a queued run act only on a chat the window holds | `t4` |
| open the same chat in two windows: the second is read-only, then writable after the first switches away | `t6` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails createChatLocks`
- **[[c2]]** `prior-artifact` `LLD s1 contractDetails acquireSessionLease`
- **[[c3]]** `prior-artifact` `LLD s1 dataModel queued, observed and background work`
- **[[c4]]** `prior-artifact` `LLD s1 contractDetails createFileChatSessionStore`
- **[[c5]]** `prior-artifact` `LLD s1 showSession, webview session state and host message handling`
- **[[c6]]** `prior-artifact` `LLD s1 dataModel chat lock record and extension wiring`
